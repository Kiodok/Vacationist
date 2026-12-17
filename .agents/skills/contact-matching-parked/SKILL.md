---
name: contact-matching-parked
description: Use before planning or building any contacts / address-book / "find your friends" / "see which contacts already use the app" feature, and before adding expo-contacts, READ_CONTACTS, or NSContactsUsageDescription to this app. Records why growth-ideas.md §3.1 was parked 2026-12-16 and what a future revival would need.
metadata:
  type: project
---

Contact-graph matching ("see which of your contacts already use Vacationist," `marketing/growth-ideas.md`
§3.1) was **parked 2026-12-16 by the Tech Lead — build nothing.** This was not a rejection on merit
(it's the only idea in that doc that's a genuine network effect, not just a referral loop) — it was
parked because the store-policy and legal picture around bulk contact matching makes the mechanic as
originally scoped unshippable, and a compliant redesign loses the thing that made it worth building.

**Why:**
- **Google Play's Contacts Permission policy, in force 2027-01-27**, reserves broad `READ_CONTACTS`
  for apps that can't function without it, requires a Play Console declaration to justify it, and
  explicitly names invite/referral/"find friends" features as **not** sufficient justification. Apps
  must otherwise use the permission-free Android Contact Picker. (`MANAGE_CONTACTS` has a separate,
  later deadline — 2027-08-25 — unrelated to this.)
- **Apple App Store Review Guidelines 5.1.1 + 5.1.2** parallel this: contextual purpose strings,
  no address-book upload/retention for friend-finding, must use the system contact picker. iOS 18+
  Limited Contacts Access degrades even a granted "full access" prompt to a user-chosen subset.
- **Even the compliant picker-based design has a real cost.** `expo-contacts`'
  `presentContactPickerAsync` resolves the picked contact via `getContactById`, which queries the
  whole `ContactsContract.Data` table rather than the picker-granted URI — so it still trips
  `READ_CONTACTS` on Android (acknowledged-but-unfixed Expo bug). A policy-compliant build would need
  a thin custom native module, same category as `apps/mobile/modules/expo-restore-credentials`
  (Kotlin + Swift, full store build only, never OTA) — real engineering cost for a feature that, at
  picker scope, no longer produces the "3 of your contacts are already here" automatic discovery
  moment that made it a network effect rather than a referral loop.
- **BGH, 14.01.2016, I ZR 65/14 "Freunde finden"** (German Federal Court of Justice): invitation
  emails to non-members are *unzumutbare Belästigung* under §7 UWG, and a vague import-consent
  screen that doesn't disclose non-members will be evaluated/contacted is misleading under §5 UWG.
  Directly on point for this DACH-first app.
- **GDPR/revFADP:** hashed emails/phone numbers are pseudonymous, not anonymous — still personal
  data. Matched *users* are coverable by legitimate interest (Art. 6(1)(f)) + an Art. 21 opt-out.
  Non-user contacts are the hard half — no consent from them — so the only defensible design never
  logs/persists a non-matching hash and never contacts a non-user (same conclusion as the UWG point
  above).
- **Store category is unaffected either way.** Play "Travel & Local" / App Store "Travel" are
  developer-chosen listing taxonomy; no policy reclassifies an app as "Social" for matching contacts.
  A revival would add paperwork, not a category change: a new Contacts row in the Play Data Safety
  form (`engineering/play_data_safety.md`) and Apple's App Privacy label, plus new purpose strings in
  `apps/mobile/app.config.ts`.

**How to apply:**
- If anyone (a future session, a stale memory, a re-read of `growth-ideas.md`) proposes building
  3.1 as originally scoped (bulk address-book read + hash + match), stop and point at this skill
  and the dated findings above — the blocker is a store policy taking effect 2027-01-27, not a
  stale opinion.
- If 3.1 is ever revived, the recorded parameters are: **picker-based scope only** (no bulk read),
  and **`users.contact_discoverable` defaults `TRUE`** with a Profile opt-out toggle.
- A revival reuses `invite_users_to_trip` / `get_recent_collaborators`
  (`supabase/migrations/20261212100000_recent_collaborators_trip_invite.sql`, see [[v1-41-0-batch]])
  for the "add an existing account as a real member, not a guest" half — that part already shipped
  in v1.41.0. The new surface would be a third source in
  `apps/mobile/src/features/trips/components/InvitePeopleSection.tsx`. Hashing needs no new
  dependency (`expo-crypto` is already installed, see `apps/mobile/src/features/auth/utils/appleAuth.ts`).
- Any future matching endpoint is an account-enumeration oracle by construction — rate-limit it, and
  remember Apple private-relay addresses (`@privaterelay.appleid.com`) never match a real contact.
- The app currently ships zero contacts code (no `expo-contacts`, no `READ_CONTACTS`, no
  `NSContactsUsageDescription`) — current exposure to the 2027-01-27 deadline is zero. Don't let a
  future audit treat this as an open compliance gap; it's a parked feature, not a shipped one.

See `marketing/growth-ideas.md` §3.1 for the full write-up this skill summarizes, and
[[marketing-growth-plan-q4-2026]] for where this sits in the broader growth roadmap.
