# Lösch- und Aufbewahrungsregeln, Entwurf

**Entwurf, keine Rechtsberatung.** Stand 30.11.2026. Die Fristen sind die üblichen gesetzlichen Ausgangswerte und müssen vom Betreiber mit Steuerberater und Datenschutzbeauftragtem bestätigt werden. Die Spalte „Technik heute“ beschreibt ehrlich, was die App kann und was nicht.

## Grundsätze

1. Personenbezogene Daten werden gelöscht, wenn der Zweck entfallen ist und keine Aufbewahrungspflicht mehr besteht (Art. 5 Abs. 1 e, Art. 17 DSGVO).
2. Solange eine Aufbewahrungspflicht läuft, werden die Daten nicht gelöscht, sondern nur noch für diesen Zweck vorgehalten.
3. **Festlegung des Auftraggebers (30.11.2026):** Verträge werden so lang wie möglich aufbewahrt, mindestens 10 Jahre, und nie automatisch gelöscht. Die App löscht deshalb fachliche Daten nie von selbst; gelöscht wird nur durch eine Person mit Schreibrecht. Für Daten ohne Aufbewahrungspflicht steht diese Festlegung in Spannung zu Grundsatz 1 und braucht eine dokumentierte Begründung oder eine regelmäßige Durchsicht (siehe „Offen“).

## Regeln je Datenart

| Datenart | Vorschlag Frist | Beginn | Grundlage | Technik heute |
| --- | --- | --- | --- | --- |
| Buchungsbelege, Kontoauszüge, Kreditbuchungen | 8 Jahre (für ältere Jahre 10; mit Steuerberater klären) | Ende des Kalenderjahres | § 147 AO, § 257 HGB | keine automatische Löschung |
| Jahresabschlüsse, Bücher, Inventare | 10 Jahre | Ende des Kalenderjahres | § 147 AO, § 257 HGB | keine automatische Löschung |
| Geschäftsbriefe, Mietverträge, Kreditverträge, Nachträge | mindestens 6 Jahre nach Vertragsende; laut Festlegung mindestens 10 Jahre | Ende des Kalenderjahres, in dem der Vertrag endet | § 147 AO, § 257 HGB; Festlegung des Auftraggebers | keine automatische Löschung |
| Mieterdaten (Name, Kontakt, Miete, Rückstand) eines beendeten Mietverhältnisses | bis alle Ansprüche erledigt sind, regelmäßig 3 Jahre (Verjährung), soweit sie nicht Teil aufbewahrungspflichtiger Unterlagen sind | Ende des Jahres der Beendigung und Abrechnung | Art. 17 DSGVO, § 195 BGB | Löschen von Hand möglich; keine Erinnerung |
| Mietinteressenten, die nicht Mieter wurden | spätestens 6 Monate nach Absage | Absage | Art. 17 DSGVO | werden in der App nicht eigens geführt |
| Daten der Gesellschafter und Investoren (Anteile, Kapitalkonten, Ausschüttungen) | 10 Jahre nach Ausscheiden | Ende des Kalenderjahres | § 147 AO, § 257 HGB | keine automatische Löschung |
| Benutzerkonten | bei Ausscheiden sofort deaktivieren, danach löschen | Ausscheiden | Art. 17 DSGVO | Deaktivieren möglich; Name bleibt in Protokollen als Text erhalten |
| Anmeldeprotokoll (E-Mail, IP-Adresse, Ergebnis) | 90 Tage | Anmeldeversuch | Art. 6 Abs. 1 f DSGVO (Sicherheit) | **automatisch** gelöscht |
| Änderungsprotokoll (alte und neue Werte) | wie die betroffenen Daten, höchstens 10 Jahre | Änderung | Nachvollziehbarkeit, § 147 AO | keine automatische Löschung; **enthält auch Werte gelöschter Datensätze** |
| Importdateien in der Vorschau-Ablage (hochgeladen, noch nicht übernommen) | 2 Tage | Hochladen | Art. 5 Abs. 1 e DSGVO (Speicherbegrenzung) | **automatisch** gelöscht (bei der nächsten Vorschau desselben Mandanten) |
| Originaldateien übernommener Importe (Dokument der Kategorie „Importdatei“) und Importprotokoll | wie die betroffenen Daten (Mieterlisten wie Mieterdaten, Kontoauszüge und DATEV-Listen wie Buchungsbelege) | Import | Nachvollziehbarkeit, § 147 AO | keine automatische Löschung; „Rückgängig“ nimmt die Daten zurück, die Originaldatei und das Protokoll bleiben |
| Eingespielte Dateien im Fenster „Daten einspielen“, die nicht übernommen wurden (offen, verworfen), samt Einspielsitzungen und Vorschlägen | 90 Tage | Einspielen | Art. 5 Abs. 1 e DSGVO (Speicherbegrenzung) | **automatisch** jede Nacht durch den Hintergrunddienst (`worker`); übernommene und abgelegte Dateien bleiben als Dokument |
| Mails an die Import-Adresse und aus dem Team-Postfach | Rohmail: gar nicht (wird nach dem Auspacken verworfen). Protokollzeile (Absender, Betreff, Zeit, Ergebnis): wie Importprotokoll. Anhänge: übernommene als Dokument nach dessen Frist, nicht übernommene wie eingespielte Dateien (90 Tage) | Eingang der Mail | Art. 5 Abs. 1 c und e DSGVO | Rohmail **automatisch** nicht gespeichert; Rest wie die Zeile darüber |
| Abgelöste Fassungen von Einzelwerten („Frühere Stände“) | wie die betroffenen Daten | Ablösung | Nachvollziehbarkeit, § 147 AO | keine automatische Löschung; „Rückgängig“ eines Imports entfernt auch seine Fassungen |
| Posteingang, Quarantäne | abgelehnte und Quarantäne-Einträge nach 90 Tagen | Eingang | Art. 17 DSGVO | Löschen von Hand |
| Upload-Links, Transaktionsräume, API-Schlüssel | laufen mit Ablaufdatum ab bzw. werden widerrufen | Ablauf | Zugriffsschutz | Ablauf **automatisch**; Einträge bleiben als Nachweis |
| KI-Anfragen und -Antworten in der App | wie die betroffenen Daten | Erstellung | Nachvollziehbarkeit der Vorschläge | keine automatische Löschung |
| Daten beim KI-Anbieter | laut Vertrag (in `avv-anthropic.md` festzuhalten) | Anfrage | Art. 28 DSGVO | außerhalb der App |
| Backups | 30 Tage | Erstellung | Art. 32 DSGVO | **automatisch** gelöscht (lokal und am zweiten Ort) |
| Server-Protokolle der Container | begrenzt auf 5 Dateien je 10 MB je Dienst | laufend | Art. 32 DSGVO | **automatisch** |

## Betroffenenrechte

| Recht | Vorgehen heute |
| --- | --- |
| Auskunft (Art. 15) | Suche nach dem Namen, Ansicht des Mieters bzw. Gesellschafters, Export der Ansicht als Excel oder PDF. Eine Sammelauskunft auf Knopfdruck gibt es nicht. |
| Berichtigung (Art. 16) | Bearbeiten-Modus, Änderung wird protokolliert |
| Löschung (Art. 17) | Löschen des Datensatzes durch einen Mitarbeiter nach Prüfung der Aufbewahrungspflichten |
| Einschränkung (Art. 18) | kein eigener Schalter; ersatzweise Datenfreigaben entziehen |
| Übertragbarkeit (Art. 20) | Export als Excel |

## Offen

1. **Gelöschte Daten bleiben an zwei Stellen erhalten:** im Änderungsprotokoll (alter Wert) und bis zu 30 Tage in den Backups. Für die Backups ist das üblich und zu dokumentieren. Für das Änderungsprotokoll fehlt eine Funktion, die personenbezogene Werte eines gelöschten Datensatzes nach Fristablauf schwärzt.
2. **Keine Fristenüberwachung:** Die App erinnert nicht an fällige Löschungen. Vorschlag: jährliche Liste „Mietverhältnisse, die seit mehr als 3 Jahren beendet sind“ und „Dokumente älter als 10 Jahre“ zur Entscheidung durch einen Menschen, weiterhin ohne automatisches Löschen.
3. **Mandant löschen:** Beim Löschen eines Mandanten werden seine Datensätze in der Datenbank mitgelöscht; dass dabei auch alle Dateien von der Platte entfernt werden, ist nicht geprüft. Vor dem Verkauf als Verfahren ausarbeiten (Export für den Kunden, Löschung, Bestätigung).
4. **Sammelauskunft** für eine betroffene Person auf Knopfdruck.
5. Bestätigung der Fristen durch Steuerberater und Datenschutzbeauftragten.
