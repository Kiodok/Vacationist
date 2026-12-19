---
name: roadmap-board
description: Use in dedicated feature-implementation agent sessions working off the Vacationist public roadmap board (web.vacationist.app/roadmap) — inspecting feature specs by ID or target_version, moving status (idea → planned → in_progress → shipped), and keeping target_version aligned with releases.
---

# Working with the Vacationist Roadmap Board

The public roadmap is backed by `public.roadmap_features` on Supabase (prod ref `fsfsqghbejwvgxujoyne`, dev ref `aejywkbkcwyanhyzhrle`) and surfaced at `https://web.vacationist.app/roadmap`. Admin writes are enforced server-side for `tdkiodok@gmail.com` in the web UI and via service-role key in `scripts/roadmap-admin.mjs`.

**Why:** feature implementation happens in dedicated agent sessions. Keeping statuses and `target_version` accurate keeps users informed and prevents duplicate or stale cards on the public board.

## Schema reference

- `public.roadmap_features`: `id`, `title` (≤120, canonical EN), `description` (≤4000, canonical EN), `title_de` (nullable, ≤120, falls back to `title` in UI and DE emails), `description_de` (nullable, ≤4000, falls back to `description` in UI), `status` (`idea` | `planned` | `in_progress` | `shipped`), `target_version` (nullable, non-unique — multiple features may share one version, e.g. `1.43.1`), `sort_order`, `upvote_count`, `created_at`, `updated_at`.
- `public.roadmap_feature_requests`: private admin-only inbox (`pending` | `approved` | `rejected`, `promoted_feature_id`). Never expose emails or rows publicly.

## Workflow for a dedicated implementation session

1. **Inspect the assigned feature(s):**
   - By ID: `npm run roadmap -- get <feature-id>`
   - By target version: `npm run roadmap -- list --version=1.43.1`
   - Audit untranslated cards: `npm run roadmap -- list --missing-de`
   - Full board: `npm run roadmap -- list`
   - (If `.env.production` is unavailable, read via Supabase MCP `execute_sql` on prod `fsfsqghbejwvgxujoyne`.)
2. **Move to `in_progress` when starting work:**
   ```bash
   npm run roadmap -- move <feature-id> in_progress --version=1.43.1
   ```
   Confirm `target_version` matches the release planned in `apps/mobile/app.config.ts` (and `APP_VERSION` in `marketing/site/build.mjs` when shipping).
3. **Do NOT move to `shipped` prematurely:**
   - Leave the card in `in_progress` while code is uncommitted or awaiting Tech Lead testing (`[[commit-discipline]]`).
   - Only transition to `shipped` once the Tech Lead has tested and pushed/released the feature (`[[release-strategy]]`):
     ```bash
     npm run roadmap -- move <feature-id> shipped --version=1.43.1
     ```
4. **Update copy only when scope meaningfully changes (keep EN + DE in sync):**
   ```bash
   npm run roadmap -- update <feature-id> \
     --title "<updated EN title>" \
     --description "<updated EN user-facing summary>" \
     --title-de "<updated natural DE title>" \
     --description-de "<updated natural DE user-facing summary>"
   ```
   Follow `[[german-copy-natural-not-literal]]` and avoid em dashes (`—`) in both languages.
5. **Dev vs. prod discipline:**
   - The real public roadmap lives on **prod** (`fsfsqghbejwvgxujoyne`), which is the default for `npm run roadmap`.
   - Use `--env=dev` only when intentionally testing roadmap UI changes on dev (`aejywkbkcwyanhyzhrle`); clean up any test rows afterward.

Related: [[new-feature]], [[german-copy-natural-not-literal]], [[commit-discipline]], [[release-strategy]].
