// Pure web lazy-chunk recovery helpers.
// Intentionally free of react-native / @sentry/react-native runtime imports so
// unit tests can run directly in Vitest's Node environment.

export const CHUNK_RELOAD_STORAGE_KEY = 'vacationist:chunk-reload-ts';
export const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_LOAD_MESSAGE_RE =
  /AsyncRequireError|Loading module .+ failed|Loading chunk .+ failed|Failed to fetch dynamically imported module/i;

export interface WebChunkStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface WebChunkRecoveryOptions {
  isOnline?: boolean;
  now?: number;
  storage?: WebChunkStorage | null;
  reload?: () => void;
  cooldownMs?: number;
}

/**
 * True when the thrown error indicates a failed lazy-loaded JS route/chunk on web
 * (e.g. Expo Router's `AsyncRequireError`, a flaky waking-network fetch, or a
 * post-deploy chunk hash mismatch).
 */
export function isWebChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: unknown; message?: unknown };
  if (e.name === 'AsyncRequireError') return true;
  if (typeof e.message === 'string' && CHUNK_LOAD_MESSAGE_RE.test(e.message)) return true;
  return false;
}

function getDefaultSessionStorage(): WebChunkStorage | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Attempts a single rate-limited `window.location.reload()` to recover from a
 * web lazy-chunk load failure (clears React.lazy's cached rejection and picks up
 * fresh chunk hashes after a deploy).
 *
 * Returns `false` without reloading when:
 * - the browser reports offline (`navigator.onLine === false`) — reloading while
 *   offline would destroy the cached SPA shell;
 * - no `sessionStorage` is available or reading/writing throws (strict privacy
 *   mode) — without persistent cooldown storage, auto-reloading risks a loop;
 * - a reload was already attempted within `cooldownMs` (default 15 s).
 */
export function tryRecoverWebChunkError(options?: WebChunkRecoveryOptions): boolean {
  const isOnline = options?.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);
  if (!isOnline) return false;

  const reload =
    options?.reload ??
    (typeof window !== 'undefined' && window.location
      ? () => window.location.reload()
      : undefined);
  if (!reload) return false;

  const storage = options && 'storage' in options ? options.storage : getDefaultSessionStorage();
  if (!storage) return false;

  const now = options?.now ?? Date.now();
  const cooldownMs = options?.cooldownMs ?? CHUNK_RELOAD_COOLDOWN_MS;

  try {
    const rawLast = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (rawLast !== null) {
      const lastTs = Number(rawLast);
      if (Number.isFinite(lastTs) && now - lastTs >= 0 && now - lastTs < cooldownMs) {
        return false;
      }
    }
    storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Cannot persist the cooldown guard — do not auto-reload to prevent loops.
    return false;
  }

  reload();
  return true;
}
