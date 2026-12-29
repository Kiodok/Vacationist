---
title: Free Group Trip Budget Estimator | Vacationist
description: Estimate your group trip's total and per-person budget right in your browser, then import it directly into a new Vacationist trip in one click.
path: /budget-calculator/
lang: en
type: tool
schema: WebPage
appLd: true
date: 2026-12-29
updated: 2026-12-29
altPath: /de/budget-calculator/
keywords: trip budget calculator, group trip budget estimator, vacation budget calculator, cost per person trip calculator, holiday budget planner
related: /split-calculator/, /features/expenses/, /features/analytics/, /pricing/
breadcrumbLabel: Budget estimator
---

# Group trip budget estimator

<p class="lede">Estimate what your trip will cost per person before anyone books a flight. Adjust travelers, nights, accommodation, transport, food, activities, and a buffer - then carry the result straight into a new Vacationist trip in one click.</p>

<a class="tool-link" href="/split-calculator/">Already paid for things? Open the free <strong>split calculator</strong></a>

<div class="split-calc budget-calc" id="budget-calc">
  <div class="split-calc-section">
    <h3>Trip basics</h3>
    <div class="budget-calc-grid">
      <label class="budget-calc-field">
        <span>Trip name (optional)</span>
        <input type="text" id="bc-trip-title" maxlength="100" placeholder="e.g. Summer in Lisbon">
      </label>
      <label class="budget-calc-field">
        <span>Currency</span>
        <select id="bc-currency" aria-label="Currency">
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
      </label>
      <label class="budget-calc-field">
        <span>Travelers</span>
        <input type="number" id="bc-travelers" min="1" max="100" step="1" value="4">
      </label>
      <label class="budget-calc-field">
        <span>Nights</span>
        <input type="number" id="bc-nights" min="1" max="365" step="1" value="4">
      </label>
    </div>
  </div>

  <div class="split-calc-section">
    <h3>Cost estimates</h3>
    <div class="budget-calc-grid">
      <label class="budget-calc-field">
        <span>Accommodation (total per night)</span>
        <input type="number" id="bc-stay-night" min="0" step="1" value="280">
      </label>
      <label class="budget-calc-field">
        <span>Transport / flights (per person)</span>
        <input type="number" id="bc-transport" min="0" step="1" value="180">
      </label>
      <label class="budget-calc-field">
        <span>Food &amp; drinks (per person / day)</span>
        <input type="number" id="bc-food-day" min="0" step="1" value="55">
      </label>
      <label class="budget-calc-field">
        <span>Activities &amp; extras (per person)</span>
        <input type="number" id="bc-activities" min="0" step="1" value="120">
      </label>
      <label class="budget-calc-field">
        <span>Contingency buffer (%)</span>
        <input type="number" id="bc-buffer" min="0" max="100" step="1" value="10">
      </label>
    </div>
  </div>

  <div class="split-calc-section">
    <div class="budget-calc-summary">
      <div class="budget-calc-stat">
        <span>Budget per person</span>
        <strong id="bc-per-person">€0.00</strong>
      </div>
      <div class="budget-calc-stat">
        <span>Total group budget</span>
        <strong id="bc-total">€0.00</strong>
      </div>
      <div class="budget-calc-stat">
        <span>Per person / day</span>
        <strong id="bc-per-day">€0.00</strong>
      </div>
    </div>
    <div class="budget-calc-breakdown" id="bc-breakdown"></div>
    <div class="calc-import-box">
      <a class="calc-import-cta" id="bc-import-cta" href="https://web.vacationist.app/trip/create" target="_blank" rel="noopener">Create this trip in Vacationist →</a>
      <p class="calc-import-hint">Opens a new trip pre-filled with your currency, per-person budget, and full breakdown note.</p>
    </div>
  </div>
  <p class="split-calc-note">Runs entirely in your browser - no account needed, nothing is sent to a server unless you click the button above to open your estimate in Vacationist.</p>
</div>

<script>
window.BUDGET_CALC_I18N = {
  categories: {
    accommodation: 'Accommodation',
    transport: 'Transport & flights',
    food: 'Food & drinks',
    activities: 'Activities & extras',
    buffer: 'Contingency buffer'
  }
};
</script>
<script defer src="/assets/budget-calculator.js"></script>

## Turn a rough estimate into a real plan

Most group trips stall because nobody knows if the weekend is going to cost €300 or €900 per person. Putting the big buckets side by side - stay, transport, food, activities, and a realistic buffer - lets everyone agree on a number before you spend hours comparing hotels.

Once the group nods at the estimate, click **Create this trip in Vacationist** to start a shared trip with that exact per-person budget and breakdown note already saved. From there, everyone can vote on options and log real costs against the target - see [expense splitting](/features/expenses/) and [trip cost analytics](/features/analytics/).

<!--CTA-->

## Frequently asked questions

### Is this budget estimator free?

Yes. It is completely free, requires no account, and runs right in your browser.

### How are days calculated from nights?

A 4-night trip counts 5 days for daily food and drinks (arrival day through departure day). Accommodation is multiplied by nights.

### Does the contingency buffer protect against surprises?

Yes. A 10% buffer helps cover tourist taxes, local transit, tips, and exchange-rate swings without busting the group's agreed budget. You can set it to 0% if you prefer raw totals.

### What gets carried into Vacationist when I click the button?

Your optional trip name, selected currency, calculated per-person budget, and a Trip Note summarizing each cost category. Nothing is shared with anyone else until you invite your group.
