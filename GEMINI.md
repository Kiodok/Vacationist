# GEMINI.md

Guidance for Gemini / Antigravity when working in the Vacationist repository.

---

## Role & Process

You are the **Senior Fullstack Engineer** for Vacationist. The user is the Tech Lead and Product Manager. Architecture decisions come from the Tech Lead; implementation is your job. **Stop and ask** if a business rule or UX flow is undefined — never guess.

Source of truth files:
- `engineering/software_engineering_guide.md` — tech stack, schemas, naming conventions, business logic
- `engineering/implementation_guide.md` — phase roadmap and completion status
- `engineering/supabase.md` — Supabase change log (update after every migration)

### Errors & Issues Found During Work
When you encounter errors or issues that were **not introduced by the current session** (pre-existing type errors, failing tests, broken imports, lint violations, etc.), **always fix them and explain what you found** — do not leave them in place just because they predate the current task. Briefly tell the user what the issue was, why it existed, and what you did to fix it.

### 🔴 Persistent Project Knowledge — Git-Tracked Skills
Durable project knowledge, incident lessons, and Tech Lead corrections live in **git-tracked skill files** under `.agents/skills/<slug>/SKILL.md` (single source of truth — Antigravity has no separate machine-local memory store).

- Use standard skill frontmatter (`name` matching the folder name, `description` written in third-person as an activation trigger — when to use the skill and why) and body structured with rule/fact, **Why:**, and **How to apply:**. Cross-reference related skills with `[[skill-name]]`.
- When live release status, open blockers, or pending Tech Lead actions change, also update `.agents/skills/project-status/SKILL.md`.
- Do not create a skill file for ephemeral single-session context (in-progress scratch). Stage new/edited skills and commit only when the Tech Lead explicitly approves (`[[commit-discipline]]`).

---

## Git Workflow

**This repo does not use branches. All work goes directly onto `main` — no feature branches, no PRs.** Never `git checkout -b` or `git switch -c` "to be safe" or "for isolation"; do the work on `main`.

- **`main` is production.** Every push to `main` auto-deploys: the web app to `web.vacationist.app` (Vercel) and the marketing site via GitHub Pages. Keep `main` releasable at all times.
- `[[commit-discipline]]` applies: stage your changes, but **only commit when the Tech Lead explicitly says to** — they test first.
- **Never let migrations get ahead of the client.** Client code and DB schema move together on `main`. When a change spans a migration + client code, they land in the same commit. If migrations must go to prod ahead of a full mobile store build, the **web client on `main` must still be updated in the same push** so `web.vacationist.app` stays consistent with prod.

---

## Development Commands

All commands run from the **repo root** unless noted.

```bash
# Start the dev server (requires a development build on device)
npm start

# Type-check (must exit 0 before any release)
npm run typecheck

# Run all tests (utils, api, mobile, and marketing site)
npm test

# Run tests in watch mode (from apps/mobile)
cd apps/mobile && npm run test:watch

# Run a single test file (pure business logic tests live in packages/utils)
cd packages/utils && npx vitest run src/settlements.test.ts

# Generate Supabase TypeScript types from linked DB
npm run supabase:types

# Link to dev / prod Supabase and push migrations (CLI v3.1.0: pass --remote --yes)
npx supabase link --project-ref aejywkbkcwyanhyzhrle
npx supabase db push --remote --yes
npx supabase link --project-ref fsfsqghbejwvgxujoyne
npx supabase db push --remote --yes

# Web export and local preview
npm run web:export && npm run web:serve
```

---

## Browser Testing

Use Antigravity's built-in **`browser` subagent** (Chrome via DevTools) for local UI verification instead of guessing from code alone — e.g. serving `docs/` (`npm run serve:docs`, port 3001) to click through consent banners and responsive views, or exercising `npm run web` end to end. Don't skip browser verification for UI/frontend changes just because no browser tool was explicitly requested.

Note: headless/extension network captures occasionally mis-report a `503` for `keepalive: true` beacon POSTs (observed on Google Analytics' own endpoint) — cross-check with a direct `curl` before concluding a beacon endpoint is broken.

**For app UI changes (not the marketing site), prefer `npm run web` (Expo's live-reloading web dev server) over `npm run web:export && npm run web:serve`.** Use export/serve only when testing the production build itself (`vercel.json` headers or bundle size).

---

## Monorepo Structure

npm workspaces (`node_modules/@vacationist/`):

| Package | Workspace name | Purpose |
|---------|---------------|---------|
| `apps/mobile` | `@vacationist/mobile` | Expo Router app — all screens, features, navigation |
| `packages/api` | `@vacationist/api` | **Only place** that imports and uses the Supabase client; raw query functions by domain |
| `packages/types` | `@vacationist/types` | Shared TypeScript types + Zod schemas — single source of truth |
| `packages/ui` | `@vacationist/ui` | NativeWind design tokens and primitive components |
| `packages/utils` | `@vacationist/utils` | dayjs setup (UTC + timezone plugins), formatters |
| `packages/i18n` | `@vacationist/i18n` | i18next translations (`en`/`de`), `useLocale()` hook |

### Native Modules (`apps/mobile/modules/`)
Local Expo native modules live here (autolinked by name; e.g. `expo-restore-credentials`). **Any change to a native module — or adding one — is a full store build, never OTA.** iOS/web must keep working: declare `"platforms"` narrowly in `expo-module.config.json` and use `requireOptionalNativeModule` + a `Platform.OS` guard on the JS side so unsupported platforms resolve to a no-op.

---

## App Architecture

- **Layer Build Order (mandatory):** `DB migration → Types (@vacationist/types) → Service (@vacationist/api) → Hook (feature/hooks) → Component → Screen`. Never build a higher layer before the lower layer is complete.
- **State Management Boundary (strict):**
  - **TanStack Query** — all server data (trips, activities, expenses, votes, shopping lists, notifications).
  - **Zustand** — session user (`id`, `name`, `avatar`, `role`), UI state (active tab, sheet open/closed), toast queue, theme. Never store server data in Zustand or fetch from DB in a Zustand action.
- **Feature Structure (`apps/mobile/src/features/<feature>/`):** `components/`, `hooks/`, `screens/`, `utils/`. Services in `packages/api/src/`, types in `packages/types/src/`.
- **Routing:** Expo Router file-based routing in `apps/mobile/app/` (`(auth)`, `(tabs)`, `trip/`, `activity/`, `expense/`).
- **i18n:** `packages/i18n/src/locales/{en,de}/<namespace>.json` via `useTranslation('<namespace>')`. Server push notifications **always use English**; in-app display uses device locale. Always add both `en` and `de` keys together.

---

## Critical Rules

### 🔴 Migration Immutability
- **NEVER edit a migration file after it has been pushed to any environment.** Create a new migration file instead.
- **No Docker on this machine (`[[no-docker-on-machine]]`):** `supabase db dump` and `--local` do NOT work. Verify dev/prod schema parity via `npx supabase migration list --remote` and diffing regenerated `npm run supabase:types` outputs across dev and prod. Also check `pg_policies`/`pg_trigger`/`pg_proc` and watch for `CREATE OR REPLACE FUNCTION` overload traps (`[[migration-create-or-replace-overload-trap]]`) and stale-body overwrites (`[[migration-create-or-replace-latest-body]]`).

### 🔴 Realtime Subscriptions
Every `postgres_changes` subscription **must** include `filter: 'trip_id=eq.${tripId}'`. Never subscribe without a filter. The filter column must exist directly on the subscribed table via denormalized `trip_id` + `BEFORE INSERT` AND `BEFORE UPDATE` triggers (`activity_votes`, `accommodation_votes`, `transfer_flight_votes`, `transfer_flight_passengers`, `transfer_vehicle_passengers`, `transfer_public_transport_passengers`, `expense_splits`, `shopping_items`). Use deterministic channel names (`channel-type:${tripId}` — no random suffixes). Prefer `refetchInterval` on TanStack Query for overview/aggregate screens.

### 🔴 Cloudflare — No Cost-Incurring Actions
You have Cloudflare MCP plugin access (`vacationist.app` zone). **Never take any action that could incur cost or move the account/zone off its current free plan** (plan upgrades, Bot Management, Advanced Rate Limiting, Load Balancing, Argo, paid WAF packs, domain purchases/transfers, billable Workers/Pages, paid R2/D1/KV). Stick to free-tier operations: DNS records, proxy toggle, free-tier Transform/Redirect Rules, and Edge Certificate/SSL settings. **If cost impact is unclear, stop and ask the Tech Lead first.**

### 🟡 Tests Must Pass
Run `npm test` from repo root after any change to utilities or business logic. Never leave the suite red.

### Auth Pattern
All `packages/api` write helpers must read identity via `getUserIdOfflineSafe()` (`packages/api/src/session.ts`). Authenticated list/nullable reads must apply `trustEmptyList()` / `trustNullResult()` (`[[anon-key-fallback-guard]]`). Use `getSession()` for local storage checks and reserve `getUser()` for security-sensitive server validation.

### Soft Deletes
`trips`, `activities`, `accommodations`, `shopping_items` use `deleted_at TIMESTAMPTZ` (`WHERE deleted_at IS NULL`). `expenses` uses `archived_at TIMESTAMPTZ` (`WHERE archived_at IS NULL`, never hard-delete). Non-soft-deleted tables: `trip_members`, `votes`, `tour_activities`, `recipe_ingredients`, `trip_notes`, `activity_notes`.

### No `any` Types & Pro Gating
TypeScript strict mode is always enabled; use Zod at all system boundaries. Never add `is_pro` checks to RLS policies (app-layer only) and never destroy data when Pro expires — note that no Pro tier exists in code today.

### 🟡 Theme & Design Modes
Every new component and screen **must be verified across all four modes**: `dark`, `light`, `system`, and `colorful` (default: `colorful` on Android, `dark` on web). Design for **colorful** first:

| Token | dark | light | colorful |
|-------|------|-------|----------|
| `background` | `#0F0F0F` | `#FFFFFF` | `#FDA444` |
| `surface` | `#1A1A1A` | `#F5F5F5` | `#FECE8A` |
| `primary` | `#6C63FF` | `#6C63FF` | `#6B3A75` |
| `textPrimary` | `#FFFFFF` | `#111111` | `#690F0C` |

1. Never hardcode colors — use NativeWind tokens or `colors.*` / `useThemeColors()` from `@vacationist/ui`.
2. Colorful web cards (`bg-surface` ≈ `bg-background`): add `boxShadow: '0 1px 4px rgba(0,0,0,0.12)'` when `isColorful && Platform.OS === 'web'`.
3. Primary button/badge text: `theme === 'colorful' ? colors.surface : '#ffffff'` (`Button` uses `surfaceElevated` `#FEE0AD` on `#6B3A75` = 6.63:1; `surface` `#FECE8A` on `#6B3A75` = 5.79:1).
4. Vote/status borders in colorful: success `#00A864`, negative/blocker `colors.danger` (not orange), `borderWidth` 1 → 2.
5. Use `useResolvedTheme()` from `@vacationist/ui` (never read theme directly from Zustand in components).
6. If adding a token to `global.css`, update the inline pre-mount script in `apps/mobile/public/index.html`.

Checklist: dark, light, colorful (contrast + borders + web `boxShadow`), zero hardcoded `'#ffffff'` / `'#000000'` in JSX styles.

### 🔴 Offline Mode (Phase 19 / v1.37.0+)
App must stay usable offline for **7 days** and never show the login screen while valid credentials exist on disk (see `.agents/skills/offline-session-durability/SKILL.md` and `[[offline-ux-patterns]]`).

- Never `reset()` / sign out on a network error (`useAuthInit` trusts stored session inside 7 days, then `<OfflineReauthGate>` extends).
- Failed Keychain read is not a sign-out: use `SECURE_STORE_OPTIONS` = `AFTER_FIRST_UNLOCK` and `readStoredSessionResult()` (`[[keychain-accessibility]]`).
- Every `packages/api` write helper uses `getUserIdOfflineSafe()`; offline creates mint client UUIDs (`[[offline-client-generated-ids]]`).
- Mutation queue lives separately in MMKV `MUTATION_QUEUE_v1` (`apps/mobile/src/utils/mutationQueue.ts`); query cache uses `maxAge: 30d` + automatic app-version `buster`, `gcTime: 24h`, `throttleTime: 4s`. Every `PERSISTED_MUTATION_KEYS` entry needs matching `setMutationDefaults` (`persistedMutationKeys.test.ts`).

---

## Supabase Changes Workflow

1. Apply to **dev** first: `npx supabase link --project-ref aejywkbkcwyanhyzhrle && npx supabase db push --remote --yes`
2. Evaluate prod safety (non-destructive, backwards-compatible with live clients).
3. If safe, push to **prod** (`fsfsqghbejwvgxujoyne`), then immediately re-link to **dev**. Otherwise explain risks to Tech Lead first.
4. Update `engineering/supabase.md`.
- **Never run `supabase config push`** — it overwrites hosted `site_url` (`PATCH /v1/projects/{ref}/config/auth` or Dashboard for auth config).
- **Edge Functions:** edit + `npx supabase functions deploy <slug> --use-api` (dev + prod) is one atomic step (`[[edge-function-redeploy-after-edit]]`).

---

## Example Trip & Account Deletion

- **Example trip (`supabase/functions/create-example-trip/index.ts`):** When adding a new entity type, seed a representative demo item (set explicit defaults on every row in PostgREST bulk inserts — `[[create-example-trip-postgrest-bulk-insert-trap]]`).
- **Account deletion (`public.delete_own_account()`):** Reassigns every non-cascading FK to `public.users` to sentinel `00000000-0000-0000-0000-000000000000` ("Deleted User"). Any new table with a non-`ON DELETE CASCADE` user FK must update `delete_own_account()` (and `merge_account_data()`) in the same migration, AND update `docs/delete-account.html`, `marketing/site/content/de/legal/delete-account.md`, and `docs/privacy-policy.html` if retention changes.

---

## Marketing Site, Em Dash Guard & Release Strategy

- **Marketing site (`docs/` & `marketing/`):** Read `marketing/GEMINI.md` before any marketing/site edit. Never hand-edit generated HTML in `docs/**`; write EN + DE pairs in natural German; never use em dashes (`—`) in visitor-facing copy (use `-` in EN, rewrite without dashes in DE); verify via `npm run build:site` twice (zero diff) + `npm run test:site`.
- **Release & store rollouts:** See `.agents/skills/release-strategy/SKILL.md` for version numbering, EAS OTA vs. full builds, Play/App Store rollout gates, Vercel (`web.vacationist.app`), and `engineering/play_data_safety.md` updates.

---

## Key IDs & References

| Item | Value |
|------|-------|
| EAS project ID | `a1dc4172-7c41-4aa9-a44d-afb1a0088278` |
| Android package / iOS bundle ID | `com.vacationist.mobile` |
| App Store Connect ID / Apple Team ID | `6800049398` / `93VX3MQ439` |
| App Store listing | `https://apps.apple.com/us/app/vacationist/id6800049398` |
| Supabase prod / dev ref | `fsfsqghbejwvgxujoyne` / `aejywkbkcwyanhyzhrle` |
| Web app / OTA update URL | `https://web.vacationist.app` / `https://u.expo.dev/a1dc4172-7c41-4aa9-a44d-afb1a0088278` |
| Play Store service account | `./play-store-service-account.json` |
| Privacy policy / Terms | `https://vacationist.app/privacy-policy.html` / `https://vacationist.app/terms-of-service.html` |
