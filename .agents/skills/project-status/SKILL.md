---
name: project-status
description: Use when checking current Vacationist release status, open operational blockers, pending Tech Lead actions, or looking up which skill or archive reference covers a past feature, release batch, or incident.
---

# Vacationist Project Status & Open Items

Current snapshot reconciled against git `main` HEAD (`f1e5f80`, working tree clean) on 2026-12-17.

## Active Open Blockers & Tech Lead Actions

1. **Prod `APPLE_PRIVATE_KEY` fails PKCS#8 import (HIGH — Apple Sign-In / Guideline 5.1.1(v)):**
   `apple-token-exchange` and `revoke-apple-token` Edge Functions fail on prod when importing `APPLE_PRIVATE_KEY` (`engineering/supabase.md`, 2026-12-14 entry). Needs manual `.p8` re-export and `npx supabase secrets set` by the Tech Lead.
2. **Product Hunt launch gate (`REVIEW_SCHEMA_MIN = 25`):**
   Repo side is prepared (`marketing/product-hunt-launch.md`), gated on reaching 25 combined store ratings (currently 16 as of 2026-12-15 in `marketing/site/store-ratings.json`). Run `npm run reviews:outreach` and `npm run ratings:sync`.
3. **Quarterly "ask the engines" GEO citation audit:**
   Manual prompt protocol in `marketing/seo-strategy.md` §3 — scheduled for 2026-12, needs human runs in ChatGPT, Perplexity, Claude, Google AI Overviews, and Copilot.
4. **Marketing site phone-width visual check (`/` and `/de/`):**
   Desktop visual check completed 2026-12-15; phone-width check including `#compare` table horizontal scroll flagged open in `marketing/seo-strategy.md` (verify via Antigravity `browser` subagent).
5. **Play Data Safety doc refresh (`engineering/play_data_safety.md`):**
   Still reflects v1.29.1 Sentry sample rates and lacks post-Aug-2026 Android flows (Restore Credentials, uploaded receipts/tickets/activity docs, invite-a-friend attribution) plus two unresolved Tech Lead legal calls (Sentry replay masking; native Reddit CAPI consent).
6. **Contact-graph matching (`growth-ideas.md` §3.1):**
   **Parked (2026-12-16)** — build nothing. Blocked by Play's 2027-01-27 Contacts Permission policy and BGH "Freunde finden". See [[contact-matching-parked]].
7. **Apple iOS 27 SDK deadline:**
   App Store Connect requires iOS 27 SDK (Xcode 27+) starting April 2027 — fold into next Expo/native upgrade. See [[apple-ios27-sdk-deadline]].
8. **Connect existing Account physical-device pass:**
   v1.39.11 Dashboard toggle (`security_manual_linking_enabled`) applied by Tech Lead on dev/prod; physical-device test of Connect fast path, merge path, and Disconnect remains pending. See `.agents/skills/release-history/references/v1-39-11-connect-account-fix.md`.
9. **Prod device/QA checks from earlier batches:**
   - v1.35.0 Zero-Tap Sign-In: Google backup / D2D transfer restore test on preview/prod build (`release-history/references/v1-35-0-batch.md`).
   - v1.39.0 / v1.39.5 / v1.39.10–v1.41.0: physical device offline & multi-organizer QA.

## Recent Shipped / Committed State on `main` (v1.41.0)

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
