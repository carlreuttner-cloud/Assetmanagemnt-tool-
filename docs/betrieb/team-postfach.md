# Team-Postfach: Tagesabgleich, nur lesend

Stand 10.12.2026. Die App liest ein gemeinsames Postfach einmal am Tag und spielt Anhänge über dieselbe Erkennung ein wie die Import-Adresse. Sie verändert das Postfach nie.

## Was gelesen wird

- Alle Ordner außer Papierkorb, Spam, Entwürfe, Gesendet und Postausgang; weitere Ordner lassen sich ausnehmen.
- Mails seit dem letzten erfolgreichen Lauf (mit einem Tag Überlappung); beim ersten Lauf die letzten sieben Tage.
- Nur Mails mit Anhang. Schriftwechsel ohne Anhang wird weder protokolliert noch an die KI gegeben. Kleine eingebettete Bilder (Logos, Signaturen) zählen nicht als Anhang.
- Doppeltes wird nicht noch einmal aufgenommen: dieselbe Mail (Message-ID) und dieselbe Datei (Prüfsumme), auch wenn sie schon über die Import-Adresse kam.
- Absender: wie bei der Import-Adresse. Bekannte Absender und Kollegen (Admins, Mitarbeiter, eingetragene Weiterleiter) laufen durch die Erkennung; Anhänge fremder Absender bleiben in Quarantäne, bis jemand freigibt.
- Die Rohmail wird nicht gespeichert. Gespeichert werden Protokollzeile (Absender, Betreff, Ordner, Eingangszeit, Ergebnis) und die Anhänge als Vorschlag oder, nach Übernahme, als Dokument.

## Gelesen-Status: doppelte Sicherung

1. **Im Code gibt es keine schreibende Funktion.** Alles Lesen liegt in `src/lib/team-postfach/`. Ein Test (`test/team-postfach.test.ts`) durchsucht den Ordner und schlägt fehl, sobald dort ein schreibender IMAP-Befehl, ein Öffnen ohne Nur-Lesen, eine schreibende HTTP-Methode oder eine Schreibfunktion der Bibliothek auftaucht. Bei IMAP läuft außerdem jeder Befehl vor dem Senden durch eine Liste erlaubter Lesebefehle (`pruefeBefehl`); Ordner werden nur mit EXAMINE geöffnet, Mails nur mit BODY.PEEK abgerufen. Microsoft und Google werden nur mit GET angesprochen.
2. **Vorher-Nachher-Vergleich.** Direkt nach dem Lesen jeder Mail wird ihr Gelesen-Status mit dem Stand davor verglichen. Weicht er ab, gilt der Lauf als fehlerhaft, das Postfach wird angehalten und die Admins werden benachrichtigt (Hinweis im Tagesbericht und auf der Einrichtungsseite, per Mail, wenn der Mailversand eingerichtet ist). Ein Admin schaltet es nach Prüfung wieder ein.

Zurückgesetzt wird der Status nicht: Dafür bräuchte die App Schreibrechte, die sie bewusst nicht hat. So kann sie auch nie die Änderung eines Kollegen zurückdrehen.

Dazu kommen die Berechtigungen beim Anbieter, die Schreiben von vornherein ausschließen:

| Anbieter | Berechtigung | Hinweis |
| --- | --- | --- |
| Microsoft 365 | Anwendungsberechtigung `Mail.Read` (Microsoft Graph), nicht `Mail.ReadWrite` | Zugriff in Exchange Online per „RBAC for Applications“ auf genau dieses Postfach beschränken, sonst darf die Anwendung alle Postfächer des Verzeichnisses lesen |
| Google Workspace | Umfang `gmail.readonly` | Zustimmung mit dem Konto des Team-Postfachs |
| Anderer Anbieter | IMAP mit App-Passwort | IMAP kennt keine Nur-Lese-Anmeldung; hier schützen die beiden Sicherungen oben |

## Einrichten

1. Schlüssel für Zugangsdaten erzeugen (`openssl rand -hex 32`) und als `ZUGANGSDATEN_SCHLUESSEL` in die `.env` (lokal) bzw. `deploy/.env` eintragen, für **app** und **worker**. Zugangsdaten werden damit verschlüsselt gespeichert (AES-256-GCM), nie angezeigt und nie geloggt. Den Schlüssel getrennt von der Datenbank sichern; geht er verloren, müssen die Zugangsdaten neu eingetragen werden.
2. Dienste starten: `docker compose up --build -d` (startet auch den neuen Dienst `worker`).
3. In der App: Verwaltung → Team-Postfach (nur Admins). Anbieter wählen, Zugangsdaten eintragen, speichern. Die Schritte je Anbieter stehen auf der Seite.
4. „Verbindung testen“ liest nur die Ordnerliste und zeigt, welche Ordner abgeglichen und welche übersprungen werden.
5. „Jetzt abgleichen“ startet einen Lauf innerhalb einer Minute. Danach läuft der Abgleich täglich zur eingestellten Uhrzeit (Europe/Berlin).

## Hintergrunddienst

- Dienst `worker` (`npm run worker`, `scripts/worker.ts`), Warteschlange in PostgreSQL mit pg-boss (eigenes Schema `pgboss`, wird beim ersten Start angelegt), kein Redis.
- Je Postfach ein Lauf pro Tag; nie zwei gleichzeitig (Warteschlange je Postfach und zusätzlich eine Sperre in der Datenbank). Schlägt ein Lauf fehl, wird er nach einer Pause bis zu dreimal wiederholt. Jeder Lauf steht im Protokoll auf der Einrichtungsseite.
- Der Dienst verschickt außerdem den Tagesbericht zur eingestellten Uhrzeit (nur an ausgewählte Admins und Mitarbeiter) und löscht nachts nicht übernommene Einspieldateien, die älter als 90 Tage sind.
- Läuft der Dienst nicht, passiert nichts davon; die App selbst läuft weiter. Prüfen: `docker compose logs worker`.

## Grenzen

- Geprüft ist der Abruf mit einem Test-IMAP-Server und, für Microsoft und Google, mit nachgestellten Antworten. Mit echten Konten bei Microsoft 365 und Google Workspace ist er noch nicht gelaufen.
- Für Google gibt es noch keinen Zustimmungs-Knopf in der App; das Erneuerungs-Token muss von Hand erzeugt und eingetragen werden.
- Je Ordner werden höchstens 2.000 Mails je Lauf betrachtet.
