#!/usr/bin/env node
/**
 * DB-truth sign-up trend & velocity report. Reads public.users directly with the service-role
 * key — unlike scripts/analytics-report.mjs (which reads analytics_events, so it only sees
 * consented marketing-site visitors who fired a tracked sign_up event) this sees every account
 * that exists in the database, any platform, any acquisition source. Renders a single
 * self-contained HTML report — no server, no external chart library, nothing committed.
 *
 * Setup (once): same .env.production as analytics-report.mjs — copy .env.production.example to
 *   .env.production at the repo root and fill in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
 *   Point it at dev instead if you're testing the pipeline itself. .env.production is gitignored.
 *
 * Run:      node scripts/signups-report.mjs [--days=60]
 *           (via npm: npm run signups:report -- --days=30)
 * Output:   signups-reports/report.html (gitignored — overwritten each run), opened
 *           automatically in your default browser.
 */

import { createClient } from '@supabase/supabase-js';
import { writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, '..');

try {
  process.loadEnvFile(resolve(ROOT, '.env.production'));
} catch {
  console.error('Missing .env.production at repo root. Copy .env.production.example and fill it in.');
  process.exit(1);
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be set in .env.production.');
  process.exit(1);
}

const daysArg = process.argv.find((a) => a.startsWith('--days='));
const DAYS = daysArg ? Math.max(14, parseInt(daysArg.slice('--days='.length), 10)) : 60;

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// The anonymization sentinel written by delete_own_account() — has a users row but is not a
// real sign-up (see engineering/software_engineering_guide.md, Account Deletion section).
const DELETED_USER_SENTINEL = '00000000-0000-0000-0000-000000000000';

// ─────────────────────────────────────────────────────────────────────────
// 1. Fetch
// ─────────────────────────────────────────────────────────────────────────

const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000);

console.log(`Fetching users since ${since.toISOString().slice(0, 10)} …`);

const PAGE_SIZE = 1000;
let users = [];
{
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('users')
      .select('id, created_at, is_guest')
      .gte('created_at', since.toISOString())
      .neq('id', DELETED_USER_SENTINEL)
      .order('created_at', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) {
      console.error('Query failed:', error.message);
      process.exit(1);
    }
    users = users.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
}
console.log(`Fetched ${users.length} users.`);

// ─────────────────────────────────────────────────────────────────────────
// 2. Aggregate
// ─────────────────────────────────────────────────────────────────────────

const fullUsers = users.filter((u) => !u.is_guest);
const guestUsers = users.filter((u) => u.is_guest);

// Daily buckets (UTC), exactly DAYS rows ending today — same construction as
// analytics-report.mjs's trend chart, to avoid its original off-by-one bug.
const todayUTC = new Date();
todayUTC.setUTCHours(0, 0, 0, 0);
const dayKeys = [];
for (let i = DAYS - 1; i >= 0; i--) {
  const d = new Date(todayUTC);
  d.setUTCDate(d.getUTCDate() - i);
  dayKeys.push(d.toISOString().slice(0, 10));
}
let cumulative = 0;
const trend = dayKeys.map((day) => {
  const full = fullUsers.filter((u) => u.created_at.slice(0, 10) === day).length;
  const guest = guestUsers.filter((u) => u.created_at.slice(0, 10) === day).length;
  cumulative += full;
  return { day, full, guest, cumulative };
});

// 7-day trailing moving average of full-account signups.
const WINDOW = 7;
const trendWithMA = trend.map((d, i) => {
  const start = Math.max(0, i - (WINDOW - 1));
  const slice = trend.slice(start, i + 1);
  const ma7 = slice.reduce((sum, s) => sum + s.full, 0) / slice.length;
  return { ...d, ma7 };
});

// Velocity: last 7 days vs the 7 days before that; last 30 days vs the 30 days before that
// (only meaningful once DAYS >= 60, which is the default and the --days minimum of 14 covers
// the week-over-week comparison at least).
function sumFullInRange(daysAgoStart, daysAgoEnd) {
  // [daysAgoStart, daysAgoEnd) counted back from today, e.g. (0, 7) = last 7 days.
  const cutoffEnd = new Date(todayUTC);
  cutoffEnd.setUTCDate(cutoffEnd.getUTCDate() - daysAgoStart);
  const cutoffStart = new Date(todayUTC);
  cutoffStart.setUTCDate(cutoffStart.getUTCDate() - daysAgoEnd);
  return fullUsers.filter((u) => {
    const t = new Date(u.created_at);
    return t >= cutoffStart && t < cutoffEnd;
  }).length;
}

const last7 = sumFullInRange(0, 7);
const prev7 = sumFullInRange(7, 14);
const wowGrowthPct = prev7 > 0 ? ((last7 - prev7) / prev7) * 100 : last7 > 0 ? 100 : 0;

const have60 = DAYS >= 60;
const last30 = sumFullInRange(0, 30);
const prev30 = have60 ? sumFullInRange(30, 60) : null;
const last30AvgPerDay = last30 / 30;
const prev30AvgPerDay = prev30 !== null ? prev30 / 30 : null;
const trendAccelPct = prev30AvgPerDay !== null && prev30AvgPerDay > 0
  ? ((last30AvgPerDay - prev30AvgPerDay) / prev30AvgPerDay) * 100
  : null;

// Weekly table: most recent complete-or-partial 7-day buckets, newest first, capped at 8.
const weeks = [];
for (let w = 0; w * 7 < DAYS && weeks.length < 8; w++) {
  const count = sumFullInRange(w * 7, (w + 1) * 7);
  const prevCount = sumFullInRange((w + 1) * 7, (w + 2) * 7);
  const pct = prevCount > 0 ? ((count - prevCount) / prevCount) * 100 : count > 0 ? 100 : null;
  const endDate = new Date(todayUTC);
  endDate.setUTCDate(endDate.getUTCDate() - w * 7);
  const startDate = new Date(todayUTC);
  startDate.setUTCDate(startDate.getUTCDate() - (w * 7 + 6));
  weeks.push({
    label: `${startDate.toISOString().slice(5, 10)} – ${endDate.toISOString().slice(5, 10)}`,
    count,
    pct,
  });
}

const kpis = {
  totalFull: fullUsers.length,
  totalGuest: guestUsers.length,
  avgPerDay7: last7 / 7,
  wowGrowthPct,
};

// ─────────────────────────────────────────────────────────────────────────
// 3. Render — inline SVG, no client library. Same palette/CSS as analytics-report.mjs so both
//    local reports feel like one system.
// ─────────────────────────────────────────────────────────────────────────

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => n.toLocaleString('en-US');
const fmtPct = (n) => (n === null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`);

function statTile(label, value) {
  return `<div class="stat-tile"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div></div>`;
}

// Multi-series line chart — full signups (bars-as-line), guest signups, and the 7-day moving
// average overlaid as a third line. Direct end-labels per the dataviz skill's marks guidance.
function trendChart(trend) {
  const W = 760, H = 240, padL = 44, padR = 100, padT = 12, padB = 24;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxY = Math.max(1, ...trend.flatMap((d) => [d.full, d.guest, d.ma7]));
  const x = (i) => padL + (trend.length <= 1 ? 0 : (i / (trend.length - 1)) * plotW);
  const y = (v) => padT + plotH - (v / maxY) * plotH;

  function seriesPath(key) {
    return trend.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d[key]).toFixed(1)}`).join(' ');
  }
  function endLabel(key, cls, text) {
    const last = trend[trend.length - 1];
    if (!last) return '';
    return `<circle cx="${x(trend.length - 1).toFixed(1)}" cy="${y(last[key]).toFixed(1)}" r="4" class="${cls}"/>
      <text x="${x(trend.length - 1) + 8}" y="${y(last[key]).toFixed(1)}" class="line-end-label ${cls}-text">${esc(text)}: ${fmt(Math.round(last[key] * 10) / 10)}</text>`;
  }
  const gridlines = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = padT + plotH * (1 - f);
    return `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" class="gridline"/>
      <text x="${padL - 8}" y="${gy + 4}" class="axis-label" text-anchor="end">${fmt(Math.round(maxY * f))}</text>`;
  }).join('');
  const xLabels = trend.length > 0
    ? [0, Math.floor((trend.length - 1) / 2), trend.length - 1]
        .filter((v, i, a) => a.indexOf(v) === i)
        .map((i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" class="axis-label" text-anchor="middle">${esc(trend[i].day.slice(5))}</text>`)
        .join('')
    : '';
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Daily sign-up trend">
      ${gridlines}
      <path d="${seriesPath('full')}" class="line-1" fill="none"/>
      <path d="${seriesPath('guest')}" class="line-2" fill="none"/>
      <path d="${seriesPath('ma7')}" class="line-3 line-dashed" fill="none"/>
      ${endLabel('full', 'series-1', 'Full accounts')}
      ${endLabel('guest', 'series-2', 'Guests')}
      ${endLabel('ma7', 'series-3', '7d avg')}
      ${xLabels}
    </svg>`;
}

// Single cumulative line.
function cumulativeChart(trend) {
  const W = 760, H = 180, padL = 50, padR = 20, padT = 12, padB = 24;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxY = Math.max(1, ...trend.map((d) => d.cumulative));
  const x = (i) => padL + (trend.length <= 1 ? 0 : (i / (trend.length - 1)) * plotW);
  const y = (v) => padT + plotH - (v / maxY) * plotH;
  const path = trend.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.cumulative).toFixed(1)}`).join(' ');
  const gridlines = [0, 0.5, 1].map((f) => {
    const gy = padT + plotH * (1 - f);
    return `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" class="gridline"/>
      <text x="${padL - 8}" y="${gy + 4}" class="axis-label" text-anchor="end">${fmt(Math.round(maxY * f))}</text>`;
  }).join('');
  const last = trend[trend.length - 1];
  const endLabel = last
    ? `<circle cx="${x(trend.length - 1).toFixed(1)}" cy="${y(last.cumulative).toFixed(1)}" r="4" class="series-4"/>
       <text x="${x(trend.length - 1) - 8}" y="${y(last.cumulative).toFixed(1) - 10}" class="line-end-label series-4-text" text-anchor="end">${fmt(last.cumulative)}</text>`
    : '';
  const xLabels = trend.length > 0
    ? [0, Math.floor((trend.length - 1) / 2), trend.length - 1]
        .filter((v, i, a) => a.indexOf(v) === i)
        .map((i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" class="axis-label" text-anchor="middle">${esc(trend[i].day.slice(5))}</text>`)
        .join('')
    : '';
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Cumulative sign-ups">
      ${gridlines}
      <path d="${path}" class="line-4" fill="none"/>
      ${endLabel}
      ${xLabels}
    </svg>`;
}

function weeklyTable(weeks) {
  if (weeks.length === 0) return '<p class="empty">Not enough data in this window.</p>';
  const rows = weeks
    .map((w) => `<tr><td>${esc(w.label)}</td><td class="num">${fmt(w.count)}</td><td class="num">${fmtPct(w.pct)}</td></tr>`)
    .join('');
  return `<table class="data-table"><thead><tr><th>Week (newest first)</th><th class="num">Full sign-ups</th><th class="num">WoW change</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const hasData = users.length > 0;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Vacationist — Sign-up Report</title>
<style>
  :root {
    color-scheme: light;
    --surface-1: #fcfcfb; --page: #f9f9f7;
    --text-primary: #0b0b0b; --text-secondary: #52514e; --text-muted: #898781;
    --gridline: #e1e0d9; --baseline: #c3c2b7; --border: rgba(11,11,11,0.10);
    --series-1: #2a78d6; --series-2: #eb6834; --series-3: #1baf7a; --series-4: #eda100;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      color-scheme: dark;
      --surface-1: #1a1a19; --page: #0d0d0d;
      --text-primary: #ffffff; --text-secondary: #c3c2b7; --text-muted: #898781;
      --gridline: #2c2c2a; --baseline: #383835; --border: rgba(255,255,255,0.10);
      --series-1: #3987e5; --series-2: #d95926; --series-3: #199e70; --series-4: #c98500;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--page); color: var(--text-primary);
    font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
    padding: 2rem 1.5rem 4rem;
  }
  main { max-width: 900px; margin: 0 auto; }
  h1 { font-size: 1.4rem; margin: 0 0 0.25rem; }
  .subtitle { color: var(--text-secondary); margin: 0 0 2rem; font-size: 0.9rem; }
  .card {
    background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px;
    padding: 1.5rem; margin-bottom: 1.5rem;
  }
  .card h2 { font-size: 1rem; margin: 0 0 1rem; }
  .stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
  .stat-tile { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 1rem 1.25rem; }
  .stat-label { color: var(--text-secondary); font-size: 0.8rem; margin-bottom: 0.35rem; }
  .stat-value { font-size: 1.6rem; font-weight: 600; }
  .chart-svg { width: 100%; height: auto; display: block; }
  .line-1 { stroke: var(--series-1); stroke-width: 2; }
  .line-2 { stroke: var(--series-2); stroke-width: 2; }
  .line-3 { stroke: var(--series-3); stroke-width: 2; }
  .line-4 { stroke: var(--series-4); stroke-width: 2; }
  .line-dashed { stroke-dasharray: 5 4; }
  .axis-label { fill: var(--text-muted); font-size: 10px; }
  .gridline { stroke: var(--gridline); stroke-width: 1; }
  .line-end-label { font-size: 11px; font-weight: 600; }
  .series-1-text { fill: var(--series-1); } .series-2-text { fill: var(--series-2); }
  .series-3-text { fill: var(--series-3); } .series-4-text { fill: var(--series-4); }
  .data-table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
  .data-table th, .data-table td { text-align: left; padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--gridline); }
  .data-table th { color: var(--text-secondary); font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .empty { color: var(--text-muted); font-style: italic; }
  .footnote { color: var(--text-muted); font-size: 0.8rem; margin-top: 0.75rem; }
</style>
</head>
<body>
<main>
  <h1>Vacationist — Sign-up Report</h1>
  <p class="subtitle">Last ${DAYS} days · generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${SUPABASE_URL.includes('fsfsqghbejwvgxujoyne') ? 'prod' : 'dev'} · source: public.users (DB truth, not attribution-dependent)</p>

  ${!hasData ? '<div class="card"><p class="empty">No users created in this window.</p></div>' : ''}

  <div class="stat-row">
    ${statTile('Full-account sign-ups', fmt(kpis.totalFull))}
    ${statTile('Guest identities', fmt(kpis.totalGuest))}
    ${statTile('7-day avg / day', kpis.avgPerDay7.toFixed(1))}
    ${statTile('Week-over-week growth', fmtPct(kpis.wowGrowthPct))}
  </div>

  <div class="card">
    <h2>Daily trend</h2>
    ${trendChart(trendWithMA)}
    <p class="footnote">"Full accounts" = is_guest = FALSE (a real sign-up). "Guests" = temporary identities created via invite link, shown separately — not counted in any velocity/growth figure below. Dashed line is the 7-day trailing average of full-account sign-ups. The "Deleted User" anonymization sentinel is excluded.</p>
  </div>

  <div class="card">
    <h2>Velocity</h2>
    <div class="stat-row">
      ${statTile('Last 7 days', fmt(last7))}
      ${statTile('Prior 7 days', fmt(prev7))}
      ${statTile('Last 30 days', fmt(last30))}
      ${statTile('30d avg/day trend', trendAccelPct === null ? 'n/a (<60d window)' : fmtPct(trendAccelPct))}
    </div>
    <p class="footnote">"30d avg/day trend" compares the last 30 days' daily average to the 30 days before that — a positive number means sign-ups are accelerating, not just happening. Only computed when the report window is at least 60 days (the default); run with a shorter --days and this reads "n/a".</p>
  </div>

  <div class="card">
    <h2>Cumulative sign-ups (full accounts)</h2>
    ${cumulativeChart(trendWithMA)}
  </div>

  <div class="card">
    <h2>Weekly breakdown</h2>
    ${weeklyTable(weeks)}
    <p class="footnote">Trailing 7-day buckets ending today, newest first, capped at 8 weeks. "WoW change" compares each row to the 7 days immediately before it.</p>
  </div>
</main>
</body>
</html>`;

// ─────────────────────────────────────────────────────────────────────────
// 4. Write + open
// ─────────────────────────────────────────────────────────────────────────

const outDir = resolve(ROOT, 'signups-reports');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'report.html');
writeFileSync(outFile, html, 'utf8');
console.log(`Written: ${outFile}`);

const opener = process.platform === 'win32' ? `start "" "${outFile}"` : process.platform === 'darwin' ? `open "${outFile}"` : `xdg-open "${outFile}"`;
exec(opener, (err) => {
  if (err) console.log('Could not auto-open the report — open it manually:', outFile);
});
