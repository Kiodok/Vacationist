# Vacationist – Software Engineering Guide

# Purpose of This Document

This document defines the technical architecture, development strategy, project structure, product logic, and engineering standards for building Vacationist V1.

The guide is specifically designed to:
- build the product collaboratively with an AI engineering assistant (Gemini / Antigravity)
- ship a stable and production-ready MVP
- control technical complexity early
- allow future scalability
- avoid overengineering

---

# 1. Product Definition

## Product Name
Vacationist

---

## Product Description

Vacationist is a mobile-first collaborative planning platform for groups.

The core use case is travel planning, but the app is deliberately generic enough to serve any group coordination need:

**Primary use case — Vacation trips:**
- Plan trips together
- Compare accommodations
- Organize activities
- Split expenses
- Create day plans
- Manage shared calendars
- Organize shopping lists and recipes

**Alternative use cases (same feature set, different context):**
- **Shared apartment (WG) management:** Household shopping lists, shared expenses (rent, utilities, groceries), chore planning
- **Bar & dinner nights:** Expense splitting among friends after an evening out, activity voting ("where do we go next?")
- **Hobby group coordination:** Regular meetups (board game nights, BBQ evenings, sports), shared costs, attendance planning
- **Day trips & weekend excursions:** Shorter non-vacation outings that don't justify a full travel app but need coordination
- **Personal event calendar:** Using a trip as a personal planning board for any bounded time-period event

This breadth of use cases is a deliberate product positioning choice — do not restrict the UI to travel-only language. Use neutral terms like "event", "group", and "plan" alongside travel-specific terms where appropriate.

Vacationist is:
- NOT a booking platform
- NOT a maps application
- NOT a messenger
- NOT a social network
- NOT a payment platform

Instead, it is:

> The collaborative operating system for groups — whether they're crossing continents or splitting a dinner bill.

---

## Primary Users

Vacationist is designed for:

- **Age range:** Mid 20s to late 30s
- **Profile:** Young professionals and friend groups who travel together, share apartments, or coordinate regular social activities
- **Behavior:** Mobile-native, comfortable with collaborative apps, expect fast and intuitive UX
- **Pain points:** Coordination chaos in WhatsApp groups, scattered spreadsheets, back-and-forth decision making, Splitwise for expenses + a separate notes app + a group chat = too many tools
- **Context of use:** Primarily used while planning from home, also referenced during the event itself

**User segments by use case:**
- **Travel organizer:** Plans 2–5 trips/year, coordinates groups of 4–12 people, high engagement
- **Social coordinator:** Organizes recurring group events (monthly BBQ, weekly sports), lower intensity but year-round usage
- **WG resident:** Lives with 2–4 people, uses the app for shared household finances and shopping — high retention, daily low-intensity use

This demographic expects:
- Clean, modern UI (not enterprise-like)
- Low friction interactions
- Fast feedback
- Collaborative features that feel natural, not forced

---

# 1b. Monetization Model & Business Rules

## Tiers

| | Free | Pro |
|---|---|---|
| Price | Free | €2.99/mo or €24.99/yr |
| Trip-days/year | 15 (resets 1 Jan) | Unlimited |
| Max trip duration | 14 days | Unlimited |
| Date shift limit | ±7 days from original start | Unlimited |
| Members per trip | 4 (organizer + 3) | Unlimited (no enforced cap) |
| Expenses tab | Locked | ✓ |
| Prework tab | Locked | ✓ |
| Flights (Transfers) | Locked | ✓ |
| Vehicles & Rentals | Max 1 vehicle OR 1 rental per trip | Unlimited |

## Trip-Day Quota

Each organizer has a free annual allowance:
- **Free allowance:** 15 days per calendar year, lazily reset when `annual_days_year != current_year`
- **Gate formula:** `check_and_consume_trip_days(days_needed)` — deducts from free allowance; returns FALSE if insufficient (caller opens PaywallSheet)

Day consumption is **permanent**:
- Soft-deleting or archiving a trip does NOT return days
- Shortening a trip's dates does NOT return days
- Extending a trip consumes the additional days

## Free Trip Constraints

Fields stored on the `trips` table and enforced at the application layer:
- `created_with_pro BOOLEAN` — TRUE if organizer held active Pro at creation time
- `original_start_date DATE` — set at creation, never mutated; enforces the ±7 day shift rule
- `max_members INT` — 4 for free trips, NULL for Pro trips

The ±7 day shift rule and 14-day duration cap are enforced in the `updateTrip` service and the edit form. They are NOT enforced by RLS — this is an application-layer soft limit.

## Pro Expiry Behaviour

When Pro expires:
- Pro-created trips become inaccessible ("Get Pro to unlock"). Data is preserved in full and restored on reactivation.
- All free trips (`created_with_pro = FALSE`) remain accessible — unaffected by Pro expiry. Only Pro-created trips (`created_with_pro = TRUE`) become inaccessible.
- Locked features (expenses, prework, extra flights/vehicles/rentals) are hidden client-side — not deleted from the database.
- **No data is ever deleted on Pro expiry.**

## Anti-Gaming Design

The trip-day model defeats common workarounds:
- **Delete + recreate:** days consumed at creation, not freed on deletion
- **Edit dates for a new trip:** extending dates costs more days from the annual quota; shortening returns nothing
- **Hard 14-day cap on free trips:** regardless of remaining annual quota, a single free trip cannot exceed 14 days
- **±7 day shift limit:** a free trip's start date cannot move more than ±7 days from its original value

## Payment Stack

RevenueCat (`react-native-purchases`) wraps Google Play Billing. RevenueCat webhooks update Supabase when subscription status changes. RevenueCat SDK is the real-time source of truth for `isPro` in the UI; the `is_pro` DB column is the server-side record updated by the webhook.

## Rules for Engineers

1. Never add `is_pro` checks to RLS policies — all gating is at the application layer
2. Never delete data when Pro expires — hide it, never destroy it
3. `PURCHASE_CANCELLED` from RevenueCat must be swallowed silently — no toast
4. Never block a participant from joining based on the organizer's Pro status — `max_members` is the only join gate, set at trip creation

---

# 2. Technical Stack

## Frontend
- React Native
- Expo
- TypeScript
- NativeWind
- Expo Router
- Zustand
- TanStack Query
- React Hook Form
- Zod

---

## Backend
- Supabase
- PostgreSQL
- Supabase Auth
- Supabase Realtime
- Supabase Storage
- Edge Functions (optional)

---

## Hosting
- Vercel (Web)
- Expo EAS
- Supabase Cloud

---

## APIs
- No heavy third-party API integrations in V1
- Only deep links and external URL redirects

---

## Push Notifications
- Expo Notifications

---

## Analytics (Optional)
- PostHog

---

## Design Foundation

Vacationist uses NativeWind as its styling engine, built on top of a clearly defined design token system.

### Color Palette

```txt
Background:       #0F0F0F   (Deep Black – primary app background)
Surface:          #1A1A1A   (Slightly lighter – cards, sheets, panels)
Surface Elevated: #242424   (Modals, dropdowns, elevated elements)
Border:           #2E2E2E   (Subtle separators)
Primary:          #6C63FF   (Violet – main interactive color)
Primary Light:    #8A84FF   (Hover states, soft accents)
Primary Muted:    #6C63FF1A (10% opacity – backgrounds of badges, chips)
Success:          #3ECF8E   (Confirm, settled expenses, completed)
Warning:          #F5A623   (Pending, reminders)
Danger:           #FF5C5C   (Destructive actions, errors)
Text Primary:     #F2F2F2   (Main readable text)
Text Secondary:   #A0A0A0   (Supporting labels, metadata)
Text Muted:       #5C5C5C   (Disabled, placeholder)
```

### Typography

```txt
Font Family:     System default – SF Pro (iOS) / Roboto (Android)
Heading XL:      28px / Bold / Text Primary
Heading L:       22px / SemiBold / Text Primary
Heading M:       18px / SemiBold / Text Primary
Body:            15px / Regular / Text Primary
Body Small:      13px / Regular / Text Secondary
Label:           12px / Medium / Text Muted (uppercase, spaced)
```

### Spacing Scale

```txt
xs:   4px
sm:   8px
md:   16px
lg:   24px
xl:   32px
2xl:  48px
3xl:  64px
```

### Border Radius

```txt
sm:   6px   (inputs, chips)
md:   12px  (cards, list items)
lg:   20px  (bottom sheets, modals)
full: 9999px (avatar, pill badges)
```

### NativeWind Token Mapping

All design tokens must be registered in `tailwind.config.js` as custom theme extensions. Colors should be referenced as `bg-surface`, `text-primary`, `border-border`, etc. Never use raw hex codes inside component files.

---

## Zustand vs TanStack Query – Clear Boundary

This boundary is strict and must never be mixed.

### TanStack Query handles:
- All server-sourced data (trips, activities, accommodations, expenses, votes, shopping lists, members)
- Fetching, caching, refetching, background updates
- Optimistic updates for mutations
- Pagination

### Zustand handles:
- Authenticated user session (id, name, avatar, role in current trip)
- UI-only state: active tab, bottom sheet open/closed, selected trip context
- Theme preference
- Transient notification state (e.g., toast queue)

### Rules:
- Never store server data in Zustand
- Never fetch from the database inside a Zustand action
- If a piece of state needs to be refetched or cached, it belongs in TanStack Query
- Zustand state should be resettable on logout

---

## Date Handling Strategy

All date and time logic must use **`dayjs`** with the following plugins:

```txt
dayjs/plugin/utc
dayjs/plugin/timezone
dayjs/plugin/duration
dayjs/plugin/relativeTime
dayjs/plugin/localizedFormat
```

### Rules:
- **User-entered times are floating wall-clock values, not instants** (v1.39.0 — see "Floating wall-clock times" below). Activity/accommodation dates and times, and flight / public-transport / rental timestamps, are stored as the literal digits the organizer typed; there is no timezone conversion on write or on read.
- Date-only columns (`start_date`, `activity_date`, …) are parsed with `dayjs.utc()` and formatted without conversion. Never `dayjs.tz(dateString, zone)` — a named-zone lookup is unreliable on Hermes (see the `hermes-intl-timezone-gap` skill).
- Genuine instants (`created_at`, `updated_at`, notification times) are UTC timestamps and are displayed in the device's own timezone.
- "Now" comparisons (is this activity ongoing / completed / today?) read the **device clock as wall-clock digits** — `packages/utils/src/activityStatus.ts`, `formatCalendarDayHeader`, `findTodayOrNextDate`.
- `dayjs` must be initialized once globally in the app entrypoint with all required plugins

---

# 3. Core Architecture Principles

# MOST IMPORTANT RULE

Vacationist must NOT become an overengineered system.

The biggest risks are:
- too many features
- too many dependencies
- excessive realtime processing
- chaotic data structures

Therefore:

## Architecture Principles

### 1. Mobile-First
Every feature and workflow should be designed for smartphones first.

---

### 2. Simplicity Over Cleverness
Avoid unnecessarily clever architecture.

---

### 3. Feature Modularity
Each feature should contain:
- its own components
- hooks
- services
- types
- database queries

---

### 4. Backend-Light
Supabase should handle:
- authentication
- realtime
- database
- storage

Do not build complex backend infrastructure for V1.

---

### 5. No Microservices
A modular monorepo structure is sufficient.

---

### 6. Database-First Thinking
Vacationist is highly relational.

The data model determines whether the app stays maintainable or becomes chaotic.

---

### 7. Error Handling, Network Resilience & Offline Mode

Vacationist is **offline-first** (foundation June 2026; durability overhaul Phase 19 / v1.37.0). The app must stay fully responsive without a connection for **at least a week**: cached data renders, queued changes apply optimistically and sync on reconnect, no button or screen may ever hang on a network call, and **the login screen must never appear while valid credentials are on disk**.

#### Offline Foundation

- TanStack Query runs with `networkMode: 'offlineFirst'` for queries and mutations (`apps/mobile/src/utils/queryClient.ts`). Defaults: `retry: 2` (queries) / `retry: 3` (mutations), `staleTime: 30s`, `gcTime: 24h`. **`gcTime` (in-memory retention) is deliberately shorter than the persister's `maxAge: 30d` (disk)** — offline survival is backed by the disk blob, which is re-hydrated in full on every launch and re-activated when a screen mounts, so a long in-memory `gcTime` buys no offline benefit and only lets the cache grow unbounded over a long foreground session (v1.37.3, was 30d). Don't re-raise it to "match" `maxAge`.
- The query cache is persisted to MMKV via `PersistQueryClientProvider` (`apps/mobile/src/providers/QueryProvider.tsx`, `maxAge: 30d`, `buster` = the app version from `expo-constants` so a shape-changing build auto-discards the old blob). `travelDocuments` is excluded from persistence (sensitive); optimistic-ID list entries are stripped on serialize. The persister is **synchronous** (`createSyncStoragePersister`) — `serialize` deep-copies + `JSON.stringify`s the whole cache on the JS thread — so its `throttleTime` is set to **4s** (was the 1s default) to keep that off the critical path.
- **The offline mutation queue is persisted separately** in MMKV `MUTATION_QUEUE_v1` (`apps/mobile/src/utils/mutationQueue.ts`), NOT inside the query-cache blob — a query-cache eviction used to silently drop every queued write. The queue is valid until it drains (14-day safety cap). `PersistQueryClientProvider` sets `shouldDehydrateMutation: () => false`.
- `NetworkProvider` feeds a single NetInfo subscription into both `useNetworkStatus()` and TanStack's `onlineManager`. On an **offline→online edge** it fires `refreshSessionQuietly()` + `reconnectRealtime()` + `resumePausedMutations()` + `invalidateQueries()` (debounced 1s).
- The Supabase client (`packages/api/src/client.ts`) wraps `fetch` with a hard timeout: **15 s** default, **60 s** for `/storage/v1/` uploads.

#### CRITICAL — Offline Session Durability (Phase 19)

- `jwt_expiry = 3600`, so the access token expires within an hour of going offline. `supabase.auth.getSession()` then does a network refresh that fails and returns `null` — **this is not "signed out"**, the refresh token stays valid. The `getSession()` wrapper returns `null` instead of throwing; `useAuthInit` trusts the stored session for a **7-day** window (`authSnapshot.ts`), then shows `<OfflineReauthGate>` (biometric / device-PIN to extend) — never the login screen.
- Every `packages/api` write helper reads identity via **`getUserIdOfflineSafe()`** (`packages/api/src/session.ts`), never `if (!session?.user) throw new Error('Not authenticated')` — the old pattern threw a non-network error that bypassed the offline queue.
- `useAuthInit`'s `SIGNED_OUT` handler only clears state when `readStoredSession()` is genuinely `null`; it must never wipe the MMKV `userCache` on a transient refresh failure (that cache is the offline profile fallback).
- Every `PERSISTED_MUTATION_KEYS` entry needs a matching `setMutationDefaults` registration — `persistedMutationKeys.test.ts` enforces it.
- **Keychain accessibility (iOS), v1.37.2.** The auth Keychain items are written with `SECURE_STORE_OPTIONS` = `AFTER_FIRST_UNLOCK` (`packages/api/src/storage.ts`), **never** expo-secure-store's default `WHEN_UNLOCKED` — the default throws `errSecInteractionNotAllowed` ("User interaction is not allowed") when auth-js's auto-refresh ticker touches the Keychain on a backgrounded, locked device (Sentry `REACT-NATIVE-M`). The storage adapter never throws and serves a last-known-good value on a failed read. **A failed Keychain read is not a sign-out** — `readStoredSessionResult()` returns `{ session: null, storageUnavailable: true }` and every consumer (`offlineWindowState`, `useAuthInit` boot + `SIGNED_OUT` handler) keeps the app open. The auto-refresh ticker is gated on app foreground via `useSupabaseAutoRefresh` (`AppState`-driven `startAutoRefresh`/`stopAutoRefresh`). Installed users are re-keyed once by `keychainAccessibilityMigration.ts` (delete + re-add — `setItemAsync` on an existing key does NOT re-apply `kSecAttrAccessible`).

#### CRITICAL — Paused-Mutation Semantics

With `offlineFirst`, a mutation that fails while offline is **paused**, not errored: `isPending` stays `true` until reconnect and `onError` never fires. Treating "paused" as "in flight" is what freezes the UI offline. Therefore:

1. **Never bind UI busy-state to raw `isPending`.** Use `isMutationBusy(mutation)` from `apps/mobile/src/utils/mutationStatus.ts` (`isPending && !isPaused`) for every `isPending` / `disabled` prop.
2. **Close sheets/modals BEFORE calling `mutate()`**, never in an inline `onSuccess` callback — a paused mutation would leave the sheet open forever. Allowed exceptions (server outcome genuinely gates the next UI state): `NudgeSheet`, document-access request (trip settings), `CopyPackingListSheet`. New code needs Tech Lead sign-off to add an exception.
3. **Never drive loading UI from `isFetching` or `isRefetching`** — a paused query keeps `isFetching: true` forever. Use `getQueryDisplayState(query)` from `apps/mobile/src/hooks/useOfflineAwareQuery.ts`:
   - `showSkeleton` — genuine initial load (`isPending && fetchStatus === 'fetching'`)
   - `showOfflineEmpty` — no cached data while offline → render `<OfflineEmptyState onRetry={refetch} />` (`apps/mobile/src/components/OfflineEmptyState.tsx`)
   - `refreshing` — drives `RefreshControl`; never `true` while paused

#### Persisted Mutation Workflow (required for every new mutation)

Offline-queued mutations survive an app kill and replay on reconnect only if registered. For each new mutation, in this order:

1. **Variables type** in `packages/types/src/schemas.ts` — self-contained `*Variables` object carrying everything needed for replay (`tripId` etc. in the variables, NEVER captured from a hook closure; the persisted payload has no closure).
2. **Hook** (`features/<feature>/hooks/`) — `mutationKey: ['<key>']` (or `['<key>', tripId]`; defaults partial-match on the first element), `onMutate` optimistic cache update + `onError` rollback with error toast. No `onSuccess` in the hook — a hook-level `onSuccess` would override the default and break replay behavior.
3. **Defaults** in `apps/mobile/src/utils/mutationDefaults.ts` — `mutationFn` + `onSuccess` (invalidation + success toast). This is what replays after a cold start, when the hook's closure no longer exists.
4. **Register the key** in `PERSISTED_MUTATION_KEYS` (`apps/mobile/src/utils/queryClient.ts`).

Reference implementations: `useActivities.ts` (update/delete/voting), `useNotes.ts` (optimistic create with `createOptimisticId()`).

5. **Make it visible after a restart (v1.39.0).** The queue survives a kill but the optimistic rows it produced do not (`stripOptimisticRows` removes them before the cache is written, and `onMutate` lives in a hook that doesn't exist at boot). If the mutation's absence would be user-visible, move its cache patch into a **pure helper** in `features/<feature>/utils/` (shared by the hook's `onMutate` and the rehydrator), then register it in `REHYDRATORS` in `apps/mobile/src/utils/optimisticRehydrate.ts`. Rehydrators must be idempotent, must only patch a cache that is already loaded (never fabricate a partial list), and are registered only for keys that are in `PERSISTED_MUTATION_KEYS` (test-enforced). Registered today: `createShoppingItem`, `updateShoppingItem`, `updateShoppingItemGlobal`, `deleteShoppingItem`, `createExpense`. **If one item is readable through two query keys** (a shopping item is in both `['shopping-lists', id, 'items']` and `['trips', id, 'all-shopping-items']`), the helper must write both.

**Deliberately NOT persisted** (immediate feedback + generic "could not be saved" warning toast from the mutation-cache subscriber, **which also drops the paused mutation from the cache** so it can never fire on reconnect and duplicate a manual retry): travel documents (sensitive, cache-excluded), profile update, invites/members (security-sensitive), `sendNudge` (stale push on replay), `copyPackingList`, prework preferences, recipe/ingredient sync flows, transfer passenger assignment (set-replace → silent overwrite on stale replay). Do not add these to `PERSISTED_MUTATION_KEYS`.

6. **Creates mint their own id (v1.39.0 round 2).** A row created offline must be addressable *before* it syncs — an item added to a list created offline, an edit queued behind a create. So a `create*` mutation takes a **client-generated UUID** in its variables (`id: createClientId()` from `utils/optimisticId.ts`, passed by the *call site*), the API sends it as the row's primary key (`insert({ id, … })` / an RPC `p_id`), and the optimistic row uses it too — the optimistic row, the persisted queue entry and the server row are one identity, and nothing is ever re-keyed. The insert must be **idempotent** (a duplicate-key on replay resolves to the existing row; `create_expense_with_splits` returns the existing id) because replay is at-least-once. Because the id is a real UUID, "is it still pending?" is no longer readable off the id — use `useIsCreatePending(mutationKey, id)`. Done for `createShoppingList`, `createShoppingItem`, `createExpense`; the other creates still use `createOptimisticId()` placeholders.
7. **Order dependent writes with a `scope`.** `mutationDefaults.ts` gives each family a TanStack `scope` (`'shopping'`, `'expenses'`): scoped mutations run one after another in queued order, so a create and the edit/delete queued behind it cannot race on replay. Scope per *family*, never one global scope — a single hung request would otherwise hold up every queued write.
8. **A queued write that fails for good is never dropped (v1.39.0 round 2).** `utils/queuedFailure.ts` (called from the `queryClient.ts` mutation-cache subscriber, for mutations that were queued offline or hydrated from the queue): a session error (`isAuthError`) refreshes the session and retries once; anything else is parked in `FAILED_MUTATIONS_v1` (`utils/failedMutations.ts`), the user gets one toast, and Profile → *Couldn't sync* (`FailedSyncSection`) offers Retry / Discard. Mutations that fail while the user is online and watching are unaffected — the hook's own `onError` toast covers those.

#### Offline caching is proactive (v1.39.0 round 2)

Nothing may depend on a screen having been opened online. `useGlobalOfflinePrefetch` (root layout) downloads, after sign-in / on reconnect / on foreground (throttled 5 min): Trips list, global Calendar (+ votes), Analytics, notifications, FX rates, then every **planning or ongoing** trip in full (`utils/offlinePrefetch.ts` `prefetchTripData`: header, role, tab flags, every tab's list, votes, each shopping list's items) — one trip at a time, 4 requests in flight, aborting when offline. Completed/archived trips are cached when opened (`useTripOfflinePrefetch`). Query keys in `offlinePrefetch.ts` **must match the screen hooks exactly** (e.g. `['global-calendar-activities', sortedTripIds]`) or the offline screen renders its empty state. Keep it bounded — the v1.37.3 memory work (`gcTime` 24 h, persister `throttleTime` 4 s) depends on it.

#### Offline & Sync Feedback (v1.39.0 — replaced the permanent bottom bar)

Users expect offline changes to persist and sync on their own, so the app stays quiet except at two moments. There is **no change counter anywhere**, and nothing shifts the tab bar.
- `apps/mobile/src/components/OfflineNotices.tsx` (renders nothing; mounted in `app/_layout.tsx`): a one-time "You are offline. Your changes will sync automatically…" toast when the **first resolved** connectivity status is offline (going offline mid-session doesn't toast, so a flapping connection can't spam), and an "All changes synced" toast when a reconnect that had queued work has drained.
- `apps/mobile/src/components/OfflineIndicator.tsx`: a small cloud-off chip in the Trips-tab and trip-screen headers — the only persistent signal. Sits on a `surface` chip, not a `warning`-tinted icon (warning amber has almost no contrast on the colorful theme's orange).
- `addToast(type, message, { durationMs })` lets a non-critical warning self-dismiss (only `success` did before).
- Reconnect/boot replay goes through `apps/mobile/src/utils/replayQueue.ts` — refresh session → `resumePausedMutations()` → `invalidateQueries()`, in that order, with a bounded wait on the refresh.

All strings live under `offline.*` in `packages/i18n` (`en` + `de`).

#### Global Error Boundary

Every top-level screen must be wrapped in a React Error Boundary. Uncaught render errors must show a friendly fallback screen, never a blank or crashed view.

#### Network Request Failures

Every TanStack Query operation must define:
- `retry: 2` (automatic retry for transient failures)
- `onError` handler per mutation that shows a dismissible toast notification (for persisted mutations this fires only for real server errors after reconnect — offline pauses are not errors)

#### Supabase Realtime Disconnection

See Section 8 for reconnection logic specific to Supabase Realtime channels.

#### User-Facing Error Messages

- Never expose raw error messages or stack traces to the user
- Define a global error mapping utility that translates Supabase and network errors into human-readable strings
- Always provide a recovery action where possible (retry, go back, refresh)

---

# 4. Project Structure

## Recommended Monorepo Structure

```txt
/apps
  /mobile
  /web

/packages
  /ui
  /types
  /utils
  /api

/supabase
  /migrations
  /functions

/docs
```

---

## Package Definitions

### `/packages/ui`
Shared design system components built with NativeWind: `Button`, `Input`, `Skeleton`, `EmptyState`, `LoadingScreen`, `FloatingActionButton`, `GoogleSignInButton`, `ThemedIcon`, `RichText`, `PersistentScrollView`, plus the theme tokens/hooks (`colors`, `useThemeColors`, `useResolvedTheme`).

Bottom sheets are **not** in `packages/ui` — each sheet is its own `apps/mobile` feature component that renders a React Native `<Modal>` and wraps its panel in `<SwipeToDismiss>` (`apps/mobile/src/components/SwipeToDismiss.tsx`). See §18 Bottom Sheets.

### `/packages/types`
All shared TypeScript types and Zod schemas. These types are generated from or aligned with the Supabase database schema. This package is the single source of truth for data shape across frontend features.

### `/packages/utils`
Pure utility functions: date formatting, currency formatting, string helpers, URL validation, invite token generation.

### `/packages/api`
The Supabase client layer. Responsibilities:
- Initializes and exports the typed Supabase client using `@supabase/supabase-js` with full TypeScript types generated from the database schema
- Contains all raw Supabase query functions, organized by domain (e.g., `tripQueries.ts`, `activityQueries.ts`)
- Does NOT contain TanStack Query hooks — those live in the feature folders
- Does NOT contain business logic — only data access
- Is the only place in the codebase that imports and uses the Supabase client directly

This strict isolation ensures that the Supabase client is never scattered across the codebase and is always replaceable.

---

## Mobile App Structure

```txt
/src
  /app
  /components
  /features
  /hooks
  /services
  /stores
  /types
  /utils
  /constants
```

---

## Feature Structure

```txt
/features
  /trips
  /activities
  /accommodations
  /prework
  /expenses
  /calendar
  /shopping
  /recipes
  /notifications
  /auth
```

Each feature should contain:

```txt
/components
/hooks
/services
/types
/screens
/utils
```

---

# 5. Database Architecture

# IMPORTANT

Vacationist must be designed around PostgreSQL.

Not frontend-first.

---

## Soft Delete Strategy

The following tables use `deleted_at TIMESTAMPTZ DEFAULT NULL` instead of hard deletes:
- `trips`
- `activities`
- `accommodations`
- `shopping_items`

All queries on these tables must filter `WHERE deleted_at IS NULL` unless explicitly querying history.

`expenses` is the exception: it uses `archived_at TIMESTAMPTZ DEFAULT NULL` (see the `expenses` table below), not `deleted_at` — filter `WHERE archived_at IS NULL` instead.

Tables that do NOT use soft deletes (rows are fully removed):
- `trip_members` (leaving a trip is a clean removal)
- `votes` (re-voting replaces the previous row via upsert)
- `tour_activities` (relational join table)
- `recipe_ingredients` (tightly coupled to recipe lifecycle)

---

## Core Entities

### users

```sql
id              UUID PRIMARY KEY
name            TEXT NOT NULL
email           TEXT UNIQUE
avatar_url      TEXT
locale          TEXT DEFAULT 'de-DE'
timezone        TEXT DEFAULT 'Europe/Berlin'
is_guest        BOOLEAN DEFAULT FALSE
created_at      TIMESTAMPTZ DEFAULT NOW()
```

---

### trips

```sql
id              UUID PRIMARY KEY
title           TEXT NOT NULL
description     TEXT
start_date      DATE NOT NULL
end_date        DATE NOT NULL
budget_per_person NUMERIC(10,2)
base_currency   TEXT DEFAULT 'EUR' CHECK (base_currency IN ('EUR', 'CHF', 'USD'))
timezone        TEXT DEFAULT 'Europe/Berlin'
status          TEXT DEFAULT 'planning' CHECK (status IN ('planning', 'active', 'completed', 'archived'))
created_by      UUID REFERENCES users(id)
created_at      TIMESTAMPTZ DEFAULT NOW()
deleted_at      TIMESTAMPTZ DEFAULT NULL
```

Status values:
- `planning` – trip is being organized, not yet started
- `active` – trip is currently happening
- `completed` – trip has ended, data is read-only
- `archived` – hidden from main lists, preserved for history

---

### trip_members

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
user_id         UUID REFERENCES users(id) ON DELETE CASCADE
role            TEXT CHECK (role IN ('organizer', 'participant', 'guest'))
joined_at       TIMESTAMPTZ DEFAULT NOW()
UNIQUE (trip_id, user_id)
```

Role values:
- `organizer`
- `participant`
- `guest`

---

### invite_tokens

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
token           TEXT UNIQUE NOT NULL
created_by      UUID REFERENCES users(id)
expires_at      TIMESTAMPTZ NOT NULL
used_at         TIMESTAMPTZ DEFAULT NULL
revoked_at      TIMESTAMPTZ DEFAULT NULL
max_uses        INT DEFAULT NULL
use_count       INT DEFAULT 0
created_at      TIMESTAMPTZ DEFAULT NOW()
```

---

### accommodations

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
title           TEXT NOT NULL
description     TEXT
price_total     NUMERIC(10,2)
external_url    TEXT
notes           TEXT
status          TEXT DEFAULT 'suggested' CHECK (status IN ('suggested', 'requested', 'reserved', 'booked', 'completed'))
voting_open     BOOLEAN DEFAULT TRUE
created_by      UUID REFERENCES users(id)
created_at      TIMESTAMPTZ DEFAULT NOW()
deleted_at      TIMESTAMPTZ DEFAULT NULL
```

Status values:
- `suggested`
- `requested`
- `reserved`
- `booked`
- `completed`

---

### accommodation_votes

```sql
id                  UUID PRIMARY KEY
accommodation_id    UUID REFERENCES accommodations(id) ON DELETE CASCADE
user_id             UUID REFERENCES users(id) ON DELETE CASCADE
vote                TEXT CHECK (vote IN ('must_do', 'like', 'open', 'skip', 'group_blocker'))
created_at          TIMESTAMPTZ DEFAULT NOW()
UNIQUE (accommodation_id, user_id)
```

Vote enum:

```txt
must_do
like
open
skip
group_blocker
```

---

### prework_preferences

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
user_id         UUID REFERENCES users(id) ON DELETE CASCADE
filters         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(filters) = 'array')
updated_at      TIMESTAMPTZ DEFAULT NOW()
UNIQUE (trip_id, user_id)
```

`filters` stores an array of objects: `[{ "label": "Pool", "weight": 40 }, { "label": "Near beach", "weight": 60 }]`

Weight constraint (sum = 100%) is enforced at the application level via Zod validation, not at the database level.

This table does NOT use soft deletes — rows are fully removed when a member clears all their preferences.

---

### activities

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
title           TEXT NOT NULL
description     TEXT
category        TEXT
cost_estimate   NUMERIC(10,2)
currency        TEXT NOT NULL REFERENCES currency_catalog(code)  -- v1.39.4: own currency, independent of trips.base_currency
activity_date   DATE
start_time      TIME
end_time        TIME
external_url    TEXT
maps_url        TEXT
status          TEXT DEFAULT 'planned' CHECK (status IN ('planned', 'reserved', 'completed', 'skipped'))
voting_open     BOOLEAN DEFAULT TRUE
auto_close      BOOLEAN DEFAULT FALSE
reservation_required BOOLEAN DEFAULT FALSE
documents_enabled    BOOLEAN DEFAULT FALSE  -- v1.39.3: gates the per-person document-upload section (activity_documents table, activity-documents bucket), same shape as transfer_documents
created_by      UUID REFERENCES users(id)
created_at      TIMESTAMPTZ DEFAULT NOW()
deleted_at      TIMESTAMPTZ DEFAULT NULL
```

Note: `activity_date` is a plain DATE. `start_time` and `end_time` are TIME values without timezone. The trip's configured `timezone` (from the `trips` table) is used to interpret and display these values correctly.

Status values:
- `planned`
- `reserved`
- `completed`
- `skipped`

---

### activity_votes

```sql
id              UUID PRIMARY KEY
activity_id     UUID REFERENCES activities(id) ON DELETE CASCADE
user_id         UUID REFERENCES users(id) ON DELETE CASCADE
vote            TEXT CHECK (vote IN ('must_do', 'like', 'open', 'skip', 'group_blocker'))
created_at      TIMESTAMPTZ DEFAULT NOW()
UNIQUE (activity_id, user_id)
```

---

### expenses

```sql
id                UUID PRIMARY KEY
trip_id           UUID REFERENCES trips(id) ON DELETE CASCADE
related_type      TEXT CHECK (related_type IN ('accommodation', 'activity', 'transport', 'shopping', 'manual',
                                               'food_drink', 'groceries', 'fuel_parking', 'tickets_entry', 'health', 'souvenirs'))
related_id        UUID
title             TEXT NOT NULL
amount            NUMERIC(10,2) NOT NULL          -- the GRAND TOTAL (bill + tip); what is split and converted
tip_amount        NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (tip_amount >= 0 AND tip_amount <= amount)
currency          TEXT DEFAULT 'EUR' REFERENCES currency_catalog(code)
exchange_rate     NUMERIC(18,8) NOT NULL DEFAULT 1
converted_amount  NUMERIC(10,2) NOT NULL
paid_by           UUID REFERENCES users(id)
created_by        UUID REFERENCES users(id)
created_at        TIMESTAMPTZ DEFAULT NOW()
archived_at       TIMESTAMPTZ DEFAULT NULL
```

**Tip (v1.39.0):** `amount` is always the grand total. The form takes the *bill* and the *tip* separately and submits `amount = bill + tip`, `tip_amount = tip`; the tip is split with the bill and is metadata only, so FX, splits, balances and the cost-summary RPCs never see it. Editing loads the bill back as `amount - tip_amount`. The category list is enforced in **three** places that must stay in sync: the table CHECK and the `NOT IN (…)` guards inside `create_expense_with_splits` / `update_expense_with_splits` — plus `EXPENSE_RELATED_TYPE` in `packages/types`.

**Cost-summary rule for a new category:** the RPC emits each expense bucket as `'expense_' || related_type`. `computeTripCostSummary` treats every `expense_*` source as purely additive (matched generically via `startsWith('expense_')`), so a category with no entity counterpart needs no cost-logic change. Do not hardcode a list of additive sources.

`currency` may differ from `trips.base_currency` (Phase 15, multi-currency). `exchange_rate` (multiplier from `currency` → `base_currency`) and `converted_amount` (`amount * exchange_rate`, rounded) are resolved once at write time and frozen — never recalculated. All balance/settlement math sums `converted_amount`, not `amount`. When `currency === base_currency`, `exchange_rate` is always exactly `1` and no FX lookup happens.

`related_type` values:
- `accommodation`
- `activity`
- `transport`
- `shopping`
- `manual`

---

### expense_splits

```sql
id                              UUID PRIMARY KEY
expense_id                      UUID REFERENCES expenses(id) ON DELETE CASCADE
user_id                         UUID REFERENCES users(id)
amount_owed                     NUMERIC(10,2) NOT NULL
amount_owed_original_currency   NUMERIC(10,2)
status                          TEXT DEFAULT 'open' CHECK (status IN ('open', 'settled'))
```

`amount_owed` is always in the trip's base currency (what balance math uses). `amount_owed_original_currency` is only populated when the parent expense's `currency` differs from the trip's base currency — it holds what the user actually typed/sees, in the expense's own currency.

Status values:
- `open`
- `settled`

---

### currency_catalog (Phase 15)

```sql
code                TEXT PRIMARY KEY   -- ISO 4217, e.g. 'EUR'
name                TEXT NOT NULL
symbol              TEXT
is_rate_available   BOOLEAN DEFAULT FALSE
is_active           BOOLEAN DEFAULT TRUE
missing_since       TIMESTAMPTZ
```

Reference table replacing the old hardcoded `CURRENCY` enum + duplicated `CHECK` constraints — the supported currency list is now DB-driven so it can change (a currency added/removed from the FX feed) without an app deploy. Readable by any authenticated user; writable only by the `fetch-exchange-rates` Edge Function's service-role client.

---

### exchange_rates (Phase 15)

```sql
id           UUID PRIMARY KEY
currency     TEXT REFERENCES currency_catalog(code)
rate         NUMERIC(18,8) NOT NULL   -- value of 1 EUR in `currency`
as_of        DATE NOT NULL
fetched_at   TIMESTAMPTZ DEFAULT NOW()
UNIQUE (currency, as_of)
```

One row per currency per day, populated by the daily `fetch-exchange-rates-daily` pg_cron job. Full history is kept (tiny volume) rather than a single mutable "latest" row.

---

### shopping_lists

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
title           TEXT NOT NULL
created_by      UUID REFERENCES users(id)
created_at      TIMESTAMPTZ DEFAULT NOW()
```

---

### shopping_items

```sql
id                  UUID PRIMARY KEY
shopping_list_id    UUID REFERENCES shopping_lists(id) ON DELETE CASCADE
title               TEXT NOT NULL
quantity            NUMERIC(10,2)
unit                TEXT
status              TEXT DEFAULT 'open' CHECK (status IN ('open', 'bought', 'consumed', 'completed'))
source_recipe_id    UUID REFERENCES recipes(id) ON DELETE SET NULL
created_by          UUID REFERENCES users(id)
deleted_at          TIMESTAMPTZ DEFAULT NULL
```

`source_recipe_id` tracks which recipe generated this item, if any. Nullable — items created directly have no recipe source.

Status values:
- `open`
- `bought`
- `consumed`
- `completed`

---

### recipes

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
title           TEXT NOT NULL
description     TEXT
servings        INT DEFAULT 4
created_by      UUID REFERENCES users(id)
```

---

### recipe_ingredients

```sql
id              UUID PRIMARY KEY
recipe_id       UUID REFERENCES recipes(id) ON DELETE CASCADE
title           TEXT NOT NULL
quantity        NUMERIC(10,2)
unit            TEXT
```

---

### transfer_flights

```sql
id                  UUID PRIMARY KEY
trip_id             UUID REFERENCES trips(id) ON DELETE CASCADE
title               TEXT NOT NULL
description         TEXT
direction           TEXT NOT NULL CHECK (direction IN ('outbound', 'return'))
airline             TEXT
departure_airport   TEXT
arrival_airport     TEXT
departure_time      TIMESTAMPTZ
arrival_time        TIMESTAMPTZ
price_per_person    NUMERIC(10,2)
external_url        TEXT  -- HTTPS-only CHECK constraint
flight_number       TEXT  -- set after booking
booking_reference   TEXT  -- set after booking
notes               TEXT
status              TEXT DEFAULT 'suggested' CHECK (status IN ('suggested', 'booked', 'completed'))
voting_open         BOOLEAN DEFAULT TRUE
created_by          UUID REFERENCES users(id)
created_at          TIMESTAMPTZ DEFAULT NOW()
updated_at          TIMESTAMPTZ DEFAULT NOW()
deleted_at          TIMESTAMPTZ DEFAULT NULL
```

Status values:
- `suggested`
- `booked`
- `completed`

---

### transfer_flight_votes

```sql
id          UUID PRIMARY KEY
flight_id   UUID REFERENCES transfer_flights(id) ON DELETE CASCADE
user_id     UUID REFERENCES users(id) ON DELETE CASCADE
vote        TEXT CHECK (vote IN ('must_do', 'like', 'open', 'skip', 'group_blocker'))
created_at  TIMESTAMPTZ DEFAULT NOW()
UNIQUE (flight_id, user_id)
```

Same vote semantics as `activity_votes`. Winner is computed client-side by `computeFlightWinner` — no DB column.

---

### transfer_flight_passengers

```sql
id          UUID PRIMARY KEY
flight_id   UUID REFERENCES transfer_flights(id) ON DELETE CASCADE
user_id     UUID REFERENCES users(id) ON DELETE CASCADE
created_at  TIMESTAMPTZ DEFAULT NOW()
UNIQUE (flight_id, user_id)
```

Passengers can only be assigned after `transfer_flights.status = 'booked'` (enforced by BEFORE INSERT trigger). Set atomically via `set_transfer_flight_passengers(p_flight_id, p_user_ids)` RPC.

---

### transfer_vehicles

```sql
id          UUID PRIMARY KEY
trip_id     UUID REFERENCES trips(id) ON DELETE CASCADE
title       TEXT NOT NULL
direction   TEXT NOT NULL CHECK (direction IN ('outbound', 'return'))
notes       TEXT
created_by  UUID REFERENCES users(id)
created_at  TIMESTAMPTZ DEFAULT NOW()
updated_at  TIMESTAMPTZ DEFAULT NOW()
deleted_at  TIMESTAMPTZ DEFAULT NULL
```

No voting — tracks which members travel in which personal vehicle. Grouped by direction in the UI.

---

### transfer_vehicle_passengers

```sql
id          UUID PRIMARY KEY
vehicle_id  UUID REFERENCES transfer_vehicles(id) ON DELETE CASCADE
user_id     UUID REFERENCES users(id) ON DELETE CASCADE
is_driver   BOOLEAN DEFAULT FALSE
created_at  TIMESTAMPTZ DEFAULT NOW()
UNIQUE (vehicle_id, user_id)
```

`is_driver` is toggled per passenger. Managed via `useUpdateTransferVehiclePassenger({ userId, isDriver })`.

---

### transfer_rentals

```sql
id                  UUID PRIMARY KEY
trip_id             UUID REFERENCES trips(id) ON DELETE CASCADE
title               TEXT NOT NULL
company             TEXT
pickup_location     TEXT
dropoff_location    TEXT
pickup_date         TIMESTAMPTZ
dropoff_date        TIMESTAMPTZ
booking_reference   TEXT
price_total         NUMERIC(10,2)
external_url        TEXT  -- HTTPS-only CHECK constraint
notes               TEXT
created_by          UUID REFERENCES users(id)
created_at          TIMESTAMPTZ DEFAULT NOW()
updated_at          TIMESTAMPTZ DEFAULT NOW()
deleted_at          TIMESTAMPTZ DEFAULT NULL
```

Simplest transfer entity — no voting, no passengers. Ordered by `pickup_date ASC NULLS LAST` in the UI.

---

### trip_notes

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
created_by      UUID REFERENCES users(id)
title           TEXT NOT NULL CHECK (char_length(title) <= 100)
description     TEXT CHECK (description IS NULL OR char_length(description) <= 1000)
created_at      TIMESTAMPTZ DEFAULT NOW()
updated_at      TIMESTAMPTZ DEFAULT NOW()
```

Ordered by `created_at DESC` (newest first). No realtime — notes are low-frequency edits.

**RLS:** SELECT by any trip member. INSERT by member with `created_by = auth.uid()`. UPDATE by note creator only. DELETE by note creator OR trip organizer.

**Triggers:** `set_updated_at` on BEFORE UPDATE. `restrict_trip_note_update_fields()` prevents mutating `trip_id` or `created_by`.

**No soft delete** — hard delete used; content is ephemeral, no audit requirement.

---

### notifications

```sql
id              UUID PRIMARY KEY
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
user_id         UUID REFERENCES users(id) ON DELETE CASCADE
type            TEXT NOT NULL CHECK (type IN ('new_activity', 'vote_update', 'expense_change', 'new_member', 'schedule_change', 'reminder', 'vote_finalized'))
title           TEXT NOT NULL
body            TEXT
related_type    TEXT
related_id      UUID
is_read         BOOLEAN DEFAULT FALSE
created_at      TIMESTAMPTZ DEFAULT NOW()
```

---

### notification_preferences

```sql
id              UUID PRIMARY KEY
user_id         UUID REFERENCES users(id) ON DELETE CASCADE
trip_id         UUID REFERENCES trips(id) ON DELETE CASCADE
new_activity    BOOLEAN DEFAULT TRUE
vote_update     BOOLEAN DEFAULT TRUE
expense_change  BOOLEAN DEFAULT TRUE
new_member      BOOLEAN DEFAULT TRUE
schedule_change BOOLEAN DEFAULT TRUE
reminder        BOOLEAN DEFAULT TRUE
UNIQUE (user_id, trip_id)
```

---

# 6. Voting System Architecture

# IMPORTANT

Votes must NOT be modeled numerically.

WRONG:

```txt
A = 5
B = 4
```

CORRECT:

```txt
must_do
like
open
skip
group_blocker
```

---

## Vacationist Vote Semantics

### must_do
"This is a highlight for me."

---

### like
"I think this is a great idea."

---

### open
"I'm open to it."

---

### skip
"Not my thing, but the group can still do it."

---

### group_blocker
"This creates organizational or group-level issues."

---

# IMPORTANT

skip != group_blocker

This distinction is a core principle of the app.

---

## Voting Finalization

Voting on an activity or accommodation is considered finalized when either of the following conditions is met:

### Condition A – Organizer Ends Voting
The organizer explicitly closes the vote by setting `voting_open = FALSE` on the activity or accommodation. This immediately ends the voting phase regardless of how many members have voted.

### Condition B – All Members Have Voted
When every `trip_members` entry for the given trip has a corresponding vote row for the item, the voting phase is automatically finalized. This is evaluated server-side after each new vote insert.

### After Finalization
- `voting_open` is set to `FALSE`
- A notification of type `vote_finalized` is dispatched to all trip members
- The organizer may then take action based on the result (e.g., change `status` to `reserved`)

### Vote Summary Display Logic
Voting is transparent throughout: any trip member can see the full vote breakdown (who voted what, and aggregate counts/summary) at any time, including while voting is still open — not just after finalization. This is a deliberate product decision, not a gap: `VoteSheet`'s breakdown, `VoteSummary` chips, and card border colors are never gated on `voting_open`, and the `activity_votes`/`accommodation_votes`/`transfer_flight_votes` SELECT policies grant every trip member every vote row unconditionally (comment: "visibility filtering is app-level" — there is deliberately no app-level filtering to apply). `voting_open` still gates two things: whether the *casting* controls are shown (`VoteSheet`'s cast buttons only render while `voting_open`), and the winner badge/border on transfer flights (`computeFlightWinner`, only shown once voting is closed, so a flight can't appear "chosen" mid-vote).

One exception, by design: `group_blocker` votes intentionally surface immediately regardless of `voting_open` — this powers the "Discuss" escalation workflow (an item with an active blocker moves to its own section so the group can address it before voting closes; see `20260620000000_blocker_as_workflow_escalation.sql`). This is consistent with the rest of this section, not a special case within it — nothing in the vote system is hidden from members during active voting.

---

# 7. Frontend Architecture

## Navigation

### Expo Router

Recommended structure:

```txt
/app
  /(auth)
  /(tabs)
  /trip
  /activity
  /expense
```

### Trip section navigation (v1.39.0)

`app/trip/[id]/index.tsx` is a single route holding an `activeTab` state that mounts one section component at a time (Overview, Chat, Prework, Base, Transfer, Expenses, Activities, Calendar, Stuff, Shopping, Notes, Settings), chosen from a **horizontal pill bar**. On **native** the bar has an extra first pill, **Menu** (`TripMenuTab`, `features/trips/components/`), whose screen lists every other section as a full-width button with the same "has content" dot the pills carry (`useTripTabContent`) — twelve sections don't fit a phone width. The **web** build has no Menu pill: its screens are wide enough for the whole bar. Menu is never the default tab (Overview is), so `?tab=` deep links and `resolveNotificationPath` are unchanged; `?tab=Menu` is ignored on web.

A left slide-over drawer (`TripNavDrawer`) was built and tried in v1.39.0 and **rejected in device testing**; it was deleted. Do not reintroduce a navigation drawer without a Tech Lead decision.

### Floating wall-clock times (v1.39.0)

**There is no timezone selection anywhere in the app** — not on trips, not in the profile. Times a user types are *floating*: an activity planned in Germany for 14:00–16:00 is still 14:00–16:00 after the group flies to Porto. Concretely:

- Every user-entered time is stored and shown as the literal digits (DATE / TIME columns, and TIMESTAMPTZ columns that hold naive digits — read them with `formatNaiveTimestamp`, never a bare `dayjs(value)`).
- "Is it happening now?" compares those digits with the device's own clock read as wall-clock digits (`packages/utils/src/activityStatus.ts`): at 14:30 on a phone in Porto, the 14:00–16:00 activity is ongoing.
- `trips.timezone` / `users.timezone` columns still exist (defaults `Europe/Berlin`, no CHECK) but are **never chosen by a user**. `trips.timezone` is filled from the creator's device at creation (`getDeviceTimezone()`); `users.timezone` is kept equal to the phone's zone by `useDeviceTimezoneSync` (sign-in + every foreground). They exist only for the server.
- The one server consumer is `private.create_activity_reminders()` (migration `20260921110000`): it decides *per recipient* whether an activity starts within 65 minutes on **that member's** clock, using `COALESCE(users.timezone, trips.timezone, 'Europe/Berlin')` (each validated against `pg_timezone_names`, so a bad name can't abort the run), with per-(activity, member) dedup.
- `dayjs.tz()` must not be used on user-entered values anywhere; there are no named-zone lookups left in the client.

Do not reintroduce a picker, a "trip timezone" display, or a `SUPPORTED_TIMEZONES` list.

---

## State Management

### Zustand

Use only for:
- user session
- UI state
- theme
- lightweight global app state

NOT for server state.

---

## Server State

### TanStack Query

ALL server data should use query caching:
- trips
- activities
- expenses
- votes
- shopping lists

---

## Forms

### React Hook Form + Zod

Validation should be:
- centralized
- type-safe
- schema-driven

---

## Styling

### NativeWind

Why:
- fast development
- consistent UI
- ideal for mobile-first design

---

## Error Boundaries

Every top-level screen must be wrapped in a `<ScreenErrorBoundary>` component.

Behavior:
- Catches unhandled render errors
- Shows a friendly fallback with a "Reload screen" button
- Never shows raw error messages or stack traces to the user
- Logs errors to the analytics provider (PostHog) if enabled

A `<GlobalErrorBoundary>` wraps the entire navigation tree as a last-resort fallback.

---

## Loading States

### Rules:
- Every screen that depends on async data must have a defined loading state
- Use skeleton screens, not spinners, for initial data loads
- Use inline loading indicators for refetch operations only (e.g., pull-to-refresh spinner)
- Never show a full-page loading spinner unless the operation takes longer than 800ms
- **Never derive loading UI from raw `isLoading` / `isFetching` / `isRefetching`** — with `networkMode: 'offlineFirst'` a paused (offline) fetch keeps these flags `true` indefinitely, producing infinite skeletons and stuck pull-to-refresh spinners
- Always go through `getQueryDisplayState(query)` (`apps/mobile/src/hooks/useOfflineAwareQuery.ts`):
  - `showSkeleton` → skeleton component
  - `showOfflineEmpty` → `<OfflineEmptyState onRetry={refetch} />` (no cached data while offline)
  - `refreshing` → `RefreshControl` prop
- Mutation busy-states (button disable, "Saving…" labels) use `isMutationBusy(mutation)` — see Section 3.7

---

## Skeleton Screens

Each major screen must have a skeleton variant that mirrors the exact layout of the loaded state.

Required skeleton screens:
- `TripListSkeleton` – list of trip cards
- `TripDetailSkeleton` – trip header + tab bar
- `ActivityListSkeleton` – list of activity items
- `AccommodationListSkeleton`
- `ExpenseListSkeleton`
- `ShoppingListSkeleton`

Skeleton components use an animated shimmer effect. They are implemented as reusable primitives in `/packages/ui` and composed into screen-specific layouts.

---

## Toast Notifications (In-App)

All user-facing feedback for mutations (success, error, warning) must use a centralized toast system.

- Toast appears at the top of the screen on mobile
- Auto-dismisses after 3 seconds for success, requires manual dismiss for errors
- Toasts are queued and never stacked more than 2 deep
- Stored transiently in Zustand (`toastStore`)

---

# 8. Realtime Architecture

## V1 Realtime Scope

Realtime should only be used for:
- shopping lists
- votes
- expense updates
- activity updates

NOT for:
- live locations
- complex presence systems
- chat

---

## Supabase Realtime

Only subscribe to tables that truly require realtime updates.

Too many listeners will hurt performance.

---

## Realtime Subscription Rules

# CRITICAL — These rules prevent scaling failures. The AI assistant must enforce them.

### Rule 1: Every `postgres_changes` subscription MUST include a `filter` parameter

Subscribing without a filter forces Supabase Realtime to evaluate RLS for every
event on that table against every connected subscriber globally — O(events × subscribers) load.
An unfiltered subscription is a scaling bomb.

```typescript
// WRONG — delivers every vote from every trip to every client:
.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_votes' }, cb)

// CORRECT — only delivers votes for the current trip:
.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_votes', filter: `trip_id=eq.${tripId}` }, cb)
```

### Rule 2: The filter column must exist directly on the subscribed table

Supabase Realtime only supports `filter: 'column=eq.value'` — equality on a single
column that exists directly on the subscribed table. No joins, no subqueries, no `in` operator.

### Rule 3: Denormalize `trip_id` if needed

If the table has no `trip_id` column (e.g., a child table like `activity_votes` that
references `activities`), add a denormalized `trip_id` column with a BEFORE INSERT trigger
to auto-populate it from the parent. This is the pattern used throughout Vacationist:

```sql
CREATE OR REPLACE FUNCTION public.set_activity_vote_trip_id()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT a.trip_id INTO NEW.trip_id FROM public.activities a WHERE a.id = NEW.activity_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_set_activity_vote_trip_id
  BEFORE INSERT ON public.activity_votes
  FOR EACH ROW EXECUTE FUNCTION public.set_activity_vote_trip_id();
```

Tables that already have this pattern applied:
`activity_votes`, `accommodation_votes`, `transfer_flight_votes`, `transfer_flight_passengers`,
`transfer_vehicle_passengers`, `expense_splits`, `shopping_items`

### Rule 4: Never use `event: '*'` without a filter

Wildcard event subscriptions without a filter deliver every INSERT, UPDATE, and DELETE
on the entire table from every user on the platform.

### Rule 5: Prefer polling for overview/aggregate screens

If realtime would require N channels (one per entity) and the callback only calls
`invalidateQueries` without using the payload, use `refetchInterval` on the TanStack Query.

```typescript
// WRONG — opens one channel per trip:
for (const tripId of tripIds) subscribeToCalendarActivitiesRealtime(tripId, callbacks);

// CORRECT — single polling query, same freshness for a non-critical screen:
useQuery({ queryKey: [...], queryFn: ..., refetchInterval: 30_000 });
```

### Rule 6: Use deterministic channel names (no random UID suffix)

Subscription functions use a fixed channel name: `channel-type:${tripId}`. Do not append
`Math.random()` UIDs. `useEffect` cleanup calls `removeChannel` on unmount — that is the
correct lifecycle. A random suffix creates orphaned channels on fast navigation.

```typescript
// WRONG:
const uid = Math.random().toString(36).slice(2, 8);
supabase.channel(`activity-voting:${tripId}:${uid}`)

// CORRECT:
supabase.channel(`activity-voting:${tripId}`)
```

### Rule 7: Reuse channels for fire-and-forget broadcasts

`broadcastShoppingItemsRemoved` (and any future broadcast sender) MUST check for an existing
subscribed channel before creating a temporary one:

```typescript
const existing = supabase.getChannels().find((c) => c.topic === `realtime:${channelName}`);
if (existing) { await existing.send(payload); return; }
// fall through to temporary channel creation only if no listener exists
```

---

## RLS Policy Optimization

### Use denormalized columns in RLS policies to avoid JOINs

RLS policies run **per row**. A policy that does `EXISTS (SELECT 1 FROM parent WHERE parent.id = fk AND is_trip_member(parent.trip_id, ...))` executes one correlated subquery per row returned. With the denormalized `trip_id` column on child tables, this becomes a direct function call:

```sql
-- SLOW — JOIN per row:
USING (
  EXISTS (SELECT 1 FROM public.activities a
    WHERE a.id = activity_id AND private.is_trip_member(a.trip_id, auth.uid()))
)

-- FAST — direct use of denormalized column:
USING (private.is_trip_member(trip_id, auth.uid()))
```

Tables where this pattern is applied: `activity_votes`, `accommodation_votes`, `expense_splits`, `shopping_items` (SELECT, INSERT, UPDATE policies).

---

## Auth Pattern

### Use `getSession()` for client-side user ID reads

`supabase.auth.getUser()` validates the JWT with the Auth server on every call (~100–300ms
network round-trip). For mutation functions that only need `user.id` to set `created_by` or
similar, use `getSession()` instead — it reads from local storage synchronously:

```typescript
// SLOW — server round-trip on every mutation:
const { data: { user } } = await supabase.auth.getUser();

// FAST — local cache, no network:
const { data: { session } } = await supabase.auth.getSession();
const user = session?.user;
```

RLS policies enforce `auth.uid()` on the DB side independently, so there is no security
downgrade from using `getSession()` for `created_by` population.

---

## Known Tech Debt / Future Scaling Concerns

### Pagination — the house pattern (activities, expenses)
`activities` and `expenses` both use a two-query split, not a single unpaginated fetch:
- **Paged tab feed** (`getActivitiesPage(tripId, offset)` / `getExpenses(tripId, offset)`, offset
  `.range()`, `ACTIVITY_PAGE_SIZE = 50` / `EXPENSE_PAGE_SIZE = 30`) backs `useInfiniteQuery` on
  `['trips', tripId, 'activities']` / `['trips', tripId, 'expenses']` — this is what the
  activities/expenses tab screens render, with a "Load more" footer button.
- **Whole-trip fetch** (`getAllActivities(tripId)`, internally batched at 500 rows/request with a
  20-batch ceiling so nothing is silently truncated) backs `useAllActivities` on
  `['trips', tripId, 'activities', 'all']` — used by consumers that are semantically whole-trip
  and must never see a partial list: the calendar tab (`useCalendarActivities` shares this exact
  query, just adds a `select` to group by date), markdown export, highlight selection, and
  activities-tab search (switches to this cache the moment a search starts, since client-side
  filtering over only the loaded pages would silently miss matches on later pages).

Because the two keys nest (`['trips', tripId, 'activities', 'all']` is a child of
`['trips', tripId, 'activities']`), `invalidateQueries(['trips', tripId, 'activities'])` refreshes
both with no extra call sites, while `setQueryData`/`getQueryData` stay exact-key and can never
collide. Do NOT add a silent server-side `.limit()` cap with no pagination path — that truncates
data without telling the user, which is exactly the bug this pattern replaced (the old flat
`getActivities` had a bare `.limit(200)`; removed once nothing referenced it).

Other list queries (`getShoppingItems`, etc.) still fetch all rows unpaginated — apply this same
two-query pattern to any of them once a trip's row count for that entity reaches sustained usage
above ~200 items.

### Notifications — read pagination and retention (not yet implemented)
`getNotifications`/`getTripNotifications` (`packages/api/src/notifications.ts`) fetch a fixed
`limit = 50` with no offset/cursor — a user only ever sees their newest 50 notifications, with no
"load more" and no indication older ones exist. There is also no retention/cleanup cron on the
`notifications` table (only an unrelated 24h `push_sent_at` auto-expiry, which just stops retrying
push delivery — it never deletes rows), so a long-lived, active trip accumulates notification rows
indefinitely per user. Proper fix: convert to the paged-feed pattern above, plus a retention cron
(the `analytics_events` table already has a working precedent —
`private.prune_analytics_events()` — to model it on).

**When to address:** When notification volume per user starts regularly exceeding 50 on active trips.

### Rate limiting (not yet implemented)
There is no per-user rate limiting on RPC calls or mutations. The app uses `isPending` to
disable buttons during mutations (preventing UI-level spam), but a malicious or buggy client
could still flood the server. Proper fix requires either a proxy layer or DB-level rate tracking
per `(user_id, function_name, time_window)`.

**When to address:** Before a public launch or when sustained abuse is observed.

---

## Reconnection Logic

Supabase Realtime channels can disconnect silently. Vacationist must handle this reliably.

### Reconnection Strategy:

1. All realtime channels must be initialized with the `heartbeat` option enabled
2. Use Supabase's built-in channel status listener: `channel.on('system', ..., (status) => ...)` to detect `CHANNEL_ERROR` and `TIMED_OUT` states
3. On disconnection detected, attempt to re-subscribe after a delay of 2 seconds
4. Implement exponential backoff: 2s → 5s → 10s → 30s maximum
5. After reconnection, trigger a manual refetch via TanStack Query to reconcile any missed updates during the offline window
6. Show a non-blocking offline indicator banner while realtime is disconnected (see Section 3)
7. On app foreground (AppState change from background → active), always force channel re-subscription

---

## Conflict Resolution

When two users modify the same data simultaneously, conflicts must be resolved deterministically.

### Strategy: Last-Write-Wins with Optimistic UI

- All mutations use TanStack Query's `useMutation` with `onMutate` for optimistic updates
- On conflict, the server response is always considered authoritative
- Optimistic updates are rolled back on mutation error via `onError` with the previous snapshot
- For shopping list items specifically: item status updates use `upsert` semantics (keyed on `id`) to avoid duplicate rows

### Shopping List Concurrent Edit Policy:
- Item status (open → bought) is the most common concurrent action
- Status changes are idempotent: setting an already-bought item to `bought` again has no effect
- Title and quantity edits are protected: if two users edit simultaneously, the last server-confirmed write wins and the other user sees a toast: "Item was updated by another member"

### Vote Conflict Policy:
- Votes use `UPSERT` keyed on `(entity_id, user_id)` — only one vote per user per item
- Re-voting always replaces the previous vote
- No merge conflict is possible

---

# 9. Authentication

## Supabase Auth

Authentication methods:
- Google OAuth
- Magic Links
- Guest access via invite links

---

## Invite System

# IMPORTANT

Trip invitations should use:

```txt
invite_token
```

Never expose public IDs.

---

## Role Logic

### organizer — multiple per trip (v1.39.5)

A trip can have more than one `trip_members` row with `role = 'organizer'`. There is no separate
`main_organizer` role or column — the **main organizer** is simply whoever `trips.created_by`
points at (the trip's creator). `private.is_trip_creator(trip_id, user_id)` is the server-side
check; client-side it's `trip.created_by === currentUser.id`.

Every organizer (main or appointed) can:
- add/remove participants and guests
- manage trips (edit title/dates/budget)
- delete activities
- generate invite links
- end voting on any item
- send a nudge, request/view member documents

Only the **main organizer** can additionally:
- appoint a `participant` to `organizer`, or revoke an appointed organizer back to `participant`
  (guests are never eligible either direction — promoting a guest, or demoting anyone to `guest`,
  is rejected by a DB trigger)
- remove a member who already holds the `organizer` role (removing a participant/guest stays open
  to any organizer — this one restriction exists so an appointed organizer can't use "remove
  member" as a backdoor around the appointment restriction above)
- archive/delete the trip

The main organizer's own `trip_members` row can never be demoted or removed (DB-trigger enforced)
— they leave by deleting the trip, not via "Leave Trip". If the main organizer deletes their
account, `trips.created_by` transfers to the earliest-joined remaining organizer (or, lacking one,
the earliest-joined remaining participant, then guest) inside `delete_own_account()`, so a trip
never permanently loses the ability to appoint new organizers. See `engineering/supabase.md`'s
2026-10-07 entry for the full migration.

---

### participant
Can:
- edit content
- vote
- create activities
- manage expenses
- manage shopping lists
- delete their own created content

---

### guest

Guests access Vacationist via an invite link without creating a full account. They are assigned a temporary identity stored in `users` with `is_guest = TRUE`.

#### Guest Capabilities:
- View all trip content (activities, accommodations, expenses, schedules)
- Cast votes on activities and accommodations
- Add expenses and expense splits
- Create activities, accommodations, and shopping list items
- Manage shopping list item status (open → bought, etc.)

#### Guest Restrictions:
- Cannot delete any content (including their own)
- Cannot generate invite links
- Cannot remove other participants
- Cannot end voting
- Cannot archive or delete the trip
- Cannot change the trip's base settings (dates, title, budget)

#### Guest Identity:
- Guests are assigned a generated display name (e.g., "Guest · Marco") at invite link entry
- They can optionally set a name before joining
- Guest sessions are tied to the device via Expo SecureStore token
- Guests can upgrade to a full account at any time, preserving all their contributed data

#### Guest Data Retention:
Guest accounts (created via an invitation link, without an email address) that are never
upgraded to a full account may be deleted after a period of inactivity — but **this is not
currently an automated process** (no cron job or scheduled function performs it; matches
`docs/privacy-policy.html`'s "Data Retention" section, which is the source of truth here — keep
this section in sync with it, not the other way around). There is no fixed retention window and
no automatic anonymization today. If/when an automated retention job is built, this section
should be updated to describe the actual implementation (migration + cron job reference) rather
than a target policy.

---

# 10. Push Notifications

## Expo Notifications

Notifications for:
- new activities
- votes
- expense changes
- new participants
- schedule changes
- reminders
- vote finalized

---

# IMPORTANT

Do not send a notification for every single action.

Otherwise:
- notification spam
- poor UX

---

## Recommendation

Use batching.

Example:

NOT:
- 5 separate notifications

INSTEAD:
- "3 new activities were added."

---

## Notification Preferences

### Default State
All notification categories are **enabled by default** for every user and guest upon joining a trip.

### Opt-Out Behavior
Users and guests can toggle individual notification categories per trip.

Available categories:
- New activities
- Vote updates
- Expense changes
- New members
- Schedule changes
- Reminders

### Preference Storage
Preferences are stored in the `notification_preferences` table (see Section 5), keyed by `user_id` and `trip_id`.

A row is created automatically when a user joins a trip, with all categories defaulting to `TRUE`.

### Who Can Change Preferences
- Organizers can adjust their own preferences
- Participants can adjust their own preferences
- Guests can adjust their own preferences
- No one can change another member's preferences

### Preference UI
Accessible via the trip settings screen under "Notifications for this trip". A simple toggle list per category.

---

# 11. Expense System Architecture

# IMPORTANT

Vacationist does NOT process payments.

The system only handles:
- expense tracking
- debt calculation
- shared cost management

---

## Base Currency & Multi-Currency Expenses (Phase 15)

Every trip must have a base currency defined at creation.

```txt
Default: EUR (Euro)
Alternatives: any active row in public.currency_catalog — a curated set of ~25
European currencies (EUR, GBP, CHF, NOK, SEK, DKK, ISK, PLN, CZK, HUF, RON, BGN,
RSD, BAM, MKD, ALL, TRY, UAH, MDL, BYN, GEL, AMD, AZN, GIP) plus USD.
```

The base currency cannot be changed after the first expense is added to the trip — enforced at the DB level by a `BEFORE UPDATE` trigger on `trips` (`restrict_trip_base_currency_update`), not just the UI.

**Each expense may be entered in its own currency**, independent of the trip's base currency (e.g. a hotel paid in GBP on a EUR-denominated trip). The exchange rate is resolved from `public.exchange_rates` and **frozen** into `expenses.exchange_rate` / `expenses.converted_amount` at creation/edit time — never recalculated retroactively. All balance and settlement math (`get_trip_balances`, `settle_all_expenses`, debt simplification) operates on `converted_amount`/`amount_owed`, always in the trip's base currency. Same-currency expenses (`currency === base_currency`, the common case and every trip that existed before this phase) always use `exchange_rate = 1` and never depend on the FX feed being populated.

Rates are sourced from a **daily cron job** (not live per-request calls — this app is offline-first and rates don't move meaningfully within a day for group-trip splitting), pulling from the free, no-key, ECB-based [Frankfurter](https://frankfurter.dev) API into `public.exchange_rates`. Currencies the feed doesn't price (`currency_catalog.is_rate_available = false`) are still selectable for entry, but conversion features are disabled for them until a rate appears. A currency losing or gaining feed coverage (e.g. a country adopting the euro) triggers an email alert to the Tech Lead — see `supabase/functions/fetch-exchange-rates/index.ts` and `public.currency_drift_alerts`.

A **"Show in ⟨currency⟩"** toggle (Expenses tab + Settlements modal) converts already-computed balances/settlements into a member's preferred currency for display only — using the latest cached rate, never mutating stored data or settlement status. Defaults to `users.preferred_currency` when set (Profile settings).

Expense cards show the original-currency amount as primary, with a muted converted-to-base-currency line when they differ.

---

## "Is this trip settled?" — one definition (v1.39.1)

`private.trip_member_balances(trip_id)` is the **single** balance computation; `public.get_trip_balances` is a guarded wrapper over it and server jobs (e.g. `create_expense_reminders`) call it directly. A trip has an outstanding settlement **only if at least one creditor (`net >= 0.01`) AND at least one debtor (`net <= -0.01`) exist** — the exact rule of `computeSettlements()` in `packages/utils/src/settlements.ts`. Never test "any member's net ≠ 0": rounding residue, or a member who left/deleted their account (their splits are retained, their `trip_members` row is not), leaves a lone non-zero balance on a trip the UI correctly calls settled. Never hand-copy the balance CTEs into another function.

## Settled expenses lock their money fields (v1.39.2)

Once **any** non-payer `expense_splits` row on an expense is `'settled'` (`hasAnySettledSplit()` in `packages/utils/src/settlements.ts` — deliberately broader than the full-settlement `isExpenseFullySettled()`), `amount`, `currency`, `tip_amount`, `paid_by`, `split_method` and the split composition lock **permanently** in `EditExpenseSheet`. `title`, `description`, `related_type` (category) and `is_business` stay editable via the metadata-only `update_expense_metadata` RPC (`supabase/migrations/20261003100000_expense_metadata_only_update.sql`), which never touches `expense_splits` — unlike `update_expense_with_splits`, which always deletes and re-inserts every split (and now rejects outright, server-side, if a non-payer split is already settled). To edit a locked field, the user must explicitly unsettle a split first via `ExpenseSplitBreakdown`'s existing "Reopen" action (`unsettle_expense_split`) — there is no inline unlock control.

## Cost-analysis double-counting: `expenses.related_id` (v1.39.2)

A booked accommodation/flight (or a priced rental entry) and a separately-recorded expense for that same booking used to both count toward the cost analysis, because the old category-level heuristic (an entity's own price sum `> 0` suppresses its matching `expense_*` bucket) only fired when the expense's `related_type` happened to match the entity's category — real users very often record a generic/differently-categorized expense for a booking instead. Fixed via the previously-unpopulated `expenses.related_id` column: `get_trip_cost_summary`/`get_my_trip_cost_shares` (`supabase/migrations/20261003110000_cost_summary_related_id_exclusion.sql`) now exclude an accommodation/`transfer_flight`/`transfer_rental` row from the entity sum the moment a **live** (non-archived) expense exists with `related_id` = that row's id — a precise per-row exclusion, not a heuristic, and self-healing (archiving/deleting/re-categorizing the linked expense makes the entity count again automatically). `expense_accommodation`/`expense_transport` are therefore now always additive in `packages/utils/src/costSummary.ts`, same as `expense_manual`. (The RPCs' `transfer_public_transport` branch still has the same `NOT EXISTS` check in its SQL, left over from when PT used this mechanism too — now permanently a no-op, since nothing ever sets `related_id` for PT any more; see the PT paragraph below for why.)

`related_id` gets populated by a "record this as an expense?" prompt that opens `CreateExpenseSheet` pre-filled (`ExpensePrefill`) — after booking an accommodation/flight, or after a rental entry's price is first set (no Book/status step on rentals, so "price goes from unset to positive" is the equivalent moment, and it only prompts once). Declining/skipping is the correct default and leaves `related_id` unset — exactly today's behavior. There is deliberately no "link an existing expense" picker — this only prevents double-counting for bookings made after v1.39.2 ships; already-double-counted historical trips are not backfilled. An expense added through the ordinary "+" Add Expense button (not this prompt) and manually categorized to match an already-booked entity has no `related_id` and is not excluded — a known, accepted gap (Tech Lead call), not a bug to fix.

`ExpensePrefill.amount` is **optional**. Flights price per-person internally (see "Public transport pricing" elsewhere in this doc). Flight passengers used to be assignable only *after* booking (`transfer_flight_passengers` could only be inserted once `status = 'booked'`, DB-trigger enforced), which made participant count structurally always 0 the instant Book succeeded — so this was always `undefined` for flights (Tech Lead's original call: "leave blank, require manual entry" rather than guess). That constraint was removed in the 2026-10-03 follow-up (`20261003140000_allow_prebooking_flight_passengers.sql`) — an organizer can now assign flight passengers any time (still organizer-only, no self-join, Tech Lead's explicit call), so `transfer.tsx`'s `computeFlightGroupTotal` can finally compute the real group total — `price_per_person × COUNT(DISTINCT user_id)` over `transfer_flight_passengers ∪ transfer_documents` (ticket holders) — and prefill it at Book time; it's `undefined` only when that union is still empty. Accommodations and rentals are genuine flat totals, so their real amount is always prefilled.

**Public transport never populates `ExpensePrefill` at all — its booking-prompt was removed entirely** (2026-10-03 follow-up, Tech Lead call: prompting the instant a PT entry's price is set is premature UX, since ridership is often unknown or still changing at that point). `handleCreatePublicTransport`/`handleUpdatePublicTransport` in `transfer.tsx` no longer call `promptExpenseForEntity` at all. Since this was the only mechanism that ever populated `related_id` for a PT entity, and there's deliberately no manual "link an expense" picker, PT would otherwise become the one entity type that silently double-counts forever with no mitigation — so the Tech Lead's explicit follow-up call was to exclude `transfer_public_transport` from the cost analysis entirely instead, same treatment as `activities.cost_estimate` (see the next paragraph). A manually-recorded expense categorized "Transport" still counts (`expense_transport` is unconditionally additive, same as `expense_manual`) — only the PT entity's own price stops being summed.

**`activity` and `transfer_public_transport` are both excluded from the cost analysis entirely, for related but distinct reasons.** `activities.cost_estimate` is a rough per-item planning number, not a committed cost, and routinely has no relationship to what actually gets spent (a "Dinner" activity's real cost is whatever expense gets recorded for it later) — this was true from the start, never related to `related_id`. `transfer_public_transport` lost its only link to `related_id`-based exclusion when its booking-prompt was removed (previous paragraph) — excluding it avoids an otherwise-unmitigable double-count. `computeTripCostSummary`/`computeMyCostShares` simply never sum either source into any bucket; `expense_activity`/`expense_transport` (actual recorded expenses) are unconditionally additive, same as `expense_manual`. The RPCs still emit both entity rows (no migration needed for either exclusion) — they're just read as unrecognized sources. The per-activity `cost_estimate` field, its input, and its display on `ActivityCard` are unaffected — only the aggregate analysis stopped counting it; same for a PT entry's own price field and display.

## Expense Principle

Every cost-related entity can:
- generate expenses
- generate splits

---

## Example

Accommodation:

```txt
€600
paid by Janine
4 participants
```

Automatically creates:

```txt
€150 per person
```

---

# IMPORTANT

Never hard-delete expenses.

Instead use:

```txt
archived_at
```

Maintaining history is important.

---

# 12. Calendar Architecture

# IMPORTANT

Do not build a complex calendar system.

The calendar is simply:

> A visual representation of trips and activities.

---

## Trip Timezone

**Superseded in v1.39.0 — see "Floating wall-clock times" above.** There is no user-facing trip timezone. Times are floating wall-clock digits and display verbatim everywhere; the `trips.timezone` column is filled silently from the creator's device and read only by the server-side reminder job.

---

# 14. PII & Sensitive Data Security Pattern

Use this pattern whenever a feature stores personally identifiable information (PII) or sensitive data that must be protected even if the database is breached (e.g., passport numbers, ID numbers, financial data).

## 4-Layer Defense Model

| Layer | Mechanism | Protects Against |
|-------|-----------|-----------------|
| **Database** | pgcrypto AES-256 column encryption + Vault key + SECURITY DEFINER RPCs | DB breach, stolen backups, raw SQL access |
| **Network** | HTTPS/TLS (Supabase default) | MITM, eavesdropping |
| **Application** | `staleTime: 0, gcTime: 0` on TanStack Query — zero caching for sensitive queries | Device theft, memory inspection |
| **UX** | Biometric/PIN gate via `expo-local-authentication`, masked field values, auto-hide timers | Shoulder surfing, unlocked device |

## Database Layer Rules

### Encryption
- Encrypt sensitive fields as `BYTEA` using `extensions.pgp_sym_encrypt(value, key, 'cipher-algo=aes256')` — **the `cipher-algo=aes256` option is mandatory and must be passed explicitly.** pgcrypto silently defaults to `aes128` when no options string is given; a bare `pgp_sym_encrypt(value, key)` call does not match this document's "AES-256" claim even though it looks correct. (`pgp_sym_decrypt(value, key)` needs no matching option — it reads the cipher from the PGP packet header — so this has no effect on read paths or on rows encrypted before this rule existed.)
- Store the encryption key in `vault.secrets` via `vault.create_secret()` (NOT direct `INSERT INTO vault.secrets`)
- Access the key through a `private.get_X_encryption_key()` SECURITY DEFINER helper that reads `vault.decrypted_secrets`
- Never write a decrypted value into a *different*, non-encrypted table or column — e.g. a notification preview, an audit log free-text field, an analytics event. Doing so leaks the plaintext outside the encrypted column even though the original column is untouched, defeating the entire control. If a decrypted preview must be surfaced elsewhere (push notification body, etc.), decrypt it on demand at the point of use and never persist the result — see `get_chat_push_preview()` (`supabase/migrations/20260727100000_chat_notification_no_plaintext.sql`) for the pattern.

### RLS — Deny Direct Writes
Tables with encrypted columns must have INSERT/UPDATE/DELETE policies that deny all direct writes, with **no exceptions** — this must be done in the same migration that introduces the encrypted column, not deferred:
```sql
-- Prevent direct writes — all mutations go through SECURITY DEFINER RPCs
CREATE POLICY "deny_direct_insert" ON public.sensitive_table
  FOR INSERT WITH CHECK (false);
```
This forces all writes through vetted SECURITY DEFINER functions. RLS — not "the app only calls the RPC" — is the actual trust boundary: anyone holding a valid session can call PostgREST/`supabase-js` directly, bypassing the app entirely. Without this policy, a client can write raw, un-encrypted bytes straight into the "encrypted" column, and any other row-owner's direct `SELECT` reads it back as plaintext with no key needed. This exact gap previously existed on `trip_messages` (encrypted in `20260719100000` but not locked down until `20260727110000` — the table was retrofitted with encryption without adding the matching deny-write policies from this rule) — when retrofitting encryption onto an existing table, this policy change is not optional just because the table "already has RLS".

### SECURITY DEFINER RPCs
Every RPC that reads or writes encrypted data must use:
```sql
CREATE OR REPLACE FUNCTION public.my_rpc(...)
RETURNS ...
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
```
- `SECURITY DEFINER` — runs as function owner (postgres), bypassing RLS, enabling Vault key access
- `SET search_path = ''` — prevents schema injection attacks

### Input Validation in RPCs
Validate all inputs inside the RPC, not just at the Zod layer:
- Trim whitespace on all text inputs
- Validate format with regex (e.g., ISO alpha-2 country codes: `^[A-Z]{2}$`, dates: `^\d{4}-\d{2}-\d{2}$`)
- This defends against clients that bypass the mobile app's Zod validation

## Application Layer Rules

### No Caching for Sensitive Queries
```typescript
// CORRECT — sensitive data never persists in memory after component unmounts:
useQuery({
  queryKey: ['sensitiveData'],
  queryFn: fetchSensitiveData,
  staleTime: 0,
  gcTime: 0,
});
```

### Conditional Fetching
Only fetch sensitive data after authentication has been confirmed:
```typescript
useQuery({
  queryKey: ['travelDocuments'],
  queryFn: getMyTravelDocuments,
  enabled: isUnlocked, // only fetch after biometric gate passes
  staleTime: 0,
  gcTime: 0,
});
```

### Form Memory Clearing
Clear sensitive form fields when a modal closes:
```typescript
useEffect(() => {
  if (visible) {
    reset({ ...document }); // pre-populate
  } else {
    reset(); // clear sensitive data from memory
  }
}, [visible, document]);
```

## UX Layer Rules

### Biometric Gate
Wrap sensitive content in a `<BiometricGate>` that calls `LocalAuthentication.authenticateAsync()`.
- Never silently bypass when hardware is unavailable — show an Alert warning, then offer bypass
- Trigger re-lock when the app moves to the background via `AppState.addEventListener`

### Auto-Hide Timer
For any "revealed" sensitive value (tap-to-show), start a `setTimeout` to re-mask after 30 seconds:
```typescript
useEffect(() => {
  if (!revealed) return;
  const timer = setTimeout(() => setRevealed(false), 30_000);
  return () => clearTimeout(timer);
}, [revealed]);
```

### AppState Locking Pattern
```typescript
const appStateRef = useRef<AppStateStatus>(AppState.currentState);
useEffect(() => {
  const sub = AppState.addEventListener('change', (next) => {
    if (appStateRef.current === 'active' && (next === 'background' || next === 'inactive')) {
      setUnlocked(false); // lock on background
    }
    appStateRef.current = next;
  });
  return () => sub.remove();
}, []);
```

All `activity_date`, `start_time`, and `end_time` values are stored without a timezone and shown exactly as stored (floating wall-clock times — see "Floating wall-clock times").

---

## Calendar Views

### Trip Calendar
Only displays the current trip.

---

### Global Calendar
Displays all shared events.

---

## No External Sync in V1

No:
- Google Calendar sync
- Apple Calendar sync
- Outlook sync

---

# 13. Shopping & Recipe System

## Core Principle

Recipes generate shopping items.

---

## Flow

```txt
Create recipe
→ Define ingredients
→ Automatically add ingredients to shopping list
```

---

# IMPORTANT

Shopping items must:
- remain editable by the user
- auto-sync with their source recipe ingredient when it changes

---

## Duplicate Ingredient Handling

When a recipe is added to a shopping list and one or more of its ingredients already exist as items in that list, the following rules apply:

### Matching Logic
Two items are considered duplicates if their `title` matches case-insensitively AND their `unit` matches (or both have no unit).

### Resolution Behavior

**If a match is found:**
- The existing item's `quantity` is incremented by the recipe ingredient's quantity
- The existing item retains its current `status`
- The existing item gains the `source_recipe_id` reference only if it did not already have one
- Merged items do NOT get `source_ingredient_id` set (they are detached from auto-sync)
- A toast is shown: "3 items merged with existing list entries"

**If no match is found:**
- A new `shopping_item` is created with `source_recipe_id` and `source_ingredient_id` set

### Auto-Propagation of Ingredient Changes

When a recipe has been added to one or more shopping lists, subsequent ingredient changes propagate automatically:

- **Ingredient added:** A new shopping item is created in every linked shopping list. The quantity is scaled using the same ratio that was used when the recipe was first added (derived from existing linked items).
- **Ingredient updated (title, quantity, unit):** All shopping items linked via `source_ingredient_id` are updated with the new values (quantity is scaled).
- **Ingredient deleted:** All shopping items linked via `source_ingredient_id` are soft-deleted (`deleted_at` is set).

The scale factor is derived at propagation time by comparing a linked shopping item's quantity to its source ingredient's quantity. If no scalable pair exists, scale defaults to 1.

Merged items (those without `source_ingredient_id`) are NOT affected by auto-propagation and can be freely edited.

### Recipe Deletion
If a recipe is deleted:
- Its ingredients are NOT removed from the shopping list
- Items with `source_recipe_id` referencing the deleted recipe have that field set to `NULL` (`ON DELETE SET NULL`)
- Items with `source_ingredient_id` referencing deleted ingredients have that field set to `NULL` (`ON DELETE SET NULL`)
- This ensures shopping list continuity even after recipe removal

---

# 14. Deep Links & External URLs

## Supported Links

- Booking.com
- Airbnb
- Google Maps
- websites
- restaurant pages
- ticket links

---

## Expected Behavior

On mobile:
- open the native app if available
- otherwise open the browser

---

# IMPORTANT

Validate URLs.

Do not allow unsafe or unvalidated URL injection.

---

# 15. Security Architecture

# IMPORTANT

Supabase RLS (Row Level Security) MUST be implemented correctly.

---

## RLS Rules

Users may:
- only view trips they belong to
- only access groups where membership exists

---

## Critical Tables

RLS is especially important for:
- expenses
- votes
- participants
- invite tokens

---

## Never Trust

Never rely on:
- frontend-only role checks

Always enforce permissions at the database level.

---

## Invite Token Security

Invite tokens must be treated as sensitive credentials.

### Token Generation
- Tokens are generated as cryptographically random UUIDs or 32-character hex strings (use `crypto.randomUUID()` or equivalent)
- Tokens are never derived from predictable values (user id, timestamp, trip id)

### Token Expiry
- Every invite token has a mandatory `expires_at` timestamp
- Default expiry: **7 days** from creation
- Organizers may choose shorter expiry windows: 1 hour, 24 hours, 7 days
- Expired tokens must be rejected server-side via RLS policy and/or Edge Function validation
- Expired tokens are never cleaned up on the frontend — expiry is always enforced server-side

### Token Revocation
- Organizers can revoke any active token at any time
- Revoked tokens set `revoked_at = NOW()`
- Revoked tokens are rejected with the same error as expired tokens (no information leakage)

### Token Use Limits
- `max_uses` can optionally cap the number of times a token can be used
- `use_count` is incremented atomically on each valid use
- Once `use_count >= max_uses`, the token is rejected

### Token Exposure
- Tokens are never stored in plain URLs in logs, analytics events, or error reports
- Invite links take the form: `vacationist://join?token=<token>` — the token is the only parameter

---

## Input Sanitization

- All user-submitted text (titles, descriptions, notes, URLs) must be validated server-side
- URL fields (external_url, maps_url) must be validated against an allowlist of safe schemes (`https://` only)
- No raw HTML is accepted or rendered anywhere in the app
- Zod schemas must enforce maximum string lengths on all text inputs:

```txt
title:        max 100 characters
description:  max 1000 characters
notes:        max 500 characters
url:          max 2048 characters
```

---

## Rate Limiting

- Invite token generation is rate-limited: max 10 tokens per organizer per trip per hour
- Vote submissions are rate-limited: max 60 votes per user per hour per trip (prevents automated abuse)
- Rate limiting is enforced via Supabase Edge Functions or RLS helper functions
- Clients that exceed rate limits receive a `429` response with a human-readable message

---

# 16. Performance Strategy

# IMPORTANT

Vacationist can become data-heavy very quickly.

---

## Rules

### 1. Avoid Massive Nested Queries

---

### 2. Implement Pagination Early

---

### 3. Use Lazy Loading

---

### 4. Use Realtime Sparingly

---

### 5. Virtualize Large Lists

---

### 6. Cap Background Fan-Outs

`useTripOfflinePrefetch` warms ~20 queries on trip open — run them through
`runWithConcurrency(tasks, 4)` (`apps/mobile/src/utils/concurrency.ts`), never a bare
`Promise.all`/`allSettled` over the whole list. A 20-wide burst of network + JSON-parse work is a
real memory/CPU spike on a mid device (v1.37.3). Same rule for any future "prefetch everything"
helper.

---

# 17. UX Principles

# EXTREMELY IMPORTANT

The success of the product heavily depends on UX quality.

---

## Principles

### 1. Mobile-First

---

### 2. Minimize Clicks

---

### 3. Large Touch Targets

---

### 4. Prefer Bottom Sheets

---

### 5. Avoid UI Overload

---

### 6. Progressive Disclosure

Show basics first.
Advanced details should appear later.

---

# 18. Design System

## Visual Philosophy

Vacationist targets users in their mid-20s to late 30s who are familiar with modern apps like Linear, Notion, and Airbnb. The UI should feel:

- **Dark-native** — the primary experience is dark mode; light mode is secondary
- **Spacious** — content breathes; no cramped layouts
- **Precise** — clean type, consistent spacing, no decorative clutter
- **Collaborative** — visual indicators of group presence and shared state

Avoid:
- Overly playful or cartoon-like elements
- Cluttered interfaces with excessive icons
- Social media aesthetics
- Enterprise grid-heavy layouts

---

## Color System

See Section 2 for the full color palette definition.

All colors are registered as NativeWind theme tokens. No hardcoded hex values in component files.

### Semantic Usage Guide:

```txt
Backgrounds:       bg-background (screens), bg-surface (cards), bg-surface-elevated (sheets)
Interactive:       bg-primary (buttons, active tabs), text-primary (links, actions)
Status – Success:  text-success, bg-success/10
Status – Warning:  text-warning, bg-warning/10
Status – Error:    text-danger, bg-danger/10
Text hierarchy:    text-text-primary, text-text-secondary, text-text-muted
Borders:           border-border
```

---

## Component Standards

### Buttons

Three variants:
- **Primary** – solid violet background, white label, 12px radius, 48px height minimum
- **Secondary** – transparent background, violet border, violet label
- **Ghost** – no border, no background, used for inline actions only

All buttons: minimum 48px touch target height.

---

### Cards

- Background: `bg-surface`
- Border: `border border-border`
- Radius: `rounded-md` (12px)
- Padding: `p-md` (16px)
- Shadow: none (flat design)

---

### Bottom Sheets

Used for: creating items, editing details, viewing vote breakdowns, confirmation actions.

- Background: `bg-surface-elevated`
- Top radius: `rounded-t-lg` (20px)
- Handle bar: 4px × 36px, color `bg-border`, centered
- Drag-to-dismiss: enabled
- Backdrop: `bg-background/80` with blur

**Every sheet must use `<SwipeToDismiss>`** (`apps/mobile/src/components/SwipeToDismiss.tsx`).
It renders the `flex-1 justify-end` container + scrim + panel and owns the swipe-down gesture
(react-native-gesture-handler + reanimated). Shape:

```tsx
<Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
  {/* optional <KeyboardAvoidingView behavior="padding" className="flex-1"> */}
  <SwipeToDismiss
    onDismiss={handleClose}                         // the sheet's LOCAL close (form reset etc.), never the raw onClose
    className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
    style={{ paddingBottom: Math.max(insets.bottom, 32) }}
  >
    <View className="items-center mb-md"><View className="w-[36px] h-[4px] rounded-full bg-border" /></View>
    {/* header + body */}
    <SheetScrollArea>                                {/* wrap the ONE outermost scrollable */}
      <ScrollView …>{/* … */}</ScrollView>
    </SheetScrollArea>
  </SwipeToDismiss>
</Modal>
```

- **Down-only drag**, from the grabber / header / any non-scrolling area. A drag inside a
  `<SheetScrollArea>`-wrapped scrollable scrolls instead. Thresholds + the pure decision function
  live in `apps/mobile/src/utils/sheetGesture.ts` (`shouldDismissSheet`, unit-tested).
- **`<SheetScrollArea>`** wraps the single outermost `ScrollView`/`FlatList` and must have the
  scrollable as its **direct** child. `BoundedVirtualList` self-registers, so lists built on it
  need no wrapper. Sheets with no scrollable need only `<SwipeToDismiss>`.
- **Native only.** On web (`SwipeToDismiss.web.tsx` / `SheetScrollArea.web.tsx`) these are plain
  passthroughs — react-native-gesture-handler stays out of the web bundle; web keeps tap-scrim /
  Cancel-button dismissal.
- **`max-h-[NN%]` is required** on the panel `className` (85–92%) so a tall sheet's grabber never
  goes off-screen and unreachable.
- Excluded from the gesture by design: `ForceUpdateGate`, `OfflineReauthGate`
  (non-dismissible), and the iOS tray in `DateTimePickerField` (the native date wheel owns
  vertical drag).

**Every sheet that collects a discardable draft must resist accidental closing.** If the form has
unsaved input, closing shows an inline "Discard changes?" bar (replacing the body, panel still
visible) instead of closing; with no unsaved input, closing stays immediate. Built once as
`useDiscardGuard()` (`apps/mobile/src/hooks/useDiscardGuard.ts`) +
`<DiscardConfirmBar>` (`apps/mobile/src/components/DiscardConfirmBar.tsx`), first for
`CreateExpenseSheet`/`EditExpenseSheet` (v1.39.6) and rolled out to every other input-collecting
sheet (v1.39.8). Shape:

```tsx
const hasUnsavedInput = isDirty || priceText !== initialPriceText;   // RHF isDirty + any non-Controller text mirror
const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
  useDiscardGuard({ visible, hasUnsavedInput, onClose: handleClose });   // handleClose = the sheet's LOCAL close

<Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
  <SwipeToDismiss {...swipeProps} className="…" style={…}>
    <grabber />
    {discardConfirmVisible ? (
      <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
    ) : (
      <>{/* header Cancel -> onPress={requestClose}; body unchanged */}</>
    )}
  </SwipeToDismiss>
</Modal>
```

- `requestClose` is the ONE handler for all three close surfaces: `Modal.onRequestClose` (Android
  back button), the header Cancel/X button, and (via `swipeProps`) the swipe-down gesture and
  backdrop tap inside `<SwipeToDismiss>`. Never let any of the three call the raw `onClose` prop
  or `handleClose` directly once a sheet has this guard — that reintroduces the exact "half the
  Edit sheets silently discard on a stray swipe" bug this fixed.
- **What counts as unsaved input:** `formState.isDirty` covers RHF Controller fields. OR in any
  local-state text mirror the form has outside a Controller (`priceText`, `costText`,
  `quantityText`, staged files) compared against its initial value. Exclude purely presentational
  state (picker-visible flags, a delete-confirm toggle) — flipping a UI mode without typing
  anything is not lost work. For a non-RHF sheet (plain `useState` form), hand-roll the comparison
  against each field's empty/initial value; use `sameMembers()`
  (`apps/mobile/src/utils/sheetDirty.ts`) for an array/Set field.
- **Not every sheet needs this.** Instant-commit pickers (a tap selects and the result is already
  applied — `OptionPickerSheet`, `CurrencyPickerSheet`, `CalendarPickerSheet`, `VoteSheet`) and
  view-only/action-list sheets (`InfoSheet`, `ViewNoteSheet`, `MessageActionsSheet`) have nothing
  to lose on close — leave them as plain `<SwipeToDismiss onDismiss={onClose}>`. A multi-select
  sheet with its own explicit Confirm button (`PassengerSelectSheet`) gets the guard keyed on the
  selection diverging from its initial set, not on every local toggle.

---

### Vote Chips

Visual representation of vote types. Each vote has a distinct color:

```txt
must_do:        bg-success/20   text-success    icon: ⭐
like:           bg-primary/20   text-primary    icon: 👍
open:           bg-border/50    text-secondary  icon: 🤷
skip:           bg-warning/20   text-warning    icon: ➡️
group_blocker:  bg-danger/20    text-danger     icon: 🚫
```

---

### Skeleton Screens

Skeleton shimmer uses:
- Base color: `bg-surface`
- Highlight color: `bg-surface-elevated`
- Animation: left-to-right shimmer, 1.2s loop

---

### Status Badges

Compact pill badges for activity and accommodation status:

```txt
planning:   bg-primary/10   text-primary
active:     bg-success/10   text-success
completed:  bg-border/50    text-muted
archived:   bg-border/20    text-muted
```

---

## Motion and Interaction

- Screen transitions: native Expo Router slide/fade defaults
- Bottom sheet: native `Modal` slide-in; swipe-down-to-dismiss via `<SwipeToDismiss>` — panel
  follows the finger, scrim opacity interpolates with the drag, released past threshold it
  `withTiming`s out, otherwise `withSpring`s back. `GestureHandlerRootView` is mounted at
  `app/_layout.tsx` (through `src/components/GestureRoot.tsx`, a `.web.tsx` no-op on web).
- Vote selection: subtle scale pulse on tap (scale 0.95 → 1.0)
- Skeleton: linear shimmer only, no bounce or spin
- Toasts: slide in from top, fade out

No excessive animations. Motion must serve function, not decorate.

---

# 19. AI-Assisted Development Strategy

# IMPORTANT

Do NOT ask the AI assistant to build the entire app at once.

This leads to:
- chaos
- inconsistent architecture
- low maintainability

---

## CORRECT APPROACH

### Build Feature-by-Feature

For every feature:

1. Database model
2. Type definitions
3. Services
4. Queries
5. UI components
6. Screens
7. Realtime integration
8. Testing

---

## Implementation Order and Dependency Graph

The following order is mandatory. A feature must not be started until all its listed dependencies are complete.

```txt
[Foundation]
  ┌─────────────────────────────────────────────────┐
  │  Phase 0: Infrastructure                         │
  │  • Monorepo setup                                │
  │  • Supabase project + DB schema migrations       │
  │  • /packages/api – Supabase client + types       │
  │  • /packages/ui – design tokens + primitives     │
  │  • /packages/types – shared TypeScript types     │
  │  • /packages/utils – dayjs setup, formatting     │
  │  • Expo project + Expo Router structure          │
  │  • NativeWind config + Tailwind theme tokens     │
  │  • Global error boundary + toast system          │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 1: Auth]
  Depends on: Phase 0
  ┌─────────────────────────────────────────────────┐
  │  • Supabase Auth (Google OAuth + Magic Links)    │
  │  • Guest access model                            │
  │  • Invite token system                           │
  │  • users table + RLS                             │
  │  • Session store (Zustand)                       │
  │  • Auth screens: Login, Magic Link, Join Trip    │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 2: Trips]
  Depends on: Phase 1 (Auth)
  ┌─────────────────────────────────────────────────┐
  │  • trips table + RLS                             │
  │  • trip_members table + RLS                      │
  │  • Create / edit / archive trip                  │
  │  • Trip list screen                              │
  │  • Trip detail screen (shell + tab bar)          │
  │  • Member management                             │
  │  • Role enforcement (organizer / participant /   │
  │    guest) in UI and RLS                          │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 3: Activities]
  Depends on: Phase 2 (Trips)
  ┌─────────────────────────────────────────────────┐
  │  • activities table + RLS                        │
  │  • activity_votes table + RLS                    │
  │  • Create / edit / delete activity               │
  │  • Activity list screen                          │
  │  • Activity detail screen                        │
  │  • Voting system (cast + view votes)             │
  │  • Vote finalization logic                       │
  │  • voting_open flag enforcement                  │
  └─────────────────────────────────────────────────┘
         │
         ├──────────────────────────────────┐
         ▼                                  ▼
[Phase 4a: Accommodations]         [Phase 4b: Expenses]
  Depends on: Phase 3               Depends on: Phase 2 (Trips)
  ┌──────────────────────────┐      ┌──────────────────────────┐
  │  • accommodations table  │      │  • expenses table + RLS  │
  │  • accommodation_votes   │      │  • expense_splits        │
  │  • Create / edit /       │      │  • Expense creation      │
  │    archive accommodation │      │  • Split calculation     │
  │  • Voting system         │      │  • Expense list screen   │
  │  • Accommodation list    │      │  • Settlement tracking   │
  │    and detail screens    │      └──────────────────────────┘
  └──────────────────────────┘
         │                                  │
         └──────────────┬───────────────────┘
                        ▼
[Phase 5: Shopping Lists]
  Depends on: Phase 2 (Trips)
  ┌─────────────────────────────────────────────────┐
  │  • shopping_lists + shopping_items tables + RLS  │
  │  • Create / manage lists and items               │
  │  • Realtime subscription (item status changes)   │
  │  • Reconnection logic                            │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 6: Recipes]
  Depends on: Phase 5 (Shopping Lists)
  ┌─────────────────────────────────────────────────┐
  │  • recipes + recipe_ingredients tables + RLS     │
  │  • Create / edit recipes                         │
  │  • Ingredient → shopping list sync               │
  │  • Duplicate merge logic                         │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 7: Calendar]
  Depends on: Phase 3 (Activities), Phase 2 (Trips)
  ┌─────────────────────────────────────────────────┐
  │  • Trip calendar view (activities by date)       │
  │  • Global calendar view (all trips)              │
  │  • Floating wall-clock date rendering            │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 8: Notifications]
  Depends on: Phase 3, Phase 4a, Phase 4b, Phase 5
  ┌─────────────────────────────────────────────────┐
  │  • notifications table + RLS                     │
  │  • notification_preferences + RLS               │
  │  • Expo Notifications setup + token registration │
  │  • Notification dispatch logic (batching)        │
  │  • In-app notification center                    │
  │  • Per-trip preference toggles                   │
  └─────────────────────────────────────────────────┘
         │
         ▼
[Phase 9: Polish & Hardening]
  Depends on: All previous phases
  ┌─────────────────────────────────────────────────┐
  │  • Skeleton screens for all list/detail views    │
  │  • Full RLS audit across all tables              │
  │  • Rate limiting implementation                  │
  │  • Error boundary coverage                       │
  │  • Performance profiling + list virtualization   │
  │  • Guest upgrade flow                            │
  │  • Expo EAS build + OTA update configuration     │
  └─────────────────────────────────────────────────┘
```

### Dependency Summary Table

| Phase | Feature | Hard Dependencies |
|---|---|---|
| 0 | Infrastructure | None |
| 1 | Auth | Phase 0 |
| 2 | Trips | Phase 1 |
| 3 | Activities | Phase 2 |
| 4a | Accommodations | Phase 3 |
| 4b | Expenses | Phase 2 |
| 5 | Shopping Lists | Phase 2 |
| 6 | Recipes | Phase 5 |
| 7 | Calendar | Phase 3, Phase 2 |
| 8 | Notifications | Phase 3, 4a, 4b, 5 |
| 9 | Polish | All |

Note: Phases 4a and 4b can be developed in parallel. Phase 5 can also begin in parallel with Phase 4a/4b since it only depends on Phase 2.

---

# 20. How the AI Assistant Should Be Used

## Good Tasks

### Example

"Create the complete TypeScript types for the expense system based on the following schema."

---

### Example

"Create a modular React Native screen architecture for activities including TanStack Query hooks."

---

## Bad Tasks

"Build the entire app."

---

# IMPORTANT

The AI assistant should receive:
- clearly scoped tasks
- existing project structure
- explicit conventions

---

# 21. Code Standards

## TypeScript Strict Mode

Always enabled.

---

## Naming Conventions

### Components

```txt
ActivityCard.tsx
```

---

### Hooks

```txt
useActivities.ts
```

---

### Services

```txt
activityService.ts
```

---

### Types

```txt
activity.types.ts
```

---

## No Any Types

Never use:

```ts
any
```

---

# 22. Testing Strategy

## V1 Scope

Only test:
- critical business logic
- core user flows

Avoid overly large testing systems.

---

## Priority Areas

### Test:
- expense splits
- vote logic
- invite permissions
- shopping synchronization

---

## Lower Priority

- visual snapshot tests
- complex end-to-end systems

---

## Recommendation

- Vitest
- React Native Testing Library

---

# 23. Common Mistakes to Avoid

## CRITICAL MISTAKES

### 1. Excessive Realtime Usage

---

### 2. Building Too Many Features Simultaneously

---

### 3. Poor Database Modeling

---

### 4. Business Logic Only in Frontend

---

### 5. Oversized Components

---

### 6. Inconsistent Typing

---

### 7. Notification Spam

---

### 8. Too Many External Integrations

---

# 24. MVP Definition

## Vacationist V1 is successful if:

A group of friends can:
- create a trip
- compare accommodations
- plan activities
- vote collaboratively
- split expenses
- manage shopping lists
- use a shared calendar

WITHOUT:
- WhatsApp chaos
- Google Docs
- spreadsheets
- external Splitwise usage

---

# 25. Long-Term Scalability (NOT V1)

Possible future additions:
- map integration
- AI features
- public trip pages
- calendar synchronization
- smart recommendations
- chat
- image uploads
- realtime presence systems

BUT:

NOT in V1.

---

# 26. Final Architecture Philosophy

Vacationist V1 should be:

## Simple
## Stable
## Collaborative
## Fast
## Mobile-First
## Modular

NOT:
- overly complex
- enterprise-heavy
- AI-centric
- integration overloaded

---

# 27. Final Engineering Conclusion

The biggest challenge of Vacationist is NOT:
- technology
- scalability
- infrastructure

Instead, it is:
- UX
- group dynamics
- clarity
- simplicity
- clean data structures

If those areas are executed well, Vacationist has strong potential as a highly compelling collaborative travel and leisure planning platform.
