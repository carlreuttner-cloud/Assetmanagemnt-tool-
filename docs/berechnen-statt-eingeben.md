# Prüfliste „Berechnen statt eingeben“ (Grundregel 1)

Stand: 30.11.2026. Geprüft wurden alle Formulare (`<Feld …>`, `<Auswahl …>`) unter `src/app` und `src/components`
auf Eingabefelder für Werte, die sich aus gespeicherten Ausgangsdaten berechnen lassen.

## Umgestellt

| Formular / Ansicht | Feld bisher | Jetzt |
| --- | --- | --- |
| Plan/Ist → Plan bearbeiten (`/plan-ist/[id]`) | „Jahresergebnis“ wurde eingegeben und im Plan/Ist-Vergleich verwendet | **Berechnet** = EBT − Steuern (`zeilenwerte` in `src/lib/plan-ist.ts`), mit ⓘ-Herleitung. Das Feld heißt jetzt „Jahresergebnis laut Beschluss (nur Abgleich)“ und wird nur verglichen; bei Abweichung ab 1 € erscheint ein Hinweis. Gilt genauso für die Ist-Seite (Jahresergebnis laut Abschluss). |
| Kredit → Tilgungsplan berechnen (`/gesellschaften/kredite/[id]`) | „Restschuld zu Beginn“ war frei eingebbar (leer = belegte Restschuld) | **Kein Eingabefeld mehr.** Startwert ist immer die belegte Restschuld zum Vortag; fehlt sie, erscheint „Restschuld unbekannt …“ mit Link „Saldo erfassen“. |
| Kredit → Stammdaten (`/gesellschaften/kredite/[id]`) | „Rate je Zahlung“ ohne Gegenrechnung | Feld heißt „Rate je Zahlung laut Vertrag“ (Ausgangsdatum aus dem Vertrag). Daneben die **berechnete** Rate (Ursprungsbetrag × (Sollzins + anfängliche Tilgung) ÷ 100 ÷ Zahlungen je Jahr, `vertragsrate` in `src/lib/kredit.ts`) mit ⓘ; bei Abweichung ab 1 € ein Hinweis. Fehlen Sollzins oder Tilgung, „unbekannt“ mit der fehlenden Angabe. |
| Gesellschaft → Finanzen erfassen (`/gesellschaften/[id]/finanzen`) | „Jahresergebnis“, „Eigenkapital“ | Beschriftet als „laut Abschluss“ (Wert aus dem Dokument). Das Jahresergebnis wird zusätzlich aus den GuV-Posten gerechnet; eine Abweichung ist jetzt direkt am Wert markiert (vorher nur im ⓘ). |
| Haus → Gutachten erfassen (`/haeuser/[id]/gutachten`) | „Reinertrag“, „Barwertfaktor“, „Gebäudewert“, „Ertragswert“ | Beschriftet als „laut Gutachten, wird nachgerechnet“. Die eigene Nachrechnung mit Abweichungshinweis gab es schon (`src/lib/gutachten.ts`). |
| Kredit → Buchung erfassen | „Restschuld danach“ | Beschriftet als „Saldo danach laut Kontoauszug“: ein belegter Saldo aus dem Auszug (Quelle), keine Rechengröße. |
| Alle Kennzahlen (`Kennzahl` in `src/components/herleitung.tsx`) | „unbekannt“ ohne Grund in der Ansicht | „unbekannt (Verkehrswert fehlt)“ usw. direkt am Wert; im ⓘ ein Link zum Nachtragen (Hausansicht: Verkehrswert, Kaufpreis, erwartete Miete, Kreditsalden). |

## Geprüft, bleibt Eingabe (Ausgangsdaten oder Annahmen)

| Feld | Warum keine Berechnung |
| --- | --- |
| Haus: Kaufpreis, Kaufdatum; Verkehrswert mit Stichtag | Ausgangsdaten (Kaufvertrag, Gutachten, Bankbewertung). |
| Einheit: Fläche, erwartete Miete | Ausgangsdaten (Mieterliste, Vermietungsannahme der Hausverwaltung). |
| Mietverhältnis: Soll-/Ist-Miete (Monat), Beginn, Ende, letzte Erhöhung | Ausgangsdaten (Mietvertrag, Mieterliste). Jahresmiete wird nie gespeichert. |
| Mietverhältnis: Rückstand mit Stichtag | Kommt aus der Liste der Hausverwaltung; Mietzahlungen sind nicht erfasst, daher nicht berechenbar. |
| Kredit: Ursprungsbetrag, Sollzins, Marge, Zinsbindung, Laufzeit, anfängliche Tilgung | Vertragsdaten. |
| Kreditsalden, Kontostände, Tilgungspläne der Bank | Belege (Quelle). |
| Covenant-Schwellenwerte, Testtermine | Vertragsdaten. |
| Gesellschafter: Beteiligung %, Gewinnanteil % | Gesellschaftsvertrag. |
| Kapitalabruf: Gesamtbetrag | Beschluss; die Anteile je Gesellschafter werden berechnet. |
| Maßnahme: Budget, Mehrmiete | Plan bzw. Annahme mit Quelle („belegt“/„erwartet“). |
| Budget/Plan je Haus und Gesellschaft: GuV-Posten | Planwerte (Beschluss). EBITDA, EBIT, EBT und jetzt auch das Jahresergebnis werden gerechnet. |
| Gutachten: Rohertrag, Bewirtschaftungskosten, Liegenschaftszins, Restnutzungsdauer, Bodenwert, Flächen, Einheiten | Angaben des Gutachtens (Quelle); Prüfwerte werden daraus gerechnet. |
| Indexmiete: Basismonat, Basisjahr, Basiswert laut Vertrag | Vertragsdaten; leerer Basiswert wird aus der Indexreihe gelesen. |
| Energieausweis, Verbräuche | Werte laut Ausweis bzw. Abrechnung. |
| Bankangebot: Konditionen | Angaben des Term Sheets; Gesamtkosten und Raten werden gerechnet. |
| Rechner-Parameter: Ziel-LTV (Beleihungsreserve), Exit-Faktor, DCF-Diskontzins, Szenario-Annahmen, Ankaufsrechner | Annahmen für eine Rechnung, keine gespeicherten Kennzahlen. |
| Mindestliquidität | Vorgabe der Gesellschaft. |

## Für neue Ansichten

- Kein Eingabefeld für LTV, DSCR, ICR, Debt Yield, Restschuld, Jahresmieten, Leerstandsquote, Renditen, Eigenkapital, NAV, IRR, Headroom, Beleihungsreserve oder andere berechenbare Werte.
- Steht so ein Wert in einem Dokument, als eigenes Feld „… laut Quelle“ speichern und mit der Berechnung vergleichen.
- Werte, die man bewusst anders sehen will, im Bearbeiten-Modus mit `Ueberschreibbar` überschreiben (Grundregel 3), nie als Eingabefeld.
