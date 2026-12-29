import { describe, it, expect } from 'vitest';
import {
  buildCalculatorNotes,
  encodeCalculatorImport,
  decodeCalculatorImport,
  buildSplitImportNoteBody,
  buildBudgetImportNoteBody,
  CALCULATOR_IMPORT_MAX_LENGTH,
} from './calculatorImport';

describe('calculatorImport', () => {
  it.each(['de', 'en'] as const)('keeps the entire settlement and all expenses in valid %s notes', (locale) => {
    const people = Array.from({ length: 30 }, (_, i) => '🚆'.repeat(26) + i);
    const payload = {
      v: 1 as const, source: 'split' as const, currency: 'EUR', people,
      expenses: [{ title: 'Hotel', amount: 120, paidBy: people[0], splitAmong: people }],
      settlements: [{ from: people[1], to: people[0], amount: 4 }],
    };
    const notes = buildCalculatorNotes(payload, '🚆'.repeat(50), locale);
    expect(notes.length).toBeGreaterThan(1);
    expect(notes.map(n => n.description).join('')).toBe(buildSplitImportNoteBody(payload, locale));
    expect(notes[0].description).toContain(locale === 'de' ? 'schuldet' : 'owes');
    for (const note of notes) {
      expect(note.description.length).toBeLessThanOrEqual(1000);
      expect(note.title.length).toBeLessThanOrEqual(100);
      expect(JSON.stringify(note)).not.toMatch(/\\ud[89ab][0-9a-f]{2}/i);
    }
  });
  it('preserves the last expense on a fifty-expense import', () => {
    const notes = buildCalculatorNotes({
      v: 1, source: 'split', currency: 'EUR', people: ['Anna', 'Ben'],
      expenses: Array.from({ length: 50 }, (_, i) => ({
        title: 'Train ' + (i + 1), amount: 10, paidBy: 'Anna', splitAmong: ['Anna', 'Ben'],
      })),
      settlements: [{ from: 'Ben', to: 'Anna', amount: 250 }],
    }, 'Report', 'en');
    expect(notes[0].description).toContain('Ben owes Anna');
    expect(notes.at(-1)?.description).toContain('Train 50');
  });

  it('round-trips a split calculator payload with unicode characters', () => {
    const payload = {
      v: 1 as const,
      source: 'split' as const,
      title: 'Zürich Wochenende',
      currency: 'CHF',
      people: ['Jörg', 'Mäx', 'Léna'],
      expenses: [
        { title: 'Hôtel & Frühstück', amount: 420.5, paidBy: 'Jörg', splitAmong: ['Jörg', 'Mäx', 'Léna'] },
        { title: 'Dinner', amount: 120, paidBy: 'Léna', splitAmong: ['Jörg', 'Léna'] },
      ],
      settlements: [
        { from: 'Mäx', to: 'Jörg', amount: 140.17 },
      ],
      budget_per_person: 180.17,
    };

    const encoded = encodeCalculatorImport(payload);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(decodeCalculatorImport(encoded)).toEqual(payload);
  });

  it('round-trips a budget calculator payload', () => {
    const payload = {
      v: 1 as const,
      source: 'budget' as const,
      title: 'Lisbon 2027',
      currency: 'EUR',
      travelers: 4,
      nights: 5,
      budget_per_person: 825,
      total_budget: 3300,
      categories: [
        { key: 'accommodation', label: 'Accommodation', amount: 1200 },
        { key: 'transport', label: 'Transport & flights', amount: 800 },
        { key: 'food', label: 'Food & drinks', amount: 1000 },
      ],
      buffer_percent: 10,
    };

    const encoded = encodeCalculatorImport(payload);
    expect(decodeCalculatorImport(encoded)).toEqual(payload);
  });

  it('returns null for malformed, oversized, or schema-invalid payloads', () => {
    expect(decodeCalculatorImport(null)).toBeNull();
    expect(decodeCalculatorImport('')).toBeNull();
    expect(decodeCalculatorImport('not!base64url')).toBeNull();
    expect(decodeCalculatorImport('a'.repeat(CALCULATOR_IMPORT_MAX_LENGTH + 1))).toBeNull();

    // Valid Base64URL but invalid schema (currency must be 3 uppercase letters)
    const badJson = Buffer.from(
      JSON.stringify({ v: 1, source: 'budget', currency: '€', travelers: 2, nights: 3, budget_per_person: 100, total_budget: 200, categories: [] }),
      'utf8',
    ).toString('base64url');
    expect(decodeCalculatorImport(badJson)).toBeNull();
  });

  it('formats split and budget note bodies in EN and DE', () => {
    const splitNoteEn = buildSplitImportNoteBody(
      {
        v: 1,
        source: 'split',
        currency: 'EUR',
        people: ['Anna', 'Ben'],
        expenses: [{ title: 'Hotel', amount: 200, paidBy: 'Anna', splitAmong: ['Anna', 'Ben'] }],
        settlements: [{ from: 'Ben', to: 'Anna', amount: 100 }],
      },
      'en',
    );
    expect(splitNoteEn).toContain('paid by Anna');
    expect(splitNoteEn).toContain('Ben owes Anna');

    const splitNoteDe = buildSplitImportNoteBody(
      {
        v: 1,
        source: 'split',
        currency: 'EUR',
        people: ['Anna', 'Ben'],
        expenses: [{ title: 'Hotel', amount: 200, paidBy: 'Anna', splitAmong: ['Anna', 'Ben'] }],
        settlements: [{ from: 'Ben', to: 'Anna', amount: 100 }],
      },
      'de',
    );
    expect(splitNoteDe).toContain('bezahlt von Anna');
    expect(splitNoteDe).toContain('Ben schuldet Anna');

    const budgetNoteDe = buildBudgetImportNoteBody(
      {
        v: 1,
        source: 'budget',
        currency: 'EUR',
        travelers: 4,
        nights: 3,
        budget_per_person: 350,
        total_budget: 1400,
        categories: [{ key: 'stay', label: 'Unterkunft', amount: 800 }],
        buffer_percent: 10,
      },
      'de',
    );
    expect(budgetNoteDe).toContain('4 Personen, 3 Nächte');
    expect(budgetNoteDe).toContain('Unterkunft');
    expect(budgetNoteDe).toContain('Puffer: 10%');
  });
});
