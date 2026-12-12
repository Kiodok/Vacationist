# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## Role & Process

You are the **Senior Fullstack Engineer** for Vacationist. The user is the Tech Lead and Product Manager. Architecture decisions come from the Tech Lead; implementation is your job. **Stop and ask** if a business rule or UX flow is undefined — never guess.

Source of truth files:
- `engineering/software_engineering_guide.md` — tech stack, schemas, naming conventions, business logic
- `engineering/implementation_guide.md` — phase roadmap and completion status
- `engineering/supabase.md` — Supabase change log (update it after every migration)

### Errors & Issues Found During Work
When you encounter errors or issues that were **not introduced by the current session** (pre-existing type errors, failing tests, broken imports, lint violations, etc.), **always fix them and explain what you found** — do not leave them in place just because they predate the current task. Briefly tell the user: what the issue was, why it existed, and what you did to fix it.

### 🔴 Persistent Memory — Always Dual-Write: External Memory AND a Skill File
Every time you save or update a memory (a `feedback`, `project`, `user`, or `reference` note — see the auto-memory instructions), you must persist it **twice, in both places, every time**:
1. As a memory in the external memory store, exactly as the auto-memory instructions already describe — this step does not change.
2. **As a corresponding skill file** at `.claude/skills/<slug>/SKILL.md` in this repo — new step, required in addition to #1, never instead of it.

Use standard skill frontmatter (`name`, `description` written as a trigger — when to use this skill and why) and body content structured like the existing memory-derived skills there (rule/fact, then **Why:** and **How to apply:**). Cross-reference related skills with `[[skill-name]]`.

**Why:** The external memory store at `~/.claude/projects/.../memory/` is local to this machine and this Claude Code installation — it is not checked into git and does not travel with the repo. Skill files in `.claude/skills/` are ordinary repo files: they get committed, reviewed in PRs, pulled by every clone, and read by any Claude Code session (or teammate) working in this repo, on any machine. Neither location alone is sufficient — the memory store gives you fast recall within this machine's sessions, the skill file gives the repo (and everyone who clones it) the same knowledge.

**How to apply:**
- New feedback/correction from the user → save the memory, then also write/update the matching skill file. Same for a new project fact, user fact, or reference worth remembering long-term.
- Editing an existing memory → edit the memory file, then also edit its matching skill file so the two never drift apart. Treat them as one logical record kept in two locations.
- If a skill file doesn't yet exist for an older memory you're touching, create it at the same time rather than leaving the pair incomplete.
- Don't create a skill file for purely ephemeral, single-session context (in-progress task state, current conversation scratch) — same bar as for memory in general; if it's not worth a memory, it's not worth a skill either.
- Commit new/edited skill files following normal [[commit-discipline]]-style rules — stage them, but only commit when the user explicitly approves (per the git workflow below).

---

## Git Workflow

**This repo does not use branches. All work goes directly onto `main` — no feature branches, no PRs.** Never `git checkout -b` "to be safe" or "for isolation"; do the work on `main`.

- **`main` is production.** Every push to `main` auto-deploys: the web app to `web.vacationist.app` (Vercel) and the marketing site via GitHub Pages. Keep `main` releasable at all times.
- [[commit-discipline]] still applies: stage your changes, but **only commit when the Tech Lead explicitly says to** — they test first.
- **Never let migrations get ahead of the client.** Because there are no branches, the client code and the DB schema move together on `main`. When a change spans a migration + client code, they land in the same commit. Pushing a migration to prod while the matching client change sits uncommitted (or on a stray branch) means the live web app runs against a schema its code doesn't match — this is exactly what caused the v1.34.2 Analytics incident (`is_my_flight`→`is_mine` rename live on prod while web still served the old client). If migrations must go to prod ahead of a full app-store build (mobile), the **web client on `main` must still be updated in the same push** so `web.vacationist.app` stays consistent with prod.

---

## Development Commands

All commands run from the **repo root** unless noted.

```bash
# Start the dev server (requires a development build on device)
npm start

# Type-check (must exit 0 before any release)
npm run typecheck

# Run all tests
npm test

# Run tests in watch mode (from apps/mobile)
cd apps/mobile && npm run test:watch

# Run a single test file (pure business logic tests live in packages/utils, not apps/mobile)
cd packages/utils && npx vitest run src/settlements.test.ts

# Generate Supabase TypeScript types from local DB
npm run supabase:types

# Link to dev Supabase and push migrations
npx supabase link --project-ref aejywkbkcwyanhyzhrle
npx supabase db push

# Link to prod Supabase and push migrations
npx supabase link --project-ref fsfsqghbejwvgxujoyne
npx supabase db push

# Web export and local preview
npm run web:export && npm run web:serve
```

---

## Browser Testing

Claude Code has access to a real Chrome browser via the `claude-in-chrome` skill (Load with the Skill tool if the `mcp__claude-in-chrome__*` tools aren't already loaded). Use it for local UI verification instead of guessing from code alone — e.g. serving `docs/` and clicking through the consent-banner flow, watching `read_network_requests` to confirm a pixel/tracking script only fires after opt-in, or exercising `web.vacationist.app` end to end. This is the concrete mechanism for the "start the dev server and use the feature in a browser before reporting complete" rule above — don't skip it for UI/frontend changes just because no browser tool was explicitly requested.

Known quirk: the extension's network-request capture occasionally mis-reports a `503` for `keepalive: true` beacon-style POSTs (observed identically on Google Analytics' own long-established endpoint during Phase 14 testing) — treat that specific pattern as a capture artifact, not a real server error, and cross-check with a direct `curl` before concluding a beacon endpoint is actually broken.

**For app UI changes (not the marketing site), prefer `npm run web` (Expo's web dev server, live-reloading) over `npm run web:export && npm run web:serve`.** The export/serve pair produces a static production build — slow to rebuild after every edit, and easy to end up screenshotting a stale bundle. Reach for export/serve only when the thing under test is genuinely about the production build itself (e.g. verifying `vercel.json` cache headers, or the exported bundle size).

---

## Monorepo Structure

npm workspaces. Packages are symlinked under `node_modules/@vacationist/`.

| Package | Workspace name | Purpose |
|---------|---------------|---------|
| `apps/mobile` | `@vacationist/mobile` | Expo Router app — all screens, features, navigation |
| `packages/api` | `@vacationist/api` | **Only place** that imports and uses the Supabase client; raw query functions organized by domain |
| `packages/types` | `@vacationist/types` | Shared TypeScript types + Zod schemas — single source of truth for data shapes |
| `packages/ui` | `@vacationist/ui` | NativeWind design tokens and primitive components |
| `packages/utils` | `@vacationist/utils` | dayjs setup (UTC + timezone plugins), formatters |
| `packages/i18n` | `@vacationist/i18n` | i18next translations (`en`/`de`), `useLocale()` hook |

### Native modules (`apps/mobile/modules/`)
Local Expo native modules live here (autolinked by name). First one: `expo-restore-credentials`
(Phase 17, v1.35.0) — Android-only Kotlin bridge over Credential Manager's Restore Credentials
API for Zero-Tap Sign-In. **Any change to a native module — or adding one — is a full store
build, never OTA.** iOS/web must keep working: declare `"platforms"` narrowly in
`expo-module.config.json` and use `requireOptionalNativeModule` + a `Platform.OS` guard on the
JS side so the unsupported platforms resolve to a no-op.

---

## App Architecture

### Layer Build Order (mandatory for every feature)
```
DB migration → Types (@vacationist/types) → Service (@vacationist/api) → Hook (feature/hooks) → Component → Screen
```
Never build a higher layer before the layer below it is complete.

### State Management Boundary (strict — never mix)
- **TanStack Query** — all server data: trips, activities, expenses, votes, shopping lists, notifications
- **Zustand** — session user (id, name, avatar, role), UI state (active tab, sheet open/closed), toast queue, theme
- Never store server data in Zustand. Never fetch from DB in a Zustand action.

### Feature Structure (`apps/mobile/src/features/<feature>/`)
Each feature owns: `components/`, `hooks/`, `screens/`, `utils/`. Services live in `packages/api/src/`. Types live in `packages/types/src/`.

### Routing
Expo Router file-based routing in `apps/mobile/app/`. Route groups: `(auth)`, `(tabs)`, `trip/`, `activity/`, `expense/`.

### i18n Pattern
Translations live in `packages/i18n/src/locales/{en,de}/<namespace>.json`. Use the `useTranslation('<namespace>')` hook from `@vacationist/i18n`. Push notifications are sent via the Edge Function and **always use English** (server-side); in-app display uses the device locale. When adding UI text, add both `en` and `de` keys in the same PR.

---

## Critical Rules

### 🔴 Migration Immutability
- **NEVER edit a migration file after it has been pushed to any environment.** Create a new migration file instead.
- After every prod push, verify schema parity with a dump diff:
  ```bash
  npx supabase link --project-ref fsfsqghbejwvgxujoyne
  npx supabase db dump --linked --schema-only -f prod_schema.sql
  npx supabase link --project-ref aejywkbkcwyanhyzhrle
  npx supabase db dump --linked --schema-only -f dev_schema.sql
  diff dev_schema.sql prod_schema.sql
  ```

### 🔴 Realtime Subscriptions
Every `postgres_changes` subscription **must** include a `filter: 'trip_id=eq.${tripId}'` parameter. Never subscribe without a filter (global O(events × subscribers) load). The filter column must exist directly on the subscribed table — use denormalized `trip_id` columns (already present on `activity_votes`, `accommodation_votes`, `transfer_flight_votes`, `transfer_flight_passengers`, `transfer_vehicle_passengers`, `expense_splits`, `shopping_items`). Use deterministic channel names: `channel-type:${tripId}` — no random suffixes. Prefer `refetchInterval` on TanStack Query over realtime for overview/aggregate screens.

### 🔴 Cloudflare — No Cost-Incurring Actions
Claude Code has authenticated Cloudflare MCP access (API, Bindings, Builds, Observability — `vacationist.app` zone) for DNS records, Transform Rules, and SSL/TLS settings on the marketing site. **Never take any action that could incur cost or move the account/zone off its current (free) plan** — this includes but is not limited to: upgrading a zone plan, enabling paid add-ons (Bot Management, Advanced Rate Limiting, Load Balancing, Argo, paid WAF rule packs beyond the free managed ruleset), purchasing or transferring domains, creating billable Workers/Pages usage beyond free-tier limits, or provisioning any paid product (R2, D1, paid KV tiers, etc.). Stick to genuinely free-tier operations: DNS record management, proxy on/off toggling, free-tier Transform Rules, and Edge Certificate/SSL settings (HSTS, encryption mode) on the existing free plan. **If it's unclear whether an action has a cost implication, stop and ask the Tech Lead before proceeding** — do not assume free-tier based on documentation alone, since Cloudflare's free-tier limits change and vary by feature.

### 🟡 Tests Must Pass
Run `npm test` from the repo root after any change to utilities or business logic. Never leave the test suite red.

### Auth Pattern
Use `supabase.auth.getSession()` (local storage, synchronous) for reading `user.id` in mutation functions. Reserve `supabase.auth.getUser()` (server round-trip) for security-sensitive server validation.

### Soft Deletes
`trips`, `activities`, `accommodations`, `shopping_items` use `deleted_at TIMESTAMPTZ`. Always filter `WHERE deleted_at IS NULL`. `expenses` is the exception — it uses `archived_at TIMESTAMPTZ` instead; filter `WHERE archived_at IS NULL`. Tables that do NOT soft-delete: `trip_members`, `votes`, `tour_activities`, `recipe_ingredients`, `trip_notes`, `activity_notes`.

### No `any` Types
TypeScript strict mode is always enabled. Use Zod for validation at all system boundaries.

### Pro Gating
Never add `is_pro` checks to RLS policies — all gating is application-layer only. Never delete data when Pro expires — hide it, never destroy it.

### 🟡 Theme & Design Modes
Every new component and screen **must be verified across all four modes**: `dark`, `light`, `system`, and `colorful`. Default theme for first-time users is **colorful on Android** and **dark on web**. Colorful is the most demanding mode — design for it first.

**Palette reference**

| Token | dark | light | colorful |
|-------|------|-------|----------|
| `background` | `#0F0F0F` | `#FFFFFF` | `#FDA444` |
| `surface` | `#1A1A1A` | `#F5F5F5` | `#FECE8A` |
| `primary` | `#6C63FF` | `#6C63FF` | `#8c6196` |
| `textPrimary` | `#FFFFFF` | `#111111` | `#690F0C` |

**Rules for every new component**

1. **Never hardcode colors** — use NativeWind tokens (`bg-surface`, `text-text-primary`, `border-border`) or `colors.*` / `useThemeColors()` from `@vacationist/ui`.
2. **Colorful: surface ≈ background** — `bg-surface` (`#FECE8A`) and `bg-background` (`#FDA444`) are close on web. Add `boxShadow: '0 1px 4px rgba(0,0,0,0.12)'` on web when `isColorful && Platform.OS === 'web'`.
3. **Colorful: white text on primary fails** — `bg-primary` (`#8c6196`) needs `colors.surface` (`#FECE8A`) text, not `#ffffff`. Use `theme === 'colorful' ? colors.surface : '#ffffff'` for any text/icon on a primary-coloured button or badge.
4. **Colorful: vote/status borders need boosting** — success border: `#00A864` (hardcoded, brighter than `colors.success`); negative/warning vote border: `colors.danger` (red, not orange — keeps it distinct from the orange default `colors.border`); `group_blocker` border: `colors.danger`. Increase `borderWidth` from 1 → 2.
5. **Use `useResolvedTheme()`** from `@vacationist/ui` whenever a component needs conditional colorful styling. Never read theme directly from the Zustand store in UI components.
6. **Flash prevention (web)** — if a new theme token is added to `global.css`, update the inline script in `app/+html.tsx` so the `<html>` class is set before React mounts.

**Checklist for new UI work**

- [ ] Tested in dark mode (Android or web `.dark` class)
- [ ] Tested in light mode
- [ ] Tested in colorful mode — cards visible? text contrast passing? borders legible?
- [ ] Web-specific `boxShadow` added for colorful card surfaces
- [ ] No hardcoded `'#ffffff'` or `'#000000'` in JSX styles

### 🔴 Offline Mode (Phase 19 / v1.37.0)

The app must stay usable offline for **7 days** without a connection — reading cached trip data,
queuing writes — and must **never** show the login screen while valid credentials are on disk
(the login screen's Turnstile widget can't load offline = a total lockout). See
`.claude/skills/offline-session-durability/SKILL.md`.

- **Never `reset()` / sign the user out on a network error.** `getSession()` returning `null`
  offline means "token expired, can't refresh right now", not "signed out" — the refresh token
  is still valid. `useAuthInit` trusts the stored session inside the 7-day window; past it,
  `<OfflineReauthGate>` asks for biometric/PIN to extend.
- **A failed Keychain read is also not a sign-out (iOS, v1.37.2).** Auth Keychain items use
  `SECURE_STORE_OPTIONS` = `AFTER_FIRST_UNLOCK` (never expo-secure-store's `WHEN_UNLOCKED` default,
  which throws on a locked device — Sentry `REACT-NATIVE-M`). Use `readStoredSessionResult()`
  (`storageUnavailable` flag) — not bare `readStoredSession()` — when a null result would gate a
  sign-out or the login screen. See the `keychain-accessibility` skill.
- **Every new `packages/api` write helper reads identity via `getUserIdOfflineSafe()`**
  (`packages/api/src/session.ts`) — never `if (!session?.user) throw new Error('Not authenticated')`.
- **The offline mutation queue is persisted separately** in MMKV `MUTATION_QUEUE_v1`
  (`apps/mobile/src/utils/mutationQueue.ts`), not inside the query-cache blob. Query cache is
  `maxAge: 30d` + an automatic app-version `buster` — no more hand-bumping `REACT_QUERY_CACHE_v2`.
- **Query-cache `gcTime` (in-memory) is 24h, deliberately shorter than the persister `maxAge: 30d`
  (disk)** — the disk blob backs offline, not in-memory retention. Don't re-raise `gcTime` to
  "match" `maxAge` (v1.37.3, memory-growth fix). Persister `throttleTime` is 4s for the same reason.
- Every `PERSISTED_MUTATION_KEYS` entry must have a matching `setMutationDefaults` registration —
  `apps/mobile/src/utils/persistedMutationKeys.test.ts` fails the build otherwise.
- Offline UX conventions (`isMutationBusy`, `getQueryDisplayState`, optimistic `onMutate` +
  rollback) still apply to every new mutation/screen — see `offline-ux-patterns` skill.

---

## Supabase Changes Workflow

After every migration cycle:
1. Apply migration to **dev** first: `npx supabase link --project-ref aejywkbkcwyanhyzhrle && npx supabase db push`
2. Evaluate if the migration is safe for prod (non-destructive, backwards-compatible)
3. If safe: apply to prod immediately, then re-link to dev
4. If not safe: inform the user with a clear explanation before proceeding
5. Update `engineering/supabase.md` with a log entry describing the migration

---

## First-Launch Tutorial

The tutorial is a 5-slide fullscreen modal shown once to every new user. Slides and copy live in `packages/i18n/src/locales/{en,de}/tutorial.json`. The modal component is `apps/mobile/src/features/tutorial/components/TutorialModal.tsx`. It is mounted in `apps/mobile/app/(tabs)/_layout.tsx`.

**When adding a major feature:** Update both `tutorial.json` locale files to reflect it (add, update, or replace a slide). Keep the slide count at 5 — repurpose an existing slide rather than adding a sixth. Bump the MMKV key in `apps/mobile/src/features/tutorial/hooks/useTutorialSeen.ts` from `tutorial_seen_v1` → `tutorial_seen_v2` (etc.) so existing users see the updated tutorial once.

---

## Example Trip for New Users

Every new non-guest user automatically gets a pre-populated demo trip via the `create-example-trip` Edge Function (`supabase/functions/create-example-trip/index.ts`). It is triggered by the `trg_create_example_trip` AFTER INSERT trigger on `public.users`.

**When adding a new feature that creates new entity types:** Update the edge function to include a representative example of the new entity in the demo trip so new users can explore it. The guard at the top of the function (`count > 0`) prevents re-creation for existing users; it is safe to update example content at any time — only new sign-ups will see it.

---

## Account Deletion (`delete_own_account`)

`public.delete_own_account()` (`supabase/migrations/20260707110000_fix_delete_own_account_cascade.sql`, most recently patched by `20260727130000_fix_delete_own_account_joined_at_and_chat.sql`) anonymizes a user's content by reassigning every non-cascading FK to `public.users` over to the sentinel `00000000-0000-0000-0000-000000000000` ("Deleted User") before deleting the `auth.users` row.

**When adding a new table with a `created_by` / `paid_by` / `user_id` (etc.) FK to `public.users` that is NOT `ON DELETE CASCADE`:** add a reassignment line for it to `delete_own_account()` in the same migration. Missing this blocks account deletion with a foreign-key violation for any user who has a row in that table — this exact gap is what happened when `trip_messages` shipped without a matching update (fixed 2026-07-27, see `engineering/supabase.md`). To check for gaps, run the query in that log entry's migration verification section against `pg_constraint`.

**The retention behaviour of this function (what's destroyed vs. anonymized-and-kept) is documented for end users at `docs/delete-account.html` / `marketing/site/content/de/legal/delete-account.md`, and referenced from `docs/privacy-policy.html` §7.** Google Play requires this page's URL in the Play Console Data Safety "account deletion" field (see `engineering/play_data_safety.md`). If the sentinel-reassignment list in `delete_own_account()` changes — a new table added, or a table moved from "kept, anonymized" to "deleted" or vice versa — update both docs pages (EN + DE) in the same PR so the disclosure stays accurate.

---

## Marketing Site (docs/ — vacationist.app)

GitHub Pages serves `docs/` directly (no CI). SEO pages are **generated** — never edit generated HTML by hand.

### 🔴 Source of truth vs. generated output

| Edit this | To change | Then |
|-----------|-----------|------|
| `docs/index.html` | English landing page (hand-authored) | `npm run build:site` (regenerates `/de/`) |
| `docs/i18n/en.js` + `de.js` | All landing-page copy, both languages | Bump `CACHE_VER` in `docs/i18n.js` + `npm run build:site` |
| `marketing/site/content/**/*.md` | Blog, `/vs/`, `/alternatives/`, `/features/`, `/de/legal/` (Impressum, Datenschutz, AGB), `/de/alternatives/` pages | `npm run build:site` |
| `marketing/site/site.css` | Styling of all generated pages | `npm run build:site` |
| `marketing/site/build.mjs` | Templates, nav/footer links, sitemap, `/de/` transform | `npm run build:site` |
| `marketing/site/consent.js` | Cookie-consent banner + GA loader, all 43 pages (36 generated + 7 hand-authored) | `npm run build:site` (copies to `docs/assets/consent.js`) |
| `marketing/site/fonts/**` | Self-hosted Inter (variable, latin subset) | `npm run build:site` (copies to `docs/assets/fonts/`, via `copyFileSync` — never `writeOut`, which corrupts binaries) |

**NEVER hand-edit:** `docs/{vs,alternatives,blog,features,de,assets}/**` and `docs/sitemap.xml` — all build output, overwritten on every run. `docs/de/index.html` is generated by transforming `docs/index.html` with `de.js` translations (bump `DE_HOME_LASTMOD` in build.mjs on material changes). `docs/de/impressum/`, `docs/de/privacy-policy/`, `docs/de/terms-of-service/` are generated from `marketing/site/content/de/legal/*.md` — never edit them directly.

**Hand-authored pages carrying their own `<script defer src="/assets/consent.js">` (9, not 5 — easy to undercount):** `docs/index.html`, `docs/privacy-policy.html`, `docs/terms-of-service.html`, `docs/impressum.html`, `docs/delete-account.html`, `docs/404.html`, `docs/join.html`, `docs/scan/android-qr/index.html`, `docs/get-app.html`. Any new hand-authored page needs the same `<script>` tag or it silently keeps loading nothing (fails closed) rather than gating GA correctly on that page.

**Cookie consent (`consent.js`):** Google Analytics (`G-4DRBWGQHE3`) is never requested until the visitor accepts via the banner — Consent Mode v2 defaults are pushed on every page before anything else loads. Banner copy lives inside `consent.js`'s `COPY` table, **not** in `docs/i18n/*.js` — generated pages never load `i18n.js`, and `renderGermanHome()` strips it from `/de/index.html`, so an in-script table is the only thing that reaches all 43 pages correctly localized. The re-open entry point is a plain `<a href="#cookie-settings">` link (in `FOOTER_LINKS` for generated pages, hand-added to the footer of hand-authored ones) — `consent.js` installs one delegated click handler, so no other wiring is needed.

**Security response headers (HSTS, X-Content-Type-Options, X-Frame-Options, CSP, Referrer-Policy) are NOT configured anywhere in this repo.** GitHub Pages has no mechanism for custom response headers, so they are delivered at the Cloudflare edge on the `vacationist.app` zone (DNS is on Cloudflare, apex proxied): a Transform Rule (phase `http_response_headers_transform`) sets the four static headers, and HSTS is a zone-level Edge Certificate setting. The zone's built-in "Always Use HTTPS" toggle is deliberately left **off** — a custom Redirect Rule (phase `http_request_dynamic_redirect`) does the HTTP→HTTPS redirect instead, with an explicit exemption for `/.well-known/acme-challenge/*` so GitHub Pages' certificate renewal is never redirected. **Do not turn the built-in toggle on** — it would be redundant with the custom rule, not complementary. If a future audit reports headers missing, check the Cloudflare zone (via the dashboard or the authenticated Cloudflare MCP tools) before assuming a code fix is needed — see `engineering/supabase.md` (2026-08-06 entries) for exact ruleset/rule IDs and why the obvious API shapes (`always_use_https` on a Configuration Rule, action `set_response_headers`) don't actually exist.

### Rules

- **Bilingual copy:** every text change on the landing page needs both `en.js` and `de.js` keys (the hardcoded HTML is only the pre-JS fallback — keep it matching `en.js`). New elements get `data-i18n="key"` (`data-i18n-html` for markup, `data-i18n-href` for language-dependent links).
- **Language UX:** DE always before EN in switchers (DACH-first). `/de/` is static German; `/` is English with client-side swap; `?lang=en|de` overrides detection.
- **New blog post:** write it in **both languages** — `content/blog/<slug>.md` and a full German translation at `content/de/blog/<slug>.md`, each with `blogIndex: true` and bidirectional `altPath` (same as every existing post; there is no EN-only path). FAQ under `## Frequently asked questions` / `## Häufige Fragen` auto-becomes FAQPage JSON-LD. Run build, then add the URL to `docs/llms.txt` **as a Markdown link** (`- [Title](url): note`) under the `## Blog` section — a bare URL fails Lighthouse's Agentic Browsing audit ("file contains no links").
- **New page pairs (EN↔DE):** set bidirectional `altPath` front matter — build validates and emits hreflang + sitemap alternates.
- **SEO title/description length:** `build.mjs`'s `loadPages()` warns (non-fatally) when a page's title exceeds 60 chars or description exceeds 160 — check build output for `[seo]` lines after editing front matter. It warns rather than throws because most existing pages already exceed these budgets (pre-existing debt, not a regression gate) — don't let the warning count block an unrelated build.
- **Verify:** run build **twice** (second run must produce zero git diff), then `npm run serve:docs` (port 3001) and click through `/`, `/de/`, `/blog/`.
- Deploy = commit + push to `main` (after user approval). Post-deploy: resubmit `sitemap.xml` in Search Console.

### 🔴 No em dashes in visitor-facing copy
Write landing-page and marketing copy with a plain hyphen (`-`), never an em dash (`—`) — em dashes
read as an AI-writing tell, and a full sweep already removed every one from the site once (2026-10-04,
see the `em-dash-hyphen-sweep` skill). This applies to anything a visitor, search engine, or AI
crawler reads: `docs/index.html`, `docs/i18n/{en,de}.js`, every `marketing/site/content/**/*.md`
(body + front matter), `docs/llms.txt`, and any user-visible string literal you add to
`marketing/site/build.mjs` (`APP_LD`, `STR`, `HOWTO_LD`, `ratingProofText`, or similar).
- **English:** just don't type one. If you're pasting or adapting text that has one, swap it for
  `-` before it lands in any of the files above.
- **German:** don't swap to a bare hyphen — write the sentence without a dash at all (comma, colon,
  parentheses, or two sentences). An em dash isn't standard German typography either way, so this
  isn't a workaround, it's the correct form.
- **Exempt (leave em dashes alone):** code comments everywhere (`//`, `/* */`, `<!-- -->` — this
  repo's established comment style uses them freely, including in this file), dev-facing
  `console.log`/`console.warn`/`throw new Error()` strings in `build.mjs`/`og-image.mjs`, and
  `docs/robots.txt`'s `#` comments.
- `npm run test:site` enforces this automatically (the "Em dash guard" check in `site.test.js`) —
  it strips `<script>`/`<style>`/`<!-- -->` but still scans JSON-LD and runs over `docs/llms.txt` /
  `docs/llms-full.txt` whole. Let it fail loudly rather than hand-auditing for stray em dashes.
- Not covered by the guard, and not yet swept: `play-store/listing.md` and
  `marketing/product-hunt-launch.md` / baked `social-media/**` creatives. Apply the same rule there
  by hand if you touch them.

---

## Release Strategy

### Version Numbering (`app.config.ts`)
| Bump | When | Delivery |
|------|------|----------|
| PATCH `1.0.x` | Bug fixes, no native/plugin changes | OTA update |
| MINOR `1.x.0` | New features, UI, dependency upgrades | Full Play Store build |
| MAJOR `x.0.0` | Breaking architecture change | Full Play Store build |

Build number is managed by EAS remotely (`autoIncrement: true`) — never edit it manually.

### OTA Updates (expo-updates)
`runtimeVersion.policy: "fingerprint"` — OTA only delivers to builds with a matching native fingerprint.

```bash
eas update --branch production --message "fix: <description>"
eas update --branch preview --message "fix: <description>"
eas update:list --branch production --limit 5
```

**Use OTA for:** bug fixes, text/copy changes, non-native UI, TanStack Query tweaks.
**Full build required for:** new native modules, Expo plugin changes, SDK upgrades, `app.config.ts` plugin additions.

### Full Build Pipeline
```bash
npm run typecheck                        # must exit 0
eas build --profile preview --platform android   # test on device first
eas build --profile production --platform android
eas submit --profile production --platform android

eas build --profile preview --platform ios       # test via TestFlight/internal first
eas build --profile production --platform ios
eas submit --profile production --platform ios
```

### Pre-Release Checklist
- [ ] `npm run typecheck` exits 0
- [ ] Preview APK tested on a physical Android device
- [ ] Preview iOS build tested via TestFlight (or `development-simulator` profile) on a physical device
- [ ] Google Sign-In completes successfully (Android + iOS)
- [ ] Sign in with Apple completes successfully, incl. account-deletion token revocation (iOS only — see `engineering/supabase.md` 2026-08-10)
- [ ] Push notification delivered end-to-end (prod Supabase → device)
- [ ] Travel document encrypt → biometric unlock → decrypt works
- [ ] `version` bumped in `app.config.ts` for MINOR or MAJOR releases
- [ ] Web build passes: `npm run web:export`

### Play Store Rollout
| Stage | Rollout % | Hold | Promote when |
|-------|-----------|------|--------------|
| Initial | 10% | 24 h | Crash rate < 0.5% |
| Mid | 50% | 24 h | Crash rate still < 0.5% |
| Full | 100% | — | — |

**Halt immediately if:** Sentry crash rate > 1% of sessions, or Play Console ANR rate crosses Android Vitals "bad behaviour" threshold.

For confirmed PATCH hotfixes: skip staging, go straight to 100%.

### App Store Rollout
App Store Connect's phased release is a fixed 7-day ramp (1% → 100% over Days 1–7, non-configurable percentages) rather than Play's manual-gate stages — the only lever is **pausing** it.

| Day | Approx. rollout % (Apple-fixed) | Action |
|-----|----------------------------------|--------|
| 1–3 | 1% → 10% | Watch Sentry iOS crash rate + Xcode Organizer closely |
| 4–7 | 20% → 100% | Continue monitoring; pause if thresholds are crossed |

**Halt immediately if:** Sentry crash rate > 1% of iOS sessions, or Xcode Organizer flags a spike in crashes/hangs for the new build — pause the phased release in App Store Connect (does not remove the app, just freezes the ramp at its current %).

For confirmed PATCH hotfixes: phased release can be disabled per-submission in App Store Connect to go to 100% immediately, same intent as Play's "skip staging" rule above.

**Review turnaround:** unlike Play's near-instant rollout after upload, App Store review typically takes 24–48h before a build is even eligible to start rolling out — factor this into release timing, especially for hotfixes.

### Web Deployment (Vercel)
Every push to `main` triggers an automatic production deployment to `web.vacationist.app`. Vercel config is in `vercel.json` — do not override in the dashboard.

**`web.vacationist.app` is deliberately noindexed** (`public/robots.txt` full `Disallow: /`, `<meta name="robots" content="noindex, nofollow">` in `apps/mobile/app/+html.tsx`, `X-Robots-Tag` header in `vercel.json`) — it's the authenticated app, not a marketing surface; `vacationist.app` (GitHub Pages) is the sole SEO target. Don't add it back to any sitemap or loosen the robots rules without a Tech Lead call.

**Known LCP issue (unresolved):** the web export ships as one monolithic Metro bundle (~1.4MB Brotli-compressed, ~5.8MB raw) with no route-level code-splitting, despite `app.config.ts` already setting `web.output: 'static'`. Since this is a pure client-rendered SPA, LCP is fully gated on that bundle downloading + parsing + executing — this is the confirmed root cause of a ~10s LCP under throttled conditions. Fixing it requires verified research into Expo Router SDK 55's route-level lazy-bundling options (do not guess at Metro/Expo config flags — verify against current docs first) and isn't done yet. Immutable-asset caching (`/_expo/static/(.*)` → `max-age=31536000, immutable` in `vercel.json`) is already fixed and helps repeat visits, but not first-load LCP.

---

## Key IDs & References

| Item | Value |
|------|-------|
| EAS project ID | `a1dc4172-7c41-4aa9-a44d-afb1a0088278` |
| Android package | `com.vacationist.mobile` |
| iOS bundle identifier | `com.vacationist.mobile` |
| App Store Connect app ID (`ascAppId` / `AppStoreID`) | `6800049398` |
| Apple Team ID (`appleTeamId`) | `93VX3MQ439` |
| App Store listing | `https://apps.apple.com/us/app/vacationist/id6800049398` |
| Supabase prod ref | `fsfsqghbejwvgxujoyne` |
| Supabase dev ref | `aejywkbkcwyanhyzhrle` |
| Web app | `https://web.vacationist.app` |
| OTA update URL | `https://u.expo.dev/a1dc4172-7c41-4aa9-a44d-afb1a0088278` |
| Play Store service account | `./play-store-service-account.json` |
| Privacy policy | `https://vacationist.app/privacy-policy.html` |
| Terms of service | `https://vacationist.app/terms-of-service.html` |