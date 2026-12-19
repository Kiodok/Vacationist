import { Linking } from 'react-native';
import { STORE_REVIEW_URL } from './storeUrl';

// Used by explicit user taps (review_nudge notification tap handlers and StoreRatingSheet's
// "Rate in Store" button). Opens the platform store review page directly rather than calling
// StoreReview.requestReview(): Apple HIG & Play In-App Review guidelines prohibit wiring buttons
// to requestReview() because OS quotas silently suppress it, making the button appear broken.
// Automatic native in-app sheets are fired strictly from useStoreReviewNudge.ts.
export async function openStoreReviewOrFallback(): Promise<void> {
  await Linking.openURL(STORE_REVIEW_URL);
}
