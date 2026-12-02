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

### 2.3 — Clone-the-trip as a template *(medium cost)*

Lower the blank-page problem: let a converted guest start their own trip pre-populated with the
same category structure (activity types, shopping-list shape) as the one they just experienced,
instead of an empty form. Separate from 3.4's crowd-sourced template marketplace — this is a
single-trip "duplicate what I just saw," no new content-moderation surface.

### 2.4 — A frequency-capped startup banner *(cheap, deliberately non-blocking)*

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
same storage already used for `tutorial_seen_v1` (`useTutorialSeen.ts`) and the per-trip
contribution-nudge dedupe (`guestContributionNudge.ts`) — no new persistence mechanism needed, just
a new key. Shown only for `is_guest` users, likely on the tab-bar home screen rather than globally,
so it doesn't fight with `GuestContributionNudgeOverlay` for the same screen space on a trip detail
page. Would need its own `guest_upgrade_prompted` call site (the event name already exists — see
Section 1) so Section 4's cohort analysis can tell which of the four touchpoints (wall, contribution
overlay, end-of-trip, this banner) is actually driving conversions, not just that conversions
happened.

### 2.5 — A "sleeper" nudge for converted-but-dormant users *(needs data first)*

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

### 3.1 — "See which of your contacts already use Vacationist" — *the one real network effect here*

**Mechanic.** Classic contact-graph matching (WhatsApp/Instagram's playbook): with consent, hash
the user's phone contacts / email addresses and match against existing `public.users` rows
(hashed server-side, never raw contacts persisted). Surface "3 of your contacts are already on
Vacationist" at sign-up and at invite-creation time, with a one-tap "add them as a member, not a
guest" path (they already have an account — no need to route them through the guest flow at all).

**Why this is the one that compounds:** the answer to "are my friends here?" gets strictly better
every time *anyone* signs up, with zero extra effort from the person asking. That's the actual
definition of a network effect — contrast with Section 2, where the loop only fires because one
specific person took one specific action.

**Constraints, up front, before any engineering:**
- Needs a privacy-policy update (EN + DE, `docs/privacy-policy.html` §2/§3-equivalent) **before**
  a single line of contact-matching code — this reads into contacts, a materially bigger consent
  ask than anything currently in the app. Treat this the same way the account-deletion retention
  table is treated: docs and code land together, not code-then-paperwork.
- Matching key must be a hash (phone number / lowercased email → SHA-256 or similar) compared
  against a precomputed hash column on `public.users` — never raw contact data sent to or stored
  server-side beyond the comparison.
- `is_pro` gating is irrelevant here (no Pro tier exists — see `growth-plan-2026-q4.md`'s "two real
  gaps" section) — this is a free-tier feature regardless of monetization status.

### 3.2 — Persistent "Crews" (a group entity above individual trips) — *retention, not network effect*

**Mechanic.** The same friend group plans trips repeatedly today with zero continuity between
them — every new trip starts from scratch (new member list, no memory of past preferences). A
"Crew" would be a standing group identity: carried-over dietary/budget preferences, a packing-list
template, a group chat that outlives any single trip's lifecycle (the trip-scoped `trip_messages`
already exists and is encrypted — a Crew-level chat would be the same mechanism, different scope).

**Be precise about what this is:** this does *not* get more valuable as the total user base grows
— it gets more valuable as *this one group* uses it more. That's a strong retention/switching-cost
lever (hard to leave a tool that remembers five trips' worth of your group's history), worth
building, just not the thing the Tech Lead should expect to show up in an organic-growth chart the
way 3.1 would.

### 3.3 — Cross-trip balance history within a Crew — *same category as 3.2*

If 3.2 ships, letting "who owes whom" optionally net across multiple trips with the same group is
a natural extension and a meaningful lock-in (nobody wants to re-settle old debts by switching
apps). Same caveat as 3.2: valuable to the group that has it, not to the wider userbase.

### 3.4 — Crowd-sourced trip templates (public itinerary marketplace) — *network effect, expensive*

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
3. If 3.1's privacy-policy groundwork is separately worth doing (it benefits more than just this
   loop — it's useful at plain sign-up time too): start that conversation with the Tech Lead early,
   since it's a longer lead time than the engineering itself.
4. 2.3, 2.4, 2.5, 3.2/3.3, 3.4 — all genuinely good ideas, all explicitly **not** sequenced yet; each
   needs its own `/plan` once there's data or a decision to build on.

## Open questions for the Tech Lead

- Is contact-graph matching (3.1) something the Tech Lead wants to pursue at all, given the
  privacy-policy and consent-flow lift? It's the highest-leverage idea here but also the one with
  the most non-engineering cost.
- Should Crews (3.2/3.3) be scoped now or parked until there's evidence that the *same* friend
  group repeats across multiple trips often enough to justify the investment — that's itself a
  query worth running against existing `trip_members` data before writing any plan.
- Does "a real account can belong to a Crew" interact at all with the Pro-gating spec in
  `engineering/implementation_guide.md` once Pro ships? Worth a sentence in that spec rather than
  discovering it later, if Crews gets built first.
