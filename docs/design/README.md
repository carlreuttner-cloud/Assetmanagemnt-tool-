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
| [prompts/7-deckung-zins-tilgung.md](prompts/7-deckung-zins-tilgung.md) | Monatsübersicht als Deckungsliste: reicht das Gesellschaftskonto für die nächste Zins- und Tilgungszahlung (Monat oder Quartal je Kredit), reicht ein Übertrag vom HV-Konto, oder ist eine Einzahlung nötig; neuer Mindestbestand je HV-Konto | offen |

Einen Prompt verwendet man so: den ganzen Inhalt der Datei an Claude Code geben. Jeder Prompt verweist auf die Regeln in `CLAUDE.md`. Vor allem gilt dort: Design-Änderungen ändern keine Zahlen.

## Bibliothek (Grundlage der Design-Entscheidungen)

| Datei | Inhalt |
|---|---|
| [bibliothek/course-library.md](bibliothek/course-library.md) | Web-Engineering-Kurse von Harvard, Princeton, Columbia, Penn, Brown, Cornell, Stanford und MIT mit Folien-Links und Gestaltungsprinzipien |
| [bibliothek/visual-design.md](bibliothek/visual-design.md) | Visuelle Gestaltung: Kurse, Lektüre, Werkzeuge und eine Checkliste mit 19 Punkten |
| [bibliothek/design-marke-und-vertrauen.md](bibliothek/design-marke-und-vertrauen.md) | Ivy-League-Kurse zu UX, Datenvisualisierung und Marke/B2B-Marketing sowie Prinzipien für ansprechende Business-Software |

Die Bibliothek ist eine Kopie vom 3.12.2026 aus dem Projektordner und ist auf Englisch.
