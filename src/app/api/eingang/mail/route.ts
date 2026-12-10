import { timingSafeEqual } from "node:crypto";
import { verarbeiteMail, type MailVerarbeitung } from "@/lib/daten/mail-eingang";
import { maxMailMb } from "@/lib/mail-eingang";
import { TokenSpeicher, pruefeMailgunSignatur } from "@/lib/mail-webhook";

/**
 * Webhook für den Mail-Eingang (Import-Adresse). Zwei Wege, beide nur mit Geheimnis aus der Umgebung:
 *
 * 1. Mail-Dienst Mailgun (Region EU), Route „forward“ auf diese Adresse mit „?format=mime“: Formularfelder
 *    `body-mime` (Rohmail), `recipient`, `sender` sowie `timestamp`, `token`, `signature`. Die Signatur wird mit
 *    EINGANG_MAIL_SIGNATURSCHLUESSEL geprüft (HMAC-SHA256), dazu Zeitfenster und einmalige Verwendung des Tokens.
 * 2. Eigener Mailserver: Rohmail als message/rfc822 mit „Authorization: Bearer EINGANG_MAIL_SCHLUESSEL“,
 *    Umschlag in „X-Envelope-To“ (kommagetrennt) und „X-Envelope-From“.
 *
 * Ohne gesetztes Geheimnis ist der jeweilige Weg abgeschaltet. Größenbegrenzung: MAX_MAIL_MB (Standard 40).
 * Die Route ist bewusst ohne Anmeldung erreichbar (Ausnahme in test/zugriff-abdeckung.test.ts begründet).
 */
const tokens = new TokenSpeicher();

const antwort = (r: MailVerarbeitung) =>
  // Unbekannte Adresse: 404, damit der Dienst die Mail zurückweisen kann.
  Response.json(r, { status: r.ergebnis === "UNBEKANNTE_ADRESSE" ? 404 : r.ergebnis === "ZU_GROSS" ? 413 : r.ergebnis === "UNLESBAR" ? 400 : 200 });

/** Mailgun stellt bei jedem Fehler außer 406 stundenlang erneut zu. Endgültige Ablehnungen (unbekannte Adresse, zu groß, unlesbar) deshalb als 406. */
const endgueltig = (r: { ergebnis: string }) => Response.json(r, { status: 406 });

export async function POST(anfrage: Request) {
  const grenze = maxMailMb() * 1024 * 1024;
  // Formularfelder brauchen etwas mehr Platz als die Rohmail selbst
  if (Number(anfrage.headers.get("content-length") ?? 0) > grenze * 1.4 + 100_000) return Response.json({ ergebnis: "ZU_GROSS" }, { status: 413 });
  const typ = (anfrage.headers.get("content-type") ?? "").toLowerCase();

  if (typ.startsWith("application/x-www-form-urlencoded") || typ.startsWith("multipart/form-data")) {
    const schluessel = process.env.EINGANG_MAIL_SIGNATURSCHLUESSEL;
    if (!schluessel) return Response.json({ fehler: "deaktiviert" }, { status: 503 });
    let fd: FormData;
    try {
      fd = await anfrage.formData();
    } catch {
      return Response.json({ ergebnis: "UNLESBAR" }, { status: 400 });
    }
    const feld = (name: string) => (typeof fd.get(name) === "string" ? (fd.get(name) as string) : null);
    const jetzt = Math.floor(Date.now() / 1000);
    const token = feld("token");
    const pruefung = pruefeMailgunSignatur({ timestamp: feld("timestamp"), token, signature: feld("signature") }, schluessel, jetzt);
    if (pruefung !== "ok" || !tokens.verbrauche(token!, jetzt)) return Response.json({ fehler: "nicht berechtigt" }, { status: 401 });
    const mime = feld("body-mime");
    if (!mime) return endgueltig({ ergebnis: "UNLESBAR" });
    const roh = Buffer.from(mime, "utf8");
    if (roh.length > grenze) return endgueltig({ ergebnis: "ZU_GROSS" });
    const an = (feld("recipient") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const r = await verarbeiteMail(roh, { an, von: feld("sender") });
    return r.ergebnis === "UNBEKANNTE_ADRESSE" || r.ergebnis === "ZU_GROSS" || r.ergebnis === "UNLESBAR" ? endgueltig(r) : antwort(r);
  }

  const schluessel = process.env.EINGANG_MAIL_SCHLUESSEL;
  if (!schluessel) return Response.json({ fehler: "deaktiviert" }, { status: 503 });
  const gegeben = Buffer.from((anfrage.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const erwartet = Buffer.from(schluessel);
  if (gegeben.length !== erwartet.length || !timingSafeEqual(gegeben, erwartet)) return Response.json({ fehler: "nicht berechtigt" }, { status: 401 });
  const roh = Buffer.from(await anfrage.arrayBuffer());
  if (roh.length > grenze) return Response.json({ ergebnis: "ZU_GROSS" }, { status: 413 });
  const an = (anfrage.headers.get("x-envelope-to") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return antwort(await verarbeiteMail(roh, { an, von: anfrage.headers.get("x-envelope-from") }));
}
