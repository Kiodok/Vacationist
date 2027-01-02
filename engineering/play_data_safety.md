# Google Play Data Safety — Declaration Reference

**Purpose:** the exact, audited answer set for Play Console → **Policy → App content → Data safety**,
maintained so a future feature that adds a new data flow updates this doc in the same PR (see the
rule added to `GEMINI.md`). Written 2026-08-09 after v1.29.1 was rejected for an invalid Data
safety form (missing account-deletion URL, and the form under-declaring collected data — Google's
notice named **email address** specifically).

This document does not touch the Play Console form itself — that's a Tech Lead action, described
at the bottom. It exists so that action is a data-entry exercise against an already-verified list,
not a fresh audit under deadline pressure.

## Method

Every entry below was traced to the actual source in `apps/mobile` and its workspace dependencies
(`packages/api`, `packages/utils`, `packages/types`) — not inferred from `docs/privacy-policy.html`,
though the two should and do agree. "Shared" (Play's term) means sent to a company other than
Supabase (our processor) or Google/Firebase (the OS-level push transport) for that company's own
purposes — this is what triggers Play's stricter "third-party sharing" disclosure, distinct from
plain "collection".

## Data flows in the Android bundle

| # | Flow | Wired at | Data | Shared with a third party? |
|---|------|----------|------|------|
| 1 | Supabase (backend/auth/storage) | `packages/api/src/client.ts`, used throughout `packages/api/src` | Email, name, avatar, trip/activity/expense/shopping content, travel documents (partially encrypted at rest), IP at network level | No — processor, not a third party under Play's definition |
| 2 | Google Sign-In | `apps/mobile/src/features/auth/hooks/useGoogleSignIn.ts`, plugin in `app.config.ts` | OAuth ID token, email, profile | This is Play's **"OAuth" / sign-in via third-party account** checkbox — tick it |
| 3 | Sentry | `apps/mobile/src/utils/sentry.ts`, `@sentry/react-native/expo` plugin | Crash logs, stack traces, breadcrumbs (redacted URLs stripping `token`/`access_token`/`refresh_token`/`code`/`turnstile_token`), session replay (`maskAllText: true`, `maskAllImages: true`, 10% session + 20% on-error sample; `tracesSampleRate: 0`, `profilesSampleRate: 0`; **masking confirmed in Sentry Dashboard by Tech Lead on 2027-01-02**), screenshots on error (**stripped automatically while `MemberDocumentsSheet` / decrypted PII is active**), user id, trip id/role tags, device/app version, locale. Always-on (`enabled: !__DEV__`), no consent gate | **Yes** — Sentry (Functional Software Inc.) is a distinct company processing crash/diagnostic data for its own service delivery |
| 4 | Expo push + Firebase Cloud Messaging | `apps/mobile/src/features/notifications/utils/registerForPushNotifications.ts`, `packages/api/src/pushTokens.ts`, `google-services.json` | Device-specific push token | Push delivery infra (Expo/Google) — declare under **Device or other IDs**, not as marketing sharing |
| 5 | Cloudflare Turnstile | `apps/mobile/src/features/auth/components/TurnstileWidget.tsx` (WebView → `web.vacationist.app/captcha-embed.html`), fallback in `captchaBrowserFallback.ts` | IP address, browser/device challenge signals, sent to Cloudflare during login/signup/join | **Yes** — Cloudflare, purpose: **Fraud prevention, security, and compliance** |
| 6 | Reddit Conversions API (sign-up attribution) | `apps/mobile/src/features/consent/utils/trackSignUp.ts` → `supabase/functions/attribution-capi` → `ads-api.reddit.com` | Sign-up event, Play Install Referrer-derived `rdt_cid`/UTM params (`installReferrer.ts`), user-agent, a generated conversion ID, first-party user id. **Gated on explicit in-app opt-in (`ConsentBanner` on Android + Profile → Privacy toggle, implemented 2027-01-02)** | **Yes** — Reddit, purpose: **Advertising or marketing**. Server-to-server, but the payload is sourced from the device and reports a real user action, so it counts as sharing |
| 7 | Android Restore Credentials (Zero-Tap Sign-In) | `apps/mobile/modules/expo-restore-credentials/`, `apps/mobile/src/features/auth/utils/restoreCredential.ts`, `supabase/functions/restore-credential` | Opaque cryptographic restore key stored in Android Block Store / Google Cloud Backup, bound to user account | No — processor/OS-level credential restore (Supabase + Android OS backup) |
| 8 | Uploaded receipts, tickets, and activity documents | `apps/mobile/src/features/expenses/`, `transfer/`, `activities/`, Supabase Storage | User-selected PDF/image files attached to trip entities | No — processor (Supabase Storage), RLS-scoped to trip members (and creator-only for unrevealed mystery activities) |
| 9 | Smart Link Previews | `supabase/functions/fetch-link-preview` | User-submitted `https://` URL fetched server-side for Open Graph title/image/description metadata (SSRF-hardened) | No — server fetches target page directly without sending user PII |
| 10 | Invite-a-friend attribution | `apps/mobile/src/features/trips/`, `invite_tokens` / `redeem_invite_token` | First-party inviter/trip token association | No — first-party Supabase backend only |

## Not present in the Android bundle (verify before assuming otherwise)

- **Reddit client-side pixel** (`apps/mobile/src/utils/webPixel.ts`, `useConsentPixel.ts`) — `Platform.OS === 'web'`-guarded, no-ops on native.
- **Vercel Analytics / Speed Insights** — listed in `apps/mobile/package.json` but only imported from `VercelWebTools.web.tsx`; the platform-suffixed file is excluded from native Metro bundles. The unsuffixed `VercelWebTools.tsx` renders `null`.
- **First-party `analytics_events` logging** (`logAnalyticsEvent`, `packages/api/src/analytics.ts`) — the `track-event` Edge Function's CORS allowlist is web-origin-based and rejects native's originless requests in practice, so nothing in the Android bundle can post to it. `apps/mobile` call sites (`StoreBadges.tsx`, and the `trackFeatureEvent` helper wired into trip/invite/expense mutations for the Growth Plan Q4 2026 activation funnel) are all `Platform.OS === 'web'`-guarded and no-op on native — the events only fire from the `web.vacationist.app` build.

## Play Console taxonomy mapping

Minimum categories that must be checked "Yes, collected" (and "Shared" where marked):

- **Personal info → Name** — collected (flow 1)
- **Personal info → Email address** — collected (flow 1) — **this is the type Google's rejection named as undeclared; confirm it is checked**
- **Photos** — avatar (flow 1)
- **Personal identifiers** — travel document fields (flow 1)
- **App activity / Other user-generated content** — trips, notes, chat messages (flow 1)
- **App info and performance → Crash logs, Diagnostics** — collected (flow 1 telemetry) **and Shared** (flow 3, Sentry)
- **Device or other IDs** — push token (flow 4); Reddit click ID (flow 6) — **Shared**, purpose *Advertising or marketing*
- **Sign-in with a third-party account (OAuth)** — tick, per flow 2

## Resolved Tech Lead decisions (2027-01-02)

1. **Sentry session replay masking confirmed (2027-01-02):** Tech Lead confirmed in Sentry Dashboard that replay masking is active (`maskAllText: true`, `maskAllImages: true`), matching the client config, and error screenshots are stripped automatically while `MemberDocumentsSheet` (decrypted PII) is open.
2. **Android Reddit CAPI consent gate — Option B implemented (2027-01-02):** `ConsentBanner.tsx`, `consentStore.ts`, `useConsentPixel.ts`, `trackSignUp.ts`, and `profile.tsx` now prompt Android users with an optional opt-in banner (`"Ad measurement (optional)"`) and expose a **Profile → Privacy** switch. Nothing is claimed or sent to `attribution-capi` unless the user opts in (`decision === 'granted'`). iOS never fires Reddit attribution and never prompts.
3. **Play Console Data Safety form submitted (2027-01-02):** Submitted in Play Console against this reference. For Apple's parallel reference, see `engineering/app_store_privacy.md`.

## Play Console steps (Tech Lead action, not covered by this repo)

1. **Policy → App content → Data safety → Manage → Start.**
2. *"Does your app collect or share any of the required user data types?"* → **Yes**.
3. Walk each category in the taxonomy table above; for each, tick the purpose(s) — primarily *App
   functionality* for flows 1–2 and 4, *Fraud prevention/security* for flow 5, *Analytics* and
   *Advertising or marketing* for flows 3 and 6 respectively.
4. Tick **"Data is collected via OAuth"** (flow 2).
5. Under **Data deletion**, select "Users can request their data is deleted", and paste
   `https://vacationist.app/delete-account.html` into the account-deletion URL field. Requirements
   verified against [Google's account deletion policy](https://support.google.com/googleplay/android-developer/answer/13327111):
   functional, references the developer name as shown on the store listing (Gary Lude), states
   deletion steps prominently, and works without re-installing the app (the web.vacationist.app
   route) — all satisfied by `docs/delete-account.html`.
6. Submit, then resubmit the v1.29.1 build for review.
