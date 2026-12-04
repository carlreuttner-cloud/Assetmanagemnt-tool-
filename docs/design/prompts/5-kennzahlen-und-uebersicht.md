# Auftrag: Fehlende Immobilien-Kennzahlen und eine Übersicht, die man sofort versteht

Du arbeitest im Repository `Assetmanagemnt-tool-`. Lies zuerst `CLAUDE.md`, `AGENTS.md`, `docs/berechnen-statt-eingeben.md`, die Next.js-Doku unter `node_modules/next/dist/docs/` und `docs/design/README.md`. Alle Projektregeln gelten weiter. Die wichtigsten für diesen Auftrag:
- **Berechnen statt eingeben.** Gespeichert werden nur Ausgangsdaten mit Quelle und Stichtag. Jede neue Kennzahl wird im Code gerechnet und zeigt per ⓘ Formel, Werte, Quellen und Stichtage.
- **Unbekannt statt 0.** Fehlt eine Ausgangszahl, ist die Kennzahl „unbekannt“, mit Hinweis, was fehlt, und Link zum Nachtragen (`nachtragen`, Phase 71). Nie mit 0 auffüllen, nie schätzen.
- Beträge nur als Decimal, Texte nur über `src/i18n`, Farben nur aus `src/lib/farben.ts`, Listen nur mit `Tabelle`.
- **Bestehende Zahlen bleiben gleich.** Neue Kennzahlen kommen hinzu, keine vorhandene ändert ihren Wert. Vergleiche den Seitentext der Seiten aus `CLAUDE.md` für beide Demo-Mandanten vor und nach jedem PR. Einzige gewollte Ausnahme: die Ampel-Schwellen der Übersicht (Teil B, Punkt 6). Diese Änderung im PR ausdrücklich nennen.

**Zwei PRs nacheinander:** zuerst Teil A (Kennzahlen), danach Teil B (Übersicht) auf Basis von Teil A.

Hintergrund: Abgleich mit den Immobilien- und Finanzierungskursen von MIT (11.431J), Wharton, Columbia, Harvard GSD und Cornell. Was dort Kern ist und im Tool fehlt, steht in Teil A. Was schon da ist (LTV, DSCR, ICR, Bruttoanfangsrendite, Faktor, Leerstand, Klumpen, Maturity Wall, Zinsrisiko, Mietpotenzial, DCF, Exit, Investoren-IRR, Instandhaltungsplan), bleibt unverändert.

---

## Teil A: Neue Kennzahlen (PR 1)

### A1. NOI (Reinertrag) im Bestand
Die wichtigste Zahl aller Kurse: was das Haus nach den Kosten des Eigentümers verdient, vor Zins, Tilgung und Steuern. Heute gibt es sie nur im Ankaufsrechner (`src/lib/ankauf.ts`, `reinertrag`) und im DCF.

- **Formel:** NOI (Jahr) = Ist-Jahresnettokaltmiete − nicht umlagefähige Bewirtschaftungskosten.
  - Leerstand und Mietausfall stecken schon in der Ist-Miete. Kein pauschales Mietausfallwagnis abziehen.
- **Ausgangsdaten:** nicht umlagefähige Kosten je Haus und Kalenderjahr, getrennt nach Kostenart:
  - Verwaltung (Hausverwaltung, WEG-Verwaltung),
  - laufende Instandhaltung (ohne aktivierte Investitionen, die schon unter „Investitionen“ stehen),
  - nicht umlagefähige Betriebskosten,
  - Sonstiges.

  Jeder Wert hat Quelle und Stichtag, zum Beispiel „HV-Jahresabrechnung 2025“.
  - Prüfe zuerst, ob sich `Hausbudget` bzw. Plan-Ist (`src/lib/hausbudget.ts`, `src/lib/plan-ist.ts`) dafür sauber nutzen lassen. Wenn nicht, lege ein eigenes Modell an (z. B. `Bewirtschaftungskosten` mit `hausId`, `jahr`, `art`, `betrag`, `quelle`, `@@index`).
  - Eingabe über `Bearbeitbar` auf der Hausseite. Das HV-Bericht-Auslesen kann die Werte als Vorschlag liefern, wenn das einfach geht. Sonst lässt du es weg und nennst es im PR.
  - Fehlende Kostenarten führen zu NOI „unbekannt“, mit Liste der fehlenden Arten.
- **Datenhilfe (Phase 71):** Eintrag „Bewirtschaftungskosten → HV-Jahresabrechnung, WEG-Abrechnung, Hausbudget; liefert Hausverwaltung oder Steuerberater“.
- **Ebenen:** Haus, Gesellschaft, Portfolio, Generalübersicht (`gruppenKennzahlen`). Die Summe ist nur vollständig, wenn alle Häuser bekannt sind (`luecken` um `bewirtschaftung` erweitern).

### A2. Nettoanfangsrendite (NIY) und NOI-Rendite
- **NIY** = NOI ÷ (Kaufpreis + Kaufnebenkosten) × 100. Das ist die Rendite auf das, was man bezahlt hat.
- **NOI-Rendite auf Verkehrswert** = NOI ÷ Verkehrswert × 100. Das ist die Rendite auf den heutigen Wert, und mit ihr vergleicht man den Zins.
- **Neues Ausgangsdatum am Haus:** `kaufnebenkosten` (Decimal, optional) mit Quelle, zum Beispiel Notarrechnung, Grunderwerbsteuerbescheid oder Maklerrechnung. Fehlt der Wert, ist die NIY „unbekannt“. Die NOI-Rendite ist davon nicht betroffen.

### A3. WALT und Mietauslaufprofil
Wie lange die Mieten vertraglich gesichert sind. Das zählt vor allem bei Gewerbe.
- **WALT** = Summe (Restlaufzeit bis Mietende × Soll-JNKM) ÷ Summe Soll-JNKM, über die aktiven Mietverhältnisse **mit** Enddatum, in Jahren mit einer Nachkommastelle.
  - Unbefristete Verträge (`ende` leer) gehen nicht in den WALT ein. Sie werden daneben als „Anteil unbefristet: x % der JNKM“ gezeigt.
  - Ist eine Verlängerungsoption gespeichert (Vertragsauslese, Phase 58), zeigst du zusätzlich „WALT inkl. Optionen“. Sonst nur bis Vertragsende.
- Je Nutzungsart rechnen: Gewerbe, Wohnen und Stellplätze. In der Übersicht steht der WALT Gewerbe.
- **Mietauslaufprofil:** Anteil der Soll-JNKM, der in diesen Zeiträumen ausläuft:
  - in 12 Monaten,
  - in 12 bis 24 Monaten,
  - in 24 bis 36 Monaten,
  - später,
  - unbefristet.

  Als Balkendiagramm auf Haus-, Gesellschafts- und Portfolioebene sowie unter Analyse → Auswertungen.
- **Warnung** in `src/lib/warnungen.ts`: mehr als 20 % der Gewerbe-JNKM eines Hauses laufen in 12 Monaten aus (Stufe mittel, über 40 % hoch). Die Schwellen stehen zentral (siehe Teil B, Punkt 6).

### A4. Debt Yield auf NOI-Basis
- **Debt Yield** = NOI ÷ Restschuld × 100. Banken nutzen das als Untergrenze (oft 8 bis 10 %).
- Der Bankbericht rechnet heute mit Ist-Miete (`src/lib/bankbericht.ts`). Diesen Wert nicht stillschweigend ändern. Benenne ihn um in „Debt Yield auf Ist-Miete“ und zeige daneben „Debt Yield (NOI)“.
- Als Covenant-Kennzahl wählbar machen: `DEBT_YIELD_NOI`. Die bestehende Auswahl bleibt.

### A5. Cashflow nach Kapitaldienst
- **Cashflow** = NOI − Zinsen − Tilgung, je Jahr.
- Solange NOI unbekannt ist, zeigst du stattdessen „Cashflow vor Bewirtschaftungskosten = Ist-JNKM − Kapitaldienst“, deutlich so beschriftet. Das ist der heutige Endwert der Mietbrücke.
- **Mietbrücke** (`mietbruecke` in `src/lib/auswertung.ts`) um zwei Schritte erweitern: nach „Ist“ kommen „Bewirtschaftungskosten“ (Abzug) und „NOI“ (Summe), danach „Zinsen“, „Tilgung“ und „Cashflow“. Ohne bekannte Kosten bleiben die beiden Schritte „unbekannt“ und die Brücke rechnet wie heute weiter.

### A6. Leverage-Spread
Ob der Kredit die Rendite hebt oder drückt.
- **Leverage-Spread** = NOI-Rendite auf Verkehrswert − gewichteter Ø-Sollzins (`durchschnittszins` aus `src/lib/zinsrisiko.ts`), in Prozentpunkten.
- Positiv heißt: Der Hebel wirkt positiv. Negativ heißt: Jeder Kredit-Euro senkt die Eigenkapitalrendite.
- Gilt je Haus, Gesellschaft und Portfolio. Unter 0 gibt es eine Warnung (Stufe mittel).

### A7. DSCR bleibt, wie er ist
Carl hat am 30.11.2026 entschieden: Der DSCR wird mit Ist-Nettokaltmiete gerechnet. Das bleibt so. Im ⓘ des DSCR steht zusätzlich „DSCR auf NOI-Basis: x,xx“, sobald NOI bekannt ist. Dort steht auch der Satz, dass manche Banken so rechnen.

### Für alle neuen Kennzahlen
- Eine reine Funktion je Kennzahl in `src/lib/kennzahlen.ts` (oder einer eigenen Datei), mit Vitest-Tests:
  - Normalfall,
  - fehlende Daten → `null`,
  - Division durch 0,
  - gemischte Stichtage.
- Glossar in `src/i18n` mit kurzem und langem Text: NOI, NIY, NOI-Rendite, WALT, Mietauslaufprofil, Debt Yield, Cashflow nach Kapitaldienst, Leverage-Spread.
- **Demo-Mandanten ergänzen**, damit die Zahlen nicht überall „unbekannt“ sind:
  - Bewirtschaftungskosten für die meisten Häuser, aber nicht für alle (die Lücke soll sichtbar bleiben),
  - Kaufnebenkosten für etwa die Hälfte,
  - Gewerbemieter mit gestaffelten Mietenden, darunter einer, der in 8 Monaten ausläuft.
- `docs/funktionsuebersicht.md` aktualisieren (Tabelle Kennzahlen) und das PDF neu erzeugen.

---

## Teil B: Übersicht, die man in fünf Sekunden versteht (PR 2)

Datei: `src/app/(app)/page.tsx`. Ziel: Wer die Startseite öffnet, kann sofort vier Fragen beantworten: **Ist alles in Ordnung? Was ist es wert? Was schulden wir? Was bleibt übrig?** Danach kommen die Risiken, dann die Details.

### 1. Ganz oben: Statuszeile
- Direkt unter dem Seitenkopf steht eine Zeile mit Ampelpunkt. Ihr Text lautet entweder „Alles im grünen Bereich“ oder „3 Punkte brauchen Aufmerksamkeit“.
- Darunter folgen höchstens drei Warnungen der Stufe „hoch“, jeweils mit Link zum Objekt, und „alle anzeigen“ (springt zu `#warnungen`).
- Daneben steht klein die Vollständigkeit der Daten, zum Beispiel „2 von 14 Häusern ohne Verkehrswert, LTV daher unvollständig“, mit Link zu „Fehlende Daten“.
- Die vorhandene `SeitLoginZeile` bleibt darunter.

### 2. Erste Reihe: vier große Kacheln, jede beantwortet eine Frage
| Kachel | Großer Wert | Darunter | Ampel |
|---|---|---|---|
| Was ist es wert? | Verkehrswert | Veränderung zum Vorjahr in € und %, Kaufpreis | – |
| Was schulden wir? | Restschuld (belegt) | LTV, Covenant-Grenze | LTV |
| Was kommt rein? | Ist-JNKM | Soll-JNKM, NOI | – |
| Was bleibt übrig? | Cashflow nach Kapitaldienst pro Jahr | DSCR, Covenant-Grenze, ICR | DSCR |

- Der Fragesatz steht klein über dem Fachbegriff, zum Beispiel „Was bleibt übrig?“ über „Cashflow nach Kapitaldienst“. Die Begriffe bleiben per `Begriff` erklärt.
- Ist der Cashflow negativ, steht der Wert in der Farbe „schlecht“ mit Minuszeichen. Ein Ausweis in Klammern genügt nicht.
- Jede Kachel ist ein Link auf ihre Detailseite:
  - Verkehrswert → Bewertung,
  - Restschuld → Kreditspiegel,
  - Miete → Mieter,
  - Cashflow → Auswertungen mit Mietbrücke.

  Falls `Kachel` noch kein `href` kennt, ergänzt du es so, dass die Karte als Ganzes klickbar und per Tastatur erreichbar ist.

### 3. Zweite Reihe: Risiken (kleine Kacheln)
- **Leerstand** (Fläche) mit dem kleinen Kreis nach Nutzungsart, wie heute.
- **Mietrückstand** (nur mit Hausverwaltungsdetails, wie heute), zusätzlich in Monatsmieten.
- **Nächste Zinsbindung:**
  - Datum und Restschuld,
  - „in 14 Monaten“,
  - Ampel nach den Zinsbindungs-Schwellen.

  Darunter steht „Restschuld bis Ende 2027 fällig: x €“. Link auf Refinanzierung.
- **WALT Gewerbe** mit „x % der JNKM laufen in 12 Monaten aus“. Gibt es kein Gewerbe, entfällt die Kachel.
- **Ø-Zins** mit Leverage-Spread darunter. Ein positiver Spread wird grün gezeigt, ein negativer rot, jeweils mit Pfeil.

### 4. Dritte Reihe: Rendite und Eigenkapital (kleine Kacheln)
- **NOI-Rendite auf Verkehrswert**, darunter NIY und Bruttoanfangsrendite.
- **Kaufpreisfaktor** und Mietrendite.
- **Mietpotenzial** pro Jahr aus dem Marktvergleich (`mietpotenzialJahr`), nur wenn Marktdaten vorhanden sind. Sonst entfällt die Kachel. Sie zeigt nicht „unbekannt“, denn das ist keine Pflichtzahl.
- **Eigenkapital** (wie heute) mit der Zahl der Häuser und Kredite.

### 5. Darunter
1. **Mietbrücke** kompakt als Wasserfall: Potenzial → Leerstand → Soll → Minderung → Ist → Bewirtschaftung → NOI → Zinsen → Tilgung → Cashflow. Dieselbe Komponente wie unter Auswertungen, nur niedriger. Sie macht auf einen Blick klar, wo das Geld bleibt.
2. **Warnungen**, wie heute.
3. **Entwicklung** (Verkehrswert und Restschuld) und **Zinsbindungsprofil**, wie heute.
4. **Gesellschaften-Tabelle:** Neu kommen die Spalten NOI, Cashflow und eine Ampel-Spalte hinzu. Die Ampel zählt die roten und gelben Punkte aus `matrixZeile` und verlinkt auf die Risikomatrix. Die übrigen Spalten bleiben.
5. **Glossar:** neue Begriffe ergänzen.

### 6. Eine Quelle für Ampel-Schwellen
Heute widersprechen sich die Schwellen:
- **Übersicht** (`page.tsx`): fest eingetragen sind LTV > 70, DSCR < 1,2 und Leerstand ≥ 10.
- **Risikomatrix** (`MATRIX_SCHWELLEN` in `src/lib/auswertung.ts`): LTV gelb 65 / rot 75, DSCR gelb 1,3 / rot 1,1, Leerstand gelb 5 / rot 10.

So soll es künftig sein:
- Alle Ampeln (Übersicht, Matrix, Warnungen, neue Kennzahlen) lesen aus einer zentralen Datei, zum Beispiel `src/lib/schwellen.ts`.
- Startwerte sind die der Risikomatrix, ergänzt um:
  - Zinsbindung (24 / 12 Monate),
  - Debt Yield NOI (gelb unter 9 %, rot unter 7 %),
  - Leverage-Spread (gelb unter 1 Pp, rot unter 0),
  - Mietauslauf Gewerbe in 12 Monaten (gelb 20 %, rot 40 %).
- Gibt es einen Covenant, gilt die strengere Grenze von Covenant und Schwelle.
- Das ⓘ jeder Ampel nennt „gelb ab …, rot ab …, Quelle: Standard bzw. Covenant Kredit X“.
- Optional, nur wenn es einfach ist: Schwellen je Mandant unter Verwaltung → Einstellungen änderbar.

### 7. Lesbarkeit
- Höchstens vier große und fünf kleine Kacheln je Reihe. Jede Reihe bekommt eine kleine Abschnittsüberschrift: „Auf einen Blick“, „Risiken“, „Rendite“.
- Auf dem Handy werden die vier großen Kacheln zwei mal zwei angeordnet, die kleinen stehen untereinander. Es gibt kein waagerechtes Scrollen.
- „Unbekannt“ wird überall gleich dargestellt (`Unbekannt` bzw. `Kennzahl`), immer mit dem Grund im ⓘ.
- Alle drei Designs (Klassisch, Modern, Warm) und hell/dunkel prüfen.

### Abnahme Teil B
- Screenshots vorher und nachher, Desktop und Handy, beide Demo-Mandanten, im PR.
- Die Werte aller bisherigen Kennzahlen sind identisch (Seitentext-Vergleich). Geändert haben sich nur die Ampelfarben laut Punkt 6. Die Änderungen sind im PR aufgelistet.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` laufen ohne Fehler.
- `docs/funktionsuebersicht.md` ist aktualisiert und das PDF neu erzeugt.

## Nicht in diesem Auftrag
Diese Punkte kommen später: Gesamtrendite (Total Return), Cash-on-Cash und IRR je Haus, Ø Leerstandsdauer, Risikoklasse (Core/Value-Add), Prüfliste Recht und Lage (Erbbaurecht, Klimarisiko), Mieterbonität. Der Bearbeiten-Modus wird separat geprüft.
