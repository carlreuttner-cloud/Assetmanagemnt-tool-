# Prüfprotokoll der automatischen Sicherheitsprüfungen

Erzeugt am 2026-11-30 21:25 UTC mit `npm run sicherheit:pruefen`, Stand des Codes: `4b0fdb2` (zuzüglich nicht eingecheckter Änderungen). Diese Datei wird vom Skript überschrieben.

| Prüfung | Ergebnis |
| --- | --- |
| Abhängigkeiten (npm audit) | **bestanden** |
| Geheimnisse in den Dateien des Repositorys | **bestanden** |
| Geheimnisse in der Git-Historie | **NICHT bestanden** |
| Sicherheits-Kopfzeilen der laufenden App | **nicht geprüft** |

## Abhängigkeiten (npm audit): bestanden

- 821 Pakete geprüft: kritisch 0, hoch 0, mittel 0, niedrig 0

## Geheimnisse in den Dateien des Repositorys: bestanden

- 752 Dateien geprüft

## Geheimnisse in der Git-Historie: NICHT bestanden

- 205 Commits über alle Zweige geprüft, 753 jemals angelegte Dateien
- Die Historie ist unvollständig (flacher Klon); bitte mit vollständigem Klon wiederholen.

## Sicherheits-Kopfzeilen der laufenden App: nicht geprüft

- nicht geprüft: PRUEF_URL ist nicht gesetzt

Ausgenommen ist ein bewusst eingecheckter Testwert (fester Link des Demo-Transaktionsraums aus den Testdaten, 2 Fundstellen); er gilt nur für Testdaten, die im Produktionsbetrieb nicht angelegt werden können.

Geprüft wird auf bekannte Schlüsselformate (Anthropic, AWS, GitHub, Slack, Google, private Schlüssel, JWT), Datenbank-Adressen mit Passwort, zufällig aussehende Werte in Zuweisungen an Namen wie Passwort, Secret, Token oder Schlüssel sowie Dateinamen wie `.env`, `.pem`, `.key`. Das ersetzt kein spezialisiertes Werkzeug mit größerer Mustersammlung (z. B. gitleaks), das vor dem Verkauf zusätzlich laufen sollte.
