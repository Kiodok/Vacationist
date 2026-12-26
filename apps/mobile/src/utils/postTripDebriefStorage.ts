import { Platform } from 'react-native';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

const keyFor = (tripId: string) => `post_trip_debrief_dismissed_v1:${tripId}`;

export function isPostTripDebriefDismissed(tripId: string): boolean {
  if (!tripId) return false;
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    return safeLocalStorageGet(key) === 'true';
  }
  return storage.getBoolean(key) === true;
}

export function dismissPostTripDebrief(tripId: string): void {
  if (!tripId) return;
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    safeLocalStorageSet(key, 'true');
  } else {
    storage.set(key, true);
  }
}
