---
name: release-strategy
description: Use before bumping app.config.ts version, running EAS builds or OTA updates (eas build/update/submit), executing the pre-release checklist, managing Play Store or App Store phased rollouts, deploying to Vercel (web.vacationist.app), or updating Android Play Data Safety disclosures.
---

# Release Strategy & Deployment

## Version Numbering (`apps/mobile/app.config.ts`)

| Bump | When | Delivery |
|------|------|----------|
| PATCH `1.0.x` | Bug fixes, no native/plugin changes | OTA update |
| MINOR `1.x.0` | New features, UI, dependency upgrades | Full Play Store + App Store build |
| MAJOR `x.0.0` | Breaking architecture change | Full Play Store + App Store build |

- Build number is managed by EAS remotely (`autoIncrement: true`) — never edit it manually.
- **On EVERY version bump (patch included):** also bump `APP_VERSION` in `marketing/site/build.mjs` and rebuild (`npm run build:site`), or `npm run test:site` will fail its `softwareVersion` drift check against `app.config.ts`.
- **Android Play Data Safety (`engineering/play_data_safety.md`):** any feature adding a new data flow or third-party SDK in the Android bundle must update `engineering/play_data_safety.md` in the same commit.

## OTA Updates (`expo-updates`)

`runtimeVersion.policy: "fingerprint"` — OTA only delivers to builds with a matching native fingerprint.

```bash
eas update --branch production --environment production --message "fix: <description>"
eas update --branch preview --environment preview --message "fix: <description>"
eas update:list --branch production --limit 5
```

- **Use OTA for:** bug fixes, text/copy changes, non-native UI, TanStack Query tweaks.
- **Full build required for:** new native modules (`apps/mobile/modules/`), Expo plugin changes, SDK upgrades, `app.config.ts` plugin additions.

## Full Build Pipeline

```bash
npm run typecheck                                # must exit 0
eas build --profile preview --platform android   # test on device first
eas build --profile production --platform android
eas submit --profile production --platform android

eas build --profile preview --platform ios       # test via TestFlight/internal first
eas build --profile production --platform ios
eas submit --profile production --platform ios
```

## Pre-Release Checklist

- [ ] `npm run typecheck` exits 0 and `npm test` passes
- [ ] Preview APK tested on a physical Android device
- [ ] Preview iOS build tested via TestFlight (or `development-simulator` profile) on a physical device
- [ ] Google Sign-In completes successfully (Android + iOS)
- [ ] Sign in with Apple completes successfully, incl. account-deletion token revocation (iOS only — see `engineering/supabase.md` 2026-08-10)
- [ ] Push notification delivered end-to-end (prod Supabase → device)
- [ ] Travel document encrypt → biometric unlock → decrypt works
- [ ] `version` bumped in `app.config.ts` (and `APP_VERSION` synced in `marketing/site/build.mjs`)
- [ ] Web build passes: `npm run web:export`

## Play Store Rollout

| Stage | Rollout % | Hold | Promote when |
|-------|-----------|------|--------------|
| Initial | 10% | 24 h | Crash rate < 0.5% |
| Mid | 50% | 24 h | Crash rate still < 0.5% |
| Full | 100% | — | — |

**Halt immediately if:** Sentry crash rate > 1% of sessions, or Play Console ANR rate crosses Android Vitals "bad behaviour" threshold.
For confirmed PATCH hotfixes: skip staging, go straight to 100%.

## App Store Rollout

App Store Connect's phased release is a fixed 7-day ramp (1% → 100% over Days 1–7, non-configurable percentages) rather than Play's manual-gate stages — the only lever is **pausing** it.

| Day | Approx. rollout % (Apple-fixed) | Action |
|-----|----------------------------------|--------|
| 1–3 | 1% → 10% | Watch Sentry iOS crash rate + Xcode Organizer closely |
| 4–7 | 20% → 100% | Continue monitoring; pause if thresholds are crossed |

**Halt immediately if:** Sentry crash rate > 1% of iOS sessions, or Xcode Organizer flags a spike in crashes/hangs — pause the phased release in App Store Connect (freezes the ramp at its current %).
For confirmed PATCH hotfixes: phased release can be disabled per-submission in App Store Connect to go to 100% immediately.
**Review turnaround:** App Store review typically takes 24–48 h before rollout starts — factor this into hotfix timing.

## Web Deployment (`web.vacationist.app` via Vercel)

Every push to `main` triggers an automatic production deployment to `web.vacationist.app`. Vercel config is in `vercel.json` — do not override in the dashboard.

- **`web.vacationist.app` is deliberately noindexed** (`public/robots.txt` full `Disallow: /`, `<meta name="robots" content="noindex, nofollow">` in `apps/mobile/public/index.html`, `X-Robots-Tag` header in `vercel.json`) — it's the authenticated app, not a marketing surface (`vacationist.app` on GitHub Pages is the sole SEO target). Never add it to a sitemap or loosen robots rules without Tech Lead approval.
- **SPA output (`web.output: 'single'`):** switched from `'static'` to `'single'` in `v1.43.0` to eliminate Expo SDK 58's dev-server Node SSR memory leak (`@expo/router-server`) and match `vercel.json`'s `/(.*) → /index.html` rewrite 1:1. HTML shell lives at `apps/mobile/public/index.html` (`app/+html.tsx` removed).
- **Known LCP issue (unresolved):** the web export ships as one monolithic Metro bundle (~1.4 MB Brotli-compressed, ~5.8 MB raw) with no route-level code-splitting. Fixing it requires verified research into Expo Router route-level lazy bundling (never guess Metro/Expo config flags). Immutable-asset caching (`/_expo/static/(.*)` → `max-age=31536000, immutable` in `vercel.json`) is already live.
