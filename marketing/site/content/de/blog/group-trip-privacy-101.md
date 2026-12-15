---
title: Privatsphäre bei Gruppenreisen 101: Wer sieht was
description: Stimmen, Chat, Ausgaben, Gast-Links: Wer bei Vacationist was sehen kann, und was ein Einladungslink wirklich zeigt, bevor jemand beitritt.
path: /de/blog/group-trip-privacy-101/
lang: de
type: article
schema: BlogPosting
date: 2026-12-15
updated: 2026-12-15
altPath: /blog/group-trip-privacy-101/
citations: NIST FIPS 197 - Advanced Encryption Standard::https://csrc.nist.gov/pubs/fips/197/final|DSGVO Art. 32 - Sicherheit der Verarbeitung::https://eur-lex.europa.eu/eli/reg/2016/679/oj/deu|DSGVO Art. 17 - Recht auf Löschung::https://eur-lex.europa.eu/eli/reg/2016/679/oj/deu|Supabase - Verfügbare Regionen::https://supabase.com/docs/guides/platform/regions
keywords: Privatsphäre Gruppenreise, ist meine Reise App privat, wer sieht meine Reisedaten, Gruppenchat Privatsphäre Reise App
blogIndex: true
related: /de/blog/travel-document-safety-guide/, /de/features/travel-documents/, /de/features/chat/, /de/use-cases/family-reunion-planner/
breadcrumbLabel: Privatsphäre bei Gruppenreisen 101
---

# Privatsphäre bei Gruppenreisen 101: Wer sieht eigentlich was

<p class="lede">„Ist das sicher, das in die App einzutragen?" kommt bei fast jeder Gruppenreise auf, meistens wegen Pässen. Doch das ist die falsch gestellte Frage. Die eigentliche Frage ist, wer deine Stimme sieht, deine Nachricht, deinen Anteil am Abendessen von gestern, und ob ein Link, den du verschickst, bevor überhaupt jemand beigetreten ist, mehr preisgibt, als du vorhattest. Hier die konkrete Antwort für Vacationist, Punkt für Punkt.</p>

## Deine Stimme ist für die Gruppe sichtbar, nicht anonym

Vacationists fünfstufiges Aktivitäten-Voting (Muss sein, Gefällt mir, Offen, Auslassen, Gruppen-Blocker) ist für jedes Mitglied der Reise sichtbar, bewusst so gestaltet, jederzeit, auch während die Abstimmung noch läuft. Das ist eine bewusste Entscheidung, keine Lücke: Stimmen bis zu einem großen Reveal zu verstecken, klingt zwar privater, ermöglicht aber genau die Art von passiv-aggressiver Planung, die man vermeiden will, wenn jemand still jeden Vorschlag ablehnt und niemand weiß warum. Sichtbares Voting ist das, was die Stimme **Gruppen-Blocker** zu einem Frühwarnsystem macht statt zu einem heimlichen Veto. Siehe [wie das Aktivitäten-Voting funktioniert](/de/features/voting/).

Was tatsächlich privat bleibt: Niemand außerhalb der Reise sieht jemals eine Stimme. Verlässt du die Reise, verlierst du den Zugriff auf diese Stimmen zusammen mit allem anderen.

## Der Chat wird verschlüsselt gespeichert und bleibt auf die Reise beschränkt

Nachrichten im Reise-Chat werden in der Datenbank verschlüsselt gespeichert (AES-256), mit demselben Standard, den Vacationist auch für Pass- und Ausweisangaben nutzt. Nur aktuelle Mitglieder genau dieser Reise können den Verlauf lesen, und es gibt kein „ganzen Chatverlauf exportieren", wie es bei einem weitergeleiteten Screenshot in einer allgemeinen Messenger-App möglich wäre. Siehe [wie der Reise-Chat funktioniert](/de/features/chat/).

## Was ein Gast sieht, bevor er Mitglied wird

Wer einen Einladungslink bekommt, kann einer Reise beitreten und mitmachen (abstimmen, Ausgaben eintragen, Punkte auf der Liste abhaken), ganz ohne Konto, als Gast. Zwei verschiedene Dinge werden hier leicht vermischt:

- **Was der Link zeigt, bevor jemand draufklickt.** Ein noch nicht geöffneter Einladungslink gibt kaum etwas preis, gerade genug für eine Vorschau (Reisename, Termine), bevor sich jemand zum Beitritt entscheidet. Er zeigt weder die Mitgliederliste noch den Reiseplan noch irgendwelche Dokumente einer Person, die ihn nie öffnet.
- **Was ein Gast nach dem Beitritt sieht.** Einmal drin, sieht ein Gast dasselbe wie jedes andere Reisemitglied: den Plan, die Stimmen, die Ausgaben, den Chat. Gastzugang bedeutet, den Kontoerstellungs-Schritt zu überspringen, keine eingeschränkte Sichtbarkeitsstufe. Soll jemand bestimmtes von etwas ausgeschlossen bleiben, lautet die ehrliche Antwort: diese Person nicht zu dieser Reise einladen, eine Teil-Sichtbarkeit gibt es nicht.

## Ausgaben sind für die Gruppe sichtbar, Dokumente nicht

Genau hier zieht Vacationist bewusst eine klare Grenze. Jede Ausgabe, jede Aufteilung, jeder Saldo ist für jedes Reisemitglied sichtbar, denn genau diese Transparenz ist der Sinn gemeinsamer Kostenerfassung, und es gibt keine Möglichkeit, eine Ausgabe zu erfassen, die die Gruppe nicht sieht. [Reisedokumente](/de/features/travel-documents/) sind das Gegenteil: verschlüsselt, standardmäßig nur für die besitzende Person sichtbar, und nur über eine temporäre, widerrufbare Freigabe mit dem Organisator teilbar, die diese Person selbst erstellt. Die ausführliche Erklärung steht im [Leitfaden zur sicheren Dokumentenfreigabe](/de/blog/travel-document-safety-guide/), hier wird das bewusst nicht wiederholt.

## Eine Reise zu verlassen beendet den Zugriff auch wirklich

Bei einem geteilten Fotoalbum oder einem langjährigen Gruppenchat gibt es keinen sauberen Ausstieg: Kopien von allem, was du je geteilt hast, bleiben auf jedem Gerät, das sie je empfangen hat. Verlässt du eine Reise bei Vacationist, endet dein Zugriff auf die Stimmen, den Chat, die Ausgaben und die Listen dieser Reise sofort. Eine temporäre Dokumenten-Freigabe, die du erteilt hast, ist davon unberührt (die wird separat verwaltet, und du kannst sie jederzeit widerrufen, unabhängig von deiner Mitgliedschaft).

## Ein schneller Check für die eigene Reise

Bevor du einen Einladungslink weiterschickst oder etwas zu einer Reise hinzufügst, frag dich: Wäre es mir recht, wenn jedes aktuelle Mitglied das sieht, dauerhaft, solange es bei der Reise dabei ist? Bei Stimmen, Chat und Ausgaben lautet die ehrliche Antwort immer Ja, dafür sind diese Funktionen da. Für alles, was eine härtere Grenze braucht (ein Dokument, ein einzelnes privates Anliegen), gibt es genau dafür den [temporären Organisator-Zugriff](/de/features/travel-documents/) und den sofortigen Entzug beim Verlassen der Reise.

<!--CTA-->

## Häufige Fragen

### Kann jemand meine Stimme sehen, bevor er selbst abgestimmt hat?

Ja, die Abstimmung ist in beide Richtungen transparent. Vacationist versteckt Stimmen absichtlich nicht bis alle abgestimmt haben, denn genau das erlaubt der Gruppe, einen echten Einwand (Gruppen-Blocker) früh zu erkennen, statt erst, nachdem eine Entscheidung schon feststeht.

### Gibt ein Einladungslink meine Reise an jeden preis, der die URL bekommt?

Ein noch nicht geöffneter Link zeigt nur eine einfache Vorschau (Reisename und Termine), bevor jemand entscheidet, ob er beitritt, nicht den Reiseplan, nicht die Mitgliederliste und keine Ausgaben oder Dokumente. Trotzdem gilt: einen Einladungslink wie jeden teilbaren Link behandeln und nur an Personen schicken, die wirklich zur Reise sollen, denn das Annehmen gibt vollen Mitgliederzugriff.

### Kann der Organisator noch sehen, was ich hinzugefügt habe, wenn ich die Reise verlasse?

Inhalte, die du als Mitglied hinzugefügt hast (abgegebene Stimmen, gesendete Nachrichten, erfasste Ausgaben), bleiben Teil der gemeinsamen Reise-Historie für die verbleibenden Mitglieder, genauso wie bei einem gemeinsamen Dokument oder einer Tabelle, die du verlassen hast. Was sofort endet, ist dein eigener zukünftiger Zugriff, und getrennt davon kannst du eine dem Organisator erteilte Dokumenten-Freigabe jederzeit widerrufen, unabhängig von deiner Mitgliedschaft.

### Ist das alles DSGVO-konform?

Die Verschlüsselung sensibler Felder sowie selbst kontrollierter, widerrufbarer Zugriff sind genau die Maßnahmen, die die DSGVO in Artikel 32 als geeignet zum Schutz personenbezogener Daten nennt, und Artikel 17 gibt EU-Bürger:innen das Recht auf Löschung ihrer Daten. Die Kontolöschung bei Vacationist erfüllt das unabhängig vom Wohnsitz. Reisedaten liegen auf Supabase-Infrastruktur in der Schweiz (Zürich), unter Schweizer Datenschutzrecht. Siehe Quellen unten.

## Quellen

- [NIST FIPS 197 - Advanced Encryption Standard](https://csrc.nist.gov/pubs/fips/197/final): der US-Bundesstandard, der AES-256 definiert, den oben beschriebenen Verschlüsselungsalgorithmus.
- [DSGVO Art. 32 - Sicherheit der Verarbeitung](https://eur-lex.europa.eu/eli/reg/2016/679/oj/deu): nennt „die Pseudonymisierung und Verschlüsselung personenbezogener Daten" als geeignete Sicherheitsmaßnahme.
- [DSGVO Art. 17 - Recht auf Löschung](https://eur-lex.europa.eu/eli/reg/2016/679/oj/deu): die rechtliche Grundlage für Konto- und Datenlöschung.
- [Supabase - Verfügbare Regionen](https://supabase.com/docs/guides/platform/regions): bestätigt die Region Zentraleuropa (Zürich), in der Reisedaten gespeichert werden.
