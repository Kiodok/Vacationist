---
name: v1-39-10-connect-account
description: Use to answer "what's in v1.39.10" / "status of v1.39.10", or before touching the Profile tab's account-linking row, public.merge_account_data, the link-existing-account Edge Function, or supabase.auth.linkIdentity()/getUserIdentities()/unlinkIdentity() anywhere in this app.
---

v1.39.10 adds a "Connect existing Account" row to the global Profile tab (above Sign Out),
letting a user who ended up with two separate Vacationist accounts (signed up with Google,
later started using Apple on a new device, or vice versa) combine them into one. Requested
directly by a friend of the Tech Lead who hit exactly this problem.

**Why:** Supabase Auth has no automatic link between unrelated OAuth identities —
`public.users.id` is a strict 1:1 FK to `auth.users.id`, so a second provider always means a
second full account unless explicitly linked.

**How to apply — scope decisions (confirmed with the Tech Lead, do not re-litigate without
asking again):**
- Mobile app only — hidden entirely on web.
- Both directions work, but only via each platform's existing native sign-in (no new Apple
  web-OAuth code path was built): Google-primary → connect Apple works on iOS only (Apple native
  auth is iOS-only everywhere else in this app too); Apple-primary → connect Google works on iOS
  and Android.
- Once both providers are linked, the row switches to "Disconnect other Account" (calls
  `unlinkIdentity`).
- `trip_members` role collision during merge → **most-privileged role wins** (organizer >
  participant > guest), not "destination always wins" — avoids ever silently downgrading
  someone's own organizer status just because they initiated the merge from the
  lower-privileged account.

**How to apply — implementation shape:**
1. Client tries a genuine `supabase.auth.linkIdentity()` first (fast path — if the identity was
   never claimed, this just works, no data to move).
2. On `identity_already_exists`, calls the new `link-existing-account` Edge Function
   (`action: 'preview'`), which independently re-derives the "source" account's id by calling
   `signInWithIdToken()` itself server-side with the same token — **never trusts a
   client-supplied id**.
3. Confirmation sheet (trip count, travel-document-loss caveat — the one real data-loss case,
   since `user_travel_documents` has `UNIQUE(user_id, document_type)`).
4. On confirm, same Edge Function (`action: 'commit'`) calls `public.merge_account_data(p_source,
   p_destination)` — a SECURITY DEFINER RPC modeled directly on `delete_own_account()`'s latest
   body (same `session_replication_role = 'replica'` trick, same per-table
   dedupe-then-reassign pattern for every UNIQUE-constrained table), granted to `service_role`
   ONLY (never `authenticated` — it takes two explicit ids, so it must never be reachable by an
   ordinary client). Lives in `public`, not `private`, because PostgREST only exposes functions
   in `api.schemas`. Then `auth.admin.deleteUser(source)`.
5. Client re-runs native auth once more and calls the real `linkIdentity()` again — now succeeds
   since the identity is unclaimed, creating a genuine `auth.identities` row so future sign-ins
   with either provider resolve straight to this account via GoTrue itself, with no app-level
   logic needed again.

**Files:** migration `supabase/migrations/20261115100000_create_merge_account_data.sql`; Edge
Function `supabase/functions/link-existing-account/index.ts`; `packages/api/src/auth.ts`
(`attemptLinkIdentity`, `previewAccountLink`, `commitAccountLink`, `getLinkedIdentities`,
`unlinkProviderIdentity`); `apps/mobile/src/features/auth/hooks/{useLinkExistingAccount,
useUnlinkIdentity}.ts`; `apps/mobile/src/features/profile/components/{ConnectAccountSheet,
DisconnectAccountSheet}.tsx`; row inserted in `app/(tabs)/profile.tsx` directly above Sign Out.

**Status as of 2026-11-15:** Migration + Edge Function DEPLOYED to both dev AND prod (Tech Lead
explicitly approved the prod push — both are purely additive, no existing table/policy touched).
`npm run typecheck` 0, `npm test` green. Client code (sheets, hooks, api functions, i18n) staged,
**NOT committed** — Tech Lead tests first. **NOT browser-verified** — still need a physical-iPhone
test of both the fast-path (never-claimed identity) and the real merge path (two pre-existing
accounts with seeded data).

**UPDATE 2026-11-16 — shipped broken, see [[v1-39-11-connect-account-fix]].** This feature
doesn't work in production: both `linkIdentity()` and `unlinkIdentity()` throw `AuthApiError:
Manual linking is disabled` because `security_manual_linking_enabled` was never actually enabled
on the hosted dev/prod projects (only in local `config.toml`). v1.39.11 also replaced the single
ambiguous Connect/Disconnect toggle row described above with a per-provider "Sign-in Methods"
section — read that skill before touching any of the files listed here.

**Found and fixed in passing (unrelated to this feature), both still relevant for future
sessions:**
- Marketing site's `APP_VERSION` constant (`marketing/site/build.mjs`) was lagging the
  already-bumped `app.config.ts` — same recurring drift pattern as v1.39.4/v1.39.6/v1.39.8.
- `npx supabase` resolved to a new major CLI version whose `db push`/`migration list` now
  default to the local Docker stack (need `--remote` explicitly) and whose `--yes` flag is now
  required to clear a new "agent mode" confirmation gate on any mutating command (push/deploy —
  it refuses to proceed interactively for an agent session). Also renamed `config.toml`'s
  `[inbucket]` section to `[local_smtp]` — fixed, purely a parse-time rename, unrelated to this
  project's "never run `supabase config push`" warning about `site_url`.

Related: [[no-branches-main-only]], [[migration-create-or-replace-latest-body]],
[[commit-discipline]], [[edge-function-redeploy-after-edit]],
[[prod-deploy-classifier-blocks-file-prep]], [[german-copy-natural-not-literal]].
