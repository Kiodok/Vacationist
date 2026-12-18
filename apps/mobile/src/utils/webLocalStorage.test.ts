import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

describe('webLocalStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns null and no-ops when localStorage is undefined (SSR)', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(safeLocalStorageGet('last_used_transfer_currency')).toBeNull();
    expect(() => safeLocalStorageSet('last_used_transfer_currency', 'EUR')).not.toThrow();
  });

  it('returns null and no-ops when localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    expect(safeLocalStorageGet('last_used_transfer_currency')).toBeNull();
    expect(() => safeLocalStorageSet('last_used_transfer_currency', 'USD')).not.toThrow();
  });

  it('reads and writes values normally when localStorage is available', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    });
    expect(safeLocalStorageGet('last_used_transfer_currency')).toBeNull();
    safeLocalStorageSet('last_used_transfer_currency', 'CHF');
    expect(safeLocalStorageGet('last_used_transfer_currency')).toBe('CHF');
  });
});
