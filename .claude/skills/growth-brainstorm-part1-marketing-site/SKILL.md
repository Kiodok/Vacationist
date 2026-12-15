---
name: growth-brainstorm-part1-marketing-site
description: Use before touching /split-calculator/, /for/event-organizers/, /for/student-groups/, /changelog/, or the homepage vote-demo section, or before re-proposing a survey-backed stats page for the marketing site.
---

Part 1 (items 1.1, 1.2, 1.4, 1.5) of `marketing/growth-brainstorm-2026-12-15.md` shipped 2026-12-15: code-complete, built, automated-tested, and browser-verified. 1.3 was deliberately skipped and marked "WON'T DO THAT" in the source doc.

**What shipped (all EN+DE, generated pipeline except 1.1):**
- 1.1 — interactive vote demo section on the homepage (`docs/index.html`, below the hero, id `#vote-demo`). New `docs/i18n/{en,de}.js` keys under `demo.*`. Single-select chips mirroring the real 5-tier vote system (⭐👍🤷➡️💬) from `VoteChip.tsx`, decorative only, no backend/persistence. `HOME_LASTMOD` in `build.mjs` bumped to 2026-12-15.
- 1.2 — `/split-calculator/` + `/de/split-calculator/`. Real client-side settle-up calculator (`marketing/site/split-calculator.js`, served at `docs/assets/split-calculator.js`), a deliberate vanilla-JS reimplementation of `packages/utils/src/settlements.ts`'s `computeSettlements()` greedy algorithm (same threshold/rounding). Verified against a hand-calculated 3-person uneven-split scenario. New CSS in `marketing/site/site.css` (`.split-calc` block).
- 1.4 — `/for/event-organizers/` + `/for/student-groups/` and their `/de/for/...` pairs. Generated pipeline pages (not hand-authored noindex, per Tech Lead's explicit choice), framed around real features only (invite links, voting, expense splitting with business-cost flag) — never implies B2B seats/bulk admin/Pro tier, none of which exist. Each ends with a `mailto:meetdeep.de@gmail.com` partnership CTA.
- 1.5 — `/changelog/` + `/de/changelog/`. Covers v1.32.0 (first iOS release) through v1.41.0, one human-written paragraph per version/version-range, sourced from `git log` on `apps/mobile/app.config.ts` version bumps (not raw commit dumps).
- All new pages cross-linked bidirectionally via `related:` front matter (expenses/pricing/use-cases pages updated to point back), added to `FOOTER_LINKS.resources` (changelog only, not split-calculator or the `/for/` pages — those stay reachable via related-links/sitemap/llms.txt by design), and added to `docs/llms.txt` under new "## Tools" / "## For organizers" / "## Changelog" sections.

**1.3 (survey-backed stats page) — deliberately skipped, not built.**

**Why:** no survey has actually run, and `marketing/geo-citations.md` forbids publishing unsourced statistics. If a future session is asked to revisit growth-brainstorm-2026-12-15.md's §1, don't silently build 1.3 — check whether a real survey has since run before doing anything with it.

**Verification done:** `npm run build:site` run twice (zero diff on 2nd run = idempotency confirmed), `node marketing/site/site.test.js` and `consent.test.js` both green (including the em-dash guard — zero em dashes found), browser-verified on `localhost:3001` for `/`, `/de/`, `/split-calculator/`, `/for/event-organizers/`, `/changelog/`.

**Not yet committed** — staged only, per [[no-branches-main-only]] / commit-discipline: Tech Lead tests first.

**How to apply:** Before editing any of the 8 new URLs, or before re-reading `growth-brainstorm-2026-12-15.md` to plan "what's next," check this skill and the doc's own "SHIPPED 2026-12-15" status annotations first. Don't assume 1.3 is open to build without re-checking the citation-register constraint.
