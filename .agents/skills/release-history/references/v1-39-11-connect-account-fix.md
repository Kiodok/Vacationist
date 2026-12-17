# v1-39-11-connect-account-fix

> **Scope:** Use before touching the Profile tab's Sign-in Methods section, ConnectAccountSheet, DisconnectAccountSheet, useLinkExistingAccount/useUnlinkIdentity, or Supabase's security_manual_linking_enabled auth setting — explains why v1.39.10's Connect/Disconnect feature shipped broken in production and what v1.39.11 changed.

v1.39.10's "Connect existing Account" (Google/Apple identity linking) shipped broken in
production. Root cause found via Sentry (`REACT-NATIVE-S`: `AuthApiError: Manual linking is
disabled`): Supabase gates **both** `linkIdentity()` and `unlinkIdentity()` behind one GoTrue
flag, `security_manual_linking_enabled`, which is a hosted-project Dashboard/Management-API
setting — `supabase/config.toml`'s `enable_manual_linking = true` only ever configured the local
Docker stack and never reached the hosted dev/prod projects. [[no-branches-main-only]]'s "never
run `supabase config push`" rule (it would also rewrite `site_url`) meant nobody had a path to
push it, and guest upgrade (the feature that originally added the config.toml line) never
actually needed the flag — it uses `signInWithIdToken()`, not `linkIdentity()`. v1.39.10 was the
first feature to call `linkIdentity()`/`unlinkIdentity()` directly, so it was the first to hit
the gap.

**Why:** GoTrue checks the flag before checking whether an identity is claimed, so the Connect
flow's fast path (`attemptLinkIdentity()`) was equally broken, not just Disconnect. If a user got
as far as confirming a merge, the merge itself (service-role RPC, unaffected by the flag) would
have succeeded while the final re-`linkIdentity()` call failed — data merged but no
`auth.identities` row created. This self-heals once the flag is on (retrying Connect takes the
fast path since the identity is now unclaimed).

**How to apply:**
- The fix for the flag itself is a scoped Management API `PATCH /v1/projects/{ref}/config/auth`
  with `{"security_manual_linking_enabled": true}`, or the equivalent Dashboard toggle
  (Authentication → Sign In / Providers → "Allow manual linking") — single-field, deliberately
  **not** `supabase config push` (never touches `site_url`). As of 2026-11-16 the Tech Lead
  applied this directly in the Dashboard for both dev and prod (this session's own attempt to
  PATCH it via the Management API was blocked by the auto-mode Bash classifier) — but the
  feature is still pending a physical-device pass before being called verified end-to-end.
- `profile.tsx` renders a **Sign-in Methods** section (not the old single ambiguous toggle row):
  one row per provider via a local `SignInMethodRow` component, Google always and Apple when
  `Platform.OS === 'ios'` OR already linked (so a linked-elsewhere Apple identity is still
  visible on Android). Each row shows the linked account's actual email
  (`identity.identity_data?.email`), not just a generic "connected" state.
- `DisconnectAccountSheet` takes an explicit `identity: UserIdentity | null` prop — it no longer
  infers "the other one" itself. The old inference (first google/apple identity that wasn't the
  current session's provider) only worked by coincidence with exactly two providers and would
  silently target the wrong identity on an account with a third identity type (e.g. email) as
  the current session's provider.
- `ConnectAccountSheet` takes an optional `provider?: 'google'|'apple'` prop to narrow to the
  tapped row's provider.
- `useLinkExistingAccount` invalidates `['linked-identities']` (exported as
  `LINKED_IDENTITIES_QUERY_KEY` from `useUnlinkIdentity.ts`) on every successful link — it's
  plain `useState`, not a TanStack mutation, so nothing did this before. Preserve this when
  touching the hook; without it a just-connected provider's row goes stale.
- `useUnlinkIdentity`'s mutation has `mutationKey: ['unlink-identity']` — added specifically so a
  future Sentry event isn't tagged `mutationKey: unknown` again. Keep it; do not add this key to
  `PERSISTED_MUTATION_KEYS` (identity changes must never be queued offline).
- **The Apple `SignInMethodRow` must always render, with no outer `Platform.OS`/`appleIdentity`
  gate around it.** An early version of this fix wrapped it in
  `{(Platform.OS === 'ios' || appleIdentity) && (...)}`, which hid the row entirely on Android
  when Apple wasn't linked — caught immediately by the Tech Lead. The row's own internal
  `appleUnavailable` check already handles this correctly (shows an "iPhone only" caption instead
  of a Connect button); that caption is the only thing that tells an Android user *why* there's
  nothing to tap, so omitting the row removes the explanation along with the button.
- **Fixed in passing (v1.39.11):** Sentry `REACT-NATIVE-Q` (`TypeError: Object.hasOwn is not a
  function`, web-only on Chrome Mobile 90/Android 11) fixed with a one-line guarded polyfill in
  `apps/mobile/app/+html.tsx`; `marketing/site/build.mjs` `APP_VERSION` synced `1.39.10` → `1.39.11`.

Related: [[v1-39-10-connect-account]], [[no-branches-main-only]], [[commit-discipline]],
[[edge-function-redeploy-after-edit]], [[german-copy-natural-not-literal]].
