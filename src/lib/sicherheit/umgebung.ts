/**
 * Prüfung der Umgebung beim Start (Produktionsreife). Reine Funktion. „Streng“ ist der
 * Produktionsbetrieb mit echten Daten (PRODUKTION=1, gesetzt in deploy/docker-compose.prod.yml):
 * dort verhindert jeder Fehler den Start. Lokal (Docker auf dem eigenen Rechner) verhindern nur
 * fehlende oder unveränderte Platzhalter-Geheimnisse den Start; der Rest sind Warnungen.
 */
export const PLATZHALTER = "bitte-ersetzen";

export interface UmgebungsBefund {
  fehler: string[];
  warnungen: string[];
}

export function istProduktion(env: Record<string, string | undefined> = process.env): boolean {
  return env.PRODUKTION === "1";
}

/** KI nur mit Schlüssel; im Produktionsbetrieb zusätzlich erst, wenn der AVV bestätigt ist (KI_AVV_BESTAETIGT=ja). */
export function kiErlaubt(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.ANTHROPIC_API_KEY && (!istProduktion(env) || env.KI_AVV_BESTAETIGT === "ja");
}

export function pruefeUmgebung(env: Record<string, string | undefined>): UmgebungsBefund {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const streng = istProduktion(env);
  const melde = (text: string) => (streng ? fehler : warnungen).push(text);

  const secret = env.AUTH_SECRET ?? "";
  if (!secret || secret.includes(PLATZHALTER)) fehler.push("AUTH_SECRET fehlt oder ist noch der Platzhalter. Erzeugen mit: openssl rand -base64 32");
  else if (secret.length < 32) melde("AUTH_SECRET ist kürzer als 32 Zeichen.");

  const db = env.DATABASE_URL ?? "";
  if (!db) fehler.push("DATABASE_URL fehlt.");
  else if (db.includes(PLATZHALTER)) fehler.push("Das Datenbank-Passwort in DATABASE_URL ist noch der Platzhalter.");
  else {
    const passwort = /^postgres(?:ql)?:\/\/[^:/@]+:([^@]*)@/.exec(db)?.[1] ?? "";
    if (decodeURIComponent(passwort).length < 16) melde("Das Datenbank-Passwort ist kürzer als 16 Zeichen.");
  }

  if (streng) {
    if (!/^https:\/\/[^/]+/.test(env.APP_URL ?? "")) fehler.push("APP_URL muss im Produktionsbetrieb die öffentliche https-Adresse sein.");
    if (env.SEED_PASSWORT) fehler.push("SEED_PASSWORT darf im Produktionsbetrieb nicht gesetzt sein (keine Demo-Zugänge).");
    if (env.ANTHROPIC_API_KEY && env.KI_AVV_BESTAETIGT !== "ja") warnungen.push("ANTHROPIC_API_KEY ist gesetzt, aber KI_AVV_BESTAETIGT ist nicht „ja“: Die KI-Funktionen bleiben aus, bis der Auftragsverarbeitungsvertrag bestätigt ist.");
    if (env.EINGANG_MAIL_DOMAIN && (env.EINGANG_MAIL_SCHLUESSEL ?? "").length < 32) fehler.push("EINGANG_MAIL_SCHLUESSEL muss mindestens 32 Zeichen haben, wenn der E-Mail-Eingang aktiv ist.");
  }
  return { fehler, warnungen };
}
