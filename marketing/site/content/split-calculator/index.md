---
title: Free Trip Cost Split Calculator - No Signup | Vacationist
description: Split a trip's costs fairly, right in your browser - add people and expenses, pick who paid, get the fewest transfers to settle up. Free, no account.
path: /split-calculator/
lang: en
type: tool
schema: WebPage
appLd: true
date: 2026-12-15
updated: 2026-12-15
altPath: /de/split-calculator/
keywords: trip cost split calculator, split travel expenses calculator, group trip cost calculator, who owes who calculator, settle up calculator
related: /features/expenses/, /blog/how-to-split-travel-expenses/, /pricing/
breadcrumbLabel: Split calculator
---

# Trip cost split calculator

<p class="lede">Add the people on your trip and what was paid for, and this works out the fewest transfers needed to settle up - the same debt-simplification Vacationist uses for real trips. Nothing here is sent anywhere: it all runs in your browser, and nothing is saved when you leave the page.</p>

<div class="split-calc" id="split-calc">
  <div class="split-calc-section">
    <h3>People</h3>
    <div class="split-calc-list" id="sc-people"></div>
    <button type="button" class="split-calc-add" id="sc-add-person">+ Add person</button>
  </div>
  <div class="split-calc-section">
    <h3>Expenses</h3>
    <div class="split-calc-list" id="sc-expenses"></div>
    <button type="button" class="split-calc-add" id="sc-add-expense">+ Add expense</button>
  </div>
  <div class="split-calc-section">
    <label for="sc-currency" style="font-size:0.85rem;color:var(--text2);margin-right:0.5rem">Currency symbol</label>
    <input type="text" id="sc-currency" value="€" maxlength="3" style="width:3.5rem;background:var(--bg);border:1px solid var(--border);border-radius:8px;color:var(--text);padding:0.4rem 0.6rem;font-family:inherit">
    <button type="button" class="split-calc-go" id="sc-calculate">Calculate who owes who</button>
    <div class="split-calc-results" id="sc-results" hidden></div>
  </div>
  <p class="split-calc-note">Runs entirely in your browser - no account, no data sent to a server, nothing saved when you close the page.</p>
</div>

<script>
window.SPLIT_CALC_I18N = {
  defaultPeople: ['You', 'Friend'],
  personPlaceholder: 'Name',
  expenseDesc: 'What was it for?',
  removePerson: 'Remove person',
  removeExpense: 'Remove expense',
  needTwo: 'Add at least 2 people to calculate.',
  allSettled: 'Everyone is already settled up.',
  settleLine: '{from} owes {to}: {amount}',
  exampleDesc: 'Hotel'
};
</script>
<script defer src="/assets/split-calculator.js"></script>

## Why do the math by hand?

A group trip almost always ends with someone fronting the hotel, someone else covering dinner, and a pile of half-remembered IOUs. The fair way to settle isn't "everyone pays everyone back for everything they covered" - it's the smallest number of transfers that clears every balance at once. That's what this calculator works out: add who paid what, and who it was split among, and it tells you exactly who should pay whom, and how much.

This is the same approach the [Vacationist app](/features/expenses/) uses on real trips, just without a trip, an account, or a group behind it - a quick one-off for a single bill, a weekend, or anything you don't want to turn into a full trip just to settle.

<!--CTA-->

## Frequently asked questions

### Is this calculator free?

Yes, completely free, with no signup and no limit on how many people or expenses you add.

### Does my data get saved or sent anywhere?

No. Everything runs in your browser with plain JavaScript - nothing is sent to a server, and nothing is saved once you leave or refresh the page. If you want the numbers to stick around trip after trip, that's what [tracking the trip in Vacationist](/features/expenses/) itself is for.

### Can people split a cost unevenly?

Yes. Uncheck anyone who shouldn't be included in a particular expense - the amount is then divided only among the people still checked for that one cost.

### Does it support multiple currencies in the same calculation?

No - this standalone calculator assumes one currency for the whole calculation (set the symbol above, it's cosmetic only). The Vacationist app itself gives every expense, accommodation, flight, and transfer its own currency, converted with stored daily rates - see [expense splitting](/features/expenses/).

### How is "who owes who" actually calculated?

Each person's net balance is what they paid minus their share of everything they were included in. The calculator then matches the largest creditor against the largest debtor, repeating until every balance is zero - the fewest possible transfers, not "everyone pays everyone."
