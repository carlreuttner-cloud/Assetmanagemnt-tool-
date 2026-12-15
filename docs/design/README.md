# Design: Prompts und Bibliothek

Dieser Ordner sammelt alles, was im Claude-Projekt „website design“ zum Aussehen der App erarbeitet wird. Er wird mit jedem neuen Ergebnis ergänzt.

## Prompts für Claude Code

| Datei | Inhalt | Stand |
|---|---|---|
| [prompts/1-navigation-layout-diagramme-login.md](prompts/1-navigation-layout-diagramme-login.md) | Navigation „Seitenleiste“ statt „klassisch“, Layout und Hierarchie, Diagramme mit vielen Linien, Login-Seite | umgesetzt in PR #129 bis #132 |
| [prompts/2-drei-designs.md](prompts/2-drei-designs.md) | Die Designs Klassisch, Warm und Modern je Zielgruppe schärfen, Kontrast- und Farbtests, Mandanten-Branding, Design-Vorschau | umgesetzt in PR #134 |
| [prompts/3-reihenfolge-und-dark-mode.md](prompts/3-reihenfolge-und-dark-mode.md) | Reihenfolge Klassisch, Modern, Warm; Farbschema hell/dunkel/automatisch für alle drei Designs | umgesetzt in PR #135 (Reihenfolge) und PR #137 (Dunkelmodus) |
| [prompts/4-reiter-mit-symbolleiste.md](prompts/4-reiter-mit-symbolleiste.md) | Navigation „Reiter“ mit Symbolleiste links, Aufklapp-Menü je Ebene, Reiter oben | umgesetzt in PR #136 |
| [prompts/6-navigation-arbeitsbereiche.md](prompts/6-navigation-arbeitsbereiche.md) | Dritte Navigation „Arbeitsbereiche“: dieselben 70 Seiten nach der Arbeit geordnet (Heute, Bestand, Betrieb, Finanzierung, Entscheidungen, Investoren, Daten), „Im Blick“ und Objekt-Drehscheiben für Haus, Gesellschaft und Kredit | umgesetzt in PR #143 |
| [prompts/8-excel-exporte-klassisch.md](prompts/8-excel-exporte-klassisch.md) | Excel-Exporte: ein Blatt je Seite im Stil „Klassisch“, Aufbau von oben nach unten mit Herleitung, Katalog aller Export-Arten, native Diagramme | offen (9.12.2026) |
| [prompts/10-analysen-word-berichte.md](prompts/10-analysen-word-berichte.md) | Analysen für Gesellschaften als Word-Bericht: Jahres-, Halbjahres-, Gesellschafterbericht, Cashflow-Analyse; Zahlen aus dem Tool als Faktenpaket, Texte von der KI, Word mit Formatvorlagen, Inhaltsverzeichnis, Kommentaren und Diagrammen | Priorität 1 fertig: Schritt 1 (Fundament, Word-Renderer) in PR #174, Schritt 2 (Word-Diagramme) in PR #175, Schritt 3 (Fenster „Analysen“, KI-Texte, Vorschau mit Prüfleiste und Endfassung) in PR #176, Schritt 4 (Cashflow-Analyse, Ereignisliste, Notizen „für Berichte“) in PR #177, Schritt 5 (Jahres- und Halbjahresbericht) in PR #178, Schritt 6 (Gesellschafterbericht mit Fassung je Gesellschafter und Portal) in PR #179; Schritt 7 (Priorität 2) nach Rückmeldung |
| [prompts/11-jahresbericht-kompakt.md](prompts/11-jahresbericht-kompakt.md) | Jahresbericht „Kompakt“: ca. 6 Seiten A4 hoch als Mischung aus Factsheet und Brief der Geschäftsführung (Auf einen Blick, Brief, Vermietung, Finanzierung, Ergebnis und Liquidität, Kapital und Ausblick); „Ausführlich“ bleibt wählbar. Vorbild: [jahresbericht-beispiel/](jahresbericht-beispiel/) | offen (15.12.2026) |

Einen Prompt verwendet man so: den ganzen Inhalt der Datei an Claude Code geben. Jeder Prompt verweist auf die Regeln in `CLAUDE.md`. Vor allem gilt dort: Design-Änderungen ändern keine Zahlen.

## Bibliothek (Grundlage der Design-Entscheidungen)

| Datei | Inhalt |
|---|---|
| [bibliothek/course-library.md](bibliothek/course-library.md) | Web-Engineering-Kurse von Harvard, Princeton, Columbia, Penn, Brown, Cornell, Stanford und MIT mit Folien-Links und Gestaltungsprinzipien |
| [bibliothek/visual-design.md](bibliothek/visual-design.md) | Visuelle Gestaltung: Kurse, Lektüre, Werkzeuge und eine Checkliste mit 19 Punkten |
| [bibliothek/design-marke-und-vertrauen.md](bibliothek/design-marke-und-vertrauen.md) | Ivy-League-Kurse zu UX, Datenvisualisierung und Marke/B2B-Marketing sowie Prinzipien für ansprechende Business-Software |

| [bibliothek/excel-berichtsgestaltung.md](bibliothek/excel-berichtsgestaltung.md) | Kurse und Standards für Excel-Berichte (IBCS, FAST, ICAEW, AICPA, Stephen Few) und 12 Regeln für die Exporte |

## Jahresbericht-Beispiel

[jahresbericht-beispiel/](jahresbericht-beispiel/): Beispiel des kompakten Jahresberichts (6 Seiten) als PDF und HTML mit erfundenen Zahlen. Carl hat am 15.12.2026 die Mischung aus Factsheet und Gesellschafterbrief gewählt; sie ist der Maßstab für Prompt 11.

## Excel-Vorlagen

[excel-vorlagen/](excel-vorlagen/): drei Stile (A Klassisch, B Controlling, C Kompakt) für vier Seiten, jeweils als Excel-Datei und PDF-Vorschau. Carl hat am 9.12.2026 **A „Klassisch“** gewählt; sie ist der Maßstab für Prompt 8.

Die Bibliothek ist eine Kopie vom 3.12.2026 aus dem Projektordner und ist auf Englisch.
