# Immobilien-Portfolio

## Codespace in 2 Schritten

Mit GitHub Codespaces läuft die App mit allen Demo-Daten in einem Browser-Tab, ohne Docker oder sonst etwas auf dem eigenen Computer.

1. **Codespace erstellen und warten:** <https://codespaces.new/carlreuttner-cloud/Assetmanagemnt-tool-> öffnen, **Create codespace** klicken, etwa 5 bis 10 Minuten warten. Die App öffnet sich in einem neuen Tab. Anmelden mit **admin@cr-demo.local** und dem Passwort, das unten im Terminal unter „Passwort:“ steht.
2. **Bei Updates:** im Terminal `bash .devcontainer/aktualisieren.sh`.

Sonst nichts. Beim nächsten Öffnen des Codespace startet die App von selbst, die Daten bleiben erhalten.

<details>
<summary>Was dabei passiert, und Hilfe bei Problemen</summary>

- **Erstellen:** legt eine `.env` mit zufälligen Passwörtern an, installiert die Pakete, erzeugt den Prisma-Client, spielt die Migrationen ein, lädt die Demo-Daten (inkl. „CR Demo Immobilien GmbH“) nur bei leerer Datenbank, baut die App und startet sie.
- **Jeder Start:** die App startet im Hintergrund auf `0.0.0.0:3000`; der Codespace gilt erst als bereit, wenn `/api/gesund` antwortet (App läuft und erreicht die Datenbank). Erst dann wird Port 3000 geöffnet.
- **Update** (`aktualisieren.sh`): `git pull`, Pakete nur bei geänderter `package-lock.json`, `prisma generate`, `prisma migrate deploy`, Build, Neustart, Warten auf `/api/gesund`, Anzeige von Adresse und Zugangsdaten. Die laufende App liegt als Kopie außerhalb des Arbeitsordners (`~/.immo-app`). Schlägt ein Schritt fehl, läuft deshalb die bisherige Version weiter, und das Skript sagt, woran es lag. Einschränkung: Migrationen werden vor dem Build eingespielt und nicht zurückgenommen.
- **Demo-Daten neu laden:** `bash .devcontainer/demo-neu.sh` (löscht alle Daten im Codespace, fragt vorher nach). Nur CR Demo neu: `npm run db:seed:cr`.
- **Kein Tab geöffnet:** unten im Reiter **Ports** bei Port 3000 auf die Weltkugel klicken. Der Port ist privat, also nur mit deinem GitHub-Konto erreichbar. Fehlt der Port dort, **Port hinzufügen** → `3000`.
- **HTTP 502 im Browser, obwohl die App läuft:** im Reiter **Ports** Port 3000 mit Rechtsklick entfernen und über **Port hinzufügen** → `3000` neu anlegen. Der Port wird deshalb nicht mehr fest vorab weitergeleitet, sondern erst, wenn die App läuft (wirkt bei neu erstellten Codespaces).
- **App neu starten:** `bash .devcontainer/starten.sh`. Protokoll: `tail -f /tmp/app.log`. Nur bauen: `bash .devcontainer/bauen.sh` (macht dieselben Vorbereitungen wie das Update, ohne `git pull`).
- **Anmeldung über `*.app.github.dev`:** der Build erlaubt Server-Aktionen von der Codespace-Adresse (`CODESPACES` und `ERLAUBTE_URSPRUENGE` in `bauen.sh`, siehe `next.config.ts`). Deshalb immer über `bauen.sh` bauen, nie mit `npm run build` direkt.
- **Kosten:** Codespaces kosten nach dem Freikontingent von GitHub Geld je Stunde. Nach der Arbeit den Codespace unter <https://github.com/codespaces> stoppen (stoppt nach 30 Minuten ohne Nutzung auch von selbst).
- Eine feste Webadresse mit Passwortschutz auf einem eigenen Server beschreibt [docs/hosting.md](docs/hosting.md).

</details>

## Überblick

Web-App zur Verwaltung und Analyse eines Immobilienportfolios: Gesellschaften, Häuser, Einheiten, Mieter, Kredite. Mandantenfähig, damit sie später an andere Firmen verkauft werden kann.

**Stand:** Phase 0 (Grundgerüst), Phase 1 (Gesellschaften und Kredite), Phase 2 (Häuser), Phase 3 (Mieter), Phase 4 (Import), Phase 5 (Übersicht), Phase 6 (Szenarien), Phase 7 (Nachvollziehbarkeit und belegte Salden), Phase 8 (Covenant-Headroom und Ausschüttungssperren) Phase 9 (Gutachtenhistorie) Phase 10 (Finanzen der Gesellschaften) Phase 11 (Dokumenten-Checkliste), Phase 12 (Verkaufs-Waterfall) Phase 13 (KI-Analyse) Phase 14 (Navigation und Portfolios) Phase 15 (globale Suche, Quellen-Schalter) Phase 16 (Fristen, Favoriten, zuletzt angesehen) und Phase 17 (Export) sind fertig; die weiteren Fachseiten folgen laut [Roadmap](ROADMAP.md).

## Auswertungen, One-Pager und Präsentation

- **Auswertungen** (`/auswertungen`, Gruppe Überblick): Verlauf (LTV, DSCR, Restschuld, Verkehrswert, JNKM Soll/Ist, Leerstand mit Covenant-Grenzlinie), Karte aller Häuser (Farbe = Status), Ampel-Matrix je Gesellschaft (kritisch zuerst), Brücke von der möglichen Miete zum Cashflow, Fälligkeiten und Zins-Sensitivität (+1/+2/+3 Prozentpunkte), Verteilungen und Klumpenrisiko, Vergleich zweier Gesellschaften oder Häuser. Filter nach Portfolio, Gesellschaft und Haus. Rechenkern: `src/lib/auswertung.ts`, Daten: `src/lib/daten/auswertung.ts`.
- **One-Pager als PDF** je Haus und je Gesellschaft (Knopf auf der Detailseite, `/api/onepager/haus|gesellschaft/<id>`).
- **„Seit deinem letzten Login“** auf der Startseite: neue Importe, geänderte Kennzahlen, neue Warnungen, fällige Fristen. Bezug ist die letzte Anmeldung an einem früheren Tag.
- **Präsentationsmodus** (Knopf „Präsentation“ oben rechts, beenden mit Esc): große Darstellung ohne Seitenleiste und ohne Bearbeiten-Elemente.

## Stichtags-Ansicht „Stand zum“

- Oben in jeder Ansicht steht **„Stand zum“** (Standard heute) mit Schnellwahl für das letzte Monats-, Quartals- und Jahresende. Ein früherer Tag gilt für alle Ansichten, Kennzahlen, Diagramme und Exporte, bis „Heute“ gewählt wird (Cookie `stand_zum`, endet mit der Abmeldung).
- Gezeigt wird je Wert der **letzte bis zum Stichtag gültige Stand**. Fehlt er, steht dort „unbekannt“, nie der heutige Wert. Ein Balken „Ansicht zum …“ macht den Modus sichtbar, **nichts ist änderbar** (alle Rechte nur lesend, wie bei „Ansicht als“).
- **Technik:** `kontext.db` filtert in dieser Ansicht alle Modelle mit Wertdatum (`STAND_MODELLE` in `src/lib/db/stand.ts`), auch als mitgeladene Liste. Seiten nehmen den Stichtag aus `ansichtStichtag(kontext)` statt `heute()`. Die Relationsliste `src/lib/db/relationen.ts` wird mit `node scripts/relationen-erzeugen.mjs` aus dem Schema erzeugt (ein Test prüft, dass sie aktuell ist).
- **Mieten** kommen in der Vergangenheit aus der letzten vollständigen Mieterliste bis zum Stichtag (`ladeMietenZum`); ohne Liste ist die Miete „unbekannt“ (Lücke `miete`). Mietrückstände sind in der Vergangenheit „unbekannt“.
- **Stichtage vergleichen** (`/stichtagsvergleich`): zwei Stichtage nebeneinander mit Differenz, gesamt und je Gesellschaft.
- **Grenzen:** Stammdaten (Flächen, Vertragsdaten, Zinssatz), Dokumente, Aufgaben, Notizen und eingefrorene Berichte zeigen ihren letzten Stand; Mieter- und Vertragslisten zeigen die Vertragsmieten.

## Technik

| Bereich | Wahl |
|---|---|
| Oberfläche und Server | Next.js 16 (App Router), TypeScript, React 19 |
| Gestaltung | Tailwind CSS 4 |
| Datenbank | PostgreSQL 16 mit Prisma 7 |
| Anmeldung | Auth.js (next-auth v5), E-Mail und Passwort, Passwörter mit Argon2id |
| Beträge | `Decimal` in Datenbank und Code (decimal.js), nie Gleitkommazahlen |
| Betrieb | Docker Compose, lokal und später auf einem Server in Deutschland |

## Schnellstart mit Docker

Voraussetzung: [Docker Desktop](https://www.docker.com/products/docker-desktop/) (oder Docker Engine mit Compose).

```bash
cp .env.example .env            # dann alle Platzhalter "bitte-ersetzen" ersetzen
docker compose up --build -d    # startet Datenbank, spielt Migrationen ein, startet die App
docker compose run --rm migrate npm run db:seed   # Testdaten anlegen (löscht alle Daten!)
docker compose run --rm migrate npm run db:seed:cr   # nur den Mandanten „CR Demo Immobilien GmbH“ neu anlegen, alles andere bleibt
```

Danach die App unter <http://localhost:3000> öffnen.

- Texterkennung (poppler, tesseract Deutsch/Englisch) ist in beiden Images enthalten; der Seed meldet
  „Testdokumente: 3 (davon 3 mit erkanntem Text)“ und legt die Dateien im Volume `uploads` der App ab.
- KI (optional): Schlüssel in der `.env` bei `ANTHROPIC_API_KEY` eintragen, dann `docker compose up -d`.
  Ohne Schlüssel läuft alles andere normal; die KI-Seiten zeigen einen Hinweis.
- Nach einem neuen Seed ist die alte Anmeldung ungültig; die App leitet dann zur Anmeldung weiter.

Stoppen mit `docker compose down`. Die Daten bleiben im Docker-Volume erhalten; `docker compose down -v` löscht auch sie.

## Entwicklung ohne App-Container

Schneller für die tägliche Arbeit, weil Änderungen sofort sichtbar sind. Voraussetzung: Node.js 22.
Für die Texterkennung von Dokumenten (Volltextsuche, eingescannte PDFs) zusätzlich poppler und
tesseract mit deutschen Sprachdaten, z. B. auf dem Mac `brew install poppler tesseract tesseract-lang`,
unter Debian/Ubuntu `apt install poppler-utils tesseract-ocr tesseract-ocr-deu`. Ohne sie werden
Dokumente gespeichert, sind aber nicht durchsuchbar (die Ansicht sagt das). Im Docker-Image ist beides enthalten.

```bash
cp .env.example .env            # alle Platzhalter ersetzen (AUTH_SECRET z. B. mit: openssl rand -base64 32)
docker compose up -d db         # nur die Datenbank starten
npm install                     # erzeugt auch den Prisma-Client
npm run db:deploy               # Migrationen einspielen
npm run db:seed                 # Testdaten anlegen
npm run dev                     # http://localhost:3000
```

## Testzugänge (nur lokal)

Passwort für alle: der Wert von `SEED_PASSWORT` aus deiner `.env`.

| E-Mail | Rolle | Sieht |
|---|---|---|
| admin@demo.local | Admin | alles; gehört zusätzlich zu den Mandanten „CR Demo Immobilien GmbH“ und „Zweite Kunde AG“ (Wechsel unten in der Seitenleiste; nach der Anmeldung zuerst „Demo Immobilien GmbH“) |
| mitarbeiter@demo.local | Mitarbeiter | alles außer Benutzerverwaltung |
| hausverwaltung@demo.local | Hausverwaltung | nur Import, nur für die Häuser Lindenhofstraße 12 (Berlin) und Rheinuferweg 18 (Köln) |
| investor@demo.local | Investor (Gruppe „Investoren“) | nur lesen, alles der „Lindenhof Wohnen GmbH & Co. KG“ einschließlich Einheiten und Mieter |
| partner@demo.local | Investor (Gruppe „Investoren Lindenhof (eingeschränkt)“ + Sonderfreigabe) | nur Kennzahlen und Kredite der „Lindenhof Wohnen GmbH & Co. KG“, keine Einheiten und Mieter; zusätzlich Jahresabschlüsse und die „Rheinblick Immobilien GmbH“ |
| bank@demo.local | Extern (Gruppe „Bank Testbank Nord“) | nur „Elbufer Grundbesitz GmbH & Co. KG“: Kennzahlen, Kredite, bankrelevante Dokumente |
| admin@cr-demo.local | Admin | nur Mandant „CR Demo Immobilien GmbH“: großer Demo-Datensatz, siehe unten |
| gutachter@cr-demo.local | Extern (Gruppe „Gutachter Nord“) | CR Demo: sieht alle Häuser, Bewertungen nur für die Häuser der Hausverwaltung Nordhaus |
| sued@cr-demo.local | Extern (Gruppe „Süd Hausverwaltung“) | CR Demo: nur die Häuser, die die Süd Hausverwaltung betreut |

### Demo-Mandant „CR Demo Immobilien GmbH“

Großer, frei erfundener Datensatz (Generator `prisma/testdaten/cr-demo.ts`, Historie und Dokumente in `cr-demo-historie.ts`, reproduzierbar). Neu anlegen ohne die anderen Mandanten anzufassen: `npm run db:seed:cr` (Docker: `docker compose run --rm migrate npm run db:seed:cr`); `npm run db:seed` legt ihn ebenfalls mit an. In der App setzt ein Admin denselben Stand mit Verwaltung → Benutzer und Rechte → „Demo zurücksetzen“ wieder her: nur für Mandanten mit dem Kennzeichen `Mandant.istDemo` (der Server lehnt alle anderen ab), nur nach Eintippen des Mandantennamens, nur dieser eine Mandant (`src/lib/demo/zuruecksetzen.ts`); Mitgliedschaften behalten ihre IDs, daher bleiben alle angemeldet, und der Vorgang steht im Änderungsprotokoll.

- 2 Portfolios, 45 Gesellschaften, 69 Häuser, 1.200 Einheiten, 76 Kredite mit monatlichen Buchungen seit Auszahlung, 51 Investoren
- Haltedauer meist 5 bis 8 Jahre, 4 Häuser in den letzten 2 Jahren gekauft (kürzere Historie, gilt nicht als Lücke)
- Leerstand nach Fläche insgesamt ca. 4,4 %, verteilt auf rund 37 Häuser (meist einzelne Wohnungen), dazu der Leerstandsfall
- Immer vorhanden: monatliche Mieterlisten seit Ankauf, ursprüngliche Kreditverträge mit Tilgungsplan, Gesellschafteranteile mit Gewinnverteilung und Kapitalkonten, Kontostände, Geschäftsjahre, Datenraum
- Vorführreif (`cr-demo-ergaenzung.ts`, `cr-demo-berichte.ts`): Marktdaten und Vergleichsflächen je Stadt, Sicherheiten, Zinssicherungen, Covenants mit Testterminen, Sondertilgungsrechte, Bankangebote, Kapitalabrufe, Ausschüttungen, Gebühren und Waterfall-Verträge, Plan/Ist, Budgets, Maßnahmen, Energie, Instandhaltung, Indexmieten, Aufgaben, Quartalsberichte (einer freigegeben), Rechtegruppen, Archiv
- Lücken nur bei 5 von 69 Häusern (ca. 7 %): ein Haus ohne Gutachten, neuer Tilgungsplan zum zweiten Kreditvertrag fehlt noch, Jahresabschluss 2025 nur als Entwurf, Kreditbuchungen ab 09/2026 fehlen, Energieausweis fehlt, Versicherungsnachweis veraltet; sichtbar als „unbekannt“ mit Hinweis und unter „Fehlende Daten“. Gesellschaft, Portfolio und Gesamt zeigen trotzdem Werte mit dem Hinweis, welche Häuser fehlen
- 8 schwache Gesellschaften (je 4 in Portfolio 1 und 2: DSCR, LTV, Leerstand, Zinsbindung, Rückstand, Liquidität, sinkende Ist-Miete, Zinsrisiko), in der Gesellschaftsübersicht mit Status „kritisch“ zuerst
- Datenraum mit über 1.400 PDF-Dokumenten, jede Seite als DEMO gekennzeichnet
- Testdateien für den KI-Import (nicht im Seed): `testdaten/ki-import/`

Die Gesellschaftsübersicht (auch je Portfolio) zeigt einen Status je Gesellschaft aus den Warnungen: kritisch (mindestens eine dringende Warnung), beobachten (nur Hinweise), unauffällig. Sie ist nach Status sortiert, kritisch zuerst; ein Klick auf eine Spalte sortiert wie gewohnt.

Große Listen (Mieter, Einheiten, Gewerbe, Stellplätze, Investoren) zeigen 100 Einträge je Seite mit Seitennavigation; die Sortierung per Spaltenklick gilt dann über alle Seiten (src/lib/seiten.ts).

Anfragen an Hausverwaltungen (Mieterhöhung prüfen, Mietrückstand klären) entstehen als Entwurf je Hausverwaltung unter „Mieter → Anfragen an Hausverwaltungen“ und gehen nur auf Klick „Senden“ hinaus, nie an Investoren. Lokal fängt das Testpostfach Mailpit alle Mails ab: http://localhost:8025. Echter Versand: `MAIL_VERSAND_*` in der `.env` (siehe `.env.example`).

Rechte stellt der Admin unter „Verwaltung → Benutzer und Rechte“ ein; dort gibt es auch „Ansicht als …“.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver |
| `npm run build` / `npm start` | Produktions-Build und -Start |
| `npm test` | Tests (die Mandanten-Tests laufen nur, wenn `DATABASE_URL` erreichbar ist) |
| `npm run lint` / `npm run typecheck` | Code- und Typprüfung |
| `npm run db:migrate -- --name <name>` | Nach Schemaänderung eine neue Migration erzeugen |
| `npm run db:deploy` | Migrationen einspielen (Produktion, CI) |
| `npm run db:seed` | Testdaten neu anlegen (löscht alles; in Produktion gesperrt) |
| `npm run db:seed:cr` | nur den Demo-Mandanten „CR Demo Immobilien GmbH“ neu anlegen (andere Mandanten bleiben unverändert) |
| `npm run testdaten:ki-import` | Testdateien unter `testdaten/ki-import/` neu schreiben |
| `npm run testdaten:csv` | Beispiel-CSVs unter `testdaten/` neu schreiben (nach Änderungen am Generator) |
| `npm run db:studio` | Datenbank im Browser ansehen |
| `npm run sicherheit:pruefen` | Automatische Sicherheitsprüfungen (Abhängigkeiten, Geheimnisse, Kopfzeilen), Ergebnis in `docs/sicherheit/pruefprotokoll.md` |
| `npm run admin:anlegen` | Ersten Mandanten mit Administrator im Produktionsbetrieb anlegen (siehe `docs/betrieb/server-einrichten.md`) |

## Aufbau

```
prisma/
  schema.prisma          Datenmodell (mit Kommentaren)
  migrations/            Datenbank-Migrationen
  seed.ts                Testdaten (Demo-Benutzer und Testportfolio)
  testdaten/             Generator für das Testportfolio, Testdokumente (dateien/*.pdf, als TESTDOKUMENT gekennzeichnet)
src/
  auth.ts                Anmeldung (Auth.js)
  app/
    login/               Anmeldeseite
    (app)/               alle Seiten hinter dem Login, mit Seitenleiste
    aktionen.ts          Anmelden, Abmelden, Mandant wechseln
  lib/
    auth/kontext.ts      getKontext(): Benutzer, aktiver Mandant, Rolle, Datenbankzugriff
    auth/rechte.ts       Was jede Rolle darf
    auth/sichtbarkeit.ts Welche Häuser/Gesellschaften eingeschränkte Rollen sehen
    db/mandant.ts        Mandantenfilter und Änderungsprotokoll
    db/transaktion.ts    „Alles oder nichts“ für Importe (Transaktion je Aufruf)
    geld.ts              Rechnen, Einlesen und Formatieren von Beträgen
    datum.ts             Kalenderdaten als "JJJJ-MM-TT", Monatsrechnung, Formatierung
    kredit.ts            Restschuld, Zinssatz (mit Cap/Swap), Kapitaldienst, Zinsbindung, Tilgungspläne, Covenants
    bewertung.ts         Bewertung je Haus und Portfolio: letztes Gutachten, Vorgutachten, Boden-/Gebäudewert, Jahresverlauf
    kapitalkonto.ts      Kapitalkonten der Gesellschafter: Einlagen, Rückzahlungen, Ausschüttungen, Saldo, Jahresverlauf
    exit.ts              Exit-Kalkulation je Haus: Preisvorschläge, Kreditablöse zum Verkaufsdatum, Kosten, Erlös
    ki-vorschlag.ts      KI-Vorschläge für Szenario und Exit: Datenpaket aus der Haus-Historie, Prüfung der Antwort
    liquiditaet.ts       Liquiditätsplanung je Gesellschaft: 12 Monate aus Mieten, Kapitaldienst, Investitionen und Planpositionen, Engpass-Warnung
    massnahme.ts         Investitionsmaßnahmen: Budget, Ist-Kosten, Abweichung, Rendite und Amortisation aus Mehrmiete
    kennzahlen.ts        Kennzahlen je Haus, Gesellschaft und Portfolio (LTV, DSCR, Leerstand, Rendite)
    daten/portfolio.ts   lädt die Rechengrundlage für den sichtbaren Ausschnitt des Mandanten
    format.ts            Anzeigeformate (Beträge, Prozent, Fläche, Datum) je Mandant
    formular.ts          Formularfelder in Server-Aktionen einlesen, Fehlermeldungen
    szenario.ts          Was-wäre-wenn-Vorschau über mehrere Jahre (Zinsen, Mieten, Leerstand, Verkauf)
    warnungen.ts         Warnungen der Übersicht (Zinsbindung, Covenants, Rückstände, Leerstand) mit Schwellen
    mietverhaeltnis.ts   Status, Monate seit Mieterhöhung, Überschneidungsprüfung
    dateispeicher.ts     Fotos und Dokumente im UPLOAD_DIR je Mandant, Typprüfung am Dateiinhalt
    dokument-text.ts     Text je Seite aus PDFs (Textebene, sonst Texterkennung mit tesseract)
    dokument-vorschlag.ts Kategorie, Jahr/Datum, Zuordnung und einheitlicher Name beim Dokument-Upload
    import/              CSV lesen (Zeichensatz, Trennzeichen, Zahlen, Daten), Bank-CSVs, Mieterlisten-Abgleich
    navigation.ts        Einträge der Seitenleiste
  i18n/                  Oberflächentexte (vorerst nur Deutsch)
test/                    Tests
testdaten/               Beispiel-CSVs (Kreditbuchungen in 3 Bankformaten) und Übersichten, siehe testdaten/README.md
```

## Drei Grundregeln für alle Ansichten

Gelten für alle bestehenden und künftigen Ansichten (auch in `CLAUDE.md`).

**1. Berechnen statt eingeben.** Mit so wenig Daten wie möglich so viel Information wie möglich zeigen.
- Gespeichert werden nur Ausgangsdaten (Buchungen, Kreditvertrag, Mieterliste, Gutachtenwert, Kaufpreis …). Alles, was sich daraus berechnen lässt (LTV, DSCR, ICR, Debt Yield, Restschuld, Jahresmieten, Leerstandsquote, Renditen, Eigenkapital, NAV, IRR, Headroom, Beleihungsreserve …), rechnet der Code und es gibt dafür kein Eingabefeld.
- Steht eine berechenbare Zahl zusätzlich in einem Dokument (z. B. LTV laut Bank, Jahresergebnis laut Abschluss, Rate laut Vertrag, Ertragswert laut Gutachten), wird sie getrennt als „laut Quelle“ gespeichert und mit dem eigenen Ergebnis verglichen; bei Abweichung erscheint ein Hinweis.
- Fehlt eine Ausgangszahl, zeigt die Kennzahl „unbekannt“ und nennt die fehlende Angabe (z. B. „LTV unbekannt (Verkehrswert fehlt)“), mit Link zum Nachtragen (`nachtragen` an `Kennzahl` in `src/components/herleitung.tsx`).
- Jede berechnete Zahl zeigt per ⓘ Formel, verwendete Werte, Quellen und Stichtage.
- „So bekommst du diese Zahl“: Wo ein Ausgangswert fehlt, nennt das ⓘ die besten Quelldokumente, wer sie meist hat und welche Kennzahlen ohne den Wert unbekannt bleiben, mit den Knöpfen „Dokument hochladen“ (die KI liest genau diesen Wert mit Seite und Zitat aus, `src/lib/zahlauslese.ts`; gespeichert wird erst nach „Übernehmen“) und „Selbst eingeben“ (Quelle „Eingabe am … durch …“). Seite `/datenhilfe/[feld]/[id]`. Die Zuordnung steht zentral in `DATENHILFE` (`src/lib/datenhilfe.ts`): neue Felder nur dort eintragen (Dokumente, Inhaber, Ablage, Gewicht) und in der Ansicht `hilfe={{ feld, id }}` an `Unbekannt` bzw. `hilfeIds` an `Kennzahl` übergeben.
- Übersicht „Fehlende Daten“ (`/fehlende-daten`, Überblick): alle fehlenden Ausgangswerte je Gesellschaft und Haus nach Wichtigkeit (Gewicht und blockierte Kennzahlen aus `DATENHILFE`, Regeln in `src/lib/fehlende-daten.ts`), mit Hinweis auf Haus- und Gesellschaftsseiten.
- Berichte auf Knopfdruck (`/berichte`): Bankbericht je Gesellschaft oder Kredit zu einem frei gewählten Stichtag. Der Bericht wird beim Erstellen gerechnet (`src/lib/bankbericht.ts`, Rahmen `src/lib/bericht.ts`) und als `Bericht` eingefroren archiviert (Ersteller, Datum, Status). Vorschau mit Inhaltsverzeichnis, markierten Prüfstellen, Datenlücken und Quellen; Export als PDF (Deckblatt mit Branding, Inhaltsverzeichnis) und Excel (Blatt je Abschnitt, echte Zahlen) unter `/api/berichte/[id]/pdf|excel` erst nach Vier-Augen-Freigabe. Investoren sehen nur freigegebene Berichte ihrer Gesellschaften.
- Prüfungsunterlagen für den Wirtschaftsprüfer (`/berichte`, je Gesellschaft und Geschäftsjahr, `src/lib/pruefungsunterlagen.ts`): Darlehensspiegel mit Abstimmung (Anfangsbeleg + Bankbuchungen gegen Saldenbestätigung zum Jahresende), Mieten- und Forderungsübersicht mit Kautionen (neues Feld `Mietverhaeltnis.kaution`), Anlagen und Investitionen, Kapitalkonten, Zinssicherungen, Abstimmungsliste gegen den Jahresabschluss, Belegverzeichnis (B-001 …) und fehlende Belege; Export PDF, Excel und ZIP mit allen Belegen.
- Jahresabschluss-Vorbereitung (`/berichte`, je Gesellschaft und Geschäftsjahr, `src/lib/jahresabschluss.ts`), gekennzeichnet als „Entwurf / Vorbereitung für Steuerberater bzw. Wirtschaftsprüfer“: GuV- und Bilanzposten aus eigenen Ausgangsdaten (Soll-Nettokaltmiete, Zinsbuchungen, belegte Salden, Kontostände) neben den Werten laut Abschluss/BWA mit Abweichung und Vorjahr; Posten ohne eigene Daten „keine Daten vorhanden“. Kennzahlen im Vorjahresvergleich, Buchungsvorschläge aus Kreditbuchungen im DATEV-Buchungsstapel-Aufbau (SKR03/SKR04, eigenes Excel-Blatt „DATEV“). KI-Textentwurf für Lagebericht oder Investorenbrief nur aus den Werten des eingefrorenen Berichts (`src/lib/berichtstext.ts`); Zahlen, die nicht im Bericht stehen, werden markiert; übernommen wird erst nach Prüfung und Bearbeitung.
- Eigene Berichtsvorlagen (`/berichte/vorlagen`, `src/lib/vorlagen.ts`): PDF-, Word- und Excel-Vorlagen je Mandant, optional je Gesellschaft und Berichtsart, mit Versionen. Die KI analysiert Abschnitte, Positionen und Textbausteine und schlägt je Position einen Datenpunkt vor (sie sieht nur Bezeichnungen, keine Werte); der Code verwirft alles, was nicht wörtlich in der Vorlage bzw. im Datenkatalog steht. Erst nach Bestätigung der Zuordnung ist die Vorlage wählbar. Im Bericht kommen alle Werte aus der Datenbank (mit Herleitung, Quelle, Stichtag); Zahlen der Vorlage erscheinen nur als „laut Vorjahresbericht“ mit Veränderung, Positionen ohne Zuordnung als „keine Daten vorhanden“. Ausgabe als PDF sowie im Vorlagenformat: Excel-Vorlage gefüllt (übrige feste Zahlen der Vorlage gelb markiert, Blatt „Abgleich Vorlage“), Word mit den Formatvorlagen der Vorlage (`src/lib/docx/bericht.ts`). Textbausteine sind Stilvorlage für den KI-Textentwurf. Fiktive Beispiele: `testdaten/vorlagen/` (`npm run testdaten:vorlagen`).
- Märkte (`/maerkte`, `src/lib/maerkte.ts`): eigener Bestand je Stadt und Stadtteil (Häuser, Fläche, Verkehrswert, Wert und Miete je m²) neben den erfassten Marktwerten. Haus hat dafür `stadtteil` und optionale Koordinaten; Marktwerte haben Stadtteil, Spanne (von–bis), Link und Abrufdatum und bleiben als Verlauf erhalten (nie überschrieben). Vergleich nur daneben: Miete je m² gegen Marktmiete (Stadtteil vor Ort vor allgemein), Mietsteigerungspotenzial je Haus (Summe je Stadt nur positive Beträge), Verkehrswert gegen „Soll-JNKM × Marktfaktor“ (Kaufpreisfaktor, ersatzweise 100 ÷ Marktrendite). Fehlt ein Verkehrswert oder Marktwert, bleibt die Zahl „unbekannt“. Die Karte ist eine eigene SVG-Übersicht ohne externe Kartendienste (es verlassen keine Daten die Anwendung).
- Marktdaten per KI-Recherche (`src/lib/marktrecherche.ts`, `fuehreMarktrechercheDurch` in `src/lib/ki-claude.ts`): Knopf „Marktdaten aktualisieren“ je Stadt unter `/maerkte`, nie automatisch. Schritt 1 sucht mit dem Websuche-Werkzeug der Claude-API (in der Anthropic Console unter Datenschutz aktivieren; Portale aus `GESPERRTE_DOMAINS` sind ausgeschlossen, es werden keine Seiten ausgelesen), Schritt 2 überträgt den Suchbericht in ein festes Format. An die KI gehen nur Stadt und Stadtteile. Der Code verwirft jeden Wert, dessen Link nicht in den Suchergebnissen vorkam, zu einem gesperrten Portal führt, dessen Zahl nicht wörtlich im Zitat steht oder dessen Spanne, Stichtag oder Größenordnung nicht passt; gerechnet wird nur die Mitte einer Spanne (gekennzeichnet). Vorschläge liegen in `Marktrecherche` und werden unter `/maerkte/recherche/[id]` je Wert übernommen (neuer `Marktdatum`-Eintrag mit Quelle, Link, Abrufdatum, Spanne; Verlauf bleibt) oder verworfen. Ohne API-Schlüssel läuft in der Entwicklung ein gekennzeichneter Beispielmodus ohne Suche. `/maerkte/quellen` listet bezahlte Datenquellen (`src/lib/marktquellen.ts`) mit Preismodell; Kosten laut Angebot trägt man mit Datum selbst ein (`MarktquelleAngebot`).
- Prüfliste der bisherigen Eingabefelder: [`docs/berechnen-statt-eingeben.md`](docs/berechnen-statt-eingeben.md).

**2. Sortieren in allen Listen und Tabellen.** In der gemeinsamen Komponente `Tabelle` (`src/components/ui.tsx` → `TabellenRahmen` in `src/components/tabellen-sortierung.tsx`, Regeln in `src/lib/sortierung.ts`): Klick auf die Spaltenüberschrift sortiert. Zahlen und Daten: 1. Klick absteigend, 2. Klick aufsteigend; Text: 1. Klick A–Z, 2. Klick Z–A; 3. Klick: ursprüngliche Reihenfolge. Ein Pfeil zeigt die aktive Sortierung, „unbekannt“ (leer, „–“, „unbekannt“) steht immer am Ende. Die Sortierung wird je Ansicht und Tabelle im Browser gemerkt und bleibt beim Filtern erhalten. Erkannt werden deutsche Zahlen, Beträge, Prozente, Flächen und Daten; ein eigener Sortierwert geht mit `data-sortwert` (Zahl „1234.56“, Datum „JJJJ-MM-TT“, leer = unbekannt). Neue Tabellen immer mit `Tabelle` bauen, dann sortieren sie ohne Zusatzaufwand.

**3. Bearbeiten-Modus als globaler Schalter.** Oben rechts direkt neben „Stichtage und Quellen“ der gleich aussehende Schalter „Bearbeiten“, auf jeder Seite, in allen Designs und Navigationsvarianten, für alle Benutzer mit Recht „schreiben“ in mindestens einem Bereich aus `BEARBEITBAR` (`darfBearbeiten`, `src/lib/daten/bearbeiten.ts`). Investoren, Banken und andere Nur-Lesen-Rollen sowie „Ansicht als …“ sehen ihn nicht. Der Zustand steht im Cookie `bearbeiten_modus` und bleibt beim Seitenwechsel an, bis man ihn ausschaltet; solange zeigt ein schmaler Balken „Bearbeiten-Modus aktiv“. Im normalen Modus ist nichts direkt änderbar.
- Ausgangswerte werden mit `Bearbeitbar` (`src/components/bearbeitbar.tsx`) ausgegeben; welche Felder das sind, steht in `BEARBEITBAR` (`src/lib/bearbeiten.ts`, nur Ausgangsdaten, Test `test/bearbeiten.test.ts` prüft Felder gegen das Schema). Neue Felder dort eintragen und in der Ansicht mit `<Bearbeitbar tabelle=… id=… feld=… {...await bearbeitenFuer(kontext, tabelle, ids)} />` ausgeben (`darf` + `quellen`). Für Namen in Listen `href` mitgeben: im Modus öffnet ein Klick das Feld, ↗ öffnet den Datensatz.
- Im Modus: Wert anklicken, ändern, Enter (Esc bricht ab). Gespeichert wird sofort je Feld in `speichereFeld` (`src/app/(app)/bearbeiten-aktion.ts`): Recht, Sichtbarkeit (Ausschnitt, Datenfreigaben) und Eingabe prüfen, dann an der Quelle speichern; ungültige Eingaben werden direkt am Feld erklärt. Danach rechnet der Server die Ansicht neu, alle abhängigen Kennzahlen, Listen, Suche, Berichte und Exporte verwenden sofort den neuen Wert. Kurz erscheint „gespeichert“ mit „Rückgängig“ (stellt den vorherigen Wert wieder her, ebenfalls mit Quelle und Protokoll).
- Felder, die der Benutzer nicht ändern darf (Bereich nur lesen, Ausschnitt, Mieterdaten ohne Recht „Hausverwaltungsdetails“, Stichtags-Ansicht), zeigen im Modus ein Schloss mit Grund.
- Quelle: „Eingabe am [Datum, Uhrzeit] durch [Name]“ in `Wertquelle` (je Änderung ein Eintrag mit altem und neuem Wert), angezeigt beim ⓘ samt Verlauf. Ein neuer Verkehrswert wird als eigener Eintrag mit Stichtag heute angelegt, der bisherige bleibt.
- Berechnete Werte (`Ueberschreibbar`, erlaubt laut `UEBERSCHREIBBAR`): „Angaben ändern“ zeigt, woraus der Wert entsteht, mit änderbaren Feldern bzw. Links. „Überschreiben“ speichert einen bewusst manuellen Wert (`Ueberschreibung`), markiert als „manuell überschrieben“, der berechnete Wert bleibt daneben sichtbar; „Zurück zur Berechnung“ hebt ihn auf. Die Überschreibung gilt nur für die Anzeige an dieser Stelle; Summen und andere Kennzahlen rechnen weiter mit dem berechneten Wert.
- Jede Änderung steht im Änderungsprotokoll (automatisch durch `kontext.db`), einsehbar unter Verwaltung → Änderungsprotokoll (`/aenderungen`) mit altem und neuem Wert, Zeitpunkt und Benutzer.

## Wichtige Regeln für die Weiterentwicklung

**Mandanten.** Fachliche Daten immer über `kontext.db` lesen und schreiben (aus `getKontext()` oder `pruefeZugriff()`). Dieser Zugriff setzt die `mandantId` automatisch, lehnt fremde Mandanten ab, prüft dass verknüpfte Datensätze (z. B. `hausId`) zum selben Mandanten gehören, und schreibt jede Änderung ins Änderungsprotokoll. `basisDb` ohne Filter ist nur für Anmeldung und Verwaltung gedacht. Verschachteltes Anlegen (`create` mit `einheiten: { create: … }`) wird nicht unterstützt; Datensätze einzeln anlegen.

**Rollen.** Jede Seite und jede Server-Aktion beginnt mit `pruefeZugriff("<bereich>", "lesen" | "schreiben")`. Für Hausverwaltung und Investoren zusätzlich `sichtbarkeit(kontext)` als Filter verwenden, damit sie nur ihre zugewiesenen Häuser bzw. Gesellschaften sehen. Schreibaktionen und Bearbeiten-Seiten prüfen außerdem den einzelnen Datensatz mit `pruefeSichtbar(kontext, "<modell>", id)` bzw. bei neuen Datensätzen die Bezüge aus dem Formular mit `pruefeBezug(kontext, { hausId, gesellschaftId, … })` (`src/lib/auth/datensatz.ts`): Das Bereichsrecht allein reicht nicht, Datenfreigaben und -sperren gelten auch beim Ändern.

**Ausschnitt je Bereich.** Die Grundeinstellung (Daten-Umfang einer Gruppe oder eines Benutzers) kennt vier Ebenen: Portfolio, Gesellschaft, Haus und „alle Häuser einer Hausverwaltung“ (`Datenfreigabe.hausverwaltungId`, aufgelöst über die Zuordnung am heutigen Tag, folgt also einem Wechsel ab dem Wechseldatum). Zusätzlich lässt sich jeder Bereich enger fassen (`Datenfreigabe.bereich`, Auswahl unter Verwaltung → Benutzer und Rechte → Klick auf „alles“/„Ausschnitt“ unter dem Schalter). Regeln (`src/lib/auth/umfang.ts`, Tests `test/rechte-ausschnitt*.test.ts`):
- Die engere Regel gewinnt: Ausschnitt = Grundeinstellung ∩ Einschränkung. Mehrere Gruppen mit Recht im Bereich: Vereinigung ihrer Einschränkungen, eine Gruppe ohne Einschränkung lässt den Bereich offen; eine Einschränkung am Benutzer engt danach weiter ein.
- `pruefeZugriff(bereich)` merkt sich den Bereich im Kontext; `sichtbarkeit(kontext)` liefert damit automatisch den Ausschnitt dieses Bereichs. Für Angaben eines anderen Bereichs auf einer Seite: `sichtbarkeitFuer(kontext, bereich)` bzw. `imAusschnitt(...)`.
- Bewertungen (Verkehrswert, Gutachten, DCF- und Exit-Rechnung; eigener Bereich `bewertung`) und Dokumente werden in `mandantDb` schon beim Lesen begrenzt, auch in verschachtelten Abfragen. Das gilt damit überall (Suche, Exporte, Berichte, KI); außerhalb des Ausschnitts bleibt z. B. der Verkehrswert „unbekannt“.
- Übersicht, Suche, Berichte, Szenarien und KI-Assistent zeigen zusätzlich nur, was auch in den Bereichen Gesellschaften/Kredite, Häuser und Mieter erlaubt ist. Bekannte Grenze: Listen der Einheiten, Gewerbe und Stellplätze folgen dem Ausschnitt „Häuser“, nicht „Mieter“.
- Ist ein Ausschnitt aktiv, zeigt jede Ansicht oben „Ausschnitt: …“. Demo-Nutzer im CR-Mandanten: `gutachter@cr-demo.local` (Bewertungen nur Hausverwaltung Nordhaus) und `sued@cr-demo.local` (Grundeinstellung: alle Häuser der Süd Hausverwaltung).

**Importe.** Jeder Import läuft über `fuehreImportDurch()` (`src/lib/daten/importvorgang.ts`): ein `Importvorgang` je Datei, alles in einer Transaktion (`inTransaktion`, `src/lib/db/transaktion.ts`; `kontext.db` leitet darin jede Abfrage und jeden Protokolleintrag über die Transaktion), Originaldatei als `Dokument` (Kategorie „Importdatei“, gleiche Prüfsumme = gleiches Dokument), jeder Eintrag im Änderungsprotokoll mit `importvorgangId`, Reihenfolge und Fundstelle (`h.fundstelle("Zeile 12")`). Dateien liegen bis zur Übernahme in der Vorschau-Ablage (`src/lib/daten/import-datei.ts`); „Übernehmen“ liest die Datei dort erneut und rechnet neu. Tabellen (CSV, .xlsx) liest `leseTabelle` (`src/lib/import/tabelle-lesen.ts`), die Spaltenzuordnung (`src/lib/import/spalten-zuordnung.ts`, Modell `Spaltenzuordnung` je Absender) benennt nur die Kopfzeile um, gelesen wird weiter mit den festen Parsern. „Rückgängig“ rechnet aus dem Protokoll (`src/lib/import/rueckgaengig.ts`, `src/lib/daten/rueckgaengig.ts`); Importprotokoll unter `/importe`. Neuer Importweg: Art in `ImportArt` ergänzen, Schreiben in `fuehreImportDurch` legen, Recht für „Rückgängig“ in `rueckgaengigRechte` eintragen. Tests: `test/import-fundament.test.ts`, `test/import-fundament-db.test.ts`.

**Daten einspielen (KI-Fenster).** Seite `/einspielen` und der Knopf „Daten einspielen“ in der Werkzeugleiste (Seitenfenster über die schlanke Route `/einspielen-fenster`) rufen dieselbe Pipeline auf, die später auch Import-Adresse und Team-Postfach nutzen: reine Logik in `src/lib/einspielen/` (`format.ts` Formate am Inhalt, `erkennung.ts` Art und Zuordnung ohne KI plus Prüfung der KI-Antwort, `stichtag.ts`, `aktualitaet.ts` Aktualitätsregel, `vorschlag.ts` Karte), Datenbankteil in `src/lib/daten/einspielen.ts` (Aufnahme als `Eingang` mit Quelle `FENSTER`, Erkennen, Vorschlag, Übernehmen), Übernahme je Art in `src/lib/daten/einspielen-arten.ts` (ruft die vorhandenen Fachparser und `fuehreImportDurch()`), Lesen und Entpacken in `src/lib/daten/einspielen-lesen.ts`. Regeln: Jede Datei wird zuerst ein Eingang; die Art wird erst ohne KI bestimmt (Format, Kopfzeile, Stichworte), die KI nur bei Bedarf und nur mit festem Schema gefragt, ihre Antwort gilt nur mit wörtlichem Beleg aus der Datei; bei Sicherheit „niedrig“ fragt das Fenster nach. Der Browser schickt beim Übernehmen nur die Auswahl, der Vorschlag wird auf dem Server neu berechnet. Das Fenster übernimmt nie ohne Klick. Einzelwerte aus Dokumenten werden als `Wertfassung` gespeichert (`src/lib/daten/wertfassung.ts`); abgelöste Fassungen zeigt das ⓘ („Frühere Stände“), die Suche und die Abfrage `FRUEHERE_STAENDE` des KI-Assistenten, sonst nichts. Kostenbremse: `KI_EINSPIELEN_MAX_LAUF`, `KI_EINSPIELEN_MAX_TAG` (Modell `KiVerbrauch`). Beispieldateien je Art: `prisma/testdaten/einspiel-beispiele.ts`, Tests `test/einspielen.test.ts` und `test/einspielen-db.test.ts`.

**Stammdaten-Ersteinrichtung.** Art `STAMMDATEN` in derselben Pipeline: reine Logik in `src/lib/import/stammdaten.ts` (Felder je Blatt in `STAMM_FELDER`, `leseStammdaten` liest, `planeStammdaten` löst Verweise über Namen auf, erkennt Dubletten und legt die Reihenfolge fest, `waehleStammdaten` prüft die Auswahl, `pruefeKiSpalten` prüft den KI-Vorschlag zur Spaltenzuordnung), Excel-Vorlage in `src/lib/excel/stammdaten.ts` (Download `/api/einspielen/vorlage`), Übernahme in `src/lib/daten/einspielen-stammdaten.ts` (ein `fuehreImportDurch`, Herkunft je Wert als `Wertfassung` mit Blatt und Zelle). Regeln: Vorhandenes wird nie geändert; leere Zelle = `null`; ein Verweis muss eindeutig sein, sonst Rückfrage (`stammFragen` am Vorschlag, Antwort über `aendereKarte({ stammWahl })`); die KI ordnet höchstens Spalten zu und sieht dafür nur Kopfzeile und drei Beispielzeilen; neue Stammdaten nie über „Alle bereiten übernehmen“. Neues Feld: in `STAMM_FELDER`, Text in `stammdaten.felder` (i18n, die Überschrift muss normalisiert in `namen` stehen) und in `uebernimm` ergänzen. Kreditvertrag ohne Kredit: Ziel „Gesellschaft“ (`istNeuAnlage`), `planeNeuenKredit`/`uebernimmNeuenKredit` in `einspielen-arten.ts`. Tests: `test/stammdaten.test.ts`, `test/stammdaten-db.test.ts`.

**Notizen und Kommentare.** Modell `Notiz` (Text, Verfasser, Datum, optional `zahl`, `faelligAm`, erwähnte Person, verknüpfte Aufgabe) hängt an Gesellschaft, Haus, Kredit, Mieter oder Dokument; Regeln in `src/lib/notizen.ts`, Abfragen in `src/lib/daten/notizen.ts`, Aktionen in `src/app/(app)/notizen/aktionen.ts`, Karte und Formular in `src/components/notizen.tsx`, Stift-Symbol neben Zahlen über `Kennzahl … notizen={…}` bzw. `NotizSymbol`. Sichtbarkeit je Notiz: `INTERN` (Standard, nur Grundrolle Admin oder Mitarbeiter) oder `GRUPPEN` (zusätzlich die gewählten Gruppen, `NotizGruppe`). Die Bedingung setzt `mandantDb` schon beim Lesen (auch für mitgeladene `notizen`), Investoren, Hausverwaltungen und Externe bekommen interne Notizen daher in keiner Abfrage; zusätzlich gelten der Daten-Umfang und das Recht auf den Bereich des Objekts (`NOTIZ_BEREICH`). Schreiben dürfen nur interne Benutzer mit Recht auf den Bereich; Löschen nur Verfasser oder Admin, alles steht im Änderungsprotokoll. Notizen mit Fälligkeit erscheinen im Fristen-Kalender (Art „Notiz fällig“), bis sie als erledigt markiert sind; es wird nie etwas verschickt. Neue Zahl mit Stift-Symbol: Schlüssel in `NOTIZ_ZAHLEN` und Text in `notizen.zahlen` (i18n) ergänzen. Tests: `test/notizen.test.ts`, `test/notizen-db.test.ts`.

**Formate und Farben.** Zahl- und Datumsformate über `zahlFormat()`/`datumFormat()` aus `src/lib/intl.ts` (zwischengespeichert, nie `new Intl.NumberFormat` in Schleifen); Farben für Diagramme und Kennzeichnungen nur aus `src/lib/farben.ts`.

**Beträge.** Geld als `Decimal(14, 2)`, Zinssätze und Prozentanteile als `Decimal(9, 6)` in Prozentpunkten (3,125 % wird als `3.125` gespeichert). Im Code mit `dezimal()` aus `@/lib/geld` rechnen, Eingaben mit `parseBetrag()` lesen, mit `formatBetrag()` anzeigen und mit `zuText()` an den Browser geben. `parseFloat` ist per Lint-Regel gesperrt.

**Mieten.** Ist- und Soll-Miete sind die Nettokaltmiete pro Monat. Überall, wo eine Miete angezeigt wird, zusätzlich die Jahresnettokaltmiete (× 12) anzeigen. Sie wird mit `jahresNettokaltmiete()` aus `@/lib/miete` berechnet und nie gespeichert.

**Sprache und Währung.** Vorerst nur Deutsch und Euro. Vorbereitet ist: jeder Mandant hat `waehrung` und `sprache`, jeder Benutzer optional eine eigene `sprache`; alle Oberflächentexte liegen in `src/i18n/de.ts`. Für eine neue Sprache eine Datei mit derselben Struktur anlegen und in `src/i18n/index.ts` eintragen.

**Geschwindigkeit und Paketgröße.** Client-Komponenten importieren `@/i18n` nicht, weil sonst das ganze Wörterbuch (rund 400 kB) im Browser landet (Ausnahme bisher: die Import-Formulare unter `/import`, die viele Texte brauchen): Texte kommen als Props von der Server-Seite, Platzhalter füllt `fuelle` aus `src/i18n/fuelle.ts`, gemeinsame Klassen und der Knopfstil stehen in `src/components/klassen.ts`. Jeder Fremdschlüssel im Schema hat einen Index (`@@index`). Rechengrundlagen für viele Datensätze werden in einem Zug geladen (z. B. `ladeGebuehrenGrundlagen` in `src/lib/daten/gebuehren.ts` für die Beteiligten-Ansicht) statt je Zeile. Häufig aufgerufene Grundfunktionen (`monatsNummer`, `isoDatum`, `dezimal`, `restschuldNachweis`) haben schnelle Wege, deren Gleichheit mit dem einfachen Rechenweg `test/schnelle-wege.test.ts` prüft. `test/zugriff-abdeckung.test.ts` stellt sicher, dass jede Seite, Server-Aktion und API-Route eine Rechteprüfung enthält.

**Kennzahlen.** Alle Berechnungen stehen als reine Funktionen in `src/lib/kredit.ts` und `src/lib/kennzahlen.ts` und werden in `test/kredit.test.ts` gegen die Sollwerte des Testdatengenerators geprüft. Festlegungen:
- Restschuld: nur aus Belegen, also der jüngste belegte Darlehenssaldo (`Kreditsaldo`, Status „belegt“) oder Kontostand nach einer Bankbuchung bis zum Stichtag. Ohne Beleg ist sie unbekannt; Tilgungspläne liefern nur Vergleichswerte, Entwürfe, Guthaben und Salden mit unklarem Stichtag werden getrennt gezeigt.
- Fehlende Werte werden nie als 0 gezählt: `Kennzahlen.luecken` zählt je Grundlage bekannte und fehlende Teile samt Spanne der Stichtage; Quoten mit Lücken sind unbekannt, Summen mit Lücken werden als „unvollständig“ markiert.
- Variabler Zins: letzter Referenzzins bis heute, mindestens 0 % (Floor), plus Marge.
- Kapitaldienst: Zins- und Tilgungsbuchungen der letzten 12 Monate ohne Sondertilgungen; fehlen sie, aus Rate und Zinssatz hochgerechnet.
- LTV = Restschuld / Verkehrswert. DSCR (vereinfacht) = Ist-Jahresnettokaltmiete / Kapitaldienst, ohne Bewirtschaftungskosten.
- Häuser tragen Kredite anteilig (`KreditHaus.anteilProzent`); Gesellschaft und Portfolio zählen ihre Kredite zu 100 %.
- Covenants eines Kredits werden über alle Häuser geprüft, die er belastet, mit allen Krediten dieser Häuser.
- Covenant-Einträge haben eine Art (`Covenant.folge`): Covenant oder Ausschüttungssperre (Lock-up). Der Puffer bis zur Grenze und der Spielraum von Verkehrswert, Miete, Kapitaldienst und Zinsen stehen in `src/lib/covenant.ts`. Nicht automatisch prüfbare Sperren (z. B. Vorlage des Jahresabschlusses) erscheinen als „manuell prüfen“.
- Gutachten (`Gutachten`) gehören zu einem Haus und legen beim Speichern einen verknüpften Verkehrswert (Quelle „Gutachten“) an bzw. ändern ihn; Löschen entfernt beide. Die rechnerische Kontrolle (Barwertfaktor, Ertragswert, Rohertragsfaktor) in `src/lib/gutachten.ts` rechnet nur mit erfassten Angaben, fehlende bleiben „im Gutachten nicht angegeben“.
- Finanzen der Gesellschaften (`Geschaeftsjahr`): je Gesellschaft und Jahr ein Eintrag mit GuV-, Bilanz- und Cashflow-Posten, Quelle (Jahresabschluss, BWA, sonstiger Beleg) und Status (endgültig/Entwurf). EBITDA, EBIT, EBT, Bilanzsummen und Kennzahlen rechnet `src/lib/finanzen.ts`; fehlt ein Posten, bleibt das Ergebnis unbekannt. Die Bankverbindlichkeiten werden mit den belegten Kreditsalden zum Bilanzstichtag abgeglichen. Fehlende Geschäftsjahre erscheinen als Lücke.
- Dokumenten-Checkliste (Bereich `dokumente`): Pflichtdokumente (`Dokumentvorgabe`) je Gesellschaft, Haus oder Kredit mit Gültigkeit in Monaten, Nachweise (`Dokumentnachweis`) mit Dokumentdatum und Ablageort. Der Status (vorhanden, läuft ab, veraltet, Datum fehlt, fehlt, nicht erforderlich) kommt aus `src/lib/dokumente.ts`; Gutachten, endgültige Jahresabschlüsse und Saldenbestätigungen liefern den Stand automatisch. Dateien werden erst mit dem Dateispeicher der Produktionsreife abgelegt.
- Verkaufs-Waterfall (`/gesellschaften/[id]/waterfall`): Gesellschafter mit Einlagen, Rückzahlungen und Ausschüttungen (`Gesellschafter`, `Kapitalbewegung`) und Verteilungsregeln (`Waterfallvertrag`: Vorzugsrendite, Verzinsung, Anrechnung, Beleg). `src/lib/waterfall.ts` rechnet Verkaufspreis − Kosten − Kreditablösung (belegte Restschuld × Anteil) − Vorfälligkeit − Steuern und verteilt den Rest in drei Stufen. Verkaufskosten, Vorfälligkeit, Steuern, Einzahlungen und Vertragsregeln werden nie geschätzt; fehlen sie, zeigt die Seite eine Datenlücke.
- KI-Analyse (`/ki-assistent`): startet nur auf Knopfdruck. `src/lib/ki-analyse.ts` baut aus den gespeicherten Daten ein Datenpaket mit nummerierten Fakten (F…, je mit Stichtag und Quelle) und Datenlücken (L…), ohne Mieter- oder Gesellschafternamen. `src/lib/ki-claude.ts` schickt es an Claude (strukturierte Ausgabe); jede Aussage muss Fakten zitieren, unbekannte Verweise werden entfernt und Aussagen ohne Beleg rot markiert. Datenpaket und Ergebnis werden in `KiAnalyse` gespeichert. Ohne `ANTHROPIC_API_KEY` erzeugt die Entwicklung eine gekennzeichnete Beispielantwort ohne KI; in Produktion ist die Analyse dann aus.

**Navigation und Portfolios.** Es gibt zwei Darstellungen aus derselben Liste `SEITEN` in `src/lib/navigation.ts`: „Reiter“ (`NEU`, Voreinstellung) zeigt links die Ebenen (Überblick, Portfolios, Gesellschaften, Häuser, Mieter und Einheiten, Finanzierung, Analyse, Dokumente und Berichte, Verwaltung) und oben höchstens sieben Reiter je Ebene, Sammelreiter (`sammel`) und feste Unterseiten (`unterseiten`) als zweite Zeile; „Seitenleiste“ (`SEITENLEISTE`) zeigt dieselben Ebenen als aufklappbaren Baum (`NavigationsBaum`, `role="tree"`, Auf/Zu je Benutzer in localStorage), oben Brotkrumen statt Reitern und lässt sich auf eine Symbolleiste einklappen (Cookie `leiste_schmal`). Brotkrumen rendert `Seitenkopf` (Seitenleiste: immer, Reiter: auf Detailseiten); ist der Titel kein Text (z. B. `Bearbeitbar`), gibt `krume` den Text für die Brotkrumen. Die Befehlspalette (Strg K) findet Seiten über `seitenTreffer` (`src/lib/suche.ts`) aus denselben erlaubten Ebenen. Eine neue Seite wird einmal in `SEITEN` eingetragen und erscheint überall, auch in der Rechteverwaltung (nach Ebenen gruppiert). Der Schalter unten in der Seitenleiste speichert die Wahl je Benutzer (`Mitgliedschaft.navigation`), die Voreinstellung je Mandant steht unter Verwaltung → Einstellungen (`Mandant.navigation`); Adressen und Rechte sind in beiden gleich (aktiver Reiter = längster passender Pfad, `auch` für Unterseiten). Oben links wählt man „Generalübersicht“, ein Portfolio oder „Ohne Portfolio“ (Cookie `portfolio`, Wert `<mandantId>|<id>`). `bereichsSicht()` aus `src/lib/auth/auswahl.ts` schränkt damit Listen und Übersichten ein; Detailseiten und Aktionen prüfen nur die Rechte (`sichtbarkeit()`), damit Links aus Suche und Favoriten immer funktionieren. Eine Gesellschaft gehört zu höchstens einem `Portfolio`; Löschen eines Portfolios lässt die Gesellschaften bestehen.

**Suche und Quellen-Schalter.** Die Suche unten in der Seitenleiste (Bereich `suche`, nicht für die Hausverwaltung) durchsucht Gesellschaften, Häuser, Einheiten, Mieter und Kredite inklusive IBAN, Kredit- und Registernummern (`src/lib/daten/suche.ts`). Sie beachtet Rechte und Sichtbarkeit, aber nicht die Portfolio-Auswahl. Dokumentinhalte durchsucht sie nicht, dafür ist der Reiter „Dateien und Importe“ zuständig. Treffer mit Anker (`#einheit-…`) springt `Sprungziel` an und hebt sie kurz hervor. Der Schalter „Stichtage und Quellen“ oben rechts (Cookie `quellen`) blendet unter jedem Wert mit Herleitung Stichtag und Quelle ein (`QuellenZeile` in `herleitung.tsx`, CSS `.quellen-info`).

**Fristen und Lesezeichen.** `/fristen` sammelt Zinsbindungsenden (nur Festzins), Kreditlaufzeiten, Mietvertragsenden und mögliche Mieterhöhungen (`src/lib/fristen.ts`). Mieterhöhung nur für Wohnraum nach § 558 BGB: Verlangen frühestens 12 Monate nach Mietbeginn bzw. letzter Erhöhung, wirksam nach 15 Monaten; Gewerbe, Staffel- und Indexmieten werden nicht geschätzt, Gewerbe erscheint als Lücke. Favoriten und „zuletzt angesehen“ stehen je Benutzer und Mandant in `Lesezeichen`; Detailseiten binden `<Merken>` ein (merkt den Aufruf, zeigt den Stern), die Seitenleiste lädt die Liste über `/api/lesezeichen`.

**Export.** Oben rechts in jeder Ansicht: „Excel“ liest die angezeigten Tabellen und Kennzahl-Kacheln aus (`src/components/export-leiste.tsx`, Umwandlung deutscher Zahlen in `src/lib/export.ts`) und schreibt mit `exceljs` (im Browser nachgeladen) eine Datei mit Infoblatt (Titel, Ansicht, Filter, Adresse, Zeitpunkt), einem Blatt für Kennzahlen und je Tabelle ein Blatt; Monat/Jahr-Zellen (`data-teile`) werden zu zwei Spalten, Stichtag und Quelle zu Zellnotizen. „PDF“ öffnet den Druckdialog mit eigener Druckansicht (Kopfzeile mit Datum, Mandant und Ansicht; ohne Bedienelemente; bei Filtern nur der aktive). Neue Tabellen und Kacheln werden ohne Zusatzaufwand mit exportiert.

**Fotos.** Werden im Verzeichnis `UPLOAD_DIR` (Docker-Volume `uploads`) je Mandant abgelegt und nur über `/api/fotos/<id>` mit Mandanten- und Rechteprüfung ausgeliefert. Erlaubt sind JPEG, PNG und WebP bis 10 MB; der Typ wird am Dateiinhalt geprüft. Im Produktionsaufbau sichert das Backup dieses Volume mit (Entscheidung gegen S3: `docs/betrieb/server-einrichten.md`).

**Import.** Bank-CSVs und Mieterlisten werden nicht über feste Formate, sondern über bekannte Spaltennamen erkannt (deutsch und englisch, mit oder ohne Einheiten wie „(EUR)“). Neue Spaltennamen in `src/lib/import/kreditbuchungen.ts` bzw. `mieterliste.ts` ergänzen und in `test/import.test.ts` bzw. `test/mieterliste.test.ts` absichern. Jeder Import zeigt erst eine Vorschau; beim Übernehmen rechnet der Server den Plan aus der Datei neu und vertraut nicht der Vorschau im Browser. Dubletten bei Kreditbuchungen: gleicher Kredit, Tag, Art und Betrag. Eine Mieterliste ein zweites Mal hochzuladen ändert nichts. Jeder übernommene Import steht in `Importvorgang`, jede einzelne Änderung im Änderungsprotokoll.

**Nachvollziehbarkeit.** Jede Kennzahl wird über `Kennzahl` bzw. `RestschuldWert`, `KapitaldienstWert` und `ZinssatzWert` (`src/components/herleitung.tsx`) angezeigt: ein Klick auf das ⓘ zeigt Berechnung, Zwischenwerte, Quelle, Stichtag und fehlende Angaben. Abkürzungen über `Begriff` und `Glossar` (Texte in `src/i18n`, Abschnitt `glossar`).

**Szenarien.** Gespeichert werden nur die Annahmen (`Szenario.parameter`), gerechnet wird immer neu mit den aktuellen Daten und im Vergleich zur Basis (alles bleibt wie heute). Die Annahmen der Rechnung stehen oben in `src/lib/szenario.ts` und als Erläuterung auf der Seite.

## Betrieb auf einem Server

Für den Server gibt es einen eigenen Aufbau in `deploy/` (HTTPS über Caddy, Datenbank ohne veröffentlichten Port, tägliches verschlüsseltes Backup, eingeschränkte Container-Rechte). Die Anleitung Schritt für Schritt steht in [docs/betrieb/server-einrichten.md](docs/betrieb/server-einrichten.md), die Prüfliste für den KI-Vertrag in [docs/datenschutz/avv-anthropic.md](docs/datenschutz/avv-anthropic.md). Der Aufbau ist lokal geprüft, aber noch nicht auf einem echten Server gelaufen; bis die Prüfliste am Ende der Anleitung abgehakt ist, gilt weiter: keine echten Daten.

**Produktionsbetrieb (`PRODUKTION=1`).** Setzt nur `deploy/docker-compose.prod.yml`. Dann gilt: Die App startet nicht mit Platzhaltern, kurzen Geheimnissen, einer Adresse ohne https oder gesetztem `SEED_PASSWORT` (`src/lib/sicherheit/umgebung.ts`, aufgerufen in `src/instrumentation.ts`); Seeds und Demo-Zugänge sind gesperrt; die KI läuft erst mit `KI_AVV_BESTAETIGT=ja`. Platzhalter als `AUTH_SECRET` oder Datenbank-Passwort verhindern den Start auch lokal.

**Anmeldeschutz.** `src/auth.ts` zählt Fehlversuche der letzten 15 Minuten je Konto (Sperre ab 5) und je IP-Adresse (ab 30) in der Tabelle `Anmeldeversuch`; die Regeln stehen als reine Funktionen in `src/lib/sicherheit/login-sperre.ts`. Während der Sperre wird auch das richtige Passwort abgewiesen. Administratoren sehen die Versuche ihrer Benutzer unter Benutzer und Rechte → Anmeldeprotokoll. Einträge werden nach 90 Tagen gelöscht.

**Sicherheits-Kopfzeilen.** `next.config.ts` setzt für alle Antworten Content-Security-Policy, HSTS (nur im Produktions-Build), X-Content-Type-Options, X-Frame-Options, Referrer-Policy und Permissions-Policy aus `src/lib/sicherheit/kopfzeilen.ts`. Neue fremde Quellen (Skripte, Bilder, Schriften) sind damit gesperrt und müssten dort bewusst freigegeben werden.

**Backup.** `deploy/backup/backup.sh` sichert Datenbank und hochgeladene Dateien in eine mit AES-256 verschlüsselte Datei, `deploy/backup/wiederherstellen.sh` spielt sie zurück (nur mit `WIEDERHERSTELLEN=ja`).

**Zustandsprüfung.** `/api/gesund` antwortet ohne Anmeldung mit 200, wenn die Datenbank erreichbar ist, sonst 503; es gibt keine Daten aus.

## Sicherheitsnachweis und Datenschutz

Der [Sicherheitsnachweis](docs/sicherheit/sicherheitsnachweis.md) (auch als PDF) ist eine **Selbstprüfung**, kein unabhängiges Testat: Selbstprüfung nach OWASP Top 10 und ASVS, Ergebnisse der automatischen Prüfungen, Tests zur Rechte- und Mandantentrennung, die durchgespielte [Wiederherstellung](docs/sicherheit/backup-uebung.md) und die offenen Punkte. Die Datenschutz-Entwürfe (TOM, Verzeichnis der Verarbeitungstätigkeiten, Dienstleister, Löschregeln) liegen in [docs/datenschutz](docs/datenschutz/README.md).

- `npm run sicherheit:pruefen` prüft Abhängigkeiten (`npm audit`), Geheimnisse in Dateien und Git-Historie und, mit `PRUEF_URL=http://localhost:3000`, die Sicherheits-Kopfzeilen der laufenden App. Ergebnis: `docs/sicherheit/pruefprotokoll.md`. Braucht git und läuft deshalb auf dem Rechner, nicht im App-Container.
- `test/sicherheitsnachweis.test.ts` schlägt fehl, wenn eine neue Seite, Server-Aktion oder API-Route keine Zugriffsprüfung hat, wenn ein neues Datenmodell keinen Mandantenbezug hat oder wenn `basisDb` an einer neuen Stelle in `src/app` verwendet wird. Bewusste Ausnahmen werden dort mit Begründung eingetragen.
- Nach größeren Änderungen: Tests, Prüfskript und Wiederherstellungsübung wiederholen und den Nachweis fortschreiben.

## Geheimnisse

`.env`-Dateien, Schlüssel und Zertifikate stehen in der `.gitignore` und gehören nie ins Repository. Ins Repository darf nur `.env.example` mit Platzhaltern. Auch Datenbank-Passwort, `AUTH_SECRET` und das Demo-Passwort stehen nur in der `.env`; `docker compose` startet nicht, wenn sie fehlen. Der Seed verweigert den Start mit `NODE_ENV=production`.
