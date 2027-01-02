---
name: project-status
description: Use when checking current Vacationist release status, open operational blockers, pending Tech Lead actions, or looking up which skill or archive reference covers a past feature, release batch, or incident.
---

# Vacationist Project Status & Open Items

Current snapshot updated on 2027-01-02 (`v1.43.4` implemented uncommitted; all 5 roadmap cards in `in_progress`, awaiting Tech Lead QA).

## Active Open Blockers & Tech Lead Actions

1. **Product Hunt launch gate (`REVIEW_SCHEMA_MIN = 25`):**
   Repo side is prepared (`marketing/product-hunt-launch.md`), gated on reaching 25 combined store ratings (currently 19 as of 2027-01-02 in `marketing/site/store-ratings.json`: Play 4.94 × 17 automated via GCS bucket + App Store 5.0 × 2). Run `npm run reviews:outreach` and `npm run ratings:sync`.
2. **Quarterly "ask the engines" GEO citation audit:**
   Manual prompt protocol in `marketing/seo-strategy.md` §3 — scheduled for 2026-12, needs human runs in ChatGPT, Perplexity, Claude, Google AI Overviews, and Copilot.
3. **Marketing site phone-width visual check (`/` and `/de/`):**
   Desktop visual check completed 2026-12-15; phone-width check including `#compare` table horizontal scroll flagged open in `marketing/seo-strategy.md` (verify via Antigravity `browser` subagent).
4. **Play Data Safety & App Store Privacy (`engineering/play_data_safety.md`, `engineering/app_store_privacy.md`):**
   Play Console Data Safety form submitted 2027-01-02; Sentry Replay masking confirmed in Dashboard (2027-01-02); Android Reddit CAPI opt-in consent banner + Profile → Privacy switch implemented (Option B, 2027-01-02) with EN/DE privacy policies updated. `engineering/app_store_privacy.md` created for App Store Connect submission.
5. **Contact-graph matching (`growth-ideas.md` §3.1):**
   **Parked (2026-12-16)** — build nothing. Blocked by Play's 2027-01-27 Contacts Permission policy and BGH "Freunde finden". See [[contact-matching-parked]].
6. **Apple iOS 27 SDK deadline:**
   App Store Connect requires iOS 27 SDK (Xcode 27+) starting April 2027. **Repo side landed on `main` (`v1.42.0` / Expo SDK 58, `86fb1ca`):** once the full iOS production build is shipped to App Store Connect, this deadline is satisfied. See [[apple-ios27-sdk-deadline]].
7. **Connect existing Account physical-device pass (closed 2027-01-02):**
   Verified working on physical device by Tech Lead (2027-01-02). See `.agents/skills/release-history/references/v1-39-11-connect-account-fix.md`.
8. **Prod device/QA checks from earlier batches:**
   - v1.35.0 Zero-Tap Sign-In: verified working by Tech Lead on 2027-01-02 (`release-history/references/v1-35-0-batch.md`).
   - v1.39.0 / v1.39.5 / v1.39.10–v1.41.0: physical device offline & multi-organizer QA.

## Recent Shipped / Active Work (`v1.42.0` → `v1.43.4`)

- **`2027-01-02` — Full Security Audit & Formal Verification (applied on dev + prod; client/tests uncommitted):**
  - Migrations `20270102170000_security_audit_privileges_and_rls.sql` and `20270102180000_security_audit_concurrency_and_integrity.sql` live on dev + prod (`drifted_trips: 27 -> 0`, 0 duplicate overloads, `function_search_path_mutable: 0`, only 4 allowlisted anon `SECURITY DEFINER` RPCs).
  - All 14 Edge Functions hardened with `_shared/{constantTimeEqual,env,cors}.ts` and deployed identically to dev + prod (14/14 smoke tests green).
  - Client/API fixes applied (strict captcha redirect allowlist, auth artifact purge on sign-out/user-switch, Sentry URL redaction + sensitive-screen screenshot stripping, `anon-key-fallback-guard` sweep, recipe dupe/ownership fixes, `CHAT_SCOPE`/`VOTING_SCOPE`, `isMutationBusy()`, hardcoded colors, removed all `as any` casts in `packages/api/src/`).
  - Tech Lead items from audit (closed 2027-01-02): `auth_leaked_password_protection` intentionally kept off (Supabase Free plan; app is 100% passwordless). `GOOGLE_WEB_CLIENT_ID` and `GOOGLE_IOS_CLIENT_ID` set via CLI on both dev and prod; verified all 24 secrets including `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY`, and `ANALYTICS_VISITOR_HASH_SALT` present on both. (The 1-function `authenticated_security_definer_function_executable` diff `147` dev vs `148` prod was identified as Supabase's built-in `rls_auto_enable()` event trigger helper on prod.)

- **`v1.43.4` — Unread Chat & Tab Activity Dots, Retry Failed Chat Messages, Automatic Voting Deadlines & 3h Reminders (implemented, uncommitted, all 5 roadmap cards in `in_progress`):**
  - Migrations `20270102140000_trip_tab_unread_reads.sql` and `20270102150000_voting_deadlines_and_reminders.sql` live on dev + prod (ledger versions aligned, `database.types.ts` regenerated, `engineering/supabase.md` updated).
  - Unread watermarks (`public.trip_tab_reads`, `get_trip_tab_unread`, `mark_trip_tab_seen`, `get_my_trips_unread_summary`) with baseline seed for existing members; red unread dots on all 11 trip tabs, native `Menu` pill + rows, and `TripCard` (including unread chat indicator).
  - Persisted `failedChatMessagesStore` + `optimisticRehydrate` for `createTripMessage` + `queuedFailure` capture + targeted rollback + single-tap retry/discard UI in `ChatTab` / `ChatMessageRow` / `MessageActionsSheet`.
  - Voting deadlines (`voting_closes_at`, `voting_deadline_reminded_at`) across `activities`, `accommodations`, and `transfer_flights` + 5-min `pg_cron` jobs (`close-expired-votes` force-closes & clears `group_blocker`; `create-voting-deadline-reminders` notifies non-voters 3h before close honoring `reminder` pref). `push-notification` v54 deployed to dev + prod; `sw.js`, `NotificationItem`, `resolveNotificationPath`, `VotingDeadlineField`, `VotingDeadlineBadge`, all 6 create/edit sheets, 3 cards, and `VoteSheet` wired.
  - Bumped `apps/mobile/app.config.ts` version to `1.43.4`.

- **`v1.43.2` — Blind Voting, Mystery Activities, Shareable Highlight & Vote Cards, Post-Trip Debrief & Next-Trip Spark (roadmap cards `shipped`, uncommitted pending Tech Lead commit/rollout):**
  - Migration `20261226220000_blind_voting_and_mystery_activities.sql` live on dev + prod (types regenerated, CLI re-linked to dev): blind voting RLS + auto-reveal triggers + aggregate count RPC (`get_trip_blind_vote_counts`) + organizer reveal RPCs + mystery surprise activity columns + push reminder masking.
  - Pure utils (`blindVoting.ts`, `mysteryActivity.ts`, `postTripDebrief.ts`) with Vitest coverage; `mapsRoute.ts` and `tripMarkdown.ts` mask unrevealed surprises for non-organizers.
  - Upgraded `TripHighlightSheet` with Highlights / Active Votes mode toggle, include-join-link toggle, native `view-shot` + web HTML5 `<canvas>` 2x HiDPI PNG renderer (`renderCardToPngWeb.ts`), `wa.me` WhatsApp launcher, and copy caption/link; removed `Platform.OS !== 'web'` gate on Overview; added open-vote share banners on Activities & Accommodations.
  - Added `PostTripDebriefCard` on completed trips (reusing `computeSettlements` creditor-AND-debtor rule) linking to Share Recap Card, Expenses, and `/trip/create?fromTripId=<id>` crew/currency prefill.
  - Bumped `apps/mobile/app.config.ts` and `marketing/site/build.mjs` `APP_VERSION` to `1.43.2`.

- **`v1.43.1` — Dream Drafts, Trip Readiness, Co-Author Credits, Link Previews & Maps Routes (shipped):**
  - No-Date Dream Drafts (`20261223100000_no_date_dream_drafts.sql` live on dev + prod): nullable `trips.start_date`/`end_date` with paired invariant, activities stay unscheduled until dates are set, active drafts suppress planning nudges, null-safe calendar/costs/export/highlight flows.
  - Trip Readiness Progress Bar on Overview (`Invite friends` → conditional `Lock in trip dates` → `Choose accommodation` → `Add activities` → `Set a budget`, per-trip MMKV/localStorage dismissal).
  - Co-Author Credits on winning activities & accommodations (multi-member trips only, resolved from `useTripMembers` cache, hides deleted/former members).
  - Smart Link Previews (`20261223110000_link_preview_metadata.sql` + SSRF-hardened `fetch-link-preview` Edge Function live on dev + prod, empty-title auto-fill, EN/DE privacy policy note) & one-tap today/day stops launcher for Google Maps / Apple Maps. Also fixed pre-existing optimistic `maps_url: null` bug in `useCreateActivity`.
  - Bumped `apps/mobile/app.config.ts` and `marketing/site/build.mjs` `APP_VERSION` to `1.43.1`. All 4 roadmap cards moved to `shipped`.

- **`v1.43.0` — Public Feature Roadmap (implemented, uncommitted, awaiting Tech Lead QA):**
  - Web-only public Kanban board (`web.vacationist.app/roadmap`) and dedicated shareable pages (`/roadmap/feature/<id>`) with `AuthGate` exemption, `Ideas` / `Planned` / `In Progress` / `Shipped` columns, `target_version` tagging & filtering (shared across multiple features), anonymous/authed upvoting, Magic Wand FAB above `+` on the Trips start screen (native opens browser, web navigates to `/roadmap?request=1`), registered-user-only feature requests (`3 / 24h` per user + global `15 / 24h` Resend circuit breaker, `20261219140000_roadmap_request_auth_and_quota.sql`), two-stage Resend emails (`submit-feature-request` → `meetdeep.de@gmail.com`; `notify-roadmap-requester` → requester link email), server-enforced `tdkiodok@gmail.com` admin controls, CLI helper (`scripts/roadmap-admin.mjs`), and two agent skills (`[[new-feature]]`, `[[roadmap-board]]`).
  - Switched `web.output` in `apps/mobile/app.config.ts` from `'static'` to `'single'` (HTML shell migrated to `apps/mobile/public/index.html`, `app/+html.tsx` removed) to permanently fix Expo SDK 58's local dev-SSR OOM leak.
  - Migrations `20261219120000_create_public_roadmap.sql` and `20261219140000_roadmap_request_auth_and_quota.sql`, plus both Edge Functions, deployed to dev (`aejywkbkcwyanhyzhrle`) and prod (`fsfsqghbejwvgxujoyne`). Privacy policies (EN/DE) updated for feature requests and Resend; `APP_VERSION` synced to `1.43.0`.
- **`v1.42.1` (A1 + A2 + A3) — Pushed & building:**
  - Monthly store rating nudge (Cycle 1 native auto + Cycle 2+ neutral `StoreRatingSheet`), structured trip destination picker (`20261219100000_add_trip_destination.sql` live on dev + prod + `create-example-trip` redeployed), and side-by-side Invite People row.

- **`v1.42.0` / Expo SDK 58 + 90/90 Dependabot alerts (`86fb1ca`, `29be9b6`):**
  - Full Expo SDK 55 → 58 upgrade (`expo@^58.1.4`, `react-native@0.88.2`, `react@19.3.0`, `expo-router@~58.1.1`, `react-native-gesture-handler@~3.3.0`, `react-native-reanimated@4.7.1`, `react-native-worklets@0.13.3`, `nativewind@^4.2.7`, `typescript@~6.0.3`, `zod@^4.6.7`, `i18next@^26.7.2`, `react-i18next@^17.1.13`, `sharp@^0.35.6`, `node-gyp@^13.2.0`; removed unused `sharp-cli` and `@react-navigation/native`). Minimal `overrides` in root `package.json`: `css-select@^7.0.0`, `@expo/fingerprint -> minimatch@^11.0.18`, `@sentry/bundler-plugins -> glob@^14.0.9` (0 `npm audit` vulnerabilities, 0/90 Dependabot alerts remaining).
  - Code & config adaptations: migrated `expo-calendar` imports to `expo-calendar/legacy`, removed stale Android SDK 36 pins from `apps/mobile/app.config.ts`, updated `apps/mobile/app/+html.tsx` to render `useServerDocumentContext()` for SDK 58 SSR, updated RN 0.88 / TanStack Query `5.108.9` types, synced `APP_VERSION = '1.42.0'` + rebuilt `docs/`, and added SSR-safe `apps/mobile/src/utils/webLocalStorage.ts` guards across 7 helpers + `mmkvStorage.web.ts` to fix the Vercel static-export build (`29be9b6`).
  - Build/upload tooling: added `.easignore` (44 MB → 11.2 MB uncompressed) and `scripts/eas-throttled.mjs` (zero-dependency 15 Mbit/s default local `CONNECT` proxy wired into root EAS scripts).
  - **Status:** `web.vacationist.app` is live on `v1.42.0`; Android dev build green on EAS and tested on device; full Android/iOS production store builds & submission in progress / pending Tech Lead confirmation.
- **`v1.41.1` fixes (`d273ab9`, `8bc64a1`):**
  - `create-example-trip` bulk-insert explicit `documents_enabled: false` + AST regression test, `restore-credential` challenge-matching + single-flight/sign-out epoch guard, ES2022/23 web array polyfills, and skipping Vercel tools on CAPTCHA routes.

- **Apple Sign-In revocation secret (`APPLE_PRIVATE_KEY`) fixed on dev + prod (2026-12-17):** Full `AuthKey_U97P89Z82R.p8` PEM uploaded, SHA-256-verified on both projects (`ec873d8d...`), and live-tested/confirmed working by the Tech Lead, closing the 2026-12-14 blocker (see [[supabase-multiline-secrets-windows]]).

- **Phases 0–9, 10, 12, 13–23:** Core app, web app (`web.vacationist.app`), iOS App Store (`id6800049398`), Android Play Store (`com.vacationist.mobile`), encrypted travel docs + trip chat, offline mode (7-day window + `MUTATION_QUEUE_v1`), multi-currency, multiple organizers, round-trip ticket legs, guest→account conversion, invite-a-friend growth loop, and App Store Connect API publishing (`app-store/listing.md`) are all landed on `main`.
- **First-launch Tutorial:** Permanently removed 2026-12-12 (`99563ba`, orphaned files cleaned up). Replaced by `NotificationPermissionBanner` on Profile. See [[no-first-launch-tutorial]].
- **Marketing site (`vacationist.app`):** Generated from 94 Markdown files (`marketing/site/content/`) via `npm run build:site`; includes interactive vote demo, split calculator, `/features/chat/`, `/for/event-organizers/`, `/for/student-groups/`, `/changelog/`, privacy-101 post, and Cloudflare immutable `/assets/*` caching (`6ccd536`, `fcc9a30`, `1aa3720`).
- **Pro / Monetization tier:** Spec only (`engineering/implementation_guide.md` §11 / `software_engineering_guide.md` §1b). **No `is_pro`, no day quota, no RevenueCat, and no paywall exist in code**; Pro is planned ~500 MAU. Never advertise Pro on the marketing site.

## Key Architecture Summary

- **Layer Build Order:** `DB migration → Types (@vacationist/types) → Service (@vacationist/api) → Hook → Component → Screen`
- **State Split:** TanStack Query = server data; Zustand = UI/session/theme/toast only.
- **Themes:** `dark`, `light`, `system`, `colorful` (design for `colorful` first).
- **Dates:** Floating wall-clock digits (`dayjs.utc()` for DATE, `formatNaiveTimestamp` for naive TIMESTAMPTZ); never `dayjs.tz()` on user-entered values.
- **Supabase Client Isolation:** Only `@vacationist/api` imports Supabase; all writes use `getUserIdOfflineSafe()`; authenticated reads apply `trustEmptyList()` / `trustNullResult()`.

## Where to Find Historical Details

- Release batches (`v1.33.0`–`v1.41.0`, `phase12`, `release-v1`, `security-hardening-*`, `batch-june2026`): see `.agents/skills/release-history/SKILL.md` and `references/`.
- Marketing passes (`phase10`, `marketing-v1-33/34`, `seo-aeo-*`, `geo-structure-*`, `marketing-remediation-*`, `growth-brainstorm-part1-*`): see `.agents/skills/marketing-pass-history/SKILL.md` and `references/`.
- Incident & engineering guardrail skills live directly under `.agents/skills/<name>/SKILL.md`.
