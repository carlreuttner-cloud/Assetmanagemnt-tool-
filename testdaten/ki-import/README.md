# Testdateien für den KI-Import

Fiktive Dokumente zum Ausprobieren des Dokumenten- und KI-Imports. **Nicht im Seed verwendet.** Jede PDF-Seite trägt den Hinweis „DEMO – fiktives Beispieldokument“ und ein Wasserzeichen; alle Namen, Firmen, Banken, Adressen und Zahlen sind erfunden.

Neu schreiben (nach Änderungen am Skript): `npm run testdaten:ki-import` (Skript `scripts/ki-import-testdateien.ts`).

## Fall

Die neue Gesellschaft **CR Lindenquartier GmbH & Co. KG** (Augsburg) kauft das Haus **Am Lindengarten 12** und finanziert es bei der **Nordbank Hamburg AG (Demo)**. Die Zahlen passen zueinander:

| | |
|---|---|
| Kaufpreis | 9.450.000 € (2.050.000 € Boden, 7.400.000 € Gebäude) |
| Jahresnettokaltmiete | 378.000 € (Faktor 25,0), 32 Wohnungen, 2 Gewerbe, 18 Stellplätze |
| Eigenkapital | 3.600.000 € |
| Darlehen | 6.300.000 €, 3,45 % fest bis 31.01.2037, 2 % Tilgung, Rate 28.612,50 €/Monat, LTV 66,7 % |
| Covenants | LTV höchstens 70 %, DSCR mindestens 1,20, Ausschüttungssperre unter DSCR 1,30 |

## Dateien

| Datei | Inhalt | Prüft |
|---|---|---|
| `gruendung-gesellschaftsvertrag-cr-lindenquartier.pdf` | Gesellschaftsvertrag mit Komplementärin und 4 Kommanditisten (CR GmbH 10 %, Stiftung 40 %, Privatperson 25 %, GmbH 25 %, Summe 100 %), Pflicht- und Hafteinlagen | Gesellschafter und Anteile übernehmen |
| `gruendung-handelsregisterauszug-cr-lindenquartier.pdf` | HR-Auszug HRA 48213 mit Hafteinlagen (ohne Quoten) | Stammdaten, Registernummer; Quoten nicht aus dem HR-Auszug ableiten |
| `kreditvertrag-nordbank-cr-lindenquartier.pdf` | Darlehensvertrag mit Konditionen, Gebühren, Sicherheiten, Covenants und Tilgungsplan (Jahresübersicht) | Kredit, Covenants, Sicherheiten, Tilgungsplan |
| `kaufvertrag-am-lindengarten-12.pdf` | Notarieller Kaufvertrag mit Grundbuchstand, Mieterübersicht, Kaufpreisaufteilung, Besitzübergang | neues Haus anlegen |
| `gemischt-unterlagen-lindenquartier.zip` | 10 Dateien in Unterordnern: die PDFs oben, Grundbuchauszug, Energieausweis, Versicherungsschein, Mieterliste als CSV (Auszug, mit Leerstand), Textnotiz und eine doppelte Datei unter anderem Namen | Entpacken, Zuordnen je Kategorie, Duplikat erkennen, nicht unterstützte Dateien melden |

Hinweis: Der Dokumenten-Import nimmt ZIP-Dateien derzeit noch nicht an (nur PDF und Bilder); die ZIP-Datei ist für den späteren Sammelimport gedacht.
