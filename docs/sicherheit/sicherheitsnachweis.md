# Sicherheitsnachweis

**Immobilien-Portfolio (Asset-Management-Tool) · Stand 30.11.2026 · Version 1**

> **Dies ist eine Selbstprüfung.** Sie wurde vom Entwickler der Software (Claude, KI-Assistent, im Auftrag des Betreibers) erstellt und nicht von einer unabhängigen Stelle geprüft. Sie ist kein Zertifikat, kein Testat und kein Penetrationstest. Wer eine Software selbst baut und selbst prüft, übersieht eigene Denkfehler leichter als ein Außenstehender. **Vor dem Verkauf an Kunden wird ein externer Penetrationstest durch ein spezialisiertes Unternehmen empfohlen**, vor der Nutzung mit echten Daten mindestens die Erledigung der offenen Punkte der Stufe 1 (Abschnitt 8).

## 1. Zusammenfassung

| Bereich | Ergebnis |
| --- | --- |
| Automatische Prüfungen (Abhängigkeiten, Geheimnisse, Kopfzeilen) | 4 von 4 bestanden |
| Automatische Tests zu Rechten und Mandantentrennung | 561 Tests grün, davon 14 neu für diesen Nachweis |
| Selbstprüfung OWASP Top 10 (2025) | 3 erfüllt, 7 teilweise erfüllt, 0 nicht erfüllt |
| Selbstprüfung OWASP ASVS 5.0 (Kapitelebene) | 6 erfüllt, 9 teilweise erfüllt, 1 nicht erfüllt, 1 nicht relevant |
| Backup und Wiederherstellung | lokal durchgespielt und bestanden, auf dem Server zu wiederholen |
| Datenschutz-Unterlagen | als Entwürfe vorhanden, Prüfung und Verträge offen |
| Produktionsaufbau (Server, HTTPS, Härtung) | vorbereitet, **nicht auf einem echten Server erprobt** |

**Gesamturteil der Selbstprüfung:** Der Kern, also die Trennung der Mandanten, die Rechteprüfung auf dem Server und der Umgang mit Geheimnissen, ist durchgängig umgesetzt und automatisch abgesichert. Für den Betrieb mit echten Daten fehlen vor allem Dinge außerhalb des Codes (Server, Verträge) und einige Funktionen rund um Benutzerkonten (Benutzer anlegen, Passwort ändern, zweiter Faktor). Die App ist damit **noch nicht für echte Daten freigegeben**.

## 2. Was geprüft wurde und was nicht

**Geprüft:** der Quellcode auf dem Stand dieses Dokuments, die automatischen Tests, die laufende App als Produktions-Build in der Entwicklungsumgebung, die Backup-Skripte, die Git-Historie (219 Commits).

**Nicht geprüft:** ein echter Server (es gibt noch keinen), der Docker-Produktionsaufbau im Betrieb, das Härtungsskript, HTTPS mit echtem Zertifikat, die KI-Funktionen mit echtem Schlüssel, der E-Mail-Empfang mit echtem Mail-Dienst, die Anmeldung über Firmenkonto mit echtem Anbieter, das Verhalten unter Last, gezielte Angriffe von Hand (das ist Aufgabe eines Penetrationstests).

**Verfahren:** Durchsicht des Codes entlang der OWASP-Listen, gezielte Suche nach riskanten Mustern (zusammengesetzte Datenbankabfragen, ungeprüftes HTML, Programmaufrufe, Weiterleitungen, Abrufe fremder Adressen), automatische Prüfungen und Tests, eine durchgespielte Wiederherstellung.

## 3. Automatische Prüfungen

Aufruf: `npm run sicherheit:pruefen` (mit `PRUEF_URL=<Adresse>` auch gegen die laufende App). Das vollständige Ergebnis steht in [pruefprotokoll.md](pruefprotokoll.md).

| Prüfung | Ergebnis | Einzelheiten |
| --- | --- | --- |
| Bekannte Schwachstellen in Abhängigkeiten (`npm audit`) | bestanden | 0 Schwachstellen in 821 Paketen. Vor der Prüfung waren es 6 mit Einstufung „hoch“ (nodemailer, nur vom lokalen Test-Mailskript genutzt; `effect` im Prisma-Werkzeug). Behoben durch Aktualisierung von nodemailer auf 10.6.2 und von `effect` auf 3.22.5. |
| Geheimnisse in den Dateien des Repositorys | bestanden | 751 Dateien, keine Schlüssel, keine `.env`-Datei |
| Geheimnisse in der Git-Historie | bestanden | 219 Commits über alle Zweige, 742 jemals angelegte Dateien: keine Schlüssel, nie eine `.env`-Datei eingecheckt. Ausgenommen ist ein bewusst eingecheckter Testlink der Demo-Daten. |
| Sicherheits-Kopfzeilen und Zugang ohne Anmeldung | bestanden | Content-Security-Policy, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy auf `/login`, `/api/gesund` und `/`; ohne Anmeldung Weiterleitung zur Anmeldeseite; Lese-API ohne Schlüssel antwortet mit 401 |

Grenze: Die Suche nach Geheimnissen nutzt eine eigene, kleine Mustersammlung. Ein spezialisiertes Werkzeug (z. B. gitleaks) sollte vor dem Verkauf zusätzlich laufen.

## 4. Tests zu Rechten und Mandantentrennung

Alle Tests laufen mit `npm test`. Die mit „Datenbank“ gekennzeichneten laufen gegen eine echte PostgreSQL-Datenbank mit eigens angelegten Testmandanten.

| Frage | Test | Ergebnis |
| --- | --- | --- |
| **Fremder Mandant:** Kommt ein Administrator von Mandant A an Daten von Mandant B? | `test/sicherheitsnachweis.test.ts` (Datenbank): für **jedes** der mandantengebundenen Datenmodelle wird gelesen und gezählt; gezielter Zugriff über die Kennung fremder Datensätze; Ändern und Löschen fremder Datensätze; eigener Datensatz mit Bezug auf einen fremden. Dazu `test/mandant.test.ts`. | bestanden: nichts lesbar, nichts änderbar, Bezug wird abgelehnt |
| **Gesperrte Rolle:** Erreicht eine Rolle Bereiche, die ihr nicht zustehen? | `test/sicherheitsnachweis.test.ts`, `test/rechte.test.ts`, `test/rechteverwaltung.test.ts`: Hausverwaltung nur Import; Investor nie schreibend; Mitarbeiter ohne Benutzerverwaltung. Dazu Aufbauprüfung: **jede** Seite, **jede** Server-Aktion und **jede** API-Route enthält die Zugriffsprüfung oder steht auf einer kurzen, begründeten Ausnahmeliste. Im Browser geprüft: Mitarbeiter wird vom Anmeldeprotokoll weggeleitet. | bestanden |
| **Suche:** Liefert die Suche Gesperrtes? | `test/sicherheitsnachweis.test.ts` (fremder Mandant) und `test/rechte-sicherheit.test.ts` (Datenbank; Investor ohne Hausverwaltungsdetails findet weder Mieternamen noch gesperrte Gesellschaften) | bestanden |
| **Export:** Enthält ein Export Gesperrtes? | Lese-API (Datenexport): jede Ressource liefert nur eigene Daten und nur mit den Rechten des Schlüsselinhabers (`test/sicherheitsnachweis.test.ts`, `test/rechte-sicherheit.test.ts`). Excel und PDF aus Ansichten entstehen aus dem, was die Seite nach der Rechteprüfung zeigt. Berichte und Dokumente werden über Routen mit Zugriffsprüfung ausgeliefert (Aufbauprüfung). | bestanden; siehe Hinweis unten |
| **KI:** Gehen gesperrte Daten an die KI? | `test/sicherheitsnachweis.test.ts` (nichts aus fremdem Mandanten, fremde Gesellschaft ergibt kein Datenpaket) und `test/rechte-sicherheit.test.ts` (keine Mieternamen, nichts aus gesperrten Gesellschaften) | bestanden |
| **Datensatz-Rechte beim Schreiben** | `test/datensatz-sicht.test.ts` (Datenbank): gesperrte Datensätze bleiben bei Schreibversuchen unverändert | bestanden |
| **Neues Datenmodell ohne Mandant** | Aufbauprüfung: nur Mandant, Benutzer und Anmeldeversuch dürfen ohne Mandantenbezug sein; ein neues Modell ohne Bezug lässt den Test fehlschlagen | bestanden |

Hinweis zum Export: Der Download der einzelnen Berichtsdateien (PDF, Excel, Word) ist über die Aufbauprüfung und die Datenmodell-Prüfung abgedeckt, aber nicht durch einen eigenen Test, der die Route als fremder Benutzer aufruft. Das ist ein offener Punkt der Stufe 2.

## 5. Selbstprüfung nach OWASP Top 10 (2025)

Bewertung: **erfüllt**, **teilweise erfüllt** (Kern vorhanden, benannte Lücke) oder **nicht erfüllt**.

| Nr. | Risiko | Bewertung | Begründung |
| --- | --- | --- | --- |
| A01 | Fehlerhafte Zugriffskontrolle (einschließlich Abruf fremder Adressen durch den Server) | **erfüllt** | Jede Seite, Aktion und Route prüft den Zugriff auf dem Server; der Datenzugriff setzt den Mandanten automatisch; Datenfreigaben gelten auch in Suche, Export und KI; alles automatisch getestet (Abschnitt 4). Der Server ruft keine vom Benutzer bestimmten Adressen ab (einziger Abruf: feste Adresse des Statistischen Bundesamts). Weiterleitungen nur auf eigene Pfade. |
| A02 | Fehlkonfiguration | **teilweise erfüllt** | Sicherheits-Kopfzeilen gesetzt; Startprüfung verweigert Platzhalter und schwache Geheimnisse; Demo-Zugänge im Produktionsbetrieb gesperrt; Container mit minimalen Rechten. Lücken: Die Content-Security-Policy erlaubt Inline-Skripte (von Next.js ohne Nonce benötigt); der Server-Aufbau ist nicht erprobt. |
| A03 | Schwachstellen in der Lieferkette | **teilweise erfüllt** | 0 bekannte Schwachstellen, feste Versionen über `package-lock.json`, kein fremder Quellcode kopiert. Lücken: keine automatische Überwachung neuer Schwachstellen (z. B. Dependabot), keine automatische Prüfung bei jeder Änderung (keine CI), Basis-Images der Container nicht auf feste Prüfsummen gesetzt, zwei Versionsübersteuerungen müssen bei Updates gepflegt werden. |
| A04 | Schwächen der Verschlüsselung | **teilweise erfüllt** | Passwörter als Argon2-Hash; Zugangsschlüssel (API, Upload-Link, Transaktionsraum) mit 256 Bit Zufall und nur als SHA-256-Hash gespeichert; Backups mit AES-256; HTTPS mit HSTS vorgesehen. Lücken: Datenbank und Dateien liegen auf dem Server unverschlüsselt (Festplattenverschlüsselung ist Entscheidung des Betreibers); HTTPS nicht am echten Server geprüft. |
| A05 | Einschleusung (SQL, Skripte, Befehle) | **erfüllt** | Datenbank nur über Prisma mit vorbereiteten Abfragen; die einzige direkte Abfrage ist ein festes `SELECT 1`. Keine Ausgabe von ungeprüftem HTML (React maskiert, kein `dangerouslySetInnerHTML`, kein `eval`). Externe Programme für die Texterkennung werden ohne Shell und mit festen Argumenten aufgerufen. Hochgeladene Dateien: Typ am Inhalt geprüft, nur PDF und Bilder, Auslieferung mit `nosniff`. Anweisungen in Dokumenten an die KI werden per Vorgabe ignoriert, und KI-Ergebnisse sind nur Vorschläge. |
| A06 | Unsicherer Entwurf | **teilweise erfüllt** | Grundregeln im Entwurf: Mandant in jeder Abfrage, Rechte auf dem Server, KI nur mit Bestätigung, nichts geht automatisch nach außen, 4-Augen-Freigabe für Berichte. Lücken: keine Begrenzung der Anfragen außerhalb der Anmeldung (Lese-API, Upload-Links, KI-Aufrufe); kein dokumentiertes Bedrohungsmodell. |
| A07 | Fehler bei der Anmeldung | **teilweise erfüllt** | Sperre nach Fehlversuchen je Konto und IP-Adresse, einheitliche Fehlermeldung, Protokoll, Sitzung 12 Stunden, sichere Cookies, Anmeldung über Firmenkonto möglich. Lücken: **keine Funktion zum Anlegen von Benutzern, zum Ändern und zum Zurücksetzen von Passwörtern** (bisher nur erster Administrator per Befehl), keine Zwei-Faktor-Anmeldung für Passwort-Konten, keine Prüfung gegen bekannte unsichere Passwörter, kein Abmelden aller Sitzungen eines Benutzers. |
| A08 | Fehler bei der Integrität von Software und Daten | **erfüllt** | Änderungsprotokoll für alle fachlichen Daten; Importe erst nach Vorschau, der Server rechnet den Plan neu und vertraut nicht dem Browser; eingefrorene Berichte; Backups mit Prüfsummen; keine automatischen Updates aus fremden Quellen zur Laufzeit. |
| A09 | Fehler bei Protokollierung und Alarmierung | **teilweise erfüllt** | Anmeldeprotokoll und Änderungsprotokoll vorhanden und für Administratoren einsehbar. Lücken: keine Alarmierung (viele Fehlversuche, fehlgeschlagenes Backup, Ausfall), Lesezugriffe und Downloads werden nicht protokolliert (außer im Transaktionsraum), Protokolle liegen nur auf dem Server. |
| A10 | Fehlerhafter Umgang mit Ausnahmefällen | **teilweise erfüllt** | Fehlende Werte bleiben „unbekannt“ statt 0; Aktionen fangen Fehler ab und zeigen verständliche Meldungen ohne technische Einzelheiten; bei fehlendem Schlüssel oder gesperrter KI passiert nichts statt etwas Falsches; die Startprüfung bricht im Zweifel ab. Lücke: kein gezielter Test, was bei Ausfall der Datenbank mitten in einer mehrteiligen Aktion geschieht; kein Lasttest. |

## 6. Selbstprüfung nach OWASP ASVS 5.0 (Kapitelebene)

Der ASVS enthält rund 350 Einzelanforderungen. Diese Selbstprüfung bewertet **je Kapitel**, nicht jede Einzelanforderung; eine vollständige Prüfung der Stufe 2 gehört in den externen Test.

| Kapitel | Bewertung | Begründung |
| --- | --- | --- |
| V1 Kodierung und Bereinigung | **erfüllt** | Ausgabe über React (maskiert), Datenbank über vorbereitete Abfragen, Programmaufrufe ohne Shell, Dateinamen in Kopfzeilen kodiert |
| V2 Prüfung von Eingaben und Geschäftslogik | **teilweise erfüllt** | Formulare werden auf dem Server geprüft, Beträge exakt als Dezimalzahl, Importe mit Vorschau und Neuberechnung. Lücke: keine Begrenzung von Massenaktionen und Anfragen |
| V3 Sicherheit der Weboberfläche | **teilweise erfüllt** | Kopfzeilen gesetzt, kein Einbetten auf fremden Seiten, Cookies mit `SameSite=Lax`, Server-Aktionen prüfen die Herkunft. Lücke: Content-Security-Policy mit `'unsafe-inline'` |
| V4 API und Webdienste | **teilweise erfüllt** | Lese-API nur mit Schlüssel und nur lesend, Seitengröße begrenzt. Lücke: keine Begrenzung der Anfragen je Schlüssel |
| V5 Umgang mit Dateien | **teilweise erfüllt** | Typ am Inhalt geprüft, Größe begrenzt, zufällige Namen, Ablage außerhalb des Webverzeichnisses, Schutz vor Pfadangaben. Lücke: keine Virenprüfung; PDF-Verarbeitung (Texterkennung) läuft im App-Container |
| V6 Anmeldung | **nicht erfüllt** | Argon2 und Sperre sind vorhanden, aber Benutzerverwaltung für Passwörter (anlegen, ändern, zurücksetzen), zweiter Faktor und Passwortregeln fehlen |
| V7 Sitzungen | **teilweise erfüllt** | Signierte Sitzung mit Ablauf nach 12 Stunden, sichere Cookies, Abmelden. Lücke: Sitzungen lassen sich nicht einzeln oder für einen Benutzer widerrufen; deaktivierte Benutzer verlieren den Zugriff aber sofort, weil die Mitgliedschaft bei jeder Anfrage geprüft wird |
| V8 Berechtigungen | **erfüllt** | Abschnitt 4 |
| V9 Eigenständige Token | **erfüllt** | Sitzungstoken von Auth.js signiert und verschlüsselt mit `AUTH_SECRET` (mindestens 32 Zeichen erzwungen); Rechte werden nicht aus dem Token gelesen, sondern bei jeder Anfrage aus der Datenbank |
| V10 OAuth und OIDC | **teilweise erfüllt** | Anmeldung über Microsoft und Google mit der Standardbibliothek, nur für vorhandene Benutzer und optional nur für erlaubte Domains. Nicht mit echtem Anbieter geprüft |
| V11 Kryptografie | **erfüllt** | Nur Standardverfahren aus den Bibliotheken (Argon2, SHA-256, AES-256, Zufall aus dem Betriebssystem), keine eigenen Verfahren |
| V12 Sichere Kommunikation | **teilweise erfüllt** | HTTPS über Caddy mit HSTS vorgesehen, Datenbank nur im internen Netz. Nicht am echten Server geprüft; Verbindung zwischen App und Datenbank im internen Netz unverschlüsselt |
| V13 Konfiguration | **erfüllt** | Geheimnisse nur in der Umgebung des Servers, Startprüfung, keine Geheimnisse im Repository und in der Historie, keine Technikangaben in Antworten |
| V14 Datenschutz | **teilweise erfüllt** | Datensparsame Voreinstellungen, Ausblenden von Mieterdaten je Gruppe, private Zwischenspeicherung für Dateien. Lücken: Löschkonzept nur als Entwurf, gelöschte Werte bleiben im Änderungsprotokoll, Festplatte unverschlüsselt |
| V15 Sichere Entwicklung und Architektur | **erfüllt** | Feste Projektregeln (`CLAUDE.md`), Typprüfung, Lint, 561 Tests, Aufbauprüfungen, die neue ungeschützte Seiten oder Modelle verhindern |
| V16 Protokollierung und Fehlerbehandlung | **teilweise erfüllt** | wie A09 und A10 |
| V17 WebRTC | **nicht relevant** | wird nicht verwendet |

## 7. Backup, Wiederherstellung und Datenschutz

- **Backup und Wiederherstellung** wurden am 30.11.2026 mit Testdaten durchgespielt: verschlüsseltes Backup, Abbruch ohne Bestätigung und bei falschem Passwort, Wiederherstellung in eine leere Datenbank, Vergleich aller 99 Tabellen (138.644 Zeilen) und aller 2.969 Dateien, Start der App auf dem wiederhergestellten Stand. Ergebnis: bestanden. Ein Mangel (unverständliche Meldung bei falschem Passwort) wurde dabei gefunden und behoben. Protokoll: [backup-uebung.md](backup-uebung.md). Auf dem Server zu wiederholen.
- **Datenschutz** (alle als Entwurf, nicht rechtlich geprüft): [Technische und organisatorische Maßnahmen](../datenschutz/tom.md), [Verzeichnis der Verarbeitungstätigkeiten](../datenschutz/vvt.md), [Dienstleister mit AVV-Bedarf](../datenschutz/dienstleister.md), [Lösch- und Aufbewahrungsregeln](../datenschutz/loeschkonzept.md), [Prüfliste für den Vertrag mit Anthropic](../datenschutz/avv-anthropic.md).
- **Dienstleister mit AVV-Bedarf:** Hoster des Servers, Speicher für den zweiten Backup-Ort, Anthropic (nur bei Nutzung der KI, zusätzlich Drittlandübermittlung), Mail-Dienst (nur bei Nutzung des E-Mail-Empfangs). Bisher ist keiner beauftragt.

## 8. Offene Punkte

### Stufe 1: vor den ersten echten Daten

| Nr. | Punkt | Wer |
| --- | --- | --- |
| 1 | Server in Deutschland bestellen, härten, Produktionsaufbau starten und die Prüfliste in `docs/betrieb/server-einrichten.md` abhaken (HTTPS, Ports, Kopfzeilen, Demo-Zugänge gesperrt) | Betreiber, mit Unterstützung |
| 2 | Zweiten Backup-Ort einrichten und die Wiederherstellung auf dem Server wiederholen | Betreiber |
| 3 | AVV mit dem Hoster (und dem Backup-Speicher) abschließen | Betreiber |
| 4 | Benutzer anlegen, Passwort ändern und zurücksetzen in der App; bis dahin kann nur der erste Administrator arbeiten oder die Anmeldung läuft über Firmenkonto | Entwicklung |
| 5 | Datenschutz-Unterlagen prüfen lassen und die offenen Felder ausfüllen (Verantwortlicher, Fristen, Rechtsgrundlagen) | Betreiber mit Datenschutzbeauftragtem oder Anwalt |
| 6 | KI nur nach geprüftem Vertrag mit Anthropic einschalten; sonst Schlüssel leer lassen | Betreiber |
| 7 | Entscheidung zur Festplattenverschlüsselung des Servers | Betreiber |

### Stufe 2: vor dem Verkauf an Kunden

| Nr. | Punkt |
| --- | --- |
| 8 | **Externer Penetrationstest** und Behebung der Befunde |
| 9 | Zwei-Faktor-Anmeldung für Passwort-Konten, Passwortregeln, Abmelden aller Sitzungen eines Benutzers |
| 10 | Begrenzung der Anfragen für Lese-API, Upload-Links, Transaktionsraum und KI-Aufrufe |
| 11 | Content-Security-Policy ohne `'unsafe-inline'` (Nonce) |
| 12 | Virenprüfung für hochgeladene Dateien und eingehende Mails; Texterkennung in einen getrennten Container |
| 13 | Überwachung und Alarmierung (Ausfall, fehlgeschlagenes Backup, auffällige Anmeldeversuche), Protokolle außerhalb des Servers |
| 14 | Automatische Prüfung bei jeder Änderung (Tests, `npm audit`, Geheimnis-Suche mit spezialisiertem Werkzeug) und automatische Hinweise auf neue Schwachstellen |
| 15 | Löschfunktionen: Fristenliste, Schwärzen gelöschter Werte im Änderungsprotokoll, Verfahren zum Löschen eines Mandanten einschließlich Dateien, Sammelauskunft für Betroffene |
| 16 | KI-Schalter je Mandant; eigener AVV und Liste der Unterauftragnehmer für Kunden |
| 17 | Eigene Tests, die Download-Routen (Berichte, Dokumente) als fremder Benutzer aufrufen; Protokoll von Lesezugriffen auf Dokumente |
| 18 | Notfallplan (Ausfall, Datenpanne mit Meldung binnen 72 Stunden), Bedrohungsmodell |
| 19 | Mail-Dienst in der EU für den E-Mail-Empfang auswählen (mit SPF-, DKIM-, DMARC- und Virenprüfung) |

## 9. Empfehlung

1. Die Punkte der Stufe 1 erledigen, erst dann echte Daten eingeben.
2. Vor dem Verkauf an Kunden einen **externen Penetrationstest** beauftragen (Web-Anwendung und Server, mit Blick auf Mandantentrennung und Rechte, auf Basis OWASP ASVS Stufe 2) und diesen Nachweis um das Ergebnis ergänzen.
3. Diese Selbstprüfung nach jeder größeren Änderung wiederholen: `npm test`, `npm run sicherheit:pruefen`, Wiederherstellungsübung, Durchsicht der offenen Punkte.

| Version | Datum | Erstellt von | Anlass |
| --- | --- | --- | --- |
| 1 | 30.11.2026 | Claude (KI-Assistent) im Auftrag des Betreibers, Selbstprüfung | erste Fassung vor Produktionsbetrieb |
