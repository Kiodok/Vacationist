# Marketing Site & Editorial Rules (`marketing/` and `docs/`)

Loaded automatically when working under `marketing/`. Never place a `GEMINI.md` inside `docs/` — GitHub Pages serves `docs/` publicly.

GitHub Pages serves `docs/` directly from `main` (no CI). SEO pages are **generated** — never edit generated HTML by hand.

## Source of Truth vs. Generated Output

| Edit this | To change | Then |
|-----------|-----------|------|
| `docs/index.html` | English landing page (hand-authored) | `npm run build:site` (regenerates `/de/`) |
| `docs/i18n/en.js` + `de.js` | All landing-page copy, both languages | Bump `CACHE_VER` in `docs/i18n.js` + `npm run build:site` |
| `marketing/site/content/**/*.md` | Blog, `/vs/`, `/alternatives/`, `/features/`, `/for/`, `/use-cases/`, `/de/legal/`, `/de/alternatives/`, `/split-calculator/`, `/changelog/` | `npm run build:site` |
| `marketing/site/site.css` | Styling of all generated pages | `npm run build:site` |
| `marketing/site/build.mjs` | Templates, nav/footer links, sitemap, JSON-LD, `/de/` transform | `npm run build:site` |
| `marketing/site/consent.js` | Cookie-consent banner + GA loader, all pages | `npm run build:site` (copies to `docs/assets/consent.js`) |
| `marketing/site/fonts/**` | Self-hosted Inter (variable, latin subset) | `npm run build:site` (copies via `copyFileSync` — never `writeOut`, which corrupts binaries) |

- **NEVER hand-edit:** `docs/{vs,alternatives,blog,features,for,use-cases,split-calculator,changelog,de,assets}/**`, `docs/sitemap.xml`, `docs/llms-full.txt`, or `docs/index.md` — all build output overwritten on every run.
- `docs/de/index.html` is generated from `docs/index.html` + `de.js` (bump `HOME_LASTMOD` / `DE_HOME_LASTMOD` in `build.mjs` on material changes). `docs/de/{impressum,privacy-policy,terms-of-service,delete-account}/` are generated from `marketing/site/content/de/legal/*.md`.
- **9 hand-authored pages carry `<script defer src="/assets/consent.js">`:** `docs/index.html`, `docs/privacy-policy.html`, `docs/terms-of-service.html`, `docs/impressum.html`, `docs/delete-account.html`, `docs/404.html`, `docs/join.html`, `docs/scan/android-qr/index.html`, `docs/get-app.html`. Any new hand-authored page must include the same `<script>` tag and footer `<a href="#cookie-settings">` link or GA consent fails closed.
- **Cookie consent (`consent.js`):** Google Analytics (`G-4DRBWGQHE3`) never loads until opt-in (Consent Mode v2 default-denied). Banner copy lives inside `consent.js`'s `COPY` table (not `docs/i18n/*.js`) so all generated and transformed pages get localized banner copy.

## Cloudflare & Security Response Headers

Security response headers (`HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `CSP`, `Referrer-Policy`) and `/assets/*` immutable caching are NOT configured in this repo — GitHub Pages does not support custom headers. They are delivered at the Cloudflare edge on `vacationist.app` (Transform Ruleset `4722ba5424cc4b409525deabe507800a` + Edge Certificate HSTS).

- **Do NOT turn on Cloudflare's built-in "Always Use HTTPS" toggle** — a custom Redirect Rule (`force_https_except_acme`, ruleset `a781e92778834bca898fe315547ed4f6`) handles HTTP→HTTPS while exempting `/.well-known/acme-challenge/*` for GitHub Pages certificate renewal.
- If an audit reports missing headers, check Cloudflare via the Cloudflare MCP plugin before assuming a repo fix (see `engineering/supabase.md` 2026-08-06 and 2026-12-15 entries).

## Content, SEO, GEO & Language Rules

- **Bilingual copy:** every landing-page text change updates both `docs/i18n/en.js` and `de.js` (keep hardcoded `docs/index.html` fallback matching `en.js`). Use `data-i18n="key"` (`data-i18n-html` for markup, `data-i18n-href` for language-dependent links).
- **Language UX:** `DE` always comes before `EN` in switchers (DACH-first). `/de/` is static German; `/` is English with client-side swap; `?lang=en|de` overrides detection.
- **Natural German (never literal):** draft German copy *as German*, not sentence-by-sentence calques of English. See `.agents/skills/german-copy-natural-not-literal/SKILL.md`.
- **New blog posts & EN↔DE page pairs:** always ship **both** `content/.../<slug>.md` and `content/de/.../<slug>.md` with bidirectional `altPath` front matter (`blogIndex: true` on blog posts; no EN-only blog path). FAQ under `## Frequently asked questions` / `## Häufige Fragen` auto-generates `FAQPage` JSON-LD.
- **`docs/llms.txt`:** hand-maintained; add new pages using **Markdown links** (`- [Title](url): note`) — bare URLs fail Lighthouse's Agentic Browsing audit.
- **SEO title/description hard build gates:** `build.mjs`'s `loadPages()` throws immediately if `title` > 60 chars or `description` > 160 chars.
- **`APP_VERSION` sync:** bump `APP_VERSION` in `build.mjs` whenever `apps/mobile/app.config.ts` `version` changes (patch included — enforced by `site.test.js`).
- **GEO citation & factual guardrails (`marketing/geo-citations.md`):**
  - Primary sources only; no invented usage/market statistics; no pre-announcing Pro/paid tiers (Pro is not in code; keep present-tense free/no-ads wording); never fabricate ratings (`aggregateRating` stays gated below `REVIEW_SCHEMA_MIN = 25` via `npm run ratings:sync`).
  - Hosting is **Switzerland (Zurich, Supabase `eu-central-2`)**, governed by Swiss FADP/nDSG; GDPR applies separately to EU users via Art. 3(2) — never claim "EU (Paris)" or "GDPR compliant because hosted in the EU".
  - GDPR Art. 32(1)(a) wording: "GDPR names encryption as an appropriate security measure" — never write "GDPR requires encryption".
  - `/about/`: first-person founder voice, verified facts only, avoid third-person pronouns for the Tech Lead.
- **Cross-origin canonicals:** never add canonical links between `vacationist.app` and `web.vacationist.app`.

## 🔴 No Em Dashes in Visitor-Facing Copy

Write marketing and landing-page copy with a plain hyphen (`-`), never an em dash (`—`) — em dashes read as an AI-writing tell (see `.agents/skills/em-dash-hyphen-sweep/SKILL.md`). Applies to: `docs/index.html`, `docs/i18n/{en,de}.js`, `marketing/site/content/**/*.md` (body + front matter), `docs/llms.txt`, and user-visible literals in `marketing/site/build.mjs`.

- **English:** swap any `—` for `-` before committing.
- **German:** do **not** swap `—` to a bare `-`; rewrite without a dash (comma, colon, parentheses, or two sentences), which is standard German typography.
- **Exempt:** code comments (`//`, `/* */`, `<!-- -->`), dev-only `console.log`/`throw Error` strings in `build.mjs`/`og-image.mjs`, and `docs/robots.txt` `#` comments.
- **Automated gate:** `npm run test:site` runs `site.test.js`'s Em Dash Guard over rendered HTML, JSON-LD, `docs/llms.txt`, and `docs/llms-full.txt`. Also apply manually when editing `play-store/listing.md`, `app-store/listing.md`, `marketing/product-hunt-launch.md`, and `social-media/**`.

## Verification

1. Run `npm run build:site` **twice** — second run must produce **zero `git diff`** across the full `docs/` tree (including binary `docs/assets/og/*.png`).
2. Run `npm run test:site` (must exit 0).
3. Start `npm run serve:docs` (port 3001) and inspect changed pages via Antigravity's `browser` subagent at desktop and phone (~390 px) widths (`/`, `/de/`, `/blog/`, and touched pages).
4. After push to `main`: resubmit `sitemap.xml` in Search Console when pages are added/updated.
