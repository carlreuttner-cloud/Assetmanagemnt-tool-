# Funktionsübersicht

Immobilien-Portfolio: Stand 02.12.2026. Geprüft im Browser mit dem Demo-Mandanten „CR Demo Immobilien GmbH“.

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

Die Klickpfade nennen die Navigation nach Ebenen: erst die Ebene links, dann den Reiter, bei Sammelreitern danach die Unterseite. Sie gelten in den Darstellungen „Reiter“ und „Seitenleiste“ gleich; „Arbeitsbereiche“ ordnet dieselben Seiten anders an (Tabelle in 2.0). Die Abschnitte 2.1 bis 2.7 sind nach Themen geordnet.

### 2.0 Navigation: Reiter, Seitenleiste und Arbeitsbereiche

Es gibt drei Darstellungen derselben Seiten. Unten in der Seitenleiste (Konto-Menü) schaltet jeder Benutzer für sich zwischen „Reiter“, „Seitenleiste“ und „Arbeitsbereiche“ um; die Voreinstellung für den Mandanten steht unter Einstellungen. Seiten, Adressen, Rechte, Favoriten und „zuletzt angesehen“ sind in allen drei gleich. „Reiter“ und „Seitenleiste“ ordnen nach Datenarten (Ebenen), „Arbeitsbereiche“ nach der Arbeit, die man tut.

- **Reiter** (Voreinstellung): Ab 1024 px Breite steht links eine schmale Symbolleiste (ca. 64 px): oben Logo bzw. Monogramm des Mandanten, darunter ein Symbol je Ebene (Tooltip mit dem Namen, die aktuelle Ebene hervorgehoben mit hellem Strich links). Ein Klick auf ein Symbol klappt rechts daneben ein Menü auf: oben der Name der Ebene, darunter ihre Reiter und eingerückt deren Unterseiten, der aktuelle Eintrag markiert. Ein Klick auf einen Eintrag öffnet die Seite und schließt das Menü; es schließt auch mit Esc (Fokus zurück aufs Symbol), bei Klick daneben, beim zweiten Klick aufs Symbol oder beim Öffnen eines anderen. Tastatur: Tab erreicht die Symbole, Enter/Leertaste öffnet, ↑ ↓ (Pos1/Ende) wandern, Enter öffnet die Seite. Unten in der Leiste: Suche (Befehlspalette), Favoriten (Stern) und „zuletzt angesehen“ (Uhr) als gleiches Aufklapp-Menü, das Benutzer-Symbol mit Name, Rolle, Ansicht (Portfolio-Auswahl), Mandantenwechsel, Schalter „Navigation“ und „Abmelden“, ganz unten „Leiste ausklappen“: zeigt die breite Ebenenliste mit Symbol und Namen je Ebene (dieselben Symbole wie in der Symbolleiste und im Baum der „Seitenleiste“) („Leiste einklappen“ führt zurück; die Wahl merkt sich der Browser je Benutzer). Innerhalb der Ebene wechselt man oben über die Reiterzeile: links der Name der Ebene als kleine Überschrift, daneben höchstens sieben Reiter; Unterseiten in eckigen Klammern erscheinen als zweite, kleine Reiterzeile (Pillen). Unter 1024 px gibt es keine Symbolleiste, sondern wie bisher den Menü-Knopf oben mit der Schublade.
- **Seitenleiste**: Links steht ein aufklappbarer Baum Ebene → Reiter → Unterseiten. Die Ebene der aktuellen Seite ist aufgeklappt, der aktive Eintrag hervorgehoben; ob die übrigen Ebenen auf- oder zugeklappt sind, merkt sich der Browser je Benutzer. Oben gibt es keine Reiterzeile, sondern Brotkrumen (z. B. „Häuser › Ahornweg 20, Karlsruhe › Gutachtenhistorie“) und darunter den Seitentitel; der Inhalt hat dadurch mehr Höhe. Mit dem kleinen Knopf am Rand klappt die Leiste auf eine schmale Symbolleiste ein (ein Symbol je Ebene mit Tooltip), damit breite Tabellen mehr Platz haben; der Zustand wird gemerkt. Der Baum lässt sich mit Pfeiltasten (↑ ↓ wählen, → aufklappen, ← zuklappen bzw. zur Ebene), Pos1/Ende und Enter bedienen.

Die bisherige Darstellung „klassisch“ (Gruppen Überblick, Hausverwaltung, Finanzierung …) gibt es nicht mehr; wer sie gewählt hatte (selbst oder als Voreinstellung des Mandanten), sieht nach dem Update die Darstellung „Reiter“.

| Links (Ebene) | Reiter oben [Unterseiten] |
| --- | --- |
| **Überblick** | Kennzahlen · Fristen · Aufgaben · Notizen |
| **Portfolios** | Portfolios · Beteiligte · Investoren (CRM) · Investorenrenditen · Investorenportal |
| **Gesellschaften** | Gesellschaften · Kapitalkonten · Kapitalabrufe · Ausschüttungen · Plan/Ist · Liquidität |
| **Häuser** | Häuser · Bewertung [Bewertung, DCF] · Marktvergleich · Investitionen [Investitionen, Instandhaltung, Budget je Haus] · Energie/ESG · Versicherungen · Ankauf und Exit [Exit, Ankaufsprüfung] |
| **Mieter und Einheiten** | Einheiten · Leerstände · Mieter · Mieterhöhungen [Indexmieten, Serienbriefe, Anfragen an Hausverwaltungen] · Gewerbe und Stellplätze [Gewerbe, Stellplätze] · Hausverwaltungen |
| **Finanzierung** | Kredite · Kreditspiegel · Zahlungen [Tilgungspläne, Zins & Tilgung je Quartal, Monatsübersicht: Deckung Zins & Tilgung, Gesellschaftskonten, Sondertilgungen] · Refinanzierung [Refinanzierung, Bankangebote] · Zinsrisiko [Zinsrisiko, Zinsanpassungen, Referenzzinsen] · Sicherheiten [Sicherheiten, Beleihungsreserve] |
| **Analyse** | Auswertungen · Szenarien · Märkte · Stichtagsvergleich · KI [KI-Vorschlag, Fragen an die KI, KI-Analyse] · Hilfe [Hilfe, Glossar] |
| **Dokumente und Berichte** | Dokumente [Dokumenten-Checkliste, Posteingang, Archiv (GoBD)] · Datenraum [Datenraum, Transaktionsräume] · Dateien und Importe · Fehlende Daten · Berichte [Berichte, Berichtsvorlagen] |
| **Verwaltung** | Benutzer und Rechte · Änderungsprotokoll · Einstellungen [Einstellungen, Anmeldung (SSO), Branding, API-Schlüssel, Anmeldeprotokoll] |

![Navigation „Reiter“: Symbolleiste links, Ebene „Häuser“, Reiter „Investitionen“ mit Unterseiten](bilder/15-navigation-neu.jpg)

![Navigation „Reiter“: Aufklapp-Menü der Ebene „Häuser“ mit Reitern und Unterseiten](bilder/navigation/reiter-menue-haeuser.jpg)

![Navigation „Reiter“ mit ausgeklappter breiter Leiste](bilder/navigation/reiter-breit.jpg)

![Navigation „Seitenleiste“: Baum links, Brotkrumen über dem Seitentitel](bilder/navigation/seitenleiste-haus-gutachten.jpg)

**Arbeitsbereiche**: Dieselben 70 Seiten nach der Arbeit geordnet, Asset Management (entscheiden) getrennt von Property Management (verwalten). Links oben „Im Blick“: das zuletzt geöffnete Haus oder die zuletzt geöffnete Gesellschaft mit ihren Objektreitern als kleine Pillen, darunter bis zu fünf Favoriten (Stern). Darunter die sieben Arbeitsbereiche mit Symbol; nur der aktive ist aufgeklappt (mit seiner Frage, z. B. „Was muss ich jetzt tun?“, und seinen Reitern), ein Klick auf einen anderen öffnet dessen erste Seite. Unten Suche und Konto-Menü (Name, Ansicht, Mandant, Schalter „Navigation“, Abmelden), ganz unten „Leiste einklappen“ (Symbole mit Tooltip; Standard ausgeklappt, die Wahl merkt sich der Browser). Oben im Inhalt die Reiterzeile des Bereichs wie bei „Reiter“, auf Detailseiten Brotkrumen (z. B. „Finanzierung und Liquidität › Kredite › CR Ahornhof GmbH & Co. KG › Darlehen“). Unter 1024 px Menü-Knopf und Schublade mit „Im Blick“ oben.

| Arbeitsbereich | Frage | Reiter [Unterseiten] |
| --- | --- | --- |
| **Heute** | Was muss ich jetzt tun? | Kennzahlen · Fristen · Aufgaben · Posteingang · Fehlende Daten · Notizen |
| **Bestand** | Was besitze ich, wie hängt es zusammen? | Portfolios · Gesellschaften · Häuser · Flächen [Einheiten, Gewerbe, Stellplätze] · Mieter · Partner [Beteiligte, Hausverwaltungen] |
| **Vermietung und Betrieb** | Läuft der Betrieb? | Leerstände · Rückstände · Mieterhöhungen [Indexmieten, Serienbriefe, Anfragen an Hausverwaltungen] · Objektpflege [Instandhaltung, Energie/ESG, Versicherungen] · Bewirtschaftung [Budget je Haus, Plan/Ist] |
| **Finanzierung und Liquidität** | Wie steht das Geld, was wird fällig? | Kreditspiegel · Kredite · Zahlungen [Tilgungspläne, Zins & Tilgung je Quartal, Monatsübersicht: Deckung Zins & Tilgung, Sondertilgungen] · Liquidität [Liquidität, Gesellschaftskonten] · Zinsrisiko [Zinsrisiko, Zinsanpassungen, Referenzzinsen] · Refinanzierung [Refinanzierung, Bankangebote] · Sicherheiten [Sicherheiten, Beleihungsreserve] |
| **Werte und Entscheidungen** | Halten, sanieren, verkaufen, kaufen? | Bewertung [Bewertung, DCF, Marktvergleich] · Märkte · Investitionen · Szenarien [Szenarien, KI-Vorschlag] · Ankauf und Exit [Ankaufsprüfung, Exit] · Renditen [Investorenrenditen, Auswertungen, Stichtagsvergleich] |
| **Investoren und Berichte** | Was sage ich Investoren und Banken? | Investoren (CRM) · Kapital [Kapitalkonten, Kapitalabrufe, Ausschüttungen] · Berichte [Berichte, Berichtsvorlagen] · Investorenportal · Datenraum [Datenraum, Transaktionsräume] |
| **Daten und Verwaltung** | Werkzeuge | Dokumente [Dokumenten-Checkliste, Archiv (GoBD)] · Dateien und Importe · KI [KI-Analyse, Fragen an die KI] · Hilfe [Hilfe, Glossar] · Benutzer und Rechte · Änderungsprotokoll · Einstellungen [Einstellungen, Anmeldung (SSO), Branding, API-Schlüssel, Anmeldeprotokoll] |

**Objekt-Drehscheiben** (nur in „Arbeitsbereiche“): Unter dem Titel von Haus, Gesellschaft und Kredit steht eine Zeile mit Objektreitern; sie erscheint auch auf den Seiten, zu denen sie führt, damit man zurückkommt. Haus: Steckbrief · Einheiten und Mieter · Ertrag · Wert · Gutachten · Finanzierung · Instandhaltung · Energie · Dokumente · Auswertung · Exit. Gesellschaft: Übersicht · Häuser · Kredite · Finanzen · Gesellschafter · Gebühren · Waterfall · Dokumente. Kredit: Vertrag · Salden · Tilgungsplan · Sicherheiten · Dokumente. Einträge ohne Recht entfallen.

![Navigation „Arbeitsbereiche“: Leiste mit „Heute“ aktiv](bilder/navigation/arbeitsbereiche-heute.jpg)

![Navigation „Arbeitsbereiche“: Haus mit Objektreitern und „Im Blick“](bilder/navigation/arbeitsbereiche-haus.jpg)

Finanzen, Gesellschafter und Waterfall stehen an der einzelnen Gesellschaft, Gutachten am einzelnen Haus. Covenants (am Kredit und auf der Startseite) und Mietrückstände (in der Mieterliste) haben keine eigene Seite.

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Navigation „Arbeitsbereiche“ | Ordnet dieselben Seiten nach der Arbeit in sieben Bereiche (Heute, Bestand, Vermietung und Betrieb, Finanzierung und Liquidität, Werte und Entscheidungen, Investoren und Berichte, Daten und Verwaltung); links „Im Blick“ und die Bereiche als Akkordeon, oben die Reiter des Bereichs. | Wer etwas zum Geld, zum Betrieb oder zu einer Entscheidung sucht, findet es an einem Ort statt an vier. | Konto-Menü unten in der Leiste → „Navigation: Arbeitsbereiche“ | fertig: im Browser mit CR Demo in allen drei Designs hell und dunkel bei 1440, 1024 und 390 px geprüft (alle 70 Seiten erreichbar, Tastatur, Umschalten bleibt nach Neuladen, Hausverwaltung, Investor und Bank sehen nur ihre Seiten). Die Rechteverwaltung zeigt die Reiter weiter in der Einteilung von „Reiter“. |
| Im Blick und Objekt-Drehscheiben | Zeigt das zuletzt geöffnete Haus oder die Gesellschaft mit ihren Bereichen und die Favoriten; Haus, Gesellschaft und Kredit bekommen unter dem Titel Objektreiter zu allem, was dazugehört. | Von einem Haus aus mit einem Klick zu Energie, Dokumenten, Exit und zurück. | Arbeitsbereiche → Haus öffnen → Objektreiter unter dem Titel oder „Im Blick“ links oben | fertig: nur vorhandene Ziele (Anker, Unterseiten, Listen mit ?h=); am Kredit fehlen Zinsrisiko und Refinanzierung, weil diese Listen noch nicht nach Kredit filtern. |
| Navigation „Seitenleiste“ | Zeigt dieselbe Navigation als aufklappbaren Baum links (Ebene → Reiter → Unterseiten), oben Brotkrumen statt Reiterzeile; per Tastatur bedienbar. | Alles auf einen Blick links, mehr Höhe für den Inhalt. | Schalter „Navigation: Reiter / Seitenleiste“ unten in der Seitenleiste | fertig |
| Navigation „Reiter“: Symbolleiste mit Aufklapp-Menü | Links ein Symbol je Ebene; ein Klick klappt ein Menü mit den Reitern und Unterseiten der Ebene auf, die Auswahl öffnet die Seite und schließt das Menü; unten Suche, Favoriten, „zuletzt angesehen“ und Konto-Menü; oben die Reiterzeile mit dem Namen der Ebene. | Der Inhalt hat fast die ganze Breite, trotzdem ist jede Seite mit zwei Klicks erreichbar. | Navigation „Reiter“ (Voreinstellung) → Symbol links → Eintrag | fertig: im Browser mit CR Demo in allen drei Designs bei 1440, 1024 und 390 px geprüft (jede Ebene über ihr Symbol, Schließen nach Auswahl, Esc, Klick daneben, Tastatur, Hausverwaltung und Investor sehen nur ihre Ebenen). Einschränkungen: Dunkelmodus noch nicht geprüft (kommt mit eigenem Auftrag); das Menü öffnet nur per Klick, nicht beim Darüberfahren. |
| Leiste ausklappen (Reiter) | Zeigt statt der Symbolleiste die breite Ebenenliste mit Symbol und Namen je Ebene, Ansicht-Auswahl, Favoriten und Konto wie bisher; „Leiste einklappen“ führt zurück. | Wer lieber Namen statt Symbole sieht, behält die gewohnte Leiste. | Navigation „Reiter“ → Knopf ganz unten in der Leiste | fertig: Wahl wird je Browser und Benutzer gemerkt (Cookie), Standard ist die Symbolleiste; Symbole und Texteinrückung wie im Baum der „Seitenleiste“, mit CR Demo in allen drei Designs hell und dunkel geprüft |
| Schmale Symbolleiste | Klappt die Seitenleiste auf ein Symbol je Ebene mit Tooltip ein und merkt sich den Zustand. | Mehr Breite für große Tabellen. | Navigation „Seitenleiste“ → kleiner Knopf oben am rechten Rand der Leiste | fertig: nur in der Darstellung „Seitenleiste“; Favoriten und Ansicht-Auswahl sind eingeklappt nicht sichtbar |
| Brotkrumen | Zeigen über dem Seitentitel den Weg Ebene › Reiter › Unterseite › Datensatz, jedes Glied anklickbar. | Man sieht sofort, wo man ist, und springt eine Ebene höher. | in „Seitenleiste“ auf jeder Seite; in „Reiter“ auf Detailseiten (Haus, Gesellschaft, Kredit, Mieter, Portfolio und deren Unterseiten) | fertig: auf Detailseiten ersetzen sie den bisherigen kleinen Link „← Häuser“ |
| Befehlspalette | Strg K (Mac ⌘K) oder das Suchfeld unten links öffnet ein Suchfenster: findet Seiten nach Namen (eigene Gruppe „Seiten“, z. B. „Tilgungspläne“ oder „Glossar“, auch ohne Umlaute) und wie bisher Gesellschaften, Häuser, Einheiten, Mieter und Kredite; ↑ ↓ wählen, Enter öffnet. | Jede Seite und jeder Datensatz ist mit wenigen Tasten erreichbar, ohne die Navigation zu kennen. | Strg K oder „Suchen …“ unten in der Seitenleiste | fertig: zeigt nur Seiten, die der Benutzer sehen darf |
| Schmale Bildschirme | Unter 1024 px wird die Seitenleiste zur Schublade mit Menü-Knopf oben links; unter 768 px scrollen Reiter und Unterseiten waagerecht, statt umzubrechen. | Auf Tablet und Handy bleibt der Inhalt breit. | Menü-Knopf ☰ oben links | fertig |

**Zurück zum Herkunftsort**

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Zurück-Knopf | Zeigt oben auf jeder Seite (unter der Reiterzeile) „← Zurück zu Haus Lindenhofstraße 12“, „← Zurück zu Elbufer Grundbesitz GmbH“ oder „← Zurück zur Mieterliste“ und bringt genau dorthin zurück. | Man verliert beim Springen zwischen Haus, Kredit, Gesellschaft, Auswertungen und Dokumenten nie den Faden. | jede Seite, die man über einen Link erreicht hat | fertig |
| Pfad der letzten Stationen | Neben dem Knopf stehen die letzten höchstens 5 Stationen, z. B. „Gesellschaft Elbufer › Haus Lindenhofstraße 12 › Auswertungen“, jede anklickbar; ältere fallen weg. | Auch mehrere Schritte zurück mit einem Klick. | neben dem Zurück-Knopf | fertig |
| Zustand beim Rücksprung | Stellt Filter, Sortierung, Seite der Liste, Reiter, aufgeklappte Bereiche und die Scroll-Position wieder her; funktioniert auch mit dem Zurück-Knopf des Browsers. | Lange Listen nicht erneut filtern und suchen. | Zurück-Knopf, Pfad oder Browser-Zurück | fertig |
| Vorauswahl des Herkunftsobjekts | Öffnet man aus einem Haus, einer Gesellschaft oder einem Portfolio eine Seite mit Auswahl (z. B. Auswertungen, Leerstände, Mieter, Kredite, Fristen), ist das Objekt vorausgewählt; aus einem Haus oder Kredit wird auf reinen Gesellschafts-Seiten dessen Gesellschaft gewählt. | Kein erneutes Suchen in Auswahllisten. | Haus → Auswertungen | fertig |

Der Verlauf liegt nur im jeweiligen Browser-Tab (getrennt je Benutzer und Mandant) und wird nicht auf dem Server gespeichert; andere Benutzer sehen ihn nicht. Wird eine Seite direkt aufgerufen (Adresse eingetippt, Link von außen), erscheint kein Knopf. Einschränkungen: Aufgeklappte Bereiche werden nur wiederhergestellt, wenn die Seite gleich aufgebaut ist; auf Detailseiten führen die Brotkrumen eine Ebene höher (früher der kleine Link „← Häuser“). Gleich in beiden Navigationen und allen drei Designs.

### 2.0a Design: Klassisch, Modern, Warm

Oben rechts wählt jeder Benutzer „Design: Klassisch / Modern / Warm“ (in dieser Reihenfolge, Klassisch ist die Voreinstellung). Das Design wirkt sofort, wird je Benutzer gespeichert und gilt auch für PDFs (One-Pager, Berichte, Covenant-Nachweis, Quartalsbericht, Ausdruck über „PDF“) und Excel-Exporte. Es ändert nur Farben, Schrift und Abstände: Zahlen, Berechnungen, Rundungen, Inhalte und Navigation sind in allen drei Designs gleich (geprüft mit dem Textvergleich von 14 Seiten je Demo-Mandant vor und nach der Änderung, in allen drei Designs ohne Abweichung). Die Bedeutungsfarben (Wohnen, Gewerbe, Stellplatz, gut/Warnung/schlecht, Änderungen) sind überall gleich.

Jedes Design ist ein vollständiger Satz von Eigenschaften (Tokens): Schrift (Familie, Größen für Seitentitel, Abschnitt, Kartentitel, Text und Klein, Gewichte, gleich breite Ziffern), Dichte (Zeilenhöhe in Tabellen, Innenabstand von Karten und Kacheln), Form (Ecken, Rahmen, Schatten), Farbe (Graustufen, eine Akzentfarbe, Verweis, Seite, Karte, Kachel, Seitenleiste, Linie, Fokusrahmen, acht Diagrammfarben, Achsen) und Bewegung (150–200 ms). Farben stehen in `src/lib/farben.ts`, alles andere in den Regeln `[data-design=…]` in `globals.css`; Komponenten lesen nur diese Tokens. Unter Verwaltung → Einstellungen → Design zeigt je Design eine kleine Vorschaukarte das Design in seinen echten Farben (Kachel, Tabellenzeile, Diagrammlinie) mit Untertitel und Zielgruppe; dieselbe Vorschau erscheint beim Darüberfahren über den Design-Schalter oben rechts.

| Design | Untertitel | Zielgruppe | Merkmale |
| --- | --- | --- | --- |
| **Klassisch** (Voreinstellung) | sachlich | Banken, Prüfer, institutionelle Investoren | kompakt wie ein Bankauszug; Dunkelblau als einziger Akzent, auch für Verweise (unterstrichen beim Darüberfahren); weiße Kacheln mit 1-px-Rahmen und 6 px Ecken, kein Schatten; Tabellen mit feinen Linien, ohne Flächen und Zebrastreifen, Spaltenköpfe in normaler Schreibweise; Seitentitel 24 px; ⓘ als kleines dunkelblaues Fußnotenzeichen. |
| **Modern** | klar | technikaffine Asset Manager, jüngere Teams | luftig, große Kennzahlen (28–32 px), Ecken 16 px, weiche Schatten; Indigo als einziger Akzent; alle Kacheln auf derselben hellen neutralen Fläche, getönt nur mit Bedeutung (kritisch rot, auffällig ocker, jeweils mit Text daneben); Verlaufslinie der letzten 12 Monate mit Endpunkt und gestrichelter Vorjahreslinie; Seitentitel 30 px; die Herleitung (ⓘ) öffnet sich als Seitenleiste von rechts (Esc oder Klick daneben schließt). |
| **Warm** | hochwertig | Family Offices, Privatinvestoren, Beiräte | normal bis luftig wie ein gedruckter Geschäftsbericht; Bronze als einziger Akzent; Kacheln auf heller warmer Fläche mit feinem Rahmen und Bronzelinie links; Seitentitel, Abschnittstitel und große Kennzahlen in Serifenschrift (Kennzahlen mit Versalziffern, damit Stellen untereinanderstehen), Abschnittstitel mit feiner Bronzelinie; PDFs mit Serifentiteln und Bronzelinie unter Abschnitten. |

**Lesbarkeit (automatisch geprüft):** Text, Nebentext, Verweise und Akzent-Text erreichen auf Seite, Karte und Kachel mindestens 4,5:1 (Nebentext mindestens 4,6:1), ebenso Knopftext und Text in der Seitenleiste; der Fokusrahmen mindestens 3:1. Das hellste Grau (slate-400) ist nie Textfarbe, nur Linie oder Gesperrtes. Die acht Diagrammfarben je Design gehen von der Okabe-Ito-Reihe aus (Klassisch kühl, Modern kräftig, Warm erdig mit klar verschiedenen Farbtönen), haben mindestens 3:1 zur Karte und sind paarweise deutlich verschieden, auch bei simulierter Rot-Grün-Schwäche (Deuteranopie). Diagramme haben nur helle waagerechte Rasterlinien, keinen Rahmen und Achsenbeschriftung in der Nebentextfarbe.

**Eigene Farbe und Logo (Branding):** Ist unter Verwaltung → Einstellungen → Branding eine eigene Farbe gesetzt, ersetzt sie in allen drei Designs die Akzentfarbe (Links, Hauptknöpfe, aktive Reiter, ⓘ, Fokusrahmen, PDF-Überschriften); hellere und dunklere Stufen werden in OKLCH aus ihr gerechnet. Besteht dabei eine Kontrastprüfung nicht, wird automatisch eine dunklere Stufe verwendet, und die Branding-Seite zeigt je Design einen Hinweis mit der verwendeten Farbe. Das Logo erscheint oben in der Seitenleiste, auf der Anmeldeseite (wenn der Mandant bekannt ist: zuletzt gewählter Mandant oder einziger Mandant) und in den PDF-Berichten.

**Aufbau jeder Seite (alle Designs):** Oben eine Werkzeugleiste, links „Stand zum“ mit Schnellwahl, rechts „Exportieren“ (Excel, PDF), „Stichtage und Quellen“, „Bearbeiten“, „Präsentation“ und „Design“. Jedes Design hat genau eine Akzentfarbe (Links, aktive Reiter, Hauptknöpfe, ⓘ, Fokusrahmen); Rot, Grün und Ocker stehen nur für Bedeutung. Alles Anklickbare hat Hover-, Fokus-, Aktiv- und Gesperrt-Zustand; Übergänge dauern 150–180 ms und entfallen bei „Bewegung reduzieren“. Fließtext und Formulare 16 px, Tabellen 14 px, Ziffern überall gleich breit. Beim Laden erscheinen graue Platzhalter in der Form der Seite, bei einem Fehler eine Meldung mit „Erneut versuchen“; leere Listen (Übersicht, Häuser, Kredite) erklären, was fehlt, und verlinken auf Anlegen bzw. Import oder „Filter zurücksetzen“. Breite Tabellen scrollen in ihrem Rahmen, die erste Spalte bleibt dabei stehen; die Seite selbst scrollt auch bei 320 px nicht seitlich.

In allen Designs steht bei den wichtigsten Kennzahlen (Übersicht, Gesellschaft, Haus) unter „Weitere Werte“ der Vorjahreswert (gleicher Tag ein Jahr früher, gerechnet wie das Diagramm „Entwicklung“, mit ⓘ) und die Spanne der Covenant-Grenzen aus den Kreditverträgen. Tabellen zeigen Ziffern gleich breit und Zahlen rechtsbündig.

![Übersicht in Klassisch, Modern und Warm (von links)](bilder/design/drei-uebersicht.jpg)

![Gesellschaftsliste in Klassisch, Modern und Warm](bilder/design/drei-gesellschaften.jpg)

![Hausdetail in Klassisch, Modern und Warm](bilder/design/drei-haus.jpg)

**Farbschema hell, dunkel oder automatisch:** Neben dem Design-Schalter oben rechts wählt jeder Benutzer mit drei Symbolen (Sonne = hell, Mond = dunkel, Bildschirm = automatisch wie das Betriebssystem) sein Farbschema. Es ist unabhängig vom Design, also zum Beispiel „Warm + dunkel“, und wird je Benutzer gespeichert (Voreinstellung je Mandant unter Verwaltung → Einstellungen → Farbschema, Standard hell; dort steht auch, wie viele Benutzer selbst gewählt haben). Jedes Design hat eine eigene dunkle Fassung: Klassisch in Graphit mit einem Hauch Marineblau und hellem Stahlblau, Modern in fast neutralem Schwarzgrau mit hellem Indigo, Warm in Espresso und Mokka mit heller Bronze und den Serifentiteln. Es gibt kein reines Schwarz und kein reines Weiß; Karten sind etwas heller als die Seite, Menüs, Tooltips und die Befehlspalette noch etwas heller, statt Schatten gibt es feine Ränder. Die Seitenleiste ist dunkler als der Inhalt und durch eine feine Linie getrennt. Bedeutungsfarben (gut, Warnung, schlecht, Nutzungsarten, Änderungen, Rückstände) bleiben gleich, nur aufgehellt; Diagramme haben eigene dunkle Paletten mit denselben Prüfungen wie hell (mindestens 3:1 zur Karte, unterscheidbar auch bei Rot-Grün-Schwäche) und dieselben Punktsymbole. Logos stehen auf einer kleinen hellen Fläche. „Automatisch“ wird nur per CSS entschieden, deshalb blitzt beim Laden nichts hell auf; Datumsfelder, Auswahllisten und Scrollbalken des Browsers passen sich an. Die Wahl wird zusätzlich im Browser gemerkt, damit auch die Anmeldeseite dunkel erscheint (ohne frühere Wahl: wie das Betriebssystem). PDFs, Excel-Exporte, One-Pager, Berichte und der Ausdruck über „PDF“ sind immer hell. Zahlen, Inhalte und Navigation sind in allen sechs Kombinationen gleich (Textvergleich von 14 Seiten je Demo-Mandant in 3 Designs × hell/dunkel ohne Abweichung); alle Kontrastpaare werden für alle sechs Kombinationen automatisch geprüft.

![Übersicht dunkel in Klassisch, Modern und Warm (von links)](bilder/design/drei-uebersicht-dunkel.jpg)

![Hausdetail dunkel in Klassisch, Modern und Warm](bilder/design/drei-haus-dunkel.jpg)

### 2.1 Überblick

![Startseite mit „Seit deinem letzten Login“ und den Kennzahlen des Portfolios](bilder/01-startseite.jpg)

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Kennzahlen (Startseite) | Oben eine Statuszeile mit Ampelpunkt („Alles im grünen Bereich“ bzw. „N Punkte brauchen Aufmerksamkeit“), den drei dringendsten Warnungen mit „alle anzeigen“ und einem kleinen Hinweis zur Vollständigkeit (z. B. „x von y Häusern ohne Verkehrswert, LTV daher unvollständig“ mit Link zu Fehlende Daten), darunter „Seit deinem letzten Login“. Dann „Auf einen Blick“ mit vier großen Kacheln, je mit Fragesatz: Was ist es wert? (Verkehrswert, Vorjahr), Was schulden wir? (Restschuld, LTV mit Covenant und Ampel), Was kommt rein? (Ist-JNKM, Soll-JNKM, NOI), Was bleibt übrig? (Cashflow nach Kapitaldienst, DSCR mit Covenant und Ampel, ICR; negativ in Rot). Danach „Risiken“ (Leerstand, Mietrückstand auch in Monatsmieten, nächste Zinsbindung mit Restschuld, „in N Monaten“, Ampel und bis Jahresende fälliger Restschuld, WALT Gewerbe mit Anteil in 12 Monaten, Ø-Zins mit Leverage-Spread) und „Rendite“ (NOI-Rendite mit NIY und BAR, Kaufpreisfaktor mit Mietrendite, Mietpotenzial, Eigenkapital), kompakte Mietbrücke, Warnungen, Entwicklung, Zinsbindungsprofil, Gesellschaften-Tabelle mit Ampel, NOI und Cashflow, Glossar. Die großen Kacheln sind als Ganzes klickbar (auch per Tastatur) und führen zu Bewertung, Kreditspiegel, Mieter bzw. Brücken. | Ein Blick beantwortet die vier Grundfragen des Bestands; Risiken und Rendite stehen getrennt darunter, jede Zahl bleibt mit ⓘ nachvollziehbar. | Überblick → Kennzahlen | fertig: im Browser geprüft mit CR Demo und Demo (1440 und 390 px, alle drei Designs hell und dunkel). Auf dem Handy 2×2 große Kacheln, kleine untereinander, kein seitliches Scrollen; die ⓘ-Herleitung öffnet dort als Leiste am unteren Rand. Mietpotenzial nur bei vorhandenen Marktdaten, WALT Gewerbe nur mit Gewerbe, Mietrückstand nur mit Recht auf Hausverwaltungsdetails. |
| Ampel-Schwellen | Eine zentrale Liste der Ampelgrenzen: LTV gelb ab 65 %, rot ab 75 %; DSCR gelb unter 1,3, rot unter 1,1; Leerstand gelb ab 5 %, rot ab 10 %; Zinsbindung gelb unter 24, rot unter 12 Monaten; Debt Yield (NOI) gelb unter 9 %, rot unter 7 %; Leverage-Spread gelb unter 1, rot unter 0 Prozentpunkten; Mietauslauf Gewerbe in 12 Monaten gelb ab 20 %, rot ab 40 %. Gibt es einen Covenant, gilt die strengere Grenze; das ⓘ jeder Ampel nennt „gelb ab …, rot ab …“ und die Quelle (Standard oder Covenant des Kredits). | Alle Ampeln (Übersicht, Ampel-Matrix, Gesellschaften-Tabelle) messen mit derselben Elle. | Überblick → Kennzahlen, ⓘ neben dem Ampelpunkt | fertig (Einstellung je Mandant noch nicht möglich, Grenzen in `src/lib/schwellen.ts`) |
| Zusammenfassungszeile | Eine Zeile unter dem Titel, z. B. „42 neue Warnungen · 36 Fristen in 30 Tagen“, mit Sprunglinks zu Warnungen, Fristen, geänderten Kennzahlen und Importen. | Was seit dem letzten Login dazugekommen ist, steht in einer Zeile ganz oben. | Überblick → Kennzahlen (unter dem Titel) | fertig |
| Seit deinem letzten Login | Zeigt neue Importe, geänderte Kennzahlen, neue Warnungen und fällige Fristen: je Spalte die Anzahl, höchstens drei Einträge und „alle anzeigen“; einklappbar, Zustand wird gemerkt. | Man sieht sofort, was sich getan hat, ohne dass die Karte die Seite füllt. | Überblick → Kennzahlen (unter den Kennzahlen) | fertig |
| Auswertungen: Verlauf | Zeichnet LTV, DSCR, Restschuld, Verkehrswert, Mieten und Leerstand über fünf Jahre, mit Covenant-Linie. | Entwicklungen und Abstände zur Bankgrenze werden sichtbar. | Analyse → Auswertungen → Verlauf | fertig |
| Auswertungen: Karte | Zeigt alle Häuser auf einer Deutschlandkarte, Farbe nach Status. | Problemfälle und Schwerpunkte sind auf einen Blick erkennbar. | Analyse → Auswertungen → Karte | fertig |
| Auswertungen: Ampel-Matrix | Zeigt je Gesellschaft sechs Ampeln: LTV, DSCR, Leerstand, Rückstand, Zinsbindung, Liquidität. | Die kritischen Gesellschaften stehen oben. | Analyse → Auswertungen → Ampel-Matrix | fertig |
| Auswertungen: Brücken | Führt von der möglichen Miete über Leerstand, Minderung, Bewirtschaftungskosten und NOI, Zinsen und Tilgung zum Cashflow; ohne erfasste Kosten bleiben diese Schritte unbekannt und der Cashflow heißt „Cashflow vor Bewirtschaftungskosten“. | Man sieht, wo das Geld bleibt. | Analyse → Auswertungen → Brücken | fertig |
| Ertrag und Finanzierung | Zeigt NOI mit Bewirtschaftungskosten, Cashflow nach Kapitaldienst, NOI-Rendite und NIY, Debt Yield (NOI und Ist-Miete), Leverage-Spread mit Ø-Zins und WALT (Gewerbe, sonst gesamt), jeweils mit ⓘ-Herleitung. | Ertragskraft nach Kosten und Wirkung der Finanzierung stehen neben den Mietkennzahlen. | Überblick (Abschnitt „Ertrag und Finanzierung“); Gesellschaft, Haus, Portfolio → Abschnitt „Ertrag und Finanzierung“ | fertig: Gruppen-NOI nur, wenn für alle Häuser Kosten erfasst sind, sonst Teilsumme als „unvollständig“ |
| Mietauslaufprofil und WALT | Balkendiagramm der Soll-JNKM nach Vertragsende (12/24/36 Monate, später, unbefristet) und WALT je Nutzungsart. | Auslaufende Gewerbemieten werden früh sichtbar. | Haus, Gesellschaft, Portfolio → „Mietauslaufprofil“; Analyse → Auswertungen → Verteilungen | fertig |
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
| Fristen | Zeigt alle Termine: Zinsbindung, Zinsanpassung variabler Kredite, Kreditende, Covenant-Test, Sondertilgung, Mietende, Versicherung (Ablauf, letzter Kündigungstermin, Nachweis an die Bank, Ablauf ohne Nachfolger), Energieausweis; die Warnung „Mietrückstand über 2 Monatsmieten“ und die Anfrage an die Hausverwaltung nennen zusätzlich die Entwicklung zum Vormonat. | Keine Frist geht verloren. | Überblick → Fristen | fertig |
| Aufgaben | Macht aus Warnungen und Fristen Aufgaben mit Zuständigem. | Offene Punkte werden abgearbeitet. | Überblick → Aufgaben | fertig |
| Notizen und Kommentare | Notizen an Gesellschaft, Haus, Kredit, Mieter und Dokument, auf Wunsch zu einer bestimmten Zahl (kleines Stift-Symbol neben der Zahl), mit Verfasser, Datum, optionaler Fälligkeit (erscheint im Fristen-Kalender), erwähnter Person und Aufgabe; Sichtbarkeit je Notiz: intern oder zusätzlich für gewählte Gruppen. | Absprachen und Erklärungen stehen direkt an der Zahl oder am Objekt und gehen nicht in E-Mails verloren; Investoren und Hausverwaltungen sehen interne Notizen nie. | Karte „Notizen“ unten auf den Seiten von Gesellschaft, Haus, Kredit, Mieter und Dokument; Stift ✎ neben einer Zahl; Überblick → Notizen (Filter Gesellschaft, Art, Textsuche, „An mich“, Fälligkeit) | fertig: Stift-Symbol an den Kennzahl-Kacheln von Haus und Gesellschaft sowie an Restschuld und Zinssatz des Kredits, an anderen Zahlen über die Auswahl „Bezieht sich auf Zahl“; schreiben nur Admins und Mitarbeiter; es wird nichts verschickt, Erwähnte finden die Notiz unter „An mich“; die Übersicht braucht das Recht „Übersicht“ |
| Stichtags-Ansicht („Stand zum“) | Oben links in jeder Ansicht lässt sich ein früherer Tag wählen (Schnellwahl als Segment-Schalter: Heute, letztes Monats-, Quartals-, Jahresende; beliebiger Tag und „Zwei Stichtage vergleichen“ im Kalender-Menü daneben; unter 768 px steht die Schnellwahl im Menü); alle Ansichten, Kennzahlen, Diagramme und Exporte rechnen dann mit dem letzten bis dahin gültigen Wert, ein Hinweisbalken zeigt „Ansicht zum …“, nichts ist änderbar. „Stichtage vergleichen“ stellt zwei Stichtage nebeneinander, mit Differenz, gesamt und je Gesellschaft. | Der Stand zum Jahresende oder Quartalsende lässt sich jederzeit wieder aufrufen und mit heute vergleichen, ohne dass heutige Werte in die Vergangenheit rutschen. | oben links „Stand zum“ · Kalender-Menü → Zwei Stichtage vergleichen · Analyse → Stichtagsvergleich | teilweise: Verkehrswerte, Gutachten, Kredite, Salden, Buchungen, Kontostände, Investitionen, Kapitalbewegungen und der Hausbestand gelten zum Stichtag; Mieten kommen aus der letzten vollständigen Mieterliste bis zum Stichtag, ohne Liste steht „unbekannt“; Mietrückstände sind in der Vergangenheit „unbekannt“; Stammdaten (Flächen, Vertragsdaten, Zinssatz), Dokumente, Aufgaben, Notizen und eingefrorene Berichte zeigen ihren letzten Stand; die Mieter- und Vertragslisten zeigen die Vertragsmieten |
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
| Leerstand: Status, Freigabe und entgangene Miete | Je aktuellem Leerstand: „leer seit“ mit Tagen leer (aus Mietvertragsende bzw. Mieterlisten-Historie), Status (in Renovierung, zur Vermietung freigegeben, in Vermarktung, Mietvertrag unterschrieben mit „Einzug ab …“), „zur Vermietung freigegeben seit“ mit Tagen und entgangene Soll-Miete seit Leerstand und seit Freigabe (erwartete Miete × 12 ÷ 365 × Tage, ⓘ mit Herleitung); Filter nach Status, Kacheln „entgangene Soll-Miete“ und „freigegeben, aber leer“. Status per „Status melden“ von Hand oder aus dem HV-Bericht, mit Quelle und Datum. | Man sieht sofort, welche Wohnung schon lange vermietbar ist und was das kostet. | Mieter und Einheiten → Leerstände | fertig; ohne erwartete Miete bleibt die entgangene Miete „unbekannt“, Meldungen vor dem aktuellen Leerstandsbeginn zählen nicht |
| HV-Konten je Haus | Je Haus das Konto der Hausverwaltung (Bank, IBAN, Hausverwaltung, im Bearbeiten-Modus änderbar) mit Kontoständen je Stichtag und Quelle (z. B. „HV-Bericht 31.10.2026, Seite 1“), Mietrückständen und Kautionen laut HV sowie den Überweisungen an die Gesellschaft (Datum, Betrag). Stände älter als 45 Tage sind markiert. Die Entwicklung (Diagramm, Tabellen) ist nur aufklappbar. Erfassung von Hand oder aus dem HV-Bericht. | Liquidität, die bei der Hausverwaltung liegt, ist belegt und mit Stichtag sichtbar. | Häuser → Häuser → Haus öffnen → Karte „HV-Konten“ | fertig; Löschen nur im Bearbeiten-Modus |
| Mindestbestand HV-Konto | Je HV-Konto der Betrag, den die Hausverwaltung für laufende Kosten und Rücklage behält, mit Quelle (Absprache mit der HV); im Bearbeiten-Modus eintragbar. Leer = nicht festgelegt: der ganze Stand gilt als verfügbar, mit Marke und Link. Kautionen werden nicht abgezogen, aber angezeigt. | Der Übertragsvorschlag nimmt der Hausverwaltung nicht das Geld für ihre laufenden Zahlungen weg. | Haus öffnen → Karte „HV-Konten“ → Mindestbestand (Bearbeiten-Modus) | fertig |
| HV-Bericht auslesen | Liest einen HV-Bericht (PDF, Bild oder Excel) aus: Stichtag, Kontostand, Mietrückstände, Kautionen, Überweisungen an den Eigentümer und Leerstands-Status, jeweils mit Seite und Zitat. Nur ein Vorschlag: übernommen wird, was angekreuzt und bestätigt wird; Haus und Konto werden über IBAN bzw. Objekt erkannt. Auch für Einträge im Posteingang („Als HV-Bericht auslesen“). | Monatsberichte der Hausverwaltung müssen nicht abgetippt werden, jede Zahl bleibt belegt. | Haus öffnen → „HV-Konten“ → „HV-Bericht auslesen“ bzw. Dokumente und Berichte → Posteingang → Eintrag öffnen | teilweise: ohne KI-Schlüssel nur Musterauslese für einfache Textberichte; der automatische Abruf aus einem Mail-Postfach ist vorbereitet (`pruefeEingangAufHvBericht`), aber nicht angeschlossen |
| Mieter | Führt Mietverhältnisse mit Ist-Miete, Soll-Miete und Rückstand; beim Rückstand steht die Entwicklung zum Vormonat (Pfeil, Farbe, Tooltip). | Rückstände und Vertragsdaten sind im Blick. | Mieter und Einheiten → Mieter | fertig |
| Rückstände mit Vormonatsvergleich | Zeigt je Mieter den Rückstand aktuell und im Vormonat (oder vor 3, 6, 12 Monaten bzw. einem frei gewählten Monat), die Veränderung in € und in Monatsmieten, den Rückstand in Monatsmieten, seit wann ununterbrochen im Rückstand und einen Verlauf der letzten 12 Monate; Filter „gestiegen“, „neu“, „über 2 Monatsmieten“, „länger als 3 Monate“, Summenzeile mit Anzahl je Entwicklung. | Man sieht sofort, wo sich Rückstände aufbauen, und nicht nur, wo sie bestehen. | Mieter und Einheiten → Rückstände | fertig; Monatsmieten = Rückstand ÷ Ist-Miete (zahlt der Mieter nichts: ÷ Soll-Miete, gekennzeichnet), gleiche Basis wie die Fristen-Warnung „über 2 Monatsmieten“, die Hauswarnung in der Übersicht und die Rückstands-Ampel. Ohne Mieterliste mit Rückstandsspalte im Vergleichsmonat steht „unbekannt“. Ältere Mieterlisten aus früheren Importen haben keine Rückstandswerte. |
| Indexmieten | Rechnet fällige Anpassungen aus dem Verbraucherpreisindex. | Keine mögliche Erhöhung wird übersehen. | Mieter und Einheiten → Mieterhöhungen → Indexmieten | fertig |
| Serienbriefe | Erstellt Briefe an Mieter aus Vorlagen, mit Vorschau und PDF. | Mieterhöhungen gehen schneller raus. | Mieter und Einheiten → Mieterhöhungen → Serienbriefe | fertig |
| Anfragen an Hausverwaltungen | Schreibt E-Mails an Hausverwaltungen aus Vorlagen, mit Vorschau. Gesendet wird nur auf Klick. Gespeicherte Anfragen sieht und öffnet nur, wer die betroffenen Häuser, Gesellschaften und Mieter sehen darf. | Rückfragen sind dokumentiert, nichts geht automatisch raus. | Mieter und Einheiten → Mieterhöhungen → Anfragen an Hausverwaltungen | teilweise: lokal geht die Post in ein Test-Postfach, echter Versand braucht einen Mailserver |
| Gewerbe | Zeigt Gewerbeeinheiten mit Laufzeiten und Mieten. | Auslaufende Gewerbeverträge fallen auf. | Mieter und Einheiten → Gewerbe und Stellplätze → Gewerbe | fertig |
| Stellplätze | Zeigt Stellplätze mit Fläche, Stückzahl und Miete. | Stellplätze verfälschen die Wohnkennzahlen nicht. | Mieter und Einheiten → Gewerbe und Stellplätze → Stellplätze | fertig |
| Investitionen | Führt Maßnahmen mit Budget, Kosten und Rendite aus Mehrmiete. | Man sieht, ob sich eine Maßnahme lohnt. | Häuser → Investitionen | fertig |
| Energie/ESG | Führt Energieausweise und Verbräuche je Haus. | Ablaufende Ausweise und schlechte Klassen fallen auf. | Häuser → Energie/ESG | fertig |
| Versicherungen | Führt alle Policen je Haus oder Gesellschaft (Art, Versicherer, Makler, Policennummer, Laufzeit, Kündigungsfrist, Summe bzw. Wert 1914 × Anpassungsfaktor, Selbstbehalt, Prämie, gedeckte Risiken, Sicherungsschein je Kredit, verknüpfte Dokumente) und berechnet Ende der laufenden Periode, letzten Kündigungstermin und Status (aktiv, läuft bald ab, Kündigungsfrist läuft bald ab, Kündigung verpasst, abgelaufen mit/ohne Nachfolger, Nachweis an Bank fehlt); Filter nach Gesellschaft, Haus, Art, Versicherer, Ablauf in 3/6/12 Monaten, ohne Sicherungsschein, Status; je Haus Pflichtdeckung (Wohngebäude, Haftpflicht, dazu Arten aus Kreditauflagen) mit Lücken, Unterversicherungs-Richtwert gegen Wiederaufbau- bzw. Gebäudewert, Prämie je Haus, Gesellschaft und m². Ablauf, Kündigungstermine und Nachweise an die Bank stehen im Fristenkalender (Art „Versicherung“) und als Hinweise in der Arbeitsliste; Vorlaufzeiten unter Verwaltung → Einstellungen. | Keine Police läuft unbemerkt aus, keine Kündigung wird verpasst, und Bankauflagen zur Versicherung sind jederzeit belegt. | Häuser → Versicherungen | fertig (Hinweise zählen nicht für die Ampel je Gesellschaft; Unterversicherung nur Richtwert) |
| Bewirtschaftungskosten je Haus | Erfasst die nicht umlagefähigen Kosten des Eigentümers je Kalenderjahr und Art (Verwaltung, laufende Instandhaltung, nicht umlagefähige Betriebskosten, Sonstiges) mit Quelle und Belegdatum; zeigt Summe und Vollständigkeit je Jahr und welches Jahr für den NOI zählt. Werte im Bearbeiten-Modus änderbar (Eingabe am … durch …, Änderungsprotokoll). | Grundlage für NOI, NIY, Debt Yield und Cashflow; Lücken stehen unter „Fehlende Daten“ mit Hinweis auf HV-Jahresabrechnung, WEG-Abrechnung oder Hausbudget. | Häuser → Haus → „Bewirtschaftungskosten“ | fertig: keine automatische Übernahme aus HV-Berichten (nur manuelle Eingabe) |
| Kaufnebenkosten und Verlängerungsoption | Kaufnebenkosten mit Quelle je Haus (Stammdaten) und „Ende inkl. Verlängerungsoption“ je Mietvertrag, beides im Bearbeiten-Modus; die Vertragsauslese schlägt das Optionsende vor. | Grundlage für NIY und „WALT inkl. Optionen“. | Haus → Stammdaten; Mieter → Mietvertrag | fertig |
| Instandhaltung | Plant Bauteile mit Zyklus und Kosten. | Große Ausgaben kommen nicht überraschend. | Häuser → Investitionen → Instandhaltung | fertig |
| Hausverwaltungen | Zeigt je Verwaltung ihre Häuser und die Leerstandsentwicklung. | Verwaltungen lassen sich vergleichen. | Mieter und Einheiten → Hausverwaltungen | fertig |
| Entwicklung der Jahresnettokaltmiete je Hausverwaltung | Diagramm mit einer Linie je Hausverwaltung: je Monat die Soll-JNKM aller Häuser, die sie am Monatsende betreut (Wechsel der Hausverwaltung zählen ab ihrem Datum), aus der neuesten Mieterliste je Haus. Umschalter „in €“ / „Veränderung in %“ (Voreinstellung; gegenüber dem ersten Monat des Zeitraums = 0 %) / „% zum Vorjahresmonat“, Zeitraum 12 Monate, 3 Jahre oder alles. Tooltip mit Hausverwaltung, Monat, JNKM, Veränderung, Anzahl Häuser mit Mieterliste und Stichtagen der Listen. Darunter eine sortierbare Tabelle: JNKM aktuell, vor 12 Monaten, Veränderung in € und % (mit ⓘ-Herleitung). | Hausverwaltungen mit großen und kleinen Beständen lassen sich bei der Mietentwicklung vergleichen. | Mieter und Einheiten → Hausverwaltungen → Karte „Entwicklung der Jahresnettokaltmiete je Hausverwaltung“ | fertig: im Browser mit CR Demo und Demo geprüft. Monate ohne gültige Mieterliste bleiben Lücken; fehlt bei einzelnen betreuten Häusern die Liste, ist der Wert unvollständig (hohler Punkt, „*“ in der Tabelle). Zu- und Verkäufe sowie Wechsel verändern die Summe (bei „alles“ kann die %-Veränderung deshalb sehr groß werden). Im Demo-Mandanten reichen die Mieterlisten nur bis 06/2026 zurück, „vor 12 Monaten“ ist dort unbekannt. |
| Liniendiagramme mit vielen Linien | Alle Liniendiagramme der App nutzen eine gemeinsame Komponente. Jede Linie hat eine eigene Farbe (acht klar unterscheidbare Farben je Design) und ein Symbol (Kreis, Quadrat, Dreieck …) an einzelnen Punkten, am Linienende und in der Legende; gestrichelt bedeutet weiterhin nur Vergleichs- oder Teilwerte. Am rechten Ende steht der Name jeder Linie, Beschriftungen werden auseinandergeschoben. Maus oder Tastatur auf Legende oder Linie hebt sie hervor (3 px, die anderen blass), Klick in der Legende hält sie fest. Das Fadenkreuz zeigt zum nächsten Zeitpunkt alle Linien im Tooltip, nach Wert absteigend, „unbekannt“ zuletzt; Pfeiltasten im Diagramm wechseln den Zeitpunkt. Bei mehr als sechs Linien sind die fünf mit dem höchsten letzten Wert vorne, der Rest liegt dünn grau im Hintergrund; „Reihen wählen“ ändert das, „Einzeln“ zeigt jede Linie in einem kleinen Diagramm mit gleicher Achse. Säulen- und Wasserfalldiagramme nutzen dieselben Farben und denselben Tooltip (auch per Tastatur). Der One-Pager (PDF) zeigt Symbole und den letzten Wert am Linienende. | Auch bei vielen Linien bleibt ein Diagramm lesbar, ohne Farbsehen unterscheidbar und mit Tastatur bedienbar. | jedes Liniendiagramm, z. B. Mieter und Einheiten → Hausverwaltungen, Analyse → Auswertungen → Verlauf, Gesellschaften → Liquidität, Analyse → Szenarien | fertig: im Browser mit CR Demo und Demo geprüft (Hausverwaltungen, Auswertungen → Verlauf, Liquidität, Szenarien, Gesellschaft → Finanzen, One-Pager). Die Auswahl „Reihen wählen“ wird im Browser gespeichert (nicht je Benutzer auf dem Server); Beschriftungen am Linienende erscheinen ab 360 px Diagrammbreite; der Verlauf der Jahresnettokaltmiete eines Hauses ist eine eigene Darstellung und unverändert. |
| Verlauf der Jahresnettokaltmiete (Haus) | Diagramm „Jahresnettokaltmiete (Soll) im Zeitverlauf“ aus allen gespeicherten Mieterlisten seit Ankauf (je Stand Soll-Monatsmieten der vermieteten Einheiten × 12), Zeitraum 12 Monate, 3 Jahre oder seit Ankauf, Ist-Linie einblendbar, Tooltip mit Wert, Stichtag und Quelle. | Mietsteigerungen, Minderungen und Einbrüche eines Hauses sind auf einen Blick sichtbar und belegt. | Häuser → Häuser → Haus öffnen → Karte „Jahresnettokaltmiete (Soll) im Zeitverlauf“ | fertig; fehlende Stände bleiben eine Lücke (Abstand über dem Doppelten des üblichen, mindestens 45 Tage), reine Leerstandslisten haben keinen Wert, Stände mit fehlenden Mieten sind als unvollständig (hohler Punkt) markiert |
| Spalte „Notizen“ mit Schnelleingabe | In den Listen Einheiten, Mieter und Leerstand zeigt eine Spalte die neueste Notiz der Einheit gekürzt (voller Text im Tooltip) und die Anzahl weiterer; Klick in die Zelle öffnet ein Eingabefeld, Enter speichert eine interne Notiz mit Verfasser und Datum. Filter „mit Notiz“ / „ohne Notiz“. | Stand und Absprachen zu Leerständen stehen direkt in der Liste, ohne Seitenwechsel. | Mieter und Einheiten → Einheiten, Mieter oder Leerstände → Spalte „Notizen“ | fertig; Notizen hängen an der Einheit und erscheinen auch unter Überblick → Notizen und am Haus; schreiben dürfen Admins und Mitarbeiter mit Recht „Häuser“, kein Bearbeiten-Modus nötig |
| Mietänderungen und befristete Minderungen | Erkennt jede Änderung der Soll-Miete aus den Mieterlisten und ordnet ihr eine Art zu (Mieterhöhung, Indexanpassung, Staffel, Mieterwechsel, Korrektur, befristete Minderung, Ende der Minderung); zeigt „Letzte Mietänderung: Datum, von X € auf Y €, Art“ bei der Ausgangsmiete und den Verlauf je Mietverhältnis. Sinkt die Miete und kehrt innerhalb von 12 Monaten auf den alten Wert zurück, wird „befristete Minderung“ vorgeschlagen, ein unerklärter Rückgang als „Mietrückgang prüfen“ markiert; Bestätigen oder Korrigieren (mit Grund, Zeitraum, Notiz) per Klick, gespeichert mit Datum und Benutzer. | Minderungen verfälschen weder die Frist noch die Kappungsgrenze; laufende Minderungen fallen bei „Mieterhöhung möglich“ auf. | Mieter und Einheiten → Mieter → Mietverhältnis → Karte „Mietänderungen“; Hinweise auch in Mieter, Fristen, Indexmieten, Serienbriefe | fertig; Minderungen zählen nicht als letzte Mietänderung und setzen die Frist nicht neu, Grundlage für Mieterhöhung, Kappungsgrenze und Marktvergleich ist die vertragliche Miete ohne Minderung; Mieter mit laufender Minderung sind markiert und keine normalen Kandidaten. Eine Minderung ohne erkannte Änderung in den Mieterlisten lässt sich noch nicht von Hand anlegen. Die Regeln zu Frist und Kappungsgrenze vor echtem Einsatz rechtlich prüfen lassen. |

![Ein Haus mit Kennzahlen, Einheiten und dem Knopf für den One-Pager](bilder/06-haus.jpg)

### 2.3 Finanzierung

| Funktion | Was sie tut | Nutzen | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Kredite | Listet alle Kredite mit Bank, Zins, Zinsbindung und belegter Restschuld. | Die gesamte Finanzierung steht in einer Liste. | Finanzierung → Kredite | fertig |
| Kreditspiegel | Zeigt je Kredit und Monat Bank, Gesellschaft, Häuser, belegte Restschuld im Vergleichsmonat und aktuell mit Veränderung, Zins und Tilgung laut Bank (Buchungen) und laut Tilgungsplan, die Abweichung Bank − Plan in € (Zins, Tilgung, Restschuld, ab 1 € rot, ⓘ mit Herleitung) sowie Zinssatz, fest/variabel und Zinsbindung; Markierungen „Abweichung vom Plan“, „Buchung fehlt“, „Sondertilgung“, „kein Tilgungsplan hinterlegt“ (Plan-Spalten dann „unbekannt“). Monat frei wählbar (Voreinstellung letzter vollständiger Monat), Vergleich mit jedem früheren Monat, Summen je Gesellschaft und gesamt, Filter nach Markierung, Bank und Gesellschaft, je Kredit aufklappbarer Monatsverlauf der letzten 12 Monate (Bank gegen Plan). Abweichungen und fehlende Buchungen des letzten vollständigen Monats stehen als Hinweis in der Arbeitsliste der Startseite. | Fehler der Bank, fehlende Kontoauszüge und Sondertilgungen fallen jeden Monat sofort auf, mit Beleg und Betrag. | Finanzierung → Kreditspiegel | fertig (Plan nur aus hinterlegten Tilgungsplänen, ohne Plan wird nichts geschätzt; die Hinweise zählen nicht für die Ampel je Gesellschaft) |
| Versicherungsauflagen | Hält je Kredit fest, welche Versicherungen der Kreditvertrag verlangt (mit Sicherungsschein, Nachweistermine) und prüft je belastetem Haus, ob eine laufende Police mit Sicherungsschein und rechtzeitigem Nachweis besteht; Mängel erscheinen am Kredit, in der Covenant-Spalte der Gesellschaft und in der Arbeitsliste. | Auflagen der Bank zur Versicherung werden nicht übersehen. | Kreditseite → Versicherungsauflagen | fertig |
| Kreditseite | Zeigt Salden je Jahr, Buchungen, Covenants, Sicherheiten und Tilgungsplan. | Jeder Kredit ist bis zum Beleg nachvollziehbar. | Finanzierung → Kredite → Kredit anklicken | fertig |
| Covenant-Nachweis | Erzeugt ein PDF mit allen Covenants eines Kredits zum Stichtag (LTV, DSCR, ICR, Debt Yield (NOI)). | Der Nachweis für die Bank ist in Minuten fertig. | Kreditseite → „Covenant-Nachweis“ | fertig |
| Refinanzierung | Zeigt auslaufende Zinsbindungen und Laufzeiten mit Vorlauf und nötigen Unterlagen. | Anschlussfinanzierungen werden rechtzeitig vorbereitet. | Finanzierung → Refinanzierung | fertig |
| Zinsrisiko | Zeigt Durchschnittszins, Bindung, Anteile fest und variabel und Mehrkosten bei Zinsanstieg. | Das Zinsrisiko ist in Euro greifbar. | Finanzierung → Zinsrisiko | fertig |
| Zinsanpassungen | Zeigt je variablem Kredit den nächsten Anpassungstermin (aus Vertrag: Abstand und ein Termin, sonst aus dem Referenzzins und der Auszahlung abgeleitet), den Referenzzins heute, Marge und Floor, den aktuellen Satz (Fixing am letzten Termin) und als Prognose zum heutigen Referenzzins den neuen Zinssatz, die neue Rate bzw. Zinslast und die Veränderung je Rate und je Jahr. Termine stehen im Fristenkalender und in den nächsten 90 Tagen als Hinweis in der Arbeitsliste. Floor, Abstand und Termin sind neue Felder am Kredit. | Steigende Zinslasten variabler Kredite sind vor dem Termin in Euro sichtbar. | Finanzierung → Zinsrisiko → Zinsanpassungen | fertig (Prognose nimmt an, dass der Referenzzins bis zum Termin gleich bleibt; Annuität: Rate bleibt, nur der Zinsanteil ändert sich) |
| Sondertilgungen | Zeigt je Kredit, was im Jahr erlaubt, genutzt und noch offen ist. | Sondertilgungsrechte verfallen nicht ungenutzt. | Finanzierung → Zahlungen → Sondertilgungen | fertig |
| Sicherheiten | Führt Grundschulden, Bürgschaften und Abtretungen je Haus und Kredit. | Freie Sicherheiten sind erkennbar. | Finanzierung → Sicherheiten | fertig |
| Beleihungsreserve | Rechnet die mögliche Nachfinanzierung bis zu einem Ziel-LTV. | Man sieht, wo noch Finanzierungsspielraum ist. | Finanzierung → Sicherheiten → Beleihungsreserve | fertig |
| Bankangebote | Liest Angebote aus und vergleicht sie mit Gesamtkosten und Effektivzins. | Das beste Angebot ist belegt. | Finanzierung → Refinanzierung → Bankangebote | fertig |
| Tilgungspläne | Zeigt die hinterlegten Tilgungspläne je Kredit. | Plan und Ist lassen sich vergleichen. | Finanzierung → Zahlungen → Tilgungspläne | fertig |
| Zins & Tilgung je Quartal | Zeigt je Quartalsende Zinsen, Tilgung und Zinsen + Tilgung je Kredit, Gesellschaft und Portfolio: vergangene Monate aus gebuchten Ist-Zahlungen, kommende als Plan aus Tilgungsplan bzw. Konditionen; Sondertilgungen und Schlusszahlungen getrennt, fehlende Kontoauszüge als Lücke. | Man sieht vorab, wie viel zum Quartalsende abgebucht wird, und kann die Liquidität danach planen. | Finanzierung → Zahlungen → Zins & Tilgung je Quartal | fertig (Plan nach Ende der Zinsbindung rechnet mit dem bisherigen Zinssatz und ist als „Annahme“ markiert) |
| Monatsübersicht: Deckung Zins & Tilgung | Je Gesellschaft die Frage, ob das Gesellschaftskonto für die nächste Zins- und Tilgungszahlung reicht. Zahltermin = frühestes Monatsende nach dem gewählten Monat mit einer Rate; Zeitraum bei nur monatlichen Krediten bis Ende Folgemonat, mit quartalsweisem Kredit bis zum nächsten Quartalsende (Umschalter „nächste Zahlperiode“ / „bis Quartalsende“). Fällig (F) = Zins + Tilgung (+ Schlusszahlung, markiert) wie auf „Zins & Tilgung je Quartal“; spätere Halbjahres-/Jahresraten nur als Hinweis. Drei Stufen: **Reicht** (Gesellschaftskonto G ≥ F, Puffer), **Übertrag nötig** (G + HV verfügbar H ≥ F, Vorschlag je Haus, größtes Guthaben zuerst), **Einzahlung nötig** (Betrag nach Übertrag aller HV-Guthaben); **Unbekannt** mit Link zum Nachtragen. H = Summe je aktivem HV-Konto max(0, Stand − schon überwiesene Beträge − Mindestbestand). Kein erwarteter Zufluss eingerechnet. Marken: unter Mindestliquidität, Stand veraltet, HV-Stand fehlt, Mindestbestand nicht festgelegt. Kacheln, sortierte Liste (Einzahlung, Übertrag, unbekannt, reicht), Zeilen gelb/rot, Summenzeile, ⓘ-Herleitung überall. Aufklappbar: Raten je Kredit, HV-Konten mit Übertragsvorschlag und „Übertrag als erledigt erfassen“, darunter der bisherige Ausblick. Die bisherigen Spalten (Konto­entwicklung und Reichweite) stehen unverändert in einer zweiten, zugeklappten Karte. Ergebniszeile auch auf der Gesellschaftsseite und unter Gesellschaftskonten; Warnung „Einzahlung nötig“ (hoch) bzw. Übertrag unter 14 Tagen (mittel) und Zeile auf der Übersicht. | Auf einen Blick sehen, wo Geld von der Hausverwaltung geholt oder neu eingezahlt werden muss, bevor die Bank abbucht. | Finanzierung → Zahlungen → Monatsübersicht: Deckung Zins & Tilgung | fertig: im Browser mit Demo und CR Demo geprüft (alle Stufen; Demo 10/2026 Übertrag, 11/2026 Einzahlung; CR 11/2026 Übertrag und Einzahlung, 09/2026 Unbekannt). Die App überweist nichts; die Warnung zählt nicht für die Ampel. |
| Gesellschaftskonten | Je Gesellschaft alle Bewegungen mit Datum, Betrag, Art und Quelle: HV-Ausschüttungen (aus den HV-Konten), Zins und Tilgung (Kreditbuchungen), Einlagen und Ausschüttungen der Gesellschafter (Kapitalkonten) sowie selbst erfasste Steuern, Steuerberater, Asset-Management-Fee, Bankgebühren, Ankäufe/Investitionen und sonstige Einnahmen/Ausgaben. Monatsendstand = Anfangsbestand + Bewegungen, abgeglichen mit dem belegten Kontostand je Monat (Abweichung markiert, fehlende Kreditbuchungen als Hinweis), Diagramm belegt/berechnet. | Jeder Kontostand ist aus Bewegungen nachvollziehbar, Lücken fallen sofort auf. | Finanzierung → Zahlungen → Gesellschaftskonten | fertig; Bewegungen werden von Hand erfasst (kein Bankabruf), Bearbeiten nur im Bearbeiten-Modus |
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
| Dokumenten-Checkliste | Zeigt die Pflichtdokumente je Gesellschaft, Haus und Kredit; den „Nachweis Gebäudeversicherung“ übernimmt sie automatisch aus der laufenden Gebäudepolice der Ansicht Versicherungen (gültig bis Ende der laufenden Periode). | Man sieht, was für Bank oder Verkauf noch fehlt. | Dokumente und Berichte → Dokumente → Dokumenten-Checkliste | fertig |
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
| Suche (Befehlspalette) | Findet Seiten nach Namen sowie Gesellschaften, Häuser, Einheiten, Mieter und Kredite. | Alles ist mit wenigen Tasten erreichbar. | Suchfeld unten links oder Strg+K | fertig |
| Export | Gibt jede Ansicht als Excel oder PDF aus, mit Quellen. | Zahlen lassen sich weitergeben. | Menü „Exportieren“ oben rechts → Excel oder PDF | fertig |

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
| Anmeldeseite | Zeigt links eine Markenfläche in den Farben der Seitenleiste (App-Name, Leitsatz, drei Vorteile, selbst gezeichnete Grafik) und rechts das Formular; unter 1024 px wird die Fläche ein schmales Band über dem Formular. Das Formular setzt den Cursor ins E-Mail-Feld, unterstützt den Passwort-Manager, hat „Passwort anzeigen“, einen Hinweis bei eingeschalteter Feststelltaste, einen Ladezustand und zeigt Fehler direkt am Formular (für Bildschirmleser angesagt); die E-Mail bleibt nach einem Fehlversuch stehen. Hinweis bei abgelaufener Sitzung, Fehler und Knöpfe für die Firmenanmeldung (SSO) bleiben. | Ein ruhiger, klarer Einstieg, der sagt, was die App kann, und Tippfehler beim Passwort vermeidet. | Adresse `/login` (vor der Anmeldung) | fertig: im Browser geprüft mit admin@cr-demo.local (richtig und falsch), `?sitzung=abgelaufen`, SSO-Fehler und SSO-Knopf, in Klassisch, Modern und Warm bei 1440 und 390 px. Design: Voreinstellung des zuletzt gewählten Mandanten (falls dessen Cookie noch da ist), sonst des einzigen Mandanten, sonst Klassisch; nach dem Abmelden mit mehreren Mandanten daher Klassisch. Statt des Logos steht der App-Name, weil das Logo nur nach der Anmeldung abrufbar ist. Keine externen Schriften oder Bilder. |
| Anmeldeprotokoll | Zeigt Anmeldungen und gesperrte Zugänge. | Fehlversuche fallen auf. | Verwaltung → Einstellungen → Anmeldeprotokoll | fertig |
| Navigation Reiter / Seitenleiste | Schaltet zwischen den beiden Darstellungen der Navigation um (siehe 2.0); wirkt sofort und wird je Benutzer gespeichert. | Jeder arbeitet so, wie es ihm liegt; Adressen, Rechte, Favoriten und „zuletzt angesehen“ gelten in beiden. | Schalter „Navigation“ unten in der Seitenleiste | fertig |
| Einstellungen: Voreinstellung der Navigation | Legt für den Mandanten fest, welche Navigation Benutzer sehen, die nicht selbst umgeschaltet haben (Standard: Reiter); steht im Änderungsprotokoll. | Der Admin entscheidet, womit neue Benutzer starten. | Verwaltung → Einstellungen | fertig |
| Design Klassisch / Modern / Warm | Schaltet das Aussehen um (Farben, Schrift, Abstände, Kennzahl-Karten, Diagrammfarben); wirkt sofort, wird je Benutzer gespeichert und gilt auch für PDFs und Excel-Exporte. | Jeder arbeitet im Stil, der ihm liegt; Zahlen und Inhalte bleiben in allen Designs gleich. | Schalter „Design“ oben rechts | fertig: Serienbriefe an Mieter bleiben bewusst neutral; Verlaufslinien nur bei Verkehrswert, Restschuld und Soll-Miete (dort gibt es Monatswerte) |
| Farbschema hell / dunkel / automatisch | Schaltet jedes der drei Designs auf eine eigene dunkle Fassung oder folgt dem Betriebssystem; wirkt sofort, ohne Aufblitzen beim Laden, je Benutzer gespeichert, Voreinstellung je Mandant. | Angenehmes Arbeiten abends und in dunkler Umgebung, ohne dass sich Zahlen, Inhalte oder die Bedeutung der Farben ändern. | Symbole Sonne / Mond / Bildschirm oben rechts neben „Design“; Voreinstellung unter Verwaltung → Einstellungen → Farbschema | fertig: im Browser geprüft mit CR Demo und Demo in allen sechs Kombinationen (1440 und 390 px, Anmeldeseite, Übersicht, Häuser, Haus, Kredite, Hausverwaltungen, Auswertungen, Rückstände, Einstellungen, Befehlspalette, Herleitung). PDFs, Excel und Druck bleiben bewusst hell; Serienbriefe an Mieter bleiben neutral. Die Anmeldeseite kennt das Farbschema nur aus dem Browser (nach Abmelden auf einem neuen Gerät: wie das Betriebssystem). Unter 768 px bricht der Schalter wie der Design-Schalter in der Werkzeugleiste um. |
| Einstellungen: Voreinstellung des Designs | Legt für den Mandanten fest, welches Design Benutzer sehen, die nicht selbst gewählt haben (Standard: Klassisch); steht im Änderungsprotokoll. | Der Admin bestimmt den Auftritt für alle neuen Benutzer. | Verwaltung → Einstellungen | fertig |
| Design-Vorschau | Zeigt je Design eine kleine Karte in den echten Farben und Formen (Kachel, Tabellenzeile, Diagrammlinie) mit Untertitel (sachlich, hochwertig, klar) und Zielgruppe in einem Satz; dieselbe Vorschau erscheint beim Darüberfahren über den Design-Schalter. | Man sieht vor dem Umschalten, wie ein Design wirkt und für wen es gedacht ist. | Verwaltung → Einstellungen → Design; Schalter „Design“ oben rechts (darüberfahren) | fertig |
| Eigene Akzentfarbe in allen Designs | Die Farbe aus dem Branding ersetzt in Klassisch, Modern und Warm die Akzentfarbe; Stufen werden in OKLCH gerechnet, bei zu wenig Kontrast wird automatisch eine dunklere Stufe genommen und je Design angezeigt. Das Logo steht oben in der Seitenleiste, auf der Anmeldeseite und in PDFs. | Die App trägt die Farbe des Unternehmens, ohne dass Lesbarkeit verloren geht. | Verwaltung → Einstellungen → Branding → „Akzentfarbe in den Designs“ | fertig: Diagrammfarben und Verweisflächen bleiben die des Designs; das Logo auf der Anmeldeseite nur, wenn der Mandant bekannt ist (Cookie oder einziger Mandant) |
| Herleitung als Seitenleiste (Modern) | Im Design Modern öffnet ein Klick auf einen Wert mit ⓘ die Herleitung als ruhige Leiste von rechts (gleicher Inhalt wie sonst im Aufklappbereich); Esc oder ein Klick daneben schließt sie. | Die Tabelle bleibt sichtbar, während man die Herleitung liest. | jeder Wert mit ⓘ, Design „Modern“ | fertig: unter 640 px Breite bleibt es beim Aufklappen |
| Vorjahr und Covenant-Grenze unter Kennzahlen | Zeigt klein unter Verkehrswert, Restschuld und Soll-Miete den Wert ein Jahr früher und unter LTV/DSCR die Spanne der Covenant-Grenzen der Kredite. | Entwicklung und Abstand zur Vertragsgrenze auf einen Blick, ohne in die Kreditseiten zu wechseln. | Überblick → Kennzahlen; Gesellschaft; Haus | fertig: Vorjahr der Restschuld nicht je Haus (Kredite mehrerer Häuser), dort nur Covenant-Grenzen |
| Änderungsprotokoll | Zeigt, wer wann was geändert hat. | Jede Änderung ist nachvollziehbar. | Verwaltung → Änderungsprotokoll | fertig |
| Bearbeiten-Modus (globaler Schalter) | Schalter „Bearbeiten“ oben rechts neben „Stichtage und Quellen“ auf jeder Seite, in allen Designs und Navigationsvarianten; bleibt beim Seitenwechsel an, bis man ihn ausschaltet, ein schmaler Balken zeigt „Bearbeiten-Modus aktiv“. Im Modus ist jeder angebundene Ausgangswert dort änderbar, wo er steht (anklicken, ändern, Enter; Esc bricht ab): Namen von Gesellschaft, Portfolio, Haus, Einheit, Mieter, Gesellschafter, Investor, Hausverwaltung, Kredit und Bank; Daten wie Kaufdatum, Mietbeginn/-ende, Zinsbindung, Laufzeit, Auszahlung, Gutachten- und Saldenstichtage; Zahlen wie Mieten, Flächen, Kaufpreis, Verkehrswert, Kreditbeträge, Zinssätze, Tilgung, Kontostände, Salden, Beteiligungen; Texte wie Adressen, Notizen, Beschreibungen. Gespeichert wird sofort je Feld an der Quelle mit „gespeichert“ und „Rückgängig“; ungültige Eingaben werden am Feld erklärt. Quelle „Eingabe am … durch …“ beim ⓘ und mit „Stichtage und Quellen“, alter Wert im Verlauf und im Änderungsprotokoll. Berechnete Werte zeigen „Angaben ändern“ bzw. „Überschreiben“. | Korrekturen gehen schnell und direkt dort, wo der Fehler auffällt, bleiben nachvollziehbar und wirken sofort in allen Listen, Kennzahlen, Berichten und Exporten. | Schalter „Bearbeiten“ oben rechts (sichtbar mit Schreibrecht in mindestens einem Bereich) | fertig: im Browser mit CR Demo geprüft (Schalter auf allen Seiten und Designs, Name/Datum/Betrag ändern, Rückgängig, Fehler am Feld, Schloss bei Nur-Lesen-Bereich, kein Schalter für Investor und Bank). Einschränkungen: leere Angaben in zusammengesetzten Kopfzeilen (z. B. fehlende E-Mail eines Investors) lassen sich dort nicht nachtragen, dafür bleibt das Formular „Stammdaten“; Auswahlfelder (Art, Rechtsform-Liste, Zinsart) und Kennzahlen aus Mieterlisten sind nicht direkt änderbar; in der Stichtags-Ansicht sind alle Felder gesperrt. |
| Schloss bei gesperrten Feldern | Im Bearbeiten-Modus zeigen Werte, die man nicht ändern darf (Bereich nur lesen, außerhalb des Ausschnitts, Mieterdaten ohne Recht „Hausverwaltungsdetails“, Stichtags-Ansicht), ein Schloss mit Grund. | Man sieht sofort, warum ein Wert nicht änderbar ist. | Bearbeiten einschalten, Wert mit 🔒 | fertig |
| Start im Browser ohne Installation | Startet die App in GitHub Codespaces mit Demo-Daten; bei jedem Start wartet der Codespace, bis die App antwortet (`/api/gesund`), und zeigt Adresse und Zugangsdaten. | Vorführen ohne eigene Installation und ohne Handarbeit. | README, Abschnitt „Codespace in 2 Schritten“ | teilweise: Ablauf in der Entwicklungsumgebung nachgestellt (Erstellen, Anmeldung über eine nachgebildete Weiterleitung, Neustart), noch nicht in einem echten Codespace; Ursache des HTTP 502 dort nicht nachstellbar |
| Codespace aktualisieren | Ein Befehl holt den neuesten Stand (`git pull`), installiert Pakete nur bei geänderter `package-lock.json`, erzeugt den Prisma-Client, spielt Migrationen ein, baut, startet neu, wartet auf `/api/gesund` und zeigt Adresse und Zugangsdaten; bei einem Fehler läuft die bisherige Version weiter. | Updates mit Schemaänderungen brechen nicht mehr ab, die Demo-Daten bleiben erhalten. | Im Codespace-Terminal: `bash .devcontainer/aktualisieren.sh` | teilweise: in der Entwicklungsumgebung mit Schemaänderung und mit absichtlich kaputtem Build geprüft, noch nicht in einem echten Codespace; Migrationen werden nicht zurückgenommen |
| Demo-Daten im Codespace neu laden | Löscht nach Rückfrage alle Daten im Codespace und legt die Demo-Mandanten neu an. | Nach dem Ausprobieren schnell zurück zum Ausgangsstand. | Im Codespace-Terminal: `bash .devcontainer/demo-neu.sh` | teilweise: in der Entwicklungsumgebung geprüft, noch nicht in einem echten Codespace |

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
| Entgangene Soll-Miete | Miete, die seit Leerstandsbeginn bzw. seit Freigabe nicht eingenommen wurde. | Erwartete Monatsmiete × 12 ÷ 365 × Tage |
| Reichweite Gesellschaftskonto | Bis zu welchem Quartal das Guthaben nicht negativ wird. | Stand je Quartal = Vorquartal + HV-Ausschüttung + Einnahmen − Zins − Tilgung − laufende Ausgaben |
| Zufluss je Quartal | Erwartete Ausschüttung der Hausverwaltungen an die Gesellschaft. | Summe der HV-Ausschüttungen der letzten 12 Monate ÷ Anzahl Quartale (höchstens 4; Ausreißer: über 30 % Abweichung vom Median desselben HV-Kontos, markiert) |
| Übertrag nötig (Ausblick) | Was bis Ende des nächsten Quartals auf dem Gesellschaftskonto fehlt. | − tiefster erwarteter Monatsendstand bis Quartalsende (Stand Monatsende + erwartete HV-Ausschüttung − Zins − Tilgung − laufende Ausgaben je Monat) |
| Überdeckung | Wie viel nach Zins und Tilgung auf dem Gesellschaftskonto übrig bleibt. | Gesellschaftskonto (belegt, sonst berechnet) − (Zins + Tilgung bis Zeitraumende) |
| HV verfügbar | Was von den HV-Konten überwiesen werden kann. | Σ aktive HV-Konten max(0, jüngster Stand − danach schon überwiesen − Mindestbestand) |
| Einzahlung nötig | Was nach Übertrag aller verfügbaren HV-Guthaben noch fehlt. | Zins + Tilgung − Gesellschaftskonto − HV verfügbar |
| Kontoabgleich | Unterschied zwischen berechnetem und belegtem Kontostand am Monatsende. | Belegter Kontostand − (Anfangsbestand + Zuflüsse − Abflüsse) |
| Leerstandsquote | Anteil der leeren Fläche. | Leere Fläche ÷ Gesamtfläche × 100 (Wohnen und Gewerbe) |
| Erwartete Miete Leerstand | Miete, die leere Einheiten bringen sollen. | Summe der erwarteten Mieten leerer Einheiten |
| Verkehrswert | Marktwert laut jüngstem Gutachten. | Jüngster Wert bis zum Stichtag je Haus, summiert |
| Restschuld | Offener Kreditbetrag. | Jüngster belegter Saldo je Kredit (Kontoauszug, Bankbestätigung, Jahresabschluss) |
| LTV (Loan to Value) | Verschuldung im Verhältnis zum Wert. | Restschuld ÷ Verkehrswert × 100 |
| Eigenkapital | Wert, der nach Abzug der Schulden bleibt. | Verkehrswert − Restschuld |
| Kapitaldienst | Zinsen und planmäßige Tilgung eines Jahres. | Zins + Tilgung der letzten 12 Monate |
| DSCR | Wie gut die Miete Zins und Tilgung deckt. | Ist-JNKM ÷ Kapitaldienst |
| ICR | Wie gut die Miete die Zinsen deckt. | Ist-JNKM ÷ Zinsen eines Jahres |
| Debt Yield auf Ist-Miete | Mietertrag im Verhältnis zur Schuld (so im Bankbericht als „Debt Yield auf Ist-Miete“). | Ist-JNKM ÷ Restschuld × 100 |
| NOI (Reinertrag) | Was von der Ist-Miete nach den nicht umlagefähigen Kosten des Eigentümers bleibt, vor Zins und Tilgung. Kein Mietausfallwagnis. | Ist-JNKM − Bewirtschaftungskosten (Verwaltung + laufende Instandhaltung + nicht umlagefähige Betriebskosten + Sonstiges) des letzten vollständig erfassten Kalenderjahres; fehlt eine Art, unbekannt |
| NIY (Nettoanfangsrendite) | Reinertrag im Verhältnis zur Gesamtinvestition beim Kauf. | NOI ÷ (Kaufpreis + Kaufnebenkosten) × 100 |
| NOI-Rendite | Reinertrag im Verhältnis zum heutigen Wert. | NOI ÷ Verkehrswert × 100 |
| Debt Yield (NOI) | Reinertrag im Verhältnis zur Schuld; auch als Covenant wählbar (DEBT_YIELD_NOI). | NOI ÷ Restschuld × 100 |
| DSCR auf NOI-Basis | Wie manche Banken den DSCR rechnen (nur in der Herleitung des DSCR, der DSCR selbst bleibt auf Ist-Miete). | NOI ÷ Kapitaldienst |
| Leverage-Spread | Ob die Finanzierung die Eigenkapitalrendite hebt (positiv) oder drückt (negativ). Hinweis unter 0. | NOI-Rendite − Ø-Zins, in Prozentpunkten |
| WALT | Mit der Soll-JNKM gewichtete Restlaufzeit der befristeten Mietverträge, je Nutzungsart; unbefristete gesondert als Anteil. Mit erfasster Verlängerungsoption zusätzlich „WALT inkl. Optionen“. | Summe (Soll-JNKM × Restlaufzeit in Jahren) ÷ Summe Soll-JNKM der befristeten Verträge |
| Mietauslaufprofil | Anteil der Soll-JNKM, deren Vertrag in 12, 12–24, 24–36 Monaten, später endet oder unbefristet ist. Hinweis, wenn über 20 % (mittel) bzw. 40 % (hoch) der Gewerbe-JNKM eines Hauses in 12 Monaten auslaufen. | Soll-JNKM je Zeitraum ÷ Soll-JNKM gesamt × 100 |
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
| Cashflow nach Kapitaldienst | Was nach Bewirtschaftungskosten, Zins und Tilgung bleibt. Ohne Bewirtschaftungskosten als „Cashflow vor Bewirtschaftungskosten“ beschriftet. | NOI − Zinsen − Tilgung (ohne NOI: Ist-JNKM − Kapitaldienst) |
| Klumpenrisiko | Abhängigkeit vom größten Posten. | Anteil der größten Bank bzw. des größten Mieters an der Summe |
| Letzter Kündigungstermin (Versicherung) | Spätester Tag für die Kündigung, damit sich die Police nicht verlängert. | Ablauf der laufenden Periode − Kündigungsfrist (Ablauf bei automatischer Verlängerung fortgeschrieben) |
| Versicherungssumme aus Wert 1914 | Heutige Summe bei gleitendem Neuwert. | Wert 1914 × Anpassungsfaktor |
| Deckungsquote (Richtwert) | Versicherungssumme im Verhältnis zum Wiederaufbauwert. | Summe der Gebäudepolicen ÷ Wiederaufbauwert (sonst Gebäudewert laut Gutachten) × 100 |
| Prämie je m² | Versicherungskosten je Fläche. | Jahresprämien der laufenden Policen ÷ Fläche (ohne Stellplätze) |
| Abweichung Bank − Plan | Unterschied zwischen Bank (Buchungen bzw. belegter Restschuld) und Tilgungsplan im selben Monat, ab 1 € als Abweichung markiert. | Zins bzw. Tilgung laut Buchungen des Monats − Zins bzw. Tilgung laut Tilgungsplan; Restschuld laut Beleg am Monatsende − Restschuld laut Plan |
| Zinssatz nach Zinsanpassung (Prognose) | Voraussichtlicher Satz eines variablen Kredits ab dem nächsten Anpassungstermin. | max(Referenzzins heute, Floor) + Marge, mit Cap/Swap am Termin; Zins je Rate = Restschuld × Satz ÷ 100 ÷ Raten je Jahr |
| Zinsen + Tilgung je Quartal | Abbuchung für Zins und planmäßige Tilgung bis zum Quartalsende (ohne Sondertilgung, ohne Schlusszahlung). | Summe der Monate im Quartal: Ist = gebuchte Zins- und Tilgungsbuchungen, Plan = Tilgungsplan bzw. Restschuld × Zinssatz ÷ Zahlungen je Jahr und Rate |

Fehlt eine Ausgangszahl, zeigt die App „unbekannt“ und nennt, was fehlt. Summen mit fehlenden Teilen sind als unvollständig markiert. Das Glossar in der App erklärt alle Begriffe (Analyse → Hilfe → Glossar).

---

## 5. Importe

| Import | Format | Was übernommen wird | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Mieterliste | CSV, auch aus gängigen Hausverwaltungsprogrammen | Einheiten, Mieter, Mieten, Rückstände, je Stand gespeichert | Dokumente und Berichte → Dateien und Importe → Mieterliste | fertig |
| Kreditbuchungen | CSV | Zins, Tilgung, Sondertilgung, Gebühr, Auszahlung | Dokumente und Berichte → Dateien und Importe → Kreditbuchungen | fertig |
| Kontoauszug | CAMT.053, MT940 | Schlusssalden als belegte Restschuld | Dokumente und Berichte → Dateien und Importe → Kontoauszug | fertig |
| HV-Bericht | PDF, Bild oder Excel (Upload am Haus oder aus dem Posteingang) | Kontostand, Mietrückstände, Kautionen, Überweisungen an die Gesellschaft, Leerstands-Status (Vorschlag mit Fundstelle, Übernahme nach Bestätigung) | Haus öffnen → „HV-Konten“ → „HV-Bericht auslesen“ | teilweise (Mail-Abruf vorbereitet, nicht angeschlossen) |
| Leerstandsliste | CSV, mehrere Häuser und Stichtage | Leerstände im Zeitverlauf | Dokumente und Berichte → Dateien und Importe → Leerstandsliste | fertig |
| Versicherungspolicen | Excel-Vorlage (.xlsx) | Viele Policen auf einmal; Häuser über den Namen, leere Zellen bleiben unbekannt, Vorschau mit Fehlern je Zeile | Häuser → Versicherungen → Excel-Vorlage und Import | fertig |
| Police und Nachträge | PDF | Versicherer, Policennummer, Laufzeit, Kündigungsfrist, Summe, Wert 1914, Selbstbehalt, Prämie als Vorschlag zur Bestätigung (Dokument mit der Police verknüpfen, dann „Vertrag auslesen“) | Häuser → Versicherungen → Police → Dokumente | teilweise: KI braucht einen KI-Schlüssel, ohne Schlüssel nur einfache Muster |
| DATEV | Summen- und Saldenliste als CSV | GuV und Bilanz eines Geschäftsjahres als Entwurf | Dokumente und Berichte → Dateien und Importe → DATEV | fertig |
| Dokumente | PDF und Bilder | Ablage mit Zuordnung, Texterkennung | Dokumente und Berichte → Dokumente → Posteingang | fertig |
| Verträge und Bankangebote | PDF | Vertragsangaben als Vorschlag zur Bestätigung | Kreditseite bzw. Finanzierung → Refinanzierung → Bankangebote | teilweise: braucht einen KI-Schlüssel |
| Bankabruf (FinTS) | direkt von der Bank | Salden und Umsätze | – | geplant |

Jeder Import zeigt vor der Übernahme, was neu ist, was sich ändert und was doppelt wäre. Übernommen wird erst nach Bestätigung.

---

## 6. Berichte und Exporte

| Bericht oder Export | Inhalt | Format | Klickpfad | Status |
| --- | --- | --- | --- | --- |
| Bankbericht | Kennzahlen (u. a. NOI, Debt Yield auf Ist-Miete und Debt Yield (NOI)), Mieterliste, Kredite und Covenants zum Stichtag | PDF | Dokumente und Berichte → Berichte | fertig |
| Quartalsbericht | Entwicklung je Gesellschaft für Investoren, mit Freigabe | PDF | Dokumente und Berichte → Berichte | fertig |
| Unterlagen für Wirtschaftsprüfer und Jahresabschluss | Salden, Belege und Listen zum Geschäftsjahr | PDF, Excel | Dokumente und Berichte → Berichte | fertig |
| Eigene Berichtsvorlagen | Frei gewählte Bausteine | PDF | Dokumente und Berichte → Berichte → Vorlagen | fertig |
| Covenant-Nachweis | Alle Covenants eines Kredits mit Herleitung | PDF | Kreditseite | fertig |
| One-Pager | Foto, Kennzahlen, Diagramme, Kredite, Status | PDF | Haus- oder Gesellschaftsseite | fertig |
| Datenraum-Paket | Alle Unterlagen mit Inhaltsverzeichnis | ZIP | Dokumente und Berichte → Datenraum | fertig |
| Serienbrief | Brief je Mieter | PDF | Mieter und Einheiten → Mieterhöhungen → Serienbriefe | fertig |
| Export jeder Ansicht | Tabelle und Kennzahlen der aktuellen Seite mit Quellen | Excel, PDF | Menü „Exportieren“ oben rechts | fertig |
| Datenpaket für KI-Analyse | Zahlen einer Gesellschaft zum Prüfen | JSON | Analyse → KI → KI-Analyse | fertig |
| Offene Schnittstelle (API) | Lesender Zugriff mit Schlüssel je Mandant | JSON | Verwaltung → Benutzer und Rechte | fertig |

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

Schwache Gesellschaften zum Vorführen: CR Isarhöfe (LTV über Covenant), CR Hafenquartier (DSCR unter Covenant, Ausschüttungssperre), CR Rheinauhof (hoher Leerstand), CR Mondhaus (Liquiditätsengpass; zum 31.12.2026 Übertrag vom HV-Konto nötig), CR Waldhof (Zuflüsse decken den Kapitaldienst nicht, reicht bis Q2/2027), CR Elbblick (Zinsbindung endet in vier Monaten).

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
