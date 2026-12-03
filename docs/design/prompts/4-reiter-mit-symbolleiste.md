# Auftrag: Navigation „Reiter“ mit Symbolleiste und Aufklapp-Menü (Kombination aus Seitenleiste und Reiter)

Du arbeitest im Repository `Assetmanagemnt-tool-`. Lies zuerst `CLAUDE.md`, `AGENTS.md`, die Next.js-Doku unter `node_modules/next/dist/docs/` und `docs/design/README.md`. Alle Projektregeln gelten weiter. Die wichtigsten für diesen Auftrag:
- Oberflächentexte nur über `src/i18n`. Client-Komponenten importieren `@/i18n` nicht, Texte kommen als Props.
- Farben nur aus `src/lib/farben.ts`.
- **Design-Änderungen ändern keine Zahlen.** Vergleiche den Seitentext der 14 Seiten aus `CLAUDE.md` für beide Demo-Mandanten vorher und nachher.

Ein Branch, ein PR.

## Ziel

In der Navigationsart **„Reiter“** (`NEU`) soll links künftig dieselbe **schmale Symbolleiste** stehen wie in der eingeklappten „Seitenleiste“: ein Symbol je Ebene, aus `EBENEN_SYMBOL` in `src/components/seitenleiste.tsx`.
- Ein Klick auf ein Symbol **klappt ein Menü auf**. Darin stehen die Reiter dieser Ebene und darunter jeweils ihre Unterseiten.
- Ein Klick auf einen Eintrag öffnet die Seite und **das Menü klappt sofort wieder zu**.
- Innerhalb der Ebene wechselt man dann wie bisher **oben über die Reiterzeile** (`EbenenReiterzeile`) mit den Unterseiten-Pillen.

So hat der Inhalt fast die ganze Breite, und man erreicht trotzdem jede Seite mit zwei Klicks.

Die Navigationsart „Seitenleiste“ bleibt unverändert, ebenso der Schalter zwischen beiden Arten. Adressen, Rechte (nur erlaubte Ebenen und Reiter aus `src/lib/navigation.ts`), Favoriten, „zuletzt angesehen“, Brotkrumen und Befehlspalette (Strg K) funktionieren weiter wie bisher.

## So soll es aussehen und funktionieren

**Symbolleiste (ab 1024 px, nur in „Reiter“)**
- Die Leiste ist etwa 56 bis 64 px breit, oben steht das Logo bzw. Monogramm des Mandanten. Darunter steht je Ebene ein Symbol: Überblick, Portfolios, Gesellschaften, Häuser, Mieter und Einheiten, Finanzierung, Analyse, Dokumente und Berichte, Verwaltung.
- Das Symbol der aktuellen Ebene ist hervorgehoben: Akzentfläche oder Akzentstrich links und `aria-current`.
- Jedes Symbol zeigt beim Darüberfahren oder bei Fokus einen Tooltip mit dem Namen der Ebene. Dafür wird die vorhandene `Tooltip`-Komponente wiederverwendet.
- Am unteren Rand stehen ebenfalls Symbole:
  - Suche (öffnet die Befehlspalette),
  - Favoriten (Stern),
  - „zuletzt angesehen“ (Uhr),
  - ein Benutzer-Symbol.

  Favoriten und „zuletzt angesehen“ öffnen dasselbe Aufklapp-Menü mit ihren Einträgen. Hinter dem Benutzer-Symbol liegt ein Menü mit dem Namen, dem Schalter Navigation „Reiter/Seitenleiste“ und „Abmelden“.

**Aufklapp-Menü (Flyout)**
- Es öffnet sich **per Klick**, nicht beim bloßen Darüberfahren, direkt rechts neben dem Symbol und überlagert den Inhalt. Es ist etwa 260 bis 300 px breit, mit Schatten bzw. im Dunkelmodus mit feinem Rand.
- Oben steht der Name der Ebene als Überschrift. Darunter folgen die Reiter der Ebene, und eingerückt darunter ihre Unterseiten (kleinere Schrift). Der aktuelle Eintrag ist markiert.
- Ein Klick auf eine Ebenen-Überschrift oder einen Reiter mit Unterseiten führt zur ersten Seite. Das entspricht dem heutigen Verhalten beim Klick auf die Ebene.
- **Es schließt sich**:
  - nach der Auswahl eines Eintrags,
  - mit Esc (der Fokus springt dann zurück auf das Symbol),
  - bei Klick außerhalb,
  - beim Klick auf das gleiche Symbol,
  - beim Öffnen eines anderen Symbols (es ist immer nur ein Menü offen).
- **Tastatur:** Tab erreicht die Symbole, Enter oder Leertaste öffnet das Menü. Pfeiltasten hoch und runter wandern durch die Einträge, Enter öffnet die Seite.
- **ARIA:** Der Knopf hat `aria-haspopup="menu"`, `aria-expanded` und `aria-controls`. Das Menü hat `role="menu"` mit `menuitem`. Alternativ geht ein Navigationsmenü mit Links und `aria-current`, Hauptsache sauber und einheitlich.
- Übergang 150 ms. Bei `prefers-reduced-motion` gibt es keine Animation.

**Reiterzeile oben**
- Sie bleibt genau wie heute: höchstens sieben Reiter der aktuellen Ebene, darunter die Unterseiten-Pillen.
- Die Ebene wird jetzt zusätzlich links in der Reiterzeile als kleine Überschrift genannt, zum Beispiel „Häuser“. So weiß man ohne Seitenleiste, wo man ist.

**Breite Leiste weiterhin möglich**
- Ganz unten in der Symbolleiste steht ein Knopf „Leiste ausklappen“ (`PanelLeftOpen`). Er zeigt die bisherige breite Ebenenliste von „Reiter“ (`EbenenNavigation`) mit Namen. Mit „Leiste einklappen“ geht es zurück.
- Die Wahl wird je Benutzer gemerkt, so wie die eingeklappte Seitenleiste heute gemerkt wird. Standard ist die **schmale Symbolleiste**.

**Kleine Bildschirme (unter 1024 px)**
- Wie heute: Menü-Knopf oben und Schublade mit den Ebenen. Es gibt dort keine Symbolleiste.

## Technik
- Baue auf den vorhandenen Bausteinen in `src/components/seitenleiste.tsx` auf: `EbenenSymbole`, `Tooltip`, `Leiste` (mit `schmal`) und `EbenenReiterzeile`. Die neue Client-Komponente heißt zum Beispiel `EbenenSymbolleiste` mit `EbenenFlyout`.
- In `src/app/(app)/layout.tsx` bekommt `neu` (Reiter) die Leiste ebenfalls mit `schmal`. Heute ist dort `schmal={neu ? undefined : schmal}` gesetzt.
- Die Einträge im Menü kommen aus denselben Daten wie Reiterzeile und Baum (`ebenen` mit Texten aus der Server-Seite). Es gibt keine zweite Liste.
- Nach einer Auswahl schließt das Menü auch dann sicher, wenn sich nur die Adresse ändert. Das geht über `usePathname` bzw. einen Effekt auf den Pfad.
- Tests (Vitest) für die Logik:
  - welche Ebene aktiv ist,
  - dass das Menü nur erlaubte Reiter zeigt,
  - Schließen nach Auswahl und bei Esc.

  Bestehende Navigationstests und `test/zugriff-abdeckung.test.ts` müssen grün bleiben.

## Prüfen und abgeben
- Im Browser mit dem Demo-Mandanten, in allen drei Designs (Klassisch, Modern, Warm), hell und, falls schon vorhanden, dunkel, bei 1440 px, 1024 px und 390 px. Prüfe:
  - Jede Ebene ist über ihr Symbol erreichbar.
  - Das Menü schließt nach der Auswahl.
  - Die Reiterzeile wechselt innerhalb der Ebene.
  - Die Seite lässt sich nur mit der Tastatur bedienen.
- Teste auch einen Benutzer mit eingeschränkten Rechten (zum Beispiel HAUSVERWALTUNG oder INVESTOR). Es dürfen nur seine Ebenen erscheinen.
- Screenshots vorher und nachher: geschlossene Symbolleiste, offenes Menü bei „Häuser“, ausgeklappte breite Leiste.
- Danach der Textvergleich (keine Zahlenabweichung), dann `npm run lint`, `npm run typecheck`, `npm test` und `npm run build`.
- `docs/funktionsuebersicht.md`, Abschnitt 2.0 (Navigation): „Reiter“ neu beschreiben (Symbolleiste, Aufklapp-Menü, Reiter oben), Screenshots unter `docs/bilder/navigation/` ersetzen und das PDF neu erzeugen.
- In `docs/design/README.md` diesen Prompt als „umgesetzt in PR #…“ eintragen.
- Nenne am Ende, was du bewusst nicht umgesetzt hast und warum.
