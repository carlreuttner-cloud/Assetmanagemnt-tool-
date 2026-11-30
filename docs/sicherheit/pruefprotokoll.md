# Prüfprotokoll der automatischen Sicherheitsprüfungen

Erzeugt am 2026-11-30 19:23 UTC mit `npm run sicherheit:pruefen`, Stand des Codes: `7285a83` (zuzüglich nicht eingecheckter Änderungen). Diese Datei wird vom Skript überschrieben.

| Prüfung | Ergebnis |
| --- | --- |
| Abhängigkeiten (npm audit) | **bestanden** |
| Geheimnisse in den Dateien des Repositorys | **bestanden** |
| Geheimnisse in der Git-Historie | **bestanden** |
| Sicherheits-Kopfzeilen und Zugang ohne Anmeldung (Produktions-Build, lokal) | **bestanden** |

## Abhängigkeiten (npm audit): bestanden

- 821 Pakete geprüft: kritisch 0, hoch 0, mittel 0, niedrig 0

## Geheimnisse in den Dateien des Repositorys: bestanden

- 751 Dateien geprüft

## Geheimnisse in der Git-Historie: bestanden

- 219 Commits über alle Zweige geprüft, 742 jemals angelegte Dateien

## Sicherheits-Kopfzeilen und Zugang ohne Anmeldung (Produktions-Build, lokal): bestanden

- /login: Status 200, 6 Kopfzeilen geprüft
- /api/gesund: Status 200, 6 Kopfzeilen geprüft
- /: Status 307, 6 Kopfzeilen geprüft
- / ohne Anmeldung: Weiterleitung zur Anmeldung
- /api/v1/haeuser ohne Schlüssel: 401

Ausgenommen ist ein bewusst eingecheckter Testwert (fester Link des Demo-Transaktionsraums aus den Testdaten, 2 Fundstellen); er gilt nur für Testdaten, die im Produktionsbetrieb nicht angelegt werden können.

Geprüft wird auf bekannte Schlüsselformate (Anthropic, AWS, GitHub, Slack, Google, private Schlüssel, JWT), Datenbank-Adressen mit Passwort, zufällig aussehende Werte in Zuweisungen an Namen wie Passwort, Secret, Token oder Schlüssel sowie Dateinamen wie `.env`, `.pem`, `.key`. Das ersetzt kein spezialisiertes Werkzeug mit größerer Mustersammlung (z. B. gitleaks), das vor dem Verkauf zusätzlich laufen sollte.
