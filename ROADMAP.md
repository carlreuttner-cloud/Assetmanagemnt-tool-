# Roadmap

Reihenfolge und Umfang werden mit jeder Phase neu abgestimmt.

## Phase 0: Projekt-Grundlage ✅

Next.js, Prisma, PostgreSQL, Tailwind, Docker. Login mit Rollen, Mandantentrennung, Änderungsprotokoll, vollständiges Datenmodell, Seitenleiste mit leeren Seiten, README.

## Fachliche Phasen

Werden mit Testdaten entwickelt, je Phase ein eigener Branch und Pull Request.

- [x] **Phase 1: Gesellschaften und Kredite.** Liste und Detailseite je Gesellschaft mit Kennzahlen, Kredite mit Restschuld, aktuellem Zinssatz, Kapitaldienst, Zinsbindung, Covenant-Prüfung, Buchungen und versionierten Tilgungsplänen; Referenzzinsen für variable Kredite.
- [x] **Phase 2: Häuser.** Häuser mit Einheiten, Verkehrswerten (Verlauf), Fotos, Investitionen und anteiligen Krediten.
- [x] **Phase 3: Mieter.** Mieter und Mietverhältnisse mit Ist- und Soll-Miete, Rückständen, Mieterhöhungen, Leerstand.
- [x] **Phase 4: Import.** Mieterlisten (auch für die Hausverwaltung) und Kreditbuchungen der Banken mit Vorschau und Dublettenprüfung.
- [x] **Phase 5: Übersicht.** Portfolio-Kennzahlen, Grafiken, Warnungen (Zinsbindung, Covenants, Rückstände, Leerstand).
- [x] **Phase 6: Szenarien.** Was-wäre-wenn-Rechnungen (Zinsen, Mieten, Leerstand, Verkauf) mit Vorschau über mehrere Jahre.

## Erweiterungen (ab 24.11.)

Fachliche Regeln für alle Phasen stehen in `CLAUDE.md` (Quelle, Stichtag und Berechnung je Zahl; unbekannt statt 0; Restschuld nur aus belegten Salden; Abkürzungen erklären).

- [x] **Phase 7: Nachvollziehbarkeit und belegte Salden.** Herleitung (Quelle, Stichtag, Berechnung) für die wesentlichen Kennzahlen in allen Ansichten nachrüsten; fehlende Werte als „unbekannt“ statt 0; Glossar für Abkürzungen. Belegte Kreditsalden je Kredit und Jahr (Quelle, Stichtag, Status Entwurf/belegt, unklare Stichtage getrennt), Jahrestabelle und Diagramm je Kredit; Guthaben getrennt von Darlehen.
- [x] **Phase 8: Covenant-Headroom und Ausschüttungssperren.** Puffer je Covenant bis zur Grenze (absolut und in %, z. B. wie viel Miete fehlen dürfte), Ausschüttungssperren mit Bedingungen und aktuellem Status.
- [x] **Phase 9: Gutachtenhistorie je Haus.** Gutachten mit Wert, Stichtag, Gutachter, Bewertungsfaktoren (Rohertrag, Vervielfältiger, Liegenschaftszins, Bewirtschaftungskosten …), Objektdetails und SWOT des Gutachters; Vergleich der Gutachten über die Zeit.
- [x] **Phase 10: Finanzen der Gesellschaften.** Bilanz, GuV, Cashflow und EBITDA je Geschäftsjahr mit Historie und Quelle (Jahresabschluss, BWA, Entwurf).
- [x] **Phase 11: Dokumenten-Checkliste.** Pflichtdokumente je Gesellschaft und Haus (z. B. Grundbuchauszug, Gutachten, Darlehensvertrag, Jahresabschluss) mit Status vorhanden/fehlt/veraltet. Ablage der Dateien selbst erst mit dem Dateispeicher der Produktionsreife.
- [x] **Phase 12: Verkaufsszenarien mit Waterfall.** Verteilung eines Verkaufserlöses (Kosten, Kreditablösung, Vorfälligkeit, Rückzahlung Einlagen, Vorzugsrendite, Gewinnverteilung); unbekannte Einzahlungen und Vertragsregeln als Lücke statt Schätzung.
- [x] **Phase 13: KI-Analyse.** Manuell gestartete Analyse nur aus gespeicherten Daten, mit Quellenbezug je Aussage und klarer Kennzeichnung von Annahmen und Datenlücken.

## Erweiterungen (ab 27.11.)

Reihenfolge: zuerst die neue Navigation mit Portfolios, weil alle weiteren Seiten darin landen; dann Werkzeuge für alle Ansichten; dann Dokumente; dann die Fachfunktionen, wobei Exit und KI-Vorschläge zuletzt kommen, weil sie auf Bewertung, Investitionen und Zinssicherungen aufbauen. Die bisherigen „Berichte“ gehen im Export (Phase 17) auf.

- [x] **Phase 14: Navigation und Portfolios.** Links oben Auswahl „Generalübersicht“ oder ein Portfolio; darunter Gruppen (z. B. Hausverwaltung: Mieter, Einheiten, Investitionen; Finanzierung: Kredite, Tilgungspläne, Szenarien), oben eine Reiterzeile innerhalb der Gruppe. Übersicht aller Gesellschaften mit ihren Häusern. Reiter „Portfolios“: anlegen, umbenennen, Gesellschaften zuordnen, Kennzahlen je Portfolio, Gruppe „Ohne Portfolio“. Filter wie bisher. Testdaten: zwei Portfolios mit je zwei Gesellschaften, eine ohne Portfolio.
- [x] **Phase 15: Globale Suche und Quellen-Schalter.** Suche links unten über Mieter, Kredite, IBANs, Gesellschaften und Häuser mit Sprung zum Treffer. Schalter ganz oben: Stichtage und Quellen aller Zahlen ein- oder ausblenden.
- [x] **Phase 16: Fristen-Kalender, Favoriten, zuletzt angesehen.** Kalender mit Zinsbindungsenden, möglichen Mieterhöhungen und Vertragsenden; Favoriten und zuletzt angesehene Objekte je Benutzer.
- [x] **Phase 17: Export.** Excel und PDF aus jeder Ansicht (ersetzt „Berichte“), mit Stichtag und Quellen.
- [x] **Phase 18: Dateien und Importe.** Reiter „Dateien und Importe“: einheitliche Benennung beim Import (z. B. „Jahresabschluss 2025 – Gesellschaft XY“, Originalname bleibt), Name und Zuordnung vor dem Speichern bestätigen; OCR für eingescannte PDFs; Volltextsuche nur hier, öffnet das Dokument an der Fundstelle und hebt sie hervor.
- [x] **Phase 19: Bewertung.** Reiter „Bewertung“: Gutachten und Marktwerte je Haus und Portfolio im Zeitverlauf, Bodenwert und Gebäudewert getrennt, Veränderung zum Vorgutachten.
- [x] **Phase 20: Kapitalkonten der Gesellschafter.** Einzahlungen, Anteile, Ausschüttungen und Saldo je Gesellschafter.
- [x] **Phase 21: Investitionen mit Budget und Rendite.** Budget, Ist-Kosten, Abweichung und Rendite aus Mehrmiete je Maßnahme.
- [x] **Phase 22: Liquiditätsplanung.** 12 Monate je Gesellschaft aus Mieten, Kapitaldienst, Investitionen und Ausschüttungen, mit Warnung bei Engpass.
- [x] **Phase 23: Zinssicherungen.** Caps und Swaps zu variablen Krediten, im Zinssatz, Kapitaldienst und in den Szenarien berücksichtigt.
- [x] **Phase 24: Exit-Kalkulation je Haus.** Verkaufszeitpunkt wählbar, Preisvorschläge aus Miete, Marktwert und Gutachten (frei änderbar), Ergebnis nach Kreditablöse und Kosten.
- [x] **Phase 25: KI-Vorschläge für Szenarien und Exit.** Knopf „Vorschlag generieren“: Haus wählen, die KI leitet Annahmen aus der Historie ab und begründet sie mit Quellen; gerechnet wird immer im Code, nie durch die KI.

## Erweiterungen (ab 27.11. abends, nach Carls Test)

- [x] **Phase 26: Nutzungsarten.** Wohnen, Gewerbe und Stellplätze überall getrennt erfassen, anzeigen und filtern; eigene Reiter „Gewerbe“ und „Stellplätze“; Flächen je Nutzungsart in den Tabellen der Hausverwaltung; Leerstand zusätzlich als kleines Kreisdiagramm nach Nutzungsart; jede Nutzungsart mit fester, gedeckter Farbe (zentral in `src/lib/farben.ts`). Testdaten: ein Drittel der Häuser mit Gewerbe, die meisten mit Stellplätzen.
- [x] **Phase 27: Auswahl per Dropdown, Liquidität je Gesellschaft.** In der Finanzierung Gesellschaften und Tilgungspläne per Auswahlliste statt Klickleiste (40+ Gesellschaften); Liquiditätsplanung je Gesellschaft wählbar, nicht nur gesamt.
- [x] **Phase 28: Excel-Export mit Auswahl.** Vor dem Export Tabellen und Spalten auswählen; die KI kann die Auswahl prüfen und Hinweise geben. Layout der Excel-Vorlagen folgt später separat.

## Erweiterungen (ab 28.11.)

Das Produkt wird verkauft: Ideen aus fremden Projekten werden nur nachgebaut, kein fremder Quellcode übernommen. Regeln wie immer: jede Zahl mit Quelle und Stichtag, fehlende Werte bleiben unbekannt, die KI macht nur Vorschläge mit Bestätigung, gerechnet wird im Code.

Reihenfolge laut Carl: zuerst Teil A (Eingang und KI-Assistent), dann B2, B4, B5, B7, C2, C5, danach der Rest. Der Absender kommt direkt vor dem Posteingang, weil der Eingang ihn erkennt und setzt.

### Teil A: Import und KI-Assistent (höchste Priorität)

- [x] **Phase 29 (A2): Generative Antworten im KI-Assistenten.** Frage in eigenen Worten stellen; die KI antwortet mit Text und unseren eigenen Komponenten (Kennzahl-Kacheln, Linien- und Säulendiagramme, Tabellen, Leerstand-Kreis, kleine Was-wäre-wenn-Regler) in den zentralen Farben. Die KI wählt nur Komponenten und Datenabfragen aus einem festen Katalog; alle Zahlen kommen aus der Datenbank bzw. unseren Rechenfunktionen, mit Quelle und Stichtag, nie von der KI. Eigene, schlanke Lösung statt OpenUI (Begründung im PR).
- [x] **Phase 30 (A1): Absender bei Dokumenten.** Feld „Absender“ (Bank, Hausverwaltung, Gutachter, Steuerberater, Notar, Behörde, Versicherung, Mieter, Gesellschafter, Sonstige) mit Name, Vorschlag beim Hochladen, Filter und Anzeige unter „Dateien und Importe“.
- [x] **Phase 31 (A1): Zentraler Posteingang mit KI-Zuordnung.** Ein Eingang je Mandant statt Import je Gesellschaft. Jedes Dokument wird gelesen (inkl. Texterkennung); erkannt werden Dokumenttyp, Absender und Stichtag, zugeordnet wird zu Gesellschaft, Haus oder Kredit über IBAN, Darlehensnummer, Adresse oder Gesellschaftsname, mit Begründung („zugeordnet zu Haus X, weil IBAN …“). Einheitlicher Name, Originalname bleibt. Nichts wird ohne Bestätigung übernommen; bei unsicherer Zuordnung kein Vorschlag zur Schnellübernahme. Korrekturen werden als Zuordnungsregeln gelernt. Prüfung von Dateityp und Größe, alles im Änderungsprotokoll.
- [x] **Phase 32 (A1): Upload-Seite je Mandant.** Eigene Seite zum Hochladen per Drag & Drop für Hausverwaltung, Bank oder Gutachter, ohne Zugriff auf den Rest der App: persönlicher, widerrufbarer Upload-Link mit Ablaufdatum oder Login mit Rolle „nur hochladen“. Alles landet im Posteingang.
- [x] **Phase 33 (A1): E-Mail-Eingang.** Eine Import-Adresse je Mandant; Anhänge und Mailtext landen im Posteingang. Mails unbekannter Absender kommen in Quarantäne. Lokal mit einem Test-Mailserver in Docker und Testmails; der echte Empfang wird in der Produktionsreife eingerichtet.

### Vorgezogen aus Teil B und C

- [x] **Phase 34 (B2): Bankangebote vergleichen.** Term Sheets hochladen; die KI liest Zins, Marge, Laufzeit, Gebühren, Covenants und Sondertilgung aus (Vorschlag mit Bestätigung); Vergleich nebeneinander inkl. Gesamtkosten über die Laufzeit (im Code gerechnet).
- [x] **Phase 35 (B4): Sicherheiten-Register.** Grundschulden je Haus (Rang, Betrag, Gläubiger), Bürgschaften, Abtretungen, mit Quelle und Bezug zum Kredit.
- [x] **Phase 36 (B5): Beleihungsreserve.** Mögliche Nachfinanzierung bei frei wählbarem Ziel-LTV je Haus, Gesellschaft und Portfolio, nur aus belegter Restschuld und Verkehrswert mit Stichtag.
- [x] **Phase 37 (B7): Covenant-Nachweis.** Testtermine je Covenant im Fristenkalender, PDF für die Bank auf Knopfdruck mit Herleitung und Quellen.
- [x] **Phase 38 (C2): Ausschüttungsplanung.** Geplante Ausschüttungen mit automatischer Prüfung von Liquidität, Ausschüttungssperren und Covenants.
- [x] **Phase 39 (C5): Quartalsbericht.** Automatisch erzeugt, mit 4-Augen-Freigabe und eingefrorenem Stand zum Stichtag.

### Danach

- [x] **Phase 40 (B1): Refinanzierungs-Cockpit.** Fälligkeiten und Zinsbindungsenden je Jahr als Diagramm (Maturity Wall), Erinnerung 18–24 Monate vorher mit Unterlagen-Checkliste (baut auf Fristenkalender und Zinsbindungsprofil auf).
- [x] **Phase 41 (B3): Zinsrisiko.** Gewichteter Durchschnittszins, durchschnittliche Restlaufzeit der Zinsbindung, Anteil fest/variabel/abgesichert, Mehrkosten pro Jahr bei +100 Basispunkten.
- [x] **Phase 42 (B6): Sondertilgungsrechte.** Erlaubt, genutzt und noch offen je Jahr, mit Frist im Kalender.
- [x] **Phase 43 (B8): Ankaufsprüfung.** Neues Objekt mit Kaufpreis und Finanzierung durchrechnen, mit Auswirkung auf die Kennzahlen von Gesellschaft und Portfolio.
- [x] **Phase 44 (C4): Gesellschafter- und Nachrangdarlehen.** Eigene Kreditart mit Rang, fließt in den Waterfall ein.
- [x] **Phase 45 (C1): Investorenrenditen.** IRR, Eigenkapital-Multiple und Cash-on-Cash je Investor und Gesellschaft, nur aus datierten Zahlungen.
- [x] **Phase 46 (C3): Kapitalabrufe.** Betrag je Gesellschafter anteilig, Eingang verfolgen.
- [x] **Phase 47 (C6): Plan/Ist-Vergleich.** Je Gesellschaft, mit Erklärung der Abweichungen.
- [x] **Phase 48 (C7): Datenraum-Export.** Alle Unterlagen eines Hauses oder einer Gesellschaft geordnet als Paket.
- [x] **Phase 49 (C8): Investorenportal.** Investoren sehen nur ihre Berichte, ihr Kapitalkonto und ausdrücklich freigegebene Dokumente.
- [x] **Phase 50 (D3): Energie und ESG je Haus.** Energieausweis (Art, Energieklasse, Kennwert, Ablaufdatum) mit Frist im Fristenkalender, Verbräuche je Jahr mit Quelle.
- [x] **Phase 51 (D2): Instandhaltungsplan.** Bauteile je Haus (Dach, Heizung, Aufzug, Fassade …) mit Zyklus, letzter Erneuerung und geplanten Kosten; fällige Maßnahmen fließen als Planposition in die Liquiditätsplanung.
- [x] **Phase 52 (D1): Serienbriefe.** Vorlagen mit Platzhaltern, z. B. Mieterhöhungsschreiben für alle Mieter, bei denen eine Erhöhung möglich ist; Vorschau je Empfänger, Ausgabe als PDF, Ablage beim Mietverhältnis.
- [x] **Phase 53: Stände der Mieterliste.** Jede übernommene Mieterliste bleibt als eigener Stand mit Stichtag und Quelle; Auswahl „Stand vom“ und „Vergleichen mit“ in Einheiten- und Mieteransicht, farbige Änderungen je Feld und Summe mit Pfeil und Tooltip, Zusammenfassung, Schalter „Nur Änderungen“.
- [x] **Phase 54: Hausverwaltungen.** Hausverwaltung als eigener Datensatz, je Haus mit Zeitraum; Filter und Sortierung in allen Listen, Leerstand je Hausverwaltung, Leerstandsentwicklung als Diagramm.
- [x] **Phase 55: Alte Leerstandslisten importieren.** Dateien mit mehreren Häusern und Stichtagen, Zuordnung mit Vorschau und Bestätigung, Stände „nur Leerstandsdaten“.

## Erweiterungen (ab 28.11. abends)

Arbeitsweise: jeder Teil bzw. jede Phase als eigener Branch mit Pull Request auf Basis von `main` (nicht gestapelt). Lint, Typprüfung, Tests und Build einmal vollständig vor jedem Push. Die App verschickt nie automatisch Nachrichten, E-Mails oder Berichte an Investoren; Berichte entstehen bzw. erscheinen im Investorenportal nur, wenn ein Admin oder Mitarbeiter das ausdrücklich auslöst. Regeln wie immer: jede Zahl mit Quelle und Stichtag, fehlende Werte bleiben unbekannt, die KI macht nur Vorschläge mit Bestätigung, gerechnet wird im Code.

Reihenfolge laut Carl: Teil 1 (Layout), Teil 2 (Rechteverwaltung), aus Teil 3 die Punkte 7, 8, 10, danach 5, 3 und der Rest.

### Teil 1: Layout

- [x] **Phase 56: Layout-Korrekturen.** Eine gemeinsame Tabellen-Komponente für alle Tabellen: Zahlenspalten (Beträge, %, LTV, DSCR, Flächen) mit Überschrift und Werten rechtsbündig und gleichmäßigen Ziffern, Textspalten linksbündig, Info-Symbole mit fester Breite, sinnvolle Spaltenbreiten. Nie überlappender Text: Umbruch oder Kürzung mit „…“ und vollem Text im Tooltip (z. B. Kategorie in der Warnungsliste). Kennzahl-Kacheln im Raster, das sich der Fensterbreite anpasst, Unterzeilen brechen um, kein waagerechtes Scrollen der Seite. Kreisdiagramme als Ring über die gesamte Fläche: vermietet in neutraler Farbe, Leerstand nach Wohnen, Gewerbe und Stellplatz in eigenen Farben, Leerstandsquote in der Mitte, Legende mit Prozent und Fläche, Tooltip; bei 0 % ein voller Ring „vermietet“ mit Hinweis „kein Leerstand“. Mini-Ringe in den Tabellen mit echtem Anteil. Farben aus der zentralen Palette (`src/lib/farben.ts`), gedeckt, für Farbenschwache unterscheidbar, mit ausreichendem Kontrast. Prüfung aller Seiten bei 1280, 1440 und 1920 px.

### Teil 2: Rechteverwaltung (wer sieht was)

- [x] **Phase 57: Gruppen und Rechte.** Benutzergruppen (z. B. „Investoren Lindenhof“, „Bank“, „Hausverwaltung X“), ein Benutzer in mehreren Gruppen; Rechte je Gruppe, Einzelfreigaben oder -sperren je Benutzer überschreiben die Gruppe. Vorlagen Investor, Bank, Hausverwaltung, Mitarbeiter, Admin, danach frei anpassbar. Einschränkbar: Daten-Umfang (Portfolios, Gesellschaften, Häuser; neue Häuser einer freigegebenen Gesellschaft kommen automatisch mit), jeder Reiter und jede Gruppe der Seitenleiste, Schalter „Hausverwaltungsdetails“ (Einheiten, Mieter, Mieternamen, Rückstände aus, Summen und Kennzahlen bleiben), sichtbare Dokumenttypen, Lesen oder Bearbeiten je Bereich. Admin-Ansicht als Tabelle (Zeilen Gruppen bzw. Benutzer, Spalten Bereiche) mit Schaltern, Knopf „Ansicht als …“, jede Rechteänderung im Änderungsprotokoll. Prüfung immer auf dem Server, auch in Suche, Exporten (Excel/PDF), Berichten, Dokumentensuche, Benachrichtigungen und KI-Assistent (die KI bekommt nur, was der Benutzer sehen darf), mit Tests. Bestehende Rollen werden überführt, Testdaten um Gruppen ergänzt (Investorengruppe nur mit Kennzahlen und Krediten, Einzelbenutzer mit Sonderfreigabe).

### Teil 3: Weitere Funktionen (Wettbewerbsvergleich)

Zuerst:

- [x] **Phase 58 (3.7): Vertragsauslese per KI.** Mietverträge (Laufzeit, Indexierung, Staffel, Optionen, Kündigungsfristen) und Kreditverträge (Covenants, Marge, Sondertilgung, Sicherheiten) auslesen, als Vorschlag mit Fundstelle und Bestätigung; übernommene Werte mit Quelle.
- [x] **Phase 59 (3.8): Indexmieten.** Verbraucherpreisindex automatisch abrufen (Statistisches Bundesamt) mit Stand und Quelle; fällige Indexanpassungen je Mietverhältnis mit Betrag (im Code gerechnet) anzeigen und in den Fristenkalender übernehmen.
- [x] **Phase 60 (3.10): Kreditkontoauszüge automatisch abrufen.** Prüfung, was technisch und rechtlich möglich ist (FinTS/HBCI mit Produktregistrierung, PSD2-Kontoinformationsdienst nur mit BaFin-Erlaubnis oder über einen lizenzierten Anbieter, ob Darlehenskonten überhaupt angeboten werden); Ergebnis als Entscheidungsvorlage, danach Umsetzung des empfohlenen Wegs, abgerufene Salden als belegte Salden mit Quelle.

Danach:

- [x] **Phase 61 (3.5): Gebühren und NAV.** Asset-Management-Fee und Promote automatisch je Gesellschaft nach hinterlegten Regeln, dazu NAV je Anteil mit Herleitung und Stichtag.
- [x] **Phase 62 (3.3): Schnittstellen.** DATEV-Import für GuV und Bilanz, Import aus gängigen Hausverwaltungsprogrammen, offene API mit Schlüsseln je Mandant und denselben Rechten wie in der App.

Rest:

- [x] **Phase 63 (3.1): DCF-Bewertung je Haus.** Eigene Bewertung neben dem Gutachten, mit nachvollziehbaren Annahmen (Mietentwicklung, Kosten, Diskontierungs- und Exit-Zins) und Herleitung.
- [x] **Phase 64 (3.2): Budgetierung.** Budget je Haus und Gesellschaft als Basis für den Plan/Ist-Vergleich.
- [x] **Phase 65 (3.4): Marktvergleich.** Eigene Miete, Rendite und Zinsen gegen Marktwerte, jeweils mit Quelle und Stichtag des Marktwerts.
- [x] **Phase 66 (3.6): Investoren-CRM.** Beteiligungen, Ansprechpartner und Berichtsempfänger je Investor.
- [x] **Phase 67 (3.9): Transaktionsdatenraum.** Unterlagen für Käufer oder Bank freigeben, Fragen beantwortet die KI mit Fundstelle, alles im Protokoll.
- [x] **Phase 68 (3.11): SSO und GoBD vorbereiten.** Anmeldung über das Firmenkonto (z. B. Microsoft, Google) und revisionssichere Archivierung vorbereiten.
- [x] **Phase 69 (3.12): Branding je Mandant.** Logo und Farben auf Berichten und im Investorenportal.
- [x] **Phase 70 (3.13): Aufgaben.** Aus Fristen und Warnungen Aufgaben erzeugen, Personen zuweisen, abhaken.

## Erweiterungen (ab 30.11. abends)

Arbeitsweise wie bisher: je Phase ein eigener Branch mit Pull Request auf Basis von `main`, Lint, Typprüfung, Tests und Build einmal vollständig vor jedem Push. Regeln wie immer: jede Zahl mit Quelle und Stichtag, fehlende Werte bleiben unbekannt, die KI macht nur Vorschläge mit Bestätigung, gerechnet wird im Code, Rechte serverseitig, nichts wird automatisch an Investoren oder Dritte verschickt.

Reihenfolge laut Carl: Teil 3, Teil 1, Teil 2, Teil 4 zuletzt (Abschluss vor echten Daten).

### Teil 3: Hilfe bei unbekannten Zahlen

- [x] **Phase 71: „So bekommst du diese Zahl“.** Zentrale Tabelle je Feld: bestes Quelldokument (z. B. Verkehrswert → Gutachten, Zinsbindung → Kreditvertrag, Restschuld → Kontoauszug oder Saldenbestätigung, Fläche → Mieterliste, Wohnflächenberechnung oder Grundriss, Bodenwert → Gutachten oder Bodenrichtwert) und wer es meist hat (Bank, Hausverwaltung, Gutachter, Steuerberater, Notar). Überall, wo „unbekannt“ steht, ein Hinweis mit diesen Angaben, Knopf „Dokument hochladen“ an dieser Stelle (KI liest die Zahl aus, Vorschlag mit Bestätigung) und Knopf „Selbst eingeben“ (Quelle „Eingabe am … durch …“), beides nur mit Bearbeiten-Recht.
- [x] **Phase 72: Übersicht „Fehlende Daten“.** Je Gesellschaft und Haus alle fehlenden Ausgangswerte, sortiert nach Wichtigkeit (was die meisten Kennzahlen blockiert, zuerst), mit derselben Hilfe.

### Teil 1: Berichte auf Knopfdruck

Alle Berichte: einheitliches Layout mit Mandanten-Branding (falls keine eigene Vorlage hinterlegt ist), Inhaltsverzeichnis, Quellen- und Stichtagsangaben, Kennzeichnung fehlender Werte, Freigabe nach 4-Augen-Prinzip vor dem Export, Archiv aller erstellten Berichte mit Ersteller und Datum. Versand nur von Hand.

- [x] **Phase 73: Berichtsrahmen und Bankbericht.** Gemeinsamer Rahmen (eingefrorener Stand je Stichtag, Archiv, 4-Augen-Freigabe, PDF und Excel mit Inhaltsverzeichnis). Bankbericht je Kredit bzw. Gesellschaft: Objektdaten, Rent Roll, Leerstand, Jahresnettokaltmiete Ist/Soll, Restschuld, Zins und Tilgung, LTV, DSCR, ICR, Debt Yield, Covenant-Nachweis mit Headroom, Zinsbindung, Sicherheiten, Bewertung mit Gutachtenhistorie, Liquidität; Stichtag frei wählbar.
- [x] **Phase 74: Prüfungsunterlagen für Wirtschaftsprüfer.** Je Gesellschaft und Geschäftsjahr: Darlehensspiegel (Anfangsbestand, Auszahlungen, Tilgungen, Sondertilgungen, Zinsen, Endbestand je Kredit, abgestimmt mit Bankbuchungen und Saldenbestätigungen), Mieten- und Forderungsübersicht (Soll, Ist, Rückstände, Kautionen), Anlagen- und Investitionsübersicht, Kapitalkonten, Zinssicherungen, Abstimmungsliste (eigene Zahl gegen Dokument) und Liste fehlender Belege; jede Zahl mit Verweis auf das Quelldokument, PDF und Excel, optional ZIP mit allen Belegen.
- [x] **Phase 75: Jahresabschluss-Vorbereitung.** Entwurf von GuV- und Bilanzpositionen aus den vorhandenen Daten, Vorjahresvergleich, Kennzahlen, KI-Textentwurf für Lagebericht bzw. Investorenbrief (Entwurf zur Prüfung). Deutlich gekennzeichnet als „Entwurf / Vorbereitung für Steuerberater bzw. Wirtschaftsprüfer“; Export als Excel in DATEV-tauglicher Struktur (Kontenrahmen-Zuordnung geprüft).
- [x] **Phase 76: Eigene Berichtsvorlagen.** Vorlage hochladen (PDF, Word, Excel) für alle Berichtsarten (Jahresabschluss, Bankbericht, Prüfungsunterlagen, Investorenbericht); die KI erkennt Gliederung, Positionen, Tabellen, Kennzahlen, Textbausteine und Layout und schlägt je Position eine Zuordnung zu unseren Daten vor (Bestätigen oder Korrigieren, „keine Daten vorhanden“ statt Erfinden). Zahlen immer aus Datenbank bzw. Berechnung; Vorlagenzahlen optional als „laut Vorjahresbericht“ mit Abgleich. Textbausteine als Stilvorlage für KI-Entwürfe. Ausgabe im Format der Vorlage plus PDF, Vorschau mit markierten Prüfstellen. Vorlagen je Mandant, optional je Gesellschaft oder Berichtsart, mit Versionen. Fiktive Beispielvorlagen (Jahresabschluss, Bankbericht) in `testdaten/vorlagen/`. Stand: umgesetzt für Bankbericht, Prüfungsunterlagen und Jahresabschluss-Vorbereitung; der Investorenbericht (Quartalsbericht, eigenes Modell) ist noch nicht an Vorlagen angebunden.

### Teil 2: Marktfenster je Stadt

- [x] **Phase 77: Ansicht „Märkte“.** Alle Städte (und wo sinnvoll Stadtteile) mit Häusern, Karte, Anzahl Häuser, Fläche, Wert und Miete je m² im eigenen Bestand; daneben die gespeicherten Marktwerte mit Spanne, Quelle und Stichtag: eigene Miete je m² gegen Markt, Mietsteigerungspotenzial je Haus, eigener Wert gegen Marktfaktor. Marktdaten überschreiben nie eigene Daten. Stand: umgesetzt; Karte als einfache Deutschland-Übersicht ohne fremde Kartendienste (Lage aus Hauskoordinaten, sonst Stadtmitte).
- [x] **Phase 78: Marktdaten per KI-Recherche.** Je Stadt Knopf „Marktdaten aktualisieren“ (nur auf Knopfdruck, Anzeige „zuletzt aktualisiert“): die KI recherchiert öffentlich zugängliche, seriöse Quellen (Mietspiegel, Gutachterausschüsse/BORIS, veröffentlichte Maklerberichte, Statistikämter), keine Portale, deren Nutzungsbedingungen das verbieten. Jeder Wert mit Quelle, Link, Abrufdatum und Spanne als Vorschlag mit Bestätigung, gespeichert als Historie. Liste bezahlter bzw. lizenzierter Datenquellen mit Kosten als Entscheidungsvorlage. Stand: umgesetzt; die Recherche mit echtem API-Schlüssel ist noch nicht erprobt (nur Beispielmodus), Preise der Anbieter sind meist nicht öffentlich und werden laut Angebot selbst eingetragen.

### Teil 4: Produktionsreife mit Sicherheitsnachweis (zuletzt, vor echten Daten)

- [x] **Phase 79: Produktionsreife.** Im Code und als Betriebsaufbau umgesetzt: Login-Sperre mit Anmeldeprotokoll, Sicherheits-Kopfzeilen, Startprüfung der Geheimnisse, Produktionsaufbau mit HTTPS (`deploy/`), verschlüsseltes Backup mit Wiederherstellung, Härtungsskript, Anleitung (`docs/betrieb/server-einrichten.md`) und AVV-Prüfliste (`docs/datenschutz/avv-anthropic.md`). Was erst auf dem echten Server erledigt werden kann, steht unten je Punkt.
- [x] **Phase 80: Sicherheitsnachweis.** Selbstprüfung nach OWASP Top 10 (2025) und ASVS 5.0 (Kapitelebene), automatische Prüfungen (`npm run sicherheit:pruefen`: npm audit, Geheimnisse in Code und Git-Historie, Sicherheits-Kopfzeilen), Tests zur Rechte- und Mandantentrennung (`test/sicherheitsnachweis.test.ts`: fremder Mandant, gesperrte Rolle, Suche, Export, KI), durchgespielte Wiederherstellung, Datenschutz-Entwürfe (TOM, Verzeichnis der Verarbeitungstätigkeiten, Dienstleister, Löschregeln). Ergebnis: `docs/sicherheit/sicherheitsnachweis.md` und `docs/sicherheit/Sicherheitsnachweis.pdf`, als Selbstprüfung gekennzeichnet, mit offenen Punkten in zwei Stufen. **Echte Daten erst, wenn die offenen Punkte der Stufe 1 erledigt sind; vor dem Verkauf wird ein externer Penetrationstest empfohlen.**

## Phase „Produktionsreife“: Pflicht, bevor echte Daten verwendet werden

Kommt nach Phase 25, oder früher, sobald echte Daten eingegeben werden sollen.

Bis diese Phase abgeschlossen ist, werden **keine echten Mieter-, Kredit- oder Gesellschaftsdaten** in die App eingegeben oder importiert.

- [ ] **HTTPS:** Reverse Proxy (z. B. Caddy) mit automatischem Zertifikat vor der App; nur HTTPS erreichbar, sichere Cookies. *Vorbereitet:* Caddy in `deploy/docker-compose.prod.yml`, HSTS und weitere Sicherheits-Kopfzeilen, sichere Cookies bei https-Adresse. *Offen:* auf dem Server mit echter Domain starten und prüfen.
- [ ] **Backups:** automatische tägliche Datenbank-Backups an einen zweiten Ort in Deutschland, verschlüsselt, mit Aufbewahrungsfristen und einem getesteten Wiederherstellungsablauf. Hochgeladene Dateien mitsichern. *Vorbereitet:* Dienst `backup` (täglich, AES-256, Aufbewahrung, zweiter Ort über rclone), Wiederherstellung lokal getestet. *Offen:* zweiten Ort einrichten, Wiederherstellung auf dem Server üben.
- [x] **Login-Sperre:** Begrenzung fehlgeschlagener Anmeldeversuche je Konto und je IP-Adresse, mit Protokollierung. Umgesetzt: 5 Fehlversuche je Konto bzw. 30 je IP-Adresse in 15 Minuten, Protokoll 90 Tage, Ansicht unter Benutzer und Rechte.
- [x] **Dateispeicher:** Ablage für Fotos und Dokumente (S3-kompatibel in Deutschland oder gesichertes Volume), Zugriff nur über die App mit Mandanten- und Rechteprüfung, Größen- und Typprüfung beim Hochladen. Entscheidung: gesichertes Volume je Mandant, im Backup enthalten (Begründung in `docs/betrieb/server-einrichten.md`).
- [x] **Geheimnisse:** eigenes `AUTH_SECRET` und Datenbank-Passwort auf dem Server, nicht im Repository; Demo-Zugänge entfernt. Umgesetzt: Startprüfung verweigert Platzhalter und schwache Werte, Demo-Zugänge sind mit `PRODUKTION=1` gesperrt, erster Administrator über `npm run admin:anlegen`. Die Werte selbst legt der Betreiber auf dem Server an.
- [ ] **KI-Analyse:** Auftragsverarbeitungsvertrag mit Anthropic prüfen und abschließen, erst danach `ANTHROPIC_API_KEY` auf dem Server setzen. *Vorbereitet:* Prüfliste in `docs/datenschutz/avv-anthropic.md`; im Produktionsbetrieb läuft die KI erst mit `KI_AVV_BESTAETIGT=ja`. *Offen:* Vertrag prüfen und abschließen.
- [ ] **E-Mail-Empfang:** echtes Postfach bzw. Mail-Dienst in der EU für die Import-Adressen (eigene Subdomain mit MX-Eintrag), SPF/DKIM/DMARC-Prüfung eingehender Mails, Virenprüfung der Anhänge. Der Dienst leitet jede Mail im Rohformat an den Webhook `/api/eingang/mail` weiter (`EINGANG_MAIL_SCHLUESSEL`, `EINGANG_MAIL_DOMAIN` setzen); der lokale Test-Mailserver bleibt nur für Tests. *Vorbereitet:* Webhook, Startprüfung des Schlüssels, Anleitung. *Offen:* Mail-Dienst auswählen und einrichten.
- [ ] **Server:** Hetzner (Standort Deutschland), Firewall, automatische Sicherheitsupdates, Datenbank nicht öffentlich erreichbar. *Vorbereitet:* `deploy/server-haerten.sh` (nicht auf einem echten Server erprobt), Datenbank ohne veröffentlichten Port. *Offen:* Server bestellen und einrichten.
