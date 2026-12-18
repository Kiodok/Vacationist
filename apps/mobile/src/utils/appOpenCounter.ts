import { Platform } from 'react-native';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

// Growth Loop batch (v1.41.0), Item 2.3 — frequency-capped startup banner for guests. Tracks
// how many times the app has been cold-started, plus a snooze timestamp, same MMKV pattern as
// guestContributionNudge.ts.
const COUNT_KEY = 'app_open_count_v1';
const SNOOZE_KEY = 'guest_startup_banner_snoozed_until_v1';

function readNumber(key: string): number {
  if (Platform.OS === 'web') return Number(safeLocalStorageGet(key) ?? 0);
  return storage.getNumber(key) ?? 0;
}

function writeNumber(key: string, value: number): void {
  if (Platform.OS === 'web') safeLocalStorageSet(key, String(value));
  else storage.set(key, value);
}

/** Increments the app-open counter once per cold start and returns the new total. */
export function incrementAppOpenCount(): number {
  const next = readNumber(COUNT_KEY) + 1;
  writeNumber(COUNT_KEY, next);
  return next;
}

export function getAppOpenCount(): number {
  return readNumber(COUNT_KEY);
}

export function snoozeGuestStartupBanner(days: number): void {
  writeNumber(SNOOZE_KEY, Date.now() + days * 24 * 60 * 60 * 1000);
}

export function isGuestStartupBannerSnoozed(): boolean {
  const until = readNumber(SNOOZE_KEY);
  return until > 0 && Date.now() < until;
}
