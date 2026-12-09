# Prompt 8: Excel-Exporte im Stil „Klassisch“ – ein Blatt je Seite, mit Herleitung und Diagramm

> Für Claude Code im Repo `Assetmanagemnt-tool-`. Bitte zuerst `CLAUDE.md`, `AGENTS.md` und die Next.js-Hinweise in `node_modules/next/dist/docs/` lesen. Alle Projektregeln gelten (Decimal statt number, „unbekannt“ statt 0, Texte nur über `src/i18n`, Farben nur aus `src/lib/farben.ts`, Funktionsübersicht pflegen, „Design-Änderungen ändern keine Zahlen“).

## 1. Ziel

Der Knopf **Exportieren → Excel** (`src/components/export-leiste.tsx`, eingebunden in `src/app/(app)/layout.tsx`) soll auf **jeder Seite mit einer Tabelle** eine Excel-Datei liefern, die so aussieht wie die Vorlage **A „Klassisch“**:

- Vorlage (bitte ansehen, sie ist der Maßstab): `docs/design/excel-vorlagen/Vorlage-A-Klassisch.xlsx` und `Vorschau-A-Klassisch.pdf` (vier Beispielseiten: Kredite, Haus, Mieterliste, Monatsübersicht).
- Hintergrund und Regeln: `docs/design/bibliothek/excel-berichtsgestaltung.md` (IBCS, FAST Standard, ICAEW, AICPA, Stephen Few).

Heute liest der Export nur die sichtbare Ansicht aus und verteilt sie auf mehrere Blätter (Info, Kennzahlen, je Tabelle ein Blatt), ohne Aufbau und ohne Herleitung. Künftig gilt:

1. **Ein Blatt je Download.** Alles, was die Endzahlen erklärt, steht auf diesem einen Blatt.
2. **Je Seite ein eigener Aufbau.** Was im Export steht, richtet sich nach der Seite (Kredite zeigen Kapitaldienst und LTV/DSCR, ein Haus zeigt Miete → NOI → Cashflow, die Mieterliste zeigt WALT und Leerstand …).
3. **Alle Zahlen, die für die Endzahl nötig sind, stehen im Blatt**, von oben nach unten aufgebaut, mit nummerierten Überschriften und Unterüberschriften.
4. **Gibt es auf der Seite ein Diagramm, steht es auch in der Excel-Datei**, und zwar einmal, unter dem Kennzahlenblock, mit Titel und Einheit.
5. Der Export ändert **keine Zahl**: Er nutzt exakt die Werte, die die Seite anzeigt (gleiche Berechnung, gleiche Rundung, gleicher Stichtag, gleiche Filter, gleiche Sichtbarkeit/Rechte).

## 2. Aufbau jedes Exports (Layout „Klassisch“)

Reihenfolge von oben nach unten (Zeilen wie in der Vorlage):

| Teil | Inhalt | Format |
|---|---|---|
| Kopf Zeile 1 | **Was** + Einheit, z. B. „Kreditübersicht in €“ | Arial 16 fett, Akzentfarbe |
| Kopf Zeile 2 | **Wer**: Mandant · Gesellschaft/Haus/Portfolio · aktive Filter in Worten | Arial 11 fett |
| Kopf Zeile 3 | **Wann**: „Stichtag TT.MM.JJJJ · erstellt TT.MM.JJJJ von Name · Filter: …“ (bei „Stand zum“-Ansicht diesen Stand) | Arial 10 grau, darunter Linie in Akzentfarbe über die ganze Breite |
| Auf einen Blick | 3–4 Endzahlen der Seite: Bezeichnung, Wert (fett), kurzer Zusatz kursiv grau („1 Kredit ohne Beleg“) | Liste wie Vorlage |
| Diagramm (falls die Seite eins hat) | Diagramm mit Titel und Einheit, ca. 16 × 8 cm | siehe Abschnitt 5 |
| Spaltenkopf | Nr. · Bezeichnung · Datenspalten · „Quelle · Stichtag · Herleitung“ | weiße fette Schrift auf Akzentfläche, Zahlenköpfe rechtsbündig, Zeilenumbruch, Höhe 30 |
| Abschnitte | „1 Reuttner Wohnbau GmbH & Co. KG“, „2 …“ (bei Detailseiten „1 Flächen“, „2 Mieteinnahmen“ …) | fett, Akzentfarbe, hellblaues Band über die ganze Breite (`kopfHintergrund`) |
| Detailzeilen | Nr. „1.1“, „1.2“ in grau, Bezeichnung eingerückt, Werte | normal |
| Zwischensumme | „= Summe …“ bzw. „= NOI“, Werte als **Excel-Formel** (`=SUM(…)`, `=D21-D31`) | fett, dünne Linie darüber |
| Ergebnis | Endzahl der Seite („= Gesamt …“, „= Cashflow nach Kapitaldienst“) | fett, Linie darüber, Doppellinie darunter |
| Kennzahlen | eigener letzter Abschnitt „Kennzahlen …“: Ausgangswerte und die daraus gerechneten Kennzahlen (LTV, DSCR, WALT …) als Formeln, Wert direkt neben der Bezeichnung, Herleitung daneben („= 3.1 ÷ 3.2“) | wie oben |
| Fuß | **Hinweise** (Lücken in Rot: „Unvollständig: …“, abweichende Stichtage), **Abkürzungen** (aus dem Glossar in `src/i18n`, nur die im Blatt vorkommenden), **Quellen** | Arial 9 grau |

Weitere feste Regeln:

- Schrift Arial überall; keine Gitternetzlinien; Fenster unter dem Spaltenkopf und rechts der Bezeichnung fixiert; Spaltenkopf beim Drucken wiederholen; A4, Querformat bei mehr als 5 Datenspalten, sonst Hochformat; auf eine Seite Breite (bei kurzen Blättern auch eine Seite Höhe); Fußzeile „Blattname · Seite x von y“.
- Zahlen als echte Excel-Zahlen mit Format: Beträge `#,##0 "€";(#,##0 "€");"–"` (Minus in Klammern wie Vorlage), Prozent `0.0%` (Zinssätze `0.00%`) als Anteil, Faktor `0.00 "x"`, Fläche `#,##0 "m²"`, €/m² `#,##0.00 "€/m²"`, Jahre `0.0 "J."`, Datum `dd.mm.yyyy`. Text links, Zahlen und Daten rechts. Keine verbundenen Zellen im Zahlenbereich, nichts ausblenden.
- **Unbekannt statt 0:** fehlende Werte als Text „unbekannt“ (rot kursiv, per bedingter Formatierung für das ganze Blatt), Formeln mit `IF(ISNUMBER(…);…;"unbekannt")`, Summen mit Lücken heißen „(unvollständig)“ und bekommen einen roten Hinweis im Fuß.
- **Herleitung:** Jede Zwischensumme und Kennzahl ist eine Formel auf Zellen darüber. Die letzte Spalte nennt Quelle und Stichtag der Ausgangswerte und den Rechenweg mit den Nummern („= 2.4 − 3.5“, „Kontoauszug 31.10.2026“). Was die App per ⓘ zeigt (Formel, Werte, Quellen, Stichtage), gehört hierher.
- **Monat und Jahr:** Wo eine Monatsmiete steht, steht die Jahresnettokaltmiete daneben (CLAUDE.md).
- Farben: das Klassisch-Aussehen gilt für **alle** Benutzer, unabhängig vom gewählten Design (Akzent `DESIGN_PALETTE.KLASSISCH.export.akzent` = #1d3a6a, Band `kopfHintergrund`). Rot/Grün/Gelb nur für Hinweise und Lücken, nicht für normale Zahlen. Neue Farbkonstanten nur in `src/lib/farben.ts`.
- Dateiname wie bisher über `dateiName()` aus `src/lib/export.ts`.

## 3. Technischer Aufbau

1. **Exportmodell (neu, `src/lib/export/modell.ts`)**: ein reines Datenmodell ohne Excel-Bezug, z. B.

   ```ts
   type ExportModell = {
     titel: string; wer: string; wann: string;            // Kopf
     aufEinenBlick: ExportKennzahl[];                      // 3–4 Endzahlen (Verweis auf Zeilen-IDs)
     spalten: ExportSpalte[];                             // Titel, Typ (betrag|prozent|zins|faktor|flaeche|eurQm|jahre|datum|text|zahl), Breite
     abschnitte: ExportAbschnitt[];                       // Nr., Titel, Zeilen (detail|zwischensumme|ergebnis|text|kennzahl), Unterabschnitte
     diagramme: ExportDiagramm[];                         // Titel, Einheit, Art (linie|saeulen|balken|wasserfall), x-Werte, Reihen
     hinweise: string[]; abkuerzungen: string[]; quellen: string[];
   };
   ```

   Zellwerte kommen als Decimal-Text oder `null` (= unbekannt), nie als `number`. Zwischensummen und Kennzahlen beschreiben ihre Rechnung über Zeilen-IDs (`summe: ["1.1","1.2"]`, `formel: { art: "quotient", zaehler: "3.1", nenner: "3.2" }`), damit der Renderer echte Excel-Formeln schreiben kann. Zusätzlich hat jede berechnete Zeile den Wert, den die App gerechnet hat: Der Renderer schreibt die Formel, und ein Test prüft, dass Formel und App-Wert übereinstimmen.

2. **Renderer (neu, `src/lib/excel/klassisch.ts`)**: baut aus einem `ExportModell` mit exceljs genau das Layout aus Abschnitt 2 (eine Funktion, für alle Seiten gleich). Er läuft im Browser in der Export-Leiste (exceljs wird dort schon genutzt) und muss deshalb ohne `server-only` und ohne `@/i18n` auskommen (Texte stecken im Modell).

3. **Seiten-Exporte (neu, `src/lib/export/seiten/*.ts`)**: je Seite eine Funktion `exportKredite(daten, t, f) → ExportModell`. Sie bekommt **dieselben schon gerechneten Daten**, die die Seite rendert (keine zweite Berechnung). Die Seite gibt das Modell mit einer kleinen Server-Komponente `<ExportDaten modell={…} />` als `<script type="application/json" data-export-modell>` aus. Die Export-Leiste liest es und ruft den Renderer auf. Rechte, Sichtbarkeit (`sichtbarkeit()`), Filter und „Stand zum“ gelten damit automatisch.

4. **Ersatz für Seiten ohne eigenen Export:** Hat eine Seite (noch) kein Modell, baut die Export-Leiste es aus der Ansicht (wie heute: Kacheln → „Auf einen Blick“, je `<section>` mit `<h2>` ein Abschnitt, Tabellenzeilen → Detailzeilen, `<tfoot>` → Zwischensumme, Quellenzeilen → letzte Spalte) und rendert es **ebenfalls im Klassisch-Layout auf einem Blatt**. So sieht ab sofort jeder Download gut aus, und die wichtigen Seiten bekommen nach und nach ihren eigenen Aufbau.

5. Die bisherige Auswahl vor dem Export (Tabellen/Spalten an/aus, Regel- und KI-Prüfung in `src/lib/export-auswahl.ts`) bleibt. Sie wirkt jetzt auf Abschnitte und Spalten des Modells, nicht mehr auf Blätter. Das Glossar-Blatt entfällt, die Abkürzungen stehen im Fuß.

## 4. Welche Exporte es gibt (Katalog)

Fünf Arten. Jede Seite gehört zu genau einer. **Priorität 1** zuerst bauen (eigener Seiten-Export), danach Priorität 2. Alles Übrige läuft über den Ersatz aus Abschnitt 3.4.

### Art 1: Bestandsliste (gruppiert, mit Summen und Kennzahlen am Ende)
Zeilen gruppiert (meist nach Gesellschaft oder Haus) mit Zwischensumme je Gruppe, Gesamtzeile und dem Abschnitt „Kennzahlen“.

| Seite | Gruppen | Wichtige Spalten | Kennzahlen am Ende | Prio |
|---|---|---|---|---|
| `/kredite` Kreditübersicht | Gesellschaft | Bank, Zinsart, Zinssatz, Zinsbindung bis, Ursprungsbetrag, Restschuld belegt, Saldo vom (+Quelle), Zinsen p. a., Tilgung p. a., Kapitaldienst p. a. | Restschuld gesamt, Verkehrswert belastete Häuser, LTV, JNKM, Kapitaldienst, DSCR (auf Nettokaltmiete), Ø Zinssatz gewichtet, Anteil Zinsbindung < 24 Monate | 1 |
| `/mieter` Mieterliste | Haus | Einheit, Mieter, Nutzung, Fläche, NKM Monat, €/m², JNKM, Mietbeginn, Vertragsende, Restlaufzeit, Kaution, Indexierung/Staffel, Rückstand | Mietfläche, Leerstand m² und %, JNKM gesamt und je Nutzung, WALT (gewichtet nach JNKM), Ø Miete je m² Wohnen/Gewerbe, Rückstände gesamt | 1 |
| `/haeuser` | Gesellschaft | Fläche, Einheiten, Leerstand, JNKM, Verkehrswert, Restschuld, LTV | Summen, LTV, Bruttoanfangsrendite | 1 |
| `/gesellschaften` | – | Häuser, JNKM, Werte, Restschuld, Eigenkapital, Konto | Summen, LTV, DSCR | 1 |
| `/kreditspiegel`, `/tilgungsplaene`, `/zinsanpassungen`, `/sondertilgungen`, `/sicherheiten`, `/beleihungsreserve` | Gesellschaft/Kredit | wie Seite | je Seite die Endzahl | 2 |
| `/einheiten`, `/leerstaende`, `/rueckstaende`, `/indexmieten`, `/gewerbe`, `/stellplaetze`, `/fristen`, `/versicherungen`, `/hausverwaltungen`, `/investoren`, `/beteiligte`, `/portfolios`, `/renditen`, `/investitionen`, `/instandhaltung` | Haus oder Gesellschaft | wie Seite | je Seite die Endzahl (z. B. Leerstandsquote, Rückstände gesamt, Prämien p. a.) | 2 |

### Art 2: Objektblatt (Detailseite, Herleitung von oben nach unten)
Eine Spalte „Wert“ (plus Einheit und Stand), Abschnitte rechnen Schritt für Schritt zur Endzahl.

| Seite | Abschnitte (Beispiel) | Prio |
|---|---|---|
| `/haeuser/[id]` | 1 Flächen und Leerstand → 2 Mieteinnahmen (NKM Monat → JNKM) → 3 Nicht umlagefähige Kosten → 4 NOI → 5 Kapitaldienst → 6 Cashflow nach Kapitaldienst → 7 Wert und Kennzahlen (Verkehrswert, Restschuld, Eigenkapital, LTV, DSCR, Nettoanfangsrendite). Diagramm: Mietverlauf. | 1 |
| `/gesellschaften/kredite/[id]` (Kreditblatt) | 1 Vertragsdaten → 2 Zins (Referenzzins + Marge, Floor, Sicherung → Zinssatz) → 3 Rate und Kapitaldienst → 4 **Restschuld je Jahr (belegte Salden mit Quelle, Plan laut Tilgungsplan, Abweichung)** → 5 Kennzahlen. Diagramm: Restschuld je Jahr (Säulen belegt, Linie Plan). | 1 |
| `/gesellschaften/[id]` (+ Finanzen, Gesellschafter, Gebühren, Waterfall) | Häuser → JNKM → Kosten → Kapitaldienst → Konto → Eigenkapital; Finanzen: EBITDA je Geschäftsjahr mit Diagramm | 2 |
| `/mieter/vertraege/[id]`, `/mieter/personen/[id]`, `/hausverwaltungen/[id]`, `/investoren/[id]`, `/versicherungen/[id]`, `/energie/[id]`, `/instandhaltung/[id]`, `/investitionen/[id]`, `/transaktionen/[id]` | Stammdaten → Beträge → Ergebnis | 2 |

### Art 3: Entwicklung (Zeitreihe: Jahre oder Monate als Spalten, Diagramm Pflicht)
Zeilen = Objekte (Häuser, Kredite, Hausverwaltungen), Spalten = Zeitpunkte, dazu „Δ erstes → letztes Jahr“ absolut und in %. Gesamtzeile als Formel.

| Seite / Export | Inhalt | Diagramm | Prio |
|---|---|---|---|
| **JNKM-Entwicklung** (`/hausverwaltungen`, `/haeuser/[id]` Mietverlauf, auch auf `/auswertungen`) | JNKM je Haus bzw. Hausverwaltung je Monat/Jahr im gewählten Zeitraum und in der gewählten Darstellung (in €, % seit Beginn, % zum Vorjahr), Leerstand daneben | Linien je Haus/HV (wie Seite) | 1 |
| **Kreditentwicklung** (`/kredite` zweiter Download „Entwicklung“, `/gesellschaften/kredite/[id]`, `/tilgungsplaene`) | Restschuld je Kredit je Jahresende: belegt (mit Quelle) und Plan, Tilgung je Jahr, Zinsen je Jahr, Zinssatz je Jahr | Säulen Restschuld je Jahr, Linie Plan | 1 |
| `/liquiditaet`, `/plan-ist`, `/budget`, `/stichtagsvergleich`, `/zinsrisiko`, `/energie`, `/rueckstaende` (Verlauf) | wie Seite | wie Seite | 2 |

Hat eine Seite mehrere Download-Arten (z. B. Kredite: „Übersicht“ und „Entwicklung“), zeigt das Menü Exportieren → Excel ein kleines Untermenü mit diesen Einträgen. Jeder Eintrag ist ein eigenes Blatt in einer eigenen Datei.

### Art 4: Prüf- und Rechenblatt (Stufenrechnung, Spalten = Gesellschaften oder Szenarien)
| Seite | Inhalt | Prio |
|---|---|---|
| `/monatsende` | 1 Gesellschaftskonto (Stand − Mindestbestand = verfügbar) → 2 Fällig (Zinsen + Tilgung) → 3 Stufe 1 Deckung → 4 Stufe 2 Übertrag HV-Konto → 5 Stufe 3 Einzahlung → 6 Ergebnis je Gesellschaft (wie Vorlage) | 1 |
| `/quartalszahlungen`, `/kapitaldienst`, `/refinanzierung`, `/bewertung`, `/dcf`, `/exit`, `/szenarien`, `/ausschuettungen`, `/kapitalabrufe`, `/gesellschaften/[id]/waterfall`, `/beleihungsreserve` | Rechenweg der Seite von Eingangswerten bis Ergebnis; Diagramm (z. B. Wasserfall) falls vorhanden | 2 |

### Art 5: Verwaltungsliste (einfach, ohne Kennzahlen)
`/aufgaben`, `/notizen`, `/aenderungen`, `/archiv`, `/dokumente`, `/posteingang`, `/datenraum`, `/fehlende-daten`, `/rechte` (+ Unterseiten), `/mailversand`, `/serienbriefe`, `/ki-fragen`, `/import`, `/glossar`, `/berichte`: Kopf, Spaltenkopf, Zeilen (ggf. gruppiert), Anzahl am Ende, kein „Auf einen Blick“. Läuft über den Ersatz aus 3.4, nur mit dem Klassisch-Layout.

## 5. Diagramme in Excel

- **Native Excel-Diagramme**, keine Bilder, wenn der Export ein eigenes Modell hat: Die Diagrammdaten stehen als Tabelle im Blatt (bei Art 3 ist das die Zeitreihe selbst, sonst ein kleiner Abschnitt „Diagrammdaten“ unter den Kennzahlen), und das Diagramm verweist auf diese Zellen. So kann man es in Excel weiterbearbeiten.
- exceljs kann keine Diagramme schreiben. Deshalb nach `writeBuffer()` die Datei mit `jszip` öffnen (MIT; exceljs nutzt es schon intern, als direkte Abhängigkeit eintragen) und die Diagramm-Teile ergänzen: `xl/charts/chartN.xml` (DrawingML: `c:lineChart`, `c:barChart` mit `barDir col|bar`; Wasserfall als gestapelte Säulen mit unsichtbarer Basis), `xl/drawings/drawingN.xml` mit Anker, die `.rels`-Dateien von Blatt und Zeichnung und die Einträge in `[Content_Types].xml`. Falls exceljs für dasselbe Blatt schon eine Zeichnung angelegt hat (Bilder), in diese einhängen statt eine zweite anzulegen. Das Ganze kommt in eine eigene Datei `src/lib/excel/diagramm.ts` mit Unit-Tests.
- Aussehen: Titel = Diagrammtitel der Seite mit Einheit („Restschuld je Jahr in €“), Reihenfarben aus `DIAGRAMM_FARBEN` (`src/lib/farben.ts`), Legende unten, Achse mit Tausenderformat, keine 3D-Effekte, keine abgerundeten Ecken, unbekannte Werte als Lücke (nicht 0), Plan/Entwurf gestrichelt wie auf der Seite.
- **Ersatz-Exporte (3.4)**: Hat die Seite ein SVG-Diagramm, aber noch kein Modell, wird das SVG im Browser über ein Canvas in ein PNG umgewandelt (2-fache Auflösung) und mit `addImage` an derselben Stelle eingefügt.

## 6. Tests und Abnahme

- Unit-Tests: Renderer (Formeln, Formate, „unbekannt“, Zwischensummen, Doppellinie, Druckeinstellungen), Diagramm-Teile (XML ist gültig, Verweise stimmen), je Seiten-Export der Priorität 1 ein Test mit Demo-Daten: **jede Formel ergibt denselben Wert wie die App** (mit LibreOffice headless neu berechnen oder die Formeln im Test nachrechnen).
- Für die Priorität-1-Seiten mit dem Demo-Mandanten (CR Demo und Demo) den Export erzeugen, in Excel und LibreOffice öffnen, als PDF drucken und mit `Vorschau-A-Klassisch.pdf` vergleichen. Die Zahlen müssen mit der Seite übereinstimmen (CLAUDE.md „Design-Änderungen ändern keine Zahlen“).
- `docs/funktionsuebersicht.md` ergänzen (Excel-Export je Seite, Status ehrlich) und das PDF neu erzeugen.
- Vor dem Abschluss: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## 7. Reihenfolge

1. Modell, Renderer, Ersatz-Export für alle Seiten (dann sieht sofort jeder Download „Klassisch“ aus). Eigener PR.
2. Diagramm-Teile (native Diagramme + PNG-Ersatz). Eigener PR.
3. Seiten-Exporte Priorität 1: Kredite (Übersicht + Entwicklung), Kreditblatt, Mieterliste, Haus, Häuser, Gesellschaften, JNKM-Entwicklung, Monatsübersicht. Eigener PR.
4. Priorität 2 in sinnvollen Paketen (Finanzierung, Vermietung, Gesellschaft/Investoren, Bewertung).

Annahmen, die du mit Carl klären kannst, falls etwas unklar ist: Klassisch-Look für alle Designs; Minus in Klammern; bei Seiten mit mehreren Downloads ein Untermenü statt mehrerer Blätter.
