---
title: Kostenloser Reisebudget-Rechner | Vacationist
description: Berechne das Gesamt- und Pro-Kopf-Budget für eure Gruppenreise direkt im Browser und übernimm die Zahlen mit einem Klick in Vacationist.
path: /de/budget-calculator/
lang: de
type: tool
schema: WebPage
appLd: true
date: 2026-12-29
updated: 2026-12-29
altPath: /budget-calculator/
keywords: reisebudget rechner, urlaub budget planer, gruppenreise kosten schätzen, pro kopf budget rechner, ferien budget rechner
related: /de/split-calculator/, /de/features/expenses/, /de/features/analytics/, /de/pricing/
breadcrumbLabel: Budgetplaner
---

# Reisebudget-Rechner für Gruppen

<p class="lede">Schätze vor der Buchung realistisch ab, was die Reise pro Person kostet. Passe Personen, Nächte, Unterkunft, Anreise, Verpflegung, Aktivitäten und einen Puffer an und übernimm das Ergebnis mit einem Klick in eine neue Vacationist-Reise.</p>

<a class="tool-link" href="/de/split-calculator/">Ihr habt schon Ausgaben? Zum kostenlosen <strong>Reisekosten-Rechner</strong></a>

<div class="split-calc budget-calc" id="budget-calc">
  <div class="split-calc-section">
    <h3>Grunddaten</h3>
    <div class="budget-calc-grid">
      <label class="budget-calc-field">
        <span>Reisename (optional)</span>
        <input type="text" id="bc-trip-title" maxlength="100" placeholder="z. B. Sommer in Lissabon">
      </label>
      <label class="budget-calc-field">
        <span>Währung</span>
        <select id="bc-currency" aria-label="Währung">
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
        <span>Personen</span>
        <input type="number" id="bc-travelers" min="1" max="100" step="1" value="4">
      </label>
      <label class="budget-calc-field">
        <span>Nächte</span>
        <input type="number" id="bc-nights" min="1" max="365" step="1" value="4">
      </label>
    </div>
  </div>

  <div class="split-calc-section">
    <h3>Kostenschätzung</h3>
    <div class="budget-calc-grid">
      <label class="budget-calc-field">
        <span>Unterkunft (gesamt pro Nacht)</span>
        <input type="number" id="bc-stay-night" min="0" step="1" value="280">
      </label>
      <label class="budget-calc-field">
        <span>Anreise / Flüge (pro Person)</span>
        <input type="number" id="bc-transport" min="0" step="1" value="180">
      </label>
      <label class="budget-calc-field">
        <span>Essen &amp; Getränke (pro Person / Tag)</span>
        <input type="number" id="bc-food-day" min="0" step="1" value="55">
      </label>
      <label class="budget-calc-field">
        <span>Aktivitäten &amp; Extras (pro Person)</span>
        <input type="number" id="bc-activities" min="0" step="1" value="120">
      </label>
      <label class="budget-calc-field">
        <span>Puffer (%)</span>
        <input type="number" id="bc-buffer" min="0" max="100" step="1" value="10">
      </label>
    </div>
  </div>

  <div class="split-calc-section">
    <div class="budget-calc-summary">
      <div class="budget-calc-stat">
        <span>Budget pro Person</span>
        <strong id="bc-per-person">€0.00</strong>
      </div>
      <div class="budget-calc-stat">
        <span>Gesamtbudget</span>
        <strong id="bc-total">€0.00</strong>
      </div>
      <div class="budget-calc-stat">
        <span>Pro Person / Tag</span>
        <strong id="bc-per-day">€0.00</strong>
      </div>
    </div>
    <div class="budget-calc-breakdown" id="bc-breakdown"></div>
    <div class="calc-import-box">
      <a class="calc-import-cta" id="bc-import-cta" href="https://web.vacationist.app/trip/create" target="_blank" rel="noopener">Reise in Vacationist anlegen →</a>
      <p class="calc-import-hint">Öffnet eine neue Reise, vorausgefüllt mit Währung, Pro-Kopf-Budget und kompletter Aufschlüsselung als Notiz.</p>
    </div>
  </div>
  <p class="split-calc-note">Läuft komplett im Browser ohne Konto. Es werden keine Daten an einen Server gesendet, solange du nicht auf den Button oben klickst.</p>
</div>

<script>
window.BUDGET_CALC_I18N = {
  categories: {
    accommodation: 'Unterkunft',
    transport: 'Anreise & Flüge',
    food: 'Essen & Getränke',
    activities: 'Aktivitäten & Extras',
    buffer: 'Puffer'
  }
};
</script>
<script defer src="/assets/budget-calculator.js"></script>

## Von der groben Schätzung zum konkreten Plan

Viele Gruppenreisen stocken, weil anfangs niemand weiß, ob das Wochenende eher 300 € oder 900 € pro Person kostet. Sobald Unterkunft, Anreise, Verpflegung, Aktivitäten und ein sinnvoller Puffer nebeneinanderstehen, findet ihr schnell einen Rahmen, mit dem alle gut leben können.

Wenn die Zahlen passen, klickst du auf **Reise in Vacationist anlegen**. Deine neue Reise startet direkt mit dem berechneten Pro-Kopf-Budget und der Aufschlüsselung als Notiz. Danach stimmt ihr gemeinsam ab und gleicht echte Ausgaben laufend mit dem Zielbudget ab. Mehr dazu unter [Kosten teilen](/de/features/expenses/) und [Reisekosten & Analyse](/de/features/analytics/).

<!--CTA-->

## Häufige Fragen

### Ist dieser Budgetplaner kostenlos?

Ja, komplett kostenlos, ohne Anmeldung und direkt im Browser nutzbar.

### Wie werden die Tage aus den Nächten berechnet?

Bei 4 Nächten rechnet der Planer mit 5 Tagen für Essen und Getränke (Anreisetag bis Abreisetag). Die Unterkunft wird mit der Anzahl der Nächte multipliziert.

### Wozu ist der Puffer gedacht?

Ein Puffer von rund 10 % fängt Kurtaxe, Nahverkehr, Trinkgelder oder Kursschwankungen auf, ohne dass euer vereinbartes Budget sofort gesprengt wird. Du kannst ihn jederzeit auf 0 % setzen.

### Was wird beim Klick in Vacationist übernommen?

Dein optionaler Reisename, die gewählte Währung, das berechnete Pro-Kopf-Budget sowie eine Reisenotiz mit allen Kostenpositionen. Niemand sonst sieht die Reise, bis du deine Gruppe einlädst.
