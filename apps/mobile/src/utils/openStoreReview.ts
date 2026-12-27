import { Linking, Platform } from 'react-native';
import { PLAY_STORE_MARKET_URL, PLAY_STORE_URL, STORE_REVIEW_URL } from './storeUrl';

// Used by explicit user taps (StoreRatingSheet's "Rate in Store" button). Opens the platform
// store review destination directly rather than calling StoreReview.requestReview(): Apple HIG
// & Play In-App Review guidelines prohibit wiring buttons to requestReview() because OS quotas
// silently suppress it, making the button appear broken. Automatic native in-app sheets are
// fired strictly from useStoreReviewNudge.ts.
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
