# Prompt 11: Jahresbericht „Kompakt“ – 6 Seiten, Factsheet und Brief an die Gesellschafter

> Diesen ganzen Text an Claude Code geben. Es gelten alle Regeln aus `CLAUDE.md`, vor allem: deutsche Bezeichner, „unbekannt statt 0“, „rechnen, nicht eingeben“, Gestaltung ändert nie Zahlen. Baut auf Prompt 10 (Analysen als Word-Bericht, PR #174–#179) auf.

## 1. Ziel

Der heutige Jahresbericht aus dem Fenster „Analysen“ ist vollständig, aber zu lang und unübersichtlich (Lagebericht-Aufbau mit 9 Fachabschnitten, Rahmen und Herleitungsanhang). Carl will einen Bericht, den ein Gesellschafter in zehn Minuten liest: **etwa 6 Seiten A4 hoch**, eine Mischung aus **Factsheet** (Kennzahlen, Diagramme, knappe Tabellen) und **Brief der Geschäftsführung**.

Neue Form **„Kompakt“** für Jahres- und Halbjahresbericht. Sie wird die Standardform. Die heutige Form bleibt als **„Ausführlich“** wählbar und unverändert.

## 2. Vorbild

Das Beispiel liegt im Repo unter `docs/design/jahresbericht-beispiel/`:

- `jahresbericht-2026-beispiel.pdf`: so soll das Ergebnis aussehen (6 Seiten).
- `jahresbericht-2026-beispiel.html`: dieselbe Gestaltung als Quelltext, zum Ablesen von Aufbau, Abständen, Schriftgrößen und Diagrammarten.

Die Zahlen im Beispiel sind erfunden. Maßgeblich sind **Aufbau, Reihenfolge, Dichte und Gestaltung**. Die Farben kommen nicht aus dem Beispiel (Petrol), sondern wie bisher aus `WORD_ANALYSE` bzw. dem Mandanten-Branding (`src/lib/farben.ts`, `src/lib/daten/branding`).

Vorbilder aus der Recherche: Fonds-Factsheets (Kennzahlenleiste, wenige Tabellen, ein Diagramm je Thema), Anlegerbriefe (persönlicher Brief vorne, Zahlen hinten), Re-Leased „Property Investor Update“ (Zusammenfassung höchstens 1–2 Seiten; Ausgangslage, Veränderung, Ursache, Wirkung, Maßnahme).

## 3. Bedienung

Im Fenster „Analysen“ (`src/app/(app)/analysen`) bei Jahresbericht und Halbjahresbericht:

- Neue Auswahl **„Form“**: „Kompakt (ca. 6 Seiten)“ (vorgewählt) oder „Ausführlich“.
- Bei „Kompakt“ ist die Gliederung fest (Seiten 1–6 unten) und die Abschnittsauswahl ausgeblendet. Einzelne Seiten darf man abwählen, außer Seite 1.
- Häkchen **„Herleitung als Anhang“** (Standard: aus). An: Der Anhang „Herleitung und Quellen“ kommt als **eigene zweite Word-Datei** mit (gleiche Nummern wie im Bericht), nicht in den 6 Seiten.
- Gespeichert wird die Form im `BerichtInhalt` (`angaben.form: "KOMPAKT" | "AUSFUEHRLICH"`, fehlt = „AUSFUEHRLICH“, damit alte Berichte gleich bleiben).

## 4. Seitenplan

Jede Seite beginnt auf einer neuen Seite und muss auf **eine** Seite passen. Jede Seite außer 1 und 2 hat oben: kleine Zeile „Nr · Thema“ in Akzentfarbe, darunter eine **Überschrift mit der Botschaft** (z. B. „Mehr Miete, weniger Leerstand“) und höchstens zwei Sätze Einleitung. Überschrift und Einleitung schreibt die KI aus den Fakten (siehe 6). Ohne KI-Text steht der feste Titel des Themas.

### Seite 1 · Das Jahr auf einen Blick

- **Kopfband** in Akzentfarbe über die volle Breite: Gesellschaft mit Häusern, Einheiten und Fläche; Titel „Das Jahr 2026 auf einen Blick“ (Halbjahr: „Das erste Halbjahr 2026 auf einen Blick“); „Jahresbericht für die Gesellschafter · Stichtag 31.12.2026“; rechts Jahr groß und „Erstellt am“. Logo aus dem Branding, wenn vorhanden.
- **8 Kennzahl-Kacheln** (4 × 2, randlose Tabelle mit dünner Linie oben): Wert groß, darunter „Vorjahr X · Δ“ mit Δ grün oder rot je nachdem, ob die Änderung gut oder schlecht ist. Ampelpunkt nur bei Kennzahlen mit Schwelle aus `src/lib/schwellen.ts` (`ampelMitSchwelle`), Covenant-Grenzen aus `covenant.ts`.
  Reihenfolge: Soll-JNKM, Leerstand (Fläche), LTV, DSCR, Verkehrswert, Restschuld, Cashflow nach Kapitaldienst, Ausschüttung im Zeitraum. Werte aus `kennzahlenAus` bzw. den vorhandenen Fakten in `rahmen.ts` (`KENNZAHLEN`), nichts neu rechnen. Unbekannt = „unbekannt“ in Rot, nie 0.
- **Zwei Diagramme** nebeneinander (echte Word-Diagramme wie in `docx/diagramm.ts`): „Soll-JNKM je Jahr“ (Säulen, letzte 5 Geschäftsjahre, aktuelles Jahr in Akzentfarbe) und „Verkehrswert und Restschuld“ (zwei Linien, LTV je Jahr als Beschriftung). Jahre ohne Daten bleiben Lücken. Gibt es weniger als 2 Jahre, entfällt das Diagramm.
- **„In fünf Sätzen“**: Kasten in heller Akzentfarbe, nummerierte Liste mit höchstens 5 Sätzen von der KI (siehe 6).

### Seite 2 · Brief der Geschäftsführung

- Kleine Zeile „Brief der Geschäftsführung“, darunter eine Überschrift von der KI (Botschaft des Jahres, höchstens 60 Zeichen).
- Links (ca. 2/3 Breite) der **Brief** in Serifenschrift: Anrede „Liebe Gesellschafterinnen und Gesellschafter,“, ein hervorgehobener erster Satz, 4–5 Absätze, Gruß „Mit herzlichen Grüßen“, „Ihre Geschäftsführung“, darunter Name der Komplementärin bzw. Geschäftsführung aus den Stammdaten. Eine Unterschrift als Bild nur, wenn im Branding eine hochgeladen ist.
- Rechts eine schmale Spalte mit drei Kästen: **„Ihre Ausschüttung“** (je Gesellschafter mit Anteil und Betrag, Summe; aus `ausschuettung.ts` / `kapitalkonto.ts`), **„Bankauflagen“** (je Covenant ein Ampelpunkt mit „LTV 54 %, erlaubt bis 65 %“), **„In diesem Bericht“** (Inhaltsverzeichnis mit Seitenzahlen als Word-Feld).
- Die bestehende Logik des Abschnitts `brief` aus `gesellschafterbericht.ts` wiederverwenden.

### Seite 3 · Vermietung

- 3 Kacheln: Leerstand in m² und % (Vorjahr), WALT Gewerbe (Vorjahr), Mietrückstände (Anteil an Jahresmiete, Vorjahr).
- Tabelle **Häuser**: Haus, Einheiten, Fläche, Soll-JNKM, Δ Vorjahr, Leerstand, Verkehrswert, Stand Gutachten; Summenzeile. Mehr als 10 Häuser: die 10 größten nach Miete und eine Zeile „Weitere (n Häuser)“.
- Diagramm **„Wann Gewerbemietverträge enden“**: Anteil der Gewerbemiete je Jahr, nächste 4 Jahre einzeln, dann „ab …“; das nächste Jahr in Warnfarbe. Aus dem vorhandenen Auslaufprofil (WALT). Ohne Gewerbe entfällt es.
- Tabelle **Größte Mieter** (nur Gewerbe, Top 3, Name nur wenn `mieternamen` an, sonst Nutzungsart): Miete, Anteil, Vertragsende mit Ampel (< 12 Monate gelb). Darunter ein Satz zu den leeren Flächen (Haus, m², seit wann).
- Werte aus dem bestehenden Abschnitt `vermietung` in `jahresbericht.ts`.

### Seite 4 · Finanzierung

- Tabelle **Kredite**: Bank, Sicherheit (Häuser), Zins, Zinsbindung mit Ampel (< 24 Monate rot), Tilgung im Zeitraum, Restschuld Vorjahr, Restschuld Stichtag (nur belegt, `restschuldNachweis`), Summe mit Ø-Zins. Mehr als 8 Kredite: je Bank zusammenfassen.
- **Bankauflagen** als Balken: Ist-Wert, rote Linie an der Grenze, darunter ein Satz zum Puffer („Der Wert der Häuser dürfte um 17 % fallen, bevor die Grenze verletzt wäre“). Puffer aus `covenantPuffer` (`covenant.ts`). Wenn dort der Puffer als Prozent noch fehlt, dort ergänzen (mit Herleitung und Test), nicht in der Darstellung rechnen.
- **„Was die Anschlussfinanzierung kostet“**: nur wenn eine Zinsbindung in den nächsten 36 Monaten endet. Drei Zeilen (heutiger Referenzzins −0,6 Pp, heutiger Referenzzins, +0,6 Pp): Mehrzins pro Jahr und DSCR danach. Rechnung über `zinsrisiko.ts` (`kreditRisiko`) und die Restschuld zum Bindungsende aus dem Tilgungsplan. Ohne Referenzzins entfällt der Block.
- Diagramm **„Restschuld und Zinsbindungen“**: gestapelte Säulen je Kredit bis zum letzten Bindungsende (höchstens 10 Jahre), Jahre mit Bindungsende rot beschriftet. Aus `maturityWall` / Tilgungsplan; keine Schätzung, wo der Tilgungsplan fehlt.

### Seite 5 · Ergebnis und Liquidität

- **Wasserfall** „Von der Miete zur Ausschüttung“ (Word-Wasserfall gibt es schon): Soll-Miete, − Leerstand und Ausfall, = Ist-Miete, − Bewirtschaftung, = NOI, − Zinsen, − Tilgung, = Cashflow nach Kapitaldienst, − Ausschüttung, = Veränderung der Liquidität.
- Darunter dieselben Zeilen als Tabelle mit Vorjahr, Ist, Δ (Zwischensummen fett, Ergebnis mit Linie). Werte aus `baueCashflow` / `cashflowKurz`.
- Zwei kleine Tabellen nebeneinander: **Bewirtschaftungskosten** nach Kostenart (Vorjahr, Ist, €/m²) und **Konten der Gesellschaft** (Stand Anfang und Ende, Summe Liquidität) mit einem Satz zur Zweckbindung, wenn eine Rücklage hinterlegt ist.
- Wenn ein Jahresabschluss erfasst ist: eine Zeile darunter „Jahresüberschuss laut Abschluss: X (Vorjahr Y)“. Keine ganze GuV im Kompaktbericht.

### Seite 6 · Kapital und Ausblick

- Tabelle **Kapitalkonten**: Gesellschafter, Anteil, Anfang, Einlagen, Ausschüttung, Ende, Summe (aus `kapitalkonto.ts`). Datenschutzregel aus `gesellschafterbericht.ts` beibehalten (Namen nur in Tabellen, nie in den Fakten an die KI).
- **Termine der nächsten 12 Monate**: höchstens 6 Zeilen, je Zeile Datum oder Quartal, Text und ein Monatsband (12 kleine Felder, betroffene Monate in Akzentfarbe). Aus `fristen.ts`, Zinsbindungen, Mietvertragsenden, Indexanpassungen, geplanten Maßnahmen.
- **Risiken** und **Chancen** nebeneinander, je höchstens 3 Punkte mit Ampelpunkt, aus dem bestehenden Abschnitt `risiken` (Chancen: Vermietung leerer Flächen mit Marktmiete, Indexanpassungen, Sondertilgungsmöglichkeit, nur aus Daten).
- **„Was im Tool noch fehlt“**: hellgelber Kasten mit den wichtigsten Datenlücken in einer Zeile (aus `sammleLuecken`, höchstens 4, Rest „und n weitere“).
- Fußnote: Datenstand, „Klammern bedeuten Abzüge“, Kurzformeln für DSCR und LTV, Hinweis auf den Herleitungsanhang.

## 5. Platzregeln

Damit es bei 6 Seiten bleibt:

- Jede Seite ist ein eigener Abschnitt mit Seitenumbruch davor. Passt der Inhalt nicht, wird gekürzt, **nicht umbrochen**: Tabellen auf die angegebenen Höchstzeilen, Texte auf die Höchstlängen aus 6, zuletzt ein Diagramm weglassen (dann als Hinweis in der Prüfleiste).
- Halbjahresbericht Kompakt: Seiten 1, 3, 4, 5 und 6 (ohne Brief), Vergleich wie in Prompt 10 (Bestandsgrößen gegen 31.12. Vorjahr, Zeitraumgrößen gegen H1 Vorjahr), also ca. 5 Seiten.
- Leere Seiten gibt es nicht: Fehlen einer Seite alle Daten, entfällt sie und das Inhaltsverzeichnis passt sich an.

## 6. KI-Texte

Gleiche Technik wie in Prompt 10: Fakten mit Verweisen, Prüfung auf unbekannte Verweise und fremde Zahlen, Freigabe erst ohne offene Prüfpunkte. Neue Textstellen mit Längengrenzen:

| Stelle | Länge | Inhalt |
|---|---|---|
| In fünf Sätzen (S. 1) | höchstens 5 Sätze, je höchstens 25 Wörter | je ein Satz zu Miete, Leerstand, Finanzierung, Cashflow/Ausschüttung, wichtigste Aufgabe im nächsten Jahr |
| Überschrift Brief (S. 2) | höchstens 60 Zeichen | Botschaft des Jahres |
| Brief (S. 2) | 250–350 Wörter | hervorgehobener erster Satz mit dem Gesamtbild; dann Vermietung, Finanzierung, Ausschüttung und Reserve, wichtigste Aufgabe mit Zahl, Dank |
| Überschrift je Seite 3–6 | höchstens 60 Zeichen | der wichtigste Befund der Seite |
| Einleitung je Seite 3–6 | höchstens 2 Sätze | Ursache des Befunds |

Ton: persönlich, klar, ohne Fachjargon, Sie-Form. Keine Prognosen, keine Marktmeinung, keine Zahl, die nicht in den Fakten steht. „Wünsche“ des Benutzers fließen wie bisher ein.

## 7. Gestaltung in Word

- A4 hoch, Ränder 15 mm, Fußzeile „Gesellschaft · Jahresbericht 2026“ links und „Seite x / y“ rechts, keine Kopfzeile außer auf Seite 1 (Band).
- Titel in einer Serifenschrift, Fließtext und Tabellen serifenlos. Schriften und Formatvorlagen in `docx/stile.ts` ergänzen (neue Vorlagen z. B. „Kompakt Titel“, „Kompakt Kachel Wert“, „Kompakt Brief“), damit man in Word weiter bearbeiten kann. Nur Schriften, die Word überall hat, oder eingebettete.
- Tabellen: keine senkrechten Linien, dünne waagerechte Linien, Kopfzeile grau und klein, Zahlen rechtsbündig mit Tabellenziffern, Abzüge in Klammern, Summen fett mit Linie darüber.
- Kacheln, Kästen und Seitenspalte als Word-Tabellen ohne Rahmen, damit sie in Word verschiebbar bleiben.
- Diagramme als echte Word-Diagramme mit eingebetteten Daten (wie bisher), Akzentfarbe für das aktuelle Jahr, Grau für Vorjahre, Rot für Abzüge.
- „Entwurf“-Wasserzeichen bis zur Freigabe wie bisher.

## 8. PDF und Vorschau

- Die Vorschau im Fenster „Analysen“ zeigt die Kompaktform Seite für Seite im selben Aufbau.
- PDF-Export (`src/lib/pdf/bericht.ts`): für „Kompakt“ ein eigener Renderer `src/lib/pdf/jahresbericht-kompakt.ts` im selben Seitenplan, Diagramme als einfache Vektorgrafik mit pdf-lib (Säulen, Linien, Wasserfall). Die heutige PDF-Ausgabe bleibt für „Ausführlich“.

## 9. Umsetzung in Schritten (je ein PR)

1. Form „Kompakt/Ausführlich“ in `AnalyseAngaben`, Auswahl im Fenster, Seitenplan als neue Gliederung `JAHRESBERICHT_KOMPAKT_SEITEN` in `analyse/arten.ts`; Seiten 1 und 2 (Kacheln, zwei Diagramme, fünf Sätze, Brief mit Seitenspalte). Herleitungsanhang als zweite Datei.
2. Seiten 3–6 inkl. neuer Bausteine (Kachelreihe, Bankauflagen-Balken, Monatsband, Risiken/Chancen, Lückenkasten) und Covenant-Puffer in `covenant.ts`.
3. KI-Texte für Überschriften, Einleitungen und fünf Sätze mit Längenprüfung; Platzregeln (Kürzen statt Umbrechen) mit Hinweis in der Prüfleiste.
4. PDF-Renderer Kompakt und Vorschau; Halbjahresbericht Kompakt.

## 10. Tests

- Reine Funktionen: Kacheln (Vorjahr, Δ, Ampel, unbekannt), Kürzungsregeln (11 Häuser → 10 + „Weitere“), Covenant-Puffer, Zinsszenarien, Monatsband.
- Word: Datei öffnet ohne Reparaturmeldung, genau ein Seitenumbruch je Seite, Inhaltsverzeichnis-Feld vorhanden, Diagramme mit eingebetteten Daten (bestehende Prüfung `docx/pruefen.ts`).
- Testdaten wie im Beispiel (3 Häuser, 2 Kredite, 2 Gesellschafter): Ergebnis höchstens 6 Seiten.
- Alter Bericht ohne `form` öffnet als „Ausführlich“ unverändert.

## 11. Annahmen (bitte bestätigen oder ändern)

1. „Kompakt“ wird die Standardform, „Ausführlich“ bleibt erhalten.
2. Herleitungsanhang standardmäßig aus und dann als eigene Datei.
3. Farben aus Design/Branding statt Petrol aus dem Beispiel.
4. Halbjahresbericht Kompakt ohne Brief.
5. Der bestehende Gesellschafterbericht bleibt unverändert daneben bestehen.
