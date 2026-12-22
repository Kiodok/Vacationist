import { Platform } from 'react-native';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

const keyFor = (tripId: string) => `trip_readiness_dismissed_v1:${tripId}`;

export function isTripReadinessDismissed(tripId: string): boolean {
  if (!tripId) return false;
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    return safeLocalStorageGet(key) === 'true';
  }
  return storage.getBoolean(key) === true;
}

export function dismissTripReadiness(tripId: string): void {
  if (!tripId) return;
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    safeLocalStorageSet(key, 'true');
  } else {
    storage.set(key, true);
  }
}
