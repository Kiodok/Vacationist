import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User } from '@vacationist/types';

const state = vi.hoisted(() => ({
  os: 'android' as 'android' | 'ios' | 'web',
  decision: null as 'granted' | 'denied' | null,
  claimSignupAttribution: vi.fn(async () => true),
  reportSignUpAttribution: vi.fn(async () => {}),
  getStoredAttribution: vi.fn(() => ({ rdt_cid: 'cid-123' })),
  getWebAttribution: vi.fn(() => ({ rdt_cid: 'web-cid' })),
  trackRedditEvent: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return state.os;
    },
  },
}));

vi.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000001',
}));

vi.mock('@vacationist/api', () => ({
  claimSignupAttribution: state.claimSignupAttribution,
  reportSignUpAttribution: state.reportSignUpAttribution,
}));

vi.mock('../../../utils/webPixel', () => ({
  trackRedditEvent: state.trackRedditEvent,
}));

vi.mock('../../../stores/consentStore', () => ({
  useConsentStore: {
    getState: () => ({ decision: state.decision }),
  },
}));

vi.mock('../../attribution/utils/installReferrer', () => ({
  getStoredAttribution: state.getStoredAttribution,
}));

vi.mock('../utils/webAttribution', () => ({
  getWebAttribution: state.getWebAttribution,
}));

import { maybeTrackSignUp } from './trackSignUp';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    name: 'Test User',
    email: 'test@example.com',
    avatar_url: null,
    locale: 'en',
    timezone: 'UTC',
    is_guest: false,
    preferred_currency: 'EUR',
    show_store_badges: true,
    created_at: '2027-01-01T00:00:00Z',
    updated_at: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('maybeTrackSignUp consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.os = 'android';
    state.decision = null;
  });

  it('Android with undecided consent (null) does not claim or report', async () => {
    maybeTrackSignUp(makeUser({ id: 'android-null' }));
    await flushPromises();
    expect(state.claimSignupAttribution).not.toHaveBeenCalled();
    expect(state.reportSignUpAttribution).not.toHaveBeenCalled();
  });

  it('Android with denied consent does not claim or report', async () => {
    state.decision = 'denied';
    maybeTrackSignUp(makeUser({ id: 'android-denied' }));
    await flushPromises();
    expect(state.claimSignupAttribution).not.toHaveBeenCalled();
    expect(state.reportSignUpAttribution).not.toHaveBeenCalled();
  });

  it('Android with granted consent claims and reports native_app attribution', async () => {
    state.decision = 'granted';
    maybeTrackSignUp(makeUser({ id: 'android-granted' }));
    await flushPromises();
    expect(state.claimSignupAttribution).toHaveBeenCalledWith('android-granted');
    expect(state.reportSignUpAttribution).toHaveBeenCalledWith({
      surface: 'native_app',
      conversion_id: '00000000-0000-4000-8000-000000000001',
      rdt_cid: 'cid-123',
    });
  });

  it('iOS with granted consent never claims or reports', async () => {
    state.os = 'ios';
    state.decision = 'granted';
    maybeTrackSignUp(makeUser({ id: 'ios-granted' }));
    await flushPromises();
    expect(state.claimSignupAttribution).not.toHaveBeenCalled();
    expect(state.reportSignUpAttribution).not.toHaveBeenCalled();
  });

  it('Guest user with granted consent never claims or reports', async () => {
    state.decision = 'granted';
    maybeTrackSignUp(makeUser({ id: 'guest-granted', is_guest: true }));
    await flushPromises();
    expect(state.claimSignupAttribution).not.toHaveBeenCalled();
    expect(state.reportSignUpAttribution).not.toHaveBeenCalled();
  });
});
