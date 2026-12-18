import { Platform } from 'react-native';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

// Growth Loop batch (v1.41.0), Item 2.1 — one-time guard so the post-upgrade banner can never
// double-fire across a session-refresh race (useAuthInit's wasGuest transition check runs in
// two places). Same MMKV pattern as guestContributionNudge.ts.
const keyFor = (userId: string) => `post_upgrade_cta_shown_v1:${userId}`;

export function hasShownPostUpgradeCta(userId: string): boolean {
  if (Platform.OS === 'web') return safeLocalStorageGet(keyFor(userId)) === 'true';
  return storage.getBoolean(keyFor(userId)) === true;
}

export function markPostUpgradeCtaShown(userId: string): void {
  if (Platform.OS === 'web') safeLocalStorageSet(keyFor(userId), 'true');
  else storage.set(keyFor(userId), true);
}
