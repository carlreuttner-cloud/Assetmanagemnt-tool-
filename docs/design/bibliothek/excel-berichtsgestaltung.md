---
name: excel-berichtsgestaltung
description: Kurse, Standards und Regeln für gut lesbare Excel-Berichte und Exporte (Asset-Tool)
---

# Excel-Berichte gestalten: Kurse, Standards, Regeln

Stand: 9. Dezember 2026. Anlass: Die Excel-Downloads im Asset-Tool (Kredite, Häuser, Mieter …) sollen
übersichtlich werden: **ein Blatt je Download, je Seite eigener Inhalt, alle Zahlen bis zur Endzahl
sichtbar, logisch von oben nach unten aufgebaut, mit Überschriften und Unterüberschriften.**

## 1. Kurse und Standards (Quellen)

| Quelle | Wer | Was man daraus lernt |
|---|---|---|
| [IBCS – International Business Communication Standards](https://www.ibcs.com) ([Standard 1.2, PDF](https://www.ibcs.com/wp-content/uploads/2026/06/IBCS_v1-2_2024-05-16.pdf)) | IBCS Association (aus der Hichert-Schule, Controlling, ISO-Norm in Arbeit) | SUCCESS-Regeln: SAY (Botschaft), UNIFY (gleiche Begriffe, Einheiten, Notation), CONDENSE (eine Seite), CHECK, EXPRESS, SIMPLIFY, STRUCTURE. Titel in drei Zeilen: Wer / Was + Einheit / Wann. Ergebnisse fett unten, Lücken statt senkrechter Linien, Abweichungen mit +/− und grün/rot. [Kurzfassung bei SAP](https://www.sap.com/design-system/sac-dashboard-design-best-practices/ibcs) |
| [FAST Standard 02c](https://www.stl-training.co.uk/download/forum/40296_FAST-Standard-02c-July-2019.pdf) | FAST Standard Organisation (Financial Modelling) | Rechnung fließt von oben nach unten; jede Rechnung als Block mit Vorgängern darüber und Ergebnis in der letzten Zeile; Leerzeilen zwischen Blöcken; Einheitenspalte je Zeile; eine feste Spaltenordnung auf allen Blättern; keine verbundenen Zellen; nichts ausblenden; Zuflüsse positiv, Abflüsse negativ. |
| [ICAEW Financial Modelling Code](https://www.icaew.com/-/media/corporate/files/technical/technology/excel-community/financial-modelling-code.ashx) und Serie [„Bringing financial reports alive in Excel“](https://www.icaew.com/technical/technology/excel-community/excel-community-articles/2025/bringing-financial-reports-alive-in-excel-with-visualisation-5) | ICAEW (Wirtschaftsprüfer England & Wales) | Struktur vor Formel; Bericht aus klar benannten Abschnitten; Visualisierung direkt in der Tabelle. |
| [Forvis Mazars Financial Modelling](https://financialmodelling.forvismazars.com/forvis-mazars-financial-modelling/guiding-themes/mazars-accessible/) | Forvis Mazars | Sechs Leitlinien: zugänglich, schnell, auf den Leser zugeschnitten, einfach, richtig, änderbar. „Tailored“ = jeder Bericht für seine Seite anders. |
| [Journal of Accountancy: Excel-based financial reports](https://www.journalofaccountancy.com/issues/2019/feb/excel-based-financial-reports.html) | AICPA | Text links, Zahlen rechts; Titel mit Gesellschaft, Berichtsname, Zeitraum; wenige Rahmen; Zwischensummen und Summen fett mit Linie darüber, Gesamt doppelt unterstrichen; Negatives in Klammern; keine Farbe für Minus (druckt schlecht). |
| Stephen Few, *Show Me the Numbers* ([Kapitel-Auszug](https://fenix.iseg.ulisboa.pt/downloadFile/1407508027555973/Few_2012_Chpt-8.pdf)), [Guidelines for Designing Tables](https://understandinggraphics.com/design/data-table-design/) | Perceptual Edge | Gruppieren in Untergruppen, Summenzeilen statt Kopfrechnen, Weißraum statt Gitter, leise Zebrastreifen, Hervorhebung sparsam. |
| [Coursera: Board-Ready Numbers – Financial Reporting, Dashboards & Storytelling](https://www.coursera.org/specializations/board-ready-numbers-financial-reporting-dashboards-storytelling) | Coursera (Praktiker) | Einseitige Performance-Berichte, „Rapid-Interpretation-Test“: versteht ein Leser in 10 Sekunden die Kernaussage? |
| [Haufe Akademie: Big Five Reports im Controlling](https://www.haufe-akademie.de/35207), [Excel für Controller:innen](https://www.haufe-akademie.de/30778) | Haufe (deutsch) | Standardberichte (GuV, Bilanz, Cashflow, Liquidität, Kennzahlen) als feste Vorlagen. |
| [Columbia GSAPP: Structuring with Advanced Excel](https://www.arch.columbia.edu/courses/73446-2335-structuring-with-advanced-excel), [NYU SPS: Real Estate Financial Modeling Essentials](https://sps.nyu.edu/professional-pathways/courses/REFI1-CE9355), [REFM](https://getrefm.com) | Immobilien-Hochschulkurse | Immobilienspezifisch: Rent Roll, NOI-Herleitung, Kapitaldienst, LTV/DSCR als Ergebnis am Ende des Blatts. |

## 2. Zwölf Regeln für die Exporte des Asset-Tools

1. **Ein Blatt je Download.** Alles, was die Endzahl erklärt, steht auf diesem Blatt (keine Verteilung auf Info-/Kennzahlen-/Tabellen-Blätter).
2. **Je Seite eigener Aufbau.** Kredite zeigen Kapitaldienst und LTV/DSCR, ein Haus zeigt Miete → NOI → Cashflow, die Mieterliste zeigt WALT und Leerstand.
3. **Kopf in drei Zeilen (IBCS):** Wer (Mandant/Gesellschaft/Haus), Was (Berichtsname + Einheit „in €“), Wann (Stichtag, Filter, erstellt am/von).
4. **Kernaussage oben:** 3–4 Endzahlen als Kopfzeile, damit man in 10 Sekunden weiß, worum es geht.
5. **Von oben nach unten rechnen (FAST):** nummerierte Abschnitte (1, 1.1 …); jede Zwischensumme direkt unter ihren Bestandteilen; die Endzahl ganz unten.
6. **Rechenweg sichtbar:** Zeilen mit Rechenzeichen („− Zinsen“, „= NOI“) oder Spalte „Herleitung“ („= 2.3 − 3.1“), Summen als echte Excel-Formeln.
7. **Einheit je Zeile oder je Spalte** (€, €/m², %, Jahre); Prozent als echte Prozentzahl.
8. **Text links, Zahlen rechts, Kopfzeile über Zahlen rechtsbündig.**
9. **Hierarchie über Schrift, nicht über Farben:** Abschnitt fett, Zwischensumme fett mit Linie darüber, Endzahl fett mit Doppellinie.
10. **Unbekannt bleibt „unbekannt“** (nie 0); Summen mit Lücken als „unvollständig“ kennzeichnen; Stichtag und Quelle je Wert in einer Spalte.
11. **Abkürzungen im Fuß erklären** (LTV, DSCR, JNKM, NOI, WALT) plus Quellenliste.
12. **Druckfertig:** Querformat, auf eine Seite Breite, Kopfzeile wiederholt, Fenster fixiert, keine verbundenen Zellen in Zahlenbereichen, Gitternetz aus.

Vorlagen dazu: `docs/design/excel-vorlagen/` (drei Stile × vier Seiten; gewählt am 9.12.2026: A „Klassisch“).
