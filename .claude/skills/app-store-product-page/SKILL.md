---
name: app-store-product-page
description: Use before touching the Apple App Store product page - app-store/listing.md, scripts/appstore-publish.mjs, app-store/creative-assets/, or anything described as "update the App Store listing" - and before creating any App Store Connect API key or script. Supersedes ios-app-store-rollout decision 4 for metadata only.
---

# App Store Connect product page via the API (2026-12-12)

The v1.41.0 product-page refresh replaced hand-typing into App Store Connect with a scripted,
repeatable publish from a repo-versioned source file. This **overrides**
[[ios-app-store-rollout]] decision 4 ("no repo-side `app-store/` listing folder... ASC metadata
managed directly in ASC") for metadata specifically - that skill's other three decisions (QR,
dual store badges, store-neutral rating copy) are untouched and still stand.

## What exists now

- **`app-store/listing.md`** - the source of truth for App Name, Subtitle, Promotional Text,
  Description, Keywords, and What's New, EN + DE. Same shape as `play-store/listing.md` but with
  ASC's own fields and limits.
- **`scripts/appstore-publish.mjs`** + **`scripts/lib/ascClient.mjs`** +
  **`scripts/lib/listingParser.mjs`** - the publisher. `npm run appstore:publish -- <mode>`.
- **`app-store/creative-assets/`** - the two iOS 27+ Header/Search-Results PNGs, now live
  (placed 2026-12-12). Its README documents both the API path and the manual ASC-UI fallback.

## Modes

`--check` (read-only, always safe) → `--metadata [--apply]` (text fields) → `--assets [--apply]`
(creative images + placements). Dry run is the default; `--apply` is required to write anything.
**Never** auto-submits for App Review - that stays a manual, explicit Tech Lead action in the UI.

## Credentials

`ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_P8_PATH` in the environment only. Never in a tracked file,
never logged, never printed. The key needs Admin / App Manager / Marketing / Account Holder role
for Asset Library access (lesser roles 403 on the asset endpoints specifically).

## Traps hit building this, worth not re-discovering

- **ES256 JWT needs `dsaEncoding: 'ieee-p1363'`** in `createSign(...).sign({ key, dsaEncoding })`.
  Node's default DER signature encoding is silently rejected by Apple with a bare 401 - no error
  detail pointing at the real cause.
- **Keywords are capped at 100 *bytes*, not characters.** German text in particular blows this
  cap fast; check `Buffer.byteLength(s, 'utf8')`, not `.length`.
- **ASC's Description field rejects emoji outright** (`ENTITY_ERROR.ATTRIBUTE.INVALID.INVALID_CHARACTERS`),
  unlike Play Store's description, which is emoji-fine. `app-store/listing.md` uses uppercase
  plain-text section headers (`VOTE, DON'T ARGUE`) instead of emoji bullets for this reason - do
  not reintroduce emoji into this file's Description fields.
- **A single `\n` inside a markdown field body is preserved literally** by `listingParser.mjs`'s
  `buf.join('\n')` - intentional for Description (header line + body line), a bug for a field like
  Promotional Text that should be one continuous sentence. Keep single-field values on one
  physical line in the `.md` source unless a literal line break is actually wanted.
- **An app can have two `appInfo` rows at once** - one `READY_FOR_SALE` (the live listing) and one
  `PREPARE_FOR_SUBMISSION` (the pending version). Picking `appInfos[0]` is a real bug: pick the
  `PREPARE_FOR_SUBMISSION` one, or a PATCH silently writes to the wrong (already-live) row while
  reporting against the one you meant to check. `runMetadata()` in `appstore-publish.mjs` does
  this correctly now; don't regress it.
- **Placements are immutable and the header/search groups cap at 1 per locale** (`DEFAULT_PROFILE`,
  `maxCount: 1`, confirmed live via `appAssetLibraryRefData`). Re-running the publish script must
  detect an existing placement and skip, not retry - a blind retry 409s. Replacing an asset means
  delete-the-placement-then-create-new, never a PATCH (none exists).
- **Deleting a placement does not require an editable (non-approved) parent version** - confirmed
  by deleting placements directly off a live `READY_FOR_SALE` version with no error. *Adding* one
  to an approved version does 409 (`STATE_ERROR.INVALID_STATE`) per Apple's docs; deletion is not
  symmetric with creation here.
- **Confirmed placement identifiers for this app** (read live from `appAssetLibraryRefData`,
  `APP_STORE_VERSIONS` feature, 2026-12-12 - these are now the script's defaults, still
  overridable via `--placement-type-header` etc. if Apple ever changes them): header specId
  `1eb43b80-e0b7-4d96-bd32-47a42a8c5fed`, search specId `d2ffa3b7-6c55-5cdf-8512-229d92791333`,
  both `placementGroup: DEFAULT_PROFILE`, `category: CREATIVE_ASSETS`.
- **Always dedupe images by file name before uploading** (`findExistingApprovedImage()`) - the
  live Asset Library already held duplicate copies of several Greece screenshots from past manual
  work before this script ever ran; don't make that worse for header/search.

## A real production bug this work caught (not caused)

While placing the header + search-results assets for the first time via the API, discovery
showed both had actually been uploaded already (2026-10-18, state `APPROVED`) and were **already
placed on `de-DE`, not `en-US`** - live on the production, `READY_FOR_SALE` 1.40.0 version since
at least 2026-12-02 (confirmed via the placement's own `createdDate`). Since the search-results
card has English text baked into the image, this meant the **live German** App Store product
page had been showing an English-language search card for roughly ten days, undocumented
anywhere in the repo. Likely cause: manual ASC-UI testing of the **Preview** tool (the
creative-assets README already warns "always check Preview... before publishing") that got left
in a published state. Fixed by deleting both placements (confirmed deletable even on the live,
approved version - see above) before placing the correct ones: header on both locales (it's
text-free by design), search on en-US only (no de-DE asset exists).

**Takeaway:** `--check` before any `--assets --apply` run is not optional - it is how this was
caught. Never assume a repo doc's "not yet uploaded" status is still true for a production
system without checking first.

## Also corrected this session

`growth-plan-2026-q4.md` Decision 2 ("App Store listing name - already done... same names, per
locale") did not match reality: the ASC **App Name** field has only ever been "Vacationist" - the
keyword phrase lived in **Subtitle**, which also had a live typo ("Group Trip Planer", missing
the second n, en-US only). **Tech Lead decision:** keep App Name as "Vacationist" (not widened to
"Vacationist Group Trip Planner"); the Tech Lead fixed the subtitle typo directly in the ASC UI.
`app-store/listing.md`'s App Name/Subtitle fields mirror that live state - do not "fix" them back
to match the stale growth-plan doc.

## How to apply

Before touching the product page, run `npm run appstore:publish -- --check` and read the report -
it is always safe (no writes) and is the only way to know what's actually live versus what any
doc here claims. Before adding a new field or asset type, check whether this skill or
`app-store/creative-assets/README.md` already covers it.
