# Auftrag: Navigation „Seitenleiste“ statt „klassisch“, Login-Seite, Diagramme und Layout verbessern

Du arbeitest im Repository `Assetmanagemnt-tool-` (Next.js 16, React 19, Tailwind 4, Prisma 7). Lies zuerst `CLAUDE.md`, `AGENTS.md` und die Next.js-Doku unter `node_modules/next/dist/docs/`. Alle Projektregeln dort gelten weiter, vor allem diese:
- Oberflächentexte nur über `src/i18n`, Farben nur aus `src/lib/farben.ts`, Listen nur mit `Tabelle` aus `src/components/ui.tsx`.
- **Design-Änderungen ändern keine Zahlen.** Vergleiche vor und nach jeder Phase den Seitentext der Demo-Mandanten (CR Demo und Demo) auf den 14 Seiten, die in `CLAUDE.md` genannt sind, und das in allen drei Designs (Klassisch, Warm, Modern). Jede Abweichung bei Zahlen ist ein Fehler.
- Am Ende jeder Phase: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, die Prüfung im Browser mit dem Demo-Mandanten, `docs/funktionsuebersicht.md` nachziehen und das PDF neu erzeugen.

**Vorab:** Prüfe mit `git status`, ob noch nicht committete Änderungen da sind. Am 3.12. waren unter anderem `next.config.ts` und mehrere bereits angewendete `prisma/migrations/*/migration.sql` geändert. Bereits angewendete Migrationen dürfen nicht verändert werden. Klär mit mir, was mit diesen Änderungen passieren soll, bevor du sie in einen eigenen Commit nimmst.

Arbeite die Phasen der Reihe nach ab, jede auf einem eigenen Branch mit eigenem Pull Request. Zu jedem PR gehören Vorher-/Nachher-Screenshots: bei 1440 px und bei 390 px Breite, jeweils im Design Klassisch, bei Phase 2 und 4 zusätzlich in Warm und Modern.

Die Leitlinie für alles: **Funktion zuerst, Aussehen danach, aber beides zählt.** Geprüft wird an diesen Fragen:
- Versteht man in 5 Sekunden, wofür die Seite da ist?
- Ist auf jeder Seite ein klarer Blickfang?
- Ist die Hauptaktion offensichtlich?
- Funktioniert alles mit der Tastatur und bei 320 px Breite?

---

## Phase 1: Navigationsart „klassisch“ ersetzen durch „Seitenleiste“

Die Navigation „neu“ (links die Ebenen, oben höchstens sieben Reiter, darunter die Unterseiten-Pillen) bleibt **genau so, wie sie ist**. „Klassisch“ wird ganz entfernt und durch eine zweite Variante ersetzt.

**Umbenennen**
- Im Schalter unten in der Seitenleiste heißen die beiden Varianten künftig **„Reiter“** (bisher „neu“) und **„Seitenleiste“** (neu).
- Interne Werte im Enum `Navigationsart`: `NEU` bleibt, `KLASSISCH` wird zu `SEITENLEISTE`.
- Migration: Alle gespeicherten `KLASSISCH`-Werte (Benutzerwahl und Mandanten-Voreinstellung) werden zu `NEU`. Wer bisher klassisch hatte, landet also in der gewohnten Reiter-Ansicht.

**So funktioniert „Seitenleiste“**
- Es gelten dieselben Ebenen, Reiter, Unterseiten, Adressen und Rechte wie bei „Reiter“. Quelle bleibt `src/lib/navigation.ts`. Es wird nur anders dargestellt.
- Links steht ein **aufklappbarer Baum**: Ebene → Reiter → Unterseiten.
  - Die Ebene der aktuellen Seite ist aufgeklappt, der aktive Eintrag ist hervorgehoben.
  - Bei den anderen Ebenen merkt sich die App je Benutzer, ob sie auf- oder zugeklappt sind (localStorage reicht).
  - Pfeiltasten und Enter bedienen den Baum (`role="tree"`).
- **Oben gibt es keine Reiterzeile.** Stattdessen steht dort eine **Brotkrumenzeile** (Ebene › Reiter › Unterseite › Datensatz, zum Beispiel „Häuser › Ahornweg 20, Karlsruhe › Gutachten“) und darunter der Seitentitel. Dadurch hat der Inhalt mehr Höhe.
- Die Seitenleiste lässt sich auf eine **schmale Symbolleiste einklappen**, mit Lucide-Icon je Ebene und Tooltip. So bleibt bei breiten Tabellen mehr Platz. Der Zustand wird je Benutzer gemerkt.
- Favoriten und „zuletzt angesehen“ bleiben unten in der Leiste.

**Für beide Varianten**
- Auf Detailseiten (Haus, Gesellschaft, Kredit, Mieter) erscheinen Brotkrumen auch in „Reiter“.
- Die vorhandene Suche (Strg K) wird zur **Befehlspalette**. Sie findet wie bisher Datensätze, zusätzlich alle Seiten nach Namen (zum Beispiel „Tilgungspläne“ oder „Glossar“). Seitentreffer stehen in einer eigenen Gruppe.
- Unter 1024 px wird die Seitenleiste zu einer Schublade mit Menü-Knopf. Unter 768 px werden die Reiter waagerecht scrollbar und brechen nicht in mehrere Zeilen um.
- Einstellungen → Navigation: Die Texte und die Voreinstellung für den Mandanten werden auf „Reiter“ und „Seitenleiste“ angepasst. Alle Texte, Tests und die Funktionsübersicht (Abschnitt 2.0), in denen noch „klassisch“ steht, werden angepasst, außerdem die Screenshots unter `docs/bilder/navigation/`.

---

## Phase 2: Layout, Hierarchie und Feinschliff

**Startseite (Überblick → Kennzahlen)**
- **Blickfang:** Ganz oben steht eine Reihe mit den vier Kernkennzahlen Verkehrswert, Restschuld mit LTV, JNKM und DSCR. Danach kommen die weiteren Kacheln.
- „Seit deinem letzten Login“ rutscht unter die Kennzahlen. Der Bereich wird kompakter:
  - Jede der vier Spalten zeigt ihre Zahl und höchstens drei Einträge, dazu „alle anzeigen“.
  - Der Bereich lässt sich einklappen, der Zustand wird gemerkt.
- Warnungen und fällige Fristen fasst eine schmale Zeile zusammen, zum Beispiel „2 neue Warnungen · 3 Fristen in 30 Tagen“, mit Sprung zur jeweiligen Liste.

**Kennzahl-Kacheln** (`kennzahl-kacheln.tsx`), in allen Designs
- Jede Kachel hat genau eine große Zahl und höchstens eine Nebenzeile. Alles Weitere (Monatswert, Ist/Soll, Kaufpreis …) wandert in die aufklappbare Herleitung bzw. das ⓘ. Es wird nichts weggelassen, es wird nur umgeordnet.
- Labels stehen in normaler Schreibweise statt in Großbuchstaben, als kleine, mittelgraue Schrift.
- **Betonen durch Zurücknehmen:** Nebentexte werden heller, statt die Hauptzahl lauter zu machen.
- Zahlen haben `font-variant-numeric: tabular-nums`, auch in allen Tabellen. Zahlenspalten sind rechtsbündig.

**Raster und Abstände**
- Es gibt eine feste Abstandsskala: 4, 8, 12, 16, 24, 32, 48, 64 px. Krumme Werte werden auf die Skala gezogen.
- Eng Zusammengehöriges steht dichter beieinander als Getrenntes (Gestalt: Nähe). Zwischen den Abschnitten einer Seite sind 32 bis 48 px Abstand.
- Beschreibungstexte unter Seitentiteln sind höchstens etwa 75 Zeichen breit (`max-w-prose`).

**Schrift**
- Fließtext und Formulare haben 16 px Schriftgröße, Tabellen bleiben bei 14 px.
- Die Zeilenhöhe ist im Fließtext 1,5 und in Überschriften 1,2.
- Es gibt höchstens zwei Schriften je Design, wie bisher.

**Kopfzeile aufräumen**
- „Stand zum“ mit den Schnelldaten, Excel, PDF, „Stichtage und Quellen“ und „Präsentation“ stehen in **einer** Werkzeugleiste, sauber gruppiert:
  - links der Stichtag, mit den Schnelldaten als Segment-Schalter,
  - rechts die Aktionen, wobei Excel und PDF in einem Menü „Exportieren“ zusammengefasst sind.
- „Zwei Stichtage vergleichen“ wandert in dasselbe Stichtag-Menü.

**Farbe und Zustände**
- Je Design gibt es genau **eine** Akzentfarbe für Links, aktive Reiter und Hauptknöpfe. Heute sind Links türkis und Knöpfe dunkelblau. Das wird vereinheitlicht, die Werte kommen in `DESIGN_PALETTE`.
- Rot, Grün und Ocker bleiben ausschließlich Bedeutungsfarben.
- Prüfe alle Text- und Hintergrundkombinationen in allen drei Designs auf mindestens 4,5:1 Kontrast (WCAG AA). Ein kleiner Vitest, der die Paletten in `farben.ts` rechnet, reicht dafür.
- Jedes klickbare Element hat sichtbare Zustände für hover, `focus-visible` (deutlicher Ring), active und disabled. Ganz oben kommt ein Link „Zum Inhalt springen“ dazu.
- Übergänge dauern 150 bis 200 ms und werden mit `prefers-reduced-motion` abgeschaltet.

**Lade-, Leer- und Fehlerzustände**
- `loading.tsx` mit Skelett-Kacheln und -Tabellen für `(app)` und die schweren Seiten (Auswertungen, Liquidität, Kredite).
- Ein gestaltetes `error.tsx` mit „Erneut versuchen“.
- Leere Listen erklären, was fehlt, und verlinken zum Anlegen bzw. Importieren.

**Tabellen auf kleinen Bildschirmen**
- Die Tabellen scrollen waagerecht in ihrem Kasten, die erste Spalte bleibt stehen (sticky).
- Bei 320 px Breite darf die Seite selbst nie waagerecht scrollen.

---

## Phase 3: Diagramme mit vielen Linien lesbar machen

Das Problem: Bei mehreren Linien, zum Beispiel beim Leerstandsverlauf je Hausverwaltung in `src/app/(app)/hausverwaltungen/page.tsx`, ist kaum zu erkennen, welche Linie zu welchem Eintrag gehört. Die Farben passen gut zusammen, liegen aber zu nah beieinander, und es wiederholen sich nach 8 Reihen sogar Farben. Umzubauen ist `Liniendiagramm` in `src/components/diagramme.tsx`. Die Änderungen wirken überall, wo es verwendet wird.

1. **Hervorheben per Legende und Maus.** Die Legende wird interaktiv (Client-Komponente):
   - Fährt man über einen Legendeneintrag oder eine Linie, wird diese Linie dicker (3 px) und nach vorn geholt. Alle anderen werden auf etwa 20 % Deckkraft gedimmt.
   - Ein Klick auf den Legendeneintrag hält die Hervorhebung fest, ein weiterer Klick löst sie.
   - Das funktioniert auch per Tastatur (Tab und Enter).
2. **Direkte Beschriftung.** Am rechten Ende jeder Linie steht ihr Name, gegebenenfalls gekürzt. Überlappende Beschriftungen werden senkrecht auseinandergeschoben. Die Legende bleibt zusätzlich.
3. **Tooltip mit Fadenkreuz.**
   - Fährt man über das Diagramm, erscheint eine senkrechte Linie am nächsten Stichtag.
   - Ein Kasten zeigt alle Reihen an diesem Stichtag, nach Wert sortiert, mit Farbmarke und Wert. „Unbekannt“ steht am Ende.
   - Die Zahlen werden mit denselben Formatierern ausgegeben wie heute.
4. **Unterscheidbare Farben.**
   - Die Diagrammpalette je Design wird auf deutlich unterscheidbare Töne umgestellt, angelehnt an Okabe-Ito bzw. Tableau 10 und an jedes Design angepasst. Benachbarte Farben müssen klar verschieden sein.
   - Zusätzlich bekommt jede Reihe ein eigenes **Punktsymbol** (Kreis, Quadrat, Dreieck, Raute …), damit die Unterscheidung nicht nur an der Farbe hängt.
   - Gestrichelt bleibt für die bisherige Bedeutung reserviert.
5. **Höchstens etwa 6 Linien gleichzeitig.**
   - Sind es mehr Reihen, sind die 5 auffälligsten vorausgewählt. Gemeint sind die mit dem höchsten letzten Wert, bei Leerstand also die schlechtesten.
   - Der Rest wird grau und dünn als Hintergrund gezeichnet.
   - Über „Reihen wählen“ lassen sich andere einblenden.
   - Alternativ gibt es einen Schalter „Einzeln“, der jede Reihe als kleines eigenes Diagramm mit gleicher Achse zeigt (Small Multiples).
6. Titel mit Einheit, Grenzlinien (Covenants), Lücken bei unbekannten Werten und der PDF/Excel-Export bleiben wie heute. Im PDF gibt es keine Interaktion, aber die neuen Farben, Symbole und direkten Beschriftungen.
7. Prüfe alle Verwendungen aus `grep -rl Liniendiagramm src/app` im Browser, besonders Hausverwaltungen, Auswertungen → Verlauf, Liquidität, Szenarien und Gesellschaft → Finanzen. Säulen- und Balkendiagramme bekommen dieselbe Palette und denselben Tooltip.

---

## Phase 4: Login-Seite gestalten

Heute ist `src/app/login/page.tsx` nur ein weißer Kasten in der Mitte. Ziel ist ein erster Eindruck, der zur App passt und Vertrauen schafft, ohne etwas an der Anmeldung zu ändern.

- **Geteiltes Layout** ab 1024 px:
  - **Links, etwa 55 %:** eine Markenfläche in den Farben der Seitenleiste mit einem sanften Verlauf. Darauf liegt eine dezente, selbst gezeichnete SVG-Grafik, zum Beispiel abstrahierte Gebäudesilhouetten oder ein feines Raster mit einer aufsteigenden Kennzahl-Linie.
  - Ebenfalls links: der Name der App, ein Satz zum Zweck („Alle Gesellschaften, Häuser, Mieter und Kredite an einer Stelle, jede Zahl mit Quelle“) und die drei wichtigsten Vorteile aus `docs/funktionsuebersicht.md`, Abschnitt 1, jeweils mit Lucide-Icon.
  - **Rechts:** das Formular, ruhig und großzügig, mit 16 px Schrift.
- **Unter 1024 px** wird die Markenfläche zu einem schmalen Kopfband über dem Formular.
- Es werden keine externen Schriften, Bilder oder CDNs geladen (Datenschutz, CSP). Alles kommt als Inline-SVG und über Systemschriften.
- Verwendet wird die Mandanten-Voreinstellung des Designs (`Design` des Mandanten, sonst Klassisch), damit Login und App zusammenpassen. Gibt es ein Branding-Logo und ist es ohne Anmeldung abrufbar, wird es gezeigt, sonst der App-Name.
- **Formular-Komfort** in `login-formular.tsx`:
  - Fokus direkt im E-Mail-Feld, richtige `autocomplete`-Attribute (`username`, `current-password`).
  - Knopf „Passwort anzeigen“ und ein Hinweis bei aktivierter Feststelltaste.
  - Ladezustand im Anmelde-Knopf, Fehlermeldungen direkt am Feld mit `aria-live`.
  - Die Hinweise zur abgelaufenen Sitzung und zu SSO-Fehlern sowie die SSO-Knöpfe bleiben und bekommen dieselbe Gestaltung.
- **Nicht ändern:** die Anmeldelogik, Argon2, Rate-Limits, Anmeldeprotokoll und Weiterleitungen. Teste den Login mit `admin@cr-demo.local`, einem falschen Passwort und einer abgelaufenen Sitzung (`?sitzung=abgelaufen`).

---

## Was du am Ende lieferst

- Je Phase einen PR mit Screenshots vorher/nachher, dem Ergebnis des Textvergleichs (keine Zahlenabweichung, alle drei Designs, beide Demo-Mandanten) und grünem lint, typecheck, test und build.
- Die aktualisierte `docs/funktionsuebersicht.md` und `docs/Funktionsuebersicht.pdf`.
- Eine kurze Liste, was du bewusst **nicht** umgesetzt hast und warum.
