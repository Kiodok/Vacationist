#!/usr/bin/env node
/**
 * Vacationist marketing-site builder.
 *
 * Reads Markdown content from marketing/site/content/**, renders static HTML
 * into docs/ (the GitHub Pages root), regenerates docs/sitemap.xml, and copies
 * the shared stylesheet to docs/assets/site.css.
 *
 * Output is deterministic: running the build twice produces a zero diff.
 * All dates come from front matter, never from the clock.
 *
 * Usage: npm run build:site
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { generateOgImage, ogImagePath } from './og-image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTENT_DIR = join(ROOT, 'marketing', 'site', 'content');
const DOCS_DIR = join(ROOT, 'docs');
const SITE = 'https://vacationist.app';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.vacationist.mobile';
const APP_STORE_URL = 'https://apps.apple.com/us/app/vacationist/id6800049398';
const WEB_APP_URL = 'https://web.vacationist.app';

/* Cache-busting for the shared, non-content-hashed static assets under
   /assets/ — Cloudflare sets a year-long immutable Cache-Control on these
   paths (see engineering/supabase.md), so each reference must change URL
   whenever its bytes change, or every visitor's browser (and the edge
   cache) would keep serving a stale copy for a year. Hashes are computed
   once per build, straight from the source files in marketing/site/ —
   never from the clock, so the build stays deterministic/zero-diff. */
const shortHash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const ASSET_VERSION = (() => {
  const read = (...parts) => readFileSync(join(ROOT, 'marketing', 'site', ...parts));
  const interFaceCss = read('fonts', 'inter-face.css');
  const fontWoff2 = read('fonts', 'InterVariable-latin.woff2');
  return {
    siteCss: shortHash(read('site.css')),
    consentJs: shortHash(read('consent.js')),
    trackJs: shortHash(read('track.js')),
    splitCalcJs: shortHash(read('split-calculator.js')),
    budgetCalcJs: shortHash(read('budget-calculator.js')),
    // Versioned off both the CSS text and the font binary, so a font-only
    // swap still busts the cache even if inter-face.css's text is unchanged
    // (exactly the kind of drift its own doc comment warns happened once).
    interFaceCss: shortHash(Buffer.concat([interFaceCss, fontWoff2])),
  };
})();

/* Rewrites every reference to a shared /assets/ file to carry its current
   ASSET_VERSION hash as a `?v=` query string, replacing any previous one so
   re-running the build is idempotent. Applied to every .html file written
   via writeOut() below — covers generated pages (renderPage()'s own
   template), the hand-authored homepage, its German transform, and the
   other 8 hand-authored pages, from one choke point. */
function applyAssetVersions(html) {
  return html
    .replace(/((?:src|href)="\/assets\/site\.css)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.siteCss}"`)
    .replace(/((?:src|href)="\/assets\/consent\.js)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.consentJs}"`)
    .replace(/((?:src|href)="\/assets\/track\.js)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.trackJs}"`)
    .replace(/((?:src|href)="\/assets\/split-calculator\.js)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.splitCalcJs}"`)
    .replace(/((?:src|href)="\/assets\/budget-calculator\.js)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.budgetCalcJs}"`)
    .replace(/((?:src|href)="\/assets\/fonts\/inter-face\.css)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.interFaceCss}"`)
    .replace(/((?:src|href)="\/assets\/fonts\/InterVariable-latin\.woff2)(?:\?v=[^"]*)?"/g, `$1?v=${ASSET_VERSION.interFaceCss}"`);
}
/* Per-page social-preview image (see og-image.mjs) — every generated content
   page gets its own, so shared links show a page-specific card instead of
   a generic one. The homepage (docs/index.html, hand-authored) keeps its
   own bespoke /og-image.png, untouched by this. */
const pageOgImage = (page) => `${SITE}/assets/og/${ogImagePath(page)}`;

/* Bump alongside apps/mobile/app.config.ts `version` on EVERY release, patch included —
   feeds SoftwareApplication.softwareVersion (see softwareApplicationLd). site.test.js's
   "softwareVersion drift check" asserts exact equality regardless of SEMVER bump size
   (the "MINOR/MAJOR" wording in this comment was itself stale drift — fixed 2026-10-03). */
const APP_VERSION = '1.43.3';

/* Growth Plan Q4 2026, Phase 2 — "harvest social proof". 25+ reviews is a documented
   threshold (marketing/growth-plan-2026-q4.md), not a gradient: below it, no rating is shown
   anywhere and no aggregateRating is emitted (dormant by default, verified zero-diff while
   marketing/site/store-ratings.json's combined count stays under this). Numbers come only from
   scripts/fetch-store-ratings.mjs (npm run ratings:sync) — never estimated by hand, per
   marketing/seo-strategy.md Pillar 4. */
const REVIEW_SCHEMA_MIN = 25;

function readStoreRatings() {
  try {
    const raw = readFileSync(join(ROOT, 'marketing', 'site', 'store-ratings.json'), 'utf8');
    const json = JSON.parse(raw);
    return json.combined ?? { ratingValue: null, ratingCount: 0 };
  } catch {
    // Not yet generated (fresh clone before the first `npm run ratings:sync`) — treat as zero,
    // never fabricate a number.
    return { ratingValue: null, ratingCount: 0 };
  }
}
const STORE_RATINGS = readStoreRatings();
const RATING_SCHEMA_ELIGIBLE = (STORE_RATINGS.ratingCount ?? 0) >= REVIEW_SCHEMA_MIN;

function ratingProofText(lang) {
  if (!RATING_SCHEMA_ELIGIBLE) return '';
  const { ratingValue, ratingCount } = STORE_RATINGS;
  return lang === 'de'
    ? `★ ${ratingValue} (${ratingCount} Bewertungen bei Google Play und im App Store)`
    : `★ ${ratingValue} - ${ratingCount} ratings across Google Play and the App Store`;
}

/**
 * Single source of truth for the SoftwareApplication/WebSite JSON-LD text,
 * shared by the hand-authored homepage's German transform (renderGermanHome)
 * and by generated pages that opt in via `appLd: true` front matter. Kept
 * here rather than in docs/i18n/*.js because generated content pages never
 * load docs/i18n — only the hand-authored homepage does.
 */
const APP_LD = {
  en: {
    description: 'The free group trip planning app. Vote on activities, split travel expenses with receipts attached, flag business costs on bookings and transport, track what each trip cost you across every trip, share packing lists, manage accommodations and transfers, keep flights and tickets with the trip, work for a week offline with no connection, and keep the whole group in sync - from the first idea to the last flight home.',
    featureList: 'Group activity voting, Travel expense splitting, Expense receipts and documents, Business cost reports across expenses, bookings and transport, Cross-trip spending analytics, Per-item currencies with daily exchange rates, Expense category breakdown, Group chat, Shared packing lists, Shared shopping lists, Trip timeline, Shared calendar, Flight, rental car and public transport management, Flight ticket and boarding pass storage, Encrypted travel documents, Real-time sync, Works offline for a week without a connection, Zero-tap sign-in on Android, Guest access without account',
    siteDescription: 'The free group trip planner - vote on activities, split travel expenses and attach receipts, share packing lists, and keep everyone in sync, online or offline.',
  },
  de: {
    description: 'Die kostenlose Gruppenreise-App: Aktivitäten abstimmen, Reisekosten teilen und Belege anhängen, Geschäftskosten bei Buchungen und Transport markieren, über alle Reisen hinweg verfolgen, was dich jede Reise gekostet hat, Packlisten teilen, Unterkünfte und Transfers verwalten, Flugtickets bei der Reise behalten, eine Woche lang offline weiterarbeiten und die ganze Gruppe synchron halten, von der ersten Idee bis zum letzten Heimflug.',
    featureList: 'Aktivitäten-Abstimmung, Reisekosten teilen, Belege und Dokumente zu Ausgaben, Geschäftskosten-Berichte über Ausgaben, Buchungen und Transport, Ausgaben-Analyse über alle Reisen, Eigene Währung pro Posten mit Tageskursen, Ausgaben-Kategorienübersicht, Gruppenchat, Geteilte Packlisten, Geteilte Einkaufslisten, Reisezeitplan, Gemeinsamer Kalender, Verwaltung von Flügen, Mietwagen und öffentlichen Verkehrsmitteln, Flugticket- und Bordkarten-Ablage, Verschlüsselte Reisedokumente, Echtzeit-Synchronisierung, Eine Woche lang offline nutzbar, Zero-Tap-Anmeldung auf Android, Gastzugang ohne Konto',
    siteDescription: 'Der kostenlose Gruppenreise-Planer: über Aktivitäten abstimmen, Reisekosten teilen und Belege anhängen, Packlisten teilen und alle synchron halten, online wie offline.',
  },
};

/* Real in-app screenshots (docs/assets/img/, generated by
   scripts/generate-web-screenshots.mjs from play-store/screenshots/). Fed into
   SoftwareApplication.screenshot and also shown inline on the matching
   /features/* pages. Captions are EN — schema ImageObject captions aren't a
   user-facing SEO surface. */
const APP_SCREENSHOTS = [
  ['vacationist-activities-greece.webp', 'Group activity voting with five-tier responses'],
  ['vacationist-expenses-greece.webp', 'Shared trip expenses with categories and live balances'],
  ['vacationist-expenses-settlements-greece.webp', 'Settle-up: who owes whom at the end of a trip'],
  ['vacationist-transfer-flights-greece.webp', 'Flights: vote on options, record the booking, assign passengers'],
].map(([file, caption]) => ({
  '@type': 'ImageObject',
  url: `${SITE}/assets/img/${file}`,
  caption,
}));

// For fresh insertion into head templates where the calling template literal
// has no indentation of its own (see jsonLd()'s block array, joined at column
// 0) — bakes in a 2-space indent so blocks align with surrounding <meta> tags.
const ldScript = (obj) =>
  `  <script type="application/ld+json">\n  ${JSON.stringify(obj, null, 2).split('\n').join('\n  ')}\n  </script>`;

// For regex-replacing a <script> block that's already indented in existing
// HTML (renderGermanHome, syncEnglishHomepageAppLd): the match starts at
// "<script", so the original file's leading whitespace before it is left
// untouched and must NOT be duplicated here — otherwise output indentation
// grows by two spaces every time the build re-reads its own prior output.
const ldScriptInPlace = (obj) =>
  `<script type="application/ld+json">\n  ${JSON.stringify(obj, null, 2).split('\n').join('\n  ')}\n  </script>`;

/* Replace the homepage's JSON-LD block of the given @type with `obj`. Throws if
   the block is absent — a plain String.replace would silently no-op and let the
   hand-authored homepage drift, which is the exact bug class this file exists to
   prevent. Function replacer (not a string) so `$` in the JSON is never treated
   as a replacement pattern. Every block object must list @context then @type
   first so the match below lines up. */
function replaceLdBlock(html, type, obj) {
  const re = new RegExp(
    `<script type="application/ld\\+json">\\s*\\{\\s*"@context": "https:\\/\\/schema\\.org",\\s*"@type": "${type}"[\\s\\S]*?<\\/script>`);
  if (!re.test(html)) throw new Error(`docs/index.html has no "${type}" JSON-LD block to update`);
  return html.replace(re, () => ldScriptInPlace(obj));
}

/* Founder/author entity. Embedded in full (never just an @id) wherever it is
   referenced — Organization.founder, SoftwareApplication.author, every Article
   author — because consumers don't fetch cross-document @id references; the
   shared @id + /about/ url is what lets them all resolve to one Person. The name
   stays literal because Google's Article guidelines want an author name, not
   only a reference. */
const PERSON_ID = `${SITE}/about/#gary-lude`;
function personLd() {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: 'Gary Lude',
    url: `${SITE}/about/`,
    jobTitle: 'Founder and developer',
    address: { '@type': 'PostalAddress', addressCountry: 'CH' },
  };
}

/* Only profiles that verifiably exist. The two store listings + the web app are
   the entity's real, checkable presences, plus the Reddit account the Tech Lead
   confirmed (2026-09-20). Other social profiles (Instagram, Product Hunt,
   LinkedIn) are deliberately NOT listed until the Tech Lead confirms an exact
   URL: asserting one that doesn't resolve would poison the very
   entity-consolidation signal sameAs exists to provide. */
const REDDIT_URL = 'https://www.reddit.com/user/vacationist-app/';
const SAME_AS = [APP_STORE_URL, PLAY_URL, WEB_APP_URL, REDDIT_URL];
const CONTACT_EMAIL = 'meetdeep.de@gmail.com';

const ORG_LD = {
  en: {
    slogan: 'Plan trips together, effortlessly.',
    knowsAbout: ['group travel planning', 'travel expense splitting', 'trip itinerary coordination', 'shared packing lists'],
  },
  de: {
    slogan: 'Reisen gemeinsam planen.',
    knowsAbout: ['Gruppenreiseplanung', 'Reisekosten teilen', 'Reiseablauf-Koordination', 'gemeinsame Packlisten'],
  },
};

function organizationLd(lang) {
  const o = ORG_LD[lang];
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE}/#org`,
    name: 'Vacationist',
    url: `${SITE}/`,
    logo: `${SITE}/favicon.svg`,
    slogan: o.slogan,
    description: APP_LD[lang].siteDescription,
    email: CONTACT_EMAIL,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: CONTACT_EMAIL,
      availableLanguage: ['en', 'de'],
    },
    founder: personLd(),
    foundingLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'CH' } },
    knowsAbout: o.knowsAbout,
    sameAs: SAME_AS,
  };
}

/* HowTo for the homepage's "Ready in three steps" section. Step names/text are
   read from the same docs/i18n/{en,de}.js keys that render the on-page steps, so
   the markup can never drift from what a visitor sees; only the HowTo's own
   name/description (which have no on-page counterpart) live here.
   NB: Google removed HowTo rich results in Aug 2023 — this is an extraction aid
   for answer engines, not a SERP feature. */
const HOWTO_LD = {
  en: {
    name: 'How to plan a group trip with Vacationist',
    description: 'Create a trip, invite your group with one link, and plan together - voting, expenses and lists in one place.',
  },
  de: {
    name: 'So planst du eine Gruppenreise mit Vacationist',
    description: 'Reise anlegen, die Gruppe mit einem Link einladen und gemeinsam planen: Abstimmungen, Kosten und Listen an einem Ort.',
  },
};

function homeUrl(lang) { return lang === 'de' ? `${SITE}/de/` : `${SITE}/`; }

function howToLd(lang) {
  const t = loadTranslations(lang);
  const h = HOWTO_LD[lang];
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: h.name,
    description: h.description,
    // Derived from the how.N.title/desc keys (numberedKeys(), defined below —
    // function declarations hoist) rather than a hardcoded [1, 2, 3]: a 4th
    // step added to the "Ready in three steps" section used to render
    // visibly while silently staying absent from this schema.
    step: numberedKeys(t, 'how', 'title').map((n) => ({
      '@type': 'HowToStep',
      position: n,
      name: t[`how.${n}.title`],
      text: t[`how.${n}.desc`],
      url: `${homeUrl(lang)}#how`,
    })),
  };
}

/* English id slugs for the #glossary terms (see gloss.N.term/def keys,
   docs/i18n/{en,de}.js) — ids stay English on both homepages since /de/ is a
   DOM transform of the English markup and ids are never translated.
   Index-aligned with the ascending order numberedKeys(t, 'gloss', 'term')
   returns; definedTermsLd() throws if a slug is missing for a term rather
   than silently mismatching id <-> term. */
const GLOSSARY_SLUGS = [
  'group-blocker', 'settle-up-plan', 'guest-join', 'business-cost-flag',
  'per-item-currency', 'organizer-document-access',
];

/* DefinedTermSet for the homepage's #glossary section — the product's own
   coined vocabulary (group blocker, settle-up plan, …), otherwise defined
   authoritatively nowhere but docs/llms.txt. Mirrors the visible gloss.N.*
   content exactly, same discipline as howToLd() above. */
function definedTermsLd(lang) {
  const t = loadTranslations(lang);
  const nums = numberedKeys(t, 'gloss', 'term');
  return {
    '@context': 'https://schema.org',
    '@type': 'DefinedTermSet',
    '@id': `${SITE}/#glossary`,
    name: t['gloss.title'],
    url: `${homeUrl(lang)}#glossary`,
    inLanguage: lang,
    hasDefinedTerm: nums.map((n, i) => {
      const slug = GLOSSARY_SLUGS[i];
      if (!slug) {
        throw new Error(`definedTermsLd(${lang}): GLOSSARY_SLUGS has no entry for gloss.${n} (index ${i}) — keep it index-aligned with the ascending gloss.N.term keys`);
      }
      return {
        '@type': 'DefinedTerm',
        '@id': `${SITE}/#term-${slug}`,
        name: t[`gloss.${n}.term`],
        description: t[`gloss.${n}.def`],
        inDefinedTermSet: { '@id': `${SITE}/#glossary` },
        url: `${homeUrl(lang)}#term-${slug}`,
      };
    }),
  };
}

/* WebPage for the two homepages, carrying the same SpeakableSpecification every
   generated page gets from jsonLd(). Selectors match elements that exist in
   docs/index.html: the hero entity sentence and the TL;DR block.
   `citation` mirrors the homepage's #facts section (fact.N.src/src.href in
   docs/i18n/{en,de}.js) — same source of truth feeds the visible links, this
   schema, and marketing/geo-citations.md's register, so none of the three can
   drift from the others. */
function homePageLd(lang) {
  const t = loadTranslations(lang);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: t['meta.title'],
    description: t['meta.description'],
    url: homeUrl(lang),
    inLanguage: lang,
    speakable: { '@type': 'SpeakableSpecification', cssSelector: ['.entity-def', '.tldr'] },
    about: { '@id': `${SITE}/#app` },
    isPartOf: { '@type': 'WebSite', name: 'Vacationist', url: `${SITE}/` },
    citation: numberedKeys(t, 'fact', 'claim').map((n) => ({
      '@type': 'CreativeWork', name: t[`fact.${n}.src`], url: t[`fact.${n}.src.href`],
    })),
  };
}

function softwareApplicationLd(lang) {
  const a = APP_LD[lang];
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${SITE}/#app`,
    name: 'Vacationist',
    applicationCategory: 'TravelApplication',
    applicationSubCategory: 'Group Trip Planner',
    operatingSystem: 'Android, iOS, Web',
    softwareVersion: APP_VERSION,
    description: a.description,
    url: `${SITE}/`,
    installUrl: [PLAY_URL, APP_STORE_URL],
    downloadUrl: [PLAY_URL, APP_STORE_URL],
    inLanguage: ['en', 'de'],
    isAccessibleForFree: true,
    featureList: a.featureList,
    screenshot: APP_SCREENSHOTS,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    author: personLd(),
    publisher: { '@id': `${SITE}/#org` },
    // Only emitted once the combined store review count clears REVIEW_SCHEMA_MIN — see
    // readStoreRatings() above. Must match a rating visible on the page (Pillar 4); the
    // homepage's #rating-proof line is kept in sync with the same STORE_RATINGS values.
    ...(RATING_SCHEMA_ELIGIBLE && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: STORE_RATINGS.ratingValue,
        ratingCount: STORE_RATINGS.ratingCount,
      },
    }),
  };
}

function webSiteLd(lang) {
  const a = APP_LD[lang];
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Vacationist',
    url: `${SITE}/`,
    description: a.siteDescription,
    inLanguage: lang,
  };
}

/* Bump when docs/index.html or docs/i18n/{en,de}.js content changes materially.
   Single source of truth for every homepage freshness signal: the generated
   /de/'s <lastmod>, the "/" entry in STATIC_SITEMAP_ENTRIES, and the visible
   #home-updated <time> injected into both homepages (see syncEnglishHomepageAppLd
   / renderGermanHome). Previously two independently hardcoded dates that only
   stayed in sync by discipline — collapsed into one constant here. */
const HOME_LASTMOD = '2027-01-02';
const DE_HOME_LASTMOD = HOME_LASTMOD;

/* ── Hand-authored pages included in the sitemap (not generated here) ── */
const STATIC_SITEMAP_ENTRIES = [
  {
    loc: `${SITE}/`, lastmod: HOME_LASTMOD, changefreq: 'monthly', priority: '1.0',
    alternates: [
      { hreflang: 'en', href: `${SITE}/` },
      { hreflang: 'de', href: `${SITE}/de/` },
      { hreflang: 'x-default', href: `${SITE}/` },
    ],
  },
  { loc: `${SITE}/scan/android-qr/`, lastmod: '2027-01-02', changefreq: 'monthly', priority: '0.6' },
  {
    loc: `${SITE}/privacy-policy.html`, lastmod: '2026-09-08', changefreq: 'yearly', priority: '0.4',
    alternates: [
      { hreflang: 'en', href: `${SITE}/privacy-policy.html` },
      { hreflang: 'de', href: `${SITE}/de/privacy-policy/` },
      { hreflang: 'x-default', href: `${SITE}/privacy-policy.html` },
    ],
  },
  {
    loc: `${SITE}/terms-of-service.html`, lastmod: '2026-09-03', changefreq: 'yearly', priority: '0.4',
    alternates: [
      { hreflang: 'en', href: `${SITE}/terms-of-service.html` },
      { hreflang: 'de', href: `${SITE}/de/terms-of-service/` },
      { hreflang: 'x-default', href: `${SITE}/terms-of-service.html` },
    ],
  },
  {
    loc: `${SITE}/delete-account.html`, lastmod: '2026-09-03', changefreq: 'yearly', priority: '0.4',
    alternates: [
      { hreflang: 'en', href: `${SITE}/delete-account.html` },
      { hreflang: 'de', href: `${SITE}/de/delete-account/` },
      { hreflang: 'x-default', href: `${SITE}/delete-account.html` },
    ],
  },
];
/* Note: /impressum.html is noindex — deliberately absent from the sitemap and
   from any hreflang cluster. The German /de/impressum/ page stands alone. */

/* ────────────────────────────── i18n strings ────────────────────────────── */

const STR = {
  en: {
    navRoadmap: 'Roadmap', navFeatures: 'Features', navBlog: 'Blog', navWebApp: '🌐 Web app', navGetApp: 'Get the app',
    breadcrumbHome: 'Home', breadcrumbBlog: 'Blog', breadcrumbFeatures: 'Features', breadcrumbUseCases: 'Use cases',
    breadcrumbVs: 'Comparisons', breadcrumbAlternatives: 'Alternatives',
    ctaTitle: 'Plan your next group trip with Vacationist',
    ctaText: 'Vote on activities, split expenses and attach receipts, and keep everyone in sync - free, no ads, and friends can join without an account. Available on iOS, Android, and the web.',
    ctaPlay: 'Get it on Play Store', ctaAppStore: 'Get it on App Store', ctaWeb: 'Open the Web App',
    related: 'Keep reading',
    footerTagline: 'The free group trip planner - vote on activities, split expenses with receipts, share lists, and keep everyone in sync.',
    footerProduct: 'Product', footerCompare: 'Compare', footerResources: 'Resources', footerLegal: 'Legal',
    footerCopy: '© 2027 Vacationist · Gary Lude, Switzerland',
    blogIndexTitle: 'Vacationist Blog - Group Travel Planning Guides',
    blogIndexDesc: 'Practical guides on planning group trips, splitting travel expenses, and coordinating friends, families, and teams - from the makers of Vacationist.',
    blogIndexH1: 'The Vacationist blog',
    blogIndexIntro: 'Practical, honest guides on planning group trips: coordination, expense splitting, voting, and everything in between.',
  },
  de: {
    navRoadmap: 'Roadmap', navFeatures: 'Funktionen', navBlog: 'Blog', navWebApp: '🌐 Web-App', navGetApp: 'App holen',
    breadcrumbHome: 'Startseite', breadcrumbBlog: 'Blog', breadcrumbFeatures: 'Funktionen', breadcrumbUseCases: 'Anwendungsfälle',
    breadcrumbVs: 'Vergleiche', breadcrumbAlternatives: 'Alternativen',
    ctaTitle: 'Plane deine nächste Gruppenreise mit Vacationist',
    ctaText: 'Über Aktivitäten abstimmen, Kosten teilen und Belege anhängen und alle auf dem gleichen Stand halten - kostenlos, ohne Werbung, und Freunde machen ohne Konto mit. Verfügbar für iOS, Android und im Web.',
    ctaPlay: 'Bei Google Play laden', ctaAppStore: 'Im App Store laden', ctaWeb: 'Web-App öffnen',
    related: 'Weiterlesen',
    footerTagline: 'Der kostenlose Gruppenreise-Planer - über Aktivitäten abstimmen, Kosten teilen und Belege anhängen, Listen gemeinsam führen.',
    footerProduct: 'Produkt', footerCompare: 'Vergleiche', footerResources: 'Ressourcen', footerLegal: 'Rechtliches',
    footerCopy: '© 2027 Vacationist · Gary Lude, Schweiz',
    blogIndexTitle: 'Vacationist Blog - Guides für Gruppenreisen',
    blogIndexDesc: 'Praktische Guides rund um Gruppenreisen: Planung, Kostenteilung, Abstimmungen und Koordination - auf Deutsch und Englisch.',
    blogIndexH1: 'Der Vacationist-Blog',
    blogIndexIntro: 'Praktische, ehrliche Guides zur Planung von Gruppenreisen.',
  },
};

const FOOTER_LINKS = {
  en: {
    product: [
      [`${WEB_APP_URL}/roadmap`, 'Roadmap'],
      ['/features/', 'All features'],
      ['/features/voting/', 'Activity voting'],
      ['/features/expenses/', 'Expense splitting'],
      ['/features/shopping-lists/', 'Shared lists'],
      ['/features/travel-documents/', 'Travel documents'],
      ['/features/transfers/', 'Transfers & flights'],
      ['/features/analytics/', 'Trip costs & analytics'],
      ['/features/offline/', 'Offline mode'],
      ['/features/chat/', 'Group chat'],
      // Only 2 of 6 /use-cases/ niches are footer-linked sitewide (space —
      // the product column is already 5 features + these). Bachelorette +
      // van-life chosen as the broadest-appeal pair; revisit once Search
      // Console shows which niches are actually ranking (see
      // marketing/seo-strategy.md, Pillar 5 "next niches to scale").
      ['/use-cases/', 'Use cases'],
      ['/use-cases/bachelorette-party-planner/', 'Bachelorette party planner'],
      ['/use-cases/van-life-trip-planner/', 'Van life trip planner'],
    ],
    compare: [
      ['/vs/', 'All comparisons'],
      ['/vs/splitwise/', 'Vacationist vs. Splitwise'],
      ['/vs/wanderlog/', 'Vacationist vs. Wanderlog'],
      ['/alternatives/', 'All alternatives'],
      ['/alternatives/splitwise/', 'Splitwise alternatives'],
      ['/alternatives/wanderlog/', 'Wanderlog alternatives'],
    ],
    resources: [
      ['/blog/', 'Blog'],
      ['/changelog/', 'Changelog'],
      ['/group-trip-planner/', 'How to plan a group trip'],
      ['/split-travel-expenses/', 'How to split travel expenses'],
      ['/group-vacation-voting/', 'Group vacation voting'],
      ['/blog/how-to-plan-a-group-trip/', 'Group trip planning guide'],
      ['/blog/best-group-travel-apps-2026/', 'Best group travel apps'],
      ['/blog/how-to-split-travel-expenses/', 'Expense splitting guide'],
      ['/pricing/', 'Pricing'],
      ['/about/', 'About'],
      ['/llms.txt', 'llms.txt'],
    ],
    legal: [
      ['/privacy-policy.html', 'Privacy Policy'],
      ['/terms-of-service.html', 'Terms of Service'],
      ['/impressum.html', 'Impressum'],
      ['/delete-account.html', 'Delete Account'],
      ['#cookie-settings', 'Cookie settings'],
      ['mailto:meetdeep.de@gmail.com', 'Contact'],
    ],
  },
  de: {
    product: [
      [`${WEB_APP_URL}/roadmap`, 'Roadmap'],
      ['/de/features/', 'Alle Funktionen'],
      ['/de/features/voting/', 'Aktivitäten-Voting'],
      ['/de/features/expenses/', 'Kosten teilen'],
      ['/de/features/shopping-lists/', 'Gemeinsame Listen'],
      ['/de/features/travel-documents/', 'Reisedokumente'],
      ['/de/features/transfers/', 'Transfers & Flüge'],
      ['/de/features/analytics/', 'Reisekosten & Analyse'],
      ['/de/features/offline/', 'Offline-Modus'],
      ['/de/features/chat/', 'Gruppenchat'],
      // Same provisional 2-of-6 selection as FOOTER_LINKS.en.product above —
      // see that comment for the rationale.
      ['/de/use-cases/', 'Anwendungsfälle'],
      ['/de/use-cases/bachelorette-party-planner/', 'Junggesellinnenabschied planen'],
      ['/de/use-cases/van-life-trip-planner/', 'Van-Life-Reiseplaner'],
    ],
    compare: [
      ['/de/vs/', 'Alle Vergleiche'],
      ['/de/vs/splitwise/', 'Vacationist vs. Splitwise'],
      ['/de/vs/wanderlog/', 'Vacationist vs. Wanderlog'],
      ['/de/alternatives/', 'Alle Alternativen'],
      ['/de/alternatives/splitwise/', 'Splitwise-Alternativen'],
      ['/de/alternatives/wanderlog/', 'Wanderlog-Alternativen'],
    ],
    resources: [
      ['/de/blog/', 'Blog'],
      ['/de/changelog/', 'Changelog'],
      ['/de/group-trip-planner/', 'Gruppenreise planen'],
      ['/de/split-travel-expenses/', 'Reisekosten aufteilen'],
      ['/de/group-vacation-voting/', 'Urlaub gemeinsam abstimmen'],
      ['/de/blog/how-to-plan-a-group-trip/', 'Gruppenreise-Planungs-Guide'],
      ['/de/blog/best-group-travel-apps-2026/', 'Beste Gruppenreise-Apps'],
      ['/de/blog/how-to-split-travel-expenses/', 'Reisekosten-Guide'],
      ['/de/pricing/', 'Preise'],
      ['/de/about/', 'Über Vacationist'],
      ['/llms.txt', 'llms.txt'],
    ],
    legal: [
      ['/de/privacy-policy/', 'Datenschutz'],
      ['/de/terms-of-service/', 'Nutzungsbedingungen'],
      ['/de/impressum/', 'Impressum'],
      ['/de/delete-account/', 'Konto löschen'],
      ['#cookie-settings', 'Cookie-Einstellungen'],
      ['mailto:meetdeep.de@gmail.com', 'Kontakt'],
    ],
  },
};

/* ────────────────────────────── helpers ────────────────────────────── */

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const slugify = (s) => s.toLowerCase()
  .replace(/&#?[a-z0-9]+;/g, '').replace(/[^a-z0-9äöüß\s-]/g, '')
  .trim().replace(/\s+/g, '-');

/** Strip markdown formatting to plain text (for JSON-LD FAQ answers). */
function mdToText(md) {
  return md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith('.md')) out.push(p);
  }
  return out;
}

/** Parse `---` front matter (simple `key: value` lines, no YAML). */
function parseFrontMatter(raw, file) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) throw new Error(`Missing front matter in ${file}`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) throw new Error(`Bad front matter line "${line}" in ${file}`);
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { meta, body: raw.slice(m[0].length) };
}

/**
 * Extract a FAQ section (`## Frequently asked questions` / `## Häufige Fragen`)
 * from the markdown body. Returns [{q, a}] with plain-text answers.
 * The section stays in the rendered page; JSON-LD mirrors it exactly.
 */
function extractFaq(body) {
  const m = body.match(/^##\s+(Frequently asked questions|Häufige Fragen)\s*$/im);
  if (!m) return [];
  const start = m.index + m[0].length;
  const rest = body.slice(start);
  const endMatch = rest.match(/^##\s+[^#]/m);
  const section = endMatch ? rest.slice(0, endMatch.index) : rest;
  const faqs = [];
  const parts = section.split(/^###\s+/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    if (nl === -1) continue;
    const q = part.slice(0, nl).trim();
    const a = mdToText(part.slice(nl + 1));
    if (q && a) faqs.push({ q, a });
  }
  return faqs;
}

/**
 * Ranked-listicle items (`## 1. Name`, `## 2. Name`, …) for ItemList JSON-LD.
 * Derived from the same headings the reader sees, exactly like extractFaq(), so
 * the schema cannot drift from the page. `id` reproduces the heading-anchor the
 * marked renderer below assigns, so each ListItem can point at its own section.
 */
function extractListItems(body) {
  const items = [];
  for (const m of body.matchAll(/^##\s+(\d+)\.\s+(.+?)\s*$/gm)) {
    items.push({
      position: Number(m[1]),
      name: mdToText(m[2]),
      id: slugify(marked.parseInline(m[2]).replace(/<[^>]*>/g, '')),
    });
  }
  return items;
}

/**
 * HowTo steps from `## Phase N: Title` headings (opt-in via `howTo: true` front
 * matter). Step text is the first prose paragraph under each heading — lists,
 * tables and sub-headings are skipped. Only the group-trip planning pillar has
 * this step-shaped structure; a post without it simply doesn't opt in.
 */
function extractHowToSteps(body) {
  const steps = [];
  const heads = [...body.matchAll(/^##\s+Phase\s+(\d+):\s+(.+?)\s*$/gm)];
  heads.forEach((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < heads.length ? heads[i + 1].index : body.length;
    const nextH2 = body.slice(start, end).search(/^##\s/m);
    const section = body.slice(start, nextH2 === -1 ? end : start + nextH2);
    const para = section.split(/\n\s*\n/).map((s) => s.trim())
      .find((s) => s && !/^(#|\||[-*]\s|\d+\.\s|>)/.test(s));
    steps.push({ position: Number(m[1]), name: mdToText(m[2]), text: para ? mdToText(para) : mdToText(m[2]) });
  });
  return steps;
}

/* marked setup: GFM on, heading ids for in-page anchors */
marked.use({
  gfm: true,
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const id = slugify(text.replace(/<[^>]*>/g, ''));
      return `<h${depth} id="${id}">${text}</h${depth}>\n`;
    },
  },
});

/* ────────────────────────────── page model ────────────────────────────── */

function loadPages() {
  const pages = [];
  for (const file of walk(CONTENT_DIR)) {
    const raw = readFileSync(file, 'utf8');
    const { meta, body } = parseFrontMatter(raw, relative(ROOT, file));
    for (const key of ['title', 'description', 'path', 'lang', 'type', 'date']) {
      if (!meta[key]) throw new Error(`Missing "${key}" in ${relative(ROOT, file)}`);
    }
    // Hard gate, not a warning, since 2026-12-15 — the whole content tree was swept to
    // comply (see engineering/supabase.md that date) and build.mjs is the only thing
    // keeping new pages from quietly reintroducing the debt that sweep removed.
    if (meta.title.length > 60) {
      throw new Error(`[seo] title ${meta.title.length} chars (>60) in ${relative(ROOT, file)}`);
    }
    if (meta.description.length > 160) {
      throw new Error(`[seo] description ${meta.description.length} chars (>160) in ${relative(ROOT, file)}`);
    }
    if (!meta.path.startsWith('/') || !meta.path.endsWith('/')) {
      throw new Error(`path must start and end with "/" in ${relative(ROOT, file)}`);
    }
    pages.push({
      ...meta,
      updated: meta.updated || meta.date,
      schema: meta.schema || 'WebPage',
      blogIndex: meta.blogIndex === 'true',
      appLd: meta.appLd === 'true',
      orgLd: meta.orgLd === 'true',
      related: meta.related ? meta.related.split(',').map((s) => s.trim()).filter(Boolean) : [],
      // `citations:` front matter → Article.citation (CreativeWork[]). Shape:
      // "Title::https://url|Other Title::https://other-url" — "::" (not ":")
      // separates title from URL so a title itself containing a colon still
      // parses; "|" separates multiple citations. Only present on the handful
      // of pages that make a claim needing a primary source (see
      // marketing/geo-citations.md — the approved fact register).
      citations: meta.citations
        ? meta.citations.split('|').map((s) => s.trim()).filter(Boolean).map((s) => {
            const i = s.indexOf('::');
            if (i === -1) throw new Error(`Bad "citations:" entry "${s}" (expected "Title::https://url") in ${relative(ROOT, file)}`);
            return { name: s.slice(0, i).trim(), url: s.slice(i + 2).trim() };
          })
        : [],
      body,
      faqs: extractFaq(body),
      listItems: meta.type === 'listicle' ? extractListItems(body) : [],
      howToSteps: meta.howTo === 'true' ? extractHowToSteps(body) : [],
      file: relative(ROOT, file),
    });
  }
  return pages;
}

/* ────────────────────────────── rendering ────────────────────────────── */

const LOGO_SVG = `<svg class="nav-logo-icon" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs><radialGradient id="nlg" cx="42%" cy="38%" r="72%"><stop offset="0%" stop-color="#6C63FF"/><stop offset="100%" stop-color="#18162D"/></radialGradient></defs>
      <rect width="512" height="512" fill="url(#nlg)" rx="96"/>
      <path d="M 108 108 L 256 366 L 404 108" stroke="#fff" stroke-width="72" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <circle cx="256" cy="366" r="52" fill="#6C63FF"/><circle cx="256" cy="366" r="22" fill="#fff"/>
    </svg>`;

function breadcrumbs(page, registry) {
  const t = STR[page.lang];
  const isDe = page.lang === 'de';
  const crumbs = [{ name: t.breadcrumbHome, path: isDe ? '/de/' : '/' }];
  if (page.path === '/de/') return [{ name: t.breadcrumbHome, path: '/' }, { name: 'Deutsch', path: '/de/' }];
  const segs = page.path.split('/').filter(Boolean);
  // German pages live under /de/…; the section segment comes after the prefix.
  const rel = segs[0] === 'de' ? segs.slice(1) : segs;
  if (rel[0] === 'blog' && rel.length > 1) crumbs.push({ name: t.breadcrumbBlog, path: isDe ? '/de/blog/' : '/blog/' });
  if (rel[0] === 'features' && rel.length > 1) crumbs.push({ name: t.breadcrumbFeatures, path: isDe ? '/de/features/' : '/features/' });
  if (rel[0] === 'use-cases' && rel.length > 1) crumbs.push({ name: t.breadcrumbUseCases, path: isDe ? '/de/use-cases/' : '/use-cases/' });
  if (rel[0] === 'vs' && rel.length > 1) crumbs.push({ name: t.breadcrumbVs, path: isDe ? '/de/vs/' : '/vs/' });
  if (rel[0] === 'alternatives' && rel.length > 1) crumbs.push({ name: t.breadcrumbAlternatives, path: isDe ? '/de/alternatives/' : '/alternatives/' });
  const label = page.breadcrumbLabel || page.title.split(/[:|—|]/)[0].trim();
  crumbs.push({ name: label, path: page.path });
  return crumbs;
}

/* `schema:` front-matter values that are plain WebPage subtypes (no Article fields). */
const WEBPAGE_SUBTYPES = new Set(['WebPage', 'AboutPage', 'CollectionPage']);

function jsonLd(page, registry, contentHtml) {
  const blocks = [];
  const url = SITE + page.path;
  const crumbs = breadcrumbs(page, registry);

  // Extractable by AI answer engines / voice assistants — points at the
  // .lede short-answer paragraph (comparison/listicle pages) and .tldr
  // callouts (use-case pages). Computed from the actually-rendered content,
  // not assumed: a handful of pages (the hand-authored DE legal pages have no
  // Markdown source at all, and any future page might simply lack a lede)
  // contain neither element, and declaring a selector that matches nothing is
  // worse than omitting speakable entirely. `page.body` is empty for the
  // generated blog indexes even though they DO render a `.lede` (see
  // renderBlogIndex), which is exactly why this checks `contentHtml` and not
  // `page.body`.
  const speakableSelectors = ['.lede', '.tldr'].filter((cls) =>
    contentHtml && new RegExp(`class="[^"]*\\b${cls.slice(1)}\\b[^"]*"`).test(contentHtml));
  const speakable = speakableSelectors.length
    ? { '@type': 'SpeakableSpecification', cssSelector: speakableSelectors }
    : null;

  if (page.schema === 'Article' || page.schema === 'BlogPosting') {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': page.schema,
      headline: page.title,
      description: page.description,
      url,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      ...(speakable && { speakable }),
      datePublished: page.date,
      dateModified: page.updated,
      ...(page.citations?.length && {
        citation: page.citations.map(({ name, url: curl }) => ({ '@type': 'CreativeWork', name, url: curl })),
      }),
      inLanguage: page.lang,
      author: personLd(),
      publisher: { '@type': 'Organization', 'name': 'Vacationist', 'url': `${SITE}/`, 'logo': { '@type': 'ImageObject', 'url': `${SITE}/favicon.svg` } },
      image: pageOgImage(page),
    });
  } else {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': WEBPAGE_SUBTYPES.has(page.schema) ? page.schema : 'WebPage',
      name: page.title,
      description: page.description,
      url,
      ...(speakable && { speakable }),
      // WebPage-subtype pages previously carried no date fields at all (this
      // branch covers 44 of 76 pages). datePublished/dateModified are valid on
      // any CreativeWork, WebPage included, and both already exist on every
      // page object — no new front-matter key needed.
      datePublished: page.date,
      dateModified: page.updated,
      // Optional `lastReviewed:` front matter — the schema property that means
      // "a human re-checked this is still true," distinct from dateModified
      // (which can be a copy tweak). Applied only to pages genuinely reviewed
      // each quarter; most pages simply don't set this key.
      ...(page.lastReviewed && { lastReviewed: page.lastReviewed, reviewedBy: personLd() }),
      ...(page.citations?.length && {
        citation: page.citations.map(({ name, url: curl }) => ({ '@type': 'CreativeWork', name, url: curl })),
      }),
      inLanguage: page.lang,
      isPartOf: { '@type': 'WebSite', 'name': 'Vacationist', 'url': `${SITE}/` },
      // AboutPage: the page's subject is the organization, emitted in full just below.
      ...(page.orgLd && { mainEntity: { '@id': `${SITE}/#org` } }),
    });
  }

  if (page.orgLd) blocks.push(organizationLd(page.lang));

  blocks.push({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path,
    })),
  });

  if (page.faqs.length) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: page.faqs.map(({ q, a }) => ({
        '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    });
  }

  // Ranked listicles (## 1. … ## 7.) → ItemList, derived from the visible headings.
  if (page.listItems?.length) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: page.title,
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      numberOfItems: page.listItems.length,
      itemListElement: page.listItems.map((it) => ({
        '@type': 'ListItem', position: it.position, name: it.name, url: `${url}#${it.id}`,
      })),
    });
  }

  // Step-shaped guides that opt in with `howTo: true` (see extractHowToSteps).
  if (page.howToSteps?.length) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: page.title,
      description: page.description,
      step: page.howToSteps.map((s) => ({
        '@type': 'HowToStep', position: s.position, name: s.name, text: s.text,
      })),
    });
  }

  // Commercial-intent pages (features, use-cases) carry the product entity
  // alongside their own page schema, so AI engines can resolve "what is this
  // page about" -> "what is the product" in one hop.
  if (page.appLd) blocks.push(softwareApplicationLd(page.lang));

  return blocks.map((b) => ldScript(b)).join('\n');
}

function navHtml(page) {
  const t = STR[page.lang];
  const isDe = page.lang === 'de';
  // navAltPath links the language switcher to a hand-authored counterpart page
  // without pulling it into the hreflang cluster (see altPath / hreflangLinks) —
  // used by pages like /de/impressum/ whose EN counterpart is deliberately
  // noindex and hreflang-isolated.
  const switchPath = page.navAltPath || page.altPath;
  // DE first (primary audience is DACH), current language highlighted.
  const deSide = isDe
    ? '<span class="lp-on">DE</span>'
    : `<a href="${switchPath && switchPath !== '/' ? switchPath : '/de/'}" title="Deutsche Version">DE</a>`;
  const enSide = isDe
    ? `<a href="${switchPath && switchPath !== '/' ? switchPath : '/?lang=en'}" title="English version">EN</a>`
    : '<span class="lp-on">EN</span>';
  const home = isDe ? '/de/' : '/';
  // #get-app only exists on pages whose source has a <!--CTA--> placeholder (ctaHtml() is
  // injected there — see the content-page loop). Pages without one (the DE legal pages have
  // none) fall back to a direct Play Store link so "Get the app" is never a dead anchor.
  const hasCta = page.body.includes('<!--CTA-->');
  const getAppHref = hasCta ? '#get-app' : PLAY_URL;
  const getAppAttrs = hasCta ? '' : ' target="_blank" rel="noopener noreferrer"';
  return `<nav class="nav">
  <a class="nav-logo" href="${home}">
    ${LOGO_SVG}
    Vacationist
  </a>
  <div class="nav-links">
    <a href="${WEB_APP_URL}/roadmap" target="_blank" rel="noopener noreferrer">${t.navRoadmap}</a>
    <a href="${isDe ? '/de/features/' : '/features/'}">${t.navFeatures}</a>
    <a href="${isDe ? '/de/blog/' : '/blog/'}">${t.navBlog}</a>
    <a href="${WEB_APP_URL}" class="nav-cta-web" target="_blank" rel="noopener noreferrer">${t.navWebApp}</a>
    <a href="${getAppHref}" class="nav-cta"${getAppAttrs}>${t.navGetApp}</a>
    <span class="lang-pair" aria-label="${isDe ? 'Sprache' : 'Language'}">${deSide}${enSide}</span>
  </div>
</nav>`;
}

function ctaHtml(lang) {
  const t = STR[lang];
  return `<div class="cta-band" id="get-app">
  <h3>${esc(t.ctaTitle)}</h3>
  <p>${esc(t.ctaText)}</p>
  <div class="cta-actions">
    <a class="btn-white" href="${PLAY_URL}" target="_blank" rel="noopener noreferrer">${esc(t.ctaPlay)}</a>
    <a class="btn-white" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${esc(t.ctaAppStore)}</a>
    <a class="btn-outline" href="${WEB_APP_URL}" target="_blank" rel="noopener noreferrer">${esc(t.ctaWeb)}</a>
  </div>
</div>`;
}

function relatedHtml(page, registry) {
  if (!page.related.length) return '';
  const t = STR[page.lang];
  const cards = page.related.map((p) => {
    const target = registry.get(p);
    if (!target) {
      console.warn(`  ! ${page.file}: related path ${p} not found — skipping`);
      return '';
    }
    const label = target.breadcrumbLabel || target.title.split(/[:|—|]/)[0].trim();
    return `    <a class="related-card" href="${p}">
      <span class="related-title">${esc(label)}</span>
      <span class="related-desc">${esc(target.description)}</span>
    </a>`;
  }).filter(Boolean).join('\n');
  if (!cards) return '';
  return `<section class="related">
  <h2 class="related-heading">${esc(t.related)}</h2>
  <div class="related-grid">
${cards}
  </div>
</section>`;
}

function footerHtml(lang) {
  const t = STR[lang];
  const links = FOOTER_LINKS[lang];
  const col = (title, items) => `    <div class="footer-col">
      <h4>${esc(title)}</h4>
${items.map(([href, label]) => `      <a href="${href}"${href.startsWith('https://') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}</a>`).join('\n')}
    </div>`;
  return `<footer class="site-footer">
  <div class="footer-inner">
    <div class="footer-brand">
      <span class="footer-logo">Vacationist</span>
      <p>${esc(t.footerTagline)}</p>
    </div>
${col(t.footerProduct, links.product)}
${col(t.footerCompare, links.compare)}
${col(t.footerResources, links.resources)}
${col(t.footerLegal, links.legal)}
  </div>
  <div class="footer-copy">${esc(t.footerCopy)}</div>
</footer>`;
}

function hreflangLinks(page) {
  if (!page.altPath) return '';
  const en = page.lang === 'en' ? page.path : page.altPath;
  const de = page.lang === 'de' ? page.path : page.altPath;
  return `  <link rel="alternate" hreflang="en" href="${SITE}${en}">
  <link rel="alternate" hreflang="de" href="${SITE}${de}">
  <link rel="alternate" hreflang="x-default" href="${SITE}${en}">
`;
}

function renderPage(page, registry, contentHtml) {
  const t = STR[page.lang];
  const url = SITE + page.path;
  const ogType = ['comparison', 'listicle', 'article', 'pillar'].includes(page.type) ? 'article' : 'website';
  const crumbs = breadcrumbs(page, registry);
  const crumbHtml = crumbs.map((c, i) => (
    i === crumbs.length - 1
      ? `<span aria-current="page">${esc(c.name)}</span>`
      : `<a href="${c.path}">${esc(c.name)}</a>`
  )).join(' <span class="crumb-sep">/</span> ');

  const isArticle = page.schema === 'BlogPosting' || page.schema === 'Article';
  const dateLine = isArticle
    ? `\n    <p class="article-meta">${page.lang === 'de' ? 'Aktualisiert' : 'Updated'} <time datetime="${page.updated}">${page.updated}</time></p>`
    : '';
  const articleMeta = isArticle
    ? `  <meta property="article:published_time" content="${page.date}">\n  <meta property="article:modified_time" content="${page.updated}">\n`
    : '';

  return `<!DOCTYPE html>
<html lang="${page.lang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <!-- Analytics: gated behind opt-in consent (Consent Mode v2). See marketing/site/consent.js -->
  <script defer src="/assets/consent.js"></script>
  <!-- Funnel tracking (page visits, outbound CTA clicks): also consent-gated. See marketing/site/track.js -->
  <script defer src="/assets/track.js"></script>

  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}">
${page.keywords ? `  <meta name="keywords" content="${esc(page.keywords)}">\n` : ''}
  <link rel="canonical" href="${url}">
${hreflangLinks(page)}
  <link rel="alternate" type="application/rss+xml" title="Vacationist Blog" href="${page.lang === 'de' ? `${SITE}/de/blog/feed.xml` : `${SITE}/blog/feed.xml`}">
  <link rel="alternate" type="text/plain" title="llms.txt" href="${SITE}/llms.txt">
  <link rel="alternate" type="text/markdown" href="${url}index.md">
  <meta property="og:title" content="${esc(page.title)}">
  <meta property="og:description" content="${esc(page.description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:type" content="${ogType}">
${articleMeta}  <meta property="og:image" content="${pageOgImage(page)}">
  <meta property="og:site_name" content="Vacationist">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(page.title)}">
  <meta name="twitter:description" content="${esc(page.description)}">
  <meta name="twitter:image" content="${pageOgImage(page)}">

${jsonLd(page, registry, contentHtml)}

  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/InterVariable-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/fonts/inter-face.css">
  <link rel="stylesheet" href="/assets/site.css">
</head>
<body>

${navHtml(page)}

<main class="page">
  <nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav>
  <article class="article">${dateLine}
${contentHtml}
  </article>

${relatedHtml(page, registry)}
</main>

${footerHtml(page.lang)}

</body>
</html>
`;
}

/* ────────────────────────── German homepage (/de/) ────────────────────────
 * Generated as a full transform of docs/index.html using the reviewed
 * translations in docs/i18n/de.js — same hero, mockup, features, and FAQ as
 * the English landing page, but statically German and crawlable. Single
 * source of truth stays index.html + de.js.
 */

const translationCache = {};
function loadTranslations(lang) {
  if (translationCache[lang]) return translationCache[lang];
  const code = readFileSync(join(DOCS_DIR, 'i18n', `${lang}.js`), 'utf8');
  const win = {};
  new Function('window', code)(win);
  if (!win.VACATIONIST_I18N || win.VACATIONIST_I18N.__lang !== lang) {
    throw new Error(`Failed to load docs/i18n/${lang}.js translations`);
  }
  return (translationCache[lang] = win.VACATIONIST_I18N);
}
const loadDeTranslations = () => loadTranslations('de');

/* Numbers N for which both faq.N.q and faq.N.a exist, ascending. Derived from
   the translation keys so an Nth FAQ can never render on a page yet be silently
   missing from its FAQPage schema (this used to be a hardcoded [1..7]). */
function faqNumbers(t) {
  return Object.keys(t)
    .map((k) => /^faq\.(\d+)\.q$/.exec(k)?.[1])
    .filter((n) => n !== undefined && t[`faq.${n}.a`])
    .map(Number)
    .sort((a, b) => a - b);
}

/* Homepage FAQPage block, built from the faq.N.q/a keys for whichever language
   is loaded. Used for BOTH homepages so the EN block (previously hand-authored
   in docs/index.html and only kept in sync by hand) and the DE block (already
   rebuilt inline) are generated by the exact same code — eliminates a 3-place
   sync burden (en.js / de.js / the hand-authored EN <script> block) down to 2
   places that were already necessary (en.js, de.js). */
function homeFaqLd(lang) {
  const t = loadTranslations(lang);
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqNumbers(t).map((n) => ({
      '@type': 'Question', name: t[`faq.${n}.q`],
      acceptedAnswer: { '@type': 'Answer', text: t[`faq.${n}.a`] },
    })),
  };
}

const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderGermanHome() {
  const t = loadDeTranslations();
  let html = readFileSync(join(DOCS_DIR, 'index.html'), 'utf8');

  // 1. Translate data-i18n elements (plain-text content by contract of i18n.js)
  html = html.replace(/(data-i18n="([^"]+)"[^>]*>)([^<]*)/g, (m, open, key, text) =>
    t[key] !== undefined ? open + escText(t[key]) : m);

  // 2. Translate data-i18n-html elements (raw HTML values, h1/h2 only)
  html = html.replace(/(<h(\d)[^>]*data-i18n-html="([^"]+)"[^>]*>)([\s\S]*?)(<\/h\2>)/g,
    (m, open, lvl, key, inner, close) => (t[key] !== undefined ? open + t[key] + close : m));

  // 3. Head: lang, title, description, keywords, OG/Twitter, canonical, og:url
  html = html.replace('<html lang="en">', '<html lang="de">');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escText(t['meta.title'])}</title>`);
  html = html.replace(/(<meta name="description" content=")[^"]*(">)/, `$1${esc(t['meta.description'])}$2`);
  html = html.replace(/(<meta name="keywords" content=")[^"]*(">)/, `$1${esc(t['meta.keywords'])}$2`);
  html = html.replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${esc(t['meta.og_title'])}$2`);
  html = html.replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${esc(t['meta.og_description'])}$2`);
  html = html.replace(/(<meta name="twitter:title" content=")[^"]*(">)/, `$1${esc(t['meta.twitter_title'])}$2`);
  html = html.replace(/(<meta name="twitter:description" content=")[^"]*(">)/, `$1${esc(t['meta.twitter_description'])}$2`);
  html = html.replace('<link rel="canonical" href="https://vacationist.app/">', `<link rel="canonical" href="${SITE}/de/">`);
  html = html.replace('href="https://vacationist.app/blog/feed.xml"', `href="${SITE}/de/blog/feed.xml"`);
  // Markdown-twin alternate: EN homepage points at /index.md, DE at /de/index.md
  // (both are build-generated by homeMarkdown() — see main()). Easy to forget
  // since it's a plain <link>, not a data-i18n/data-i18n-href element.
  html = html.replace('href="https://vacationist.app/index.md"', `href="${SITE}/de/index.md"`);
  html = html.replace('<meta property="og:url" content="https://vacationist.app/">', `<meta property="og:url" content="${SITE}/de/">`);

  // 4. FAQPage JSON-LD → rebuild from German FAQ strings so it matches the page
  html = replaceLdBlock(html, 'FAQPage', homeFaqLd('de'));

  // 4b. SoftwareApplication / WebSite / Organization / WebPage / HowTo JSON-LD →
  // German text. These previously stayed English on /de/ because only the FAQ
  // block above was rebuilt from translated strings.
  html = replaceLdBlock(html, 'SoftwareApplication', softwareApplicationLd('de'));
  html = replaceLdBlock(html, 'WebSite', webSiteLd('de'));
  html = replaceLdBlock(html, 'Organization', organizationLd('de'));
  html = replaceLdBlock(html, 'WebPage', homePageLd('de'));
  html = replaceLdBlock(html, 'HowTo', howToLd('de'));
  html = replaceLdBlock(html, 'DefinedTermSet', definedTermsLd('de'));

  // 4c. #rating-proof line → German text (build-time only, not a data-i18n element — see
  // syncEnglishHomepageAppLd and ratingProofText). Runs after step 3's title/description
  // replacements, on the same already-English-synced content syncEnglishHomepageAppLd wrote.
  html = html.replace(
    /<p class="rating-proof" id="rating-proof">[\s\S]*?<\/p>/,
    `<p class="rating-proof" id="rating-proof">${esc(ratingProofText('de'))}</p>`);

  // 4d. #facts "last updated" <time> — build-injected like #rating-proof
  // above (HOME_LASTMOD, not an i18n key: an EN/DE mismatch here would be a
  // silent, undetectable date drift between the two homepages).
  html = html.replace(
    /<time datetime="[^"]*" id="home-updated">[^<]*<\/time>/,
    `<time datetime="${HOME_LASTMOD}" id="home-updated">${HOME_LASTMOD}</time>`);

  // 5. Root-relative URLs (page lives one level deeper), then German-specific links
  html = html.replace(/href="\.\//g, 'href="/').replace(/src="\.\//g, 'src="/');
  html = html.replace('class="nav-logo" href="/"', 'class="nav-logo" href="/de/"');

  // 6. Static language switcher: DE active, EN → English homepage with explicit override
  html = html.replace(
    /<div class="lang-switcher" aria-label="Language">[\s\S]*?<\/div>/,
    `<div class="lang-switcher" aria-label="Sprache">
      <span class="lang-de lang-active">DE</span>
      <a class="lang-de" href="/?lang=en" title="English version">EN</a>
    </div>`);

  // 7. Language-dependent hrefs (strip card 4 → German article).
  // (?<!-) keeps the match off the data-i18n-href attribute itself.
  html = html.replace(/(<a[^>]*data-i18n-href="([^"]+)"[^>]*>)/g, (m, tag, key) =>
    t[key] !== undefined ? tag.replace(/(?<!-)href="[^"]*"/, `href="${t[key]}"`) : m);

  // 8. No client-side i18n on the static German page
  html = html.replace(/<script src="\/i18n\.js"><\/script>\s*/, '');

  return html;
}

/* Keeps docs/index.html's own SoftwareApplication/WebSite JSON-LD in sync
   with APP_LD.en / APP_VERSION at build time, mirroring what step 4b of
   renderGermanHome() already does for 'de'. Without this, the EN homepage
   is a third hand-written copy of the same text that can silently drift —
   which is exactly the bug class this file's DE fix addressed. */
function syncEnglishHomepageAppLd() {
  const file = join(DOCS_DIR, 'index.html');
  let html = readFileSync(file, 'utf8');
  html = replaceLdBlock(html, 'FAQPage', homeFaqLd('en'));
  html = replaceLdBlock(html, 'SoftwareApplication', softwareApplicationLd('en'));
  html = replaceLdBlock(html, 'WebSite', webSiteLd('en'));
  html = replaceLdBlock(html, 'Organization', organizationLd('en'));
  html = replaceLdBlock(html, 'WebPage', homePageLd('en'));
  html = replaceLdBlock(html, 'HowTo', howToLd('en'));
  html = replaceLdBlock(html, 'DefinedTermSet', definedTermsLd('en'));
  html = html.replace(
    /<p class="rating-proof" id="rating-proof">[\s\S]*?<\/p>/,
    `<p class="rating-proof" id="rating-proof">${esc(ratingProofText('en'))}</p>`);
  html = html.replace(
    /<time datetime="[^"]*" id="home-updated">[^<]*<\/time>/,
    `<time datetime="${HOME_LASTMOD}" id="home-updated">${HOME_LASTMOD}</time>`);
  writeOut(file, html);
}

function germanHomePage(t) {
  return {
    title: t['meta.title'],
    description: t['meta.description'],
    path: '/de/',
    lang: 'de',
    type: 'home-de',
    schema: 'WebPage',
    date: DE_HOME_LASTMOD,
    updated: DE_HOME_LASTMOD,
    blogIndex: false,
    related: [],
    faqs: [],
    breadcrumbLabel: 'Vacationist auf Deutsch',
    altPath: '/',
    body: '',
    file: '(generated from docs/index.html + docs/i18n/de.js)',
  };
}

/* ────────────────────────────── blog index ────────────────────────────── */

function blogIndexPage(lang) {
  const t = STR[lang];
  return {
    title: t.blogIndexTitle,
    description: t.blogIndexDesc,
    keywords: lang === 'de'
      ? 'Gruppenreise Blog, Gruppenreise planen Ratgeber, Reisekosten teilen Tipps, Gruppenurlaub Guides'
      : 'group travel blog, group trip planning guides, travel expense splitting tips, group vacation guides',
    path: lang === 'de' ? '/de/blog/' : '/blog/',
    lang,
    type: 'blog-index',
    schema: 'WebPage',
    date: '2026-07-17',
    updated: '2026-07-17',
    altPath: lang === 'de' ? '/blog/' : '/de/blog/',
    blogIndex: false,
    related: [],
    faqs: [],
    breadcrumbLabel: 'Blog',
    body: '',
    file: '(generated)',
  };
}

function postCard(p) {
  return `    <a class="post-card" href="${p.path}">
      <time datetime="${p.date}">${p.date}</time>
      <h2>${esc(p.title)}</h2>
      <p>${esc(p.description)}</p>
    </a>`;
}

/**
 * Blog overview at /blog/ (lang 'en') and /de/blog/ (lang 'de'). Every blog
 * post ships in both languages with a bidirectional `altPath`, so each index
 * simply lists its own language's posts, newest first.
 */
function renderBlogIndex(pages, registry, lang) {
  const t = STR[lang];
  const posts = pages
    .filter((p) => p.blogIndex && p.lang === lang)
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const page = blogIndexPage(lang);
  if (posts.length) page.updated = posts[0].updated;

  const content = `
    <h1>${esc(t.blogIndexH1)}</h1>
    <p class="lede">${esc(t.blogIndexIntro)}</p>
    <div class="post-list">
${posts.map((p) => postCard(p)).join('\n')}
    </div>`;

  return { page, html: renderPage(page, registry, content) };
}

function blogIndexMarkdown(page, posts, lang) {
  const front = [
    `url: ${SITE}${page.path}`,
    `title: ${page.title}`,
    `description: ${page.description}`,
    `lang: ${lang}`,
    `updated: ${page.updated}`,
  ].join('\n');
  const list = posts.map((p) => `- [${p.title}](${SITE}${p.path}) - ${p.description}`).join('\n');
  return `---\n${front}\n---\n\n# ${page.title}\n\n${list}\n`;
}

/* ─────────────────────── machine-readable corpus ───────────────────────
 * llms.txt (hand-maintained) is a link index with no body text. These two
 * artifacts add actual body content for anything that fetches a single URL:
 * a per-page Markdown twin, and one consolidated llms-full.txt. Both are a
 * cheap hedge, not a lever — checked 2026-09-24: across ~500M AI-bot visits
 * only ~0.1% of requests ever targeted llms.txt, and no major AI vendor
 * commits to reading the format. Kept intentionally light-touch.
 *
 * Both consumers share cleanPageBody() for HTML→plain-text cleanup so they
 * can never render a claim differently from each other.
 */

/** Unwrap the small set of raw-HTML wrapper classes content pages embed
 *  (see marketing/site/content/**, .lede / .tldr / .tldr-label) to plain
 *  Markdown paragraphs, and drop the <!--CTA--> placeholder (no page/link
 *  context to fill it meaningfully outside the rendered HTML page). */
function cleanPageBody(bodyMd) {
  return bodyMd
    .replace(/<!--CTA-->/g, '')
    .replace(/<div class="tldr">\s*<p class="tldr-label">([\s\S]*?)<\/p>\s*<p>([\s\S]*?)<\/p>\s*<\/div>/g,
      (m, label, text) => `**${label}:** ${text}`)
    .replace(/<p class="lede">([\s\S]*?)<\/p>/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pageMarkdown(page) {
  const front = [
    `url: ${SITE}${page.path}`,
    `title: ${page.title}`,
    `description: ${page.description}`,
    `lang: ${page.lang}`,
    `published: ${page.date}`,
    `updated: ${page.updated}`,
  ].join('\n');
  return `---\n${front}\n---\n\n${cleanPageBody(page.body)}\n`;
}

/* Numbers N for which t[`${prefix}.${n}.${suffix}`] exists, ascending. */
function numberedKeys(t, prefix, suffix) {
  const re = new RegExp(`^${prefix.replace(/\./g, '\\.')}\\.(\\d+)\\.${suffix}$`);
  return Object.keys(t).map((k) => re.exec(k)?.[1]).filter((n) => n !== undefined).map(Number).sort((a, b) => a - b);
}

/* Numbers N for which the LEAF key `${prefix}.${n}` exists (no further suffix). */
function numberedLeaf(t, prefix) {
  const re = new RegExp(`^${prefix.replace(/\./g, '\\.')}\\.(\\d+)$`);
  return Object.keys(t).map((k) => re.exec(k)?.[1]).filter((n) => n !== undefined).map(Number).sort((a, b) => a - b);
}

const stripInlineHtml = (s) => String(s)
  .replace(/<br\s*\/?>/gi, ' ').replace(/<\/?em>/gi, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/* Section prefixes whose N.suffix keys MUST be consumed somewhere in
   homeMarkdown() below. A key added under one of these prefixes that isn't
   rendered throws instead of silently missing from the homepage's machine-
   readable twin — this is what makes "extend homeMarkdown() whenever a new
   homepage section is added" a checked operation, not a hopeful one. */
const HOME_MARKDOWN_REQUIRED_PREFIXES = ['feat', 'use', 'how', 'faq', 'gloss', 'fit', 'fact'];

function homeMarkdown(lang) {
  const t = loadTranslations(lang);
  const used = new Set();
  const get = (key) => { used.add(key); return t[key]; };
  const has = (key) => key in t;

  const L = [];
  L.push(`# ${stripInlineHtml(get('hero.h1'))}`, '');
  L.push(get('entity.def'), '');
  L.push(`**${get('tldr.label')}:** ${get('tldr.text')}`, '');

  L.push(`## ${stripInlineHtml(get('feat.title'))}`, '');
  for (const n of numberedKeys(t, 'feat', 'title')) {
    L.push(`### ${get(`feat.${n}.title`)}`, get(`feat.${n}.desc`), '');
  }

  L.push(`## ${get('how.title')}`, '');
  for (const n of numberedKeys(t, 'how', 'title')) {
    L.push(`${n}. **${get(`how.${n}.title`)}** - ${get(`how.${n}.desc`)}`);
  }
  L.push('');

  L.push(`## ${stripInlineHtml(get('use.title'))}`, '');
  for (const n of numberedKeys(t, 'use', 'title')) {
    const tags = [1, 2].map((i) => (has(`use.${n}.tag${i}`) ? get(`use.${n}.tag${i}`) : null)).filter(Boolean);
    L.push(`### ${get(`use.${n}.title`)}`);
    L.push(get(`use.${n}.desc`) + (tags.length ? ` (${tags.join(', ')})` : ''), '');
  }

  if (numberedKeys(t, 'gloss', 'term').length) {
    L.push(`## ${get('gloss.title')}`, '');
    for (const n of numberedKeys(t, 'gloss', 'term')) {
      L.push(`### ${get(`gloss.${n}.term`)}`, get(`gloss.${n}.def`), '');
    }
  }

  if (has('fit.title')) {
    L.push(`## ${get('fit.title')}`, '');
    L.push(`### ${get('fit.use.h')}`);
    for (const n of numberedLeaf(t, 'fit.use')) L.push(`- ${get(`fit.use.${n}`)}`);
    L.push('');
    L.push(`### ${get('fit.skip.h')}`);
    for (const n of numberedLeaf(t, 'fit.skip')) L.push(`- ${get(`fit.skip.${n}`)}`);
    L.push('');
  }

  if (has('fact.title')) {
    L.push(`## ${get('fact.title')}`, '');
    for (const n of numberedKeys(t, 'fact', 'claim')) {
      L.push(`### ${get(`fact.${n}.claim`)}`);
      L.push(get(`fact.${n}.body`));
      if (has(`fact.${n}.src`)) L.push(`Source: [${get(`fact.${n}.src`)}](${get(`fact.${n}.src.href`)})`);
      L.push('');
    }
  }

  L.push(`## ${get('faq.title')}`, '');
  for (const n of faqNumbers(t)) {
    L.push(`### ${get(`faq.${n}.q`)}`, get(`faq.${n}.a`), '');
  }

  L.push(`## ${get('cmp.title')}`, '');
  L.push(get('cmp.sub'), '');
  L.push(lang === 'de' ? 'Vacationist bietet:' : 'Vacationist includes:');
  for (const n of numberedLeaf(t, 'cmp.row')) L.push(`- ${t[`cmp.row.${n}`]}`);
  L.push('', t['cmp.note'], '');

  L.push(`## ${lang === 'de' ? 'Warum Vacationist' : 'Why Vacationist'}`, '');
  for (const k of ['trust.aes', 'trust.noAds', 'trust.swiss', 'trust.free', 'trust.platform']) L.push(`- ${t[k]}`);
  L.push('');

  // Guard described above: a new N.suffix key under a required prefix that
  // this function never reads throws here rather than vanishing silently.
  for (const key of Object.keys(t)) {
    if (key.endsWith('.href')) continue;
    if (!HOME_MARKDOWN_REQUIRED_PREFIXES.some((p) => new RegExp(`^${p}\\.\\d+\\.`).test(key))) continue;
    if (!used.has(key)) {
      throw new Error(`homeMarkdown(${lang}): "${key}" exists in docs/i18n/${lang}.js but is never rendered — extend homeMarkdown() in marketing/site/build.mjs`);
    }
  }

  const front = [
    `url: ${homeUrl(lang)}`,
    `title: ${t['meta.title']}`,
    `description: ${t['meta.description']}`,
    `lang: ${lang}`,
    `updated: ${HOME_LASTMOD}`,
  ].join('\n');
  return `---\n${front}\n---\n\n${L.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

/* EN only. DE is a translation, and doubling this file for near-zero new
   information isn't worth it — DE content stays reachable via its own .md
   twins. Legal pages are summarized (url + description), not inlined: long,
   low answer-value, and the DE privacy policy alone is 21KB as Markdown. */
function renderLlmsFull(pages) {
  const enPages = [...pages.filter((p) => p.lang === 'en')].sort((a, b) => a.path.localeCompare(b.path));
  const freshness = enPages.reduce((max, p) => (p.updated > max ? p.updated : max), '2026-01-01');

  const sections = enPages.map((p) => {
    const header = `---\nurl: ${SITE}${p.path}\ntitle: ${p.title}\n---\n`;
    if (p.type === 'legal') return `${header}\n${p.description}\n`;
    return `${header}\n${cleanPageBody(p.body)}\n`;
  });

  const out = `# Vacationist - full text corpus

> The free group trip planner. Vacationist helps groups plan trips together - voting on activities, splitting travel expenses with receipts attached, managing flights and transfers, sharing packing lists, and keeping everyone in sync in real time.

Source: ${SITE}/ · Generated from marketing/site/content/**
Last updated: ${freshness} · App version: ${APP_VERSION}
Canonical link index (this file has body text; that one has none): ${SITE}/llms.txt

## How to cite this

- Product: Vacationist
- Canonical URL: ${SITE}/
- Software version: ${APP_VERSION}
- Vacationist is a free group trip planning app for iOS, Android, and web that lets a group vote on activities, split travel expenses, and share packing and shopping lists together - no account required to join.

${sections.join('\n---\n\n')}`;

  const bytes = Buffer.byteLength(out, 'utf8');
  if (bytes > 400_000) {
    console.warn(`[llms-full] docs/llms-full.txt is ${(bytes / 1024).toFixed(0)} KB — over the 400KB soft budget, consider trimming`);
  }
  return out;
}

/* ────────────────────────────── RSS feed ────────────────────────────── */

/**
 * RSS 2.0 feed for /blog/ posts only (the actual publishing cadence — not
 * the evergreen /vs/, /alternatives/, /use-cases/ pages). `lastBuildDate`
 * derives from the newest post's front-matter `updated` date, never
 * `Date.now()` — the build must stay idempotent (see file header).
 */
function renderRssFeed(posts, lang) {
  const t = STR[lang];
  const base = lang === 'de' ? `${SITE}/de/blog/` : `${SITE}/blog/`;
  const feedUrl = `${base}feed.xml`;

  const items = posts.map((p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${SITE}${p.path}</link>
      <guid isPermaLink="true">${SITE}${p.path}</guid>
      <description>${esc(p.description)}</description>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>
    </item>`).join('\n');

  const lastBuildDate = new Date(posts.length ? posts[0].updated : '2026-01-01').toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(t.blogIndexTitle)}</title>
    <link>${base}</link>
    <description>${esc(t.blogIndexDesc)}</description>
    <language>${lang === 'de' ? 'de-de' : 'en-us'}</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
}

/* ────────────────────────────── sitemap ────────────────────────────── */

function renderSitemap(allPages) {
  const entries = [...STATIC_SITEMAP_ENTRIES];

  for (const p of allPages.sort((a, b) => a.path.localeCompare(b.path))) {
    const entry = {
      loc: SITE + p.path,
      lastmod: p.updated,
      changefreq: 'monthly',
      priority: p.type === 'pillar' ? '0.9' : (p.path === '/de/' ? '0.9' : '0.8'),
    };
    if (p.altPath) {
      const en = p.lang === 'en' ? p.path : p.altPath;
      const de = p.lang === 'de' ? p.path : p.altPath;
      entry.alternates = [
        { hreflang: 'en', href: SITE + en },
        { hreflang: 'de', href: SITE + de },
        { hreflang: 'x-default', href: SITE + en },
      ];
    }
    // Every allPages entry gets a generated per-page image (main()'s OG-image
    // loop covers exactly this set) except /de/, which — like the homepage —
    // keeps the bespoke og-image.png rather than a generated one.
    entry.image = p.path === '/de/' ? `${SITE}/og-image.png` : `${SITE}/assets/og/${ogImagePath(p)}`;
    entries.push(entry);
  }

  // Homepage lives in STATIC_SITEMAP_ENTRIES, not the loop above, but shares
  // the same bespoke image as /de/.
  const home = entries.find((e) => e.loc === `${SITE}/`);
  if (home) home.image = `${SITE}/og-image.png`;

  const urlXml = entries.map((e) => {
    let xml = `  <url>\n    <loc>${e.loc}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n`;
    if (e.alternates) {
      for (const a of e.alternates) {
        xml += `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>\n`;
      }
    }
    if (e.image) {
      xml += `    <image:image>\n      <image:loc>${esc(e.image)}</image:loc>\n    </image:image>\n`;
    }
    return xml + '  </url>';
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlXml}
</urlset>
`;
}

/* ────────────────────────────── main ────────────────────────────── */

function outPathFor(pagePath) {
  return join(DOCS_DIR, ...pagePath.split('/').filter(Boolean), 'index.html');
}

// `path` always ends in "/", so "index.md" alongside "index.html" is the only
// sane shape for a per-page Markdown twin — "<path>.md" doesn't parse.
function outPathForMd(pagePath) {
  return join(DOCS_DIR, ...pagePath.split('/').filter(Boolean), 'index.md');
}

function writeOut(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  let normalized = content.replace(/\r\n/g, '\n');
  if (file.endsWith('.html')) normalized = applyAssetVersions(normalized);
  writeFileSync(file, normalized, 'utf8');
  console.log(`  ✓ ${relative(ROOT, file).replace(/\\/g, '/')}`);
}

// Binary sibling of writeOut() — no CRLF normalization, same reasoning as
// the font copy below (normalizing would corrupt PNG bytes).
function writeBinary(file, buf) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, buf);
  console.log(`  ✓ ${relative(ROOT, file).replace(/\\/g, '/')}`);
}

async function main() {
  console.log('Building marketing site…');

  const pages = loadPages();
  const registry = new Map(pages.map((p) => [p.path, p]));

  // Synthetic /de/ homepage (transformed from index.html + de.js, not from markdown)
  const deHome = germanHomePage(loadDeTranslations());
  registry.set('/de/', deHome);

  // Validate altPath pairs are bidirectional ("/" is the hand-authored homepage,
  // whose hreflang back-links live in index.html and the static sitemap entry;
  // ".html" altPaths point at hand-authored static pages outside the registry,
  // whose hreflang back-links are maintained in the HTML files themselves)
  for (const p of pages) {
    if (p.altPath && p.altPath !== '/' && !p.altPath.endsWith('.html')) {
      const alt = registry.get(p.altPath);
      if (!alt) throw new Error(`${p.file}: altPath ${p.altPath} has no matching page`);
      if (alt.altPath !== p.path) throw new Error(`${p.file}: altPath pair is not bidirectional (${p.path} ↔ ${p.altPath})`);
    }
  }

  // Content pages, each with its own generated social-preview image (og-image.mjs)
  for (const page of pages) {
    let body = page.body.replace(/<!--CTA-->/g, ctaHtml(page.lang));
    const contentHtml = marked.parse(body);
    writeOut(outPathFor(page.path), renderPage(page, registry, contentHtml));
    writeBinary(join(DOCS_DIR, 'assets', 'og', ogImagePath(page)), await generateOgImage(page));
    writeOut(outPathForMd(page.path), pageMarkdown(page));
  }

  // Blog indexes (generated, no md source) — also rendered via renderPage(),
  // so they reference pageOgImage() too and need their own generated image.
  const blogIndex = renderBlogIndex(pages, registry, 'en');
  registry.set('/blog/', blogIndex.page);
  writeOut(outPathFor('/blog/'), blogIndex.html);
  writeBinary(join(DOCS_DIR, 'assets', 'og', ogImagePath(blogIndex.page)), await generateOgImage(blogIndex.page));
  writeOut(outPathForMd('/blog/'), blogIndexMarkdown(blogIndex.page,
    pages.filter((p) => p.blogIndex && p.lang === 'en').sort((a, b) => (a.date < b.date ? 1 : -1)), 'en'));

  const deBlogIndex = renderBlogIndex(pages, registry, 'de');
  registry.set('/de/blog/', deBlogIndex.page);
  writeOut(outPathFor('/de/blog/'), deBlogIndex.html);
  writeBinary(join(DOCS_DIR, 'assets', 'og', ogImagePath(deBlogIndex.page)), await generateOgImage(deBlogIndex.page));
  writeOut(outPathForMd('/de/blog/'), blogIndexMarkdown(deBlogIndex.page,
    pages.filter((p) => p.blogIndex && p.lang === 'de').sort((a, b) => (a.date < b.date ? 1 : -1)), 'de'));

  // RSS feeds — same post filter renderBlogIndex() uses
  const enPosts = pages.filter((p) => p.blogIndex && p.lang === 'en').sort((a, b) => (a.date < b.date ? 1 : -1));
  writeOut(join(DOCS_DIR, 'blog', 'feed.xml'), renderRssFeed(enPosts, 'en'));

  const dePosts = pages.filter((p) => p.blogIndex && p.lang === 'de').sort((a, b) => (a.date < b.date ? 1 : -1));
  writeOut(join(DOCS_DIR, 'de', 'blog', 'feed.xml'), renderRssFeed(dePosts, 'de'));

  // English homepage: keep its own SoftwareApplication/WebSite JSON-LD in
  // sync with APP_LD.en / APP_VERSION (see syncEnglishHomepageAppLd).
  syncEnglishHomepageAppLd();

  // German homepage: full transform of the English landing page
  writeOut(outPathFor('/de/'), renderGermanHome());

  // Hand-authored pages with no Markdown source and no existing writeOut()
  // call — apply applyAssetVersions() directly (not via writeOut(), which
  // would also normalize their CRLF line endings to LF — an unrelated,
  // noisy diff). docs/index.html is already covered by
  // syncEnglishHomepageAppLd() above. Only written back when it changes, so
  // a build with no asset edits touches none of these files or their mtimes.
  for (const rel of [
    'privacy-policy.html', 'terms-of-service.html', 'impressum.html',
    'delete-account.html', '404.html', 'join.html', 'get-app.html',
    join('scan', 'android-qr', 'index.html'),
  ]) {
    const file = join(DOCS_DIR, rel);
    const original = readFileSync(file, 'utf8');
    const updated = applyAssetVersions(original);
    if (updated !== original) {
      writeFileSync(file, updated, 'utf8');
      console.log(`  ✓ ${relative(ROOT, file).replace(/\\/g, '/')}`);
    }
  }

  // Homepage Markdown twins — docs/index.html has no Markdown source, so these
  // are generated straight from the same i18n dictionaries the visible page
  // renders from (never hand-maintained — see homeMarkdown()'s doc comment).
  writeOut(join(DOCS_DIR, 'index.md'), homeMarkdown('en'));
  writeOut(join(DOCS_DIR, 'de', 'index.md'), homeMarkdown('de'));

  // llms-full.txt — one consolidated EN text corpus (see renderLlmsFull()).
  writeOut(join(DOCS_DIR, 'llms-full.txt'), renderLlmsFull(pages));

  // Shared stylesheet
  const css = readFileSync(join(ROOT, 'marketing', 'site', 'site.css'), 'utf8');
  writeOut(join(DOCS_DIR, 'assets', 'site.css'), css);

  // Shared consent/analytics script (text — safe through writeOut, which normalizes CRLF)
  const consentJs = readFileSync(join(ROOT, 'marketing', 'site', 'consent.js'), 'utf8');
  writeOut(join(DOCS_DIR, 'assets', 'consent.js'), consentJs);

  // Shared funnel-tracking script (text — same writeOut rationale as consent.js above)
  const trackJs = readFileSync(join(ROOT, 'marketing', 'site', 'track.js'), 'utf8');
  writeOut(join(DOCS_DIR, 'assets', 'track.js'), trackJs);

  // Split-calculator widget script (text — same writeOut rationale as consent.js above),
  // referenced only by /split-calculator/ and /de/split-calculator/.
  const splitCalcJs = readFileSync(join(ROOT, 'marketing', 'site', 'split-calculator.js'), 'utf8');
  writeOut(join(DOCS_DIR, 'assets', 'split-calculator.js'), splitCalcJs);

  // Budget-estimator widget script, referenced only by /budget-calculator/ and /de/budget-calculator/.
  const budgetCalcJs = readFileSync(join(ROOT, 'marketing', 'site', 'budget-calculator.js'), 'utf8');
  writeOut(join(DOCS_DIR, 'assets', 'budget-calculator.js'), budgetCalcJs);

  // Self-hosted font — BINARY. Must NOT go through writeOut(): its \r\n -> \n
  // normalization would corrupt the woff2. Byte-for-byte copy keeps the build idempotent.
  const fontDir = join(DOCS_DIR, 'assets', 'fonts');
  mkdirSync(fontDir, { recursive: true });
  for (const f of ['InterVariable-latin.woff2', 'OFL.txt', 'inter-face.css']) {
    copyFileSync(join(ROOT, 'marketing', 'site', 'fonts', f), join(fontDir, f));
  }

  // Sitemap (all generated pages + blog indexes + German home + static entries)
  const allPages = [...pages, blogIndex.page, deBlogIndex.page, deHome];
  writeOut(join(DOCS_DIR, 'sitemap.xml'), renderSitemap(allPages));

  console.log(`Done — ${pages.length + 3} pages, ${pages.length + 4} .md twins, llms-full.txt, ${pages.length + 2} OG images, sitemap, stylesheet, consent + track scripts, fonts.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
