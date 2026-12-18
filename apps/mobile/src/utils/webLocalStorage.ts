/**
 * SSR-safe wrappers around browser `localStorage`.
 *
 * Expo Router static export (`expo export --platform web`) executes web route
 * bundles inside Node.js where `localStorage` is undefined. Browsers can also
 * throw (e.g. `SecurityError` in strict privacy modes or `QuotaExceededError`).
 */
export function safeLocalStorageGet(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeLocalStorageSet(key: string, value: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Best-effort persistence on web; ignore SSR/privacy/quota errors.
  }
}
