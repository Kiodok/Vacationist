import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { consumePostAuthRedirect, savePostAuthRedirect } from './postAuthRedirect';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('postAuthRedirect', () => {
  const originalSession = globalThis.sessionStorage;
  const originalLocal = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: originalSession,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocal,
      configurable: true,
      writable: true,
    });
  });

  it('saves and consumes valid roadmap paths from sessionStorage and clears both stores', () => {
    savePostAuthRedirect('/roadmap?request=1');
    expect(consumePostAuthRedirect()).toBe('/roadmap?request=1');
    expect(consumePostAuthRedirect()).toBeNull();
  });

  it('falls back to localStorage for cross-tab magic links within the 15-minute TTL', () => {
    const start = Date.now();
    savePostAuthRedirect('/roadmap/feature/11111111-1111-4111-8111-111111111111');
    sessionStorage.clear();
    expect(consumePostAuthRedirect(start + 5 * 60 * 1000)).toBe(
      '/roadmap/feature/11111111-1111-4111-8111-111111111111',
    );
    expect(consumePostAuthRedirect(start + 5 * 60 * 1000)).toBeNull();
  });

  it('rejects expired localStorage entries', () => {
    const start = Date.now();
    savePostAuthRedirect('/roadmap');
    sessionStorage.clear();
    expect(consumePostAuthRedirect(start + 16 * 60 * 1000)).toBeNull();
  });

  it('ignores non-roadmap paths to prevent open redirects', () => {
    savePostAuthRedirect('https://evil.example/roadmap');
    expect(consumePostAuthRedirect()).toBeNull();

    sessionStorage.setItem('postAuthRedirect', '/trip/123');
    localStorage.setItem('postAuthRedirect_v1', JSON.stringify({ path: '//evil.example', ts: Date.now() }));
    expect(consumePostAuthRedirect()).toBeNull();
  });
});
