---
name: v1-39-12-sentry-batch
description: Use before touching apps/mobile/app/_layout.tsx's module-scope init code, apps/mobile/src/utils/sentry.ts, or apps/mobile/src/features/notifications/utils/registerForPushNotifications.ts — explains the v1.39.12 Sentry 5-issue fix batch, especially why initI18n is deferred to a web-only effect and why denyUrls/beforeSend's app:/// rules are native-only.
---

v1.39.12 fixed all 5 issues `is:unresolved` returned on the `vacationist` Sentry org's
`react-native` project.

- **REACT-NATIVE-M** (`Error: Notifications are not allowed for this application`, Mac
  Catalyst/iPad-on-Mac): `registerForPushNotifications.ts`'s try/catch now wraps
  `getPermissionsAsync`/`requestPermissionsAsync`, which can throw there (not just resolve to a
  denied status) — `Device.isDevice` is `true` on Catalyst, so the existing early-return guard
  doesn't cover it.
- **REACT-NATIVE-V** (`RetryableMountingLayerException`, Android Fabric): added to `sentry.ts`'s
  `ignoreErrors` — the renderer retries and recovers from this internally ("Retryable" is
  literally what RN calls it); not an app bug, same precedent as the existing `getComputedStyle`
  filter.
- **REACT-NATIVE-T & -W** (`NS_ERROR_FAILURE`, `Error: Na`, both on web): the real root cause,
  confirmed via each event's breadcrumbs, was a React hydration-mismatch error (#418/#419) on
  `/login` and `/join` — the captured exception was just whatever broke downstream once React
  discarded the mismatched tree.
- **REACT-NATIVE-X** (iOS App Hang, `UIKeyboardTaskQueue` autofill candidate generation, 1
  event/1 user, zero app frames in the stack): Tech Lead decision — monitor only, no code change.

**Why (the hydration bug):** `apps/mobile/app.config.ts` sets `web.output: 'static'` — every
route, including `/login` and `/join`, is prerendered to HTML at build time in Node (on Vercel)
and hydrated in the browser. `app/_layout.tsx` called `initI18n(storage)` **synchronously at
module scope**, before the first component render. `expo-localization`'s locale detection
resolves differently in the two environments: in Node (no DOM) it falls back to
`Intl.DateTimeFormat().resolvedOptions().locale` → `en-US` → `en`; in the browser it reads
`navigator.languages` or a persisted value → the visitor's real locale. So the prerendered HTML
was always English, while the first client render used the real locale — every
`useTranslation()` string differed, triggering React's hydration-mismatch error on exactly these
two screens (both failing events were non-English visitors on a fresh page load).

**How to apply:**
- The fix: on web, `initI18n(storage)` no longer runs at module scope — it's deferred to a
  `useEffect` inside `RootLayoutInner` (`if (Platform.OS !== 'web') return;` guard). Native is
  unchanged — still synchronous at module scope, since there's no prerender/hydration concept
  there. i18next itself always boots at `lng: 'en'` (`packages/i18n/src/instance.ts`), so the
  first client render on web now matches the prerendered HTML; the real locale then applies a
  moment after mount. **Trade-off, accepted deliberately:** non-English web visitors see a brief
  EN-text flash on first load before the real locale applies. Don't try to eliminate this flash by
  moving `initI18n` back to module scope on web — that's exactly what caused the hydration
  mismatch.
- Two more confirmed contributors to the same hydration-mismatch error class were found but
  **intentionally left unfixed** this release (lower confidence as the trigger for these specific
  2 events, and both touch sensitive areas — [[theme-and-design-modes]]'s 4-mode verification
  requirement, and the legal consent flow):
  - `themeStore.ts`'s web default (`'dark'`) vs. a returning visitor's real persisted/`'system'`
    theme, which feeds `resolvedTheme` into inline style props.
  - `consentStore.ts`'s build-time `decision: null` (banner subtree present in prerender) vs. a
    returning visitor's stored accept/decline (banner subtree absent in the browser) — a
    whole-subtree mismatch.
  If a future web hydration error surfaces and isn't locale-driven, check these two next.
- `sentry.ts`'s `denyUrls: [/^app:\/\/\//]` and its `beforeSend` "every frame is `app:///`" safety
  net are correct on **native** (where `app:///` is the synthetic origin of an in-app-browser
  (IAB)-injected script) but were **wrong on web**, where `app:///` is Expo Router's own exported
  bundle's URL scheme (`app:///entry-*.js`, `app:///main.jsbundle`) — confirmed directly in the
  fetched Sentry event data for all 3 web-platform issues above. These rules were silently
  dropping real web errors, including the hydration errors themselves, which is very likely why
  they never surfaced as their own Sentry issues (only as breadcrumbs inside the *next* event).
  Both are now scoped to `Platform.OS !== 'web'`. **When adding any future native-only Sentry
  filter, scope it explicitly — don't assume a rule that's safe on native is safe on web just
  because it "obviously" targets injected scripts.**
- Verification approach used (no source-map upload this release — visibility-only fix, no
  `SENTRY_AUTH_TOKEN`/pipeline change): `npm run web` dev server, then `curl` the same route
  twice with different `Accept-Language` headers and diff the two responses — identical output
  proves the prerendered HTML no longer depends on locale. This is a faster, more direct check
  than clicking through in a browser for this specific class of bug.
- Incidental fix found while verifying: `marketing/site/build.mjs`'s hardcoded `APP_VERSION` was
  still `1.39.11` after `apps/mobile/app.config.ts` was bumped to `1.39.12` (by the Tech Lead
  directly, not via a session edit) — this broke the `softwareVersion` drift check in
  `npm run test:site`. Bumped to match, rebuilt `docs/`, confirmed two consecutive `build:site`
  runs produce zero diff (idempotency check per [[marketing-site-build]]).

Related: [[sentry-watchdog-termination-noise]], [[keychain-accessibility]] (another
REACT-NATIVE-M-shortId issue, unrelated — Sentry short IDs aren't permanently bound to one bug
class; always re-read the issue's current title/event before assuming it's the same thing a past
memory described), [[marketing-site-build]], [[no-web-export-verification]].
