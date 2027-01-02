# Apple App Store Connect — App Privacy Reference

**Purpose:** the exact, audited answer set for **App Store Connect → Vacationist (`id6800049398`) → App Privacy**, parallel to [play_data_safety.md](file:///f:/Expo%20Projects/Vacationist/engineering/play_data_safety.md). Maintained whenever a feature adds or removes an iOS data flow. Written 2027-01-02 against `v1.43.4`.

## Method

Every entry below was traced directly to `apps/mobile`, `packages/api`, `packages/utils`, and `apps/mobile/app.config.ts` on iOS (`Platform.OS === 'ios'`).

## Data flows in the iOS bundle

| # | Flow | Wired at | Data | Used to track you? | Linked to identity? |
|---|------|----------|------|------|------|
| 1 | Supabase (backend/auth/storage) | `packages/api/src/client.ts` | Name, email, avatar, trip/activity/expense/shopping content, encrypted travel document fields (AES-256), IP at network level | No | Yes |
| 2 | Sign in with Apple / Google Sign-In | `useAppleSignIn.ts`, `useGoogleSignIn.ts` | OAuth ID token, email, name (if shared by provider) | No | Yes |
| 3 | Sentry | `apps/mobile/src/utils/sentry.ts`, `@sentry/react-native/expo` | Crash logs, stack traces, redacted breadcrumbs, session replay (`maskAllText: true`, `maskAllImages: true`, 10% session / 20% error; confirmed 2027-01-02), screenshots on error (stripped on `MemberDocumentsSheet`), user ID, trip ID/role tags, device/app version, locale | No | Yes (user ID attached when signed in) |
| 4 | Expo push + APNs | `registerForPushNotifications.ts`, `packages/api/src/pushTokens.ts` | Device-specific push token | No | Yes |
| 5 | Cloudflare Turnstile | `TurnstileWidget.tsx`, `captchaBrowserFallback.ts` | IP address, browser/device challenge signals during login/signup/join | No | No (fraud/security check) |
| 6 | Uploaded receipts, tickets, and activity documents | `expenses/`, `transfer/`, `activities/`, Supabase Storage | User-selected PDFs/images, RLS-scoped to trip members (creator-only for unrevealed mystery activities) | No | Yes |
| 7 | Smart Link Previews | `supabase/functions/fetch-link-preview` | User-submitted `https://` URL fetched server-side for Open Graph metadata (SSRF-hardened, no user PII sent) | No | No |

## NOT present in the iOS bundle (do NOT declare these)

- **Reddit Conversions API (`attribution-capi`) / Play Install Referrer:** Hard-gated out on iOS (`if (Platform.OS === 'ios') return;` in `apps/mobile/src/features/consent/utils/trackSignUp.ts`). No IDFA, no ATT prompt (`NSUserTrackingUsageDescription`), no advertising tracking.
- **Reddit Pixel (`webPixel.ts`) & Google Analytics:** Web-only (`Platform.OS === 'web'`).
- **Vercel Analytics / Speed Insights:** Web-only (`VercelWebTools.web.tsx`).
- **Android Restore Credentials (`expo-restore-credentials`):** Android-only native module.
- **First-party `analytics_events` (`trackFeatureEvent`):** Web-only.

## App Store Connect Click-by-Click Answers

Open **App Store Connect → Apps → Vacationist → General → App Privacy**.

1. **Privacy Policy URL:** `https://vacationist.app/privacy-policy.html`
2. **User Privacy Choices URL (optional):** leave blank (or `https://vacationist.app/delete-account.html`)
3. **"Do you or your third-party partners collect data from this app?"** → **Yes**
4. Select **only** these data types (every single one: **Used for Tracking? → NO**):

| Apple Data Type | Category | Linked to User? | Purposes |
|---|---|---|---|
| **Name** | Contact Info | **Yes** | App Functionality |
| **Email Address** | Contact Info | **Yes** | App Functionality |
| **User ID** | Identifiers | **Yes** | App Functionality, Analytics (Sentry diagnostics) |
| **Device ID** | Identifiers | **Yes** | App Functionality (push notifications) |
| **Photos or Videos** | User Content | **Yes** | App Functionality (avatar, uploaded receipts/tickets) |
| **Other User Content** | User Content | **Yes** | App Functionality (trips, activities, expenses, notes, chat) |
| **Sensitive Info** | Sensitive Info | **Yes** | App Functionality (optional encrypted passport/ID fields) |
| **Crash Data** | Diagnostics | **Yes** | App Functionality |
| **Other Diagnostic Data** | Diagnostics | **Yes** | App Functionality (Sentry breadcrumbs/replays, Turnstile security check) |

> **Important:** In **Data Used to Track You**, make sure **NO** items are selected. Vacationist does not track users across third-party apps/websites on iOS and does not require App Tracking Transparency (ATT).

5. Click **Save**, then **Publish** in the top-right corner of the App Privacy screen.
6. Verify under **App Information → App Store** that Account Deletion is available in-app (**Profile → Delete Account**) and online at `https://vacationist.app/delete-account.html`.
