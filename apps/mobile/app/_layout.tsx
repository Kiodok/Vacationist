import '../global.css';
import * as Sentry from '@sentry/react-native';
import { initSentry } from '../src/utils/sentry';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Appearance, AppState, Platform, useColorScheme as useRNColorScheme, type AppStateStatus } from 'react-native';
import { useColorScheme as useNWColorScheme } from 'nativewind';
import { checkForUpdate } from '../src/utils/updateChecker';
import { initI18n, I18nProvider, LOCALE_BCP47, onLocaleChange } from '@vacationist/i18n';
import { setDayjsLocale, setDefaultFormatLocale } from '@vacationist/utils';
import { storage } from '../src/utils/mmkvStorage';

try { initSentry(); } catch { /* never let Sentry init abort module evaluation */ }
import { Slot, useGlobalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import Head from 'expo-router/head';
import { WEB_TITLE } from '../src/constants/seo';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { initDayjs } from '@vacationist/utils';
import { GlobalErrorBoundary } from '../src/components/GlobalErrorBoundary';
import { QueryProvider } from '../src/providers/QueryProvider';
import { ToastContainer } from '../src/components/Toast';
import { GlobalStoreRatingSheet } from '../src/features/profile/components/StoreRatingSheet';
import { useAuthInit } from '../src/features/auth/hooks/useAuthInit';
import { useSupabaseAutoRefresh } from '../src/features/auth/hooks/useSupabaseAutoRefresh';
import { installMemoryPressureHandler } from '../src/utils/memoryPressure';
import { useAuthStore } from '../src/stores/authStore';
import { registerForPushNotificationsAsync } from '../src/features/notifications/utils/registerForPushNotifications';
import { registerForWebPushAsync } from '../src/features/notifications/utils/registerForWebPush';
import { usePushNotificationHandler } from '../src/features/notifications/hooks/usePushNotificationHandler';
import { useAppIconQuickAction } from '../src/features/trips/hooks/useAppIconQuickAction';
import { useGlobalOfflinePrefetch } from '../src/features/trips/hooks/useGlobalOfflinePrefetch';
import { useDeviceTimezoneSync } from '../src/features/auth/hooks/useDeviceTimezoneSync';
import { NetworkProvider } from '../src/providers/NetworkProvider';
import { OfflineNotices } from '../src/components/OfflineNotices';
import { ThemeVarsProvider } from '../src/components/ThemeVarsProvider';
import { GestureRoot } from '../src/components/GestureRoot';
import { useThemeStore } from '../src/stores/themeStore';
import { colorScheme as cssColorScheme } from 'react-native-css-interop';
import { syncSystemColorScheme } from '../src/utils/themeSync';
import VercelWebTools from '../src/components/VercelWebTools';
import { ForceUpdateGate } from '../src/components/ForceUpdateGate';
import { OfflineReauthGate } from '../src/features/auth/components/OfflineReauthGate';
import { colors, ThemeProvider, setLiveColors } from '@vacationist/ui';
import type { ResolvedTheme } from '@vacationist/ui';
import { ConsentBanner } from '../src/features/consent/components/ConsentBanner';
import { useConsentPixel } from '../src/features/consent/hooks/useConsentPixel';
import { captureInstallReferrerOnce } from '../src/features/attribution/utils/installReferrer';
import { captureWebAttributionOnce } from '../src/features/consent/utils/webAttribution';
import { extractInviteToken } from '../src/features/auth/utils/extractInviteToken';
import { resolveAuthedJoinRedirect } from '../src/features/auth/utils/resolveAuthedJoinRedirect';
import { consumePostAuthRedirect } from '../src/features/roadmap/utils/postAuthRedirect';
import { useMysteryVisibility } from '../src/features/activities/hooks/useMysteryVisibility';
import { captureCalculatorImportOnce, peekPendingCalculatorImport } from '../src/features/trips/utils/calculatorImport';
import { incrementAppOpenCount } from '../src/utils/appOpenCounter';

// Module-level, not a component effect — must run before AuthGate's redirect effect can send
// an unauthenticated visitor to /login and strip rdt_cid/utm_* or ?import=... off the URL.
// No-ops on native.
captureWebAttributionOnce();
captureCalculatorImportOnce();

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

// Create the Android notification channel at module load — before any auth or
// notification could arrive. Android auto-creates missing channels with
// IMPORTANCE_DEFAULT (no heads-up banners) if the channel doesn't exist when the
// first FCM message lands. Once a channel is created with lower importance, the
// app cannot upgrade it programmatically. Creating it here guarantees MAX
// importance is set before anything else runs.
if (Platform.OS === 'android') {
  Notifications.setNotificationChannelAsync('default-v2', {
    name: 'Vacationist',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: colors.primary,
    showBadge: true,
    enableVibrate: true,
  }).catch(() => {});
}

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();
// Keep dayjs and formatCurrency in sync on every locale change (initI18n + persistLocale).
onLocaleChange((loc) => {
  setDayjsLocale(loc);
  setDefaultFormatLocale(LOCALE_BCP47[loc] ?? 'en-US');
});
// Web only: app.config.ts's web.output: 'static' prerenders every route (incl. /login,
// /join) at build time in Node, where expo-localization has no navigator to read and
// falls back to 'en' — while the browser resolves the visitor's real locale (device or
// persisted). Calling initI18n synchronously here made the first client render diverge
// from the prerendered HTML, triggering a React hydration-mismatch error (#418/#419,
// Sentry REACT-NATIVE-T/W) that then crashed whatever was mid-flight. i18next itself
// always boots at lng: 'en' (packages/i18n/src/instance.ts), so deferring the real
// detection to the mount effect below keeps web's first render in sync with the
// prerender; the real locale then applies a moment after mount (a brief EN flash for
// non-English visitors, same trade-off every hydration-safe i18n SPA makes).
if (Platform.OS !== 'web') {
  try { initI18n(storage); } catch { /* never let i18n init abort module evaluation */ } // fires the callback above with the startup locale
}
try { initDayjs(); } catch { /* never let dayjs init abort module evaluation */ }

// Synchronously prime the NativeWind color-scheme observable before the first
// render so components mount with the correct CSS variables already resolved.
const _pt = useThemeStore.getState().theme;
const _is: 'light' | 'dark' =
  _pt === 'system'
    ? (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light')
    : _pt === 'colorful'
      ? 'light'
      : _pt;
syncSystemColorScheme(_is);
if (Platform.OS !== 'web' || typeof window !== 'undefined') {
  cssColorScheme.set(_is);
}

// Initialize the live-colors singleton before any component renders so that
// static `colors.*` imports (icon color props etc.) reflect the stored theme.
const _initResolved: ResolvedTheme = _pt === 'colorful' ? 'colorful' : _is;
setLiveColors(_initResolved);

// Keep live colors in sync with subsequent theme changes.
// Zustand subscriptions fire synchronously before React schedules re-renders,
// so _liveColors is always up-to-date when components read colors.* in render.
useThemeStore.subscribe((state) => {
  const t = state.theme;
  const rnScheme = Appearance.getColorScheme() ?? 'light';
  const resolved: ResolvedTheme =
    t === 'colorful' ? 'colorful' :
    t === 'system' ? (rnScheme === 'dark' ? 'dark' : 'light') :
    t as 'dark' | 'light';
  setLiveColors(resolved);
});

function AuthGate() {
  // Keeps AuthGate subscribed to systemColorScheme changes via useState (reliable on
  // all architectures). Re-renders update systemColorScheme, which ThemeVarsProvider
  // in the tab layout reads via useNWColorScheme() to push new CSS variables.
  useNWColorScheme();
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    'Nunito-Regular': require('../assets/fonts/Nunito-Regular.ttf'),
    'Nunito-SemiBold': require('../assets/fonts/Nunito-SemiBold.ttf'),
    'Nunito-Bold': require('../assets/fonts/Nunito-Bold.ttf'),
  });
  const router = useRouter();
  const segments: readonly string[] = useSegments();
  const pathname = usePathname();
  const hasSession = useAuthStore((s) => s.hasSession);
  const isLoading = useAuthStore((s) => s.isLoading);
  const offlineReauthRequired = useAuthStore((s) => s.offlineReauthRequired);
  const user = useAuthStore((s) => s.user);
  const pendingInviteToken = useAuthStore((s) => s.pendingInviteToken);
  const setPendingInviteToken = useAuthStore((s) => s.setPendingInviteToken);
  const setPushToken = useAuthStore((s) => s.setPushToken);
  const userId = user?.id;

  useAuthInit();
  useSupabaseAutoRefresh();
  usePushNotificationHandler();
  // Home-screen quick action doesn't conceptually exist on web (no home screen icon) — the
  // underlying library also ships a safe no-op web stub, but gating here keeps intent explicit.
  useAppIconQuickAction(hasSession && Platform.OS !== 'web');
  // Download every planning/ongoing trip + the global tabs while online, so offline just works.
  useGlobalOfflinePrefetch();
  // Keep users.timezone = the phone's zone, silently (reminders follow the traveller).
  useDeviceTimezoneSync();
  useMysteryVisibility(hasSession ? userId : undefined, user?.timezone);

  // Fire-and-forget, as early as possible so it's ready before any sign-in flow completes.
  // Android + Play Store installs only; no-ops everywhere else. See installReferrer.ts.
  useEffect(() => {
    captureInstallReferrerOnce();
  }, []);

  // Growth Loop batch (v1.41.0), Item 2.3 — once per cold start, drives the guest startup
  // banner's "3rd open" threshold. Ref-guarded so a re-render (e.g. StrictMode double-invoke)
  // never double-counts a single app open.
  const appOpenCounted = useRef(false);
  useEffect(() => {
    if (appOpenCounted.current) return;
    appOpenCounted.current = true;
    incrementAppOpenCount();
  }, []);

  const appState = useRef<AppStateStatus>((AppState.currentState as AppStateStatus | null) ?? 'active');
  const initialUrlHandled = useRef(false);
  // Tracks tokens already sent to join-confirm so the cold-start
  // Linking.getInitialURL() callback below (which resolves asynchronously,
  // after mount) can't push a second time on top of a redirect the segments
  // effect already performed for the same token.
  const handledInviteTokenRef = useRef<string | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appState.current?.match(/inactive|background/) && nextState === 'active') {
        checkForUpdate();
      }
      appState.current = nextState;
    });
    return () => sub.remove();
  }, []);

  // Drop expo-image's bitmap cache on an iOS low-memory warning (v1.37.3).
  useEffect(() => installMemoryPressureHandler(), []);

  // Record every screen transition as a Sentry breadcrumb for crash context.
  useEffect(() => {
    if (pathname) {
      Sentry.addBreadcrumb({ category: 'navigation', message: pathname, level: 'info' });
    }
  }, [pathname]);

  // Register for push notifications once per user session
  useEffect(() => {
    if (!hasSession || !userId) return;

    registerForPushNotificationsAsync().then((token) => {
      setPushToken(token);
    });
    if (Platform.OS === 'web') {
      // Fire-and-forget — no state to store; unregisterWebPushAsync reads the endpoint directly
      // from the service worker at sign-out time (see useSignOut.ts).
      registerForWebPushAsync();
    }
  }, [hasSession, userId, setPushToken]);

  const globalParams = useGlobalSearchParams<{ token?: string | string[] }>();

  useEffect(() => {
    if (isLoading) return;
    // OfflineReauthGate is covering the screen — don't churn navigation
    // underneath it. Its confirm handler sets hasSession, which re-runs this.
    if (offlineReauthRequired) return;

    const inAuth = segments[0] === '(auth)';
    // captcha-redirect is a standalone target for the native CAPTCHA browser
    // fallback (see useCaptchaToken.ts, triggered only from a submit handler
    // — never automatically on mount) — it must never redirect away, even if
    // this browser tab already has a session (Chrome Custom Tabs share cookies
    // with the device's regular browser, so a previously-logged-in session can
    // easily be present here). It has to stay put long enough to redirect the
    // token back to the native app itself.
    //
    // captcha-callback is the deep-link landing point for that same fallback
    // (see captchaBrowserFallback.ts) — it performs its own router.replace to
    // the stored return target once it has recorded the token, and this guard
    // must not race that. This matters most for the guest-upgrade case, where
    // hasSession is already true: without this exemption, the `hasSession &&
    // inAuth` branch below would fire its own competing router.replace(
    // '/(tabs)') and drop the return target before captcha-callback gets to use it.
    const isCaptchaScreen =
      inAuth && (segments[1] === 'captcha-redirect' || segments[1] === 'captcha-callback');
    // Cast avoids stale .expo/types/router.d.ts union error before Metro regenerates typed routes.
    const isRoadmapScreen = (segments[0] as string) === 'roadmap';

    if (isCaptchaScreen || isRoadmapScreen) {
      return;
    }

    // The invite effect below also recovers tokens from another OAuth page load.
    if (hasSession && Platform.OS === 'web' && segments[1] !== 'join') {
      if (pendingInviteToken) return;
      try { if (sessionStorage.getItem('pendingInviteToken')) return; } catch { /* restricted storage */ }
    }
    if (!hasSession && !inAuth) {
      router.replace('/(auth)/login');
    } else if (hasSession) {
      if (inAuth) {
        // An authenticated user landing on the join screen must not lose the
        // invite token to the generic (tabs) redirect — hand it to join-confirm.
        // See resolveAuthedJoinRedirect for why this never gates on
        // handledInviteTokenRef.
        const redirect = resolveAuthedJoinRedirect(segments, globalParams.token);
        if (redirect.pathname === '/trip/join-confirm') {
          handledInviteTokenRef.current = redirect.params.token;
          router.replace(redirect as never);
          return;
        }
        if (Platform.OS === 'web') {
          if (!pendingInviteToken && peekPendingCalculatorImport()) {
            router.replace('/trip/create' as never);
            return;
          }
          const postAuth = consumePostAuthRedirect();
          if (postAuth) {
            router.replace(postAuth as never);
            return;
          }
        }
        router.replace(redirect as never);
      } else if (Platform.OS === 'web') {
        // Web OAuth / Magic Link returns to `/` (segments[0] === '(tabs)'), not
        // `/(auth)`, so consume any pending calculator import or roadmap return target here.
        if (pathname === '/trip/create' || pendingInviteToken) return;
        if (pathname === '/' && peekPendingCalculatorImport()) {
          router.replace('/trip/create' as never);
          return;
        }
        const postAuth = consumePostAuthRedirect();
        if (postAuth) {
          router.replace(postAuth as never);
        }
      }
    }
  }, [hasSession, isLoading, offlineReauthRequired, segments, globalParams.token, pathname, pendingInviteToken, router]);

  // Process invite token saved before OAuth redirect (Zustand or sessionStorage).
  // Waits for `user` to be set — the profile must exist before the RLS-gated
  // redeem_invite_token RPC can insert into trip_members.
  useEffect(() => {
    if (!hasSession || isLoading || !user) return;

    let token = pendingInviteToken;
    if (!token && Platform.OS === 'web') {
      try { token = sessionStorage.getItem('pendingInviteToken'); } catch {}
    }
    if (!token) return;

    setPendingInviteToken(null);
    if (Platform.OS === 'web') {
      try { sessionStorage.removeItem('pendingInviteToken'); } catch {}
    }

    handledInviteTokenRef.current = token;
    router.push({ pathname: '/trip/join-confirm', params: { token } } as never);
  }, [hasSession, isLoading, user, pendingInviteToken, setPendingInviteToken, router]);

  // Cold-start-only safety net for invite deep links when the user is
  // already authenticated. Expo Router's own linking config resolves the
  // `/join` route for BOTH cold starts and warm (backgrounded-app) deep
  // links — see the redirect effect above, which is the sole place that
  // then routes an authenticated `/join` landing to join-confirm. This
  // effect must NOT also subscribe to Linking's 'url' event: Expo Router
  // subscribes to the same event to drive its own navigation, and running a
  // second router.push off the same event race-condition-clobbers Expo
  // Router's own dispatch, which lands back on `/join` — the redirect
  // effect then sees handledInviteTokenRef already set and bounces the user
  // to /(tabs) instead, i.e. the invite link silently does nothing. Expo
  // Router's cold-start URL resolution races a 150ms timeout
  // (getInitialURLWithTimeout in expo-router/build/fork/useLinking.native.js)
  // and can lose the launch URL if the platform is slow, so re-checking it
  // here is still needed — but only once, at mount, never via a listener.
  // Guards on `user` so redeemInviteToken is never called before the profile
  // row exists — new accounts need ensureUserProfile to complete first.
  useEffect(() => {
    if (!hasSession || isLoading || !user) return;
    if (initialUrlHandled.current) return;
    initialUrlHandled.current = true;

    Linking.getInitialURL().then((url) => {
      if (!url) return;
      const token = extractInviteToken(url);
      if (token && token !== handledInviteTokenRef.current) {
        handledInviteTokenRef.current = token;
        router.push({ pathname: '/trip/join-confirm', params: { token } } as never);
      }
    });
  }, [hasSession, isLoading, user, router]);

  useEffect(() => {
    // Web never gates on font-load confirmation: the @font-face rules for the Nunito/Ionicons
    // fonts are injected into the stylesheet synchronously the moment useFonts() runs, well
    // before expo-font's own FontFaceObserver-based confirmation resolves — the browser applies
    // them via the normal CSS cascade as soon as they're available regardless of whether that
    // confirmation ever succeeds. Waiting for it here only adds a wasted delay (observed:
    // fontfaceobserver can burn its full internal timeout on some browser/font combinations,
    // e.g. local dev — see git history for the investigation). Native has no such CSS fallback
    // and genuinely needs fontsLoaded (or a definitive fontError) before rendering text.
    // fontError also unblocks on native: a font failing to load must never leave the app stuck
    // behind the splash screen — text just renders in the system fallback font instead.
    if (!isLoading && (Platform.OS === 'web' || fontsLoaded || fontError)) {
      SplashScreen.hideAsync();
    }
  }, [isLoading, fontsLoaded, fontError]);

  return <Slot />;
}

function ThemeController() {
  const theme = useThemeStore((s) => s.theme);
  // React Native's own hook — reliably updates when OS theme changes (used for 'system' mode)
  const rnScheme = useRNColorScheme();
  const effective: 'light' | 'dark' =
    theme === 'system'
      ? (rnScheme === 'dark' ? 'dark' : 'light')
      : theme === 'colorful'
        ? 'light'
        : theme;

  // useLayoutEffect fires synchronously before the browser paints and — critically —
  // before MutationObserver microtasks flush. This ensures .dark/.colorful is on <html> and
  // the css-interop observable is set to the stored preference before the
  // NativeWind stylesheet injection triggers the MutationObserver, which would
  // otherwise reset the scheme to the system preference on every page load.
  useLayoutEffect(() => {
    syncSystemColorScheme(effective);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', effective === 'dark');
      document.documentElement.classList.toggle('colorful', theme === 'colorful');
      document.documentElement.style.backgroundColor =
        theme === 'colorful' ? '#FDA444' : effective === 'dark' ? '#0F0F0F' : '#FFFFFF';
      document.documentElement.style.colorScheme = effective === 'dark' ? 'dark' : 'light';
    }
    if (Platform.OS !== 'web' || typeof window !== 'undefined') {
      cssColorScheme.set(effective);
    }
  }, [effective, theme]);

  // css-interop's own AppState listener resets systemColorScheme to
  // Appearance.getColorScheme() every time the app comes to foreground.
  // Our listener is registered after css-interop's (component mount happens
  // after module load), so we fire second and reliably override the reset.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        syncSystemColorScheme(effective);
        if (Platform.OS !== 'web' || typeof window !== 'undefined') {
          cssColorScheme.set(effective);
        }
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
          document.documentElement.classList.toggle('colorful', theme === 'colorful');
          document.documentElement.style.colorScheme = effective === 'dark' ? 'dark' : 'light';
        }
      }
    });
    return () => sub.remove();
  }, [effective, theme]);

  // 'light' = light-coloured icons (for dark backgrounds); 'dark' = dark icons (for light).
  return <StatusBar style={effective === 'dark' ? 'light' : 'dark'} />;
}

function RootLayoutInner() {
  const theme = useThemeStore((s) => s.theme);
  const rnScheme = useRNColorScheme();
  const resolvedTheme: ResolvedTheme =
    theme === 'colorful'
      ? 'colorful'
      : theme === 'system'
        ? (rnScheme === 'dark' ? 'dark' : 'light')
        : theme;

  // Web only — see the module-scope comment near the top of this file: the real locale
  // detection/application is deferred here, after hydration, instead of running
  // synchronously at module scope (which diverges from the build-time prerender).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    try { initI18n(storage); } catch { /* never let i18n init abort rendering */ }
  }, []);

  // web.vacationist.app only — loads the Reddit Pixel once consent is (or becomes) granted.
  // No-ops on native.
  useConsentPixel();

  return (
    <ThemeProvider value={resolvedTheme}>
      {/* Populates Expo Router's own Helmet-managed <title data-rh="true"> tag,
          which the web export otherwise leaves empty ahead of +html.tsx's static
          <title> — an empty first <title> in source order reads as "missing" to
          simplistic crawlers even though a real one follows it. */}
      <Head>
        <title>{WEB_TITLE}</title>
      </Head>
      <ThemeController />
      <ThemeVarsProvider>
        <OfflineNotices />
        <ForceUpdateGate />
        <OfflineReauthGate />
        <AuthGate />
        <ToastContainer />
        <GlobalStoreRatingSheet />
        <VercelWebTools />
        <ConsentBanner />
      </ThemeVarsProvider>
    </ThemeProvider>
  );
}

function RootLayout() {
  return (
    <GlobalErrorBoundary>
      <GestureRoot>
        <I18nProvider>
          <NetworkProvider>
            <QueryProvider>
              <RootLayoutInner />
            </QueryProvider>
          </NetworkProvider>
        </I18nProvider>
      </GestureRoot>
    </GlobalErrorBoundary>
  );
}

export default Sentry.wrap(RootLayout);
