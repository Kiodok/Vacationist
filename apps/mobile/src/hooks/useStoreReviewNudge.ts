import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { getEffectiveStatus } from '../features/trips/components/TripCard';
import { useAuthStore } from '../stores/authStore';
import { useStoreRatingSheetStore } from '../stores/storeRatingSheetStore';
import { isGuest } from '@vacationist/types';
import type { Trip } from '@vacationist/types';
import { tryNativeInAppReviewAndroid } from '../utils/openStoreReview';
import {
  decideReviewPromptAction,
  readReviewState,
  recordNativeAutoPrompt,
} from '../utils/storeReviewState';

type TripWithCount = Trip & { member_count: number };

export function useStoreReviewNudge(
  trips: TripWithCount[] | undefined,
  blockedByBanner = false,
): void {
  const user = useAuthStore((s) => s.user);
  const checkedThisMountRef = useRef(false);

  useEffect(() => {
    if (checkedThisMountRef.current) return;
    if (Platform.OS === 'web' || !trips || trips.length === 0) return;
    if (!user || isGuest(user)) return;
    if (blockedByBanner) return;

    const hasCompletedRealTrip = trips.some(
      (t) => !t.is_example && getEffectiveStatus(t) === 'completed',
    );
    if (!hasCompletedRealTrip) return;

    checkedThisMountRef.current = true;
    let cancelled = false;

    const timer = setTimeout(() => {
      void (async () => {
        const state = readReviewState();
        let nativeAvailable = false;
        try {
          nativeAvailable = await StoreReview.isAvailableAsync();
        } catch {
          nativeAvailable = false;
        }
        if (cancelled) return;

        const platform =
          Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web';
        const action = decideReviewPromptAction({
          isWeb: false,
          isGuest: isGuest(user),
          hasCompletedRealTrip,
          blockedByBanner,
          ratedForever: state.ratedForever,
          lastPromptedAt: state.lastPromptedAt,
          autoPromptCount: state.autoPromptCount,
          nativeAvailable,
          platform,
          now: Date.now(),
        });

        if (action === 'native_auto') {
          if (Platform.OS === 'android') {
            const shown = await tryNativeInAppReviewAndroid();
            if (cancelled) return;
            if (shown) {
              recordNativeAutoPrompt();
            } else {
              // Silent Play suppression (quota, existing review, or sideloaded APK):
              // open StoreRatingSheet without recording lastPromptedAt yet — the sheet's
              // own handlers persist snooze or ratedForever.
              useStoreRatingSheetStore.getState().open();
            }
          } else {
            recordNativeAutoPrompt();
            try {
              await StoreReview.requestReview();
            } catch {
              // Silent — OS may decline or throw on unsupported environments.
            }
          }
        } else if (action === 'sheet') {
          useStoreRatingSheetStore.getState().open();
        }
      })();
    }, 2500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trips, user, blockedByBanner]);
}
