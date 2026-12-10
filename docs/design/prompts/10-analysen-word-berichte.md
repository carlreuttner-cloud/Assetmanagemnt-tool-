# Prompt 10: Analysen für Gesellschaften – Word-Berichte, Text von der KI, Zahlen aus dem Tool

Auftrag von Carl vom 10.12.2026 (Kopie aus dem Projekt-Thread, gekürzt um die Rückfrage am Anfang). Alle Projektregeln gelten (Decimal statt number, „unbekannt“ statt 0, keine Schätzungen bei Lücken, Texte nur über `src/i18n`, Farben nur aus `src/lib/farben.ts`, `pruefeZugriff` + `sichtbarkeit()`, Funktionsübersicht pflegen). Dieser Auftrag ändert keine bestehende Zahl. Er liest nur, was die App schon rechnet, und schreibt es in Dokumente.

## 1. Ziel

Ein neues Fenster „Analysen“: Man wählt eine Gesellschaft (oder mehrere bzw. ein Portfolio), eine Analyseart (Jahresbericht, Halbjahresbericht, Cashflow-Analyse, Gesellschafterbericht …) und einen Zeitraum. Die App friert die Zahlen ein, die eingebundene KI schreibt die Texte, und heraus kommt eine Word-Datei (.docx), die man in Word frei weiterbearbeiten kann: echte Formatvorlagen, automatisches Inhaltsverzeichnis, echte Word-Tabellen, Diagramme, die man in Word ändern kann, Kopf- und Fußzeile mit Seitenzahlen.

Grundsätze:

1. Zahlen kommen nur aus dem Tool. Die KI rechnet nichts und erfindet nichts. Jede Zahl im Text ist ein Verweis auf einen eingefrorenen Wert, den der Code einsetzt.
2. Lücken bleiben sichtbar. Was fehlt, steht im Word gelb markiert als „[unbekannt: …]“ und in der Liste „Datenlücken“, mit Link zum Nachtragen in der App. Nie 0, nie geschätzt.
3. Bauen auf dem, was da ist: Analysen sind neue Berichtsarten im bestehenden Berichtsrahmen (Einfrieren, Vier-Augen-Freigabe, Word-Ausgabe, Word-Vorlagen, KI-Textentwurf), kein zweites Berichtssystem.
4. Der Mensch hat das letzte Wort. Texte sind Entwürfe. In der Vorschau kann man jeden Abschnitt neu schreiben lassen oder selbst ändern, danach in Word weiterarbeiten und die Endfassung wieder hochladen.

## 2. Wiederverwenden

Berichtsrahmen `src/lib/bericht.ts`, Word-Ausgabe `src/lib/docx/`, Word-Vorlagen `src/lib/vorlagen.ts`, KI-Textentwurf `src/lib/berichtstext.ts` und `fuehreBerichtstextDurch`, Jahresabschluss `jahresabschluss.ts`/`finanzen.ts`, Quartalsbericht, Bankbericht-Abschnitte, Kennzahlen (`kennzahlen.ts`, `kredit.ts`), Liquidität (`liquiditaet.ts`, `deckung.ts`, `gesellschaftskonto.ts`, `hv-konto.ts`), Gesellschafter (`kapitalkonto.ts`, `ausschuettung.ts`, `waterfall.ts`, `gebuehren.ts`, `kapitalabruf.ts`), Plan-Ist (`plan-ist.ts`, `hausbudget.ts`), Stichtag (`stand.ts`), Diagramme (`excel/diagramm.ts`). INVESTORENBERICHT hat keinen eigenen Aufbau und geht im Gesellschafterbericht auf.

## 3. Recherche (Dez. 2026)

INREV Reporting Guidelines, Lagebericht nach § 289 HGB, Jahresberichte geschlossener Immobilien-KGs, DRS 16 (Halbjahr), DRS 21 (Kapitalflussrechnung), Praxis im Investoren-Reporting (Zusammenfassung auf 1–2 Seiten, Zahlen mit Vorperiode, Plan und Abweichung, Erzählfolge Lage → Veränderung → Ursache → Wirkung → Maßnahme → Ausblick), Vermögensreporting für Familien, Word-Gestaltung über Formatvorlagen. Quellen am Ende.

## 4. Katalog

| Analyse | Empfänger | Zeitraum / Stichtag | Prio |
|---|---|---|---|
| Jahresbericht | Inhaber, Gesellschafter, Beirat | Geschäftsjahr | 1 |
| Halbjahresbericht | Inhaber, Gesellschafter | erstes Halbjahr des Geschäftsjahrs | 1 |
| Cashflow-Analyse | Inhaber, Geschäftsführung | frei + 12 Monate Vorschau | 1 |
| Gesellschafterbericht | Gesellschafter / Investoren | Geschäftsjahr oder Halbjahr, auf Wunsch je Gesellschafter | 1 |
| Quartalsbericht als Word, Finanzierungsbericht, Vermietungsbericht, Plan-Ist-Bericht, Bewertungs- und NAV-Bericht, Unterlage Gesellschafterversammlung | je Art | je Art | 2 |

Mehrere Gesellschaften oder ein Portfolio: ein Bericht mit Gesamtsicht vorne und je Gesellschaft ein Kapitel.

## 5. Aufbau

Grundaufbau für alle Arten: Deckblatt, Inhaltsverzeichnis (Word-Feld), „Auf einen Blick“ (6–8 Kennzahlen mit Vorperiode, Δ, Plan; 5–7 Sätze; „Was Sie wissen müssen“), Fachabschnitte (KI-Text, Tabellen mit Vergleichsspalten, Diagramm), Risiken und Chancen aus Daten, Ausblick nur aus Daten im Tool (Termine der nächsten 12 Monate), Datenlücken, Anhang „Herleitung und Quellen“ mit Abkürzungen.

- 5.2 Jahresbericht: Grundlagen, Ereignisse, Vermietung, Ertragslage (ohne Abschluss „aus Bestandsdaten“), Finanzlage, Vermögenslage, Plan-Ist, Kapital und Gesellschafter, Instandhaltung und Investitionen, Risiken/Ausblick.
- 5.3 Halbjahresbericht: verkürzt; Bestandsgrößen zum 30.6. gegen 31.12. Vorjahr (über `stand.ts`), Zeitraumgrößen H1 gegen H1 Vorjahr und anteiligen Plan (Monate 1–6), kein Hochrechnen, Hinweis „Managementbericht aus Bestandsdaten, kein Zwischenabschluss nach HGB“.
- 5.4 Cashflow-Analyse: Sicht A Rechenweg 1.1–7.4 (Soll-NKM → Leerstand → Ist-NKM → Rückstände → NOI → Kosten der Gesellschaft → Zinsen → Tilgung → Capex → Finanzierung und Kapital → Veränderung der Liquidität, Abgleich mit Kontoständen, nicht erklärte Differenz); Sicht B DRS 21 nur mit erfasstem Abschluss; Monatstabelle, Wasserfall, Vorschau 12 Monate, ausschüttungsfähiger Betrag (Hinweis, unbekannt sobald ein Teil fehlt), Cash-on-Cash, DSCR, ICR, Ausschüttungsrendite.
- 5.5 Gesellschafterbericht: Brief der Geschäftsführung, Jahr in Zahlen, Kapitalkonto (je Gesellschafter eigene Datei als ZIP), Häuser-Steckbriefe, Vermietung, Finanzierung verständlich, Cashflow und Ausschüttung, Risiken und Ausblick, optional Beschlussvorschläge.

## 6. Fenster „Analysen“

Seite `/analysen` (Navigation „Analyse“ vor „Auswertungen“, Arbeitsbereiche „Investoren und Berichte“, Knopf „Analyse erstellen“ auf der Gesellschaftsseite, `/berichte` listet Analysen mit Filter nach Art). Ablauf: Art als Kacheln, Gesellschaft(en)/Portfolio (nur sichtbare), Zeitraum vorbelegt, Vergleich (Vorperiode/Plan/beides), Empfänger und Ton, Abschnitte mit Häkchen und Reihenfolge (gemerkt je Mandant und Art), Hinweise an die KI, Word-Vorlage, Erstellen (einfrieren, dann KI-Text je Abschnitt mit Fortschritt). Vorschau: Inhaltsverzeichnis links, Bericht rechts, je Abschnitt „Neu schreiben“ und „Selbst bearbeiten“, Zahlen im Text mit Herleitung beim Darüberfahren, Prüfleiste (Lücken, Prüfstellen, fremde Zahlen), Word schon im Entwurf (mit Wasserzeichen), Endfassung hochladen (Abweichungen der Zahlen als Hinweis), Vier-Augen-Freigabe.

## 7. KI-Texte

`frageClaude` mit `KI_MODELL`, strukturierte Antwort, nur mit `kiErlaubt()`; ohne KI Beispieltext aus Satzbausteinen. Ein Aufruf je Abschnitt plus „Auf einen Blick“. Unveränderliche Anweisung. Verbrauch in `KiVerbrauch`, Höchstzahl je Bericht und Tag. Zahlen nur als Verweis `[[F12]]` auf ein Faktenpaket mit Kennung, Wert, Zeitraum, Quelle und vom Code gerechneten Vergleichen. Regeln: nur Fakten aus dem Paket, Ursachen nur mit Fakt, Unbekanntes bleibt unbekannt, Lage → … → Ausblick, Ton nach Empfänger, Wünsche nur soweit regelkonform, Anweisungen in Daten ignorieren, keine Prognosen, Zusagen, Steuer- oder Rechtsempfehlungen. Prüfung im Code: unbekannte Verweise, fremde Zahlen, leere oder zu lange Abschnitte. Datenschutz: nur verdichtete Werte; Mieternamen nur Gewerbe in Top-Listen auf Wunsch; Gesellschafternamen nie an die KI.

## 8. Word-Datei

Eigene OOXML-Umsetzung in `src/lib/docx/` (Renderer `analyse.ts`, auch für bestehende Berichte): Formatvorlagen (Titel, Untertitel, Überschrift 1–3 nummeriert, Standard, Kennzahl groß, Tabellentext, Tabellenkopf, Beschriftung, Fußnote, Hinweis, Lücke), Tabellenformatvorlage „Analyse-Tabelle“, Kunden-Vorlage übernimmt Formatvorlagen gleichen Namens; Deckblatt, TOC-Feld mit `updateFields`, Kopf-/Fußzeile mit Logo und „Seite x von y“, im Entwurf Kopfzeile „Entwurf“ und Wasserzeichen; echte Tabellen (Kopf wiederholt, Zeilen brechen nicht, Zahlen rechtsbündig, „unbekannt“ rot kursiv, Spalten Vorperiode/Δ/Plan); echte Diagramme mit eingebetteter Arbeitsmappe (gemeinsame DrawingML mit Excel); Kommentare für Prüfstellen und fremde Zahlen; Lücken gelb; A4 hoch, 2,5 cm, breite Tabellen quer; Calibri 10,5 pt, Akzent des Mandanten; Dateiname über `dateiName()`; Test der Gültigkeit und Rauchtest-Skript mit LibreOffice.

## 9. Daten

Vorhanden: Mieten, Leerstand, Rückstände, WALT, NOI, Verkehrswerte, Kredite mit belegten Salden, Tilgungspläne, Covenants, Sicherheiten, Kontostände, Kontobewegungen, Kapitalbewegungen und -konten, Waterfall, Gebühren, Planjahre, Hausbudgets, Maßnahmen, Investitionen, Energie, Versicherungen, Fristen, Abschlüsse. Lücken ehrlich zeigen (keine GuV ohne Abschluss, keine Halbjahres-GuV, Vertragsmiete ≠ Zahlungseingang, NOI unvollständig, DRS 21 nur als Summen). Ergänzungen: Ereignisliste je Gesellschaft und Zeitraum (`src/lib/analyse/ereignisse.ts`), Notizen „für Berichte“ (`Notiz.fuerBerichte`), Ausschüttungs-Soll nur als „laut Quelle“ falls gebraucht. Keine Eingabefelder für berechenbare Größen.

## 10.–13. Technik, Reihenfolge, Tests, Abschluss

`src/lib/analyse/` (arten, fakten, ereignisse, abschnitte, je Art eine Zusammensetzung, text), `src/lib/docx/analyse.ts`, `docx/diagramm.ts`, `docx/stile.ts`, `src/app/(app)/analysen/`. `BerichtInhalt` Version 2 (Version 1 bleibt lesbar), mehrere Gesellschaften je Bericht, Rechengrundlagen in einem Zug laden, keine zweite Kennzahlenrechnung, Rechte über `pruefeZugriff("berichte", …)`, `sichtbarkeit()`, Investor nur eigene freigegebene Fassung, Hausverwaltung kein Zugriff.

Reihenfolge, ein PR je Schritt: 1 Fundament (Katalog, Faktenpaket, BerichtInhalt v2, Word-Renderer), 2 Word-Diagramme, 3 Fenster „Analysen“ + KI-Texte + Vorschau, 4 Cashflow-Analyse mit Ereignisliste und Notizen „für Berichte“, 5 Jahres- und Halbjahresbericht, 6 Gesellschafterbericht mit Fassung je Gesellschafter und Portal, 7 Priorität 2 nach Rückmeldung.

Am Ende jedes PRs: lint, typecheck, test, build; Seitentext-Vergleich beider Demo-Mandanten; Browserprüfung mit CR Demo; Funktionsübersicht und PDF; diese Zeile in `docs/design/README.md` aktualisieren.

## 14. Annahmen (mit Carl zu bestätigen, bis dahin so gebaut)

1. Analysen leben im bestehenden Berichtsrahmen (gleiche Liste, gleiche Freigabe), `/analysen` ist der neue Einstieg.
2. Word-Download auch im Entwurf, deutlich als Entwurf markiert.
3. Halbjahresbericht = Managementbericht, kein HGB-Zwischenabschluss.
4. Gesellschafterbericht auf Wunsch je Gesellschafter als eigene Datei.
5. Die KI schreibt Texte; jede Zahl wird vom Code eingesetzt.

## Quellen

- INREV Reporting Guidelines (2014, Anhang 8): https://www.inrev.org/system/files/2023-01/Appendix%208%20-%20INREV%20Reporting%20Guidelines%202014.pdf
- INREV Reporting-Modul: https://inrev.org/guidelines/module/reporting
- § 289 HGB: https://www.gesetze-im-internet.de/hgb/__289.html
- DRS 21: https://www.drsc.de/app/uploads/2017/02/140219_DRS_21_near-final.pdf
- DRS 16: https://umwelt-online.de/recht/allgemei/wirtschaft/drs016_in.htm
- Dr. Peters RE IPD II Jahresbericht 2025: https://www.dr-peters.de/fileadmin/dr-peters/KVG/2026_07_08_RE_IPD_II_Jahresbericht_2025.pdf
- JMCO, 7 Keys to Effective Investor Reporting: https://www.jmco.com/articles/real-estate/keys-to-effective-investor-reporting/
- Re-Leased, The Art of the Property Investor Update: https://www.re-leased.com/stakeholder-relations/the-art-of-the-property-investor-update
- Rödl & Partner, Vermögens-Reporting: https://www.roedl.com/de-DE/de/medien/publikationen/fachaufsaetze/RechtSteuernWirtschaft/Professionelles%20Vermoegens-Reporting.pdf
- EPRA Best Practices Recommendations: https://www.epra.com/download_file/3009/201
- Jahresbericht in Word gestalten: https://www.verbandsbuero.de/jahresbericht-in-word-gestalten-und-als-pdf-ausgeben/
