# Auftrag: Monatsübersicht als Deckungsliste – reicht das Geld für die nächste Zins- und Tilgungszahlung?

Du arbeitest im Repository `Assetmanagemnt-tool-`. Lies zuerst `CLAUDE.md`, `AGENTS.md`, `docs/berechnen-statt-eingeben.md`, die Next.js-Doku unter `node_modules/next/dist/docs/` und `docs/design/README.md`. Alle Projektregeln gelten weiter. Die wichtigsten für diesen Auftrag:
- **Berechnen statt eingeben.** Jede Zahl der neuen Liste wird im Code gerechnet und zeigt per ⓘ Formel, Werte, Quellen und Stichtage.
- **Unbekannt statt 0.** Fehlt ein Kontostand, eine Rate oder ein HV-Stand, ist das Ergebnis „unbekannt“, mit Hinweis, was fehlt, und Link zum Nachtragen (`nachtragen`). Nie mit 0 auffüllen, nie schätzen.
- Beträge nur als Decimal, Texte nur über `src/i18n`, Farben nur aus `src/lib/farben.ts`, Listen nur mit `Tabelle`.
- **Bestehende Zahlen bleiben gleich.** Ausblick, Reichweite und Übertrag der heutigen Monatsende-Übersicht rechnen weiter wie bisher. Die neue Liste ist eine neue Sicht mit eigener Rechnung. Vergleiche den Seitentext der übrigen Seiten aus `CLAUDE.md` für beide Demo-Mandanten vor und nach dem PR.

Ein PR.

---

## Worum es geht

Die Seite **Finanzierung → Zahlungen → Monatsende-Übersicht** (`/monatsende`, `src/app/(app)/monatsende/page.tsx`) zeigt heute je Gesellschaft Kontostand, Veränderung, HV-Konten, erwarteten Stand zum Ende des nächsten Quartals, Übertrag und Reichweite. Das ist zu viel auf einmal, und die eigentliche Frage des Eigentümers steht nicht vorne.

Die Frage, die die Liste ab jetzt auf einen Blick beantworten soll, je Gesellschaft:

1. **Reicht das Gesellschaftskonto für die nächste Zins- und Tilgungszahlung?**
2. **Wenn nicht: Reicht es mit einem Übertrag vom HV-Konto?** Wie viel, von welchem Haus?
3. **Wenn auch das nicht reicht: Wie viel muss ich neu einzahlen?**

„Nächste Zahlung“ heißt: zum Ende des Monats oder des Quartals, je nachdem, wie die Kredite der Gesellschaft laufen (Feld `zahlweise` am Kredit: `MONATLICH`, `QUARTALSWEISE`, `HALBJAEHRLICH`, `JAEHRLICH`).

---

## 1. Rechnung (neu, in `src/lib/deckung.ts`)

Reine Funktionen ohne Datenbankzugriff, mit Tests (`src/lib/deckung.test.ts`). Nutze vorhandene Bausteine, statt neu zu rechnen:
- fällige Raten je Kredit und Monat: `zahlungsmonat`, `zurueckgezahlt` und die Zins-/Tilgungsberechnung aus `src/lib/quartalszahlungen.ts` bzw. `projektion` in `src/lib/gesellschaftskonto.ts` (dieselben Beträge wie in „Zins & Tilgung je Quartal“, keine zweite Formel),
- Stand Gesellschaftskonto: `rechneMonatsende` / `kontoverlauf` (belegt oder berechnet),
- HV-Stände: `hvKontenAm` in `src/lib/daten/monatsende.ts`,
- Übertragsvorschlag: `uebertragsVorschlag` (größte Stände zuerst).

### 1.1 Zahltermin und Zeitraum je Gesellschaft
- Ausgangspunkt ist das gewählte Monatsende (Filter „Monat“ wie heute).
- **Nächster Zahltermin** = das früheste Monatsende nach dem gewählten Monat, an dem mindestens ein Kredit der Gesellschaft eine Rate zahlt.
- **Betrachtungszeitraum** = vom gewählten Monatsende bis zum **Ende der Zahlperiode**:
  - Hat die Gesellschaft nur monatlich zahlende Kredite: bis zum Ende des Folgemonats.
  - Hat sie mindestens einen quartalsweise zahlenden Kredit: bis zum nächsten Quartalsende. Monatliche Raten bis dahin zählen mit, denn sie gehen vorher vom selben Konto ab.
  - Halbjährliche und jährliche Raten zählen mit, wenn sie in diesen Zeitraum fallen. Fällt die nächste davon später, steht sie als Hinweis „nächste Halbjahres-/Jahresrate am … über … €“ in der Zeile, ohne das Ergebnis zu ändern.
- Ein Umschalter über der Liste: **„Zeitraum: nächste Zahlperiode“ (Standard) | „bis Quartalsende“**. Bei „bis Quartalsende“ gilt für alle Gesellschaften das nächste Quartalsende. Die Wahl steht im Filter-Parameter (`z=quartal`), damit Links sie behalten.
- Endfällige Schlusszahlungen im Zeitraum: zählen mit und werden eigens markiert („enthält Schlusszahlung Kredit X“), wie heute `schlusszahlung`.

### 1.2 Die drei Stufen
Begriffe (alle Beträge Decimal, auf Cent):

- **Fällig (F)** = Summe Zins + planmäßige Tilgung aller Kredite der Gesellschaft im Zeitraum. Je Kredit aufschlüsselbar.
- **Gesellschaftskonto (G)** = Stand zum gewählten Monatsende (belegt, sonst berechnet; Art und Stichtag anzeigen).
- **Überdeckung** = G − F.
- **HV verfügbar (H)** = Summe über die aktiven HV-Konten der Häuser der Gesellschaft: jüngster belegter Stand bis zum Monatsende − Mindestbestand des Kontos (siehe 1.3), je Konto nicht unter 0.
- **Überdeckung mit HV** = G + H − F.

Ergebnis je Gesellschaft, genau eine der Stufen:

| Stufe | Bedingung | Anzeige |
|---|---|---|
| **Reicht** (grün) | Überdeckung ≥ 0 | „Reicht, Puffer 12.300 €“ |
| **Übertrag nötig** (gelb) | Überdeckung < 0 und Überdeckung mit HV ≥ 0 | „Übertrag 8.000 € von HV Musterstraße 5“ (bei mehreren Konten alle mit Betrag, wie `uebertragsVorschlag`) und darunter „danach Puffer x €“ |
| **Einzahlung nötig** (rot) | Überdeckung mit HV < 0 | „Einzahlung 4.500 € nötig (nach Übertrag aller verfügbaren HV-Guthaben über 11.200 €)“ |
| **Unbekannt** (grau) | G, eine Rate oder ein HV-Stand fehlt | „unbekannt: Kontostand Gesellschaftskonto fehlt“ o. ä., mit `nachtragen`-Link |

Regeln dazu:
- Fehlt nur der HV-Stand eines Hauses, ist Stufe „Reicht“ trotzdem sicher, wenn G allein reicht. Nur wenn das HV-Geld gebraucht wird, macht ein fehlender HV-Stand das Ergebnis unbekannt. Ein Übertrag wird dann nur aus bekannten Konten vorgeschlagen, mit dem Zusatz „HV-Stand von Haus Y fehlt“.
- **Veraltete Stände** (älter als `ALT_GRENZE_TAGE`) zählen, bekommen aber eine Hinweismarke „Stand vom …“, damit man sieht, dass man vor dem Überweisen nachsehen sollte.
- **Kein Zufluss eingerechnet.** Erwartete HV-Ausschüttungen, geplante Einnahmen und laufende Ausgaben (Steuern, Fees …) gehen nicht in die drei Stufen ein: Die Liste soll zeigen, ob das Geld, das schon da ist, reicht. Bereits gebuchte Überweisungen der HV nach dem Monatsende (`HvUeberweisung` mit Datum im Zeitraum) werden **nicht** doppelt gezählt: Sie sind entweder schon im HV-Stand oder schon im Gesellschaftskonto. Prüfe das an den Stichtagen und schreibe die Regel in die ⓘ-Herleitung.
- **Mindestliquidität:** Hat die Gesellschaft `mindestliquiditaet`, ändert das die Stufe nicht. Unterschreitet der Puffer (bei „Reicht“) bzw. der Puffer nach Übertrag den Wert, gibt es eine gelbe Marke „unter Mindestliquidität (x €)“.

### 1.3 Mindestbestand je HV-Konto (neues Ausgangsdatum)
Die Hausverwaltung kann nie das ganze Guthaben überweisen: Sie braucht Geld für laufende Kosten, Nebenkosten und Rücklage.
- Neues Feld `mindestbestand Decimal? @db.Decimal(14, 2)` an `HvKonto`, mit Quelle (Wertquelle wie die anderen Felder, z. B. „Absprache mit HV, Mail vom …“). Migration anlegen.
- Eingabe über `Bearbeitbar` in der HV-Konten-Karte auf der Hausseite (`hv-konten-karte.tsx`).
- Leer heißt „nicht festgelegt“: Dann zählt der ganze Stand als verfügbar, und in der Zeile steht die Marke „Mindestbestand HV nicht festgelegt“ mit Link zum Nachtragen. Das ist die einzige Stelle, an der leer nicht „unbekannt“ bedeutet; begründe das im Code-Kommentar (es ist eine Entscheidung des Eigentümers, keine fehlende Messung).
- Kautionen werden nicht abgezogen (sie liegen auf eigenen Konten). Ist im HV-Bericht eine Kautionssumme für dieses Konto erfasst, steht sie als Hinweis daneben.
- Datenhilfe-Eintrag: „Mindestbestand HV-Konto → Absprache mit der Hausverwaltung“.

---

## 2. Die Seite

Seitentitel bleibt im Navigations-Eintrag gleich, Text in `t.navigation.monatsende` aber auf **„Monatsübersicht: Deckung Zins & Tilgung“** ändern und die Seitenbeschreibung (`t.seiten.monatsende`) anpassen: „Reicht das Geld auf dem Gesellschaftskonto für die nächste Zins- und Tilgungszahlung? Wenn nicht: reicht ein Übertrag von der Hausverwaltung, oder ist eine Einzahlung nötig?“

### 2.1 Kacheln oben
1. **Reicht:** Anzahl Gesellschaften (grün).
2. **Übertrag nötig:** Anzahl und Summe der Überträge (gelb).
3. **Einzahlung nötig:** Anzahl und Summe der Einzahlungen (rot).
4. **Nächster Zahltermin:** Datum und fällige Summe über alle Gesellschaften.
5. **Unbekannt:** Anzahl, mit Link auf die erste fehlende Angabe.

### 2.2 Hauptliste (ersetzt die heutige Tabelle als erste Karte)
Sortierung: Einzahlung nötig (größter Betrag zuerst), dann Übertrag nötig (größter zuerst), dann unbekannt, dann reicht (kleinster Puffer zuerst). Spalten:

| Gesellschaft | Zahltermin | Fällig Zins | Fällig Tilgung | Gesellschaftskonto | Überdeckung | HV verfügbar | Ergebnis |
|---|---|---|---|---|---|---|---|

- **Zahltermin:** Datum, darunter klein „monatlich“ / „Quartal“ und ggf. „bis Quartalsende“.
- **Überdeckung:** mit Vorzeichen, negativ rot.
- **HV verfügbar:** Summe; ⓘ zeigt je Konto Haus, Stand, Stichtag, Mindestbestand, verfügbar.
- **Ergebnis:** Ampel-Marke mit dem Satz aus 1.2. Die Zeile ist bei „Übertrag“ gelb, bei „Einzahlung“ rot markiert (`AufklappZeilen markiert`, Farbe aus `farben.ts`).
- Fußzeile mit Summen. Unvollständige Summen wie heute: „unvollständig, x fehlen“, nie 0.
- Jede Zahl mit `MitHerleitung` (Formel, Werte, Quelle, Stichtag).

### 2.3 Aufklappen je Gesellschaft
1. **Fällige Raten im Zeitraum:** je Kredit Bank, Zahlweise, Fälligkeitsdatum, Zins, Tilgung, Summe, Herkunft (Tilgungsplan / Konditionen), Link zum Kredit.
2. **HV-Konten:** je Haus Stand, Stichtag, Mindestbestand, verfügbar, vorgeschlagener Übertrag. Ein Knopf „Übertrag als erledigt erfassen“ öffnet das vorhandene Formular `hvUeberweisungErfassen` mit vorausgefülltem Betrag und Datum (die App überweist nichts).
3. **Bisheriger Inhalt** der Aufklappzeile (Bewegungen des Monats, Kontoabgleich, Ausblick mit Zuflüssen und Ausgaben, Reichweite) bleibt darunter unverändert erhalten, unter der Überschrift „Ausblick mit erwarteten Zuflüssen und Ausgaben“. So geht nichts verloren.

### 2.4 Was mit der heutigen Tabelle passiert
Die heutigen Spalten Veränderung, Erwartet, Ergebnis (Ausblick-Übertrag) und Reicht bis wandern als zweite, standardmäßig zugeklappte Karte „Kontoentwicklung und Reichweite“ unter die neue Liste. Werte und Rechnung unverändert. Die Warnung „Reichweite Konto“ in `warnungen.ts` bleibt, wie sie ist.

### 2.5 Glossar
Neue Begriffe in `src/i18n` (Glossar und ⓘ): **Zahltermin**, **Überdeckung**, **HV verfügbar**, **Mindestbestand HV**, **Einzahlung nötig**. Bestehende Begriffe (Übertrag, Kapitaldienst, HvKonto) wiederverwenden.

---

## 3. Auch anderswo zeigen (klein)
- **Generalübersicht / „Im Blick“:** eine Zeile „Zins & Tilgung zum {Datum}: x Gesellschaften brauchen einen Übertrag, y eine Einzahlung“ mit Link auf `/monatsende`, nur wenn x + y > 0.
- **Warnung** in `src/lib/warnungen.ts`: neue Art `einzahlung` („Einzahlung nötig“), Stufe hoch, wenn eine Gesellschaft zum nächsten Zahltermin Stufe „Einzahlung nötig“ hat; Stufe mittel bei „Übertrag nötig“ mit weniger als 14 Tagen bis zum Zahltermin. Schwellen zentral ablegen, wo die anderen Ampel-Schwellen liegen.
- **Gesellschaftsseite:** dieselbe Ergebniszeile (Stufe + Satz) in der Karte zum Gesellschaftskonto.

---

## 4. Tests und Abnahme
- Unit-Tests für `deckung.ts` mindestens für: nur monatliche Kredite; gemischt monatlich + quartalsweise (Zeitraum bis Quartalsende, monatliche Raten mitgezählt); jährliche Rate außerhalb des Zeitraums (nur Hinweis); alle drei Stufen; Grenzfall Überdeckung genau 0 (= reicht); HV-Stand fehlt, aber nicht gebraucht (= reicht); HV-Stand fehlt und gebraucht (= unbekannt, Teilvorschlag); Mindestbestand größer als Stand (verfügbar 0, nicht negativ); Kredit schon zurückgezahlt; Schlusszahlung im Zeitraum.
- Beide Demo-Mandanten: Seeds so ergänzen, dass jede Stufe mindestens einmal vorkommt.
- Prüfe, dass Fällig (F) je Kredit und Quartal genau den Werten auf „Zins & Tilgung je Quartal“ entspricht. Weicht etwas ab, ist das ein Fehler in der neuen Rechnung, nicht in der alten.
- Seitentext-Vergleich der übrigen Seiten vor/nach: keine Änderung außer der Navigation-Beschriftung, der neuen Warnung und der neuen Zeile in „Im Blick“. Im PR ausdrücklich nennen.
- Lint, Typen, Tests grün; Seite in Hell und Dunkel und in allen drei Designs ansehen.

Im PR-Text: kurze Erklärung der drei Stufen mit einem Rechenbeispiel aus dem Demo-Mandanten.
