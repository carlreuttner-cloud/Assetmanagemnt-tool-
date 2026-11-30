# Demo auf einem eigenen Server (Vorschlag)

**Status:** Nur Vorschlag. Es ist noch nichts bestellt oder bereitgestellt.

Ziel: Die Demo (nur Demo-Daten, keine echten Daten) läuft dauerhaft unter einer festen Adresse wie `https://demo.deine-firma.de`, mit HTTPS und einem vorgeschalteten Passwort, damit nur eingeladene Personen sie sehen.

Für schnelle Vorführungen ohne eigenen Server reicht GitHub Codespaces (siehe README, „Start im Browser ohne Installation“). Ein eigener Server lohnt sich, wenn die Demo jederzeit ohne Wartezeit erreichbar sein soll oder Interessenten sie selbst ausprobieren sollen.

## Empfehlung in einem Satz

Ein kleiner Cloud-Server bei Hetzner in Deutschland (Nürnberg oder Falkenstein), darauf der vorhandene Produktionsaufbau aus `deploy/` mit Caddy für HTTPS, ergänzt um einen Passwortschutz vor der App und einen Demo-Modus, in dem die Demo-Zugänge erlaubt sind.

## Kosten (Richtwerte, Stand Ende 2026, bitte bei Bestellung prüfen)

| Posten | Was | Kosten |
| --- | --- | --- |
| Server | Hetzner Cloud, 4 vCPU, 8 GB RAM, 80 GB SSD, Standort Deutschland (z. B. Typ CX33 oder CPX31) | ca. 7 bis 16 € je Monat |
| IPv4-Adresse | beim Server dabei, wird extra berechnet | ca. 0,50 € je Monat |
| Server-Backup von Hetzner | optional, 7 Abbilder | 20 % des Serverpreises |
| Domain | z. B. `.de` bei einem deutschen Anbieter, oder eine Subdomain einer vorhandenen Domain | 0 bis 15 € je Jahr |
| HTTPS-Zertifikat | Let's Encrypt, automatisch über Caddy | kostenlos |
| KI (optional) | Anthropic API nach Verbrauch; für die Demo meist aus lassen | nach Nutzung |
| **Summe** | ohne KI | **ca. 10 bis 20 € je Monat** |

Der Server wird stundengenau abgerechnet und kann jederzeit gelöscht werden.

## Was du selbst machen musst

Diese Schritte brauchen dein Konto, deine Zahlungsdaten oder deine Entscheidung. Alles andere kann Claude vorbereiten.

1. **Hetzner-Konto** anlegen unter <https://www.hetzner.com/cloud> (mit Ausweis- oder Zahlungsprüfung).
2. **Server bestellen:** Standort Nürnberg oder Falkenstein, Ubuntu 24.04, Größe wie oben, beim Anlegen deinen **SSH-Schlüssel** hinterlegen (Claude erklärt dir gern, wie du unter Windows einen erzeugst). Kein Root-Passwort verwenden.
3. **Firewall** in der Hetzner-Oberfläche: nur Ports 22, 80, 443 (TCP) und 443 (UDP) freigeben.
4. **Adresse festlegen:** Bei deinem Domain-Anbieter einen A-Eintrag, z. B. `demo.deine-firma.de`, auf die IP-Adresse des Servers setzen.
5. **Zugang für Claude oder dich:** Die Befehle aus `docs/betrieb/server-einrichten.md` (Abschnitte 2 bis 4) auf dem Server ausführen, oder Claude per Remote-Sitzung auf deinem Rechner damit beauftragen.
6. **Passwort für den Demo-Zugang** festlegen und an die Interessenten weitergeben (getrennt vom Link, z. B. per Telefon).
7. Optional **AVV mit Hetzner** im Kundenkonto abschließen (kostenlos). Für reine Demo-Daten nicht zwingend, für echte Daten Pflicht.

## Technischer Aufbau (was Claude dafür noch bauen würde)

Der vorhandene Produktionsaufbau (`deploy/docker-compose.prod.yml`) ist für **echte Daten** gemacht und sperrt deshalb absichtlich alle Demo-Zugänge (`PRODUKTION=1`). Für einen Demo-Server braucht es eine kleine Variante:

| Baustein | Umsetzung |
| --- | --- |
| HTTPS | Caddy wie in `deploy/Caddyfile`, Zertifikat automatisch |
| Passwortschutz vor der App | Caddy `basic_auth` mit einem gemeinsamen Benutzer und Passwort (Hash in `deploy/.env`), zusätzlich zur Anmeldung in der App. Suchmaschinen sperren (`X-Robots-Tag: noindex`). |
| Demo-Modus | eigene Datei `deploy/docker-compose.demo.yml`: wie die Produktion, aber ohne `PRODUKTION=1`, mit zufälligem `SEED_PASSWORT` und einmaligem `npm run db:seed` |
| Zurücksetzen | nächtlicher Neuaufbau der Demo-Daten (`npm run db:seed`), damit Änderungen von Besuchern verschwinden |
| Sicherheit | Härtungsskript `deploy/server-haerten.sh`, keine offenen Datenbank-Ports, automatische Sicherheitsupdates |
| E-Mail | kein echter Versand; Mails landen im Test-Postfach oder sind aus |
| KI | Schlüssel leer lassen (KI-Knöpfe zeigen einen Hinweis) oder ein eigener Schlüssel mit Ausgabenlimit in der Anthropic Console |

Aufwand für Claude: etwa eine Phase (Demo-Compose-Datei, Caddy-Passwortschutz, nächtliches Zurücksetzen, Anleitung). Bereitstellen erst nach deinem Auftrag und mit deinem Server.

## Was vorher aus der Phase Produktionsreife fertig sein muss

**Für eine Demo mit Demo-Daten** (dieser Vorschlag):

- erledigt: HTTPS-Aufbau mit Caddy, Sicherheits-Kopfzeilen, Login-Sperre nach Fehlversuchen, Härtungsskript, Startprüfung.
- noch zu bauen: Demo-Variante wie oben (ohne `PRODUKTION=1`, mit Passwortschutz davor). Ohne den vorgeschalteten Passwortschutz wären die Demo-Zugänge mit dem gemeinsamen Passwort öffentlich erreichbar.

**Bevor echte Daten auf einen Server kommen** (offene Punkte der Stufe 1 aus `docs/sicherheit/sicherheitsnachweis.md`):

1. Server bestellen, härten und die Prüfliste in `docs/betrieb/server-einrichten.md` abhaken.
2. Zweiten Backup-Ort einrichten (z. B. Hetzner Object Storage) und die Wiederherstellung auf dem Server üben.
3. AVV mit Hetzner und dem Backup-Speicher abschließen.
4. **Benutzer anlegen, Passwort ändern und zurücksetzen in der App** (fehlt noch, Entwicklung).
5. Datenschutz-Unterlagen (`docs/datenschutz/`) prüfen lassen und ausfüllen.
6. KI nur nach geprüftem Vertrag mit Anthropic einschalten.
7. Entscheidung zur Festplattenverschlüsselung.

Demo-Server und echter Server sollten **getrennte Server** sein. Auf dem Demo-Server nie echte Daten eingeben.
