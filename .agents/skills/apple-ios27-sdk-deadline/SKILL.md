---
name: apple-ios27-sdk-deadline
description: Use when planning an EAS build profile / Xcode version bump, an Expo SDK upgrade, or responding to an App Store Connect ITMS warning about SDK version — Apple requires iOS 27 SDK (Xcode 27+) for App Store uploads starting April 2027.
---

Apple sent an App Store Connect warning (`ITMS-90725`) on the v1.39.12 (build 40) upload: the app
was built with the iOS 26.2 SDK, and starting **April 2027**, Apple will reject App Store Connect
uploads/submissions not built with the **iOS 27 SDK or later** (Xcode 27+). The build itself was
accepted — this is a forward-looking warning, not a rejection.

**Why:** This is Apple's routine annual SDK-currency requirement (every iOS/iPadOS app on the
store eventually hits this), not specific to anything in this codebase.

**How to apply:**
- No action needed now — over a year of runway as of 2026-12.
- When scheduling the next EAS build-profile or Xcode-version bump (`eas.json` build images, CI
  runners) or doing an Expo SDK upgrade pass (see [[sdk-upgrade-55]] for how those are tracked
  here), make sure the toolchain moves to Xcode 27 well before the April 2027 deadline — treat it
  as a release-planning input to fold into that work, not a standalone task.
- Revisit this note the next time `eas.json`'s build image or the Expo SDK version comes up for
  discussion.
