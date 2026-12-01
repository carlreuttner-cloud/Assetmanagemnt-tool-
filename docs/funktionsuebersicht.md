# Funktionsübersicht

Immobilien-Portfolio: Stand 01.12.2026. Geprüft im Browser mit dem Demo-Mandanten „CR Demo Immobilien GmbH“.

Diese Übersicht wird mit jeder neuen Funktion aktualisiert (Regel in `CLAUDE.md` und `AGENTS.md`). Das PDF `docs/Funktionsuebersicht.pdf` entsteht aus dieser Datei mit `node scripts/funktionsuebersicht-pdf.mjs`.

**Status:** *fertig* = funktioniert im Browser mit dem Demo-Mandanten. *teilweise* = läuft, aber mit einer genannten Einschränkung. *geplant* = noch nicht gebaut.

---

## 1. Kurzüberblick

### Was ist das?

Eine Web-App für Immobilienbestände. Sie führt Gesellschaften, Häuser, Mieter, Kredite und Investoren an einer Stelle zusammen. Aus den Ausgangsdaten rechnet sie alle Kennzahlen selbst. Sie warnt, bevor etwas fällig wird. Berichte entstehen auf Knopfdruck.

### Für wen?

- Bestandshalter und Family Offices mit mehreren Objektgesellschaften.
- Asset Manager, die Banken und Investoren regelmäßig berichten.
- Hausverwaltungen liefern Mieterlisten zu. Investoren und Banken sehen ihren Ausschnitt nur lesend.

### Fünf Vorteile

1. **Daten einfach importieren.** Mieterlisten, Kontoauszüge, Kreditbuchungen und DATEV-Listen werden hochgeladen und geprüft. Übernommen wird erst nach Bestätigung.
2. **Alles wird berechnet.** LTV, DSCR, Restschuld, Leerstand, Renditen und Liquidität rechnet die App aus den Ausgangsdaten. Niemand tippt Kennzahlen ein.
3. **Jede Zahl mit Quelle.** Hinter jeder Zahl stehen Formel, Werte, Quelle und Stichtag (Symbol ⓘ). Fehlt etwas, steht dort „unbekannt“ und nie eine 0.
4. **Warnungen und Fristen.** Zinsbindungen, Covenants, Leerstand, Rückstände und Liquidität werden überwacht. Der Fristenkalender zeigt, was wann zu tun ist.
5. **Berichte auf Knopfdruck.** Bankbericht, Quartalsbericht, Covenant-Nachweis, One-Pager und Datenraum entstehen aus den gespeicherten Daten, mit Vier-Augen-Freigabe.

---

## 2. Alle Funktionen

Die Klickpfade nennen die neue Navigation nach Ebenen (Voreinstellung): erst die Ebene links, dann den Reiter oben, bei Sammelreitern danach die Unterseite. Die Abschnitte 2.1 bis 2.7 sind weiter nach den Gruppen der klassischen Navigation geordnet.

### 2.0 Navigation: neu und klassisch

Links steht die Ebene, auf der man arbeitet, oben stehen höchstens sieben Reiter je Ebene. Unterseiten in eckigen Klammern erscheinen als zweite, kleine Reiterzeile unter dem Reiter. Unten in der Seitenleiste schaltet jeder Benutzer für sich zwischen „neu“ und „klassisch“ um; Adressen, Favoriten und „zuletzt angesehen“ bleiben gleich.

| Links (Ebene) | Reiter oben [Unterseiten] |
| --- | --- |
| **Überblick** | Kennzahlen · Fristen · Aufgaben · Notizen |
| **Portfolios** | Portfolios · Beteiligte · Investoren (CRM) · Investorenrenditen · Investorenportal |
| **Gesellschaften** | Gesellschaften · Kapitalkonten · Kapitalabrufe · Ausschüttungen · Plan/Ist · Liquidität |
| **Häuser** | Häuser · Bewertung [Bewertung, DCF] · Marktvergleich · Investitionen [Investitionen, Instandhaltung, Budget je Haus] · Energie/ESG · Ankauf und Exit [Exit, Ankaufsprüfung] |
| **Mieter und Einheiten** | Einheiten · Leerstände · Mieter · Mieterhöhungen [Indexmieten, Serienbriefe, Anfragen an Hausverwaltungen] · Gewerbe und Stellplätze [Gewerbe, Stellplätze] · Hausverwaltungen |
| **Finanzierung** | Kredite · Kreditspiegel · Zahlungen [Tilgungspläne, Zins & Tilgung je Quartal, Sondertilgungen] · Refinanzierung [Refinanzierung, Bankangebote] · Zinsrisiko [Zinsrisiko, Zinsanpassungen, Referenzzinsen] · Sicherheiten [Sicherheiten, Beleihungsreserve] |
| **Analyse** | Auswertungen · Szenarien · Märkte · Stichtagsvergleich · KI [KI-Vorschlag, Fragen an die KI, KI-Analyse] · Hilfe [Hilfe, Glossar] |
| **Dokumente und Berichte** | Dokumente [Dokumenten-Checkliste, Posteingang, Archiv (GoBD)] · Datenraum [Datenraum, Transaktionsräume] · Dateien und Importe · Fehlende Daten · Berichte [Berichte, Berichtsvorlagen] |
| **Verwaltung** | Benutzer und Rechte · Änderungsprotokoll · Einstellungen [Einstellungen, Anmeldung (SSO), Branding, API-Schlüssel, Anmeldeprotokoll] |

![Neue Navigation: Ebene „Häuser“, Reiter „Investitionen“ mit Unterseiten](bilder/15-navigation-neu.jpg)

Klassisch bleibt wie bisher: links Überblick, Hausverwaltung, Finanzierung, Dokumente, Analyse, Investorenportal und Verwaltung, oben alle Reiter der Gruppe. Finanzen, Gesellschafter und Waterfall stehen in beiden Varianten an der einzelnen Gesellschaft, Gutachten am einzelnen Haus. Covenants (am Kredit und auf der Startseite) und Mietrückstände (in der Mieterliste) haben keine eigene Seite.

### 2.0a Design: Klassisch, Warm, Modern

Oben rechts wählt jeder Benutzer „Design: Klassisch / Warm / Modern“. Das Design wirkt sofort, wird je Benutzer gespeichert und gilt auch für PDFs (One-Pager, Berichte, Covenant-Nachweis, Quartalsbericht, Ausdruck über „PDF“) und Excel-Exporte. Es ändert nur Farben, Schrift und Abstände: Zahlen, Berechnungen, Rundungen, Inhalte und Navigation sind in allen drei Designs gleich (geprüft mit dem Textvergleich von 14 Seiten je Demo-Mandant vor und nach der Änderung, in allen drei Designs ohne Abweichung). Die Bedeutungsfarben (Wohnen, Gewerbe, Stellplatz, gut/Warnung/schlecht, Änderungen) sind überall gleich.

- **Klassisch** (Voreinstellung): viel Weiß, Dunkelblau als Akzent, feine graue Linien, weiße Kennzahl-Karten mit dünnem Rahmen.
- **Warm**: Sand- und Steintöne, Bronze als Akzent, Seitentitel in Serifenschrift, Kennzahlen mit schmaler Akzentlinie links statt Karten.
- **Modern**: weiß und luftig, große Kennzahlen in sanft getönten Karten (je Kennzahl eine Tönung) mit Verlaufslinie der letzten 12 Monate, größere Abstände, runde Ecken.

In allen Designs steht unter den wichtigsten Kennzahlen (Übersicht, Gesellschaft, Haus) klein der Vorjahreswert (gleicher Tag ein Jahr früher, gerechnet wie das Diagramm „Entwicklung“, mit ⓘ) und die Spanne der Covenant-Grenzen aus den Kreditverträgen. Tabellen zeigen Ziffern gleich breit und Zahlen rechtsbündig.

![Übersicht in Klassisch, Warm und Modern (von links)](bilder/design/drei-uebersicht.jpg)

![Gesellschaftsliste in Klassisch, Warm und Modern](bilder/design/drei-gesellschaften.jpg)

![Hausdetail in Klassisch, Warm und Modern](bilder/design/drei-haus.jpg)

### 2.1 Überblick

![Startseite mit „Seit deinem letzten Login“ und den Kennzahlen des Portfolios](bilder/01-startseite.jpg)

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Kennzahlen (Startseite) | Zeigt Verkehrswert, Restschuld, LTV, Mieten, Leerstand, DSCR und alle Warnungen. | Ein Blick reicht für den Stand des ganzen Bestands. | Überblick → Kennzahlen | fertig |
| Seit deinem letzten Login | Zeigt neue Importe, geänderte Kennzahlen, neue Warnungen und fällige Fristen. | Man sieht sofort, was sich getan hat. | Überblick → Kennzahlen (oben) | fertig |
| Auswertungen: Verlauf | Zeichnet LTV, DSCR, Restschuld, Verkehrswert, Mieten und Leerstand über fünf Jahre, mit Covenant-Linie. | Entwicklungen und Abstände zur Bankgrenze werden sichtbar. | Analyse → Auswertungen → Verlauf | fertig |
| Auswertungen: Karte | Zeigt alle Häuser auf einer Deutschlandkarte, Farbe nach Status. | Problemfälle und Schwerpunkte sind auf einen Blick erkennbar. | Analyse → Auswertungen → Karte | fertig |
| Auswertungen: Ampel-Matrix | Zeigt je Gesellschaft sechs Ampeln: LTV, DSCR, Leerstand, Rückstand, Zinsbindung, Liquidität. | Die kritischen Gesellschaften stehen oben. | Analyse → Auswertungen → Ampel-Matrix | fertig |
| Auswertungen: Brücken | Führt von der möglichen Miete über Leerstand, Zinsen und Tilgung zum Cashflow. | Man sieht, wo das Geld bleibt. | Analyse → Auswertungen → Brücken | fertig |
| Auswertungen: Fälligkeiten und Zins | Zeigt die Restschuld je Fälligkeitsjahr und die Mehrkosten bei +1, +2 und +3 Prozentpunkten Zins. | Refinanzierungsbedarf und Zinsrisiko sind planbar. | Analyse → Auswertungen → Fälligkeiten und Zins | fertig |
| Auswertungen: Verteilungen | Verteilt Wert und Miete nach Stadt, Gesellschaft, Nutzungsart und Bank, mit Klumpenrisiko. | Abhängigkeiten von einer Bank oder einem Mieter fallen auf. | Analyse → Auswertungen → Verteilungen | fertig |
| Auswertungen: Vergleich | Stellt zwei Gesellschaften oder zwei Häuser nebeneinander, mit Differenz. | Stärken und Schwächen werden direkt vergleichbar. | Analyse → Auswertungen → Vergleich | fertig |
| Einklappen (Minus/Plus) | Jeder Abschnitt mit Überschrift (z. B. „Seit deinem letzten Login“) und jede größere Tabelle (mehr als 10 Zeilen) hat oben rechts ein Minus zum Einklappen und ein Plus zum Aufklappen; der Zustand wird je Ansicht im Browser gemerkt. | Lange Seiten werden übersichtlich, man blendet aus, was man gerade nicht braucht. | auf allen Seiten, Knopf oben rechts am Abschnitt bzw. über der Tabelle | fertig: gemerkt wird je Browser (nicht je Benutzer); beim Drucken und im PDF ist immer alles aufgeklappt; Abschnitte ohne Überschrift und kleine Tabellen haben keinen Knopf |
| Präsentationsmodus | Zeigt die Ansicht groß, ohne Seitenleiste und ohne Bearbeiten-Elemente. | Geeignet für Beamer und Termine. | Knopf „Präsentation“ oben rechts, Esc beendet | fertig |
| Gesellschaften | Listet alle Gesellschaften mit Häusern, Kennzahlen und Ampel. | Jede Gesellschaft ist mit einem Klick erreichbar. | Gesellschaften → Gesellschaften | fertig |
| One-Pager (PDF) | Erzeugt eine Seite mit Foto, Kennzahlen, Diagrammen, Krediten und Status. | Fertige Unterlage für Bank- und Investorentermine. | Gesellschaft oder Haus öffnen → „One-Pager (PDF)“ | fertig |
| Verkaufswasserfall | Rechnet vom Verkaufspreis über Kosten und Kreditablösung zum Erlös je Gesellschafter. | Jeder Gesellschafter sieht, was ihm bei einem Verkauf bleibt. | Gesellschaft öffnen → „Waterfall“ | fertig |
| Portfolios | Fasst Gesellschaften zu Portfolios zusammen und vergleicht sie. | Teilbestände lassen sich getrennt steuern. | Portfolios → Portfolios | fertig |
| Beteiligte | Zeigt, wer an welcher Gesellschaft beteiligt ist. | Die Struktur ist nachvollziehbar. | Portfolios → Beteiligte | fertig |
| Bewertung | Zeigt Gutachten und Marktwerte je Haus im Zeitverlauf, Boden und Gebäude getrennt. | Wertentwicklung ist belegt. | Häuser → Bewertung | fertig |
| Marktvergleich | Stellt eigene Miete, Rendite und Zinsen neben erfasste Marktdaten. | Man erkennt Mietpotenzial. | Häuser → Marktvergleich | fertig |
| Märkte | Zeigt den Bestand je Stadt neben Marktdaten aus öffentlichen Quellen. | Standorte lassen sich einordnen. | Analyse → Märkte | teilweise: der Abruf öffentlicher Marktdaten läuft nur auf Knopfdruck und braucht Internetzugang |
| Kapitalkonten | Führt Einzahlungen, Ausschüttungen und Saldo je Gesellschafter. | Der Stand je Gesellschafter ist jederzeit klar. | Gesellschaften → Kapitalkonten | fertig |
| Investorenrenditen | Rechnet IRR, Multiple und Cash-on-Cash, realisiert und inklusive aktuellem Wert; beide Tabellen (je Gesellschaft, je Investor) seitenweise mit 100 Zeilen, Suche nach Gesellschaft oder Investor, Sortierung per Spaltenklick über alle Seiten, Seite/Sortierung/Suche in der Adresse. | Investoren sehen ihre Rendite nachvollziehbar, auch bei sehr vielen Gesellschaftern bleibt die Seite schnell und übersichtlich. | Portfolios → Investorenrenditen | fertig: eine Gesellschaft wird mit ihren Gesellschaftern nie auf zwei Seiten geteilt; die Kacheln oben gelten immer für das ganze Portfolio, auch während einer Suche |
| Kapitalabrufe | Ruft Kapital anteilig bei den Gesellschaftern ab und verfolgt den Eingang. | Offene Einzahlungen sind sichtbar. | Gesellschaften → Kapitalabrufe | fertig |
| Plan/Ist | Vergleicht das Budget mit dem Jahresabschluss und erklärt Abweichungen. | Abweichungen fallen früh auf. | Gesellschaften → Plan/Ist | fertig |
| Budget je Haus | Plant Einnahmen und Kosten je Haus und Jahr. | Die Planung beginnt beim einzelnen Haus. | Häuser → Investitionen → Budget je Haus | fertig |
| Fristen | Zeigt alle Termine: Zinsbindung, Zinsanpassung variabler Kredite, Kreditende, Covenant-Test, Sondertilgung, Mietende, Energieausweis; die Warnung „Mietrückstand über 2 Monatsmieten“ und die Anfrage an die Hausverwaltung nennen zusätzlich die Entwicklung zum Vormonat. | Keine Frist geht verloren. | Überblick → Fristen | fertig |
| Aufgaben | Macht aus Warnungen und Fristen Aufgaben mit Zuständigem. | Offene Punkte werden abgearbeitet. | Überblick → Aufgaben | fertig |
| Notizen und Kommentare | Notizen an Gesellschaft, Haus, Kredit, Mieter und Dokument, auf Wunsch zu einer bestimmten Zahl (kleines Stift-Symbol neben der Zahl), mit Verfasser, Datum, optionaler Fälligkeit (erscheint im Fristen-Kalender), erwähnter Person und Aufgabe; Sichtbarkeit je Notiz: intern oder zusätzlich für gewählte Gruppen. | Absprachen und Erklärungen stehen direkt an der Zahl oder am Objekt und gehen nicht in E-Mails verloren; Investoren und Hausverwaltungen sehen interne Notizen nie. | Karte „Notizen“ unten auf den Seiten von Gesellschaft, Haus, Kredit, Mieter und Dokument; Stift ✎ neben einer Zahl; Überblick → Notizen (Filter Gesellschaft, Art, Textsuche, „An mich“, Fälligkeit) | fertig: Stift-Symbol an den Kennzahl-Kacheln von Haus und Gesellschaft sowie an Restschuld und Zinssatz des Kredits, an anderen Zahlen über die Auswahl „Bezieht sich auf Zahl“; schreiben nur Admins und Mitarbeiter; es wird nichts verschickt, Erwähnte finden die Notiz unter „An mich“; die Übersicht braucht das Recht „Übersicht“ |
| Stichtags-Ansicht („Stand zum“) | Oben in jeder Ansicht lässt sich ein früherer Tag wählen (Datum oder Schnellwahl: letztes Monats-, Quartals-, Jahresende); alle Ansichten, Kennzahlen, Diagramme und Exporte rechnen dann mit dem letzten bis dahin gültigen Wert, ein Hinweisbalken zeigt „Ansicht zum …“, nichts ist änderbar. „Stichtage vergleichen“ stellt zwei Stichtage nebeneinander, mit Differenz, gesamt und je Gesellschaft. | Der Stand zum Jahresende oder Quartalsende lässt sich jederzeit wieder aufrufen und mit heute vergleichen, ohne dass heutige Werte in die Vergangenheit rutschen. | oben „Stand zum“ · Analyse → Stichtagsvergleich | teilweise: Verkehrswerte, Gutachten, Kredite, Salden, Buchungen, Kontostände, Investitionen, Kapitalbewegungen und der Hausbestand gelten zum Stichtag; Mieten kommen aus der letzten vollständigen Mieterliste bis zum Stichtag, ohne Liste steht „unbekannt“; Mietrückstände sind in der Vergangenheit „unbekannt“; Stammdaten (Flächen, Vertragsdaten, Zinssatz), Dokumente, Aufgaben, Notizen und eingefrorene Berichte zeigen ihren letzten Stand; die Mieter- und Vertragslisten zeigen die Vertragsmieten |
| Fehlende Daten | Listet fehlende Werte und Unterlagen, nach Wichtigkeit, mit Weg zum Nachtragen. | Datenlücken werden gezielt geschlossen. | Dokumente und Berichte → Fehlende Daten | fertig |
| Berichte | Erzeugt Bankbericht, Quartalsbericht und eigene Vorlagen, eingefroren und mit Vier-Augen-Freigabe. | Berichte sind schnell fertig und später unverändert abrufbar. | Dokumente und Berichte → Berichte | fertig |

![Verlauf für eine schwache Gesellschaft: der LTV liegt über der Covenant-Linie](bilder/02-verlauf-isarhoefe.jpg)

![Ampel-Matrix: die kritischen Gesellschaften stehen oben](bilder/03-ampel-matrix.jpg)

![Karte aller Häuser, Farbe nach Status](bilder/04-karte.jpg)

### 2.2 Hausverwaltung

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Häuser | Führt Häuser mit Einheiten, Verkehrswerten, Fotos und Investitionen. | Alle Angaben zum Haus stehen an einer Stelle. | Häuser → Häuser | fertig |
| Einheiten | Listet alle Einheiten mit Fläche, Mieter und Miete. | Mieten und Flächen sind schnell geprüft. | Mieter und Einheiten → Einheiten | fertig |
| Leerstände | Zeigt aktuelle und frühere Leerstände mit erwarteter Miete. | Der Mietausfall durch Leerstand ist beziffert. | Mieter und Einheiten → Leerstände | fertig |
| Mieter | Führt Mietverhältnisse mit Ist-Miete, Soll-Miete und Rückstand; beim Rückstand steht die Entwicklung zum Vormonat (Pfeil, Farbe, Tooltip). | Rückstände und Vertragsdaten sind im Blick. | Mieter und Einheiten → Mieter | fertig |
| Rückstände mit Vormonatsvergleich | Zeigt je Mieter den Rückstand aktuell und im Vormonat (oder vor 3, 6, 12 Monaten bzw. einem frei gewählten Monat), die Veränderung in € und in Monatsmieten, den Rückstand in Monatsmieten, seit wann ununterbrochen im Rückstand und einen Verlauf der letzten 12 Monate; Filter „gestiegen“, „neu“, „über 2 Monatsmieten“, „länger als 3 Monate“, Summenzeile mit Anzahl je Entwicklung. | Man sieht sofort, wo sich Rückstände aufbauen, und nicht nur, wo sie bestehen. | Mieter und Einheiten → Rückstände | fertig; Monatsmieten = Rückstand ÷ Ist-Miete (zahlt der Mieter nichts: ÷ Soll-Miete, gekennzeichnet), gleiche Basis wie die Fristen-Warnung „über 2 Monatsmieten“. Ohne Mieterliste mit Rückstandsspalte im Vergleichsmonat steht „unbekannt“. Ältere Mieterlisten aus früheren Importen haben keine Rückstandswerte. |
| Indexmieten | Rechnet fällige Anpassungen aus dem Verbraucherpreisindex. | Keine mögliche Erhöhung wird übersehen. | Mieter und Einheiten → Mieterhöhungen → Indexmieten | fertig |
| Serienbriefe | Erstellt Briefe an Mieter aus Vorlagen, mit Vorschau und PDF. | Mieterhöhungen gehen schneller raus. | Mieter und Einheiten → Mieterhöhungen → Serienbriefe | fertig |
| Anfragen an Hausverwaltungen | Schreibt E-Mails an Hausverwaltungen aus Vorlagen, mit Vorschau. Gesendet wird nur auf Klick. | Rückfragen sind dokumentiert, nichts geht automatisch raus. | Mieter und Einheiten → Mieterhöhungen → Anfragen an Hausverwaltungen | teilweise: lokal geht die Post in ein Test-Postfach, echter Versand braucht einen Mailserver |
| Gewerbe | Zeigt Gewerbeeinheiten mit Laufzeiten und Mieten. | Auslaufende Gewerbeverträge fallen auf. | Mieter und Einheiten → Gewerbe und Stellplätze → Gewerbe | fertig |
| Stellplätze | Zeigt Stellplätze mit Fläche, Stückzahl und Miete. | Stellplätze verfälschen die Wohnkennzahlen nicht. | Mieter und Einheiten → Gewerbe und Stellplätze → Stellplätze | fertig |
| Investitionen | Führt Maßnahmen mit Budget, Kosten und Rendite aus Mehrmiete. | Man sieht, ob sich eine Maßnahme lohnt. | Häuser → Investitionen | fertig |
| Energie/ESG | Führt Energieausweise und Verbräuche je Haus. | Ablaufende Ausweise und schlechte Klassen fallen auf. | Häuser → Energie/ESG | fertig |
| Instandhaltung | Plant Bauteile mit Zyklus und Kosten. | Große Ausgaben kommen nicht überraschend. | Häuser → Investitionen → Instandhaltung | fertig |
| Hausverwaltungen | Zeigt je Verwaltung ihre Häuser und die Leerstandsentwicklung. | Verwaltungen lassen sich vergleichen. | Mieter und Einheiten → Hausverwaltungen | fertig |
| Verlauf der Jahresnettokaltmiete (Haus) | Diagramm „Jahresnettokaltmiete (Soll) im Zeitverlauf“ aus allen gespeicherten Mieterlisten seit Ankauf (je Stand Soll-Monatsmieten der vermieteten Einheiten × 12), Zeitraum 12 Monate, 3 Jahre oder seit Ankauf, Ist-Linie einblendbar, Tooltip mit Wert, Stichtag und Quelle. | Mietsteigerungen, Minderungen und Einbrüche eines Hauses sind auf einen Blick sichtbar und belegt. | Häuser → Häuser → Haus öffnen → Karte „Jahresnettokaltmiete (Soll) im Zeitverlauf“ | fertig; fehlende Stände bleiben eine Lücke (Abstand über dem Doppelten des üblichen, mindestens 45 Tage), reine Leerstandslisten haben keinen Wert, Stände mit fehlenden Mieten sind als unvollständig (hohler Punkt) markiert |
| Spalte „Notizen“ mit Schnelleingabe | In den Listen Einheiten, Mieter und Leerstand zeigt eine Spalte die neueste Notiz der Einheit gekürzt (voller Text im Tooltip) und die Anzahl weiterer; Klick in die Zelle öffnet ein Eingabefeld, Enter speichert eine interne Notiz mit Verfasser und Datum. Filter „mit Notiz“ / „ohne Notiz“. | Stand und Absprachen zu Leerständen stehen direkt in der Liste, ohne Seitenwechsel. | Mieter und Einheiten → Einheiten, Mieter oder Leerstände → Spalte „Notizen“ | fertig; Notizen hängen an der Einheit und erscheinen auch unter Überblick → Notizen und am Haus; schreiben dürfen Admins und Mitarbeiter mit Recht „Häuser“, kein Bearbeiten-Modus nötig |
| Mietänderungen und befristete Minderungen | Erkennt jede Änderung der Soll-Miete aus den Mieterlisten und ordnet ihr eine Art zu (Mieterhöhung, Indexanpassung, Staffel, Mieterwechsel, Korrektur, befristete Minderung, Ende der Minderung); zeigt „Letzte Mietänderung: Datum, von X € auf Y €, Art“ bei der Ausgangsmiete und den Verlauf je Mietverhältnis. Sinkt die Miete und kehrt innerhalb von 12 Monaten auf den alten Wert zurück, wird „befristete Minderung“ vorgeschlagen, ein unerklärter Rückgang als „Mietrückgang prüfen“ markiert; Bestätigen oder Korrigieren (mit Grund, Zeitraum, Notiz) per Klick, gespeichert mit Datum und Benutzer. | Minderungen verfälschen weder die Frist noch die Kappungsgrenze; laufende Minderungen fallen bei „Mieterhöhung möglich“ auf. | Mieter und Einheiten → Mieter → Mietverhältnis → Karte „Mietänderungen“; Hinweise auch in Mieter, Fristen, Indexmieten, Serienbriefe | fertig; Minderungen zählen nicht als letzte Mietänderung und setzen die Frist nicht neu, Grundlage für Mieterhöhung, Kappungsgrenze und Marktvergleich ist die vertragliche Miete ohne Minderung; Mieter mit laufender Minderung sind markiert und keine normalen Kandidaten. Eine Minderung ohne erkannte Änderung in den Mieterlisten lässt sich noch nicht von Hand anlegen. Die Regeln zu Frist und Kappungsgrenze vor echtem Einsatz rechtlich prüfen lassen. |

![Ein Haus mit Kennzahlen, Einheiten und dem Knopf für den One-Pager](bilder/06-haus.jpg)

### 2.3 Finanzierung

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Kredite | Listet alle Kredite mit Bank, Zins, Zinsbindung und belegter Restschuld. | Die gesamte Finanzierung steht in einer Liste. | Finanzierung → Kredite | fertig |
| Kreditspiegel | Zeigt je Kredit und Monat Bank, Gesellschaft, Häuser, belegte Restschuld im Vergleichsmonat und aktuell mit Veränderung, Zins und Tilgung laut Bank (Buchungen) und laut Tilgungsplan, die Abweichung Bank − Plan in € (Zins, Tilgung, Restschuld, ab 1 € rot, ⓘ mit Herleitung) sowie Zinssatz, fest/variabel und Zinsbindung; Markierungen „Abweichung vom Plan“, „Buchung fehlt“, „Sondertilgung“, „kein Tilgungsplan hinterlegt“ (Plan-Spalten dann „unbekannt“). Monat frei wählbar (Voreinstellung letzter vollständiger Monat), Vergleich mit jedem früheren Monat, Summen je Gesellschaft und gesamt, Filter nach Markierung, Bank und Gesellschaft, je Kredit aufklappbarer Monatsverlauf der letzten 12 Monate (Bank gegen Plan). Abweichungen und fehlende Buchungen des letzten vollständigen Monats stehen als Hinweis in der Arbeitsliste der Startseite. | Fehler der Bank, fehlende Kontoauszüge und Sondertilgungen fallen jeden Monat sofort auf, mit Beleg und Betrag. | Finanzierung → Kreditspiegel | fertig (Plan nur aus hinterlegten Tilgungsplänen, ohne Plan wird nichts geschätzt; die Hinweise zählen nicht für die Ampel je Gesellschaft) |
| Kreditseite | Zeigt Salden je Jahr, Buchungen, Covenants, Sicherheiten und Tilgungsplan. | Jeder Kredit ist bis zum Beleg nachvollziehbar. | Finanzierung → Kredite → Kredit anklicken | fertig |
| Covenant-Nachweis | Erzeugt ein PDF mit allen Covenants eines Kredits zum Stichtag. | Der Nachweis für die Bank ist in Minuten fertig. | Kreditseite → „Covenant-Nachweis“ | fertig |
| Refinanzierung | Zeigt auslaufende Zinsbindungen und Laufzeiten mit Vorlauf und nötigen Unterlagen. | Anschlussfinanzierungen werden rechtzeitig vorbereitet. | Finanzierung → Refinanzierung | fertig |
| Zinsrisiko | Zeigt Durchschnittszins, Bindung, Anteile fest und variabel und Mehrkosten bei Zinsanstieg. | Das Zinsrisiko ist in Euro greifbar. | Finanzierung → Zinsrisiko | fertig |
| Zinsanpassungen | Zeigt je variablem Kredit den nächsten Anpassungstermin (aus Vertrag: Abstand und ein Termin, sonst aus dem Referenzzins und der Auszahlung abgeleitet), den Referenzzins heute, Marge und Floor, den aktuellen Satz (Fixing am letzten Termin) und als Prognose zum heutigen Referenzzins den neuen Zinssatz, die neue Rate bzw. Zinslast und die Veränderung je Rate und je Jahr. Termine stehen im Fristenkalender und in den nächsten 90 Tagen als Hinweis in der Arbeitsliste. Floor, Abstand und Termin sind neue Felder am Kredit. | Steigende Zinslasten variabler Kredite sind vor dem Termin in Euro sichtbar. | Finanzierung → Zinsrisiko → Zinsanpassungen | fertig (Prognose nimmt an, dass der Referenzzins bis zum Termin gleich bleibt; Annuität: Rate bleibt, nur der Zinsanteil ändert sich) |
| Sondertilgungen | Zeigt je Kredit, was im Jahr erlaubt, genutzt und noch offen ist. | Sondertilgungsrechte verfallen nicht ungenutzt. | Finanzierung → Zahlungen → Sondertilgungen | fertig |
| Sicherheiten | Führt Grundschulden, Bürgschaften und Abtretungen je Haus und Kredit. | Freie Sicherheiten sind erkennbar. | Finanzierung → Sicherheiten | fertig |
| Beleihungsreserve | Rechnet die mögliche Nachfinanzierung bis zu einem Ziel-LTV. | Man sieht, wo noch Finanzierungsspielraum ist. | Finanzierung → Sicherheiten → Beleihungsreserve | fertig |
| Bankangebote | Liest Angebote aus und vergleicht sie mit Gesamtkosten und Effektivzins. | Das beste Angebot ist belegt. | Finanzierung → Refinanzierung → Bankangebote | fertig |
| Tilgungspläne | Zeigt die hinterlegten Tilgungspläne je Kredit. | Plan und Ist lassen sich vergleichen. | Finanzierung → Zahlungen → Tilgungspläne | fertig |
| Zins & Tilgung je Quartal | Zeigt je Quartalsende Zinsen, Tilgung und Zinsen + Tilgung je Kredit, Gesellschaft und Portfolio: vergangene Monate aus gebuchten Ist-Zahlungen, kommende als Plan aus Tilgungsplan bzw. Konditionen; Sondertilgungen und Schlusszahlungen getrennt, fehlende Kontoauszüge als Lücke. | Man sieht vorab, wie viel zum Quartalsende abgebucht wird, und kann die Liquidität danach planen. | Finanzierung → Zahlungen → Zins & Tilgung je Quartal | fertig (Plan nach Ende der Zinsbindung rechnet mit dem bisherigen Zinssatz und ist als „Annahme“ markiert) |
| Liquidität | Plant zwölf Monate je Gesellschaft aus Mieten, Kapitaldienst, Investitionen und Ausschüttungen. | Engpässe sind Monate vorher sichtbar. | Gesellschaften → Liquidität | fertig |
| Ausschüttungen | Prüft geplante Ausschüttungen gegen Liquidität, Sperren und Covenants. | Keine Ausschüttung verletzt eine Bankauflage. | Gesellschaften → Ausschüttungen | fertig |
| Referenzzinsen | Führt Euribor und andere Referenzzinsen mit Stand. | Variable Kredite rechnen mit aktuellen Sätzen. | Finanzierung → Zinsrisiko → Referenzzinsen | fertig |
| Szenarien | Rechnet Was-wäre-wenn-Fälle, z. B. Zinsanstieg oder Mietentwicklung. | Entscheidungen lassen sich vorab prüfen. | Analyse → Szenarien | fertig |
| Ankaufsprüfung | Rechnet ein neues Objekt durch und zeigt die Wirkung auf LTV und DSCR. | Ein Ankauf wird vor der Entscheidung bewertet. | Häuser → Ankauf und Exit → Ankaufsprüfung | fertig |
| Exit | Rechnet den Verkauf eines Hauses: Preis, Kosten, Ablöse, Erlös. | Der Verkaufserlös ist vorab bekannt. | Häuser → Ankauf und Exit → Exit | fertig |
| DCF | Rechnet den Ertragswert aus künftigen Reinerträgen. | Der Gutachtenwert lässt sich gegenprüfen. | Häuser → Bewertung → DCF | fertig |
| KI-Vorschlag | Schlägt Maßnahmen je Haus vor. Zahlen kommen aus der App, nicht von der KI. | Ideen zur Wertsteigerung, mit Bestätigung. | Analyse → KI → KI-Vorschlag | teilweise: braucht einen KI-Schlüssel, ohne Schlüssel nur Beispielmodus |

![Kredite mit Bank, Zins, Zinsbindung und belegter Restschuld](bilder/07-kredite.jpg)

![Fälligkeiten je Jahr und Zins-Sensitivität](bilder/14-faelligkeiten.jpg)

![Liquiditätsplanung über zwölf Monate](bilder/12-liquiditaet.jpg)

### 2.4 Dokumente

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Posteingang | Nimmt Dokumente entgegen und schlägt die Zuordnung vor. Übernommen wird nach Bestätigung. | Dokumente landen am richtigen Ort. | Dokumente und Berichte → Dokumente → Posteingang | teilweise: Empfang per E-Mail braucht ein echtes Postfach, Hochladen funktioniert |
| Dokumenten-Checkliste | Zeigt die Pflichtdokumente je Gesellschaft, Haus und Kredit. | Man sieht, was für Bank oder Verkauf noch fehlt. | Dokumente und Berichte → Dokumente → Dokumenten-Checkliste | fertig |
| Datenraum | Packt alle Unterlagen geordnet als ZIP mit Inhaltsverzeichnis. | Der Datenraum für Bank oder Käufer ist in Minuten fertig. | Dokumente und Berichte → Datenraum | fertig |
| Transaktionsräume | Gibt Unterlagen über einen persönlichen Link frei und protokolliert Zugriffe. | Käufer und Banken erhalten kontrollierten Zugang. | Dokumente und Berichte → Datenraum → Transaktionsräume | fertig |
| Archiv (GoBD) | Archiviert Dokumente unveränderbar mit Prüfsumme und Frist. | Aufbewahrungspflichten werden erfüllt. | Dokumente und Berichte → Dokumente → Archiv (GoBD) | fertig |
| Dateien und Importe | Lädt Mieterlisten, Kreditbuchungen, Kontoauszüge, Leerstandslisten und DATEV-Listen. | Daten kommen ohne Abtippen in die App. | Dokumente und Berichte → Dateien und Importe | fertig |
| Vertragsauslese | Liest Angaben aus Kredit- und Mietverträgen und legt sie zur Bestätigung vor. | Verträge müssen nicht abgetippt werden. | Kredit oder Mietverhältnis öffnen → „Vertrag auslesen“ | teilweise: braucht einen KI-Schlüssel |

![Importe mit Verlauf: jede Datei wird vor der Übernahme geprüft](bilder/11-import.jpg)

### 2.5 Analyse

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Fragen an die KI | Beantwortet Fragen in eigenen Worten mit Tabellen und Diagrammen aus den gespeicherten Daten. | Antworten ohne Suchen. Die KI rechnet nicht selbst. | Analyse → KI → Fragen an die KI | teilweise: braucht einen KI-Schlüssel, ohne Schlüssel nur Beispielfragen |
| KI-Analyse | Analysiert eine Gesellschaft auf Knopfdruck, mit Beleg je Aussage. | Schneller Überblick über Risiken. | Analyse → KI → KI-Analyse | teilweise: braucht einen KI-Schlüssel |
| Glossar | Erklärt alle Fachbegriffe und Abkürzungen. | Jeder versteht die Zahlen. | Analyse → Hilfe → Glossar | fertig |
| Hilfe | Zeigt diese Funktionsübersicht als PDF. | Neue Nutzer finden sich zurecht. | Analyse → Hilfe | fertig |
| Suche | Findet Gesellschaften, Häuser, Mieter, Kredite und Dokumente. | Alles ist mit wenigen Tasten erreichbar. | Suchfeld unten links oder Strg+K | fertig |
| Export | Gibt jede Ansicht als Excel oder PDF aus, mit Quellen. | Zahlen lassen sich weitergeben. | Knöpfe „Excel“ und „PDF“ oben rechts | fertig |

### 2.6 Investorenportal

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Investorenportal | Zeigt Investoren ihre Beteiligungen, ihr Kapitalkonto und freigegebene Berichte. | Investoren informieren sich selbst. | Portfolios → Investorenportal | fertig |
| Investoren (CRM) | Führt Investoren mit Ansprechpartnern und Kontaktverlauf. | Die Investorenpflege ist dokumentiert. | Portfolios → Investoren (CRM) | fertig |

Die App verschickt nie automatisch etwas an Investoren. Berichte werden erst nach Freigabe sichtbar.

### 2.7 Verwaltung

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Benutzer und Rechte | Legt Gruppen fest, schaltet Bereiche und Reiter frei und gibt Daten frei. | Jeder sieht nur, was er sehen soll. | Verwaltung → Benutzer und Rechte | teilweise: Benutzer anlegen und Passwort ändern fehlt noch in der Oberfläche |
| Ausschnitt je Bereich | Legt je Gruppe oder Benutzer und je Bereich fest, für welchen Ausschnitt die Rechte gelten: alles, bestimmte Portfolios, Gesellschaften, Häuser oder alle Häuser einer Hausverwaltung. | Zum Beispiel sieht ein Gutachter alle Häuser, Bewertungen aber nur für die Häuser einer Hausverwaltung; die engere Regel gewinnt, ein Wechsel der Hausverwaltung wirkt ab dem Wechseldatum. | Verwaltung → Benutzer und Rechte → unter dem Schalter auf „alles“ oder „Ausschnitt“ klicken | fertig: Bewertungen und Dokumente werden überall begrenzt (auch Suche, Exporte, Berichte, KI). Bei den übrigen Bereichen gilt der Ausschnitt für deren Ansichten sowie für Übersicht, Suche, Berichte und KI; Listen der Einheiten, Gewerbe und Stellplätze folgen dem Ausschnitt „Häuser“. Demo-Nutzer: gutachter@cr-demo.local und sued@cr-demo.local |
| Ansicht als … | Zeigt die App so, wie ein anderer Benutzer sie sieht. | Rechte lassen sich sicher prüfen. | Verwaltung → Benutzer und Rechte → „Ansicht als“ | fertig |
| Demo zurücksetzen | Baut den Demo-Mandanten mit einem Knopf neu auf (Daten, Dokumente, Notizen, Aufgaben, Szenarien); der Mandantenname muss zur Sicherheit eingetippt werden. | Nach jeder Vorführung ist die Demo wieder im Ausgangszustand, andere Mandanten und Benutzerkonten bleiben unberührt. | Verwaltung → Benutzer und Rechte → „Demo zurücksetzen“ | fertig: nur für Admins und nur im Mandanten „CR Demo Immobilien GmbH“ (als Demo gekennzeichnet), dauert etwa eine Minute |
| Anmeldeprotokoll | Zeigt Anmeldungen und gesperrte Zugänge. | Fehlversuche fallen auf. | Verwaltung → Einstellungen → Anmeldeprotokoll | fertig |
| Navigation neu / klassisch | Schaltet zwischen der neuen Navigation nach Ebenen und der bisherigen Navigation um; wirkt sofort und wird je Benutzer gespeichert. | Wer die alte Gliederung gewohnt ist, behält sie; Adressen, Favoriten und „zuletzt angesehen“ gelten in beiden. | Schalter „Navigation“ unten in der Seitenleiste | fertig |
| Einstellungen: Voreinstellung der Navigation | Legt für den Mandanten fest, welche Navigation Benutzer sehen, die nicht selbst umgeschaltet haben (Standard: neu); steht im Änderungsprotokoll. | Der Admin entscheidet, womit neue Benutzer starten. | Verwaltung → Einstellungen | fertig |
| Design Klassisch / Warm / Modern | Schaltet das Aussehen um (Farben, Schrift, Abstände, Kennzahl-Karten, Diagrammfarben); wirkt sofort, wird je Benutzer gespeichert und gilt auch für PDFs und Excel-Exporte. | Jeder arbeitet im Stil, der ihm liegt; Zahlen und Inhalte bleiben in allen Designs gleich. | Schalter „Design“ oben rechts | fertig: Serienbriefe an Mieter bleiben bewusst neutral; Verlaufslinien nur bei Verkehrswert, Restschuld und Soll-Miete (dort gibt es Monatswerte) |
| Einstellungen: Voreinstellung des Designs | Legt für den Mandanten fest, welches Design Benutzer sehen, die nicht selbst gewählt haben (Standard: Klassisch); steht im Änderungsprotokoll. | Der Admin bestimmt den Auftritt für alle neuen Benutzer. | Verwaltung → Einstellungen | fertig |
| Vorjahr und Covenant-Grenze unter Kennzahlen | Zeigt klein unter Verkehrswert, Restschuld und Soll-Miete den Wert ein Jahr früher und unter LTV/DSCR die Spanne der Covenant-Grenzen der Kredite. | Entwicklung und Abstand zur Vertragsgrenze auf einen Blick, ohne in die Kreditseiten zu wechseln. | Überblick → Kennzahlen; Gesellschaft; Haus | fertig: Vorjahr der Restschuld nicht je Haus (Kredite mehrerer Häuser), dort nur Covenant-Grenzen |
| Änderungsprotokoll | Zeigt, wer wann was geändert hat. | Jede Änderung ist nachvollziehbar. | Verwaltung → Änderungsprotokoll | fertig |
| Bearbeiten-Modus | Macht Ausgangswerte in der Ansicht änderbar, mit Quelle und Verlauf. | Korrekturen gehen schnell und bleiben nachvollziehbar. | Schalter „Bearbeiten“ oben rechts | fertig |
| Start im Browser ohne Installation | Startet die App in GitHub Codespaces mit Demo-Daten. | Vorführen ohne eigene Installation. | README, Abschnitt „Start im Browser ohne Installation“ | teilweise: in der Entwicklungsumgebung geprüft, noch nicht in einem echten Codespace |

![Benutzer und Rechte](bilder/13-rechte.jpg)

---

## 3. Wer sieht was

| Bereich | Admin | Mitarbeiter | Hausverwaltung | Investor | Bank |
| --- | --- | --- | --- | --- | --- |
| Kennzahlen und Auswertungen | alles | alles | nein | lesen, nur eigene Gesellschaften | lesen, nur freigegebene Gesellschaften |
| Gesellschaften, Kredite, Liquidität | alles | alles | nein | lesen | lesen, ohne Kapitalkonten und Ausschüttungen |
| Häuser und Einheiten | alles | alles | nein | lesen | lesen, ohne einzelne Mieter |
| Mieter, Mieternamen, Rückstände | alles | alles | nein | lesen | nein |
| Dokumente | alles | alles | nein | lesen, nur freigegebene | lesen, nur Banktypen |
| Importe | alles | alles | nur Mieterlisten der zugewiesenen Häuser | nein | nein |
| Szenarien, Exit, DCF | alles | alles | nein | lesen | nein |
| Berichte | alles | alles | nein | lesen, nur freigegebene | lesen |
| KI-Funktionen | alles | alles | nein | lesen | nein |
| Investoren (CRM) | alles | alles | nein | nein | nein |
| Benutzer und Rechte | alles | nein | nein | nein | nein |

Die Tabelle zeigt die Grundrollen. Über Gruppen lassen sich Bereiche, einzelne Reiter, Dokumenttypen und Daten (Portfolios, Gesellschaften, Häuser, alle Häuser einer Hausverwaltung) feiner freigeben oder sperren, auch je Bereich mit eigenem Ausschnitt. Ist ein Ausschnitt aktiv, steht oben in jeder Ansicht „Ausschnitt: …“, und Summen zeigen nur diese Daten. Bewertungen sind ein eigener Bereich. Geprüft wird immer auf dem Server, auch bei Suche und Export.

---

## 4. Kennzahlen mit Erklärung und Formel

| Kennzahl | Erklärung | Formel |
| --- | --- | --- |
| JNKM (Jahresnettokaltmiete) | Miete eines Jahres ohne Nebenkosten. | Monats-Nettokaltmiete × 12 |
| Soll-Miete | Vertraglich vereinbarte Miete der vermieteten Einheiten. | Summe der Soll-Mieten laufender Mietverhältnisse |
| Ist-Miete | Tatsächlich gezahlte Miete. | Summe der Ist-Mieten laufender Mietverhältnisse |
| Vertragliche Miete ohne Minderung | Miete laut Vertrag während einer befristeten Minderung; Grundlage für Mieterhöhung, Kappungsgrenze und Marktvergleich. | Soll-Miete vor Beginn der laufenden Minderung (aus der Mieterliste vor dem Rückgang) |
| Leerstandsquote | Anteil der leeren Fläche. | Leere Fläche ÷ Gesamtfläche × 100 (Wohnen und Gewerbe) |
| Erwartete Miete Leerstand | Miete, die leere Einheiten bringen sollen. | Summe der erwarteten Mieten leerer Einheiten |
| Verkehrswert | Marktwert laut jüngstem Gutachten. | Jüngster Wert bis zum Stichtag je Haus, summiert |
| Restschuld | Offener Kreditbetrag. | Jüngster belegter Saldo je Kredit (Kontoauszug, Bankbestätigung, Jahresabschluss) |
| LTV (Loan to Value) | Verschuldung im Verhältnis zum Wert. | Restschuld ÷ Verkehrswert × 100 |
| Eigenkapital | Wert, der nach Abzug der Schulden bleibt. | Verkehrswert − Restschuld |
| Kapitaldienst | Zinsen und planmäßige Tilgung eines Jahres. | Zins + Tilgung der letzten 12 Monate |
| DSCR | Wie gut die Miete Zins und Tilgung deckt. | Ist-JNKM ÷ Kapitaldienst |
| ICR | Wie gut die Miete die Zinsen deckt. | Ist-JNKM ÷ Zinsen eines Jahres |
| Debt Yield | Mietertrag im Verhältnis zur Schuld. | Ist-JNKM ÷ Restschuld × 100 |
| Mietrendite | Miete im Verhältnis zum Wert. | Soll-JNKM ÷ Verkehrswert × 100 |
| Bruttoanfangsrendite | Miete im Verhältnis zum Kaufpreis. | Soll-JNKM ÷ Kaufpreis × 100 |
| Kaufpreisfaktor | Kaufpreis als Vielfaches der Jahresmiete. | Kaufpreis ÷ Soll-JNKM |
| Durchschnittszins | Mittlerer Zinssatz aller Kredite. | Mit der Restschuld gewichteter Zinssatz |
| Restlaufzeit Zinsbindung | Mittlere Zeit bis zum Ende der Zinsbindung. | Mit der Restschuld gewichtete Jahre |
| Rückstand in Monatsmieten | Wie viele Monatsmieten ein Mieter schuldet (auch Grundlage der Warnung „über 2 Monatsmieten“). | Rückstand ÷ Ist-Monatsmiete; bei Ist-Miete 0 ÷ Soll-Monatsmiete |
| Veränderung Rückstand | Entwicklung zum Vormonat bzw. Vergleichsmonat. | Rückstand aktuell − Rückstand laut Mieterliste des Vergleichsmonats (fehlt sie: unbekannt) |
| Mehrkosten Zinsanstieg | Zusatzkosten in 12 Monaten bei höherem Zins. | Betroffene Restschuld × Zinsanstieg × Anteil des Jahres |
| Beleihungsreserve | Möglicher zusätzlicher Kredit bis zu einem Ziel-LTV. | Verkehrswert × Ziel-LTV − Restschuld |
| Headroom (Covenant-Puffer) | Abstand einer Kennzahl zur Bankgrenze. | Ist-Wert − Grenzwert, auch in Prozent der Grenze |
| IRR | Jährliche Rendite aus allen datierten Zahlungen. | Zinssatz, bei dem der Barwert aller Zahlungen 0 ist |
| Multiple | Rückfluss im Verhältnis zur Einlage. | (Ausschüttungen + Rückzahlungen, wahlweise + aktueller Wert) ÷ Einlagen |
| Cash-on-Cash | Laufende Ausschüttung im Verhältnis zur Einlage. | Ausschüttungen eines Jahres ÷ Einlagen × 100 |
| NAV | Nettovermögen einer Gesellschaft. | Verkehrswerte + Guthaben + liquide Mittel − Restschulden |
| Cashflow nach Kapitaldienst | Was von der Miete nach Zins und Tilgung bleibt. | Ist-JNKM − Kapitaldienst (ohne Bewirtschaftungskosten) |
| Klumpenrisiko | Abhängigkeit vom größten Posten. | Anteil der größten Bank bzw. des größten Mieters an der Summe |
| Abweichung Bank − Plan | Unterschied zwischen Bank (Buchungen bzw. belegter Restschuld) und Tilgungsplan im selben Monat, ab 1 € als Abweichung markiert. | Zins bzw. Tilgung laut Buchungen des Monats − Zins bzw. Tilgung laut Tilgungsplan; Restschuld laut Beleg am Monatsende − Restschuld laut Plan |
| Zinssatz nach Zinsanpassung (Prognose) | Voraussichtlicher Satz eines variablen Kredits ab dem nächsten Anpassungstermin. | max(Referenzzins heute, Floor) + Marge, mit Cap/Swap am Termin; Zins je Rate = Restschuld × Satz ÷ 100 ÷ Raten je Jahr |
| Zinsen + Tilgung je Quartal | Abbuchung für Zins und planmäßige Tilgung bis zum Quartalsende (ohne Sondertilgung, ohne Schlusszahlung). | Summe der Monate im Quartal: Ist = gebuchte Zins- und Tilgungsbuchungen, Plan = Tilgungsplan bzw. Restschuld × Zinssatz ÷ Zahlungen je Jahr und Rate |

Fehlt eine Ausgangszahl, zeigt die App „unbekannt“ und nennt, was fehlt. Summen mit fehlenden Teilen sind als unvollständig markiert. Das Glossar in der App erklärt alle Begriffe (Analyse → Hilfe → Glossar).

---

## 5. Importe

| Import | Format | Was übernommen wird | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Mieterliste | CSV, auch aus gängigen Hausverwaltungsprogrammen | Einheiten, Mieter, Mieten, Rückstände, je Stand gespeichert | Dokumente und Berichte → Dateien und Importe → Mieterliste | fertig |
| Kreditbuchungen | CSV | Zins, Tilgung, Sondertilgung, Gebühr und Auszahlung mit gemeinsamem Abgleich je Kredit | Dokumente und Berichte → Dateien und Importe → Kreditbuchungen | fertig |
| Kontoauszug | CAMT.053, MT940 | Belegte Darlehenssalden und Guthaben je Stichtag | Dokumente und Berichte → Dateien und Importe → Kontoauszug | fertig |
| Leerstandsliste | CSV, mehrere Häuser und Stichtage | Leerstände im Zeitverlauf | Dokumente und Berichte → Dateien und Importe → Leerstandsliste | fertig |
| DATEV | Summen- und Saldenliste als CSV | GuV und Bilanz eines Geschäftsjahres als Entwurf | Dokumente und Berichte → Dateien und Importe → DATEV | fertig |
| Dokumente | PDF und Bilder | Ablage mit Zuordnung, Texterkennung | Dokumente und Berichte → Dokumente → Posteingang | fertig |
| Verträge und Bankangebote | PDF | Vertragsangaben als Vorschlag zur Bestätigung | Kreditseite bzw. Finanzierung → Refinanzierung → Bankangebote | teilweise: braucht einen KI-Schlüssel |
| Bankabruf (FinTS) | direkt von der Bank | Salden und Umsätze | – | geplant |

Jeder Import zeigt vor der Übernahme, was neu ist, was sich ändert und was doppelt wäre. Übernommen wird erst nach Bestätigung.

Monats- und Quartalsauszüge können gemeinsam hochgeladen werden. Die Vorschau vergleicht jede Buchung mit dem Bestand des Kredits und den anderen Dateien. Zwei gleich hohe Gebühren im selben Auszug bleiben zwei Buchungen. Bei gleichen Beträgen helfen Buchungszweck und Folgesaldo bei der Zuordnung. Fehlen beide Angaben, können gleichartige Einzelbuchungen aus verschiedenen Auszügen mehrdeutig sein. Beim Bestätigen prüft die App den aktuellen Bestand erneut.

Bei CAMT.053 und MT940 zählt jeder belegte Schlussbetrag pro Kredit, Stichtag und Saldoart einmal. Weichen zwei belegte Beträge voneinander ab, bleiben beide zur Prüfung erhalten. Ein vorhandener Entwurf verhindert die Übernahme des Belegs nicht.

---

## 6. Berichte und Exporte

| Bericht oder Export | Inhalt | Format | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Bankbericht | Kennzahlen, Mieterliste, Kredite und Covenants zum Stichtag | PDF | Dokumente und Berichte → Berichte | fertig |
| Quartalsbericht | Entwicklung des Portfolios oder einer Gesellschaft, mit Vier-Augen-Freigabe | PDF | Dokumente und Berichte → Berichte | fertig |
| Unterlagen für Wirtschaftsprüfer und Jahresabschluss | Salden, Belege und Listen zum Geschäftsjahr | PDF, Excel | Dokumente und Berichte → Berichte | fertig |
| Eigene Berichtsvorlagen | Frei gewählte Bausteine | PDF | Dokumente und Berichte → Berichte → Vorlagen | fertig |
| Covenant-Nachweis | Alle Covenants eines Kredits mit Herleitung | PDF | Kreditseite | fertig |
| One-Pager | Foto, Kennzahlen, Diagramme, Kredite, Status | PDF | Haus- oder Gesellschaftsseite | fertig |
| Datenraum-Paket | Alle Unterlagen mit Inhaltsverzeichnis | ZIP | Dokumente und Berichte → Datenraum | fertig |
| Serienbrief | Brief je Mieter | PDF | Mieter und Einheiten → Mieterhöhungen → Serienbriefe | fertig |
| Export jeder Ansicht | Tabelle und Kennzahlen der aktuellen Seite mit Quellen | Excel, PDF | Knöpfe oben rechts | fertig |
| Datenpaket für KI-Analyse | Zahlen einer Gesellschaft zum Prüfen | JSON | Analyse → KI → KI-Analyse | fertig |
| Offene Schnittstelle (API) | Lesender Zugriff mit Schlüssel je Mandant | JSON | Verwaltung → Benutzer und Rechte | fertig |

Ein Quartalsbericht lässt sich für eine vollständig sichtbare Gesellschaft erstellen. Das gesamte Portfolio setzt uneingeschränkte Gesellschafts-, Haus- und Bewertungsrechte voraus. Beim Öffnen prüft die App die heutigen Freigaben für alle im Bericht erfassten Häuser und Bewertungen. Fehlt eine Freigabe, bleiben auch Summen und PDF geschützt. Im Investorenportal erscheinen nur freigegebene Gesellschaftsberichte. Dabei zählen auch Freigaben über Gruppen.

Ältere Quartalsberichte enthalten keine Haus-IDs. Bei eingeschränkten Haus- oder Bewertungsrechten bleibt ein solcher Bericht gesperrt, weil sein historischer Umfang unbekannt ist. Mit vollständigem Objektzugriff gelten die üblichen Gesellschafts-, Rollen- und Statusregeln.

![Berichte mit Vier-Augen-Freigabe](bilder/10-berichte.jpg)

---

## 7. Demo-Ablauf (10 bis 15 Minuten)

Anmeldung: `admin@cr-demo.local`, Mandant „CR Demo Immobilien GmbH“ (45 Gesellschaften, 69 Häuser, 76 Kredite). Tipp: oben rechts „Präsentation“ einschalten.

| Min. | Seite | Zeigen | Sagen |
| --- | --- | --- | --- |
| 0–1 | Überblick → Kennzahlen | Karte „Seit deinem letzten Login“ | „Das Erste, was ich sehe: Was ist neu? Vier Importe, geänderte Kennzahlen, neue Warnungen, fällige Fristen.“ |
| 1–3 | Überblick → Kennzahlen | Kacheln, ⓘ neben dem LTV aufklappen, Warnungsliste | „Jede Zahl ist berechnet. Hier stehen Formel, Werte, Quelle und Stichtag. Niemand tippt Kennzahlen ein.“ |
| 3–5 | Analyse → Auswertungen → Ampel-Matrix | Auf „DSCR“ klicken | „Alle 45 Gesellschaften auf einer Seite. Die kritischen stehen oben. Rot bei Isarhöfe: Der LTV verletzt den Covenant.“ |
| 5–7 | CR Isarhöfe anklicken, dann „Auswertungen“ | Verlauf mit Covenant-Linie, danach „One-Pager (PDF)“ | „Der LTV liegt bei 78 %, die Bank erlaubt 65 %. Der One-Pager für das Bankgespräch ist ein Klick.“ |
| 7–8 | Analyse → Auswertungen → Karte | Auf einen roten Punkt klicken | „Jedes Haus auf der Karte, Farbe nach Status. Ein Klick öffnet das Haus.“ |
| 8–9 | Haus „Fontanestraße 65, Augsburg“ (über die Suche), dann Dokumente und Berichte → Fehlende Daten | Fehlender Energieausweis | „Hier fehlt eine Unterlage. Die App schätzt nichts. Sie zeigt, was fehlt, woher es kommt und wo ich es nachtrage.“ |
| 9–11 | Analyse → Auswertungen → Fälligkeiten und Zins | Maturity Wall, Zins-Sensitivität | „2030 und 2035 werden große Beträge fällig. Ein Prozentpunkt mehr Zins kostet im nächsten Jahr rund 165.000 €.“ |
| 11–12 | Gesellschaften → Liquidität, CR Mondhaus | Engpass im Plan | „Die Liquidität wird zwölf Monate vorausgeplant. Hier droht im Februar ein Engpass.“ |
| 12–13 | Dokumente und Berichte → Dateien und Importe | Import-Reiter und Verlauf | „Mieterlisten und Kontoauszüge werden hochgeladen, geprüft und erst nach Bestätigung übernommen.“ |
| 13–14 | Dokumente und Berichte → Berichte | Bankbericht öffnen | „Bankbericht und Quartalsbericht entstehen auf Knopfdruck, mit Vier-Augen-Freigabe.“ |
| 14–15 | Verwaltung → Benutzer und Rechte, „Ansicht als“ | Rolle wechseln | „Investoren, Banken und Hausverwaltungen sehen nur ihren Ausschnitt. Die App verschickt nichts automatisch.“ |

Schwache Gesellschaften zum Vorführen: CR Isarhöfe (LTV über Covenant), CR Hafenquartier (DSCR unter Covenant, Ausschüttungssperre), CR Rheinauhof (hoher Leerstand), CR Mondhaus (Liquiditätsengpass), CR Elbblick (Zinsbindung endet in vier Monaten).

---

## 8. Was geplant ist

Aus `ROADMAP.md` und dem laufenden Auftrag:

| Vorhaben | Was es bringt | Status |
| --- | --- | --- |
| Benutzer- und Passwortverwaltung | Benutzer anlegen, einladen, Passwort ändern und zurücksetzen in der Oberfläche. | geplant |
| Bankabruf (FinTS) | Salden und Umsätze direkt von der Bank holen. | geplant, Registrierung und Rechtsprüfung offen |
| Betrieb auf einem Server in Deutschland | HTTPS, tägliche verschlüsselte Backups, gehärteter Server. | geplant, vorbereitet |
| KI im Produktivbetrieb | Auftragsverarbeitungsvertrag, erst danach KI mit echten Daten. | geplant |
| E-Mail-Empfang und Versand im Echtbetrieb | Echtes Postfach und Mailserver in der EU. | geplant, vorbereitet |
| Weitere Sprachen und Währungen | Oberfläche und Beträge sind dafür vorbereitet. | geplant |

Echte Daten kommen erst in die App, wenn die Punkte der Phase „Produktionsreife“ erledigt sind.
