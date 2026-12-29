---
title: Free Trip Cost Split Calculator - No Signup | Vacationist
description: Split a trip's costs fairly, right in your browser - add people and expenses, pick who paid, get the fewest transfers to settle up. Free, no account.
path: /split-calculator/
lang: en
type: tool
schema: WebPage
appLd: true
date: 2026-12-15
updated: 2026-12-29
altPath: /de/split-calculator/
keywords: trip cost split calculator, split travel expenses calculator, group trip cost calculator, who owes who calculator, settle up calculator
related: /budget-calculator/, /features/expenses/, /blog/how-to-split-travel-expenses/, /pricing/
breadcrumbLabel: Split calculator
---

# Trip cost split calculator

<p class="lede">Add the people on your trip and what was paid for, and this works out the fewest transfers needed to settle up - the same debt-simplification Vacationist uses for real trips. Everything runs locally in your browser, and you can carry your numbers straight into a new Vacationist trip in one click.</p>

<a class="tool-link" href="/budget-calculator/">Planning ahead before you book? Try the free <strong>trip budget estimator</strong></a>

<div class="split-calc" id="split-calc">
  <div class="split-calc-section">
    <h3>Trip (optional)</h3>
    <div class="split-calc-row">
      <input type="text" id="sc-trip-title" maxlength="100" placeholder="e.g. Lisbon Weekend">
      <select id="sc-currency" aria-label="Currency">
        <option value="EUR" selected>EUR (€)</option>
        <option value="CHF">CHF</option>
        <option value="USD">USD ($)</option>
        <option value="GBP">GBP (£)</option>
        <option value="CAD">CAD (CA$)</option>
        <option value="AUD">AUD (A$)</option>
        <option value="JPY">JPY (¥)</option>
        <option value="SEK">SEK (kr)</option>
        <option value="NOK">NOK (kr)</option>
        <option value="DKK">DKK (kr)</option>
        <option value="PLN">PLN (zł)</option>
        <option value="CZK">CZK (Kč)</option>
      </select>
    </div>
  </div>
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
    <button type="button" class="split-calc-go" id="sc-calculate">Calculate who owes who</button>
    <div class="split-calc-results" id="sc-results" hidden></div>
  </div>
  <p class="split-calc-note">Runs entirely in your browser - no account needed, nothing is sent to a server unless you click "Continue in Vacationist" to carry your numbers into a new trip.</p>
</div>

<script>
window.SPLIT_CALC_I18N = {
  defaultPeople: ['You', 'Friend'],
  personPlaceholder: 'Name',
  expenseDesc: 'What was it for?',
  defaultExpensePrefix: 'Expense',
  removePerson: 'Remove person',
  removeExpense: 'Remove expense',
  needTwo: 'Add at least 2 people to calculate.',
  allSettled: 'Everyone is already settled up.',
  settleLine: '{from} owes {to}: {amount}',
  exampleDesc: 'Hotel',
  importCta: 'Continue in Vacationist →',
  importHint: 'Opens a new trip pre-filled with your currency, expenses, and settle-up breakdown.'
};
</script>
<script defer src="/assets/split-calculator.js"></script>

## Why do the math by hand?

A group trip almost always ends with someone fronting the hotel, someone else covering dinner, and a pile of half-remembered IOUs. The fair way to settle isn't "everyone pays everyone back for everything they covered" - it's the smallest number of transfers that clears every balance at once. That's what this calculator works out: add who paid what, and who it was split among, and it tells you exactly who should pay whom, and how much.

This is the same approach the [Vacationist app](/features/expenses/) uses on real trips, just without a trip, an account, or a group behind it - a quick one-off for a single bill, a weekend, or anything you want to turn into a full trip once the group is ready.

<!--CTA-->

## Frequently asked questions

### Is this calculator free?

Yes, completely free, with no signup and no limit on how many people or expenses you add.

### Does my data get saved or sent anywhere?

No. Everything runs in your browser with plain JavaScript - nothing is sent to a server unless you explicitly click "Continue in Vacationist", which passes your numbers into the web app via the link so your new trip starts pre-filled.

### Can people split a cost unevenly?

Yes. Uncheck anyone who shouldn't be included in a particular expense - the amount is then divided only among the people still checked for that one cost.

### Does it support multiple currencies in the same calculation?

No - this standalone calculator uses one currency per calculation (pick an ISO currency above, which also carries into Vacationist if you import). The Vacationist app itself gives every expense, accommodation, flight, and transfer its own currency, converted with stored daily rates - see [expense splitting](/features/expenses/).

### How is "who owes who" actually calculated?

Each person's net balance is what they paid minus their share of everything they were included in. The calculator then matches the largest creditor against the largest debtor, repeating until every balance is zero - the fewest possible transfers, not "everyone pays everyone."
