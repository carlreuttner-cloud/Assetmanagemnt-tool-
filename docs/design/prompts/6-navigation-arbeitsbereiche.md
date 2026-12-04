# Auftrag: Dritte Navigation „Arbeitsbereiche“ mit komplett neuer Einteilung

Du arbeitest im Repository Assetmanagemnt-tool-. Lies zuerst CLAUDE.md, AGENTS.md, die Next.js-Doku unter node_modules/next/dist/docs/ und docs/design/README.md. Alle Projektregeln gelten weiter. Die wichtigsten für diesen Auftrag:

- Oberflächentexte nur über src/i18n. Client-Komponenten importieren @/i18n nicht, Texte kommen als Props.
- Farben nur aus src/lib/farben.ts.
- Design-Änderungen ändern keine Zahlen. Vergleiche den Seitentext der 14 Seiten aus CLAUDE.md für beide Demo-Mandanten vorher und nachher.
- Rechte ändern sich nicht. Jede Seite behält ihren bereich, ihre aktion und die Regeln aus reiterSichtbar (Detail-Reiter, ausgeblendete Reiter, feste Reiter).

Ein Branch, ein PR.

## Ziel

Heute gibt es zwei Navigationsarten, „Reiter“ (NEU) und „Seitenleiste“ (SEITENLEISTE). Beide zeigen dieselbe Einteilung aus SEITEN in src/lib/navigation.ts: 9 Ebenen, die nach Datenarten sortiert sind (Portfolios, Gesellschaften, Häuser, Mieter, Finanzierung, Analyse …).

Es kommt eine dritte Navigationsart „Arbeitsbereiche“ dazu. Sie sortiert dieselben 70 Seiten nach der Arbeit, die man tut, nicht nach der Tabelle, in der die Daten liegen. Dazu werden die wichtigsten Objekte (Haus, Gesellschaft, Kredit) zu Drehscheiben: Von dort erreicht man alles, was zu diesem Objekt gehört.

Die beiden bestehenden Arten bleiben unverändert, auch ihre Einteilung. Der Benutzer wählt zwischen drei Arten; Carl will sie nebeneinander vergleichen.

## Warum so (Grundlage für Entscheidungen im Zweifel)

- Asset Management und Property Management trennen (Immobilienkurse MIT/Wharton/Columbia): Asset Management entscheidet (halten, sanieren, verkaufen, refinanzieren), Property Management verwaltet (vermieten, mahnen, instand halten). Heute liegen beide gemischt in „Häuser“ und „Mieter“.
- Mentales Modell statt Datenbankmodell (Nielsen-Heuristik 2 „Match with the real world“, MIT 6.1040 Concept Design): Wer morgens die App öffnet, fragt „Was muss ich heute tun?“, „Wie steht das Geld?“, „Was mache ich mit Haus X?“, nicht „In welcher Tabelle steht das?“.
- Wiedererkennen statt Erinnern (Heuristik 6): Heute liegt z. B. Budget unter Häuser, Plan-Ist unter Gesellschaften, Liquidität unter Gesellschaften, Gesellschaftskonten unter Finanzierung. Wer etwas zum Geld sucht, muss sich vier Orte merken.
- Höchstens 7 Einträge je Ebene (bestehende Regel der Reiterzeile; Hick'sches Gesetz).
- Navigation sagt: wo bin ich, wohin kann ich, wie komme ich zurück (Columbia COMS 4170, Navigation).

## Die neue Einteilung

Sieben Arbeitsbereiche. In der Spalte „Reiter“ ist ein Sammelreiter mit „:“ markiert; seine Seiten sind die Unterseiten (zweite Zeile, wie heute bei sammel). Die erste Seite eines Reiters ist sein Ziel.

| # | Arbeitsbereich | Frage, die er beantwortet | Reiter (in dieser Reihenfolge) |
|---|---|---|---|
| 1 | Heute | Was muss ich jetzt tun? | Übersicht / · Fristen /fristen · Aufgaben /aufgaben · Posteingang /posteingang · Fehlende Daten /fehlende-daten · Notizen /notizen |
| 2 | Bestand | Was besitze ich, wie hängt es zusammen? | Portfolios /portfolios · Gesellschaften /gesellschaften · Häuser /haeuser · Flächen: Einheiten /einheiten, Gewerbe /gewerbe, Stellplätze /stellplaetze · Mieter /mieter · Partner: Beteiligte /beteiligte, Hausverwaltungen /hausverwaltungen |
| 3 | Vermietung und Betrieb (Property Management) | Läuft der Betrieb? | Leerstände /leerstaende · Rückstände /rueckstaende · Mieterhöhungen: Indexmieten /indexmieten, Serienbriefe /serienbriefe, Mailversand /mailversand · Objektpflege: Instandhaltung /instandhaltung, Energie /energie, Versicherungen /versicherungen · Bewirtschaftung: Budget /budget, Plan-Ist /plan-ist |
| 4 | Finanzierung und Liquidität | Wie steht das Geld, was wird fällig? | Kreditspiegel /kreditspiegel · Kredite /kredite · Zahlungen: Tilgungspläne /tilgungsplaene, Quartalszahlungen /quartalszahlungen, Monatsende /monatsende, Sondertilgungen /sondertilgungen · Liquidität: Liquidität /liquiditaet, Gesellschaftskonten /gesellschaftskonten · Zinsrisiko: Zinsrisiko /zinsrisiko, Zinsanpassungen /zinsanpassungen, Referenzzinsen /gesellschaften/referenzzinsen · Refinanzierung: Refinanzierung /refinanzierung, Bankangebote /kredite/angebote · Sicherheiten: Sicherheiten /sicherheiten, Beleihungsreserve /beleihungsreserve |
| 5 | Werte und Entscheidungen (Asset Management) | Halten, sanieren, verkaufen, kaufen? | Bewertung: Bewertung /bewertung, DCF /dcf, Marktvergleich /marktvergleich · Märkte /maerkte · Investitionen /investitionen · Szenarien: Szenarien /szenarien, KI-Vorschlag /ki-vorschlag · Ankauf und Exit: Ankauf /ankauf, Exit /exit · Renditen: Renditen /renditen, Auswertungen /auswertungen, Stichtagsvergleich /stichtagsvergleich |
| 6 | Investoren und Berichte | Was sage ich Investoren und Banken? | Investoren /investoren · Kapital: Kapitalkonten /kapitalkonten, Kapitalabrufe /kapitalabrufe, Ausschüttungen /ausschuettungen · Berichte /berichte (Unterseite Vorlagen) · Investorenportal /portal · Datenraum: Datenraum /datenraum, Transaktionen /transaktionen |
| 7 | Daten und Verwaltung | Werkzeuge | Dokumente: Dokumente /dokumente, Archiv /archiv · Import /import · KI: KI-Assistent /ki-assistent, KI-Fragen /ki-fragen · Hilfe: Hilfe /hilfe, Glossar /glossar · Rechte /rechte · Änderungen /aenderungen · Einstellungen /einstellungen (mit den heutigen Unterseiten) |

Wichtige Verschiebungen gegenüber heute (bitte im PR-Text als Tabelle „vorher → nachher“ aufführen):

- Posteingang und Fehlende Daten wandern von „Dokumente“ nach Heute, weil sie Arbeitslisten sind.
- Kapitalkonten, Kapitalabrufe, Ausschüttungen wandern von „Gesellschaften“ zu Investoren, weil sie das Verhältnis zum Investor beschreiben.
- Plan-Ist und Budget kommen zusammen nach Betrieb › Bewirtschaftung; Liquidität und Gesellschaftskonten zusammen nach Finanzierung › Liquidität.
- Bewertung, DCF, Exit, Ankauf, Investitionen verlassen „Häuser“ und bilden mit Szenarien und Renditen den Bereich Entscheidungen.
- Gewerbe und Stellplätze gehören zu Bestand › Flächen (es sind Flächen, keine Vorgänge).
- Kreditspiegel ist der Einstieg in Finanzierung (Überblick zuerst, dann Einzelkredite).

Jede der 70 Seiten aus SEITEN kommt genau einmal vor. Adressen ändern sich nicht.

## Wer auf wen zugreift: Objekt-Drehscheiben

Heute führen Seiten meist „nach oben“ in Listen. In „Arbeitsbereiche“ gilt zusätzlich: Jedes Hauptobjekt ist eine Drehscheibe mit einer eigenen Objektreiterzeile.

Objektreiterzeile (nur in der Navigationsart „Arbeitsbereiche“, auf den Detailseiten unter dem Titel):

- Haus (/haeuser/[id] und seine Unterseiten): Steckbrief · Einheiten und Mieter (#einheiten) · Ertrag (#ertrag) · Wert (#wertentwicklung, Gutachten /haeuser/[id]/gutachten) · Finanzierung (#kredite) · Instandhaltung (/instandhaltung/[id]) · Energie (/energie/[id]) · Dokumente (/dokumente/[bezug]/[id] für Häuser) · Auswertung (/auswertungen?h=) · Exit (/exit?h=).
- Gesellschaft (/gesellschaften/[id]): Übersicht · Häuser · Kredite · Finanzen (/finanzen) · Gesellschafter · Gebühren · Waterfall · Dokumente.
- Kredit (/gesellschaften/kredite/[id]): Vertrag · Tilgungsplan · Sicherheiten · Zinsbindung/Zinsrisiko · Refinanzierung, soweit dafür heute Ziele existieren.

Regeln dafür:

- Nur vorhandene Ziele verwenden: Anker auf der Detailseite, eigene Unterseiten oder Listen mit einem Filter-Parameter, den die Seite heute schon auswertet (z. B. ?h= bei Investitionen, Exit, Auswertungen). Prüfe jede Seite. Wo kein Filter existiert, keinen bauen; den Eintrag weglassen und im PR unter „Folgearbeit“ auflisten.
- Einträge ohne Recht entfallen (gleiche Prüfung wie in der Navigation).
- Die Zeile ist eine nav mit aria-label und aria-current, optisch wie die Unterseiten-Pillen der Reiterzeile.
- Die Objektreiter werden einmal in einer Datei beschrieben (z. B. src/lib/objekt-drehscheiben.ts), nicht auf jeder Seite von Hand.

Rückweg: Brotkrumen folgen in „Arbeitsbereiche“ der Besitzkette, wo sie bekannt ist: Bestand › Gesellschaft X › Haus Y › Einheit Z. Nutze dafür das vorhandene zurueck der Seiten; keine neuen Datenbankabfragen nur für Brotkrumen.

## So sieht die Leiste aus

Links eine Leiste (ab 1024 px), deutlich anders als die beiden bestehenden:

1. Oben „Im Blick“: das zuletzt geöffnete Haus oder die zuletzt geöffnete Gesellschaft (aus „zuletzt angesehen“) mit Namen und den Objektreitern als kurze Liste. Darunter bis zu fünf Favoriten-Objekte (aus den vorhandenen Lesezeichen). Leer, wenn nichts da ist; dann ein kurzer Hinweistext aus i18n.
2. Darunter die sieben Arbeitsbereiche mit Symbol und Namen. Nur der aktive Bereich ist aufgeklappt und zeigt seine Reiter (Akkordeon, immer nur einer offen). Klick auf einen anderen Bereich öffnet dessen erste Seite.
3. Unten: Suche (Befehlspalette), Benutzer-Menü mit dem Schalter der Navigationsart.

Oben im Inhalt steht wie in „Reiter“ die Reiterzeile des aktiven Bereichs mit den Unterseiten-Pillen für Sammelreiter, links davon der Name des Arbeitsbereichs als kleine Überschrift.

Symbole (lucide, wie die vorhandenen): Heute Sun oder Inbox, Bestand Building2, Betrieb Wrench, Finanzierung Landmark, Entscheidungen Scale, Investoren Handshake, Daten und Verwaltung Settings. Wähle bei Bedarf passendere, aber einheitlich.

Die Leiste lässt sich wie die Seitenleiste auf Symbole einklappen (eigener Cookie, Standard: ausgeklappt). Unter 1024 px: Menü-Knopf und Schublade wie bei den anderen Arten, mit „Im Blick“ oben.

Tastatur, Fokus, aria-current, prefers-reduced-motion und Dunkelmodus wie bei den bestehenden Leisten.

## Technik

- Prisma: enum Navigationsart bekommt ARBEITSBEREICHE. Migration anlegen. Bestehende Werte bleiben, Standard bleibt NEU.
- src/lib/navigation.ts:
  - NAVIGATIONSARTEN um "ARBEITSBEREICHE" erweitern; wirksameNavigation funktioniert dann von selbst.
  - Die heutige Einteilung (ebene, sammel in SEITEN) nicht anfassen. Die neue Einteilung ist eine zweite Zuordnung nach Pfad, z. B. `ARBEITSBEREICHE: Array<{ schluessel; reiter: Array<{ schluessel; sammel?; pfade: string[] }> }>`.
  - ebenenNavigation so verallgemeinern, dass sie eine Einteilung als Parameter nimmt (Standard: die heutige). Rechte, auch, unterseiten und aktion kommen weiter aus dem SEITEN-Eintrag des Pfads. erlaubteEbenen bekommt die Navigationsart und liefert die passende Einteilung.
  - aktiveEbene, Brotkrumen, Befehlspalette und Flyout arbeiten unverändert auf dem Ergebnis.
  - Die Rechteverwaltung (seitenJeEbene) bleibt bei der heutigen Einteilung, damit Admins nichts umlernen müssen.
- i18n: neue Gruppen navigationArbeitsbereiche (sieben Namen) und Texte für neue Sammelreiter (Flächen, Partner, Objektpflege, Bewirtschaftung, Liquidität, Kapital, Renditen, Dokumente, KI …), Objektreiter, „Im Blick“ und den dritten Schalterwert. Vorhandene Schlüssel wiederverwenden, wo der Text passt.
- Schalter: NavigationSchalter, die Aktion navigationWaehlen, src/lib/daten/navigationswahl.ts und die Mandanten-Voreinstellung in /einstellungen kennen drei Werte.
- Layout: src/app/(app)/layout.tsx wählt je Art die Leiste. Neue Client-Komponente z. B. src/components/arbeitsbereiche-leiste.tsx; baue auf Leiste, EbenenReiterzeile, Tooltip und den Lesezeichen auf, statt sie zu kopieren.
- Tests (Vitest):
  - Jeder Pfad aus SEITEN steht in der neuen Einteilung genau einmal; keine fremden Pfade.
  - Kein Bereich hat mehr als 7 Reiter.
  - Für jede Rolle bzw. Vorlage (ADMIN, MITARBEITER, HAUSVERWALTUNG, INVESTOR, BANK) ist die Menge der sichtbaren Seiten in allen drei Arten gleich. Nur die Anordnung unterscheidet sich.
  - aktiveEbene findet für Detailpfade (z. B. /haeuser/abc, /gesellschaften/kredite/xyz) den richtigen Bereich.
  - Objektreiter zeigen nur erlaubte Ziele.
  - Bestehende Navigationstests und test/zugriff-abdeckung.test.ts bleiben grün.

## Prüfen und abgeben

- Im Browser mit dem Demo-Mandanten, in allen drei Designs (Klassisch, Modern, Warm), hell und dunkel, bei 1440 px, 1024 px und 390 px:
  - Jede der 70 Seiten ist in „Arbeitsbereiche“ erreichbar.
  - Haus öffnen → „Im Blick“ zeigt es → über die Objektreiter zu Energie, Dokumente, Exit und zurück.
  - Umschalten zwischen allen drei Navigationsarten funktioniert, die gewählte Art bleibt nach Neuladen.
  - Bedienung nur mit Tastatur.
  - Benutzer mit eingeschränkten Rechten (HAUSVERWALTUNG, INVESTOR) testen: nur seine Seiten erscheinen, leere Bereiche entfallen.
- Screenshots: Leiste mit „Heute“ aktiv, Haus-Steckbrief mit Objektreitern und „Im Blick“, mobile Schublade.
- Danach der Textvergleich (keine Zahlenabweichung), dann npm run lint, npm run typecheck, npm test und npm run build.
- Lege diesen Auftrag als docs/design/prompts/6-navigation-arbeitsbereiche.md ab und ergänze docs/design/README.md.
