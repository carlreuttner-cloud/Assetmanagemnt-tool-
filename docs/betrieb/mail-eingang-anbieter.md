# Mail-Dienst für die Import-Adresse

Stand 10.12.2026. Die App empfängt selbst keine Mails. Ein Mail-Dienst nimmt sie an und reicht jede Mail per HTTPS an die App weiter (Webhook). Dieses Blatt begründet die Wahl und beschreibt die Einrichtung.

## Wahl: Mailgun, Region EU

| Dienst | Verarbeitung | Rohmail (MIME) | Absicherung des Webhooks | Ergebnis |
| --- | --- | --- | --- | --- |
| **Mailgun (Sinch), Region EU** | Domain wird fest in der EU-Region angelegt, Mails und Protokolle bleiben dort | ja, Route mit `forward()` auf eine Adresse, die auf `mime` endet | Signatur je Aufruf (HMAC-SHA256 über Zeitstempel und Token mit dem „HTTP webhook signing key“) | **gewählt** |
| Brevo (Frankreich) | EU | nein, nur aufbereitetes JSON; Anhänge müssen einzeln nachgeladen werden | fester Schlüssel in der Adresse | Ausweichlösung; bräuchte einen eigenen Adapter |
| Postmark | nur USA | ja | Basic Auth | abgelehnt (keine EU-Verarbeitung) |

Gründe für Mailgun EU: Verarbeitung in der EU, die unveränderte Rohmail (damit weitergeleitete Mails mit angehängter `.eml`/`.msg` und alle Anhänge so ankommen, wie sie geschickt wurden) und eine Signatur je Aufruf statt nur eines festen Kennworts.

**Vor dem ersten echten Einsatz (Aufgabe des Betreibers):** Vertrag und Auftragsverarbeitungsvertrag (DPA) mit Sinch/Mailgun abschließen, Unterauftragnehmer und Speicherort prüfen und in `docs/datenschutz/dienstleister.md` eintragen. Preise und Vertragsbedingungen ändern sich; vor Abschluss auf der Seite des Anbieters prüfen. Solange kein Signaturschlüssel gesetzt ist, ist der Empfang aus.

## Einrichtung

1. Eigene Subdomain nur für den Import, z. B. `eingang.example.de`. In Mailgun als Domain in der **Region EU** anlegen (die Region lässt sich später nicht ändern) und die angezeigten MX-Einträge (`mxa.eu.mailgun.org`, `mxb.eu.mailgun.org`) sowie SPF/DKIM beim DNS-Anbieter setzen.
2. In Mailgun unter „Receiving“ eine Route anlegen:
   - Ausdruck: `match_recipient(".*@eingang.example.de")`
   - Aktion: `forward("https://app.example.de/api/eingang/mail/mime")` und `stop()`
   - Die Adresse muss auf `mime` enden, sonst schickt Mailgun die Mail zerlegt statt als Rohmail.
3. In Mailgun unter „Webhooks“ den „HTTP webhook signing key“ kopieren und in `deploy/.env` eintragen:
   - `EINGANG_MAIL_DOMAIN=eingang.example.de`
   - `EINGANG_MAIL_SIGNATURSCHLUESSEL=<signing key>`
   - optional `MAX_MAIL_MB=40` (Höchstgröße einer Mail in MB, 1 bis 100; Mailgun selbst nimmt höchstens 25 MB an)
4. App neu starten. Unter Verwaltung → Einstellungen → Import-Adresse steht jetzt die Adresse des Mandanten ohne den Hinweis „nicht eingerichtet“.
5. Prüfen: eine Mail von einem bekannten Absender mit einer Mieterliste (landet im Tagesbericht), eine von einer fremden Adresse (landet in der Quarantäne), eine Weiterleitung aus dem eigenen Postfach (zählt der ursprüngliche Absender).

## Was der Webhook prüft

- Signatur: `HMAC-SHA256(Zeitstempel + Token)` mit dem Signaturschlüssel, Vergleich in konstanter Zeit. Falsche oder fehlende Signatur: 401.
- Zeitstempel höchstens 15 Minuten alt; jedes Token wird nur einmal angenommen (Schutz vor Wiedereinspielen).
- Größe: Mails über `MAX_MAIL_MB` werden abgelehnt.
- Empfänger: Mails an unbekannte Adressen werden verworfen.
- Endgültige Ablehnungen (zu groß, unbekannte Adresse, unlesbar) beantwortet die App mit 406; nur dann stellt Mailgun nicht stundenlang erneut zu.
- Daneben bleibt der bisherige Weg für eigene Mailserver: Rohmail (`message/rfc822`) an `/api/eingang/mail` mit `Authorization: Bearer <EINGANG_MAIL_SCHLUESSEL>`.

## Was mit der Mail passiert

- Die Rohmail wird nicht gespeichert. Gespeichert werden die Protokollzeile (Absender, Betreff, Zeit, Message-ID, Ergebnis) und die Anhänge als Vorschlag; übernommene Anhänge bleiben als Dokument.
- Links in der Mail werden nicht abgerufen. Der Mailtext ist nur ein Hinweis für die Erkennung und wird nie als Anweisung behandelt.
- Bekannte Absender und vertraute Weiterleiter (Admins und Mitarbeiter des Mandanten sowie die gepflegte Liste): Anhänge laufen durch dieselbe Erkennung wie „Daten einspielen“. Fremde Absender und Mails mit auffälligem SPF/DKIM/DMARC: Quarantäne.
- Virenprüfung: Mailgun prüft eingehende Mails auf Spam; eine eigene Virenprüfung der Anhänge gibt es in der App noch nicht (siehe `docs/datenschutz/tom.md`). Ausführbare und unbekannte Dateitypen lehnt die App ab.
