# Server einrichten (Produktionsbetrieb)

Diese Anleitung beschreibt den Betrieb auf einem eigenen Server mit `deploy/docker-compose.prod.yml`. Sie gilt für einen frischen Server mit Ubuntu 24.04 LTS, zum Beispiel Hetzner Cloud am Standort Deutschland (Falkenstein oder Nürnberg).

**Stand der Erprobung:** Die Startprüfung, die Login-Sperre, die Sicherheits-Kopfzeilen sowie Backup und Wiederherstellung sind lokal getestet. Der komplette Produktionsaufbau (Caddy mit echtem Zertifikat, das Härtungsskript, der zweite Backup-Ort) konnte ohne Server nicht erprobt werden. Beim ersten Einsatz deshalb jeden Schritt einzeln prüfen und die Prüfliste am Ende abhaken. Bis dahin gilt weiter: keine echten Daten.

## Was der Produktionsaufbau anders macht als der lokale

| Thema | Lokal (`docker-compose.yml`) | Server (`deploy/docker-compose.prod.yml`) |
| --- | --- | --- |
| Erreichbarkeit | http://localhost:3000 | nur HTTPS über Caddy (Zertifikat von Let's Encrypt, automatisch erneuert), HTTP wird umgeleitet |
| Datenbank | Port 5432 auf dem Rechner | kein veröffentlichter Port, eigenes internes Netz ohne Internet |
| Startprüfung | warnt bei schwachen Geheimnissen | `PRODUKTION=1`: App startet nicht mit Platzhaltern, kurzen Geheimnissen, ohne https-Adresse oder mit gesetztem `SEED_PASSWORT` |
| Demo-Zugänge | vorhanden | Seeds verweigern den Start, Anmeldung mit `@demo.local` und `@cr-demo.local` ist gesperrt |
| KI | läuft mit Schlüssel | läuft erst mit Schlüssel **und** `KI_AVV_BESTAETIGT=ja` (siehe `docs/datenschutz/avv-anthropic.md`) |
| Backup | keines | täglich 02:30 Uhr, verschlüsselt, mit Aufbewahrungsfrist und zweitem Ort |
| Container | Standardrechte | keine zusätzlichen Rechte (`cap_drop: ALL`, `no-new-privileges`), App mit schreibgeschütztem Dateisystem |
| Test-Mailserver | vorhanden | nicht enthalten |

## 1. Server bestellen und DNS

1. Server bei Hetzner Cloud anlegen: Standort Deutschland, Ubuntu 24.04, Anmeldung mit SSH-Schlüssel (kein Passwort). Für den Anfang reichen 4 vCPU, 8 GB RAM, 80 GB Platte.
2. In der Hetzner-Firewall nur die Ports 22, 80 und 443 (TCP) sowie 443 (UDP) zulassen.
3. Beim DNS-Anbieter einen A-Eintrag (und AAAA, falls IPv6) für die gewünschte Adresse, z. B. `app.example.de`, auf den Server zeigen lassen. Ohne diesen Eintrag bekommt Caddy kein Zertifikat.
4. Mit Hetzner den Auftragsverarbeitungsvertrag abschließen (im Kundenkonto unter „Verwaltung“, kostenlos).

## 2. Server härten

```bash
ssh root@<server>
git clone <repository> /opt/immo && cd /opt/immo
bash deploy/server-haerten.sh
```

Das Skript: Updates, SSH nur noch mit Schlüssel, Firewall `ufw` (nur 22, 80, 443), automatische Sicherheitsupdates mit Neustart um 04:00 Uhr, fail2ban für SSH, Docker aus dem offiziellen Paketverzeichnis. Danach **in einem zweiten Fenster** prüfen, dass die SSH-Anmeldung noch funktioniert, bevor das erste geschlossen wird.

## 3. Geheimnisse anlegen

```bash
cp deploy/.env.produktion.example deploy/.env && chmod 600 deploy/.env
openssl rand -base64 32      # je einmal für AUTH_SECRET und BACKUP_PASSWORT
openssl rand -hex 24         # für POSTGRES_PASSWORD (nur Buchstaben und Ziffern)
nano deploy/.env
```

- `deploy/.env` bleibt nur auf dem Server und steht in der `.gitignore`.
- `BACKUP_PASSWORT` zusätzlich im Passwortmanager ablegen. Ohne dieses Passwort ist kein Backup lesbar.
- `ANTHROPIC_API_KEY` bleibt leer, bis der AVV geprüft ist.

## 4. Starten und ersten Administrator anlegen

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up --build -d
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env run --rm \
  -e ADMIN_EMAIL=name@firma.de -e ADMIN_NAME="Vorname Nachname" -e MANDANT_NAME="Firma" \
  -e ADMIN_PASSWORT='<mindestens 14 Zeichen>' migrate npm run admin:anlegen
```

Der Befehl legt genau einen Mandanten mit einem Administrator an und bricht ab, wenn es schon Benutzer gibt. Testdaten werden nicht angelegt. Danach die Befehlszeile aus dem Verlauf löschen (`history -c`), weil sie das Passwort enthält, und das Passwort nach der ersten Anmeldung ändern.

Prüfen:

```bash
curl -sI https://app.example.de/login | grep -i -E "strict-transport|content-security|x-frame|x-content"
curl -s https://app.example.de/api/gesund          # {"status":"ok"}
curl -sI http://app.example.de | head -1           # 308 Weiterleitung auf https
```

## 5. Anmeldeschutz

- Nach 5 Fehlversuchen in 15 Minuten ist ein Konto gesperrt, bis der älteste dieser Versuche 15 Minuten alt ist. Nach 30 Fehlversuchen von einer IP-Adresse in 15 Minuten wird diese Adresse abgewiesen.
- Während der Sperre wird auch das richtige Passwort abgewiesen. Abgewiesene Versuche verlängern die Sperre nicht.
- Jeder Versuch wird 90 Tage protokolliert (Zeit, E-Mail, IP-Adresse, Ergebnis). Administratoren sehen die Versuche ihrer Benutzer unter **Benutzer und Rechte → Anmeldeprotokoll**.
- Die IP-Adresse stammt aus dem Kopf `X-Forwarded-For`, den Caddy setzt. Die App darf deshalb nur hinter Caddy erreichbar sein (im Produktionsaufbau ist ihr Port nicht veröffentlicht).
- Anmeldung über Firmenkonto (Microsoft, Google) läuft beim Anbieter; dort gelten dessen Sperren und die Zwei-Faktor-Anmeldung. Eine eigene Zwei-Faktor-Anmeldung für Passwort-Konten gibt es noch nicht (offener Punkt im Sicherheitsnachweis).

## 6. Backup

Der Dienst `backup` sichert täglich um 02:30 Uhr:

- die Datenbank mit `pg_dump` (eigenes Format für `pg_restore`),
- alle hochgeladenen Dateien (Volume `uploads`),
- eine Prüfsummendatei,

verpackt in **eine** Datei `immo-JJJJMMTT-HHMMSS.tar.gpg`, verschlüsselt mit AES-256 (`gpg`, Passwort `BACKUP_PASSWORT`). Backups älter als `BACKUP_AUFBEWAHRUNG_TAGE` (Standard 30) werden gelöscht, lokal und am zweiten Ort.

**Zweiter Ort.** Ein Backup auf demselben Server schützt nicht vor dem Verlust des Servers. Für echte Daten deshalb einen S3-kompatiblen Speicher in Deutschland einrichten (z. B. Hetzner Object Storage an einem anderen Standort als der Server) und in `deploy/.env` `BACKUP_RCLONE_ZIEL`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ZUGANG`, `BACKUP_S3_GEHEIM` setzen. Der Zugangsschlüssel sollte nur für diesen einen Bucket gelten.

Sofort ein Backup auslösen und ansehen:

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec backup /usr/local/bin/backup.sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec backup ls -lh /backups
```

## 7. Wiederherstellung

Die Wiederherstellung überschreibt die Datenbank. Deshalb zuerst in eine **leere Testdatenbank** zurückspielen und prüfen, erst dann in die echte.

```bash
# App anhalten, damit niemand währenddessen schreibt
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env stop app
# zurückspielen (WIEDERHERSTELLEN=ja ist die Bestätigung)
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env run --rm \
  -e WIEDERHERSTELLEN=ja -v immo-produktion_uploads:/daten/uploads backup \
  /usr/local/bin/wiederherstellen.sh /backups/immo-<zeit>.tar.gpg
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env start app
```

Das Skript entschlüsselt, prüft die Prüfsummen, spielt die Datenbank mit `pg_restore --clean` zurück und entpackt die Dateien. Die Wiederherstellung soll mindestens einmal im Jahr und nach jeder größeren Änderung am Aufbau geübt werden; die durchgespielte Übung wird im Sicherheitsnachweis dokumentiert.

## 8. Dateispeicher

Entscheidung: Fotos und Dokumente liegen in einem Docker-Volume auf dem Server (`uploads`), getrennt je Mandant, und nicht in einem S3-Speicher. Begründung: ein Dienstleister weniger, die Dateien werden nur von der App gelesen, und das Backup sichert sie zusammen mit der Datenbank, sodass beide zum selben Zeitpunkt passen.

- Das Volume ist von außen nicht erreichbar. Dateien werden nur über Routen der App ausgeliefert, die Mandant und Rechte prüfen.
- Beim Hochladen wird der Typ am Dateiinhalt geprüft (Fotos: JPEG, PNG, WebP bis 10 MB; Dokumente: PDF und Bilder bis 30 MB). Dateinamen auf der Platte sind zufällig.
- Eine Virenprüfung hochgeladener Dateien gibt es nicht (offener Punkt im Sicherheitsnachweis).
- Wächst der Speicherbedarf, kann ein Hetzner-Volume eingehängt oder später auf S3 in Deutschland umgestellt werden; die Stelle dafür ist `src/lib/dateispeicher.ts`.

## 9. E-Mail-Empfang (Import-Adresse)

Die App nimmt Mails über einen Webhook an. Vorgesehen ist Mailgun in der Region EU; Auswahl, Einrichtung (MX, Route, Signaturschlüssel) und Prüfschritte stehen in `docs/betrieb/mail-eingang-anbieter.md`. Kurzfassung:

1. Eigene Subdomain nur für den Import, z. B. `eingang.example.de`, mit MX-Eintrag auf den Dienst.
2. Vertrag und AVV mit dem Dienst abschließen und in `docs/datenschutz/dienstleister.md` eintragen.
3. `EINGANG_MAIL_DOMAIN` und `EINGANG_MAIL_SIGNATURSCHLUESSEL` in `deploy/.env` setzen; im Dienst als Ziel `https://app.example.de/api/eingang/mail/mime` eintragen. Optional `MAX_MAIL_MB` (Standard 40).
4. Testmail von einer bekannten und einer unbekannten Adresse schicken: die erste erscheint im Tagesbericht, die zweite in der Quarantäne.

Der Empfang ist aus, solange weder `EINGANG_MAIL_SIGNATURSCHLUESSEL` noch `EINGANG_MAIL_SCHLUESSEL` (Rohmail eines eigenen Mailservers an `/api/eingang/mail` mit `Authorization: Bearer …`) gesetzt ist. Die App selbst prüft Signatur, Alter und Einmaligkeit des Aufrufs, Absender (bekannt, vertrauter Weiterleiter oder Quarantäne), Größe und Dateityp.

## 10. Team-Postfach und Hintergrunddienst

Der Dienst `worker` gleicht eingerichtete Team-Postfächer einmal am Tag nur lesend ab, verschickt den Tagesbericht und löscht alte, nicht übernommene Einspieldateien. Er braucht `ZUGANGSDATEN_SCHLUESSEL` (`openssl rand -hex 32`, auch für die App) und Zugang nach außen zum Postfach-Server. Einrichtung, Berechtigungen und die Sicherung des Gelesen-Status: `docs/betrieb/team-postfach.md`.

## 11. Aktualisieren

```bash
cd /opt/immo && git pull
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec backup /usr/local/bin/backup.sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up --build -d
```

Datenbank-Migrationen laufen beim Start automatisch (Dienst `migrate`). Vor jeder Aktualisierung ein Backup auslösen.

## Prüfliste vor den ersten echten Daten

- [ ] Server in Deutschland, AVV mit Hetzner abgeschlossen
- [ ] `deploy/server-haerten.sh` gelaufen, SSH nur mit Schlüssel, `ufw status` zeigt nur 22, 80, 443
- [ ] `https://<adresse>` zeigt ein gültiges Zertifikat, `http://` leitet um
- [ ] Sicherheits-Kopfzeilen vorhanden (Befehl oben)
- [ ] Port 5432 und 3000 von außen nicht erreichbar (`nmap <server>` von einem anderen Rechner)
- [ ] Anmeldung mit `admin@demo.local` wird abgewiesen
- [ ] 5 falsche Passwörter sperren das eigene Konto für 15 Minuten, der Versuch steht im Anmeldeprotokoll
- [ ] Backup läuft, Datei liegt auch am zweiten Ort
- [ ] Wiederherstellung einmal in eine Testdatenbank durchgespielt
- [ ] `BACKUP_PASSWORT` im Passwortmanager
- [ ] KI: AVV geprüft und `KI_AVV_BESTAETIGT=ja` gesetzt, oder Schlüssel leer gelassen
- [ ] Sicherheitsnachweis (Phase 80) gelesen, offene Punkte bewertet
