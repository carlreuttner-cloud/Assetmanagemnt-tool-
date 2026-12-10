/**
 * Absicherung des Webhooks für den Mail-Eingang (Anbieter: Mailgun, Region EU; siehe docs/betrieb/mail-eingang-anbieter.md).
 * Der Anbieter schickt zu jeder Mail `timestamp`, `token` und `signature`; die Signatur ist
 * HMAC-SHA256(timestamp + token) mit dem „HTTP webhook signing key“ des Kontos, als Hex-Text.
 * Reine Funktionen (nur node:crypto), damit jeder Fall getestet ist.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATUR_TOLERANZ_SEKUNDEN = 15 * 60;

export type SignaturErgebnis = "ok" | "fehlt" | "zeit" | "signatur";

export function mailgunSignatur(schluessel: string, timestamp: string, token: string): string {
  return createHmac("sha256", schluessel).update(timestamp + token).digest("hex");
}

export function pruefeMailgunSignatur(e: { timestamp: string | null; token: string | null; signature: string | null }, schluessel: string, jetztSekunden: number, toleranz = SIGNATUR_TOLERANZ_SEKUNDEN): SignaturErgebnis {
  if (!e.timestamp || !e.token || !e.signature || !schluessel) return "fehlt";
  if (!/^\d{1,12}$/.test(e.timestamp) || e.token.length > 200) return "signatur";
  const erwartet = Buffer.from(mailgunSignatur(schluessel, e.timestamp, e.token));
  const gegeben = Buffer.from(e.signature.toLowerCase());
  if (erwartet.length !== gegeben.length || !timingSafeEqual(erwartet, gegeben)) return "signatur";
  // Erst nach gültiger Signatur: Eine alte, mitgeschnittene Zustellung wird nicht noch einmal angenommen.
  if (Math.abs(jetztSekunden - Number(e.timestamp)) > toleranz) return "zeit";
  return "ok";
}

/** Merkt sich verbrauchte Token für die Dauer der Toleranz (Schutz gegen Wiederholung derselben Zustellung). */
export class TokenSpeicher {
  private readonly gesehen = new Map<string, number>();
  constructor(private readonly dauerSekunden = SIGNATUR_TOLERANZ_SEKUNDEN * 2) {}

  /** true = Token ist neu und wird gemerkt; false = schon benutzt */
  verbrauche(token: string, jetztSekunden: number): boolean {
    for (const [t, bis] of this.gesehen) if (bis < jetztSekunden) this.gesehen.delete(t);
    if (this.gesehen.has(token)) return false;
    this.gesehen.set(token, jetztSekunden + this.dauerSekunden);
    return true;
  }
}

/** Höchstgröße einer Mail in MB: Umgebungsvariable MAX_MAIL_MB (1 bis 100), sonst 40. */
export function maxMailMb(env: Record<string, string | undefined> = process.env): number {
  const roh = env.MAX_MAIL_MB;
  const n = roh && /^\d{1,3}$/.test(roh) ? Number(roh) : NaN;
  return n >= 1 && n <= 100 ? n : 40;
}
