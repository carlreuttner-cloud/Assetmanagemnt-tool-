# HV-Berichte aus dem Mail-Postfach (vorbereitet, nicht angeschlossen)

Stand 02.12.2026. Die Auslese von HV-Berichten ist fertig; der automatische Abruf aus einem Postfach ist nur vorbereitet.

## Was es schon gibt

- `pruefeEingangAufHvBericht(kontext, eingangId, t)` in `src/lib/daten/hv-konten.ts`: prüft einen Posteingang-Eintrag zuerst ohne KI auf typische Stichworte (`istVermutlichHvBericht`), liest ihn nur dann aus und speichert den geprüften Vorschlag als `HvBerichtAuslese` (Stichtag, Kontostand, Mietrückstände, Kautionen, Überweisungen, Leerstands-Status, je Wert Seite und Zitat). Das Haus wird über die IBAN des HV-Kontos, sonst über Objekt bzw. Adresse erkannt.
- Der Vorschlag erscheint auf der Seite des Posteingang-Eintrags (und am Haus) zur Bestätigung. Übernommen wird nur, was angekreuzt und mit „Ausgewählte Werte übernehmen“ bestätigt wird (`uebernehmeHvBericht`).
- Heute löst ein Benutzer die Auslese per Knopf „Als HV-Bericht auslesen“ im Posteingang aus.

## Anschließen (später)

1. Im Mail-Eingang (`src/lib/mail-eingang.ts`, nach dem Anlegen des `Eingang` je PDF-Anhang und nach Freigabe aus der Quarantäne) `pruefeEingangAufHvBericht` aufrufen, z. B. als Hintergrundaufgabe.
2. Nichts automatisch übernehmen: Der Vorschlag bleibt offen, bis ein Mitarbeiter bestätigt.
3. Nichts wird verschickt; der Abruf liest nur.
4. KI-Kosten begrenzen: nur Anhänge prüfen, bei denen die Stichwortprüfung anschlägt.
