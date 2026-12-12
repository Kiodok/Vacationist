/**
 * Parses app-store/listing.md into a structured, limit-checked object.
 *
 * Fails loudly (throws, listing every problem found) rather than publishing a field that is
 * missing, empty, or over Apple's limit. Keywords are capped in BYTES, not characters - every
 * other field is capped in characters.
 */

import { readFileSync } from 'node:fs';

const LOCALE_HEADINGS = [
  { marker: '# English (en-US)', locale: 'en-US' },
  { marker: '# Deutsch (de-DE)', locale: 'de-DE' },
];

// Heading text (ignoring any trailing "(max ...)" annotation) -> field key + limit.
const FIELD_SPECS = [
  { names: ['App Name', 'App-Name'], key: 'name', max: 30, unit: 'chars' },
  { names: ['Subtitle', 'Untertitel'], key: 'subtitle', max: 30, unit: 'chars' },
  { names: ['Promotional Text', 'Werbetext'], key: 'promotionalText', max: 170, unit: 'chars' },
  { names: ['Description', 'Beschreibung'], key: 'description', max: 4000, unit: 'chars' },
  { names: ['Keywords', 'Schlüsselwörter'], key: 'keywords', max: 100, unit: 'bytes' },
  { names: ["What's New", 'Neuigkeiten'], key: 'whatsNew', max: 4000, unit: 'chars' },
];

function fieldSpecForHeading(heading) {
  // Strip a trailing "(max ...)" / "(max. ...)" annotation, keep everything before it.
  const base = heading.split(/\s*\(max\.?\s/i)[0].trim();
  return FIELD_SPECS.find((spec) => spec.names.some((n) => base.startsWith(n)));
}

function splitOn(content, markerRegex) {
  // Returns [{ heading, body }] for every top-level `markerRegex`-matched heading in order.
  const lines = content.split('\n');
  const sections = [];
  let current = null;
  let buf = [];
  for (const line of lines) {
    if (markerRegex.test(line)) {
      if (current !== null) sections.push({ heading: current, body: buf.join('\n').trim() });
      current = line;
      buf = [];
    } else if (current !== null) {
      buf.push(line);
    }
  }
  if (current !== null) sections.push({ heading: current, body: buf.join('\n').trim() });
  return sections;
}

export function parseListing(path) {
  const content = readFileSync(path, 'utf8');
  const errors = [];

  // --- Locate each locale block by its `# English (en-US)` / `# Deutsch (de-DE)` heading ---
  const localeStarts = LOCALE_HEADINGS.map(({ marker, locale }) => {
    const idx = content.indexOf(`\n${marker}\n`);
    return { locale, idx: idx === -1 ? content.indexOf(`${marker}\n`) : idx };
  }).sort((a, b) => a.idx - b.idx);

  for (const { locale, idx } of localeStarts) {
    if (idx === -1) errors.push(`Missing locale heading for ${locale} (expected "# English (en-US)" or "# Deutsch (de-DE)").`);
  }
  if (errors.length > 0) throw new Error(`app-store/listing.md is malformed:\n- ${errors.join('\n- ')}`);

  const locales = {};
  for (let i = 0; i < localeStarts.length; i++) {
    const { locale, idx } = localeStarts[i];
    const end = i + 1 < localeStarts.length ? localeStarts[i + 1].idx : content.length;
    const block = content.slice(idx, end);

    const fieldSections = splitOn(block, /^## /);
    const fields = {};
    for (const { heading, body } of fieldSections) {
      const spec = fieldSpecForHeading(heading.replace(/^## /, ''));
      if (!spec) continue; // not a field we publish (e.g. a note), ignore
      fields[spec.key] = body;
    }

    for (const spec of FIELD_SPECS) {
      const value = fields[spec.key];
      if (!value) {
        errors.push(`[${locale}] missing or empty "${spec.key}"`);
        continue;
      }
      const size = spec.unit === 'bytes' ? Buffer.byteLength(value, 'utf8') : value.length;
      if (size > spec.max) {
        errors.push(`[${locale}] "${spec.key}" is ${size} ${spec.unit}, over the ${spec.max}-${spec.unit} limit`);
      }
    }

    locales[locale] = fields;
  }

  if (errors.length > 0) {
    throw new Error(`app-store/listing.md failed validation:\n- ${errors.join('\n- ')}`);
  }

  // --- Top-of-file metadata (App ID, Category, ...), before the first locale heading ---
  const preamble = content.slice(0, Math.min(...localeStarts.map((l) => l.idx)));
  const metaSections = splitOn(preamble, /^## /);
  const meta = {};
  for (const { heading, body } of metaSections) {
    meta[heading.replace(/^## /, '').trim()] = body.trim();
  }

  const appIdMatch = (meta['App ID'] ?? '').match(/`(\d+)`/);
  if (!appIdMatch) throw new Error('app-store/listing.md: could not parse an "## App ID" field containing a backtick-quoted numeric id.');

  return {
    appId: appIdMatch[1],
    category: meta['Category'] ?? null,
    contentRating: meta['Content Rating'] ?? null,
    supportedLanguages: meta['Supported Languages'] ?? null,
    privacyPolicyUrl: meta['Privacy Policy URL'] ?? null,
    locales,
  };
}

export { FIELD_SPECS };
