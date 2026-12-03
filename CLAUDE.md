@AGENTS.md

# Projektregeln

- Sprache: Code-Bezeichner für Fachbegriffe auf Deutsch ohne Umlaute (`Mietverhaeltnis`, `flaeche`), Oberflächentexte nur über `src/i18n`.
- Fachliche Daten nur über `kontext.db` (siehe `src/lib/db/mandant.ts`), nie über `basisDb`.
- Jede Seite und Server-Aktion beginnt mit `pruefeZugriff(bereich, aktion)` (abgesichert durch `test/zugriff-abdeckung.test.ts`; neue Ausnahmen dort begründen); für HAUSVERWALTUNG und INVESTOR zusätzlich `sichtbarkeit()` filtern.
- Schreibaktionen und Bearbeiten-Seiten prüfen den Datensatz zusätzlich mit `pruefeSichtbar()` bzw. neue Bezüge mit `pruefeBezug()` (`src/lib/auth/datensatz.ts`), damit Datenfreigaben und -sperren auch beim Ändern gelten.
- Client-Komponenten (`"use client"`) importieren `@/i18n` nicht (sonst landet das ganze Wörterbuch im Browser; einzige Ausnahme bisher: die Import-Formulare unter `/import`): Texte als Props von der Server-Seite übergeben, Platzhalter mit `fuelle` aus `@/i18n/fuelle`, Klassen/Knopfstil aus `@/components/klassen`.
- Neue Fremdschlüssel im Schema bekommen einen `@@index`. Rechengrundlagen für viele Gesellschaften in einem Zug laden (z. B. `ladeGebuehrenGrundlagen`), nicht je Zeile abfragen.
- Zahl-/Datumsformate über `src/lib/intl.ts`, Farben nur aus `src/lib/farben.ts`.
- Beträge nur als Decimal (`src/lib/geld.ts`), nie `number`/`parseFloat`. An den Browser als Text.
- Mieten: gespeichert wird nur die Monats-Nettokaltmiete; überall zusätzlich die Jahresnettokaltmiete mit `jahresNettokaltmiete()` (`src/lib/miete.ts`) anzeigen, nie speichern.
- Keine Geheimnisse committen (.env, Schlüssel); nur `.env.example` mit Platzhaltern.
- Nach Schemaänderungen: `npm run db:migrate -- --name <name>` und `npx prisma generate`.
- Vor dem Abschluss: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

# Fachliche Regeln (gelten für alle Phasen)

- **Nachvollziehbarkeit:** Jede wesentliche Zahl hat Quelle, Stichtag und eine nachvollziehbare Berechnung, die in der Ansicht abrufbar ist (z. B. aufklappbare Herleitung neben dem Wert).
- **Unbekannt statt 0:** Fehlende Werte bleiben „unbekannt“ (`null`) und werden nie als 0 ergänzt; Summen mit fehlenden Teilen werden als unvollständig gekennzeichnet. Werte mit unterschiedlichen Stichtagen nicht stillschweigend vermischen, sondern den Stichtag je Wert zeigen.
- **Restschuld:** nur aus belegten Salden je Kredit (Kontoauszug, Bankbestätigung, Jahresabschluss) im Jahresvergleich, als Jahrestabelle und Diagramm je Kredit mit Quelle. Buchungssummen nie als Restschuld ausgeben. Salden mit unklarem Stichtag getrennt zeigen, Entwürfe als Entwurf kennzeichnen, Guthaben getrennt von Darlehen führen.
- **Verständlichkeit:** Abkürzungen (JNKM, LTV, DSCR, ICR …) direkt in der Ansicht erklären (Glossar in `src/i18n`), Diagramme mit klarem Titel und Einheit beschriften (z. B. „EBITDA je Geschäftsjahr“).
- **Keine Schätzungen bei Lücken:** Unbekannte Einzahlungen, Vertragsregeln oder Gutachterwerte nicht schätzen, sondern als Datenlücke anzeigen.

# Drei Grundregeln für alle Ansichten (bestehende und künftige; Details im README)

1. **Berechnen statt eingeben:** Nur Ausgangsdaten speichern (Buchungen, Kreditvertrag, Mieterliste, Gutachtenwert, Kaufpreis …). Berechenbares (LTV, DSCR, ICR, Debt Yield, Restschuld, Jahresmieten, Leerstandsquote, Renditen, Eigenkapital, NAV, IRR, Headroom, Beleihungsreserve …) immer im Code rechnen, nie als Eingabefeld anlegen. Steht so eine Zahl zusätzlich in einem Dokument, getrennt als „laut Quelle“ speichern, mit dem eigenen Ergebnis vergleichen und bei Abweichung einen Hinweis zeigen. Fehlt eine Ausgangszahl: „unbekannt“ plus fehlende Angabe und Link zum Nachtragen (`Kennzahl … nachtragen={…}`). Jede berechnete Zahl zeigt per ⓘ Formel, Werte, Quellen und Stichtage. Prüfliste: `docs/berechnen-statt-eingeben.md`.
2. **Sortieren:** Alle Listen und Tabellen mit `Tabelle` aus `src/components/ui.tsx` bauen (sortiert per Spaltenklick: Zahlen/Daten zuerst absteigend, Text A–Z, dritter Klick ursprünglich; „unbekannt“ immer am Ende; je Ansicht gemerkt). Keine eigenen `<table>` für Listen; abweichende Sortierwerte mit `data-sortwert`.
3. **Bearbeiten-Modus:** Ausgangswerte in Ansichten mit `Bearbeitbar` (`src/components/bearbeitbar.tsx`) ausgeben, Feld in `BEARBEITBAR` (`src/lib/bearbeiten.ts`) eintragen; nur mit Bearbeiten-Recht des Bereichs (`bearbeitenRechte(kontext)`) änderbar. Gespeichert wird an der Quelle mit „Eingabe am … durch …“ (`Wertquelle`) und Änderungsprotokoll; berechnete Werte nur über `Ueberschreibbar` (markiert „manuell überschrieben“, berechneter Wert bleibt sichtbar, „zurück zur Berechnung“). Im normalen Modus nichts direkt editierbar.

# Design-Änderungen ändern keine Zahlen

- Optische Anpassungen (Layout, Farben, Spalten, Texte) dürfen nie Zahlen, Berechnungen oder Rundungen verändern.
- Vor und nach jeder Design-Änderung die Kennzahlen der Demo-Mandanten (CR Demo und Demo) vergleichen, z. B. Text der Seiten Übersicht, Gesellschaften, Häuser, Mieter, Fristen, Portfolios, Renditen, Leerstände, Kredite, Auswertungen, Beteiligte. Jede Abweichung ist ein Fehler.

# Funktionsübersicht aktuell halten

- Jede neue oder geänderte Funktion gehört in `docs/funktionsuebersicht.md`: Name, ein Satz was sie tut, ein Satz Nutzen, Klickpfad, Status (fertig, teilweise, geplant). Neue Kennzahlen, Importe, Berichte und Rollen in die jeweilige Tabelle.
- „fertig“ nur, wenn die Funktion im Browser mit dem Demo-Mandanten geprüft ist. Einschränkungen ehrlich nennen.
- Danach das PDF neu erzeugen: `node scripts/funktionsuebersicht-pdf.mjs` (schreibt `docs/Funktionsuebersicht.pdf`, in der App unter Analyse → Hilfe).
