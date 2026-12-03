# Auftrag: Die drei Designs Klassisch, Warm und Modern überarbeiten

Du arbeitest im Repository `Assetmanagemnt-tool-`. Lies zuerst `CLAUDE.md`, `AGENTS.md` und `docs/funktionsuebersicht.md` (Abschnitt 2.0a Design). Alle Projektregeln gelten weiter. Die wichtigste davon für diesen Auftrag: **Design-Änderungen ändern keine Zahlen.**

Vor und nach der Arbeit vergleichst du den Seitentext der 14 Seiten aus `CLAUDE.md`, für beide Demo-Mandanten und in allen drei Designs. Jede Abweichung bei Zahlen ist ein Fehler.

Farben kommen nur aus `src/lib/farben.ts` (`DESIGN_PALETTE`). Form, Schrift und Abstände kommen nur aus den Regeln `[data-design=…]` in `src/app/globals.css`. Bedeutungsfarben (Nutzungsarten, gut/Warnung/schlecht, Änderungen, Rückstände) bleiben in allen Designs gleich.

Falls der Auftrag „Navigation, Layout, Diagramme, Login“ (redesign-prompt.md) schon läuft oder gemergt ist, baue darauf auf. Die Abstandsskala, die eine Akzentfarbe je Design und die Diagrammpalette aus Phase 3 dort gelten auch hier. Mach dafür einen eigenen Branch und einen eigenen PR.

---

## Grundlage: was die Kurse sagen

Die Regeln kommen aus Ivy-League-Kursen zu UX, Datenvisualisierung und Marke:
- Brown CSCI 1300, Harvard CS 179 und Columbia COMS 4170,
- Harvard Visualization (CS171) und Edward Tufte (Yale),
- Columbia Marketing Aesthetics und Brand Management, Wharton MKTG 611, Tuck B2B Marketing.

Daraus folgt für dieses Projekt:

1. **Erst die Zielgruppe, dann die Farbe** (Wharton, Segmentierung und Positionierung). Jedes Design spricht eine bestimmte Käufergruppe an und muss deren Werte zeigen.
2. **Das Markenversprechen sichtbar machen** (Columbia, Tuck). Das Versprechen der App lautet „Jede Zahl mit Quelle, nichts geschätzt“. Das ⓘ, die Herleitung und die Kennzeichnung „unbekannt“ sind das Erkennungszeichen. Sie sind in jedem Design gut sichtbar und gleich aufgebaut, in der App, im PDF und im Excel.
3. **B2B-Käufer entscheiden zu mehreren** (Harvard, Tuck). Jedes Design muss drei Momente bestehen:
   - die Vorführung: der erste Eindruck auf Login und Übersicht,
   - die tägliche Arbeit: dichte Tabellen,
   - den Bericht: PDF und Druck.
4. **Ästhetik schafft Vertrauen** (der „Aesthetic-Usability-Effekt“ aus den HCI-Kursen). Bei Finanzleuten kostet jede Unsauberkeit Glaubwürdigkeit: schief stehende Zahlen, uneinheitliche Ecken, zu blasser Text.
5. **Daten zeigen, nicht verzieren** (Tufte). Linien, Rahmen und Flächen, die keine Information tragen, kommen weg.
6. **Farbe heißt Bedeutung.** Jedes Design hat genau eine Akzentfarbe und eine Reihe von Grautönen, dazu die Bedeutungsfarben. Nichts wird nur zur Zierde bunt eingefärbt.

---

## Was heute nicht stimmt (gemessen am 3.12.2026)

- **Nebentext knapp unter WCAG AA:** `slate-500` hat auf dem Seitenhintergrund im Design Klassisch 4,48:1 und in Warm 4,45:1. Gefordert sind 4,5:1.
- **Warm:** `slate-400` (#a39784) hat auf der Seite nur 2,48:1. Diese Farbe darf nie für Text verwendet werden.
- **Diagrammfarben unter 3:1** (der Mindestwert für Grafik nach WCAG 1.4.11):
  - Klassisch #8f9db3: 2,75:1
  - Warm #c2a77c: 2,27:1
  - Modern #0ea5e9: 2,77:1
  - Außerdem liegen die Warm-Töne zu nah beieinander (Bronze, Sand, Ocker), und in Modern ebenso Indigo, Violett und Magenta.
- **Modern:** Jede Kennzahl-Kachel bekommt der Reihe nach eine andere Tönung (`kachelToene`, `nth-child`). Die Farbe sagt dabei nichts aus, verstößt also gegen Prinzip 6, und es wirkt unruhig.
- **Warm:** Die Kacheln sind nur eine Akzentlinie ohne Fläche. Bei vielen Kacheln verschwimmen die Gruppen (Gestalt: Nähe und Geschlossenheit).
- **Alle Designs:** Sie unterscheiden sich fast nur in Farbe, Rundung und Titelschrift. Ein Design sollte ein vollständiger Satz von Eigenschaften sein, siehe unten.

---

## Aufgabe 1: Jedes Design als vollständigen Satz von Eigenschaften (Tokens) definieren

Erweitere `DesignPalette` bzw. die CSS-Variablen so, dass jedes Design alle folgenden Werte festlegt. Diese Werte steuern die Komponenten, es gibt keine Einzelausnahmen in den Komponenten.

- **Schrift:**
  - Familie für Titel und für den Text, nur Systemschriften. Externe Schriftdateien sind nur erlaubt, wenn sie selbst gehostet werden und die CSP passt. Lieber nicht.
  - eine Typo-Skala (Seitentitel, Abschnitt, Kartentitel, Text, klein),
  - Gewichte, `tabular-nums` für Zahlen.
- **Dichte:** Zeilenhöhe in Tabellen und Innenabstand von Karten und Kacheln. Erlaubt sind „kompakt“, „normal“ und „luftig“.
- **Form:** Eckenradius (klein und groß), Rahmenstärke, Schatten (keiner, fein oder weich).
- **Farbe:** neutrale Grauskala, eine Akzentskala, Verweisfarbe, Seite, Karte, Seitenleiste, Linie, Fokus-Ring, die Diagrammpalette (8 Farben) und die Achsen.
- **Bewegung:** die Dauer für Hover und Übergänge, 150 bis 200 ms.

## Aufgabe 2: Die drei Designs schärfen

Jedes Design bekommt eine klare Zielgruppe. Unter dem Namen im Design-Schalter und in Einstellungen → Design steht ein kurzer Untertitel. Die Texte kommen in `src/i18n`.

### Klassisch: „sachlich“, für Banken, Prüfer und institutionelle Investoren
- **Wirkung:** ruhig, präzise, dicht wie ein Bankauszug. Das Design verkauft „zuverlässig und prüfbar“.
- **Dichte:** kompakt. Tabellen haben feine Linien und keine Zebrastreifen, Kacheln einen weißen Grund mit 1-px-Rahmen und 6 px Radius, keinen Schatten.
- **Farbe:** Dunkelblau als einziger Akzent. Verweise werden im selben Blau gezeigt, unterstrichen bei Hover. Die Grauskala wird so nachgeschärft, dass Nebentext auf Seite und Karte mindestens 4,6:1 erreicht.
- **Schrift:** Systemschrift ohne Serifen. Seitentitel 24 px semibold, Labels in normaler Schreibweise statt Großbuchstaben.
- **Signatur:** Das ⓘ und die Quellen stehen als feine, dunkelblaue Fußnotenzeichen. Zahlen sind exakt rechtsbündig.

### Warm: „hochwertig“, für Family Offices, Privatinvestoren und Beiräte
- **Wirkung:** wie eine Privatbank oder ein gut gemachter Geschäftsbericht. Das Design verkauft „Werte und Sorgfalt“.
- **Dichte:** normal bis luftig.
- **Kacheln:** Sie bekommen eine sehr helle, warme Fläche (Karte) mit feinem Rahmen. Die Akzentlinie links bleibt als Erkennungszeichen, so bleiben die Gruppen geschlossen.
- **Farbe:**
  - Bronze als einziger Akzent, auf der Seite mindestens 4,5:1.
  - Die Grauskala wird so angepasst, dass `slate-500` mindestens 4,6:1 erreicht. `slate-400` wird nur für Linien und deaktivierte Elemente verwendet, nie für lesbaren Text. Füge dafür einen Test hinzu.
- **Schrift:**
  - Seitentitel und große Kennzahlen in Serifenschrift (Georgia/Cambria), mit Mediävalziffern nur in Titeln. Kennzahlen behalten `lining-nums tabular-nums`, damit Stellen untereinanderstehen.
  - Fließtext und Tabellen bleiben ohne Serifen.
- **Signatur:** Abschnittstitel mit kleiner Kapitälchen-Zeile oder feiner Bronze-Linie darunter. PDF-Berichte wirken wie ein gedruckter Geschäftsbericht.

### Modern: „klar“, für technikaffine Asset Manager und jüngere Teams
- **Wirkung:** hell, großzügig, wie Linear, Stripe oder Vercel. Das Design verkauft „schnell und auf dem neuesten Stand“.
- **Dichte:** luftig, große Kennzahlen (28 bis 32 px), weiche Schatten, Radius 16 px.
- **Farbe:** Indigo als einziger Akzent.
  - Die bunten Kachel-Tönungen der Reihe nach entfallen. Alle Kacheln haben dieselbe sehr helle neutrale Fläche.
  - Eine Tönung gibt es nur, wenn sie etwas bedeutet. Beispiel: Die Kachel einer verletzten Covenant-Grenze ist leicht rot getönt, und zusätzlich steht der Text daneben.
- **Sparklines:** Die Verlaufslinie der letzten 12 Monate in den Kacheln bleibt, sie ist gutes Tufte. Sie bekommt einen Endpunkt mit dem aktuellen Wert und eine dünne Linie für das Vorjahr bzw. die Covenant-Grenze, wo vorhanden.
- **Schrift:** Systemschrift ohne Serifen, Seitentitel 30 px mit leicht negativem Buchstabenabstand.
- **Signatur:** Die Herleitung öffnet sich als ruhige Seitenleiste von rechts statt als Aufklappbereich. Inhalt und Daten bleiben gleich.

## Aufgabe 3: Diagrammpaletten je Design

- Jede Palette hat 8 Farben. Jede Farbe hat auf der Karte mindestens 3:1 Kontrast (WCAG 1.4.11).
- Benachbarte Farben in der Reihenfolge müssen sich deutlich unterscheiden, auch für Menschen mit Rot-Grün-Schwäche.
- Als Ausgangspunkt dient die Okabe-Ito-Reihe, an die Stimmung des jeweiligen Designs angepasst:
  - Klassisch kühl,
  - Warm erdig, aber mit klar verschiedenen Farbtönen statt dreimal Braun,
  - Modern kräftig.
- Schreib einen Vitest, der für jede Palette zwei Dinge prüft:
  1. den Kontrast jeder Farbe zur Karte,
  2. den Abstand zwischen allen Paaren in OKLab. Der Abstand muss mindestens einen festen Mindestwert erreichen, auch nach einer Simulation von Deuteranopie (zum Beispiel mit der Brettel- oder Machado-Matrix).
- Die Kontrastfunktion aus `src/lib/branding.ts` kann dafür wiederverwendet werden.
- Weniger Diagramm-Tinte (Tufte): Rasterlinien werden heller und nur waagerecht gezeichnet, es gibt keinen Rahmen um das Diagramm, und die Achsenbeschriftung steht in der Nebentextfarbe.

## Aufgabe 4: Kontrast für alle Designs automatisch prüfen

Ein Vitest prüft für jedes Design diese Kombinationen auf mindestens 4,5:1:
- Text, Nebentext, Verweis und Akzent-Text auf Seite und auf Karte,
- Knopftext auf dem Knopf,
- Text in der Seitenleiste auf der Seitenleiste.

Der Fokus-Ring braucht mindestens 3:1. Schlägt ein Wert fehl, passt du die Palette an und nie den Test.

## Aufgabe 5: Mandanten-Branding und Design zusammenführen

Ein Mandant kann heute eine eigene Farbe und ein Logo setzen (`src/lib/branding.ts`).
- Ist eine eigene Farbe gesetzt, ersetzt sie in allen drei Designs die Akzentfarbe. Die helleren und dunkleren Stufen werden in OKLCH aus ihr gerechnet.
- Das gilt nur, wenn alle Kontrastprüfungen aus Aufgabe 4 bestehen. Sonst wird automatisch eine dunklere Stufe verwendet, und in Einstellungen → Branding erscheint ein Hinweis.
- Das Logo erscheint oben in der Seitenleiste, auf der Login-Seite und in den PDFs.

## Aufgabe 6: Design-Auswahl verständlich machen

- In Einstellungen → Design zeigt je Design eine kleine Vorschaukarte das Design selbst: Mini-Kachel, Tabellenzeile und Diagrammlinie, in den echten Farben. Dazu kommen Name, Untertitel und die Zielgruppe in einem Satz.
- Der Schalter oben rechts bleibt. Beim Darüberfahren zeigt er dieselbe kleine Vorschau.

---

## Vorgehen und Abgabe

1. Mach vorher Screenshots von Übersicht, Häuser-Liste, Hausdetail, Kredite, Hausverwaltungen (Diagramm), Einstellungen → Design und einem PDF-Bericht. Jeweils in allen drei Designs, bei 1440 px und 390 px Breite.
2. Setz die Aufgaben 1 bis 6 um.
3. Mach dieselben Screenshots nachher und stell sie im PR nebeneinander, als Vorher/Nachher je Design. Nenne im PR je Design in zwei Sätzen, was jetzt besser ist und für wen.
4. Danach kommen der Textvergleich (keine Zahlenabweichung), `npm run lint`, `npm run typecheck`, `npm test` und `npm run build`.
5. Pass `docs/funktionsuebersicht.md` (Abschnitt 2.0a mit Zielgruppe je Design) an, erzeug das PDF neu und ersetz die Bilder unter `docs/bilder/design/`.
6. Nenne am Ende, was du bewusst nicht umgesetzt hast und warum.
