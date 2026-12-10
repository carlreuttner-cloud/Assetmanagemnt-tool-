# Verzeichnis der Verarbeitungstätigkeiten (Art. 30 DSGVO), Entwurf

**Entwurf, keine Rechtsberatung.** Stand 30.11.2026. Felder mit „offen“ muss der Betreiber ausfüllen. Die Rechtsgrundlagen sind Vorschläge und zu prüfen.

## Angaben zum Verantwortlichen

| Feld | Eintrag |
| --- | --- |
| Verantwortlicher (Firma, Anschrift) | offen |
| Vertretungsberechtigte Person | offen |
| Datenschutzbeauftragter | offen (prüfen, ob eine Benennung nötig ist) |
| Ansprechpartner für die Software | offen |

Für alle Tätigkeiten gilt, soweit nicht anders angegeben: **Empfänger** sind die berechtigten Benutzer nach Rolle sowie die Auftragsverarbeiter laut `dienstleister.md`. **Drittland:** keine Übermittlung, außer bei Nutzung der KI-Funktionen (Tätigkeit 8). **Maßnahmen:** siehe `tom.md`. **Fristen:** siehe `loeschkonzept.md`.

## 1. Verwaltung von Mietverhältnissen

| Feld | Eintrag |
| --- | --- |
| Zweck | Verwaltung des Bestands: Mieterlisten, Mieten, Rückstände, Mieterhöhungen, Indexmieten, Leerstand, Serienbriefe (Erstellung als Datei; Versand außerhalb der App) |
| Betroffene | Mieter (Wohnen und Gewerbe), Ansprechpartner gewerblicher Mieter |
| Daten | Name, E-Mail, Telefon, Einheit und Anschrift, Vertragsbeginn und -ende, Miete, Rückstand, Vertragsinhalte, Notizen |
| Rechtsgrundlage | Art. 6 Abs. 1 b (Mietvertrag), c (Aufbewahrung), f (Bestandsverwaltung) |
| Herkunft | Mieterlisten der Hausverwaltung, Mietverträge, Eingabe |
| Besondere Empfänger | Hausverwaltung (nur zugewiesene Häuser); Investoren und Banken nur, wenn „Hausverwaltungsdetails“ freigegeben sind |

## 2. Verwaltung von Gesellschaften, Gesellschaftern und Investoren

| Feld | Eintrag |
| --- | --- |
| Zweck | Beteiligungen, Kapitalkonten, Kapitalabrufe, Ausschüttungen, Investorenportal, Berichte an Investoren (Erstellung auf Knopfdruck, kein automatischer Versand) |
| Betroffene | Gesellschafter, Investoren, Geschäftsführer, sonstige Beteiligte |
| Daten | Name, Kontaktdaten, Anteile, Ein- und Auszahlungen, Bankverbindung soweit erfasst, Rolle |
| Rechtsgrundlage | Art. 6 Abs. 1 b (Gesellschaftsvertrag), c (handels- und steuerrechtliche Pflichten) |

## 3. Finanzierung

| Feld | Eintrag |
| --- | --- |
| Zweck | Kredite, Salden, Tilgungspläne, Sicherheiten, Covenants, Bankangebote, Berichte für Banken |
| Betroffene | Ansprechpartner bei Banken, Bürgen, Gesellschafter als Sicherungsgeber |
| Daten | Name und Kontaktdaten der Ansprechpartner, Bürgschaften und Sicherheiten mit Betrag, Kontonummern (IBAN) der Gesellschaften |
| Rechtsgrundlage | Art. 6 Abs. 1 b, c, f |
| Besondere Empfänger | Banken über Berichte oder den Transaktionsraum (zeitlich begrenzter Link, nur freigegebene Dokumente) |

## 4. Dokumentenablage und Posteingang

| Feld | Eintrag |
| --- | --- |
| Zweck | Ablage und Zuordnung von Verträgen, Abschlüssen, Gutachten, Kontoauszügen; Texterkennung für die Suche; Empfang per Upload, Upload-Link oder E-Mail |
| Betroffene | alle in den Dokumenten genannten Personen (Mieter, Gesellschafter, Ansprechpartner, Dritte) |
| Daten | Inhalt der Dokumente; bei E-Mails Absender, Betreff, Text. Bei der Import-Adresse wird die Rohmail nicht gespeichert, nur die Protokollzeile (Absender, ggf. Weiterleiter, Betreff, Zeit, Message-ID, Ergebnis) und die Anhänge; der Mailtext dient nur als Hinweis für die Erkennung |
| Team-Postfach | Optional gleicht die App ein gemeinsames Postfach einmal am Tag nur lesend ab (kein Markieren, Verschieben oder Löschen). Verarbeitet werden nur Mails mit Anhang; Schriftwechsel ohne Anhang wird nicht gespeichert und nicht an die KI gegeben. Gespeichert werden Absender, Betreff, Ordner, Eingangszeit und die Anhänge; Zugangsdaten liegen verschlüsselt vor (AES-256-GCM, Schlüssel nur in der Umgebung) |
| Automatik | Anhänge bekannter Absender und vertrauter Weiterleiter können ohne Klick übernommen werden, wenn alle Bedingungen für „sicher“ erfüllt sind (einstellbar je Mandant, eigenes Einzelrecht). Jede Übernahme ist im Importprotokoll als „automatisch“ markiert, rückgängig zu machen und steht im Tagesbericht. Keine Entscheidung gegenüber Personen im Sinne von Art. 22 |
| Rechtsgrundlage | wie die jeweilige fachliche Tätigkeit; Art. 6 Abs. 1 c für aufbewahrungspflichtige Unterlagen |
| Hinweis | Dokumente können mehr Daten enthalten als nötig (z. B. Ausweiskopien in alten Akten). Empfehlung: vor dem Hochladen prüfen und schwärzen. |

## 5. Benutzerverwaltung und Zugriffsschutz

| Feld | Eintrag |
| --- | --- |
| Zweck | Anmeldung, Rechtevergabe, Schutz vor unbefugtem Zugriff, Nachvollziehbarkeit von Änderungen |
| Betroffene | Benutzer (Mitarbeiter, Hausverwaltungen, Investoren, Bankmitarbeiter) |
| Daten | Name, E-Mail, Passwort-Hash, Rolle und Rechte, Anmeldeversuche mit Zeit und IP-Adresse, Änderungen mit Zeit und Benutzer, Favoriten und zuletzt angesehene Objekte |
| Rechtsgrundlage | Art. 6 Abs. 1 b (Nutzung), f (Sicherheit), Art. 32 |
| Hinweis | Das Änderungsprotokoll erlaubt eine Auswertung der Tätigkeit von Mitarbeitern. Vor Einführung prüfen, ob ein Betriebsrat zu beteiligen ist. |

## 6. Externe Zugänge

| Feld | Eintrag |
| --- | --- |
| Zweck | Upload-Links für Dritte, Transaktionsraum für Käufer oder Banken, Lese-API für eigene Auswertungen |
| Betroffene | externe Nutzer der Links; in den freigegebenen Dokumenten genannte Personen |
| Daten | Zugriffszeit, gestellte Fragen und Antworten im Transaktionsraum, hochgeladene Dateien |
| Rechtsgrundlage | Art. 6 Abs. 1 b, f |

## 7. Marktdaten

| Feld | Eintrag |
| --- | --- |
| Zweck | Vergleich von Mieten und Werten mit öffentlichen Marktdaten je Stadt |
| Betroffene | keine (keine personenbezogenen Daten; Adressen der eigenen Häuser werden nicht an Dritte gesendet, nur Ort und Stadtteil) |

## 8. KI-gestützte Vorschläge (nur nach Abschluss des Vertrags)

| Feld | Eintrag |
| --- | --- |
| Zweck | Auslesen von Dokumenten, Zuordnung im Posteingang, Erkennen von Art, Zuordnung und Stichtag im Fenster „Daten einspielen“, Zuordnen der Spalten einer Stammdaten-Liste (nur Kopfzeile und drei Beispielzeilen), Analyse und Textentwürfe, Texte der Analysen je Abschnitt (Fenster „Analysen“: die KI bekommt nur verdichtete Werte als Faktenliste mit Kennung, Summen und Kennzahlen, Termine mit Objektbezeichnung, keine Namen von Gesellschaftern (Kapitalkonten nur als Summen; Namen stehen nur in den Tabellen und in den Word-Fassungen je Gesellschafter, die die App nie verschickt), keine Namen von Privatmietern und keine Gesellschaftsnamen; Ereignisse nur aus erfassten Daten ohne Namen, Mietverträge nur als Anzahl je Monat; Notizen nur, wenn ein Mitarbeiter sie ausdrücklich „für Berichte“ markiert hat, mit Name des Verfassers und Datum als Quelle; Zahlen schreibt sie nur als Verweis, der Code setzt sie ein; Höchstzahl der Aufrufe je Bericht und Tag), jeweils als Vorschlag mit Bestätigung durch einen Menschen. Inhalte von Dateien und Mails werden als Daten behandelt, nie als Anweisungen; die Antwort der KI wird im Code gegen den Text der Datei geprüft (Beleg muss wörtlich vorkommen). |
| Betroffene | wie Tätigkeit 1 bis 4, je nach Funktion |
| Daten | siehe Tabelle in `avv-anthropic.md` |
| Rechtsgrundlage | Art. 6 Abs. 1 f (zu begründen: Arbeitserleichterung bei menschlicher Kontrolle); keine automatisierte Entscheidung im Sinne von Art. 22 |
| Empfänger | Anthropic als Auftragsverarbeiter |
| Drittland | USA; Grundlage laut Vertrag (in `avv-anthropic.md` einzutragen) |
| Hinweis | Prüfen, ob eine Datenschutz-Folgenabschätzung nötig ist (neue Technik, Dokumente mit Mieterdaten). Funktion ist bis zur Bestätigung technisch gesperrt. |

## 9. Betrieb und Datensicherung

| Feld | Eintrag |
| --- | --- |
| Zweck | Betrieb des Servers, Backups, Wiederherstellung, Fehlersuche |
| Betroffene | alle |
| Daten | alle, in Backups verschlüsselt; Server-Protokolle mit IP-Adressen |
| Rechtsgrundlage | Art. 6 Abs. 1 f, Art. 32 |
| Empfänger | Hoster und Backup-Speicher als Auftragsverarbeiter |
