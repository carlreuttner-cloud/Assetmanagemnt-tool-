# KI-Funktionen: Auftragsverarbeitung mit Anthropic vorbereiten

**Status: Entwurf zur Vorbereitung, keine Rechtsberatung.** Die Angaben zu Anthropics Vertragsbedingungen geben den Kenntnisstand vom 30.11.2026 wieder und wurden nicht gegen die aktuellen Vertragstexte geprüft. Vor dem Setzen von `KI_AVV_BESTAETIGT=ja` müssen die verlinkten Originaltexte gelesen und die Prüfliste unten abgehakt werden, am besten zusammen mit dem Datenschutzbeauftragten oder einem Anwalt.

## Technische Sperre

Im Produktionsbetrieb (`PRODUKTION=1`) laufen die KI-Funktionen nur, wenn **beides** gesetzt ist:

- `ANTHROPIC_API_KEY` (Schlüssel aus der Anthropic Console)
- `KI_AVV_BESTAETIGT=ja`

Fehlt eines davon, zeigen die KI-Seiten einen Hinweis und senden nichts. Ist nur der Schlüssel gesetzt, schreibt die App beim Start eine Warnung ins Protokoll. Alle anderen Funktionen der App arbeiten ohne KI.

## Welche Daten an die KI gehen

Die KI wird nur auf Knopfdruck eines angemeldeten Benutzers mit dem Recht für die jeweilige Funktion aufgerufen, nie automatisch (im Fenster „Daten einspielen“ ist das Einspielen der Datei der Knopfdruck). Sie rechnet nichts und speichert nichts in der App; jedes Ergebnis ist ein Vorschlag, den ein Mensch bestätigt.

| Funktion | Was gesendet wird | Personenbezug |
| --- | --- | --- |
| KI-Analyse, KI-Vorschläge | Kennzahlen und Stammdaten der sichtbaren Gesellschaften, Häuser und Kredite | gering (Gesellschaftsnamen, Adressen der Häuser); Mieterdaten nur verdichtet |
| Fragen an die Daten | die Frage und die dafür ausgewählten Datenbausteine | je nach Frage, auch Mieternamen möglich |
| Export-Prüfung | Beschreibung des Exports (Spalten, Summen) | gering |
| Dokument-Eingang erkennen | Text der hochgeladenen Datei oder Mail (erste Seiten) | **ja**, was im Dokument steht (z. B. Mietvertrag, Kontoauszug) |
| Daten einspielen: Art, Zuordnung und Stichtag erkennen | nur wenn die Erkennung ohne KI nicht reicht: Text der Datei (gekürzt), Dateiname, Hinweis des Benutzers und eine Kandidatenliste mit Kürzel, Bezeichnung, Adresse bzw. Bank der in Frage kommenden Objekte (keine Mieternamen, keine Beträge). Mailtexte ohne Anhang gehen nie an die KI. Höchstzahl je Lauf und Tag (`KI_EINSPIELEN_MAX_LAUF`, `KI_EINSPIELEN_MAX_TAG`); darüber bleibt die Datei als „wartet“ liegen. | **ja**, was in der Datei steht |
| Daten einspielen: Spalten einer Stammdaten-Liste zuordnen | nur wenn der Parser die Überschriften einer Liste nicht erkennt: Blattname, Kopfzeile und drei Beispielzeilen der Tabelle sowie die feste Feldliste. Die KI nennt nur, welche Spalte welches Feld ist; Werte liest danach der Parser. Zählt zur selben Höchstzahl je Lauf und Tag. | **möglich**, soweit in den drei Beispielzeilen Namen stehen (z. B. Beteiligte) |
| Verträge auslesen, Zahlen aus Dokumenten | Text der betroffenen Seiten | **ja** |
| Bankangebote auslesen | Text des Term Sheets | gering (Ansprechpartner der Bank) |
| Leerstandslisten zuordnen | Haus- und Einheitenbezeichnungen | gering |
| Datenraum-Fragen | Frage und Textauszüge der freigegebenen Dokumente | je nach Dokument |
| Berichtstexte (Lagebericht, Investorenbrief) | Werte des eingefrorenen Berichts, Textbausteine der Vorlage | gering |
| Vorlagen-Analyse | Zeilen der hochgeladenen Berichtsvorlage | je nach Vorlage |
| Marktrecherche | nur Ort und Stadtteile; die KI nutzt dafür die Websuche | keiner |

Nicht gesendet werden: Passwörter, Sitzungsdaten, API-Schlüssel, Anmeldeprotokolle und Daten anderer Mandanten (jede Funktion lädt nur über den mandantengebundenen Datenzugriff und die Sichtbarkeit des Benutzers).

## Prüfliste vor der Freigabe

- [ ] **Vertragspartner:** Der API-Zugang läuft über ein Firmenkonto (Commercial Terms), nicht über ein privates Konto. Vertragspartner und Rechnungsanschrift sind die eigene Gesellschaft.
- [ ] **Auftragsverarbeitungsvertrag (DPA):** Den aktuellen „Data Processing Addendum“ von Anthropic lesen und ablegen (https://www.anthropic.com/legal, Bereich Commercial Terms). Prüfen, ob er automatisch Teil der Commercial Terms ist oder gesondert abgeschlossen werden muss, und ob er Art. 28 DSGVO abdeckt (Weisungsbindung, Vertraulichkeit, Unterauftragnehmer, Löschung, Unterstützung bei Betroffenenrechten, Kontrollrechte).
- [ ] **Drittlandübermittlung:** Anthropic ist ein US-Unternehmen. Prüfen, worauf die Übermittlung gestützt wird (Standardvertragsklauseln im DPA, gegebenenfalls EU-US Data Privacy Framework) und ob eine Transfer-Folgenabschätzung nötig ist.
- [ ] **Unterauftragnehmer:** Liste der Unterauftragnehmer ansehen und ablegen; Benachrichtigung über Änderungen abonnieren.
- [ ] **Kein Training:** Bestätigen, dass Eingaben und Ausgaben über die API nach den Commercial Terms nicht zum Training der Modelle verwendet werden.
- [ ] **Speicherdauer:** Die Aufbewahrungsfrist für API-Anfragen bei Anthropic feststellen und im Verzeichnis der Verarbeitungstätigkeiten eintragen. Prüfen, ob eine Vereinbarung ohne Speicherung („Zero Data Retention“) möglich und gewünscht ist, und ob sie für alle genutzten Funktionen gilt (insbesondere die Websuche der Marktrecherche).
- [ ] **Verarbeitungsort:** Prüfen, ob eine Verarbeitung in der EU angeboten wird und was sie kostet; sonst die Verarbeitung in den USA dokumentieren.
- [ ] **Eigene Kunden:** Sobald die App an andere Firmen verkauft wird, ist Anthropic Unterauftragnehmer. Er muss im eigenen AVV mit den Kunden genannt werden; jeder Mandant muss die KI-Funktionen abschalten können (offener Punkt: Schalter je Mandant gibt es noch nicht, bisher nur für die ganze Installation).
- [ ] **Betroffene informieren:** Datenschutzhinweise für Mieter und Gesellschafter um den Einsatz der KI ergänzen (Zweck, Empfänger, Drittland).
- [ ] **Websuche:** In der Anthropic Console ist die Websuche nur nötig für die Marktrecherche; dort werden keine personenbezogenen Daten gesendet.
- [ ] **Schlüssel:** Eigener API-Schlüssel nur für diesen Server, Ausgabenlimit in der Console gesetzt, Schlüssel nur in `deploy/.env`.

Erst wenn alle Punkte geklärt sind: `ANTHROPIC_API_KEY` und `KI_AVV_BESTAETIGT=ja` in `deploy/.env` setzen und die App neu starten. Datum, prüfende Person und abgelegte Vertragsfassung hier eintragen:

| Geprüft am | durch | Fassung des DPA | Ergebnis |
| --- | --- | --- | --- |
| offen | offen | offen | offen |
