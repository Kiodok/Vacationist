import { Platform } from 'react-native';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

// Guest Conversion batch (v1.40.0), Item 2 — dedupe so a guest's first vote/expense/shopping
// action in a given trip only ever shows the "your contribution only lives on this device"
// nudge once per trip, same MMKV pattern as appOpenCounter.ts.
const keyFor = (tripId: string) => `guest_contribution_nudge_shown_v1:${tripId}`;

export function hasShownGuestContributionNudge(tripId: string): boolean {
  if (Platform.OS === 'web') return safeLocalStorageGet(keyFor(tripId)) === 'true';
  return storage.getBoolean(keyFor(tripId)) === true;
}

export function markGuestContributionNudgeShown(tripId: string): void {
  if (Platform.OS === 'web') safeLocalStorageSet(keyFor(tripId), 'true');
  else storage.set(keyFor(tripId), true);
}
