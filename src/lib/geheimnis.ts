import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Verschlüsselung von Zugangsdaten (Team-Postfach): AES-256-GCM mit einem Schlüssel aus der Umgebung
 * (`ZUGANGSDATEN_SCHLUESSEL`, 32 Byte als 64 Hex-Zeichen oder Base64). Der Schlüssel steht nie in der Datenbank.
 * Entschlüsselte Werte werden nie angezeigt und nie geloggt; Fehlertexte enthalten keine Inhalte.
 */
export class GeheimnisFehler extends Error {
  constructor(public readonly grund: "schluesselFehlt" | "schluesselFalsch" | "unlesbar") {
    super(`Zugangsdaten: ${grund}`);
  }
}

function schluessel(env: Record<string, string | undefined> = process.env): Buffer {
  const roh = (env.ZUGANGSDATEN_SCHLUESSEL ?? "").trim();
  if (!roh) throw new GeheimnisFehler("schluesselFehlt");
  const k = /^[0-9a-fA-F]{64}$/.test(roh) ? Buffer.from(roh, "hex") : Buffer.from(roh, "base64");
  if (k.length !== 32) throw new GeheimnisFehler("schluesselFalsch");
  return k;
}

export function geheimnisEingerichtet(env: Record<string, string | undefined> = process.env): boolean {
  try {
    schluessel(env);
    return true;
  } catch {
    return false;
  }
}

/** Ergebnis: „v1.<iv>.<tag>.<daten>“ (Base64url). Jeder Aufruf nimmt einen neuen Zufallswert. */
export function verschluessle(wert: unknown, env: Record<string, string | undefined> = process.env): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", schluessel(env), iv);
  const daten = Buffer.concat([c.update(JSON.stringify(wert), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), daten.toString("base64url")].join(".");
}

export function entschluessle<T>(text: string, env: Record<string, string | undefined> = process.env): T {
  const k = schluessel(env);
  const [version, iv, tag, daten] = text.split(".");
  if (version !== "v1" || !iv || !tag || !daten) throw new GeheimnisFehler("unlesbar");
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(daten, "base64url")), d.final()]).toString("utf8")) as T;
  } catch {
    throw new GeheimnisFehler("unlesbar");
  }
}
