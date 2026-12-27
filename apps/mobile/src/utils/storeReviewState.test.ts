import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockStore = new Map<string, string | number | boolean>();

vi.mock('./mmkvStorage', () => ({
  storage: {
    getString: (k: string) => {
      const v = mockStore.get(k);
      return typeof v === 'string' ? v : undefined;
    },
    getNumber: (k: string) => {
      const v = mockStore.get(k);
      return typeof v === 'number' ? v : undefined;
    },
    getBoolean: (k: string) => {
      const v = mockStore.get(k);
      return typeof v === 'boolean' ? v : undefined;
    },
    set: (k: string, v: string | number | boolean) => {
      mockStore.set(k, v);
    },
  },
}));

import {
  THIRTY_DAYS_MS,
  IOS_MAX_NATIVE_AUTO_PROMPTS,
  REVIEW_AUTO_PROMPT_COUNT_KEY,
  REVIEW_LAST_PROMPTED_KEY,
  REVIEW_RATED_FOREVER_KEY,
  decideReviewPromptAction,
  readReviewState,
  recordNativeAutoPrompt,
  recordRatedForever,
  recordSheetSnoozed,
  type ReviewDecisionInput,
} from './storeReviewState';

const NOW = 1_766_145_600_000;

function baseInput(overrides: Partial<ReviewDecisionInput> = {}): ReviewDecisionInput {
  return {
    isWeb: false,
    isGuest: false,
    hasCompletedRealTrip: true,
    blockedByBanner: false,
    ratedForever: false,
    lastPromptedAt: undefined,
    autoPromptCount: 0,
    nativeAvailable: true,
    now: NOW,
    ...overrides,
  };
}

describe('storeReviewState', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('skips web, guests, missing completed trips, and banner collisions', () => {
    expect(decideReviewPromptAction(baseInput({ isWeb: true }))).toBe('none');
    expect(decideReviewPromptAction(baseInput({ isGuest: true }))).toBe('none');
    expect(decideReviewPromptAction(baseInput({ hasCompletedRealTrip: false }))).toBe('none');
    expect(decideReviewPromptAction(baseInput({ blockedByBanner: true }))).toBe('none');
    expect(decideReviewPromptAction(baseInput({ ratedForever: true }))).toBe('none');
  });

  it('fires native_auto on Cycle 1 when eligible and native API is available', () => {
    expect(decideReviewPromptAction(baseInput())).toBe('native_auto');
  });

  it('enforces a strict 30-day rolling cooldown', () => {
    expect(
      decideReviewPromptAction(baseInput({ lastPromptedAt: NOW - THIRTY_DAYS_MS + 1 })),
    ).toBe('none');
    expect(
      decideReviewPromptAction(baseInput({ lastPromptedAt: NOW - THIRTY_DAYS_MS })),
    ).toBe('native_auto');
  });

  it('returns native_auto on Cycle 2+ after 30 days on Android when native API is available', () => {
    expect(
      decideReviewPromptAction(
        baseInput({
          platform: 'android',
          autoPromptCount: 5,
          lastPromptedAt: NOW - THIRTY_DAYS_MS,
        }),
      ),
    ).toBe('native_auto');
  });

  it('returns native_auto up to 3 times on iOS, then StoreRatingSheet after 30 days', () => {
    for (let count = 0; count < IOS_MAX_NATIVE_AUTO_PROMPTS; count += 1) {
      expect(
        decideReviewPromptAction(
          baseInput({
            platform: 'ios',
            autoPromptCount: count,
            lastPromptedAt: NOW - THIRTY_DAYS_MS,
          }),
        ),
      ).toBe('native_auto');
    }
    expect(
      decideReviewPromptAction(
        baseInput({
          platform: 'ios',
          autoPromptCount: IOS_MAX_NATIVE_AUTO_PROMPTS,
          lastPromptedAt: NOW - THIRTY_DAYS_MS,
        }),
      ),
    ).toBe('sheet');
  });

  it('falls back to sheet when native in-app review is unavailable on either platform', () => {
    expect(
      decideReviewPromptAction(
        baseInput({ platform: 'android', nativeAvailable: false, autoPromptCount: 0 }),
      ),
    ).toBe('sheet');
    expect(
      decideReviewPromptAction(
        baseInput({ platform: 'ios', nativeAvailable: false, autoPromptCount: 0 }),
      ),
    ).toBe('sheet');
  });

  it('treats legacy review_prompted_trips entries as completed Cycle 1', () => {
    mockStore.set('review_prompted_trips', JSON.stringify(['trip-1']));
    const state = readReviewState();
    expect(state.autoPromptCount).toBe(1);
    expect(state.ratedForever).toBe(false);
  });

  it('ignores malformed legacy review_prompted_trips JSON', () => {
    mockStore.set('review_prompted_trips', '{not-json');
    expect(readReviewState().autoPromptCount).toBe(0);
  });

  it('persists native auto-prompt, snooze, and permanent rated states correctly', () => {
    recordNativeAutoPrompt(NOW);
    expect(mockStore.get(REVIEW_AUTO_PROMPT_COUNT_KEY)).toBe(1);
    expect(mockStore.get(REVIEW_LAST_PROMPTED_KEY)).toBe(NOW);

    recordSheetSnoozed(NOW + THIRTY_DAYS_MS);
    expect(mockStore.get(REVIEW_LAST_PROMPTED_KEY)).toBe(NOW + THIRTY_DAYS_MS);
    expect(mockStore.get(REVIEW_RATED_FOREVER_KEY)).toBeUndefined();

    recordRatedForever(NOW + 2 * THIRTY_DAYS_MS);
    expect(mockStore.get(REVIEW_RATED_FOREVER_KEY)).toBe(true);
    expect(mockStore.get(REVIEW_LAST_PROMPTED_KEY)).toBe(NOW + 2 * THIRTY_DAYS_MS);
  });
});
