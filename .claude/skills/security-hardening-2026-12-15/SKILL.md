---
name: security-hardening-2026-12-15
description: Use before touching the trip_members INSERT policy/triggers, check_organizer_role_insert, or invite_users_to_trip — a 2026-12-15 full-app (web/iOS/Android/Supabase) security review found and fixed a privilege-escalation gap and a missing consent-scope check, both now live on dev AND prod.
---

On 2026-12-15 a full-app (web + iOS + Android + Supabase, not diff-based) security review found and
fixed 2 real, currently-exploitable authorization gaps in the Postgres layer. Both now live on dev
AND prod via `supabase/migrations/20261215100000_harden_trip_members_insert_and_invite_scope.sql`.
The Edge Functions, `packages/api` client layer, and mobile/web client all came back clean in the
same review (see [[security-hardening-2026-10-21]] for the prior pass's four fixes, which this one
supplements, not replaces).

## 1. `trip_members` INSERT policy — HIGH, privilege escalation

Live since `20260512000001_fix_rls_infinite_recursion.sql`, the INSERT policy was
`WITH CHECK (private.is_trip_organizer(trip_id, auth.uid()))` — it checked only that the *caller*
already held `role = 'organizer'`, never what `role`/`user_id` was being inserted.
`20261007100000_multiple_trip_organizers.sql`'s "only the main organizer may appoint organizers"
rule was enforced on UPDATE only (`check_organizer_role_change`, `BEFORE UPDATE OF role`) — there
was no `BEFORE INSERT` guard anywhere in the prior 276 migrations. Any appointed, non-creator
organizer could call `supabase.from('trip_members').insert({ trip_id, user_id, role: 'organizer' })`
directly via PostgREST/supabase-js and grant full organizer powers (trip deletion, member
removal/promotion, travel-document access) to any account, with zero consent from the trip creator.

**Fix:** tightened the INSERT `WITH CHECK` to add
`AND (role <> 'organizer' OR private.is_trip_creator(trip_id, auth.uid()))`, plus a new
`BEFORE INSERT` trigger `check_organizer_role_insert()` mirroring `check_organizer_role_change`'s
logic — defence in depth for any future `SECURITY DEFINER` RPC that might take a role from client
input (RLS alone never protects those). The trigger exempts `NEW.user_id = trips.created_by` (so
`handle_new_trip()` can still seed the creator's own organizer row — verified live, see below) and
`auth.uid() IS NULL` (the service-role path, e.g. `create-example-trip`).

**Why:** A client-reachable table write is a real attack surface even when every app screen only
ever drives it through a "safe" RPC — RLS, not "the app only calls the RPC," is the actual trust
boundary (same principle `20260727110000_lock_down_trip_messages_rls.sql` already states for
`trip_messages`). Any future role/permission column on a client-insertable table needs its INSERT
`WITH CHECK` (and ideally a mirroring trigger) to validate the *inserted row's* values, not just
gate on who the caller is.

## 2. `invite_users_to_trip` — MEDIUM, missing consent scope

`20261212100000_recent_collaborators_trip_invite.sql`'s own header comment says it adds "people
they already share a past trip with," but the function body never checked that — only that the
caller is an organizer of the target trip. Any organizer who obtained another user's UUID through
any in-app context could silently enroll them into an unrelated new trip (full access to its chat,
expenses, documents, plus a notification), with no accept step.

**Fix:** added one `EXISTS` clause to the `INSERT ... SELECT`'s `WHERE`, requiring the target to
already share a trip with the caller (same join shape `get_recent_collaborators` already uses in the
same migration). Per Tech Lead decision, an out-of-scope id is **silently skipped** (same as the
existing already-a-member dedupe), never raised — both existing invite UI paths (Recent
Collaborators, Past-trip picker) only ever offer users who already share a trip with the caller, so
a legitimate call can never hit the new filter.

## Verification method (no Docker on this machine, see [[no-docker-on-machine]])

Used `npx supabase db query --remote -f <file> --yes` with explicit `BEGIN ... ROLLBACK` blocks that
`SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claim.sub" = '<real-user-uuid>';` to simulate
the actual PostgREST RLS evaluation (not the superuser connection's bypassed-RLS default) against
**real existing dev rows**, confirmed rolled back afterward with a follow-up `count(*)` — this is the
pattern to reuse for any future "does this RLS policy actually block X" check on this project, since
there's no local Postgres to test against. Confirmed: the escalation attempt now fails with
`P0001: Only the main organizer can appoint organizers`; a normal participant-role insert by the same
organizer still succeeds; `invite_users_to_trip` still adds a shared-trip target and silently skips
an unrelated one; `handle_new_trip` still seeds the creator's organizer row on a fresh trip. Static
checks (`pg_policies`, `pg_trigger`, `pg_proc` overload count) were diffed between dev and prod
instead of a `db dump` diff.

**Note:** `npx supabase db push --remote` and `db query --remote` on this CLI version
(3.6.0, agent mode) require `--yes` for any mutating statement — `--read-only` skips the consent gate
for pure reads. `supabase link --project-ref <ref>` must be re-run to switch targets; there's no
single `--project-ref` flag on `push`/`query` themselves.

Related: [[security-hardening-2026-10-21]], [[migration-create-or-replace-overload-trap]],
[[migration-create-or-replace-latest-body]], [[no-docker-on-machine]], [[commit-discipline]].
Not yet committed — staged only, pending Tech Lead testing per [[commit-discipline]].
