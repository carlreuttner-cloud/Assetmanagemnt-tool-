# Dienstleister und Auftragsverarbeitung, Entwurf

**Entwurf, keine Rechtsberatung.** Stand 30.11.2026. Bisher ist kein Dienstleister beauftragt; die App läuft nur lokal. Die Tabelle zeigt, welche Dienstleister der Produktionsbetrieb voraussichtlich braucht und wofür ein Auftragsverarbeitungsvertrag (AVV, Art. 28 DSGVO) nötig ist. Angaben zu den Angeboten der Dienstleister sind vor Vertragsschluss an den Originalunterlagen zu prüfen.

## Notwendig für den Betrieb

| Dienstleister | Zweck | Daten | Ort | AVV | Stand |
| --- | --- | --- | --- | --- | --- |
| Hoster des Servers (vorgesehen: Hetzner Online GmbH) | Betrieb von App, Datenbank und Dateiablage | alle | Deutschland | **nötig** | offen: Server bestellen, AVV im Kundenkonto abschließen |
| Speicher für den zweiten Backup-Ort (vorgesehen: Object Storage desselben oder eines zweiten Hosters, anderer Standort) | verschlüsselte Backups | alle, nur verschlüsselt (Schlüssel bleibt beim Betreiber) | Deutschland | **nötig** | offen |
| Domain- und DNS-Anbieter | Adresse der App | keine Inhaltsdaten | offen | nicht nötig | offen |
| Let's Encrypt (ISRG, USA) | TLS-Zertifikat | nur Domainname | USA | nicht nötig (keine personenbezogenen Daten der Betroffenen) | automatisch über Caddy |

## Nur bei Nutzung der jeweiligen Funktion

| Dienstleister | Funktion | Daten | Ort | AVV | Stand |
| --- | --- | --- | --- | --- | --- |
| Anthropic | KI-Funktionen | je Funktion, siehe `avv-anthropic.md`; auch Texte hochgeladener Dokumente | USA (Drittland) | **nötig**, zusätzlich Grundlage für die Drittlandübermittlung | offen; technisch gesperrt bis `KI_AVV_BESTAETIGT=ja` |
| Mailgun (Sinch), Region EU, als Mail-Dienst für den E-Mail-Empfang | Import-Adressen | eingehende Mails mit Anhängen (Absender, Betreff, Text, Dateien); die App speichert die Rohmail nicht | EU (Domain in der EU-Region anlegen) | **nötig** (DPA von Sinch/Mailgun) | technisch angebunden, Vertrag und AVV **offen**; Funktion bis zum Setzen des Signaturschlüssels aus. Begründung der Wahl und Alternativen: `docs/betrieb/mail-eingang-anbieter.md` |
| Microsoft 365, Google Workspace oder der eigene Mail-Anbieter | Team-Postfach (Tagesabgleich, nur lesend) | Die App ruft Mails mit Anhang aus dem eigenen Postfach des Betreibers ab; an den Anbieter gehen dabei keine neuen Daten | je nach Vertrag des Betreibers | über den bestehenden Vertrag des Betreibers mit seinem Mail-Anbieter | optional; Berechtigung nur Lesen (`Mail.Read`, `gmail.readonly`) |
| Microsoft (Entra ID) oder Google | Anmeldung über Firmenkonto | Name, E-Mail-Adresse, Anmeldezeit | je nach Vertrag des Betreibers | über den bestehenden Vertrag des Betreibers mit dem Anbieter | optional |
| Statistisches Bundesamt (GENESIS-Online) | Verbraucherpreisindex für Indexmieten | keine personenbezogenen Daten (nur Abruf öffentlicher Zahlen) | Deutschland | nicht nötig | optional |

## Kein Dienstleister im Sinne der Auftragsverarbeitung

- **Öffentliche Marktdatenquellen** (Gutachterausschüsse, Mietspiegel, Bundesbank): Die Marktrecherche sendet nur Ort und Stadtteil an die KI-Websuche. Bezahlte Marktdatenanbieter werden in der App nur als Liste geführt und nicht angebunden.
- **GitHub** (Quellcode): enthält keine Daten von Mietern, Gesellschaftern oder Kunden und keine Geheimnisse (geprüft, siehe `docs/sicherheit/pruefprotokoll.md`).

## Wenn die App an andere Firmen verkauft wird

Dann ist der Anbieter der App selbst Auftragsverarbeiter seiner Kunden, und die Dienstleister oben werden zu Unterauftragnehmern. Dafür fehlen noch: ein eigener AVV für Kunden, eine Liste der Unterauftragnehmer mit Änderungsmitteilung, ein Verfahren für Betroffenenanfragen und Datenpannen sowie die Entscheidung, ob jeder Kunde eine eigene Installation bekommt oder alle Kunden eine gemeinsame nutzen (die Mandantentrennung ist für beides gebaut).
