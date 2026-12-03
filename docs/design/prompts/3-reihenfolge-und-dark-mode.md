# Auftrag: Design-Reihenfolge ändern und Dunkelmodus für alle drei Designs

Du arbeitest im Repository `Assetmanagemnt-tool-`. Lies zuerst `CLAUDE.md`, `AGENTS.md` und die Next.js-Doku unter `node_modules/next/dist/docs/`. Lies außerdem `docs/design/README.md` und die Bibliothek unter `docs/design/bibliothek/`, vor allem `visual-design.md`, Punkt 12: „Plan dark mode from the start“.

Alle Projektregeln gelten weiter. Die wichtigsten für diesen Auftrag:
- Farben nur aus `src/lib/farben.ts`.
- Texte nur über `src/i18n`. Client-Komponenten importieren `@/i18n` nicht.
- **Design-Änderungen ändern keine Zahlen.** Vergleiche den Seitentext der 14 Seiten aus `CLAUDE.md` für beide Demo-Mandanten vorher und nachher. Das gilt jetzt in **allen sechs Kombinationen**: 3 Designs × hell/dunkel.

Der Auftrag baut auf PR #134 auf („Drei Designs schärfen“: Tokens, Paletten, Kontrasttests, Markenfarbe). Bitte zwei PRs, jeweils mit eigenem Branch.

---

## PR 1: Reihenfolge der Designs ändern (klein, zuerst)

Die neue Reihenfolge ist **Klassisch, Modern, Warm**, also links Klassisch, in der Mitte Modern und rechts Warm.
- `DESIGNS` in `src/lib/farben.ts` wird zu `["KLASSISCH", "MODERN", "WARM"]`. Das Standarddesign bleibt Klassisch.
- Prüfe alle Stellen, die sich auf die Reihenfolge verlassen:
  - den Schalter oben rechts (`design-schalter.tsx`),
  - Einstellungen → Design (Vorschaukarten und Voreinstellung),
  - die Login-Seite, falls sie die Designs aufzählt,
  - Tests mit festen Indizes oder Snapshots,
  - Texte in `src/i18n`, die „Klassisch / Warm / Modern“ aufzählen,
  - `docs/funktionsuebersicht.md`, Abschnitt 2.0a.
- Das Bild `docs/bilder/design/` mit den drei Designs nebeneinander wird in derselben Reihenfolge neu aufgenommen.
- Danach PDF der Funktionsübersicht neu erzeugen, lint, typecheck, test und build.

---

## PR 2: Dunkelmodus für Klassisch, Modern und Warm

### Ziel
Jedes der drei Designs bekommt eine eigene, sorgfältige dunkle Variante. Es reicht nicht, die Farben einfach umzukehren. Der Dunkelmodus ist eine **eigene Einstellung**, unabhängig vom Design. Jeder Benutzer kann also zum Beispiel „Warm + dunkel“ wählen. Zahlen, Inhalte, Navigation und Bedeutung der Farben bleiben gleich.

### Bedienung
- **Farbschema: Hell, Dunkel oder Automatisch.** Automatisch folgt der Einstellung des Betriebssystems (`prefers-color-scheme`).
  - Der Schalter steht oben rechts direkt neben dem Design-Schalter: ein kleiner Segment-Schalter mit drei Lucide-Icons (Sonne, Mond, Monitor). Jedes Icon hat einen Tooltip und ein `aria-label`, der Schalter ist eine `radiogroup` und per Tastatur bedienbar.
  - Unter 768 px rückt er wie der Design-Schalter ins Menü.
- Die Wahl gilt **je Benutzer** und wird wie die Design-Wahl in der Datenbank gespeichert.
  - Dafür gibt es ein neues Enum `Farbschema` mit HELL, DUNKEL und AUTOMATISCH: am Benutzer als `farbschema` (nullable = Voreinstellung des Mandanten), am Mandanten als Voreinstellung mit Standard HELL.
  - Migration mit `npm run db:migrate -- --name farbschema`. Bestehende Benutzer behalten HELL, für sie ändert sich also nichts.
- In Einstellungen → Design kommt eine Karte „Farbschema“ mit Voreinstellung für den Mandanten und dem Hinweis, wie viele Benutzer selbst gewählt haben. Sie ist aufgebaut wie die bestehende Design-Karte.
- Zusätzlich wird die Wahl in einem Cookie (`farbschema`) gespiegelt, damit auch die **Login-Seite** dunkel erscheint, wenn der Benutzer zuletzt dunkel hatte. Ohne Cookie gilt auf der Login-Seite AUTOMATISCH.

### Technik (so umsetzen)
1. **Kein Aufblitzen beim Laden.** Der Server setzt das Attribut direkt beim Rendern, also `data-farbschema="hell|dunkel|automatisch"` an dasselbe Element wie `data-design` (App-Rahmen in `src/app/(app)/layout.tsx` und `<main>` der Login-Seite). Am besten zusätzlich an `<html>`, damit auch Scrollbalken und das Hintergrund-Overscroll dunkel sind.
   - Bei AUTOMATISCH entscheidet **nur CSS** per `@media (prefers-color-scheme: dark)`. Dafür ist kein JavaScript nötig, und es gibt kein Flackern.
2. **`color-scheme` setzen** (`light` bzw. `dark`, bei automatisch `light dark`). Dann passen sich Datumsfelder, Auswahllisten, Scrollbalken und Formular-Steuerelemente des Browsers an.
3. **Paletten erweitern.** `DesignPalette` bekommt für jedes Design einen Teil `dunkel` mit denselben Feldern wie die helle Palette: neutral, akzent, verweis, seite, karte, leiste, knopf, knopfHover, linie, fokus, diagramm, achse und gegebenenfalls kachelToene sowie die Tokens für Schatten.
   - `designCss()` erzeugt zusätzlich je Design einen Block für `[data-farbschema="dunkel"]` und einen in `@media (prefers-color-scheme: dark)` für `[data-farbschema="automatisch"]`.
   - Weil die App die Tailwind-Reihen slate, teal, sky und white über CSS-Variablen umschreibt, funktioniert der bestehende Code im Dunkeln fast ohne Änderung: In der dunklen Palette läuft die **neutrale Skala umgekehrt**, `slate-50` ist also sehr dunkel und `slate-900` sehr hell. Dieses Vorgehen ist zu bevorzugen, statt überall `dark:`-Klassen einzustreuen.
4. **Bedeutungsfarben im Dunkeln.**
   - Im Code stehen viele direkte Tailwind-Klassen für Bedeutung (zum Beispiel `text-amber-700` gut 100-mal, `text-red-700` 85-mal, `bg-amber-50`, `bg-red-50`, `text-emerald-700`, `text-violet-800`). Die Reihen **red, amber, emerald, violet** werden genauso über CSS-Variablen für dunkel umgeschrieben: helle Stufen werden zu dunklen, gedämpften Tönungen, dunkle Stufen zu hellen, gut lesbaren Tönen. Die Bedeutung (gut, Warnung, schlecht) bleibt gleich.
   - Die festen Hex-Farben in `farben.ts` werden für die Oberfläche zu CSS-Variablen mit heller und dunkler Variante. Betroffen sind:
     - `NUTZUNGSART_FARBE` und `NUTZUNGSART_HINTERGRUND`,
     - `VERMIETET_FARBE` und `NEUTRAL_FARBE`,
     - `AENDERUNG_FARBE`, `RUECKSTAND_FARBE`, `BEDEUTUNG_FARBE`, `ENTWURF_FARBE`, `SPRUNGZIEL_FARBE`, `KARTEN_FARBE` und `ZAHLUNG_FARBE`.
   - Die festen Werte bleiben für PDF und Excel erhalten, nach dem Muster von `diagrammFarbenFuer(design)`.
5. **Suche nach fest verdrahtetem Weiß und Schwarz.** Prüfe mit `grep` auf `bg-white`, `text-white`, `text-black`, `bg-black`, `#fff`, `#ffffff`, `fill="white"`, `stroke="white"`, `rgb(255` und Inline-`style` mit Farben.
   - Jede Fundstelle muss im Dunkeln stimmen.
   - Für Text auf dem Knopf gibt es ein eigenes Token `knopfText`, statt `text-white` vorauszusetzen.
6. **Exporte und Druck bleiben hell.** PDF, Excel, One-Pager, Berichte und der Druck über „PDF“ sind immer hell, auch im Dunkelmodus. Dafür sorgt `@media print { … }` mit den hellen Werten bzw. die bestehenden Funktionen mit festen Werten.
7. **Logos und Bilder.** Mandantenlogos sind oft dunkel auf transparentem Grund. Im Dunkelmodus stehen sie deshalb auf einer kleinen hellen Fläche (Karte) mit Radius. Fotos von Häusern bleiben unverändert.

### Gestaltung im Dunkeln (Regeln für alle drei Designs)
- **Kein reines Schwarz und kein reines Weiß.** Der Seitenhintergrund ist sehr dunkel, aber leicht getönt passend zum Design. Text ist hell, aber nicht `#ffffff` (zum Beispiel etwa `#e6e8ec`). So sinken Blendung und Überstrahlen.
- **Tiefe durch Helligkeit statt Schatten.** Karten sind etwas heller als die Seite, aufgeklappte Menüs und Tooltips noch etwas heller. Schatten fallen weg oder werden zu feinen Rändern (1 px, geringe Deckkraft).
- **Akzentfarben werden heller und etwas weniger gesättigt,** damit sie auf Dunkel nicht grell wirken und trotzdem 4,5:1 erreichen.
- **Diagramme bekommen eigene dunkle Paletten** (8 Farben, aufgehellt, etwas weniger gesättigt). Die Rasterlinien sind nur ganz leicht sichtbar, die Achsenschrift steht in der Nebentextfarbe. Die Punktsymbole aus `LINIEN_SYMBOLE` bleiben.
- **Die Seitenleiste** hebt sich im Dunkeln durch eine eigene, etwas dunklere oder hellere Fläche und eine feine Trennlinie ab. Sie verschmilzt nicht mit dem Inhalt.

Je Design gilt:

| Design | Charakter im Dunkeln | Seite / Karte (Richtwerte) | Akzent |
|---|---|---|---|
| **Klassisch** (sachlich) | Graphit mit einem Hauch Marineblau, ruhig wie ein Bloomberg- oder Bankterminal, kompakt | ca. `#0f141c` / `#161d28` | helles Stahlblau statt Dunkelblau |
| **Modern** (klar) | fast neutrales Schwarz-Grau wie Linear oder Vercel, luftig, Sparklines leuchten dezent | ca. `#0b0c10` / `#14161c` | helles Indigo (Lavendel) |
| **Warm** (hochwertig) | dunkles Espresso- und Mokka-Braun, wie ein Geschäftsbericht bei Kerzenlicht, Serifentitel bleiben | ca. `#16120e` / `#1f1a15` | helle Bronze bzw. Messing |

Die Richtwerte sind ein Ausgangspunkt. Die Tests unten entscheiden.

### Tests (Vitest), bestehende Tests erweitern
- `design-tokens.test.ts` und `design.test.ts`: Prüfe für alle sechs Kombinationen (3 Designs × hell/dunkel), dass jedes Design auch eine vollständige dunkle Palette hat.
- Kontrast (dieselben Paare wie bei hell, also `kontrastPaare`) für alle sechs Kombinationen:
  - Text, Nebentext, Verweis, Akzent-Text und Knopftext mindestens 4,5:1,
  - der Fokus-Ring mindestens 3:1,
  - Bedeutungsfarben als Text auf Karte mindestens 4,5:1.
- `diagramm-palette.test.ts`: Die dunklen Diagrammpaletten haben mindestens 3:1 zur dunklen Karte und denselben Mindestabstand in OKLab, auch bei simulierter Deuteranopie.
- Schlägt ein Wert fehl, passt du die Palette an und nie den Test.

### Prüfen im Browser
- Mach Screenshots bei 1440 px und 390 px in allen sechs Kombinationen. Seiten:
  - Login,
  - Übersicht,
  - Häuser-Liste und Hausdetail,
  - Kredite,
  - Hausverwaltungen (Liniendiagramm),
  - Auswertungen (Karte, Ampel-Matrix),
  - Mieter mit Rückständen,
  - Einstellungen → Design,
  - Befehlspalette (Strg K) und ein offener Tooltip bzw. eine Herleitung.
- Prüfe AUTOMATISCH mit Playwright (`colorScheme: 'dark'` bzw. `'light'`) und stell sicher, dass beim Neuladen nichts kurz hell aufblitzt.
- Ein PDF-Bericht aus dem Dunkelmodus ist hell.
- Danach kommen der Textvergleich (keine Zahlenabweichung in allen sechs Kombinationen), lint, typecheck, test und build.

### Doku
- `docs/funktionsuebersicht.md`: Abschnitt 2.0a um „Farbschema hell/dunkel/automatisch“ ergänzen (was, Nutzen, Klickpfad, Status). PDF neu erzeugen.
- Neue Bilder unter `docs/bilder/design/` mit allen drei Designs dunkel nebeneinander, in der Reihenfolge Klassisch, Modern, Warm.
- In `docs/design/README.md` diesen Prompt als „umgesetzt in PR #…“ eintragen.
- Nenne am Ende, was du bewusst nicht umgesetzt hast und warum.
