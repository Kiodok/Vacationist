import { Platform } from 'react-native';
import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';
import * as Application from 'expo-application';
import type { MemberRole } from '@vacationist/types';
import {
  isChromeIosInjectedScriptError,
  isWebChunkLoadErrorEvent,
  isWebFontNetworkRejection,
} from './sentryFilters';

let sensitiveScreenDepth = 0;

/**
 * Marks a screen/sheet containing decrypted PII (e.g. travel documents) active
 * so Sentry suppresses screenshot attachments while it is visible.
 */
export function enterSensitiveScreen(): void {
  sensitiveScreenDepth += 1;
}

export function leaveSensitiveScreen(): void {
  sensitiveScreenDepth = Math.max(0, sensitiveScreenDepth - 1);
}

export function isSensitiveScreenActive(): boolean {
  return sensitiveScreenDepth > 0;
}

const SENSITIVE_PARAM_RE =
  /([?&#](?:token|access_token|refresh_token|code|turnstile_token)=)[^&#\s]+/gi;

export function redactSensitiveUrl(value: string): string {
  return value.replace(SENSITIVE_PARAM_RE, '$1REDACTED');
}

export function initSentry() {
  Sentry.init({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN
      || 'https://4361026941fc6ad001982cd4eb4f9894@o4511437954285568.ingest.de.sentry.io/4511437956972624',

    // Tag events by deployment channel so preview vs production are distinct.
    environment: __DEV__ ? 'development' : (Updates.channel ?? 'production'),
    // Native app version for the release; OTA update ID as dist for precise bundle correlation.
    release: Application.nativeApplicationVersion ?? undefined,
    dist: Updates.updateId ?? Application.nativeBuildVersion ?? undefined,

    // Drop errors injected by in-app browsers (Instagram, Facebook, etc.) that try
    // to call window.webkit.messageHandlers when the native bridge is unavailable.
    ignoreErrors: [
      /window\.webkit\.messageHandlers/,
      /evaluating 'window\.webkit/,
      'sendDataToNative',
      // Benign web-only unmount race in a third-party measurement path
      // (react-native-safe-area-context / react-remove-scroll call
      // getComputedStyle on a node that detached before a late transitionend).
      /getComputedStyle' must be an instance of Element/,
      /Argument 1 \('element'\) to Window\.getComputedStyle/,
      // RetryableMountingLayerException (Android Fabric): the mounting manager is
      // internally retried and recovers on its own — "Retryable" is literally what RN
      // calls it. Not app code, not user-visible, nothing to catch or prevent (Sentry
      // REACT-NATIVE-V).
      /RetryableMountingLayerException/,
    ],
    // app:/// is the synthetic URL scheme used by IAB-injected scripts on NATIVE — never
    // our code there. On WEB it's the opposite: it's how Expo Router's own exported
    // bundle reports its frames (app:///entry-*.js, app:///main.jsbundle), so this must
    // not apply there or it silently drops our own web errors (Sentry REACT-NATIVE-T/W).
    denyUrls: Platform.OS !== 'web' ? [
      /^app:\/\/\//,
    ] : undefined,

    // Performance tracing + CPU profiling off (v1.37.3). They add sampled
    // profilers and per-transaction span/stall/frame tracking — main-thread work
    // and memory for near-zero product value on an app this size. This also
    // turns off stall/slow-frame tracking; accepted trade-off.
    tracesSampleRate: 0,
    profilesSampleRate: 0,
    enableAutoPerformanceTracing: false,

    // Watchdog-termination ("Out of Memory") tracking off (v1.37.3). It's a
    // stackless diagnosis-by-elimination heuristic that misfires on
    // force-quit-from-switcher and first-launch-after-install — high noise, not
    // actionable. A real OOM would surface first as a JS render/allocation crash.
    enableWatchdogTerminationTracking: false,

    // Sentry Cocoa's polling App Hang tracker (SentryANRTrackerV2) off (REACT-NATIVE-X).
    // It emits false positives with idle `mach_msg2_trap` run-loop stacks (including an
    // impossible 522s hang 42s after app start) and Apple UIKit AutoFill waits. MetricKit
    // delivers OS-verified iOS 15+ hang/CPU/disk-write diagnostics without polling noise.
    // Both options are forwarded to native via RNSentryStart.m.
    enableAppHangTracking: false,
    enableMetricKit: true,

    // Do NOT send default PII (IP, cookies). User is set explicitly via setSentryUser().
    sendDefaultPii: false,

    enableLogs: true,
    attachScreenshot: Platform.OS !== 'web',
    maxBreadcrumbs: 50,

    replaysSessionSampleRate: __DEV__ ? 0 : 0.1,
    // < 1 so the SDK dice-rolls replay eligibility at session start — ~80% of
    // sessions then carry no rolling in-memory frame buffer at all (v1.37.3).
    replaysOnErrorSampleRate: __DEV__ ? 0 : 0.2,

    integrations: Platform.OS !== 'web' ? [
      Sentry.mobileReplayIntegration({
        maskAllText: true,
        maskAllImages: true,
      }),
      Sentry.feedbackIntegration(),
    ] : [],

    beforeSend(event, hint) {
      // Strip screenshot attachments while sensitive PII (biometric-unlocked documents) is visible.
      if (isSensitiveScreenActive() && hint?.attachments) {
        hint.attachments = hint.attachments.filter(
          (a) => !String(a.filename ?? '').toLowerCase().includes('screenshot'),
        );
      }
      // Safety net (NATIVE ONLY): drop any event where every stack frame is from
      // app:/// — that's an IAB-injected script, not our bundle. On web, app:/// is our
      // OWN exported bundle's URL scheme, so this check would drop nearly all real web
      // errors (and did — see the denyUrls comment above).
      if (Platform.OS !== 'web') {
        const frames = event.exception?.values?.[0]?.stacktrace?.frames;
        if (frames?.length && frames.every((f) => f.abs_path === 'app:///' || f.filename === 'app:///')) {
          return null;
        }
      }

      if (Platform.OS === 'web') {
        // REACT-NATIVE-11: stackless DOMException NetworkError from @expo/vector-icons'
        // uncaught async componentDidMount -> document.fonts.load on offline/aborted loads.
        if (isWebFontNetworkRejection(event)) return null;
        // REACT-NATIVE-13 / REACT-NATIVE-W: Chrome Mobile iOS injected WKUserScript
        // rejections (e.g. "Error: Ma" / "Error: Na" with frames in app:///join).
        if (isChromeIosInjectedScriptError(event)) return null;
        // REACT-NATIVE-14: transient offline/flaky-network or post-deploy chunk hash skew
        // when Expo Router lazy-loads a web route bundle (recovered by GlobalErrorBoundary).
        if (isWebChunkLoadErrorEvent(event)) return null;
      }

      // SecureStore Keychain read while the device is locked
      // (`errSecInteractionNotAllowed` — "User interaction is not allowed").
      // v1.37.2 moves the auth Keychain items to AFTER_FIRST_UNLOCK, gates the
      // auto-refresh ticker on foreground, and stops treating a failed read as a
      // sign-out — but builds already in the field (this first hit on 1.33.1) and
      // the residual pre-first-unlock window can still produce it, and it is now
      // handled gracefully. Match on BOTH markers so a genuine Keychain fault
      // still reports. See packages/api/src/storage.ts.
      {
        const values = event.exception?.values ?? [];
        const text = values
          .map((v) => `${v.type ?? ''} ${v.value ?? ''}`)
          .join(' ');
        if (
          /getValueWithKeyAsync/.test(text) &&
          /User interaction is not allowed/i.test(text)
        ) {
          return null;
        }
      }

      // The Turnstile fallback chain (embedded widget -> browser tab) is a working,
      // by-design recovery path, not a bug — see TurnstileWidget.tsx / useCaptchaToken.ts /
      // captchaBrowserFallback.ts.
      //
      // `turnstile_widget_failed`: the embedded widget's onError only sets a flag; the
      // browser fallback then recovers the flow. Zero user impact, high volume, and the
      // real signal is `turnstile_browser_fallback_failed`. Drop it entirely from issue
      // ingestion — TurnstileWidget.tsx still records it as a breadcrumb + Sentry log so
      // the volume stays observable in Logs.
      if (event.message === 'turnstile_widget_failed') return null;

      // `turnstile_browser_fallback_failed`: only a genuine problem when the fallback
      // could not run. User-cancelled / benign outcomes (Android `dismissed`, the iOS
      // `cancel`/`dismiss`/`locked` from ASWebAuthenticationSession, a missing token on
      // return) are normal behaviour — drop them; keep the rest at info level.
      if (event.message === 'turnstile_browser_fallback_failed') {
        const benign = new Set([
          'dismissed', 'cancel', 'dismiss', 'locked', 'opened', 'callback-missing-token',
        ]);
        if (benign.has(String(event.tags?.reason ?? ''))) return null;
        event.level = 'info';
      }

      // Strip auth/invite/turnstile secrets from URLs across breadcrumbs and request metadata.
      if (event.request?.url) {
        event.request.url = redactSensitiveUrl(String(event.request.url));
      }
      if (typeof event.request?.query_string === 'string') {
        event.request.query_string = redactSensitiveUrl(
          event.request.query_string.startsWith('?')
            ? event.request.query_string
            : `?${event.request.query_string}`,
        ).replace(/^\?/, '');
      }
      if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map((bc) => {
          if ((bc.category === 'fetch' || bc.category === 'xhr') && bc.data?.url) {
            bc.data.url = redactSensitiveUrl(String(bc.data.url));
          } else if (bc.category === 'navigation' && bc.data) {
            if (bc.data.from) bc.data.from = redactSensitiveUrl(String(bc.data.from));
            if (bc.data.to) bc.data.to = redactSensitiveUrl(String(bc.data.to));
          }
          return bc;
        });
      }
      return event;
    },

    enabled: !__DEV__,
    debug: false,
  });
}

// ── User identity ─────────────────────────────────────────────────────────────

export function setSentryUser(userId: string, locale?: string | null) {
  Sentry.setUser({ id: userId });
  if (locale) Sentry.setTag('locale', locale);
}

export function clearSentryUser() {
  Sentry.setUser(null);
}

// ── Trip context ──────────────────────────────────────────────────────────────

export function setSentryTripContext(tripId: string, role: MemberRole) {
  Sentry.setContext('trip', { tripId, role });
  Sentry.setTag('trip_id', tripId);
  Sentry.setTag('member_role', role);
}

export function clearSentryTripContext() {
  Sentry.setContext('trip', null);
  Sentry.setTag('trip_id', '');
  Sentry.setTag('member_role', '');
}

// ── Manual breadcrumbs ────────────────────────────────────────────────────────

export function addSentryBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, unknown>,
) {
  Sentry.addBreadcrumb({ category, message, data, level: 'info' });
}
