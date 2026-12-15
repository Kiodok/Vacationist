---
title: Kostenloser Reisekosten-Rechner | Vacationist
description: Reisekosten fair aufteilen, direkt im Browser - Personen und Ausgaben eintragen, Zahler wählen, wenigste Überweisungen berechnen. Kostenlos, ohne Konto.
path: /de/split-calculator/
lang: de
type: tool
schema: WebPage
appLd: true
date: 2026-12-15
updated: 2026-12-15
altPath: /split-calculator/
keywords: reisekosten rechner, kosten teilen rechner urlaub, gruppenreise kosten rechner, wer schuldet wem rechner, ausgaben ausgleichen rechner
related: /de/features/expenses/, /de/blog/how-to-split-travel-expenses/, /de/pricing/
breadcrumbLabel: Kosten-Rechner
---

# Reisekosten-Rechner

<p class="lede">Trage die Personen auf deiner Reise und die Ausgaben ein, und dieser Rechner ermittelt die wenigsten Überweisungen, um alles auszugleichen - dieselbe Schuldenvereinfachung, die Vacationist auch auf echten Reisen nutzt. Nichts davon wird irgendwohin gesendet: Alles läuft im Browser, und nichts wird gespeichert, sobald du die Seite verlässt.</p>

<div class="split-calc" id="split-calc">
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
    <label for="sc-currency" style="font-size:0.85rem;color:var(--text2);margin-right:0.5rem">Währungssymbol</label>
    <input type="text" id="sc-currency" value="€" maxlength="3" style="width:3.5rem;background:var(--bg);border:1px solid var(--border);border-radius:8px;color:var(--text);padding:0.4rem 0.6rem;font-family:inherit">
    <button type="button" class="split-calc-go" id="sc-calculate">Berechnen, wer wem schuldet</button>
    <div class="split-calc-results" id="sc-results" hidden></div>
  </div>
  <p class="split-calc-note">Läuft komplett im Browser - kein Konto, keine Daten an einen Server, nichts wird beim Schließen der Seite gespeichert.</p>
</div>

<script>
window.SPLIT_CALC_I18N = {
  defaultPeople: ['Du', 'Freund'],
  personPlaceholder: 'Name',
  expenseDesc: 'Wofür war das?',
  removePerson: 'Person entfernen',
  removeExpense: 'Ausgabe entfernen',
  needTwo: 'Mindestens 2 Personen hinzufügen, um zu berechnen.',
  allSettled: 'Alles ist bereits ausgeglichen.',
  settleLine: '{from} schuldet {to}: {amount}',
  exampleDesc: 'Hotel'
};
</script>
<script defer src="/assets/split-calculator.js"></script>

## Warum selbst rechnen?

Bei einer Gruppenreise legt fast immer jemand das Hotel aus, eine andere Person übernimmt das Abendessen, und am Ende gibt es einen Haufen halb erinnerter Schulden. Der faire Ausgleich bedeutet nicht "jeder zahlt jedem alles zurück" - sondern die kleinste Anzahl an Überweisungen, die alle Salden auf einmal ausgleicht. Genau das berechnet dieser Rechner: wer was bezahlt hat und mit wem geteilt wurde, und daraus ergibt sich, wer wem wie viel überweisen sollte.

Das ist derselbe Ansatz, den die [Vacationist-App](/de/features/expenses/) auf echten Reisen verwendet, nur ohne Reise, Konto oder Gruppe dahinter - praktisch für eine einzelne Rechnung, ein Wochenende, oder alles, wofür sich keine ganze Reise anlegen lohnt.

<!--CTA-->

## Häufige Fragen

### Ist dieser Rechner kostenlos?

Ja, vollständig kostenlos, ohne Anmeldung und ohne Begrenzung bei der Anzahl der Personen oder Ausgaben.

### Werden meine Daten gespeichert oder irgendwohin gesendet?

Nein. Alles läuft im Browser mit reinem JavaScript - nichts wird an einen Server gesendet, und nichts wird gespeichert, sobald du die Seite verlässt oder neu lädst. Wenn die Zahlen über mehrere Reisen hinweg erhalten bleiben sollen, ist dafür [die Reise in Vacationist selbst zu erfassen](/de/features/expenses/) gedacht.

### Können Personen eine Ausgabe ungleich aufteilen?

Ja. Entferne das Häkchen bei allen, die bei einer bestimmten Ausgabe nicht dabei waren - der Betrag wird dann nur auf die verbleibenden, angehakten Personen verteilt.

### Unterstützt er mehrere Währungen in derselben Berechnung?

Nein, dieser eigenständige Rechner geht von einer einzigen Währung für die ganze Berechnung aus (das Symbol oben ist rein kosmetisch). Die Vacationist-App selbst gibt jeder Ausgabe, Unterkunft, jedem Flug und Transfer eine eigene Währung, umgerechnet mit gespeicherten Tageskursen, siehe [Kosten teilen](/de/features/expenses/).

### Wie wird berechnet, wer wem schuldet?

Der Saldo jeder Person ergibt sich aus dem, was sie bezahlt hat, abzüglich ihres Anteils an allem, wofür sie mit aufgeteilt wurde. Der Rechner gleicht dann jeweils den größten Gläubiger mit dem größten Schuldner aus, bis alle Salden bei null sind - die kleinstmögliche Anzahl an Überweisungen, nicht "jeder zahlt jedem".
