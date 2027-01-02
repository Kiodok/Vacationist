#!/usr/bin/env node
/**
 * DB-truth sign-up trend, velocity & Monthly Active Users (MAU) report. Reads public.users
 * directly with the service-role key and calls public.get_monthly_active_users_report() for
 * MAU across auth sessions/refresh tokens, non-example trip writes, and push-token updates —
 * unlike scripts/analytics-report.mjs (which reads analytics_events, so it only sees consented
 * marketing-site visitors who fired a tracked sign_up event) this sees every account that exists
 * in the database, any platform, any acquisition source. Renders a single self-contained HTML
 * report — no server, no external chart library, nothing committed.
 *
 * Setup (once): same .env.production as analytics-report.mjs — copy .env.production.example to
 *   .env.production at the repo root and fill in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
 *   Point it at dev instead if you're testing the pipeline itself. .env.production is gitignored.
 *
 * Run:      node scripts/signups-report.mjs [--days=60] [--months=6]
 *           (via npm: npm run signups:report -- --days=30 --months=6)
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

const monthsArg = process.argv.find((a) => a.startsWith('--months='));
const parsedMonths = monthsArg ? parseInt(monthsArg.slice('--months='.length), 10) : 6;
const MONTHS = Number.isFinite(parsedMonths) ? Math.min(24, Math.max(1, parsedMonths)) : 6;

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

console.log(`Fetching MAU analysis (last ${MONTHS} full months + current MTD) …`);
const { data: mauRowsRaw, error: mauError } = await supabase.rpc('get_monthly_active_users_report', {
  p_months: MONTHS,
});
if (mauError) {
  console.error('MAU query failed:', mauError.message);
  process.exit(1);
}
const mauRows = (mauRowsRaw ?? []).map((r) => ({
  ...r,
  avg_active_days: Number(r.avg_active_days ?? 0),
}));
console.log(`Fetched ${mauRows.length} MAU month row(s).`);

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

// ── MAU KPIs & derived monthly metrics (completed months for headlines so partial MTD never skews them) ──
const PRO_MAU_TARGET = 500;
const fullMonths = mauRows.filter((r) => !r.is_current_month);
const latestFull = fullMonths[fullMonths.length - 1] ?? null;
const prevFull = fullMonths.length >= 2 ? fullMonths[fullMonths.length - 2] : null;
const mauMomPct =
  latestFull && prevFull && prevFull.total_mau > 0
    ? ((latestFull.total_mau - prevFull.total_mau) / prevFull.total_mau) * 100
    : null;
const proMilestonePct = latestFull ? (latestFull.total_mau / PRO_MAU_TARGET) * 100 : null;
// Latest complete M+1 retention pair is the month BEFORE latestFull (since latestFull's next month is partial MTD).
const retSource = fullMonths.length >= 2 ? fullMonths[fullMonths.length - 2] : null;
const latestRetPct =
  retSource && retSource.auth_active_mau > 0
    ? (retSource.retained_next_month / retSource.auth_active_mau) * 100
    : null;

const mauTableRows = mauRows.map((r, i) => {
  const prev = i > 0 ? mauRows[i - 1] : null;
  const next = i < mauRows.length - 1 ? mauRows[i + 1] : null;
  const momPct =
    !r.is_current_month && prev && prev.total_mau > 0
      ? ((r.total_mau - prev.total_mau) / prev.total_mau) * 100
      : null;
  const retNextPartial = Boolean(next?.is_current_month);
  const retNextPct =
    !r.is_current_month && r.auth_active_mau > 0 && next
      ? (r.retained_next_month / r.auth_active_mau) * 100
      : null;
  const engagedPct = r.total_mau > 0 ? (r.engaged_real_trip_mau / r.total_mau) * 100 : null;
  const twoPlusPct = r.rt_active_mau > 0 ? (r.users_2plus_days / r.rt_active_mau) * 100 : null;
  return { ...r, momPct, retNextPct, retNextPartial, engagedPct, twoPlusPct };
});

// ─────────────────────────────────────────────────────────────────────────
// 3. Render — inline SVG, no client library. Same palette/CSS as analytics-report.mjs so both
//    local reports feel like one system.
// ─────────────────────────────────────────────────────────────────────────

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => n.toLocaleString('en-US');
const fmtPct = (n) => (n === null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`);

function statTile(label, value, sub) {
  return `<div class="stat-tile"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div>${sub ? `<div class="stat-sub">${esc(sub)}</div>` : ''}</div>`;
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

// Multi-series monthly MAU trend chart (completed months only) with dots, tooltips, and a
// collision-free legend above the chart + final Total MAU label.
function mauTrendChart(months) {
  if (months.length === 0) return '<p class="empty">No completed-month MAU data in this window.</p>';
  const W = 820, H = 250, padL = 44, padR = 46, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxY = Math.max(
    1,
    ...months.flatMap((d) => [d.total_mau, d.full_mau, d.engaged_real_trip_mau, d.guest_mau]),
  );
  const x = (i) => padL + (months.length <= 1 ? plotW / 2 : (i / (months.length - 1)) * plotW);
  const y = (v) => padT + plotH - (v / maxY) * plotH;

  const series = [
    { key: 'total_mau', label: 'Total MAU', lineCls: 'line-1', dotCls: 'series-1', textCls: 'series-1-text' },
    { key: 'full_mau', label: 'Full accounts', lineCls: 'line-3', dotCls: 'series-3', textCls: 'series-3-text' },
    { key: 'engaged_real_trip_mau', label: 'Engaged (real trip)', lineCls: 'line-4', dotCls: 'series-4', textCls: 'series-4-text' },
    { key: 'guest_mau', label: 'Guests', lineCls: 'line-2', dotCls: 'series-2', textCls: 'series-2-text' },
  ];

  const gridlines = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const gy = padT + plotH * (1 - f);
      return `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" class="gridline"/>
        <text x="${padL - 8}" y="${gy + 4}" class="axis-label" text-anchor="end">${fmt(Math.round(maxY * f))}</text>`;
    })
    .join('');

  const pathsAndDots = series
    .map((s) => {
      const d = months.map((m, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(m[s.key]).toFixed(1)}`).join(' ');
      const dots = months
        .map(
          (m, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(m[s.key]).toFixed(1)}" r="3.5" class="${s.dotCls}"><title>${esc(m.month)} — ${esc(s.label)}: ${fmt(m[s.key])}</title></circle>`,
        )
        .join('');
      return `<path d="${d}" class="${s.lineCls}" fill="none"/>${dots}`;
    })
    .join('');

  const lastIdx = months.length - 1;
  const last = months[lastIdx];
  const endLabel = `<text x="${(x(lastIdx) + 8).toFixed(1)}" y="${(y(last.total_mau) + 4).toFixed(1)}" class="line-end-label series-1-text">${fmt(last.total_mau)}</text>`;

  const xLabels = months
    .map((m, i) => `<text x="${x(i).toFixed(1)}" y="${H - 8}" class="axis-label" text-anchor="middle">${esc(m.month)}</text>`)
    .join('');

  const legend = series
    .map((s) => `<span class="legend-item"><span class="legend-swatch ${s.dotCls}"></span>${esc(s.label)}</span>`)
    .join('');

  return `
    <div class="legend">${legend}</div>
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Monthly Active Users trend">
      ${gridlines}
      ${pathsAndDots}
      ${endLabel}
      ${xLabels}
    </svg>`;
}

function mauBreakdownTable(rows) {
  if (rows.length === 0) return '<p class="empty">No MAU rows returned.</p>';
  const body = rows
    .map((r) => {
      const label = r.is_current_month ? `${r.month} (MTD)` : r.month;
      const engagedStr =
        r.engagedPct === null ? fmt(r.engaged_real_trip_mau) : `${fmt(r.engaged_real_trip_mau)} (${r.engagedPct.toFixed(0)}%)`;
      const retStr =
        r.retNextPct === null
          ? '—'
          : `${r.retNextPct.toFixed(1)}%${r.retNextPartial ? '*' : ''} (${fmt(r.retained_next_month)}/${fmt(r.auth_active_mau)})`;
      const twoPlusStr =
        r.twoPlusPct === null ? '—' : `${r.twoPlusPct.toFixed(0)}% (${fmt(r.users_2plus_days)}/${fmt(r.rt_active_mau)})`;
      return `<tr${r.is_current_month ? ' class="mtd"' : ''}>
        <td>${esc(label)}</td>
        <td class="num"><strong>${fmt(r.total_mau)}</strong></td>
        <td class="num">${fmtPct(r.momPct)}</td>
        <td class="num">${fmt(r.full_mau)}</td>
        <td class="num">${fmt(r.guest_mau)}</td>
        <td class="num">${fmt(r.new_mau)}</td>
        <td class="num">${fmt(r.returning_mau)}</td>
        <td class="num">${esc(engagedStr)}</td>
        <td class="num">${fmt(r.real_trips_created)}</td>
        <td class="num">${esc(retStr)}</td>
        <td class="num">${esc(twoPlusStr)}</td>
        <td class="num">${r.avg_active_days.toFixed(2)}</td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="data-table">
    <thead><tr>
      <th>Month</th>
      <th class="num">Total MAU</th>
      <th class="num">MoM</th>
      <th class="num">Full</th>
      <th class="num">Guests</th>
      <th class="num">New</th>
      <th class="num">Returning</th>
      <th class="num">Engaged (real trip)</th>
      <th class="num">Real trips</th>
      <th class="num">M+1 retention</th>
      <th class="num">≥2d active</th>
      <th class="num">Avg days</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

function platformTable(rows) {
  if (rows.length === 0) return '<p class="empty">No session platform data in this window.</p>';
  const body = rows
    .map((r) => {
      const label = r.is_current_month ? `${r.month} (MTD)` : r.month;
      return `<tr${r.is_current_month ? ' class="mtd"' : ''}>
        <td>${esc(label)}</td>
        <td class="num">${fmt(r.mobile_web_users)}</td>
        <td class="num">${fmt(r.ios_native_users)}</td>
        <td class="num">${fmt(r.android_native_users)}</td>
        <td class="num">${fmt(r.desktop_web_users)}</td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="data-table">
    <thead><tr>
      <th>Month</th>
      <th class="num">Mobile Web</th>
      <th class="num">iOS Native</th>
      <th class="num">Android Native</th>
      <th class="num">Desktop Web</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

const hasData = users.length > 0;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Vacationist — Sign-ups &amp; MAU Report</title>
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
  main { max-width: 980px; margin: 0 auto; }
  h1 { font-size: 1.4rem; margin: 0 0 0.25rem; }
  .section-heading { font-size: 1.15rem; margin: 2.25rem 0 1rem; padding-top: 1.25rem; border-top: 1px solid var(--border); }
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
  .stat-sub { color: var(--text-muted); font-size: 0.78rem; margin-top: 0.2rem; }
  .table-wrap { overflow-x: auto; }
  .legend { display: flex; gap: 1rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
  .legend-item { font-size: 0.8rem; color: var(--text-secondary); display: inline-flex; align-items: center; gap: 0.4rem; }
  .legend-swatch { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
  .series-1 { fill: var(--series-1); background: var(--series-1); }
  .series-2 { fill: var(--series-2); background: var(--series-2); }
  .series-3 { fill: var(--series-3); background: var(--series-3); }
  .series-4 { fill: var(--series-4); background: var(--series-4); }
  tr.mtd { opacity: 0.75; font-style: italic; }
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
  <h1>Vacationist — Sign-ups &amp; MAU Report</h1>
  <p class="subtitle">Last ${DAYS} days (sign-ups) · last ${MONTHS} full months + MTD (MAU) · generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${SUPABASE_URL.includes('fsfsqghbejwvgxujoyne') ? 'prod' : 'dev'} · source: public.users + get_monthly_active_users_report (DB truth)</p>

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

  <h2 class="section-heading">Monthly Active Users (MAU)</h2>

  <div class="stat-row">
    ${statTile(
      latestFull ? `Latest full-month MAU (${latestFull.month})` : 'Latest full-month MAU',
      latestFull ? fmt(latestFull.total_mau) : '—',
      latestFull ? `${fmt(latestFull.full_mau)} full · ${fmt(latestFull.guest_mau)} guests` : '',
    )}
    ${statTile('MoM MAU growth', fmtPct(mauMomPct), prevFull ? `vs ${prevFull.month} (${fmt(prevFull.total_mau)})` : '')}
    ${statTile(
      `Pro milestone (${PRO_MAU_TARGET} MAU)`,
      proMilestonePct === null ? '—' : `${proMilestonePct.toFixed(1)}%`,
      latestFull ? `${fmt(Math.max(0, PRO_MAU_TARGET - latestFull.total_mau))} to go` : '',
    )}
    ${statTile(
      retSource ? `M+1 retention (${retSource.month})` : 'M+1 retention',
      latestRetPct === null ? '—' : `${latestRetPct.toFixed(1)}%`,
      retSource ? `${fmt(retSource.retained_next_month)}/${fmt(retSource.auth_active_mau)} auth-active` : '',
    )}
  </div>

  <div class="card">
    <h2>Monthly MAU trend (completed months)</h2>
    ${mauTrendChart(fullMonths)}
    <p class="footnote">Completed UTC calendar months only (current month-to-date is excluded from the chart so partial progress never looks like a drop). Hover any dot for exact values.</p>
  </div>

  <div class="card">
    <h2>Monthly MAU, engagement &amp; retention</h2>
    ${mauBreakdownTable(mauTableRows)}
    <p class="footnote"><strong>Methodology:</strong> Total MAU is the union of <code>auth.sessions</code>/<code>auth.refresh_tokens</code> activity, non-example <code>public.*</code> trip writes (excluding baseline-seeded <code>trip_tab_reads</code>), and push-token updates. The "Deleted User" sentinel and <code>is_example = true</code> demo trips are excluded. Purely offline read-only opens that never refresh a token or write are not captured, so these counts are a conservative floor. <code>M+1 retention</code> measures the share of auth-active users active again the following month; <code>*</code> indicates the next month is still in progress (MTD). <code>≥2d active</code> and <code>Avg days</code> come from distinct refresh-token creation days within the month.</p>
  </div>

  <div class="card">
    <h2>Platform breakdown (new sessions by User-Agent)</h2>
    ${platformTable(mauTableRows)}
    <p class="footnote">Distinct users creating a new <code>auth.sessions</code> row per UTC month, bucketed by User-Agent. A user who signs in on more than one platform in the same month is counted in each matching column. Users who only refreshed existing tokens without starting a new session are not listed here.</p>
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
