---
title: Kostenloser Reisekosten-Rechner | Vacationist
description: Reisekosten fair aufteilen, direkt im Browser. Personen und Ausgaben eintragen, Zahler wählen, wenigste Überweisungen berechnen und direkt übernehmen.
path: /de/split-calculator/
lang: de
type: tool
schema: WebPage
appLd: true
date: 2026-12-15
updated: 2026-12-29
altPath: /split-calculator/
keywords: reisekosten rechner, kosten teilen rechner urlaub, gruppenreise kosten rechner, wer schuldet wem rechner, ausgaben ausgleichen rechner
related: /de/budget-calculator/, /de/features/expenses/, /de/blog/how-to-split-travel-expenses/, /de/pricing/
breadcrumbLabel: Kosten-Rechner
---

# Reisekosten-Rechner

<p class="lede">Trage die Personen auf deiner Reise und die Ausgaben ein, und dieser Rechner ermittelt die wenigsten Überweisungen zum Ausgleich. Das ist dieselbe Schuldenvereinfachung wie in Vacationist. Alles läuft lokal im Browser, und mit einem Klick übernimmst du deine Zahlen direkt in eine neue Reise.</p>

<a class="tool-link" href="/de/budget-calculator/">Du planst erst noch? Zum kostenlosen <strong>Reisebudget-Rechner</strong></a>

<div class="split-calc" id="split-calc">
  <div class="split-calc-section">
    <h3>Reise (optional)</h3>
    <div class="split-calc-row">
      <input type="text" id="sc-trip-title" maxlength="100" placeholder="z. B. Wochenende in Lissabon">
      <select id="sc-currency" aria-label="Währung">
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
    <h3>Personen</h3>
    <div class="split-calc-list" id="sc-people"></div>
    <button type="button" class="split-calc-add" id="sc-add-person">+ Person hinzufügen</button>
  </div>
  <div class="split-calc-section">
    <h3>Ausgaben</h3>
    <div class="split-calc-list" id="sc-expenses"></div>
    <button type="button" class="split-calc-add" id="sc-add-expense">+ Ausgabe hinzufügen</button>
  </div>
  <div class="split-calc-section">
    <button type="button" class="split-calc-go" id="sc-calculate">Berechnen, wer wem schuldet</button>
    <div class="split-calc-results" id="sc-results" hidden></div>
  </div>
  <p class="split-calc-note">Läuft komplett im Browser ohne Konto. Es werden keine Daten an einen Server gesendet, solange du nicht auf „In Vacationist übernehmen“ klickst.</p>
</div>

<script>
window.SPLIT_CALC_I18N = {
  defaultPeople: ['Person 1', 'Person 2'],
  personPlaceholder: 'Name',
  expenseDesc: 'Wofür war das?',
  defaultExpensePrefix: 'Ausgabe',
  removePerson: 'Person entfernen',
  removeExpense: 'Ausgabe entfernen',
  needTwo: 'Mindestens 2 Personen hinzufügen, um zu berechnen.',
  allSettled: 'Alles ist bereits ausgeglichen.',
  settleLine: '{from} schuldet {to}: {amount}',
  exampleDesc: 'Hotel',
  importCta: 'In Vacationist übernehmen →',
  importHint: 'Öffnet eine neue Reise, vorausgefüllt mit Währung, Ausgaben und Ausgleichsübersicht.'
};
</script>
<script defer src="/assets/split-calculator.js"></script>

## Warum selbst rechnen?

Bei einer Gruppenreise legt fast immer jemand das Hotel aus, eine andere Person übernimmt das Abendessen, und am Ende gibt es einen Haufen halb erinnerter Schulden. Der faire Ausgleich bedeutet nicht, dass alle jedem alles einzeln zurückzahlen, sondern die kleinste Anzahl an Überweisungen, die alle Salden auf einmal glättet. Genau das berechnet dieses Tool aus dem, wer was bezahlt hat und mit wem geteilt wurde.

Das ist derselbe Ansatz, den die [Vacationist-App](/de/features/expenses/) auf echten Reisen verwendet, nur ohne vorherige Einrichtung. Ideal für eine einzelne Rechnung, ein Wochenende oder als schneller Start für eine neue Gruppenreise.

<!--CTA-->

## Häufige Fragen

### Ist dieser Rechner kostenlos?

Ja, vollständig kostenlos, ohne Anmeldung und ohne Begrenzung bei der Anzahl der Personen oder Ausgaben.

### Werden meine Daten gespeichert oder irgendwohin gesendet?

Nein. Alles läuft lokal im Browser mit reinem JavaScript. Daten verlassen deinen Browser erst, wenn du bewusst auf „In Vacationist übernehmen“ klickst; dann werden sie per Link direkt an deine neue Reise übergeben.

### Können Personen eine Ausgabe ungleich aufteilen?

Ja. Entferne das Häkchen bei allen, die bei einer bestimmten Ausgabe nicht dabei waren. Der Betrag wird dann nur auf die verbleibenden Personen verteilt.

### Unterstützt er mehrere Währungen in derselben Berechnung?

Nein, dieser eigenständige Rechner nutzt eine Währung pro Berechnung (die gewählte ISO-Währung wird beim Import in Vacationist übernommen). In der App selbst hat jede Ausgabe, Unterkunft, jeder Flug und Transfer eine eigene Währung, umgerechnet mit gespeicherten Tageskursen. Mehr dazu unter [Kosten teilen](/de/features/expenses/).

### Wie wird berechnet, wer wem schuldet?

Der Saldo jeder Person ergibt sich aus dem, was sie bezahlt hat, abzüglich ihres Anteils an allem, woran sie beteiligt war. Anschließend gleicht der Rechner jeweils den größten Gläubiger mit dem größten Schuldner aus, bis alle Salden bei null stehen.
