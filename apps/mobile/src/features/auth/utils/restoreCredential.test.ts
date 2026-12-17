import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User } from '@vacationist/types';

const state = vi.hoisted(() => {
  const mmkv = new Map<string, boolean | string | number>();
  return {
    mmkv,
    supported: true,
    getRestoreRegistrationOptions: vi.fn<() => Promise<string>>(),
    createRestoreKey: vi.fn<(json: string) => Promise<string>>(),
    verifyRestoreRegistration: vi.fn<(json: string) => Promise<void>>(),
    deleteRestoreCredential: vi.fn<() => Promise<void>>(),
    nativeClearRestoreKey: vi.fn<() => Promise<void>>(),
  };
});

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('@vacationist/api', () => ({
  getRestoreRegistrationOptions: state.getRestoreRegistrationOptions,
  verifyRestoreRegistration: state.verifyRestoreRegistration,
  getRestoreAuthenticationOptions: vi.fn(),
  verifyRestoreAuthentication: vi.fn(),
  deleteRestoreCredential: state.deleteRestoreCredential,
  signInWithRestoreTokenHash: vi.fn(),
}));

vi.mock('../../../../modules/expo-restore-credentials', () => ({
  isSupported: () => state.supported,
  createRestoreKey: state.createRestoreKey,
  getRestoreKey: vi.fn(),
  clearRestoreKey: state.nativeClearRestoreKey,
}));

vi.mock('../../../utils/mmkvStorage', () => ({
  storage: {
    getBoolean: (key: string) => {
      const val = state.mmkv.get(key);
      return typeof val === 'boolean' ? val : undefined;
    },
    set: (key: string, value: boolean | string | number) => {
      state.mmkv.set(key, value);
    },
    remove: (key: string) => {
      state.mmkv.delete(key);
    },
  },
}));

import { ensureRestoreKey, clearRestoreKey } from './restoreCredential';

const AUTHED_USER: User = {
  id: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  avatar_url: null,
  locale: 'en',
  timezone: 'Europe/Berlin',
  is_guest: false,
  preferred_currency: 'EUR',
  show_store_badges: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const REGISTERED_FLAG = 'restore_credential_registered_v1';

beforeEach(async () => {
  state.mmkv.clear();
  state.supported = true;
  state.getRestoreRegistrationOptions.mockReset();
  state.createRestoreKey.mockReset();
  state.verifyRestoreRegistration.mockReset();
  state.deleteRestoreCredential.mockReset().mockResolvedValue(undefined);
  state.nativeClearRestoreKey.mockReset().mockResolvedValue(undefined);
  await clearRestoreKey();
  state.deleteRestoreCredential.mockClear();
  state.nativeClearRestoreKey.mockClear();
});

describe('ensureRestoreKey single-flight & sign-out epoch guard', () => {
  it('coalesces concurrent ensureRestoreKey calls into a single registration flow', async () => {
    let resolveOptions!: (val: string) => void;
    state.getRestoreRegistrationOptions.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveOptions = resolve;
        }),
    );
    state.createRestoreKey.mockResolvedValue('{"resp":1}');
    state.verifyRestoreRegistration.mockResolvedValue(undefined);

    const p1 = ensureRestoreKey(AUTHED_USER);
    const p2 = ensureRestoreKey(AUTHED_USER);

    expect(p2).toBe(p1);
    expect(state.getRestoreRegistrationOptions).toHaveBeenCalledTimes(1);

    resolveOptions('{"challenge":"c1"}');
    await Promise.all([p1, p2]);

    expect(state.createRestoreKey).toHaveBeenCalledTimes(1);
    expect(state.verifyRestoreRegistration).toHaveBeenCalledTimes(1);
    expect(state.mmkv.get(REGISTERED_FLAG)).toBe(true);
  });

  it('clears the in-flight lock after failure so a subsequent call can retry', async () => {
    state.getRestoreRegistrationOptions.mockRejectedValueOnce(new Error('network down'));

    await ensureRestoreKey(AUTHED_USER);
    expect(state.mmkv.get(REGISTERED_FLAG)).toBeUndefined();

    state.getRestoreRegistrationOptions.mockResolvedValueOnce('{"challenge":"c2"}');
    state.createRestoreKey.mockResolvedValueOnce('{"resp":2}');
    state.verifyRestoreRegistration.mockResolvedValueOnce(undefined);

    await ensureRestoreKey(AUTHED_USER);
    expect(state.getRestoreRegistrationOptions).toHaveBeenCalledTimes(2);
    expect(state.verifyRestoreRegistration).toHaveBeenCalledTimes(1);
    expect(state.mmkv.get(REGISTERED_FLAG)).toBe(true);
  });

  it('prevents a stale in-flight registration from setting REGISTERED_FLAG after clearRestoreKey', async () => {
    let resolveVerify!: () => void;
    state.getRestoreRegistrationOptions.mockResolvedValue('{"challenge":"c3"}');
    state.createRestoreKey.mockResolvedValue('{"resp":3}');
    state.verifyRestoreRegistration.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveVerify = resolve;
        }),
    );

    const inFlight = ensureRestoreKey(AUTHED_USER);
    // Let microtasks advance to verifyRestoreRegistration
    await Promise.resolve();
    await Promise.resolve();

    await clearRestoreKey();
    resolveVerify();
    await inFlight;

    expect(state.mmkv.get(REGISTERED_FLAG)).toBeUndefined();
  });
});
