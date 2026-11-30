# Backup und Wiederherstellung: durchgespielte Übung

**Datum:** 30.11.2026 · **Durchgeführt von:** Claude (KI-Assistent) im Auftrag, in der Entwicklungsumgebung · **Daten:** ausschließlich Testdaten (drei Demo-Mandanten)

## Ergebnis

Backup und Wiederherstellung funktionieren mit den Skripten `deploy/backup/backup.sh` und `deploy/backup/wiederherstellen.sh`. Die wiederhergestellte Datenbank und die wiederhergestellten Dateien stimmen mit dem Original überein, und die App läuft auf dem wiederhergestellten Stand.

**Grenze der Übung:** Sie lief in der Entwicklungsumgebung direkt mit den Skripten, nicht im Docker-Aufbau auf einem Server und ohne zweiten Speicherort. Auf dem Server muss sie einmal wiederholt werden (Schritte in `docs/betrieb/server-einrichten.md`, Abschnitt 7), bevor echte Daten eingegeben werden.

## Umgebung

PostgreSQL 16.15, GnuPG 2.4.4, Datenbank `immo` mit 99 Tabellen und 138.644 Zeilen, Dateiablage mit 2.969 Dateien (13 MB).

## Ablauf und Beobachtungen

| Nr. | Schritt | Erwartet | Beobachtet |
| --- | --- | --- | --- |
| 1 | Backup auslösen (`backup.sh`) | eine verschlüsselte Datei | `immo-20261130-191609.tar.gpg`, 8,2 MB, Dauer 1,3 s; Dateirechte nur für den Besitzer |
| 2 | Datei untersuchen (`file`) | kein Klartext | „PGP symmetric key encrypted data – AES with 256-bit key“ |
| 3 | Wiederherstellung ohne Bestätigung | Abbruch | „Abgebrochen: Die Datenbank … würde überschrieben. Zum Bestätigen WIEDERHERSTELLEN=ja setzen.“ |
| 4 | Wiederherstellung mit falschem Passwort | Abbruch, Datenbank unverändert | Abbruch. Die Meldung war zunächst unverständlich („This does not look like a tar archive“); das Skript wurde daraufhin verbessert und meldet jetzt „Entschlüsselung fehlgeschlagen. Stimmt BACKUP_PASSWORT? Die Datenbank wurde nicht verändert.“ |
| 5 | Wiederherstellung in eine leere Datenbank `immo_uebung` und einen leeren Ordner | Prüfsummen stimmen, Daten zurück | Prüfsummen „OK“ für Datenbank und Dateien, Dauer 2,1 s |
| 6 | Zeilenzahl jeder Tabelle vergleichen | gleich | alle 99 Tabellen gleich (138.644 Zeilen) |
| 7 | Inhalt ausgewählter Tabellen vergleichen (Prüfsumme über alle Zeilen: Kredit, Kreditbuchung, Mietverhältnis, Änderungsprotokoll) | gleich | gleich |
| 8 | Dateien vergleichen (SHA-256 je Datei) | gleich | alle 2.969 Dateien gleich |
| 9 | App mit der wiederhergestellten Datenbank starten | läuft | `/api/gesund` meldet „ok“, Anmeldung als Administrator funktioniert, die Häuserliste zeigt 15 Häuser |
| 10 | Übungsdatenbank und Übungsdateien löschen | entfernt | entfernt |

Schritt 5 bis 9 wurden nach der Verbesserung des Skripts (Schritt 4) mit einem neuen Backup wiederholt, mit demselben Ergebnis.

Nicht geprüft: die Auslieferung einer einzelnen wiederhergestellten Datei über die App (die Dateien selbst sind bitgleich), die Kopie an einen zweiten Ort (rclone), der Zeitplan im Backup-Container und das Löschen nach Ablauf der Aufbewahrungsfrist.

## Kennwerte

- **Dauer** bei dieser Datenmenge: Backup rund 1 Sekunde, Wiederherstellung rund 2 Sekunden. Mit echten Dokumenten wächst das vor allem mit der Dateimenge.
- **Höchster Datenverlust** im Schadensfall: bis zu 24 Stunden (ein Backup je Nacht). Wem das nicht reicht, der muss den Zeitplan verdichten.
- **Aufbewahrung:** 30 Tage (einstellbar).

## Was daraus folgt

1. Auf dem Server wiederholen, mit zweitem Speicherort, und hier eintragen.
2. Das Backup-Passwort getrennt vom Server aufbewahren; ohne es sind alle Backups wertlos.
3. Die Übung mindestens jährlich und nach größeren Änderungen am Aufbau wiederholen.
4. Offen: automatische Meldung, wenn ein Backup ausfällt (bisher nur Protokoll des Containers und die Datei `letztes-backup.txt`).

| Wiederholung am | durch | Umgebung | Ergebnis |
| --- | --- | --- | --- |
| offen | offen | Server | offen |
