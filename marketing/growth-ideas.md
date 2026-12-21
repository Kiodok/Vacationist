# Vacationist — Growth Loop Ideas (Guest Conversion → Network Effects)

*Idea bank, not scheduled. Written up 2026-12-02 so a future session can pick a piece and run
`/plan` on it. Nothing here is committed to — the Tech Lead decides if/when any of it gets built,
each following the normal layer build order (DB → Types → Service → Hook → Component → Screen).*

**Relationship to other growth docs:** `growth-plan-2026-q4.md` is the live, sequenced roadmap
(SEO, Product Hunt, review harvesting) and its own **Phase 5** is a separate idea bank for
*outward* sharing (a public read-only trip page, shareable Highlight cards) — surfaces for people
who will never collaborate on a trip. This doc is about the opposite edge of the funnel: people who
*did* join a trip (as a guest) and the mechanics that turn that into compounding growth. Read both;
they don't overlap.

---

## 1. Where this comes from

This session started from a 60-day sign-ups report (`scripts/signups-report.mjs`, new) and a
follow-up correlation between real sign-ups and guest identities. That analysis found:

- **Guest→real-account conversion was 0%, exactly** — not "slow," structurally impossible.
  `public.users.is_guest` could never flip to `false` (a trigger unconditionally blocked it on
  every caller) and `trip_members.role` could never leave `'guest'` either. Fixed in **v1.40.0**
  (`finalize_guest_account_upgrade()` RPC — see `engineering/supabase.md`, 2026-12-02 entry, and
  the `v1-40-0-batch` skill once written).
- v1.40.0 also shipped three nudges (a restriction-wall replacement, a post-contribution overlay,
  an end-of-trip "keep your access" notification) and two new funnel events,
  `guest_upgrade_prompted` / `guest_upgrade_succeeded`, so the *first half* of the loop — guest
  becomes a real account — is now both possible and measurable.

**What's still open, and what this doc is for:** fixing the first half doesn't, by itself, produce
compounding growth. A real network/referral loop needs the *second half* too — a converted guest
going on to organize their own trip and invite their own friends — and that half is completely
unbuilt and uninstrumented. Section 2 covers closing that loop. Section 3 goes further: product
features that would make Vacationist a genuine **network effect**, not just a working referral
loop — distinguished carefully, because they're different mechanisms with different payoffs.

**Terminology, used precisely below:**
- **Referral / viral loop** — an *acquisition* mechanic. One user's action (inviting) brings in
  another user. Measured by a k-factor (invites sent × accept rate × conversion rate per user).
  Can run out of steam even at k close to 1 if a step in the chain is weak.
- **Network effect** — the product gets *more valuable to everyone* as the total user base grows,
  independent of any single invite. ("Are my friends already here?" gets a better answer every
  month, with zero effort from any one user.) This is the stronger, compounding kind of growth —
  and only one idea below (3.1) actually qualifies as one.

---

## 2. Closing the loop: from converted guest to new organizer

The mechanics that exist today (v1.40.0) get a guest to a real account. Nothing currently nudges
that *newly real* account toward becoming an inviter themselves — the loop still dies at depth 1,
just one step later than before the fix. Ideas, roughly by expected leverage vs. build cost:

### 2.1 — A post-upgrade CTA, distinct from the generic nudge *(cheapest)*

`guest_upgrade_succeeded` (now firing in `useAuthInit.ts`, both bootstrap paths) is a
higher-intent moment than the generic `planning_nudge` cron ("Ready for your next trip?") — the
account didn't exist a moment ago. A one-time prompt right after conversion (Profile tab banner or
a toast) reusing copy close to the pre-v1.40.0 `guest_nudge` ("Create your own trip — it's free!")
is now *actually actionable* for this exact user, which it wasn't when a still-guest recipient saw
it. No new schema — a client-side check on `is_guest` having just flipped, same signal
`useAuthInit.ts` already computes for the cache-invalidation call.

### 2.2 — Carry over the friend group *(cheap, high expected lift)*

The converted user already has a `trip_members` list from the trip they were just a guest on. When
they create their first trip, pre-filling "invite the same people" (one tap, not re-typing a whole
invite list) removes the single biggest piece of friction in becoming an organizer. Entirely
buildable from data that already exists — no new table, just a different default on the existing
create-trip → invite flow.

### 2.3 — A frequency-capped startup banner *(cheap, deliberately non-blocking)*

**Mechanic.** A dismissible, snoozable banner surfaced at app open — not a modal, not blocking —
specifically to extend reach beyond guests who happen to hit a restriction wall or make a
contribution. Parameters, decided by the Tech Lead (2026-12-02):

- **First appearance after the 3rd app open**, not the 1st or 2nd — a guest's first couple of
  sessions should be pure "look around," no nudge at all, consistent with the zero-friction entry
  being the thing that sets Vacationist apart from every other group-trip app.
- **Snoozable for 2 weeks** — dismissing it suppresses it entirely for that window, not just for
  the current session. A guest who dismisses it twice in a row should not feel nagged.
- **Non-blocking, always dismissible** — never an interstitial the guest must act on before using
  the app. This is the hard constraint: the moment this becomes a wall instead of a banner, it
  stops being compatible with the frictionless-join value prop and should not ship as designed.

**Why this slot specifically, not a modal:** it reaches guests who open the app, browse, and leave
without voting/adding anything — the one gap the v1.40.0 nudges (wall-replacement, post-contribution
overlay, end-of-trip notification) don't cover, since all three require the guest to either hit a
restriction or take an action first. A banner at open is the only touchpoint in this list that
doesn't depend on the guest doing anything beyond opening the app.

**Build sketch (theoretical — not planned):** an app-open counter and a snooze timestamp in MMKV,
same storage already used for the per-trip contribution-nudge dedupe (`guestContributionNudge.ts`)
— no new persistence mechanism needed, just a new key. Shown only for `is_guest` users, likely on the tab-bar home screen rather than globally,
so it doesn't fight with `GuestContributionNudgeOverlay` for the same screen space on a trip detail
page. Would need its own `guest_upgrade_prompted` call site (the event name already exists — see
Section 1) so Section 4's cohort analysis can tell which of the four touchpoints (wall, contribution
overlay, end-of-trip, this banner) is actually driving conversions, not just that conversions
happened.

### 2.4 — A "sleeper" nudge for converted-but-dormant users *(needs data first)*

Track `guest_upgrade_succeeded` users who haven't fired `trip_created` within some window
(14–30 days, TBD once there's a distribution to look at) and nudge them specifically. Their
activation signal is different from someone who signed up directly (they already know the product
from the inside), so folding them into the existing generic `planning_nudge` cron under-targets
them. **Blocked on data**: need weeks of `guest_upgrade_succeeded` → `trip_created` cohort data
before picking a sensible window — see Section 4.

---

## 3. Richer group features — which ones are *real* network effects

Asked directly: do the mechanics above add up to a network effect? No — at best, a fully-working
version of Section 2 is a strong referral loop (every real step still routes through one person
inviting another). A true network effect needs the product to get better **as the total user base
grows**, not just as one group's usage deepens. Ranked:

### 3.1 — "See which of your contacts already use Vacationist" — **Parked 2026-12-16, not rejected on merit**

**Mechanic (unchanged, kept for context).** Classic contact-graph matching (WhatsApp/Instagram's
playbook): with consent, hash the user's phone contacts / email addresses and match against
existing `public.users` rows (hashed server-side, never raw contacts persisted). Surface "3 of your
contacts are already on Vacationist" at sign-up and at invite-creation time, with a one-tap "add
them as a member, not a guest" path (they already have an account — no need to route them through
the guest flow at all).

**Why this is the one that compounds (still true):** the answer to "are my friends here?" gets
strictly better every time *anyone* signs up, with zero extra effort from the person asking. That's
the actual definition of a network effect — contrast with Section 2, where the loop only fires
because one specific person took one specific action.

**Verdict:** Tech Lead decision, 2026-12-16 — **park this entirely, build nothing.** `/plan`-stage
research (see `.agents/skills/contact-matching-parked/SKILL.md` for the durable version of this
write-up) found a store-policy blocker this doc predates, on top of the privacy lift it already
flagged. Two parameters were recorded in case it's ever revived:
- **Scope, if revived: picker-based only.** The user selects specific contacts via the system
  picker; nothing is matched in bulk. The "3 of your contacts are already here" automatic discovery
  moment — the actual mechanism that makes this a network effect rather than a referral loop — does
  not survive that scope change, which is the main reason parking beats scoping down.
- **Discoverability, if revived:** `users.contact_discoverable` defaults `TRUE`, with a Profile
  toggle to opt out. (GDPR basis: legitimate interest, Art. 6(1)(f), plus an Art. 21 opt-out.)

**Store-policy findings (dated, so staleness is visible later):**
- **Google Play's Contacts Permission policy, in force 2027-01-27**, reserves broad
  `READ_CONTACTS` for apps that cannot function without it and requires a Play Console declaration
  to justify it; invite / referral / "find friends" features are explicitly named as *not*
  sufficient justification. Apps must otherwise use the permission-free Android Contact Picker.
  (`MANAGE_CONTACTS` has its own, later deadline — 2027-08-25 — and doesn't apply here; noted so the
  two aren't confused.)
- **Apple App Store Review Guidelines 5.1.1** (contextual request, specific purpose string) and
  **5.1.2** (no address-book upload/retention for friend-finding — must use the system contact
  picker) are the parallel iOS constraint. iOS 18+ Limited Contacts Access means even a granted
  "full access" prompt degrades to a user-chosen subset, so bulk matching degrades there too, not
  just on Android.
- **The app ships no contacts code today** — `expo-contacts` is not a dependency; there is no
  `READ_CONTACTS`, no `NSContactsUsageDescription`. Current exposure to the January 2027 deadline
  is zero.
- **Even the compliant (picker-based) design has a real cost.** `expo-contacts`'
  `presentContactPickerAsync` resolves the picked contact via `getContactById`, which queries the
  whole `ContactsContract.Data` table rather than the URI the picker granted — so it still trips
  `READ_CONTACTS` on Android (a known, unfixed Expo bug, acknowledged by the Expo team). A
  policy-compliant picker-based build would need a thin custom native module — precedent:
  `apps/mobile/modules/expo-restore-credentials` (Kotlin + Swift, full store build, never OTA) — to
  read the picker-granted URI directly. Real engineering cost for a feature that, at picker scope,
  no longer produces the discovery moment that justified building it.

**Legal findings (the expensive-to-re-derive part):**
- **BGH, 14.01.2016, I ZR 65/14 "Freunde finden"** — the German Federal Court of Justice held that
  Facebook's invitation emails to people who weren't members were *unzumutbare Belästigung* under
  §7 UWG, **and** that the import screen's framing ("Sind deine Freunde schon bei Facebook?") was
  misleading under §5 UWG because it didn't disclose that imported contacts would be evaluated and
  non-members contacted. Directly on point for a DACH-first app: any revival must **never** contact
  a non-matching contact (no email, no SMS, no auto-generated "invite your other contacts"), and the
  consent screen must say plainly, before any read, that contacts are hashed, compared, discarded,
  and that nobody who isn't already a user is ever contacted.
- **GDPR / revFADP.** The operator is in Switzerland, so GDPR applies extraterritorially (Art.
  3(2)) alongside the revised FADP. Hashed emails/phone numbers are pseudonymous, not anonymous —
  still personal data. Matched *users* are the easier half (legitimate interest + opt-out, per the
  Discoverability parameter above). Non-user contacts are the hard half: their data is processed
  with no consent from them, so the only defensible posture is hash-on-device (or hash-then-discard
  server-side), never log or persist a non-matching hash, and never contact them — which is also
  exactly what §7 UWG above requires.
- **Google Play's Prominent Disclosure & Consent requirement** — an in-app disclosure plus an
  affirmative tap, required *before* any contact read; a privacy-policy paragraph alone does not
  satisfy it. Substantively the same disclosure the BGH §5 UWG holding demands, so one screen could
  satisfy both if this is ever built.
- **"Must the app be declared as Social Media in Play / App Store?" — No.** Store categories (Play
  "Travel & Local", App Store "Travel") are developer-chosen listing taxonomy; no policy reclassifies
  an app for matching contacts. What a revival *would* change is paperwork, not category: a new
  **Contacts** row in the Play Data Safety form (and in `engineering/play_data_safety.md`, per the
  GEMINI.md rule), a **Contacts** entry in Apple's App Privacy label, a Play Contacts declaration if
  broad access were ever requested, and new purpose strings in `app.config.ts`. Worth a glance on
  revival, though unrelated to this feature: the IARC content-rating questionnaire's
  user-interaction/UGC answers and Apple's age-rating questions already cover trip chat, so a
  contacts feature wouldn't newly trip them.
- **DSA** — unaffected either way: closed-group collaboration and interpersonal messaging sit
  outside the online-platform duties; contact matching doesn't make Vacationist a public
  dissemination service.

**What a revival would reuse (so the re-plan is cheap):** `invite_users_to_trip` /
`get_recent_collaborators` (`supabase/migrations/20261212100000_recent_collaborators_trip_invite.sql`)
already implement "add an existing account directly as a member, not a guest" — the payoff half of
3.1 is built and shipping in v1.41.0 (Section 2.2 above). The surface would be a third source in
`apps/mobile/src/features/trips/components/InvitePeopleSection.tsx`. Hashing needs no new dependency
(`expo-crypto` is already installed — see `features/auth/utils/appleAuth.ts`). Matching would be a
`SECURITY DEFINER` RPC over a trigger-maintained hash column, modelled on `get_recent_collaborators`,
rate-limited, returning only matches. **Carry-forward caveat:** any such endpoint is an
account-enumeration oracle, and Apple private-relay addresses (`@privaterelay.appleid.com`) will
never match a real contact entry.

**Fallback considered and not recommended:** letting an organizer type an email to check for an
existing account needs no permission and no native code, but is a bare enumeration surface and
delivers no network effect — it's Section 2's referral mechanics with extra steps, not 3.1.

**Original constraints (superseded by the above, kept for the historical record):**
- Needs a privacy-policy update (EN + DE, `docs/privacy-policy.html` §2/§3-equivalent) **before**
  a single line of contact-matching code — this reads into contacts, a materially bigger consent
  ask than anything currently in the app. Treat this the same way the account-deletion retention
  table is treated: docs and code land together, not code-then-paperwork.
- Matching key must be a hash (phone number / lowercased email → SHA-256 or similar) compared
  against a precomputed hash column on `public.users` — never raw contact data sent to or stored
  server-side beyond the comparison.
- `is_pro` gating is irrelevant here (no Pro tier exists — see `growth-plan-2026-q4.md`'s "two real
  gaps" section) — this is a free-tier feature regardless of monetization status.

### 3.2 — Crowd-sourced trip templates (public itinerary marketplace) — *network effect, expensive*
=> roadmap/feature/3e4005b1-c908-40c8-a29d-8f23ec15ecfe + roadmap/feature/b68ef99b-f58b-4473-8564-2716d957a503

**Mechanic.** Users (anonymously or with credit) publish an itinerary structure — "Group ski trip,
5 days, Chamonix" — as a template other users can clone into their own trip. More active users
building/polishing templates → richer library → more value for every *new* user, including ones
who never meet the original author. This genuinely compounds with userbase size, same category as
3.1.

**Why it's ranked last, not first:** needs a moderation/quality bar before it's worth shipping (an
empty or spammy template library is worse than no feature at all), a new content-browsing surface,
and — per the "no trip imagery exists" constraint already documented in `growth-plan-2026-q4.md`'s
Phase 5 — no destination photos to make a template library look appealing without new design work.
Meaningfully larger scope than everything else in this doc.

---

## 4. What to measure before building any of this

Nothing in Section 2 or 3 should be greenlit on theory alone. The concrete gate, once v1.40.0 has
real usage:

1. **Does `guest_upgrade_succeeded` even fire at a meaningful rate?** First thing to check once
   v1.40.0 is live — the whole premise of this doc depends on conversions actually happening at
   non-trivial volume.
2. **Cohort query: of users whose first identity-defining event was `guest_upgrade_succeeded`, what
   fraction later fire `trip_created`, and within what window?** This is *the* number that tells
   you whether the loop closes at all before building anything in Section 2. If it's already
   healthy, 2.1/2.2 are polish, not a fix. If it's near-zero, that's the actual priority, not 3.1.
3. **Only once (2) has a real answer** does it make sense to size 3.1 — a true network effect is
   the more expensive, more foundational bet, and shouldn't jump the queue ahead of validating that
   the referral loop it would accelerate actually exists yet.

---

## 5. Suggested sequencing, if pursued

1. Ship v1.40.0, wait for real usage, run the Section 4 cohort query.
2. If the loop shows signs of life: 2.1 + 2.2 (cheapest, reuse existing data/flows).
3. **3.1 is parked (2026-12-16) — see its section above.** Not sequenced; revisit only if the
   store-policy picture around contact pickers changes, or a picker-scoped design is independently
   judged worth the engineering cost without the "3 of your contacts" discovery moment.
4. 2.2, 2.3, 3.3 — all genuinely good ideas, all explicitly **not** sequenced yet; each
   needs its own `/plan` once there's data or a decision to build on.

## Open questions for the Tech Lead

- ~~Is contact-graph matching (3.1) something the Tech Lead wants to pursue at all, given the
  privacy-policy and consent-flow lift?~~ **Answered 2026-12-16: parked.** See 3.1's section above
  for the full store-policy and legal write-up that drove the decision.
- Should Crews (3.3) be scoped now or parked until there's evidence that the *same* friend
  group repeats across multiple trips often enough to justify the investment — that's itself a
  query worth running against existing `trip_members` data before writing any plan.
- Does "a real account can belong to a Crew" interact at all with the Pro-gating spec in
  `engineering/implementation_guide.md` once Pro ships? Worth a sentence in that spec rather than
  discovering it later, if Crews gets built first.
