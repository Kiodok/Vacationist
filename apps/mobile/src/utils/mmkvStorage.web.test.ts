import { describe, it, expect, beforeEach, vi } from 'vitest';
import { storage } from './mmkvStorage.web';

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const mock = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
  vi.stubGlobal('localStorage', mock);
  return map;
}

describe('mmkvStorage.web', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('persists and reads booleans accurately', () => {
    expect(storage.getBoolean('flag')).toBeUndefined();
    storage.set('flag', true);
    expect(storage.getBoolean('flag')).toBe(true);
    storage.set('flag', false);
    expect(storage.getBoolean('flag')).toBe(false);
    storage.set('flag', 'not-a-bool');
    expect(storage.getBoolean('flag')).toBeUndefined();
  });

  it('persists and reads finite numbers accurately', () => {
    expect(storage.getNumber('count')).toBeUndefined();
    storage.set('count', 0);
    expect(storage.getNumber('count')).toBe(0);
    storage.set('count', 42.5);
    expect(storage.getNumber('count')).toBe(42.5);
    storage.set('count', 'NaN');
    expect(storage.getNumber('count')).toBeUndefined();
  });

  it('persists strings and removes keys cleanly', () => {
    storage.set('name', 'vacationist');
    expect(storage.getString('name')).toBe('vacationist');
    storage.remove('name');
    expect(storage.getString('name')).toBeUndefined();
  });
});
