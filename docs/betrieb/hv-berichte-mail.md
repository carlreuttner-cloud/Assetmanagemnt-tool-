# HV-Berichte und andere Unterlagen per Mail (Import-Adresse)

Stand 10.12.2026. Ersetzt den früheren Stand „vorbereitet, nicht angeschlossen“.

## So läuft es jetzt

1. Jeder Mandant hat eine Import-Adresse (Verwaltung → Einstellungen → Import-Adresse, Knopf „Adresse kopieren“). Hausverwaltung, Bank oder Steuerberater schicken ihre Unterlagen dorthin, oder ein Kollege leitet eine erhaltene Mail weiter.
2. Der Mail-Dienst reicht die Mail an die App weiter (`/api/eingang/mail/mime`, Einrichtung in `mail-eingang-anbieter.md`).
3. `verarbeiteMail` (`src/lib/daten/mail-eingang.ts`) prüft den Absender:
   - bekannter Absender oder vertrauter Weiterleiter: jeder Anhang läuft durch dieselbe Erkennung wie das Fenster „Daten einspielen“ (`spieleMailEin` in `src/lib/daten/einspielen.ts`);
   - bei einer Weiterleitung zählt der ursprüngliche Absender (aus der angehängten `.eml`/`.msg` oder dem Weiterleitungskopf im Text);
   - fremder Absender oder auffällige Echtheitsprüfung: Quarantäne im Posteingang, bis jemand freigibt. Eine Freigabe führt in die Prüfung, nie in die Automatik.
4. Je Anhang entsteht ein Vorschlag. Mit der Einstellung „Automatisch übernehmen, wenn sicher“ (Standard) wird er ohne Klick übernommen, wenn **alle** Bedingungen aus `pruefeAutomatik` (`src/lib/einspielen/automatik.ts`) erfüllt sind:
   - Art sicher erkannt und für die Automatik freigegeben (Standard: Mieterliste, Kreditbuchungen, Kontoauszug, HV-Bericht, Saldenbestätigung, Leerstandsliste);
   - Zuordnung über ein eindeutiges Merkmal (IBAN, Darlehensnummer, Objektnummer) oder eine bestätigte Regel, nicht nur über die KI;
   - Stichtag erkannt;
   - kein Konflikt, keine Löschung, keine neuen Stammdaten;
   - jeder Wert mit Beleg, alle Zeilen der Tabelle fehlerfrei gelesen;
   - Absender bekannt oder vertrauter Weiterleiter;
   - Datei noch nicht eingespielt (Prüfsumme).
   Alles andere wartet unter „Wartet auf Prüfung“; die Karte nennt die Gründe. Ältere Fassungen dürfen automatisch als „früherer Stand“ abgelegt werden.
5. Automatische Übernahmen stehen im Importprotokoll mit der Marke „automatisch“ und lassen sich dort mit einem Klick rückgängig machen.
6. Der Tagesbericht (Heute → Tagesbericht) fasst je Tag zusammen: automatisch übernommen, wartet auf Prüfung, in Quarantäne, abgelehnt. Per Mail geht er nur an ausgewählte Admins und Mitarbeiter, nie an Investoren oder Dritte.

## HV-Berichte im Besonderen

Ein HV-Bericht wird über die IBAN des HV-Kontos, sonst über Objekt bzw. Adresse dem Haus zugeordnet. Gelesen werden Stichtag, Kontostand, Mietrückstände, Kautionen, Überweisungen und Leerstands-Status, je Wert mit Seite und Zitat. Ohne Beleg bleibt der Wert „unbekannt“. Die KI liest nur; gerechnet und gespeichert wird im Code. Ohne bestätigten KI-Vertrag (`kiErlaubt()`) werden PDF-Berichte nicht gelesen und bleiben als Vorschlag zur Prüfung liegen.

## Grenzen

- Der Versand des Tagesberichts zur eingestellten Uhrzeit läuft über den Hintergrunddienst (`worker`, siehe `team-postfach.md`); zusätzlich gibt es den Knopf „Bericht jetzt per Mail senden“.
- Dieselbe Erkennung und dieselben Bedingungen gelten für Anhänge aus dem Team-Postfach.
- Die Kostenbremse (Höchstzahl KI-Aufrufe je Lauf und Tag) gilt auch hier; darüber bleiben Anhänge als „wartet“ liegen.
- Links in Mails werden nicht abgerufen.
