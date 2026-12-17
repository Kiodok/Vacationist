---
name: create-example-trip-postgrest-bulk-insert-trap
description: Use when writing or reviewing any Supabase/PostgREST bulk `.insert([...])` call where rows vary in which optional NOT-NULL-DEFAULT columns they set, or when touching create-example-trip/index.ts. Explains the PostgREST bulk-insert trap that left every new signup's demo trip missing all example activities and expenses for ~2.5 months (Sept-Dec 2026).
---

# PostgREST bulk-insert column-union trap

`create-example-trip` (the Edge Function that seeds a new user's demo trip) failed its
`activities` and `expenses` seed steps for **every single new signup** from early Sept/Oct 2026
until fixed on 2026-12-14. Found by investigating "why so many prod errors today" via
`supabase logs --remote=<ref>` — 5/5 signups in the prior 19h failed both steps, 100%
reproducible, same two NOT NULL violations every time.

**Why:** `reservation_required: true` was added to only one of four seeded activities (commit
`ee38a8e`, 2026-10-03); `is_business: true` was added to only one of four seeded expenses (commit
`c2a7891`, 2026-09-02). Both columns are `NOT NULL DEFAULT FALSE`. PostgREST's bulk-array insert
derives **one shared column list from the union of keys across the whole JSON array** — a row
that omits a key present on a sibling row gets an **explicit NULL** in the generated
`json_to_recordset`-based INSERT, and an explicit NULL overrides `DEFAULT FALSE` (the column
default only applies when a column is omitted from the INSERT statement entirely, not when NULL
is given explicitly). Because it's one INSERT statement, the **whole batch fails**, not just the
rows missing the key. `logIfError` in this file swallows the error by design (a seeding failure
must never block signup) — which is exactly why this went unnoticed for ~2.5 months: no crash
anywhere, just a demo trip with zero example activities and zero example expenses, silently
defeating the "Airport transfer is deliberately flagged is_business" comment's own stated purpose
(showcasing the Business-expense toggle to new users).

**How to apply:**
- Any multi-row `.insert([...])` through supabase-js/PostgREST where a NOT-NULL-DEFAULT column is
  set `true`/non-default on only *some* rows: set it **explicitly on every row** (`false` /
  whatever the default is), never omit it on the other rows. Omission is not equivalent to the
  column default here — it's an explicit NULL that can fail the NOT NULL constraint for the
  entire batch.
- When adding a "deliberately flag just this one example row" pattern (as both comments in
  `create-example-trip/index.ts` describe), grep the rest of that same `.insert([...])` array for
  the same key on sibling rows — if any other row lacks it, add it there too, explicitly. (Missed
  once already on `documents_enabled` in v1.39.3 and fixed 2026-12-17; now guarded automatically
  by `packages/api/src/edgeFunctionBulkInsert.test.ts` in `npm test`.)
- This is a different failure mode than [[migration-create-or-replace-latest-body]] /
  [[migration-create-or-replace-overload-trap]], but the same family: the Postgres/PostgREST layer
  silently does something other than what the plain reading of the code suggests.
- Full writeup: `engineering/supabase.md`, 2026-12-14 and 2026-12-17 entries.

*(Resolved 2026-12-17: the `APPLE_PRIVATE_KEY` issue also found during the 2026-12-14 investigation was fixed on both dev and prod, live-tested by the Tech Lead, and documented in [[supabase-multiline-secrets-windows]] and `engineering/supabase.md`.)*
