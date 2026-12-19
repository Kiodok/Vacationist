import { safeLocalStorageGet, safeLocalStorageSet } from '../../../utils/webLocalStorage';

const SESSION_KEY = 'postAuthRedirect';
const LOCAL_KEY = 'postAuthRedirect_v1';
const TTL_MS = 15 * 60 * 1000;

function isSafeRoadmapPath(path: string | null | undefined): path is string {
  return typeof path === 'string' && path.startsWith('/roadmap');
}

function removeLocalKey(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    // ignore storage restrictions
  }
}

function removeSessionKey(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage restrictions
  }
}

/**
 * Persists a post-auth return path (restricted to `/roadmap*`) on web so both
 * same-tab OAuth redirects and cross-tab Magic Link opens land back on the
 * roadmap instead of My Trips.
 */
export function savePostAuthRedirect(path: string): void {
  if (!isSafeRoadmapPath(path)) return;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(SESSION_KEY, path);
    } catch {
      // ignore storage restrictions
    }
  }
  safeLocalStorageSet(LOCAL_KEY, JSON.stringify({ path, ts: Date.now() }));
}

/**
 * Reads and clears any pending roadmap post-auth return path. Checks
 * `sessionStorage` first, then falls back to the 15-minute `localStorage` entry
 * for Magic Link opens in a new tab.
 */
export function consumePostAuthRedirect(now: number = Date.now()): string | null {
  let sessionPath: string | null = null;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionPath = sessionStorage.getItem(SESSION_KEY);
    } catch {
      sessionPath = null;
    }
  }
  removeSessionKey();

  let localPath: string | null = null;
  const rawLocal = safeLocalStorageGet(LOCAL_KEY);
  removeLocalKey();

  if (rawLocal) {
    try {
      const parsed = JSON.parse(rawLocal) as { path?: unknown; ts?: unknown };
      if (
        typeof parsed.path === 'string' &&
        isSafeRoadmapPath(parsed.path) &&
        typeof parsed.ts === 'number' &&
        now - parsed.ts <= TTL_MS &&
        parsed.ts <= now + 60_000
      ) {
        localPath = parsed.path;
      }
    } catch {
      // ignore malformed entry
    }
  }

  if (isSafeRoadmapPath(sessionPath)) return sessionPath;
  return localPath;
}
