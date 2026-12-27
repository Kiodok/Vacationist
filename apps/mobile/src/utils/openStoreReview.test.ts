import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockOpenURL = vi.fn<(url: string) => Promise<void>>();
const mockPlatform = { OS: 'android' as 'android' | 'ios' | 'web' };

vi.mock('react-native', () => ({
  Linking: { openURL: mockOpenURL },
  Platform: mockPlatform,
}));

async function loadModules(os: 'android' | 'ios' | 'web') {
  mockPlatform.OS = os;
  vi.resetModules();
  const storeUrl = await import('./storeUrl');
  const openStoreReview = await import('./openStoreReview');
  return { ...storeUrl, ...openStoreReview };
}

describe('openStoreReviewOrFallback', () => {
  beforeEach(() => {
    mockOpenURL.mockReset();
    mockOpenURL.mockResolvedValue(undefined);
  });

  it('opens market:// first on Android without calling the https Play URL on success', async () => {
    const { openStoreReviewOrFallback, PLAY_STORE_MARKET_URL, PLAY_STORE_URL } =
      await loadModules('android');

    await openStoreReviewOrFallback();

    expect(mockOpenURL).toHaveBeenCalledTimes(1);
    expect(mockOpenURL).toHaveBeenCalledWith(PLAY_STORE_MARKET_URL);
    expect(mockOpenURL).not.toHaveBeenCalledWith(PLAY_STORE_URL);
  });

  it('falls back to PLAY_STORE_URL on Android when market:// rejects', async () => {
    mockOpenURL.mockRejectedValueOnce(new Error('No handler for market://'));
    const { openStoreReviewOrFallback, PLAY_STORE_MARKET_URL, PLAY_STORE_URL } =
      await loadModules('android');

    await openStoreReviewOrFallback();

    expect(mockOpenURL).toHaveBeenCalledTimes(2);
    expect(mockOpenURL).toHaveBeenNthCalledWith(1, PLAY_STORE_MARKET_URL);
    expect(mockOpenURL).toHaveBeenNthCalledWith(2, PLAY_STORE_URL);
  });

  it('opens APP_STORE_REVIEW_URL (?action=write-review) on iOS', async () => {
    const { openStoreReviewOrFallback, APP_STORE_REVIEW_URL } =
      await loadModules('ios');

    await openStoreReviewOrFallback();

    expect(mockOpenURL).toHaveBeenCalledTimes(1);
    expect(mockOpenURL).toHaveBeenCalledWith(APP_STORE_REVIEW_URL);
    expect(APP_STORE_REVIEW_URL).toContain('?action=write-review');
  });
});
