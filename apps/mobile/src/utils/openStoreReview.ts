import { AppState, Linking, Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { useStoreRatingSheetStore } from '../stores/storeRatingSheetStore';
import { recordNativeAutoPrompt } from './storeReviewState';
import { PLAY_STORE_MARKET_URL, PLAY_STORE_URL, STORE_REVIEW_URL } from './storeUrl';

// Used by explicit user taps (StoreRatingSheet's "Rate in Store" button). Opens the platform
// store review destination directly rather than calling StoreReview.requestReview(): Apple HIG
// & Play In-App Review guidelines prohibit wiring buttons to requestReview() because OS quotas
// silently suppress it, making the button appear broken.
//
// On Android, `https://play.google.com/store/apps/details?...` triggers Google Play's compact
// inline bottom sheet overlay (which hides "Rate this app"), so try `market://` first and fall
// back to PLAY_STORE_URL if no Play Store handler is available.
export async function openStoreReviewOrFallback(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.openURL(PLAY_STORE_MARKET_URL);
      return;
    } catch {
      await Linking.openURL(PLAY_STORE_URL);
      return;
    }
  }
  await Linking.openURL(STORE_REVIEW_URL);
}

/**
 * Attempts Google Play's native In-App Review 5-star overlay on Android and detects whether
 * Play actually presented it by watching `AppState` `'blur'` (`Activity.onWindowFocusChanged(false)`).
 * Returns `true` if Play's dialog took focus; `false` if unavailable, suppressed (quota, existing
 * review, or sideloaded APK), or rejected.
 */
export async function tryNativeInAppReviewAndroid(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;

  let available = false;
  try {
    available = await StoreReview.isAvailableAsync();
  } catch {
    return false;
  }
  if (!available) return false;

  let blurred = false;
  const blurSub = AppState.addEventListener('blur', () => {
    blurred = true;
  });
  try {
    await StoreReview.requestReview();
  } catch {
    return false;
  } finally {
    blurSub.remove();
  }
  return blurred;
}

let reviewNudgeInFlight = false;

/**
 * Entry point for `review_nudge` notification taps (in-app notification lists and push handler).
 *
 * - Android: tries Play's native 5-star In-App Review overlay first (no redundant pre-prompt);
 *   records the 30-day cooldown if it actually displayed, otherwise falls back to StoreRatingSheet.
 * - iOS & Web: opens StoreRatingSheet first (Tech Lead decision: offers "Already rated" /
 *   "Remind me later" alongside the direct store review action).
 */
export async function triggerReviewNudgeAction(): Promise<void> {
  if (reviewNudgeInFlight) return;
  reviewNudgeInFlight = true;
  try {
    if (Platform.OS === 'android') {
      const shown = await tryNativeInAppReviewAndroid();
      if (shown) {
        recordNativeAutoPrompt();
        return;
      }
    }
    useStoreRatingSheetStore.getState().open();
  } finally {
    reviewNudgeInFlight = false;
  }
}
