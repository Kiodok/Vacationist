// Pure Sentry event filtering and error-normalization helpers.
// Intentionally free of react-native / @sentry/react-native runtime imports so
// unit tests can run directly in Vitest's Node environment.

export interface SentryStackFrameLike {
  filename?: string;
  abs_path?: string;
}

export interface SentryExceptionValueLike {
  type?: string;
  value?: string;
  mechanism?: {
    type?: string;
  };
  stacktrace?: {
    frames?: SentryStackFrameLike[];
  };
}

export interface SentryEventLike {
  message?: string;
  tags?: Record<string, unknown>;
  exception?: {
    values?: SentryExceptionValueLike[];
  };
}

const JS_BUNDLE_EXT_RE = /\.(m?js|cjs)(\?.*)?$/i;
const EXPO_WEB_CHUNK_LOAD_FAILED_RE =
  /Loading module https?:\/\/[^/\s]+\/_expo\/static\/js\/web\/[^\s]+ failed/i;

/**
 * REACT-NATIVE-14: transient offline/flaky-network or post-deploy chunk hash skew
 * when Expo Router lazy-loads a web route bundle (recovered by GlobalErrorBoundary).
 */
export function isWebChunkLoadErrorEvent(event: SentryEventLike): boolean {
  const firstEx = event.exception?.values?.[0];
  if (firstEx?.type === 'AsyncRequireError') {
    return true;
  }
  const msg = firstEx?.value ?? event.message ?? '';
  return EXPO_WEB_CHUNK_LOAD_FAILED_RE.test(msg);
}

/**
 * REACT-NATIVE-11: stackless DOMException `NetworkError` unhandled rejection on web.
 * Caused by `@expo/vector-icons`'s uncaught `async componentDidMount -> Font.loadAsync ->
 * document.fonts.load` when a page load is offline or aborted mid-request.
 */
export function isWebFontNetworkRejection(event: SentryEventLike): boolean {
  const firstEx = event.exception?.values?.[0];
  if (firstEx?.mechanism?.type !== 'auto.browser.global_handlers.onunhandledrejection') {
    return false;
  }
  if (firstEx.stacktrace?.frames?.length) {
    return false;
  }
  const msg = firstEx.value ?? event.message ?? '';
  return /NetworkError:\s*A network error occurred\.?/i.test(msg);
}

/**
 * REACT-NATIVE-13 / REACT-NATIVE-W: Chrome Mobile iOS injected WKUserScript noise.
 * Chrome on iOS injects minified scripts (Translate, Autofill, __gCrWeb) into the initial
 * HTML document URL (e.g. `app:///join`) without a JS bundle sourceURL. Their rejected
 * promises surface with 1–3 letter minified messages (e.g. `Ma`, `Na`).
 * Never drops frames coming from real JS bundles (`*.js`, `*.mjs`, `*.cjs`).
 */
export function isChromeIosInjectedScriptError(event: SentryEventLike): boolean {
  const firstEx = event.exception?.values?.[0];
  const value = (firstEx?.value ?? '').trim();

  if (/__gCrWeb/i.test(value)) {
    return true;
  }

  if (firstEx?.mechanism?.type !== 'auto.browser.global_handlers.onunhandledrejection') {
    return false;
  }

  if (!/^[A-Za-z]{1,3}$/.test(value)) {
    return false;
  }

  const frames = firstEx.stacktrace?.frames;
  if (!frames?.length) {
    return false;
  }

  return frames.every((frame) => {
    const path = frame.filename || frame.abs_path || '';
    return path.startsWith('app:///') && !JS_BUNDLE_EXT_RE.test(path);
  });
}

/**
 * Wraps plain PostgREST / Supabase error objects into real `Error` instances before
 * passing them to `Sentry.captureException`, so Sentry issues get readable titles and
 * distinct grouping instead of "anonymous" / "Object captured as exception with keys: ...".
 */
export function normalizeMutationErrorForSentry(error: unknown): {
  exception: Error;
  extra?: Record<string, unknown>;
} {
  if (error instanceof Error) {
    return { exception: error };
  }

  if (error && typeof error === 'object') {
    const e = error as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
      hint?: unknown;
    };
    const code = typeof e.code === 'string' ? e.code : undefined;
    const message = typeof e.message === 'string' ? e.message : undefined;
    const details = e.details !== undefined ? e.details : null;
    const hint = e.hint !== undefined ? e.hint : null;

    const hasCode = code !== undefined && code.length > 0;
    const name = hasCode ? 'PostgrestError' : 'MutationError';
    const prefix = hasCode ? `PostgrestError (${code})` : 'MutationError';
    const err = new Error(message && message.length > 0 ? `${prefix}: ${message}` : prefix);
    err.name = name;

    return {
      exception: err,
      extra: {
        code: code ?? null,
        details,
        hint,
      },
    };
  }

  return { exception: new Error(String(error)) };
}
