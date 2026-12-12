---
name: no-first-launch-tutorial
description: There is no first-launch tutorial feature in this app anymore (removed 2026-12-12). Use before adding any onboarding/first-launch modal, before touching the boot-time push-permission request in app/_layout.tsx, or when a user reports never getting notifications/nudges.
---

# No first-launch Tutorial (removed 2026-12-12)

There is no first-launch tutorial anymore. The 5-slide `TutorialModal` (mounted in
`app/(tabs)/_layout.tsx`, gated by `useTutorialSeen.ts`'s MMKV key) was deleted entirely, along
with `packages/i18n/src/locales/{en,de}/tutorial.json` and the `tutorial` i18n namespace
(`instance.ts`, `types.ts`). CLAUDE.md's old "First-Launch Tutorial" section — the rule to bump
the slide content + MMKV version key for every major feature — is gone with it, as is the
`TutorialModal` exclusion in `software_engineering_guide.md`'s swipe-to-dismiss section and the
[[sheet-swipe-to-dismiss]] skill.

**Why:** the Tech Lead reported that new users often tapped "Skip" instantly. The tutorial
rendered as a fullscreen `Modal` at the exact moment `app/_layout.tsx`'s boot effect fired
`registerForPushNotificationsAsync()` (native) / `registerForWebPushAsync()` (web) — i.e. the
OS/browser notification-permission dialog. A rushed skip tap could land on or race that dialog and
dismiss it too. The app never re-asks on its own, and (before this fix) nothing in the UI surfaced
a denied permission — so the user permanently lost push notifications and nudges with no way
back. Removing the tutorial removes the thing that was colliding with the permission prompt.

A recovery path was added at the same time, for anyone already denied before this fix (or anyone
who denies going forward): a self-hiding `NotificationPermissionBanner.tsx`
(`apps/mobile/src/features/notifications/components/`) on the Profile tab, backed by
`useNotificationPermission.ts` (`apps/mobile/src/features/notifications/hooks/`) — native
`Notifications.getPermissionsAsync()` + `canAskAgain`, web `Notification.permission`, re-read on
`AppState` active and screen focus. It renders nothing when permission is granted; otherwise shows
a re-ask button (`askable`, reuses `registerForPushNotificationsAsync`/`registerForWebPushAsync`)
or opens system settings via `Linking.openSettings()` / shows a browser hint (`blocked`). New
`profile.json` keys: `notificationPermission.*`, en+de.

## How to apply

- **Don't re-add a first-launch tutorial/onboarding modal.** If onboarding is ever requested
  again, it must not overlap the boot-time permission request in `app/_layout.tsx` — sequence it
  strictly after that effect, or better, trigger the permission ask from a later, contextual
  moment instead (e.g. after the user's first meaningful action) rather than from the same boot
  effect a fullscreen modal also covers.
- Any future feature does **not** need a "tutorial copy" step — that CLAUDE.md obligation no
  longer exists.
- If a new non-dismissible modal is ever added, re-check whether it needs the
  `ForceUpdateGate`/`OfflineReauthGate`-style swipe-to-dismiss exclusion — don't blindly restore
  the old `TutorialModal` line, it no longer applies to anything.
- If a user reports "I never get notifications/nudges," check `NotificationPermissionBanner`'s
  state on the Profile tab before assuming a server-side notification bug — OS/browser-level
  permission denial, not the app's DB-backed `NotificationPreferencesSection` (per-trip
  preferences, a different and unrelated concern), is the more likely cause for a brand-new user.

Related: [[v1-41-0-batch]] (the batch this removal folded into), [[sheet-swipe-to-dismiss]].
