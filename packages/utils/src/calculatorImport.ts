import {
  calculatorImportSchema,
  type CalculatorImportPayload,
  type BudgetCalculatorImportPayload,
  type SplitCalculatorImportPayload,
} from '@vacationist/types';
import { formatCurrency } from './format';

/** Hard ceiling on Base64URL-encoded import payload length to keep URLs safe. */
export const CALCULATOR_IMPORT_MAX_LENGTH = 16_384;

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(binary));
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >> 18) & 63];
    out += BASE64_CHARS[(triple >> 12) & 63];
    if (i + 1 < bytes.length) out += BASE64_CHARS[(triple >> 6) & 63];
    if (i + 2 < bytes.length) out += BASE64_CHARS[triple & 63];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function decodeBase64Url(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const standard = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (standard.length % 4)) % 4;
  if (padLen === 3) return null;
  const padded = standard + '='.repeat(padLen);

  const lookup = new Map<string, number>();
  for (let i = 0; i < BASE64_CHARS.length; i += 1) {
    lookup.set(BASE64_CHARS[i], i);
  }

  const outLen = Math.floor((padded.length / 4) * 3) - padLen;
  const bytes = new Uint8Array(outLen);
  let byteIdx = 0;

  for (let i = 0; i < padded.length; i += 4) {
    const c0 = lookup.get(padded[i]);
    const c1 = lookup.get(padded[i + 1]);
    const c2 = padded[i + 2] === '=' ? 0 : lookup.get(padded[i + 2]);
    const c3 = padded[i + 3] === '=' ? 0 : lookup.get(padded[i + 3]);
    if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) return null;

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (byteIdx < outLen) bytes[byteIdx++] = (triple >> 16) & 0xff;
    if (byteIdx < outLen) bytes[byteIdx++] = (triple >> 8) & 0xff;
    if (byteIdx < outLen) bytes[byteIdx++] = triple & 0xff;
  }

  return bytes;
}

export function encodeCalculatorImport(payload: CalculatorImportPayload): string {
  const validated = calculatorImportSchema.parse(payload);
  const encoded = encodeBase64Url(utf8ToBytes(JSON.stringify(validated)));
  if (encoded.length > CALCULATOR_IMPORT_MAX_LENGTH) {
    throw new Error('Calculator import payload exceeds maximum URL size');
  }
  return encoded;
}

export function decodeCalculatorImport(encoded: string | null | undefined): CalculatorImportPayload | null {
  if (!encoded || typeof encoded !== 'string') return null;
  const trimmed = encoded.trim();
  if (!trimmed || trimmed.length > CALCULATOR_IMPORT_MAX_LENGTH) return null;

  try {
    const bytes = decodeBase64Url(trimmed);
    if (!bytes) return null;
    const json = bytesToUtf8(bytes);
    const parsed: unknown = JSON.parse(json);
    const result = calculatorImportSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function buildSplitImportNoteBody(
  payload: SplitCalculatorImportPayload,
  locale: 'en' | 'de' = 'en',
): string {
  const isDe = locale === 'de';
  const total = payload.expenses.reduce((sum, e) => sum + e.amount, 0);
  const lines: string[] = [];

  lines.push(
    isDe
      ? `Importiert aus dem Vacationist-Reisekosten-Rechner (${payload.people.length} Personen, gesamt ${formatCurrency(total, payload.currency)}).`
      : `Imported from the Vacationist Split Calculator (${payload.people.length} people, total ${formatCurrency(total, payload.currency)}).`,
  );
  if (payload.settlements && payload.settlements.length > 0) {
    lines.push('');
    lines.push(isDe ? 'Ausgleichszahlungen:' : 'Suggested settlements:');
    for (const s of payload.settlements) {
      const amount = formatCurrency(s.amount, payload.currency);
      lines.push(
        isDe
          ? `- ${s.from} schuldet ${s.to}: ${amount}`
          : `- ${s.from} owes ${s.to}: ${amount}`,
      );
    }
  }

  lines.push('');
  lines.push(
    isDe
      ? 'Hinweis: Alle Ausgaben wurden beim Import zunächst dir zugeordnet. Sobald deine Gruppe beigetreten ist, kannst du Zahler und Anteile anpassen.'
      : 'Note: Imported expenses are initially attributed to you. Once your group joins, you can update payers and splits.',
  );

  lines.push('');
  lines.push(isDe ? `Teilnehmer: ${payload.people.join(', ')}` : `People: ${payload.people.join(', ')}`);
  lines.push('');
  lines.push(isDe ? 'Ausgaben:' : 'Expenses:');
  for (const e of payload.expenses) {
    const amount = formatCurrency(e.amount, payload.currency);
    lines.push(
      isDe
        ? `- ${e.title}: ${amount} (bezahlt von ${e.paidBy}, geteilt mit ${e.splitAmong.join(', ')})`
        : `- ${e.title}: ${amount} (paid by ${e.paidBy}, split among ${e.splitAmong.join(', ')})`,
    );
  }

  return lines.join('\n');
}

export function buildBudgetImportNoteBody(
  payload: BudgetCalculatorImportPayload,
  locale: 'en' | 'de' = 'en',
): string {
  const isDe = locale === 'de';
  const lines: string[] = [];

  lines.push(
    isDe
      ? `Importiert aus dem Vacationist-Budgetplaner (${payload.travelers} Personen, ${payload.nights} Nächte).`
      : `Imported from the Vacationist Budget Estimator (${payload.travelers} travelers, ${payload.nights} nights).`,
  );
  lines.push('');
  lines.push(
    isDe
      ? `Gesamtbudget: ${formatCurrency(payload.total_budget, payload.currency)}`
      : `Total group budget: ${formatCurrency(payload.total_budget, payload.currency)}`,
  );
  lines.push(
    isDe
      ? `Budget pro Person: ${formatCurrency(payload.budget_per_person, payload.currency)}`
      : `Budget per person: ${formatCurrency(payload.budget_per_person, payload.currency)}`,
  );

  if (payload.categories.length > 0) {
    lines.push('');
    lines.push(isDe ? 'Aufschlüsselung:' : 'Breakdown:');
    for (const cat of payload.categories) {
      if (cat.amount <= 0) continue;
      lines.push(`- ${cat.label}: ${formatCurrency(cat.amount, payload.currency)}`);
    }
  }

  if (payload.buffer_percent != null && payload.buffer_percent > 0) {
    lines.push('');
    lines.push(
      isDe
        ? `Inkl. Puffer: ${payload.buffer_percent}%`
        : `Includes contingency buffer: ${payload.buffer_percent}%`,
    );
  }

  return lines.join('\n');
}

// Notes use UTF-16 limits in the editor. Keep complete lines together
// where possible and never separate the two halves of a surrogate pair.
export function buildCalculatorNotes(payload: CalculatorImportPayload, title: string, locale: 'en' | 'de') {
  const body = payload.source === 'split'
    ? buildSplitImportNoteBody(payload, locale)
    : buildBudgetImportNoteBody(payload, locale);
  const parts: string[] = [];
  let rest = body;
  while (rest.length > 1000) {
    let end = rest.lastIndexOf('\n', 999) + 1;
    if (end < 1) end = /[\uD800-\uDBFF]/.test(rest[999]) ? 999 : 1000;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  if (rest) parts.push(rest);
  return parts.map((description, i) => {
    const suffix = parts.length === 1 ? '' : ' (' + (i + 1) + '/' + parts.length + ')';
    const prefix = title.slice(0, 100 - suffix.length).replace(/[\uD800-\uDBFF]$/, '');
    return { title: prefix + suffix, description };
  });
}
