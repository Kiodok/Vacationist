import { describe, it, expect, beforeAll } from 'vitest';
import { initDayjs } from './dayjs';
import { formatCurrency, formatDateRange, roundCurrency, isNegligible, normalizeBalance, BALANCE_THRESHOLD, sanitizeDecimalInput } from './format';

beforeAll(() => initDayjs());

describe('formatCurrency', () => {
  it('formats EUR with euro symbol prefix', () => {
    expect(formatCurrency(42.5, 'EUR')).toBe('€42.50');
  });

  it('formats CHF with CHF prefix and the amount', () => {
    const result = formatCurrency(42.5, 'CHF');
    expect(result).toMatch(/CHF/);
    expect(result).toMatch(/42\.50/);
  });

  it('formats zero', () => {
    expect(formatCurrency(0, 'EUR')).toMatch(/€.*0\.00|0\.00.*€/);
  });

  it('formats negative amounts (contains minus and absolute value)', () => {
    const result = formatCurrency(-15.3, 'EUR');
    expect(result).toContain('-');
    expect(result).toMatch(/15\.30/);
    expect(result).toMatch(/€/);
  });

  it('rounds to 2 decimal places in display', () => {
    expect(formatCurrency(10.999, 'EUR')).toMatch(/11\.00/);
    expect(formatCurrency(10.994, 'EUR')).toMatch(/10\.99/);
  });

  it('handles large amounts (contains CHF and the correct value)', () => {
    const result = formatCurrency(99999.99, 'CHF');
    expect(result).toMatch(/CHF/);
    expect(result).toMatch(/99[,\s.]?999\.99/);
  });

  it('formats USD with dollar symbol', () => {
    const result = formatCurrency(42.5, 'USD');
    expect(result).toMatch(/\$/);
    expect(result).toMatch(/42\.50/);
  });

  it('formats negative USD amount', () => {
    const result = formatCurrency(-15.3, 'USD');
    expect(result).toContain('-');
    expect(result).toMatch(/15\.30/);
    expect(result).toMatch(/\$/);
  });

  it('formats large USD amount', () => {
    const result = formatCurrency(99999.99, 'USD');
    expect(result).toMatch(/\$/);
    expect(result).toMatch(/99[,\s.]?999\.99/);
  });
});

describe('roundCurrency', () => {
  it('rounds to 2 decimal places', () => {
    expect(roundCurrency(10.456)).toBe(10.46);
    expect(roundCurrency(10.454)).toBe(10.45);
  });

  it('handles exact values', () => {
    expect(roundCurrency(10.00)).toBe(10.00);
    expect(roundCurrency(10.1)).toBe(10.1);
  });

  it('rounds 0.5 up (banker-style)', () => {
    expect(roundCurrency(10.005)).toBe(10.01);
  });

  it('handles negative values', () => {
    expect(roundCurrency(-5.678)).toBe(-5.68);
  });

  it('handles zero', () => {
    expect(roundCurrency(0)).toBe(0);
  });

  it('handles classic floating-point: 0.1 + 0.2', () => {
    expect(roundCurrency(0.1 + 0.2)).toBe(0.3);
  });
});

describe('isNegligible', () => {
  it('returns true for zero', () => {
    expect(isNegligible(0)).toBe(true);
  });

  it('returns true for amounts below threshold', () => {
    expect(isNegligible(0.009)).toBe(true);
    expect(isNegligible(0.005)).toBe(true);
    expect(isNegligible(-0.009)).toBe(true);
  });

  it('returns false for threshold or above', () => {
    expect(isNegligible(0.01)).toBe(false);
    expect(isNegligible(0.02)).toBe(false);
    expect(isNegligible(-0.01)).toBe(false);
  });

  it('returns false for normal amounts', () => {
    expect(isNegligible(1)).toBe(false);
    expect(isNegligible(-50)).toBe(false);
  });
});

describe('normalizeBalance', () => {
  it('zeroes negligible amounts', () => {
    expect(normalizeBalance(0.005)).toBe(0);
    expect(normalizeBalance(-0.003)).toBe(0);
  });

  it('rounds non-negligible amounts', () => {
    expect(normalizeBalance(10.456)).toBe(10.46);
    expect(normalizeBalance(-5.678)).toBe(-5.68);
  });

  it('passes through clean values', () => {
    expect(normalizeBalance(25.00)).toBe(25.00);
  });
});

describe('BALANCE_THRESHOLD', () => {
  it('is 0.01', () => {
    expect(BALANCE_THRESHOLD).toBe(0.01);
  });
});

describe('sanitizeDecimalInput', () => {
  it('treats comma as a decimal separator', () => {
    expect(sanitizeDecimalInput('97,40')).toBe('97.40');
  });

  it('leaves a period-separated value unchanged', () => {
    expect(sanitizeDecimalInput('97.40')).toBe('97.40');
  });

  it('strips non-numeric characters mixed in with the input', () => {
    expect(sanitizeDecimalInput('97,4a0')).toBe('97.40');
  });

  it('collapses multiple separators down to one', () => {
    expect(sanitizeDecimalInput('9,7,40')).toBe('9.74');
    expect(sanitizeDecimalInput('9.7.40')).toBe('9.74');
  });

  it('truncates beyond the default 2 decimal places', () => {
    expect(sanitizeDecimalInput('97,4055')).toBe('97.40');
  });

  it('respects a custom maxDecimals', () => {
    expect(sanitizeDecimalInput('1,2345', 3)).toBe('1.234');
  });

  it('returns an empty string for empty input', () => {
    expect(sanitizeDecimalInput('')).toBe('');
  });
});

describe('formatDateRange', () => {
  it('returns the fallback when either date is missing', () => {
    expect(formatDateRange(null, null, 'Dates flexible')).toBe('Dates flexible');
    expect(formatDateRange('2026-07-01', null, 'Dates flexible')).toBe('Dates flexible');
    expect(formatDateRange(null, '2026-07-10')).toBe('');
  });

  it('formats same-month, cross-month, and cross-year date ranges', () => {
    expect(formatDateRange('2026-07-01', '2026-07-10')).toBe('1 – 10 Jul 2026');
    expect(formatDateRange('2026-07-28', '2026-08-03')).toBe('28 Jul – 3 Aug 2026');
    expect(formatDateRange('2026-12-30', '2027-01-03')).toBe('30 Dec 2026 – 3 Jan 2027');
  });
});
