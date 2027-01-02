#!/usr/bin/env node
/**
 * Growth Plan Q4 2026, Phase 2 — refreshes marketing/site/store-ratings.json, the single source
 * of truth marketing/site/build.mjs reads to (once the count clears REVIEW_SCHEMA_MIN) show a
 * visible rating line on the homepage and add `aggregateRating` JSON-LD (seo-strategy.md
 * Pillar 4 — never estimate or round this number; it must match what a visitor can see).
 *
 * App Store: fetched live and free from the public, unauthenticated iTunes Lookup API
 * (no App Store Connect credentials needed). Ratings are PER STOREFRONT on Apple's side, so
 * this pulls a handful of storefronts and combines them count-weighted.
 *
 * Play Store: fetched from the private per-developer-account Cloud Storage bucket of monthly
 * ratings and reviews CSVs (`pubsite_prod_<digits>` or `pubsite_prod_rev_<digits>`), using a
 * DEDICATED, minimal-permission service account
 * (play-ratings-reader@vacationist.iam.gserviceaccount.com — created 2026-09-17, zero IAM roles
 * on the vacationist GCP project; its only access is a Play Console account-level permission
 * grant, "View app information and download bulk reports (read only)"). Deliberately NOT the
 * eas.json play-store-service-account.json used for EAS submit — that one is scoped for
 * publishing releases, far broader than reading a stats bucket.
 *
 * Automated Play sync reads `Total Average Rating` from
 * `stats/ratings/ratings_<pkg>_<yyyyMM>_overview.csv` (Google's overview CSV does NOT include
 * a rating count column) and deduplicated `ratingCount` from
 * `reviews/reviews_<pkg>_<yyyyMM>.csv` (which includes star-only ratings without text).
 *
 * One-time setup (see the marketing-growth-plan-q4-2026 skill for the full record):
 *   1. play-ratings-service-account.json must exist at the repo root (gitignored, never
 *      committed — see .gitignore). Regenerate via:
 *        gcloud iam service-accounts keys create play-ratings-service-account.json \
 *          --iam-account=play-ratings-reader@vacationist.iam.gserviceaccount.com
 *   2. That service account's email must be invited in Play Console → Users and permissions →
 *      Invite new users → Account permissions tab → "View app information and download bulk
 *      reports (read only)" (account-level only — Google doesn't offer a narrower scope for
 *      bucket access). This step has no API; only a human with Play Console access can do it.
 *   3. The bucket ID has no discovery API either (Google's own limitation) — copy it from
 *      Play Console → Statistics → Download reports (Cloud Storage URI, format
 *      pubsite_prod_<digits> or pubsite_prod_rev_<digits>) and pass it once via --play-bucket=<id>;
 *      it's cached in store-ratings.json (playStore.bucket) so later runs don't need it again.
 *
 * Without the key file or the bucket id, Play Store falls back to manual entry exactly as
 * before: --play-rating=<v> --play-count=<n> from Play Console → Ratings.
 *
 * Run:    node scripts/fetch-store-ratings.mjs [--play-bucket=pubsite_prod_rev_...]
 *                                              [--play-rating=4.8] [--play-count=27]
 * Output: marketing/site/store-ratings.json (committed — the published number must be visible
 *         in a git diff, never silently live-updated).
 */

import { writeFileSync, readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, '..');
const OUT_FILE = resolve(ROOT, 'marketing/site/store-ratings.json');
const PLAY_SA_KEY_FILE = resolve(ROOT, 'play-ratings-service-account.json');
const PLAY_PACKAGE_NAME = 'com.vacationist.mobile';

const APP_STORE_ID = '6800049398';
// A handful of storefronts covering the app's real audience (DACH-focused paid channel + the
// two global App Store defaults). Not exhaustive — Apple has 175 storefronts; this is a
// reasonable approximation, not a claim of "every region".
const STOREFRONTS = ['de', 'at', 'ch', 'us', 'gb'];

function argValue(prefix) {
  const a = process.argv.find((x) => x.startsWith(prefix));
  return a ? a.slice(prefix.length) : undefined;
}
const playRatingArg = argValue('--play-rating=');
const playCountArg = argValue('--play-count=');
const playBucketArg = argValue('--play-bucket=');

async function fetchAppStoreStorefront(cc) {
  const url = `https://itunes.apple.com/lookup?id=${APP_STORE_ID}&country=${cc}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`  ! ${cc}: HTTP ${res.status}`);
    return null;
  }
  const json = await res.json();
  const result = json.results?.[0];
  if (!result) {
    console.warn(`  ! ${cc}: not found on this storefront`);
    return null;
  }
  return {
    ratingValue: result.averageUserRating ?? 0,
    ratingCount: result.userRatingCount ?? 0,
  };
}

console.log(`Fetching App Store ratings for id ${APP_STORE_ID} across ${STOREFRONTS.length} storefronts …`);
const byStorefront = {};
for (const cc of STOREFRONTS) {
  const r = await fetchAppStoreStorefront(cc);
  if (r) {
    byStorefront[cc] = r;
    console.log(`  ${cc}: ${r.ratingValue} (${r.ratingCount})`);
  }
}

const totalCount = Object.values(byStorefront).reduce((sum, r) => sum + r.ratingCount, 0);
const weightedSum = Object.values(byStorefront).reduce((sum, r) => sum + r.ratingValue * r.ratingCount, 0);
const appStore = {
  ratingValue: totalCount > 0 ? Math.round((weightedSum / totalCount) * 100) / 100 : null,
  ratingCount: totalCount,
  byStorefront,
  source: 'itunes-lookup',
  checkedAt: new Date().toISOString().slice(0, 10),
};

// ─────────────────────────────────────────────────────────────────────────
// Play Store — automated fetch from the private ratings-CSV bucket, if the dedicated
// service account key + bucket id are available; otherwise fall back to manual entry.
// ─────────────────────────────────────────────────────────────────────────

/**
 * Minimal RFC-4180 CSV parser supporting quoted fields, escaped quotes (""), embedded commas,
 * and embedded newlines (\r\n or \n) inside quoted review text.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

/**
 * Google's own guidance for these exports: don't rely on column position, the shape has changed
 * across report versions. Match by header name instead, and fail loudly (never guess) if the
 * expected columns aren't found — the Pillar 4 rule against estimating applies just as much to
 * "probably the 5th column" as to a hand-typed number.
 */
function parseRatingsOverviewCsv(text, sourceLabel) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error(`${sourceLabel}: file has no data rows`);
  const header = rows[0].map((h) => h.trim());
  const findCol = (pattern) => header.findIndex((h) => pattern.test(h));
  const valueCol = findCol(/^(total average rating)$/i);
  const dateCol = findCol(/^date$/i);
  if (valueCol === -1) {
    throw new Error(
      `${sourceLabel}: expected "Total Average Rating" column not found.\n` +
        `Raw header: ${JSON.stringify(header)}\n` +
        `Fix parseRatingsOverviewCsv() in scripts/fetch-store-ratings.mjs to match the real column names, then re-run.`,
    );
  }
  // Walk backwards to find the most recent row with a finite Total Average Rating
  // (handles trailing empty/NA rows right after month-end).
  for (let i = rows.length - 1; i >= 1; i--) {
    const row = rows[i];
    const rawVal = (row[valueCol] ?? '').trim();
    const ratingValueRaw = parseFloat(rawVal);
    if (Number.isFinite(ratingValueRaw)) {
      const date = dateCol !== -1 ? (row[dateCol] ?? '').trim() : '';
      return { ratingValueRaw, date };
    }
  }
  throw new Error(`${sourceLabel}: no data row contained a finite "Total Average Rating"`);
}

function parseReviewsCsv(text, sourceLabel) {
  const rows = parseCsv(text);
  if (rows.length < 1) throw new Error(`${sourceLabel}: file is empty`);
  const header = rows[0].map((h) => h.trim());
  const findCol = (pattern) => header.findIndex((h) => pattern.test(h));
  const starCol = findCol(/^star rating$/i);
  const submitCol = findCol(/^review submit millis since epoch$/i);
  const updateCol = findCol(/^review last update millis since epoch$/i);
  const linkCol = findCol(/^review link$/i);
  if (starCol === -1 || submitCol === -1 || updateCol === -1 || linkCol === -1) {
    throw new Error(
      `${sourceLabel}: expected review columns ("Star Rating", "Review Submit Millis Since Epoch", ` +
        `"Review Last Update Millis Since Epoch", "Review Link") not found.\n` +
        `Raw header: ${JSON.stringify(header)}\n` +
        `Fix parseReviewsCsv() in scripts/fetch-store-ratings.mjs to match the real column names, then re-run.`,
    );
  }
  const entries = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rawStar = (row[starCol] ?? '').trim();
    const stars = Number(rawStar);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new Error(`${sourceLabel}: invalid Star Rating "${rawStar}" on row ${i + 1}`);
    }
    const link = (row[linkCol] ?? '').trim();
    const submitMillis = (row[submitCol] ?? '').trim();
    const updateMillisRaw = (row[updateCol] ?? '').trim();
    const updateMillis = updateMillisRaw ? Number(updateMillisRaw) : 0;
    const idMatch = link.match(/[?&]reviewId=([^&]+)/);
    const key = idMatch
      ? `id:${idMatch[1]}`
      : submitMillis
        ? `submit:${submitMillis}`
        : `${sourceLabel}:${i}`;
    entries.push({ key, stars, updateMillis: Number.isFinite(updateMillis) ? updateMillis : 0 });
  }
  return entries;
}

async function fetchPlayStoreReviewsCount(bucket) {
  const prefix = `reviews/reviews_${PLAY_PACKAGE_NAME}_`;
  const [files] = await bucket.getFiles({ prefix });
  const reviewFiles = files
    .map((f) => f.name)
    .filter((n) => n.endsWith('.csv'))
    .sort(); // chronological by yyyyMM
  if (reviewFiles.length === 0) {
    throw new Error(`No "${prefix}*.csv" files found in gs://${bucket.name}/reviews/`);
  }
  // Deduplicate across monthly files — an edited review reappears in the later month's CSV.
  const deduped = new Map();
  for (const name of reviewFiles) {
    const [contents] = await bucket.file(name).download();
    const text = contents.toString('utf16le').replace(/^\uFEFF/, '');
    const entries = parseReviewsCsv(text, name);
    for (const entry of entries) {
      const prev = deduped.get(entry.key);
      if (!prev || entry.updateMillis >= prev.updateMillis) {
        deduped.set(entry.key, entry);
      }
    }
  }
  const ratingCount = deduped.size;
  if (ratingCount === 0) {
    throw new Error(`No review/rating rows parsed from ${reviewFiles.length} file(s) under ${prefix}`);
  }
  const sumStars = [...deduped.values()].reduce((sum, e) => sum + e.stars, 0);
  const reviewsAvg = sumStars / ratingCount;
  return { ratingCount, reviewsAvg, fileCount: reviewFiles.length };
}

async function fetchPlayStoreFromBucket(bucketId) {
  const { Storage } = await import('@google-cloud/storage');
  const storage = new Storage({ keyFilename: PLAY_SA_KEY_FILE });
  const bucket = storage.bucket(bucketId);
  const prefix = `stats/ratings/ratings_${PLAY_PACKAGE_NAME}_`;
  const [files] = await bucket.getFiles({ prefix });
  const overviewFiles = files
    .map((f) => f.name)
    .filter((n) => n.endsWith('_overview.csv'))
    .sort()
    .reverse(); // filenames embed yyyyMM, so lexical sort = chronological
  if (overviewFiles.length === 0) {
    throw new Error(`No "${prefix}*_overview.csv" files found in gs://${bucketId}/stats/ratings/`);
  }
  // Reports post 3–7 days into the month for the prior month, so the newest file can be present
  // but nearly empty right after month-end — try it, fall back to the previous month on failure.
  let overview = null;
  let lastError;
  for (const name of overviewFiles.slice(0, 2)) {
    try {
      const [contents] = await bucket.file(name).download();
      const text = contents.toString('utf16le').replace(/^\uFEFF/, '');
      overview = parseRatingsOverviewCsv(text, name);
      console.log(`  Parsed ${name}: Total Average Rating ${overview.ratingValueRaw} (as of ${overview.date || 'unknown date'})`);
      break;
    } catch (err) {
      console.warn(`  ! ${name}: ${err.message}`);
      lastError = err;
    }
  }
  if (!overview) throw lastError;

  const { ratingCount, reviewsAvg, fileCount } = await fetchPlayStoreReviewsCount(bucket);
  console.log(
    `  Reviews cross-check: ${reviewsAvg.toFixed(4)} across ${ratingCount} deduplicated rating(s) ` +
      `from ${fileCount} monthly file(s) vs overview ${overview.ratingValueRaw}.`,
  );
  if (Math.abs(reviewsAvg - overview.ratingValueRaw) > 0.05) {
    console.warn(
      `  ⚠ Play Store average mismatch (> 0.05): reviews/ avg ${reviewsAvg.toFixed(4)} vs ` +
        `overview Total Average Rating ${overview.ratingValueRaw}. Verify manually in Play Console.`,
    );
  }
  return { ratingValue: Math.round(overview.ratingValueRaw * 100) / 100, ratingCount };
}

let playStore = { ratingValue: null, ratingCount: null, bucket: null, source: 'manual', checkedAt: null };
if (existsSync(OUT_FILE)) {
  try {
    const prev = JSON.parse(readFileSync(OUT_FILE, 'utf8'));
    if (prev.playStore) playStore = { bucket: null, ...prev.playStore };
  } catch {
    // ignore malformed previous file — start fresh
  }
}

const bucketId = playBucketArg || playStore.bucket;
if (playRatingArg && playCountArg) {
  playStore = {
    ratingValue: parseFloat(playRatingArg),
    ratingCount: parseInt(playCountArg, 10),
    bucket: bucketId || null,
    source: 'manual',
    checkedAt: new Date().toISOString().slice(0, 10),
  };
} else if (existsSync(PLAY_SA_KEY_FILE) && bucketId) {
  console.log(`\nFetching Play Store ratings from gs://${bucketId} …`);
  try {
    const r = await fetchPlayStoreFromBucket(bucketId);
    playStore = { ...r, bucket: bucketId, source: 'play-console-bucket', checkedAt: new Date().toISOString().slice(0, 10) };
  } catch (err) {
    console.warn(`  ! Automated Play Store fetch failed: ${err.message}`);
    console.warn('  Falling back to the last known value (if any) — verify manually if this persists.');
  }
} else if (!existsSync(PLAY_SA_KEY_FILE)) {
  console.log('\nplay-ratings-service-account.json not found — Play Store rating stays manual.');
  console.log('  npm run ratings:sync -- --play-rating=<value> --play-count=<count>');
} else if (!bucketId) {
  console.log('\nNo Play Store bucket id known yet. Find it in Play Console → Statistics → Download');
  console.log('reports (Cloud Storage URI), then run once with --play-bucket=<id> to cache it.');
}

const staleDays = playStore.checkedAt
  ? Math.floor((Date.now() - new Date(playStore.checkedAt).getTime()) / 86_400_000)
  : null;
if (playStore.ratingValue === null) {
  // already logged above
} else if (staleDays !== null && staleDays > 30 && playStore.source === 'manual') {
  console.log(`\n⚠ Play Store rating is ${staleDays} days old (last checked ${playStore.checkedAt}) — verify it's still current in Play Console.`);
} else {
  console.log(`\nPlay Store rating: ${playStore.ratingValue} (${playStore.ratingCount}), checked ${playStore.checkedAt}, source ${playStore.source}.`);
}

const combinedCount = (appStore.ratingCount || 0) + (playStore.ratingCount || 0);
const combinedValue =
  combinedCount > 0
    ? Math.round(
        (((appStore.ratingValue || 0) * (appStore.ratingCount || 0) +
          (playStore.ratingValue || 0) * (playStore.ratingCount || 0)) /
          combinedCount) *
          100,
      ) / 100
    : null;

const output = { appStore, playStore, combined: { ratingValue: combinedValue, ratingCount: combinedCount } };
writeFileSync(OUT_FILE, JSON.stringify(output, null, 2) + '\n', 'utf8');
console.log(`\nWritten: ${OUT_FILE}`);
console.log(`Combined: ${combinedValue ?? 'n/a'} across ${combinedCount} rating(s).`);
console.log('Review the diff before committing — the published number must match both consoles exactly.');
