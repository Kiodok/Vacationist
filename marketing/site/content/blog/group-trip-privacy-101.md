---
title: Group Trip Privacy 101 - Who Can Actually See What
description: Who can see your votes, chat, expenses, and guest links on a shared trip - and what an invite link reveals before anyone joins.
path: /blog/group-trip-privacy-101/
lang: en
type: article
schema: BlogPosting
date: 2026-12-15
updated: 2026-12-15
altPath: /de/blog/group-trip-privacy-101/
citations: NIST FIPS 197 - Advanced Encryption Standard::https://csrc.nist.gov/pubs/fips/197/final|GDPR Article 32 - Security of processing::https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng|GDPR Article 17 - Right to erasure::https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng|Supabase - Available regions::https://supabase.com/docs/guides/platform/regions
keywords: group trip privacy, is my travel app private, who can see my trip data, group chat privacy travel app
blogIndex: true
related: /blog/travel-document-safety-guide/, /features/travel-documents/, /features/chat/, /use-cases/family-reunion-planner/
breadcrumbLabel: Group trip privacy 101
---

# Group trip privacy 101: who can actually see what

<p class="lede">"Is this safe to put in the app?" comes up on almost every group trip, usually about passports - but it's the wrong-scoped question. The real one is who can see your vote, your message, your share of last night's dinner, and whether a link you forward before anyone's joined gives away more than you meant it to. Here's the actual answer for Vacationist, item by item.</p>

## Your vote is visible to the group, not anonymous

Vacationist's five-tier activity voting - must-do, like, open, skip, group blocker - is visible to every member of the trip, by design, at any point, including while voting is still open. That's a deliberate choice, not a gap: hiding votes until a reveal moment sounds more "private," but it's actually what lets passive-aggressive planning happen in the first place - someone quietly skips every suggestion and nobody can tell why. Visible voting is what makes the **group blocker** vote work as an early-warning system instead of a secret veto. See [how activity voting works](/features/voting/).

What's genuinely private: nobody outside the trip's members ever sees a vote. Leave the trip, and you lose access to that trip's votes along with everything else.

## Chat is encrypted at rest and scoped to the trip

Trip chat messages are encrypted at rest in the database (AES-256) - the same standard Vacationist uses for passport and ID fields. Only current members of that specific trip can read the conversation; there's no "export the whole chat history" the way a forwarded screenshot works in a general messaging app. See [how trip chat works](/features/chat/).

## What a guest can see before they're a member

Anyone sent an invite link can join a trip and participate - vote, add expenses, check off list items - without creating an account, as a guest. Two different things are easy to conflate here:

- **What the link reveals before anyone taps it.** An unopened invite link exposes almost nothing - just enough to show a preview (trip name, dates) before someone decides to join. It doesn't leak the member list, the itinerary, or anyone's documents to someone who never opens it.
- **What a guest sees after joining.** Once in, a guest sees what any trip member sees - the plan, the votes, the expenses, the chat. Guest access is about skipping account creation, not a reduced-visibility tier. If a group needs to keep something back from a specific person, the honest answer is: don't invite them to that trip, there's no partial-visibility mode.

## Expenses are visible to the group, documents are not

This is the one place Vacationist draws a sharp line on purpose. Every expense, every split, every balance is visible to every trip member - that transparency is the whole point of shared expense tracking, and there's no way to log a cost the group can't see. [Travel documents](/features/travel-documents/) are the opposite: encrypted, visible only to the document's owner by default, and shared with the organizer only via a temporary, revocable grant that owner explicitly creates. Read the full breakdown in [the travel document safety guide](/blog/travel-document-safety-guide/) - this post deliberately doesn't repeat that one.

## Leaving a trip actually ends your access

With a shared album or a long-running group chat, there's no clean exit - copies of everything you ever shared stay on every device that received them. Leaving a Vacationist trip removes your access to that trip's votes, chat, expenses, and lists immediately; anything you'd granted temporary document access for is unaffected by this (that's controlled separately, and you can revoke it any time regardless of trip membership).

## A quick way to check your own trip

Before you forward an invite link or add something to a trip, ask: would I be fine with every current member seeing this, indefinitely, for as long as they're on the trip? For votes, chat, and expenses, the honest answer is always yes - that's what those features are for. For anything that should have a harder boundary (a document, a one-off private concern), that's exactly what [temporary organizer access](/features/travel-documents/) and leaving-the-trip revocation are built to handle.

<!--CTA-->

## Frequently asked questions

### Can someone see my vote before they cast their own?

Yes - voting is transparent in both directions. Vacationist deliberately doesn't hide votes until everyone's answered, because that's what lets a group spot a real objection (group blocker) early instead of after a decision is already locked in.

### Does an invite link expose my trip to anyone who gets the URL?

An unopened link shows only a basic preview (trip name and dates) before someone decides whether to join - not the itinerary, the member list, or anyone's expenses or documents. Still, treat an invite link like any sharable link: only send it to people you actually want in the trip, since accepting it does give full member-level access.

### If I leave a trip, can the organizer still see things I added?

Content you added while a member (votes cast, messages sent, expenses logged) stays part of the trip's shared history for the remaining members, the same way it would if you'd left a shared document or spreadsheet. What ends immediately is your own access going forward, and separately, any temporary document-access grant you made to the organizer can be revoked at any time regardless of your membership status.

### Is any of this GDPR compliant?

Encryption of sensitive fields and user-controlled, revocable access are exactly the practices GDPR Article 32 names as appropriate security measures, and Article 17 gives EU users the right to have their data erased - Vacationist's account deletion honors that regardless of where you're based. Trip data is stored on Supabase infrastructure in Switzerland (Zurich), governed by Swiss data protection law. See Sources below.

## Sources

- [NIST FIPS 197 - Advanced Encryption Standard](https://csrc.nist.gov/pubs/fips/197/final): the U.S. federal standard defining AES-256, the algorithm behind the encryption described above.
- [GDPR Article 32 - Security of processing](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng): lists "the pseudonymisation and encryption of personal data" as an appropriate security measure.
- [GDPR Article 17 - Right to erasure](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng): the legal basis for account and data deletion.
- [Supabase - Available regions](https://supabase.com/docs/guides/platform/regions): confirms the Central Europe (Zurich) region trip data is stored in.
