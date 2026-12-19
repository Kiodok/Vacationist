import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { getEffectiveStatus } from '../features/trips/components/TripCard';
import { useAuthStore } from '../stores/authStore';
import { isGuest } from '@vacationist/types';
import type { Trip } from '@vacationist/types';
import {
  decideReviewPromptAction,
  readReviewState,
  recordNativeAutoPrompt,
  recordRatedForever,
  recordSheetSnoozed,
} from '../utils/storeReviewState';
import { openStoreReviewOrFallback } from '../utils/openStoreReview';

type TripWithCount = Trip & { member_count: number };

export function useStoreReviewNudge(
  trips: TripWithCount[] | undefined,
  blockedByBanner = false,
) {
  const user = useAuthStore((s) => s.user);
  const [ratingSheetVisible, setRatingSheetVisible] = useState(false);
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

        const action = decideReviewPromptAction({
          isWeb: false,
          isGuest: isGuest(user),
          hasCompletedRealTrip,
          blockedByBanner,
          ratedForever: state.ratedForever,
          lastPromptedAt: state.lastPromptedAt,
          autoPromptCount: state.autoPromptCount,
          nativeAvailable,
          now: Date.now(),
        });

        if (action === 'native_auto') {
          recordNativeAutoPrompt();
          try {
            await StoreReview.requestReview();
          } catch {
            // Silent — OS may decline or throw on unsupported environments.
          }
        } else if (action === 'sheet') {
          setRatingSheetVisible(true);
        }
      })();
    }, 2500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trips, user, blockedByBanner]);

  function handleRateInStore() {
    recordRatedForever();
    setRatingSheetVisible(false);
    void openStoreReviewOrFallback();
  }

  function handleAlreadyRated() {
    recordRatedForever();
    setRatingSheetVisible(false);
  }

  function handleRemindLater() {
    recordSheetSnoozed();
    setRatingSheetVisible(false);
  }

  return {
    ratingSheetVisible,
    handleRateInStore,
    handleAlreadyRated,
    handleRemindLater,
  };
}
