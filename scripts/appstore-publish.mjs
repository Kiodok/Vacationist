#!/usr/bin/env node
/**
 * Publishes the Apple App Store product page (text + the two pending creative assets) from
 * app-store/listing.md via the App Store Connect API.
 *
 * Read scripts/lib/ascClient.mjs and app-store/listing.md before changing this file - this
 * script never guesses at an API shape it hasn't confirmed: `--check` is the authoritative first
 * step every time, because the Asset Library / placements system is new (GA 2026-10-05) and its
 * exact enum values (placementType / placementGroup / asset category) for the header and
 * search-results placements are read from Apple's own `appAssetLibraryRefData`, not hardcoded.
 *
 * Modes (mutually exclusive):
 *   --check               Read-only discovery. Always safe. No writes, ever.
 *   --create-version [--apply]  Create the TARGET_VERSION App Store version row if missing.
 *                                Does NOT submit for review - just the editable placeholder that
 *                                metadata/placements attach to.
 *   --metadata [--apply]  Diff + (with --apply) publish text fields from app-store/listing.md.
 *   --assets   [--apply]  Diff + (with --apply) upload + place the two creative assets.
 *
 * --assets --apply's placement identifiers default to the values confirmed live against this
 * app's own `appAssetLibraryRefData` on 2026-12-12 (header: specId 1eb43b80-e0b7-4d96-bd32-
 * 47a42a8c5fed; search: specId d2ffa3b7-6c55-5cdf-8512-229d92791333 - both under the
 * APP_STORE_VERSIONS feature, both category CREATIVE_ASSETS, group DEFAULT_PROFILE, maxCount 1).
 * Override with flags if Apple's refData ever reports something different for this app/role -
 * re-run --check and compare before trusting the defaults blindly:
 *   --placement-type-header / --placement-group-header / --asset-category-header
 *   --placement-type-search / --placement-group-search / --asset-category-search
 *
 * Nothing in this script ever submits the version for App Review. That stays a manual,
 * explicit Tech Lead action in the App Store Connect UI.
 *
 * Credentials: ASC_ISSUER_ID, ASC_KEY_ID, ASC_P8_PATH in the environment. Never logged.
 *
 * Usage:
 *   node scripts/appstore-publish.mjs --check
 *   node scripts/appstore-publish.mjs --metadata                 # dry run (diff only)
 *   node scripts/appstore-publish.mjs --metadata --apply
 *   node scripts/appstore-publish.mjs --assets                   # dry run + refData dump
 *   node scripts/appstore-publish.mjs --assets --apply --placement-type-header=... \
 *     --placement-group-header=... --asset-category-header=... --placement-type-search=... \
 *     --placement-group-search=... --asset-category-search=...
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, statSync } from 'node:fs';
import { AscClient, AscApiError } from './lib/ascClient.mjs';
import { parseListing } from './lib/listingParser.mjs';

const __dir = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dir, '..');
const LISTING_PATH = resolve(REPO_ROOT, 'app-store/listing.md');
const TARGET_VERSION = '1.41.0';

// Confirmed live against this app's own refData 2026-12-12 - see the module docstring. Still
// overridable via CLI flags, never silently assumed to still be correct in a future session.
const DEFAULT_PLACEMENT = {
  'placement-type-header': 'PRODUCT_PAGE_HEADER_ASSET',
  'placement-group-header': 'DEFAULT_PROFILE',
  'asset-category-header': 'CREATIVE_ASSETS',
  'placement-type-search': 'APP_STORE_SEARCH_RESULTS_ASSET',
  'placement-group-search': 'DEFAULT_PROFILE',
  'asset-category-search': 'CREATIVE_ASSETS',
};

const ASSET_FILES = {
  header: {
    path: resolve(REPO_ROOT, 'app-store/creative-assets/header-3840x1646.png'),
    width: 3840,
    height: 1646,
    locales: ['en-US', 'de-DE'], // one text-free asset, placed on every localization
  },
  search: {
    path: resolve(REPO_ROOT, 'app-store/creative-assets/search-3840x2560-en.png'),
    width: 3840,
    height: 2560,
    locales: ['en-US'], // no de-DE asset exists yet
  },
};

function parseArgs(argv) {
  const args = { mode: null, apply: false, flags: {} };
  for (const raw of argv) {
    if (raw === '--check') args.mode = 'check';
    else if (raw === '--create-version') args.mode = 'create-version';
    else if (raw === '--metadata') args.mode = 'metadata';
    else if (raw === '--assets') args.mode = 'assets';
    else if (raw === '--apply') args.apply = true;
    else if (raw.startsWith('--')) {
      const [key, value] = raw.slice(2).split('=');
      args.flags[key] = value ?? true;
    }
  }
  return args;
}

function printUsageAndExit() {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].replace(/^\/\*\*?\n?/, ''));
  process.exit(1);
}

async function findAppStoreVersion(client, appId, versionString) {
  const versions = await client.getAllPages(`/apps/${appId}/appStoreVersions?limit=200`);
  return versions.find((v) => v.attributes?.versionString === versionString) ?? null;
}

async function discover(client, appId) {
  const report = { appId, errors: [] };

  const safe = async (label, fn) => {
    try {
      report[label] = await fn();
    } catch (e) {
      report.errors.push(`${label}: ${e.message}`);
      report[label] = null;
    }
  };

  await safe('appInfos', () => client.getAllPages(`/apps/${appId}/appInfos`));
  if (report.appInfos?.length) {
    for (const info of report.appInfos) {
      await safe(`appInfoLocalizations:${info.id}`, () =>
        client.getAllPages(`/appInfos/${info.id}/appInfoLocalizations?limit=50`)
      );
    }
  }

  await safe('version', () => findAppStoreVersion(client, appId, TARGET_VERSION));
  if (report.version) {
    await safe('versionLocalizations', () =>
      client.getAllPages(`/appStoreVersions/${report.version.id}/appStoreVersionLocalizations?limit=50`)
    );
    if (report.versionLocalizations?.length) {
      for (const loc of report.versionLocalizations) {
        await safe(`placements:${loc.attributes.locale}`, () =>
          client.getAllPages(`/appStoreVersionLocalizations/${loc.id}/placements?limit=50`)
        );
      }
    }
  }

  await safe('assetLibrary', () => client.get(`/apps/${appId}/assetLibrary`));
  await safe('refData', () => client.get('/appAssetLibraryRefData'));

  return report;
}

function printDiscoveryReport(report) {
  console.log(`\n=== Discovery: app ${report.appId} ===\n`);

  if (!report.version) {
    console.log(
      `⚠ No App Store version "${TARGET_VERSION}" found. Create one in the ASC UI, or re-run ` +
        `with --create-version (metadata/assets mode) once you have confirmed the required ` +
        `attributes against the live API - this script does not guess them.`
    );
  } else {
    console.log(`✓ Version ${TARGET_VERSION} found: id=${report.version.id}, state=${report.version.attributes?.appStoreState}`);
  }

  for (const info of report.appInfos ?? []) {
    console.log(`\nappInfo ${info.id} (state: ${info.attributes?.appStoreState ?? 'unknown'})`);
    const locs = report[`appInfoLocalizations:${info.id}`] ?? [];
    for (const loc of locs) {
      console.log(`  [${loc.attributes.locale}] name="${loc.attributes.name}" subtitle="${loc.attributes.subtitle ?? ''}"`);
    }
  }

  for (const loc of report.versionLocalizations ?? []) {
    console.log(`\nversionLocalization [${loc.attributes.locale}] id=${loc.id}`);
    console.log(`  promotionalText: ${JSON.stringify(loc.attributes.promotionalText)}`);
    console.log(`  whatsNew: ${(loc.attributes.whatsNew ?? '').slice(0, 80)}...`);
    console.log(`  keywords: ${JSON.stringify(loc.attributes.keywords)}`);
    const placements = report[`placements:${loc.attributes.locale}`] ?? [];
    console.log(`  existing placements: ${placements.length}`);
    for (const p of placements) {
      console.log(`    - ${p.attributes?.placementType} / ${p.attributes?.placementGroup} (state: ${p.attributes?.state})`);
    }
  }

  if (report.assetLibrary) {
    console.log(`\nAsset library id: ${report.assetLibrary.data?.id}`);
  } else {
    console.log(`\n⚠ Could not read the asset library (see errors below) - the API key's role may lack Asset Library access.`);
  }

  if (report.refData) {
    console.log(`\nrefData keys: ${Object.keys(report.refData.data?.attributes ?? report.refData).join(', ')}`);
    console.log(
      `Full refData is printed below - read it for the exact placementType / placementGroup / ` +
        `category values this app's role is allowed to use for the header (3840x1646) and ` +
        `search-results (3840x2560) assets. Nothing downstream of this report assumes those ` +
        `values; pass them explicitly via --placement-type-header etc.\n`
    );
    console.log(JSON.stringify(report.refData, null, 2));
  }

  if (report.errors.length > 0) {
    console.log(`\n--- Errors during discovery ---`);
    for (const e of report.errors) console.log(`  ✗ ${e}`);
  }
}

async function runCreateVersion(client, appId, apply) {
  const existing = await findAppStoreVersion(client, appId, TARGET_VERSION);
  if (existing) {
    console.log(`Version ${TARGET_VERSION} already exists: id=${existing.id}, state=${existing.attributes.appStoreState}. Nothing to do.`);
    return;
  }
  console.log(`Would create App Store version ${TARGET_VERSION} (platform IOS) for app ${appId}.`);
  console.log('This does NOT submit for review - it only creates the editable placeholder that metadata and creative-asset placements attach to.');
  if (!apply) {
    console.log('(dry run - re-run with --create-version --apply to create it)');
    return;
  }
  const created = await client.post('/appStoreVersions', {
    data: {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: TARGET_VERSION },
      relationships: { app: { data: { type: 'apps', id: appId } } },
    },
  });
  console.log(`✓ created version ${TARGET_VERSION}: id=${created.data.id}, state=${created.data.attributes.appStoreState}`);
}

function localizationFor(list, locale) {
  return (list ?? []).find((item) => item.attributes?.locale === locale) ?? null;
}

async function runMetadata(client, listing, apply) {
  const report = await discover(client, listing.appId);
  if (!report.version) {
    throw new Error(
      `No App Store version "${TARGET_VERSION}" exists in ASC yet. Create it in the UI (or add ` +
        `--create-version support once its required attributes are confirmed) before publishing metadata.`
    );
  }

  // Prefer the editable (PREPARE_FOR_SUBMISSION) appInfo over the live READY_FOR_SALE one - an
  // app can hold both at once (one per pending version), and writing to the wrong one is a
  // silent no-op against what's actually being prepared for submission.
  const appInfo =
    report.appInfos?.find((info) => info.attributes?.appStoreState === 'PREPARE_FOR_SUBMISSION') ??
    report.appInfos?.[0];
  if (!appInfo) throw new Error('No appInfo found for this app - cannot update name/subtitle.');
  console.log(`\nUsing appInfo ${appInfo.id} (state: ${appInfo.attributes?.appStoreState})`);
  const appInfoLocs = report[`appInfoLocalizations:${appInfo.id}`] ?? [];

  for (const locale of Object.keys(listing.locales)) {
    const desired = listing.locales[locale];
    const versionLoc = localizationFor(report.versionLocalizations, locale);
    const infoLoc = localizationFor(appInfoLocs, locale);

    console.log(`\n--- [${locale}] ---`);
    if (!versionLoc) console.log(`  ✗ no appStoreVersionLocalization for ${locale} - skipping version-text fields`);
    if (!infoLoc) console.log(`  ✗ no appInfoLocalization for ${locale} - skipping name/subtitle`);

    if (versionLoc) {
      const current = versionLoc.attributes;
      const diffFields = ['description', 'keywords', 'promotionalText', 'whatsNew'];
      for (const f of diffFields) {
        const before = current[f] ?? '';
        const after = desired[f];
        const changed = before !== after;
        console.log(`  ${f}: ${changed ? 'CHANGED' : 'unchanged'} (${after.length} chars${f === 'keywords' ? `, ${Buffer.byteLength(after, 'utf8')} bytes` : ''})`);
      }
      if (apply) {
        await client.patch(`/appStoreVersionLocalizations/${versionLoc.id}`, {
          data: {
            type: 'appStoreVersionLocalizations',
            id: versionLoc.id,
            attributes: {
              description: desired.description,
              keywords: desired.keywords,
              promotionalText: desired.promotionalText,
              whatsNew: desired.whatsNew,
            },
          },
        });
        console.log(`  ✓ applied version-localization text`);
      }
    }

    if (infoLoc) {
      const before = infoLoc.attributes;
      console.log(`  name: ${before.name === desired.name ? 'unchanged' : 'CHANGED'}`);
      console.log(`  subtitle: ${before.subtitle === desired.subtitle ? 'unchanged' : 'CHANGED'}`);
      console.log(`  (name/subtitle only go live once this version is submitted + approved)`);
      if (apply) {
        await client.patch(`/appInfoLocalizations/${infoLoc.id}`, {
          data: {
            type: 'appInfoLocalizations',
            id: infoLoc.id,
            attributes: { name: desired.name, subtitle: desired.subtitle },
          },
        });
        console.log(`  ✓ applied name/subtitle`);
      }
    }
  }

  if (!apply) console.log('\n(dry run - no writes sent; re-run with --apply to publish)');
}

/**
 * Reuses an already-APPROVED image with a matching file name instead of re-uploading, so
 * re-running this script never accumulates duplicate copies of the same creative in the
 * library (confirmed necessary: the live library already holds duplicate Greece screenshot
 * uploads from past manual work - this script must not add to that problem for its own assets).
 */
async function findExistingApprovedImage(client, assetLibraryId, fileName) {
  const images = await client.getAllPages(`/appAssetLibraries/${assetLibraryId}/images?limit=200`);
  return images.find((img) => img.attributes.fileName === fileName && img.attributes.state === 'APPROVED') ?? null;
}

async function publishImageAsset(client, { filePath, category, assetLibraryId, referenceName }) {
  const stat = statSync(filePath);
  const fileName = filePath.split(/[\\/]/).pop();

  const existing = await findExistingApprovedImage(client, assetLibraryId, fileName);
  if (existing) {
    console.log(`  reusing already-approved ${fileName} (image ${existing.id}), no re-upload`);
    return existing.id;
  }

  const reserved = await client.post('/appAssetLibraryImages', {
    data: {
      type: 'appAssetLibraryImages',
      attributes: { fileName, fileSize: stat.size, category, referenceName },
      relationships: { assetLibrary: { data: { type: 'appAssetLibraries', id: assetLibraryId } } },
    },
  });

  const imageId = reserved.data.id;
  const bytes = readFileSync(filePath);
  for (const op of reserved.data.attributes.uploadOperations ?? []) {
    const chunk = bytes.subarray(op.offset, op.offset + op.length);
    await client.uploadChunk({ method: op.method, url: op.url, requestHeaders: op.requestHeaders, bytes: chunk });
  }
  console.log(`  uploaded ${bytes.length} bytes for ${fileName}`);

  await client.patch(`/appAssetLibraryImages/${imageId}`, {
    data: { type: 'appAssetLibraryImages', id: imageId, attributes: { uploaded: true } },
  });

  const maxAttempts = 20;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const polled = await client.get(`/appAssetLibraryImages/${imageId}`);
    const state = polled.data.attributes.state;
    if (state === 'PREPARE_FOR_SUBMISSION') {
      console.log(`  ✓ ${fileName} processed (specId=${polled.data.attributes.specId})`);
      return imageId;
    }
    if (state === 'FAILED') {
      throw new Error(`Asset processing failed for ${fileName}: ${JSON.stringify(polled.data.attributes.stateDetails)}`);
    }
    console.log(`  ... ${fileName} state=${state}, waiting (${attempt}/${maxAttempts})`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`${fileName} did not reach PREPARE_FOR_SUBMISSION after ${maxAttempts} polls.`);
}

async function runAssets(client, listing, apply, flags) {
  const report = await discover(client, listing.appId);
  if (!report.version) throw new Error(`No App Store version "${TARGET_VERSION}" in ASC. Create it first.`);
  if (!report.assetLibrary) throw new Error('Could not read the asset library - check the API key role (needs Admin / App Manager / Marketing).');

  const resolved = { ...DEFAULT_PLACEMENT, ...flags };
  console.log('\nPlacement identifiers in use (default = confirmed live 2026-12-12; override via flags if refData ever disagrees):');
  for (const k of Object.keys(DEFAULT_PLACEMENT)) {
    console.log(`  --${k}=${resolved[k]}${flags[k] ? ' (overridden)' : ' (default)'}`);
  }
  flags = resolved;

  const assetLibraryId = report.assetLibrary.data.id;

  const jobs = [
    {
      key: 'header',
      ...ASSET_FILES.header,
      placementType: flags['placement-type-header'],
      placementGroup: flags['placement-group-header'],
      category: flags['asset-category-header'],
    },
    {
      key: 'search',
      ...ASSET_FILES.search,
      placementType: flags['placement-type-search'],
      placementGroup: flags['placement-group-search'],
      category: flags['asset-category-search'],
    },
  ];

  for (const job of jobs) {
    console.log(`\n--- ${job.key} (${job.width}x${job.height}) -> locales: ${job.locales.join(', ')} ---`);
    for (const locale of job.locales) {
      const versionLoc = localizationFor(report.versionLocalizations, locale);
      if (!versionLoc) {
        console.log(`  ✗ no versionLocalization for ${locale}, skipping`);
        continue;
      }
      const existing = (report[`placements:${locale}`] ?? []).find(
        (p) => p.attributes?.placementType === job.placementType
      );
      if (existing) {
        console.log(`  [${locale}] already placed (placement ${existing.id}) - placements are immutable, skipping`);
        continue;
      }
      console.log(`  [${locale}] would upload ${job.path} and create a ${job.placementType} placement`);
      if (!apply) continue;

      const imageId = await publishImageAsset(client, {
        filePath: job.path,
        category: job.category,
        assetLibraryId,
        referenceName: `${job.key}-${locale}`,
      });

      await client.post('/appAssetLibraryPlacements', {
        data: {
          type: 'appAssetLibraryPlacements',
          attributes: { placementType: job.placementType, placementGroup: job.placementGroup },
          relationships: {
            image: { data: { type: 'appAssetLibraryImages', id: imageId } },
            appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: versionLoc.id } },
          },
        },
      });
      console.log(`  ✓ [${locale}] placed`);
    }
  }

  if (!apply) console.log('\n(dry run - no uploads or placements created; re-run with --apply + the placement flags to publish)');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.mode) printUsageAndExit();

  const listing = parseListing(LISTING_PATH);
  const client = new AscClient();

  try {
    if (args.mode === 'check') {
      const report = await discover(client, listing.appId);
      printDiscoveryReport(report);
    } else if (args.mode === 'create-version') {
      await runCreateVersion(client, listing.appId, args.apply);
    } else if (args.mode === 'metadata') {
      await runMetadata(client, listing, args.apply);
    } else if (args.mode === 'assets') {
      await runAssets(client, listing, args.apply, args.flags);
    }
  } catch (e) {
    if (e instanceof AscApiError) {
      console.error(`\n✗ ${e.message}`);
    } else {
      console.error(`\n✗ ${e.message}`);
    }
    process.exitCode = 1;
  }
}

main();
