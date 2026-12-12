# Vacationist - App Store Connect Listing

*Source of truth for the Apple App Store product page text, consumed by
`scripts/appstore-publish.mjs`. Adapted from `play-store/listing.md` (the Play Console source) but
not identical: ASC has its own fields (subtitle, promotional text, What's New, a 100-byte keyword
field) that Play doesn't. Created 2026-12-12 as part of the v1.41.0 product-page refresh - this
file overrides Phase 16 decision 4 in `.claude/skills/ios-app-store-rollout/SKILL.md` (ASC metadata
is no longer kept out of the repo). See `.claude/skills/app-store-product-page/SKILL.md` for the
publishing workflow and the limits each field is checked against.*

**Every claim below is one the marketing site already makes** (`marketing/site/content/features/`)
- keep it that way when editing. Tech Lead reviews both locales, and the German column especially,
before any `--apply` run - see the `german-copy-natural-not-literal` skill.

**App Name / Subtitle correction (2026-12-12):** `growth-plan-2026-q4.md` Decision 2 ("App Store
listing name - already done... same names, per locale") does not match what was actually live: the
ASC **App Name** field has only ever been "Vacationist" - the keyword phrase lived in **Subtitle**
instead, which also carried a live typo ("Group Trip Planer", missing the second n). Tech Lead
decision this session: keep App Name as "Vacationist" (do not widen it to "Vacationist Group Trip
Planner"); the Subtitle typo was fixed directly in the ASC UI ("Group Trip Planner" / en-US only -
de-DE's "Gruppenreiseplaner" had no typo). This file's App Name/Subtitle fields now mirror that
live state so a future `--metadata --apply` does not revert it.

## App ID
`6800049398` (`apps.appInfos` / `appStoreVersions` target for `scripts/appstore-publish.mjs`)

## Category
Travel & Local

## Content Rating
4+ (Everyone)

## Supported Languages
English (primary), German

## Privacy Policy URL
https://vacationist.app/privacy-policy.html

---

# English (en-US)

## App Name (max 30 chars)
Vacationist

## Subtitle (max 30 chars)
Group Trip Planner

## Promotional Text (max 170 chars, editable without a new version submission)
New: start a trip with people you've travelled with before, and invite a friend to the app - straight from your Profile tab.

## Description (max 4000 chars)

Planning a group trip? Vacationist puts the whole trip in one shared place - so your group stops juggling polls in one chat, expenses in another app and the plan in a spreadsheet.

VOTE, DON'T ARGUE
Suggest activities and let the whole group vote - thumbs up, thumbs down, or block an idea entirely. What wins gets locked in.

SPLIT EVERY COST
Log an expense, attach the receipt, pick who paid and how to split it - equally or with custom amounts. Balances update instantly, and the settle-up screen shows the fewest payments that clear the whole group. Multi-currency expenses show the exchange rate used, so a converted amount is never a mystery.

KNOW WHAT THE TRIP COST
A Trip costs card fills in as bookings and expenses land, and the Analytics tab shows your share of every trip you've taken.

FLIGHTS, TRANSFERS & TICKETS
Compare flight options, vote, then book - and keep everyone's tickets and boarding passes with the trip.

ACCOMMODATION
Booking reference, check-in times, address - all in one place, for everyone.

SHARED LISTS
Packing and shopping lists the whole group edits together, in real time.

SHARED NOTES
A living notepad for the trip - addresses, phone numbers, local tips.

WORKS OFFLINE
Read your cached plan and keep adding expenses, votes and list items for a week without signal. Changes wait on your phone and sync by themselves when you're back online.

ENCRYPTED TRAVEL DOCUMENTS
Passport and ID details are encrypted (AES-256) and unlocked with biometrics. Give a travel companion temporary access when needed - revoke it any time.

ONE LINK, EVERYONE IN
Guests join through an invite link - no account needed. Already travelled with someone on Vacationist before? Add them to a new trip straight from your recent travel companions, no link needed.

INVITE A FRIEND
Love planning with Vacationist? Share the app from your Profile tab and get a friend started in one tap.

SMART NOTIFICATIONS
Know when a teammate suggests an activity, logs an expense or the group reaches a decision - without being flooded.

ALSO ON THE WEB
Use the same trips in your browser at web.vacationist.app.

Free, no ads. Built in Switzerland.

Sign in with Google or a magic link - no passwords to remember. Sensitive travel-document fields are encrypted at rest; push notifications are delivered through Expo's secure push service.

## Keywords (max 100 bytes, comma-separated, no spaces around commas needed but counted; excludes words already in the App Name)
travel planner,split expenses,itinerary,vacation,voting,holiday,packing list,offline,friends,costs

## What's New (max 4000 chars) - this version

Plan with the people you already know.

- Starting a new trip now suggests people you've travelled with on Vacationist before - add them with one tap, no invite link needed.
- Invite a friend to the app straight from your Profile tab.
- A smoother path from trying Vacationist as a guest to keeping your trips in a full account.
- Removed the old first-run tutorial; a quick recovery banner on the Profile tab now covers notification permissions instead.

---

# Deutsch (de-DE)

## App-Name (max. 30 Zeichen)
Vacationist

## Untertitel (max. 30 Zeichen)
Gruppenreiseplaner

## Werbetext (max. 170 Zeichen, ohne neue Versionseinreichung änderbar)
Neu: eine Reise mit bisherigen Mitreisenden starten und Freunde direkt im Profil-Tab zur App einladen.

## Beschreibung (max. 4000 Zeichen)

Gruppenreise planen? Mit Vacationist liegt die ganze Reise an einem gemeinsamen Ort: Schluss mit Umfragen im Gruppenchat, Ausgaben in einer anderen App und dem Plan in einer Tabelle.

ABSTIMMEN STATT DISKUTIEREN
Aktivitäten vorschlagen und die ganze Gruppe abstimmen lassen: Daumen hoch, Daumen runter oder ein Veto. Was gewinnt, wird gesetzt.

KOSTEN TEILEN
Ausgabe erfassen, Beleg anhängen und festlegen, wer bezahlt hat und wie geteilt wird: gleichmäßig oder mit eigenen Beträgen. Die Salden sind sofort aktuell, und die Abrechnung zeigt die wenigsten Zahlungen, mit denen alles ausgeglichen ist. Bei Ausgaben in Fremdwährung steht der verwendete Wechselkurs direkt dabei.

WAS HAT DIE REISE GEKOSTET?
Die Reisekosten-Übersicht füllt sich mit jeder Buchung und Ausgabe, und im Analyse-Tab siehst du deinen Anteil an allen bisherigen Reisen.

FLÜGE, TRANSFERS & TICKETS
Flugoptionen vergleichen, abstimmen und buchen. Die Tickets und Bordkarten aller bleiben bei der Reise.

UNTERKÜNFTE
Buchungsnummer, Check-in-Zeiten und Adresse: alles an einem Ort und für alle sichtbar.

GEMEINSAME LISTEN
Pack- und Einkaufslisten, die alle gemeinsam und in Echtzeit bearbeiten.

GEMEINSAME NOTIZEN
Ein Notizblock für die Reise: Adressen, Telefonnummern, Tipps vor Ort.

AUCH OFFLINE NUTZBAR
Den Reiseplan lesen und Ausgaben, Stimmen und Listenpunkte ergänzen, eine Woche lang ohne Empfang. Änderungen warten auf dem Handy und werden automatisch abgeglichen, sobald du wieder online bist.

VERSCHLÜSSELTE REISEDOKUMENTE
Pass- und Ausweisdaten sind mit AES-256 verschlüsselt und werden per Biometrie entsperrt. Mitreisende können vorübergehend Zugriff bekommen, jederzeit widerrufbar.

EIN LINK, ALLE DABEI
Gäste treten per Einladungslink bei, ganz ohne Konto. Schon einmal mit jemandem auf Vacationist gereist? Dann lässt sich diese Person direkt aus den letzten Mitreisenden zu einer neuen Reise hinzufügen, ganz ohne Link.

FREUNDE EINLADEN
Vacationist gefällt dir? Teile die App direkt aus dem Profil-Tab und hol eine Freundin oder einen Freund mit einem Tipp an Bord.

BENACHRICHTIGUNGEN MIT AUGENMASS
Du erfährst, wenn jemand eine Aktivität vorschlägt, eine Ausgabe einträgt oder die Gruppe eine Entscheidung trifft, ohne Flut an Meldungen.

AUCH IM WEB
Dieselben Reisen im Browser unter web.vacationist.app.

Kostenlos, ohne Werbung. Entwickelt in der Schweiz.

Anmeldung mit Google oder per Magic Link, keine Passwörter, die du dir merken musst. Sensible Felder der Reisedokumente werden verschlüsselt gespeichert; Push-Benachrichtigungen laufen über den sicheren Push-Dienst von Expo.

## Schlüsselwörter (max. 100 Byte, kommagetrennt)
Reiseplanung,Kosten teilen,Urlaub,Abstimmung,Packliste,offline,Freunde,Ausgaben,Mitreisende

## Neuigkeiten (max. 4000 Zeichen) - diese Version

Planen mit Menschen, die du schon kennst.

- Beim Anlegen einer neuen Reise werden jetzt frühere Mitreisende auf Vacationist vorgeschlagen: mit einem Tipp hinzufügen, kein Einladungslink nötig.
- Freunde direkt aus dem Profil-Tab zur App einladen.
- Ein glatterer Übergang vom Ausprobieren als Gast zum vollen Konto mit allen Reisen.
- Das alte Einführungstutorial wurde entfernt; ein kurzer Hinweis im Profil-Tab deckt Benachrichtigungsrechte jetzt stattdessen ab.
