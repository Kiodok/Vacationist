import { describe, it, expect, vi } from 'vitest';
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  isWebChunkLoadError,
  tryRecoverWebChunkError,
  type WebChunkStorage,
} from './webChunkRecovery';

function createMemoryStorage(initial?: Record<string, string>): WebChunkStorage {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('isWebChunkLoadError', () => {
  it('matches AsyncRequireError by name', () => {
    const err = new Error('something failed');
    err.name = 'AsyncRequireError';
    expect(isWebChunkLoadError(err)).toBe(true);
  });

  it('matches Expo, webpack, and Vite dynamic-import error messages', () => {
    expect(
      isWebChunkLoadError(
        new Error('Loading module https://web.vacationist.app/_expo/static/js/web/index-abc123.js failed.'),
      ),
    ).toBe(true);
    expect(isWebChunkLoadError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(
      isWebChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: https://example.com/chunk.js'),
      ),
    ).toBe(true);
  });

  it('does NOT match unrelated errors or non-objects', () => {
    expect(isWebChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isWebChunkLoadError(new Error('Network request failed'))).toBe(false);
    expect(isWebChunkLoadError(null)).toBe(false);
    expect(isWebChunkLoadError(undefined)).toBe(false);
    expect(isWebChunkLoadError('AsyncRequireError')).toBe(false);
    expect(isWebChunkLoadError({})).toBe(false);
  });
});

describe('tryRecoverWebChunkError', () => {
  it('reloads and records timestamp when online with no prior reload', () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();

    const result = tryRecoverWebChunkError({
      isOnline: true,
      now: 100_000,
      storage,
      reload,
    });

    expect(result).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe('100000');
  });

  it('blocks reload within the 15s cooldown window to prevent loops', () => {
    const storage = createMemoryStorage({
      [CHUNK_RELOAD_STORAGE_KEY]: String(100_000),
    });
    const reload = vi.fn();

    const result = tryRecoverWebChunkError({
      isOnline: true,
      now: 100_000 + CHUNK_RELOAD_COOLDOWN_MS - 1,
      storage,
      reload,
    });

    expect(result).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('allows reload again once the cooldown window has elapsed', () => {
    const storage = createMemoryStorage({
      [CHUNK_RELOAD_STORAGE_KEY]: String(100_000),
    });
    const reload = vi.fn();
    const nextNow = 100_000 + CHUNK_RELOAD_COOLDOWN_MS;

    const result = tryRecoverWebChunkError({
      isOnline: true,
      now: nextNow,
      storage,
      reload,
    });

    expect(result).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe(String(nextNow));
  });

  it('does NOT reload when offline', () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();

    const result = tryRecoverWebChunkError({
      isOnline: false,
      now: 100_000,
      storage,
      reload,
    });

    expect(result).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBeNull();
  });

  it('returns false without reloading when storage is null or throws', () => {
    const reload = vi.fn();

    expect(
      tryRecoverWebChunkError({
        isOnline: true,
        now: 100_000,
        storage: null,
        reload,
      }),
    ).toBe(false);

    const throwingGetStorage: WebChunkStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: vi.fn(),
    };
    expect(
      tryRecoverWebChunkError({
        isOnline: true,
        now: 100_000,
        storage: throwingGetStorage,
        reload,
      }),
    ).toBe(false);

    const throwingSetStorage: WebChunkStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(
      tryRecoverWebChunkError({
        isOnline: true,
        now: 100_000,
        storage: throwingSetStorage,
        reload,
      }),
    ).toBe(false);

    expect(reload).not.toHaveBeenCalled();
  });
});
