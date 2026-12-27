import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockOpenURL = vi.fn<(url: string) => Promise<void>>();
const mockIsAvailableAsync = vi.fn<() => Promise<boolean>>();
const mockRequestReview = vi.fn<() => Promise<void>>();
const mockOpenSheet = vi.fn<() => void>();
const mockRecordNativeAutoPrompt = vi.fn<() => void>();
const mockRemoveBlurListener = vi.fn<() => void>();
const mockPlatform = { OS: 'android' as 'android' | 'ios' | 'web' };

let blurHandler: (() => void) | null = null;
const mockAddEventListener = vi.fn((event: string, handler: () => void) => {
  if (event === 'blur') blurHandler = handler;
  return { remove: mockRemoveBlurListener };
});

vi.mock('react-native', () => ({
  Linking: { openURL: mockOpenURL },
  Platform: mockPlatform,
  AppState: { addEventListener: mockAddEventListener },
}));

vi.mock('expo-store-review', () => ({
  isAvailableAsync: mockIsAvailableAsync,
  requestReview: mockRequestReview,
}));

vi.mock('../stores/storeRatingSheetStore', () => ({
  useStoreRatingSheetStore: {
    getState: () => ({ open: mockOpenSheet }),
  },
}));

vi.mock('./storeReviewState', () => ({
  recordNativeAutoPrompt: mockRecordNativeAutoPrompt,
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

describe('tryNativeInAppReviewAndroid & triggerReviewNudgeAction', () => {
  beforeEach(() => {
    blurHandler = null;
    mockIsAvailableAsync.mockReset();
    mockRequestReview.mockReset();
    mockOpenSheet.mockReset();
    mockRecordNativeAutoPrompt.mockReset();
    mockRemoveBlurListener.mockReset();
    mockAddEventListener.mockClear();
  });

  it('records cooldown and skips sheet when Android native review triggers blur', async () => {
    mockIsAvailableAsync.mockResolvedValue(true);
    mockRequestReview.mockImplementation(async () => {
      blurHandler?.();
    });
    const { triggerReviewNudgeAction } = await loadModules('android');

    await triggerReviewNudgeAction();

    expect(mockAddEventListener).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
    expect(mockRemoveBlurListener).toHaveBeenCalledTimes(1);
    expect(mockRecordNativeAutoPrompt).toHaveBeenCalledTimes(1);
    expect(mockOpenSheet).not.toHaveBeenCalled();
  });

  it('falls back to StoreRatingSheet on Android when requestReview resolves without blur', async () => {
    mockIsAvailableAsync.mockResolvedValue(true);
    mockRequestReview.mockResolvedValue(undefined);
    const { triggerReviewNudgeAction } = await loadModules('android');

    await triggerReviewNudgeAction();

    expect(mockRequestReview).toHaveBeenCalledTimes(1);
    expect(mockRemoveBlurListener).toHaveBeenCalledTimes(1);
    expect(mockRecordNativeAutoPrompt).not.toHaveBeenCalled();
    expect(mockOpenSheet).toHaveBeenCalledTimes(1);
  });

  it('falls back to StoreRatingSheet on Android when native review is unavailable', async () => {
    mockIsAvailableAsync.mockResolvedValue(false);
    const { tryNativeInAppReviewAndroid, triggerReviewNudgeAction } =
      await loadModules('android');

    expect(await tryNativeInAppReviewAndroid()).toBe(false);
    await triggerReviewNudgeAction();

    expect(mockRequestReview).not.toHaveBeenCalled();
    expect(mockRecordNativeAutoPrompt).not.toHaveBeenCalled();
    expect(mockOpenSheet).toHaveBeenCalledTimes(1);
  });

  it('falls back to StoreRatingSheet on Android when requestReview throws', async () => {
    mockIsAvailableAsync.mockResolvedValue(true);
    mockRequestReview.mockRejectedValue(new Error('Play Core error'));
    const { triggerReviewNudgeAction } = await loadModules('android');

    await triggerReviewNudgeAction();

    expect(mockRemoveBlurListener).toHaveBeenCalledTimes(1);
    expect(mockRecordNativeAutoPrompt).not.toHaveBeenCalled();
    expect(mockOpenSheet).toHaveBeenCalledTimes(1);
  });

  it('opens StoreRatingSheet directly on iOS without calling requestReview', async () => {
    const { triggerReviewNudgeAction } = await loadModules('ios');

    await triggerReviewNudgeAction();

    expect(mockIsAvailableAsync).not.toHaveBeenCalled();
    expect(mockRequestReview).not.toHaveBeenCalled();
    expect(mockRecordNativeAutoPrompt).not.toHaveBeenCalled();
    expect(mockOpenSheet).toHaveBeenCalledTimes(1);
  });

  it('opens StoreRatingSheet directly on web without calling requestReview', async () => {
    const { triggerReviewNudgeAction } = await loadModules('web');

    await triggerReviewNudgeAction();

    expect(mockIsAvailableAsync).not.toHaveBeenCalled();
    expect(mockRequestReview).not.toHaveBeenCalled();
    expect(mockRecordNativeAutoPrompt).not.toHaveBeenCalled();
    expect(mockOpenSheet).toHaveBeenCalledTimes(1);
  });
});
