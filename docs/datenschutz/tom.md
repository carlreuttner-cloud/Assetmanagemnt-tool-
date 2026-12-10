# Technische und organisatorische Maßnahmen (TOM), Entwurf

**Entwurf, keine Rechtsberatung.** Stand 30.11.2026. Beschrieben ist der Produktionsaufbau aus `deploy/`. „Umgesetzt“ heißt: im Code oder im Aufbau vorhanden und lokal geprüft. „Betreiber“ heißt: muss auf dem Server oder in der Organisation erledigt werden. „Offen“ heißt: fehlt noch.

## 1. Vertraulichkeit

| Maßnahme | Stand |
| --- | --- |
| **Zutritt:** Server im Rechenzentrum des Hosters in Deutschland; Zutrittsschutz ist Sache des Hosters (Zertifikate des Hosters ablegen) | Betreiber |
| **Zugang zum Server:** SSH nur mit Schlüssel, kein Passwort, Firewall lässt nur 22, 80, 443 zu, fail2ban, automatische Sicherheitsupdates (`deploy/server-haerten.sh`) | vorbereitet, auf dem Server auszuführen |
| **Zugang zur App:** persönliche Konten, Passwörter nur als Argon2-Hash gespeichert, Sitzung läuft nach 12 Stunden ab, Sitzungs-Cookie nur über HTTPS und nicht für Skripte lesbar | umgesetzt |
| **Schutz vor Ausprobieren von Passwörtern:** Sperre nach 5 Fehlversuchen je Konto bzw. 30 je IP-Adresse in 15 Minuten, Anmeldeprotokoll | umgesetzt |
| **Anmeldung über Firmenkonto** (Microsoft, Google) mit der Zwei-Faktor-Anmeldung des Anbieters | umgesetzt, optional |
| **Zwei-Faktor-Anmeldung für Passwort-Konten** | offen |
| **Benutzer anlegen, Passwort ändern und zurücksetzen in der App** | offen (bisher nur erster Administrator per Befehl) |
| **Zugriff nach Rolle:** Administrator, Mitarbeiter, Hausverwaltung, Investor (dazu Gruppenvorlage Bank); Rechte je Bereich, Gruppe und Benutzer; Prüfung auf dem Server bei jeder Seite und jeder Aktion | umgesetzt, automatisch geprüft |
| **Datenfreigaben:** Hausverwaltung sieht nur zugewiesene Häuser, Investoren nur zugewiesene Gesellschaften; Mieternamen und Dokumenttypen je Gruppe ausblendbar, auch in Suche, Export und KI | umgesetzt, automatisch geprüft |
| **Trennung der Mandanten:** jeder Datensatz trägt den Mandanten; der Datenzugriff setzt ihn bei jedem Lesen und Schreiben automatisch und lehnt Bezüge auf fremde Datensätze ab | umgesetzt, automatisch für alle Datenmodelle geprüft |
| **Dateien:** je Mandant getrennt abgelegt, zufällige Dateinamen, Auslieferung nur über die App mit Rechteprüfung | umgesetzt |
| **Externe Zugänge** (Upload-Link, Transaktionsraum, Lese-API): lange zufällige Schlüssel, nur als Hash gespeichert, mit Ablaufdatum bzw. widerrufbar | umgesetzt |
| **Verschlüsselung bei der Übertragung:** nur HTTPS (TLS über Caddy, HSTS) | vorbereitet |
| **Verschlüsselung der Backups:** AES-256 | umgesetzt |
| **Verschlüsselung der Festplatte des Servers** (Datenbank und Dateien im Ruhezustand) | offen, Entscheidung des Betreibers |
| **Datenbank** nicht aus dem Internet erreichbar (kein veröffentlichter Port, internes Netz) | vorbereitet |

## 2. Integrität

| Maßnahme | Stand |
| --- | --- |
| **Änderungsprotokoll:** jede Änderung an fachlichen Daten mit Benutzer, Zeit, altem und neuem Wert | umgesetzt |
| **Herkunft der Werte:** Quelle, Stichtag und „Eingabe am … durch …“ je Ausgangswert | umgesetzt |
| **4-Augen-Freigabe** für Berichte; eingefrorener Stand zum Stichtag | umgesetzt |
| **Eingaben prüfen:** Formulare werden auf dem Server geprüft; Datenbankzugriff nur über vorbereitete Abfragen (Prisma), keine zusammengesetzten SQL-Texte | umgesetzt |
| **Hochgeladene Dateien:** Typ wird am Inhalt geprüft (PDF, JPEG, PNG, WebP), Größenbegrenzung | umgesetzt |
| **Virenprüfung** hochgeladener Dateien und eingehender Mails | offen |
| **Schutz der Oberfläche:** Content-Security-Policy, kein Einbetten auf fremden Seiten, keine fremden Skripte | umgesetzt (Verschärfung mit Nonce offen) |
| **KI:** rechnet nicht und speichert nichts selbst; jedes Ergebnis ist ein Vorschlag, den ein Mensch bestätigt | umgesetzt |
| **Daten einspielen:** eigenes Einzelrecht „Daten einspielen“ (nicht für Hausverwaltung, Investor, Bank); Übernahme zusätzlich nur mit Schreibrecht des Zielbereichs; unbekannte und ausführbare Dateien werden abgelehnt; Dateiinhalte sind Daten, nie Anweisungen an die KI (Tests mit eingeschleusten Anweisungen in PDF und Mailtext); Einspielsitzungen sieht nur der eigene Benutzer; Vorschläge aus der Import-Adresse sehen nur Benutzer mit ganzem Datenbestand | umgesetzt |
| **Kostenbremse KI beim Einspielen:** Höchstzahl KI-Aufrufe je Lauf und je Tag und Mandant, einstellbar; darüber bleiben Dateien als „wartet“ liegen | umgesetzt |
| **Import-Adresse:** Webhook nur mit Signatur des Mail-Dienstes (HMAC-SHA256, höchstens 15 Minuten alt, jedes Token nur einmal) oder mit Schlüssel; Größenbegrenzung `MAX_MAIL_MB`; fremde Absender und Mails mit auffälliger Echtheitsprüfung in Quarantäne; Links werden nicht abgerufen; Rohmails werden nicht gespeichert | umgesetzt |
| **Automatische Übernahme aus Mails:** nur wenn alle Bedingungen für „sicher“ erfüllt sind (jede einzelne verhindert die Automatik, per Test belegt); Einschalten ist ein eigenes Einzelrecht; jede Übernahme markiert, im Tagesbericht und mit einem Klick rückgängig | umgesetzt |
| **Team-Postfach nur lesend:** Berechtigung beim Anbieter nur Lesen; im Code keine schreibende Funktion (Test durchsucht den Quelltext, bei IMAP zusätzlich Prüfung jedes Befehls vor dem Senden); Vorher-Nachher-Vergleich des Gelesen-Status je Mail, bei Abweichung wird das Postfach angehalten und die Admins werden benachrichtigt; Einrichten nur für Admins | umgesetzt (mit Test-IMAP-Server geprüft, mit echten Konten noch nicht) |
| **Zugangsdaten des Team-Postfachs:** verschlüsselt mit AES-256-GCM, Schlüssel nur in der Umgebung (`ZUGANGSDATEN_SCHLUESSEL`), nie in der Datenbank, nie angezeigt, nie geloggt | umgesetzt |
| **Nichts geht automatisch nach außen:** kein automatischer Versand von Mails, Berichten oder Nachrichten an Investoren oder Dritte (einzige zeitgesteuerte Mails: Tagesbericht und Hinweis „Postfach angehalten“ an ausgewählte Admins und Mitarbeiter des eigenen Mandanten) | umgesetzt |

## 3. Verfügbarkeit und Belastbarkeit

| Maßnahme | Stand |
| --- | --- |
| **Tägliches Backup** von Datenbank und Dateien, 30 Tage Aufbewahrung | umgesetzt |
| **Zweiter Speicherort** in Deutschland | vorbereitet, vom Betreiber einzurichten |
| **Wiederherstellung** erprobt (`docs/sicherheit/backup-uebung.md`) | lokal erprobt, auf dem Server zu wiederholen |
| **Zustandsprüfung** `/api/gesund`, automatischer Neustart der Dienste | umgesetzt |
| **Überwachung und Alarmierung** (Ausfall, fehlgeschlagenes Backup, volle Platte) | offen |
| **Begrenzung der Anfragen** außerhalb der Anmeldung (Lese-API, Upload-Links, KI) | offen |
| **Notfallplan** (wer tut was bei Ausfall oder Datenpanne, Meldung an die Aufsichtsbehörde binnen 72 Stunden) | offen, Betreiber |

## 4. Regelmäßige Überprüfung

| Maßnahme | Stand |
| --- | --- |
| **Automatische Tests** für Rechte und Mandantentrennung bei jeder Änderung (`npm test`) | umgesetzt |
| **Automatische Sicherheitsprüfungen** (`npm run sicherheit:pruefen`): Abhängigkeiten, Geheimnisse, Kopfzeilen | umgesetzt, von Hand zu starten |
| **Regelmäßige Aktualisierung** der Abhängigkeiten, automatische Hinweise auf Schwachstellen | offen (Empfehlung: Dependabot oder vergleichbar) |
| **Externer Penetrationstest** | offen, vor dem Verkauf an Kunden empfohlen |
| **Schulung und Verpflichtung** der Mitarbeiter auf Vertraulichkeit | Betreiber |
| **Auftragsverarbeiter** nur mit Vertrag (siehe `dienstleister.md`) | Betreiber |

## 5. Datenschutzfreundliche Voreinstellungen

- Neue Gruppen für Investoren und Banken sehen nur ausdrücklich freigegebene Gesellschaften.
- KI ist ohne Schlüssel und ohne bestätigten Vertrag aus.
- E-Mail-Empfang ist ohne Signaturschlüssel bzw. Schlüssel aus; Mails unbekannter Absender landen in Quarantäne.
- Die Lese-API ist nur mit einem vom Administrator erzeugten Schlüssel nutzbar.
