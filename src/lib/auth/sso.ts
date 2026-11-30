/**
 * Anmeldung über das Firmenkonto (Single Sign-on, SSO). Ein Anbieter ist nur aktiv, wenn seine
 * Zugangsdaten in der Umgebung stehen. Angemeldet werden nur Benutzer, die es in der App schon gibt
 * (gleiche E-Mail, aktiv); es wird niemand automatisch angelegt. Optional schränkt SSO_DOMAINS die
 * erlaubten E-Mail-Domains ein.
 */
export type SsoAnbieterId = "microsoft-entra-id" | "google";

export const SSO_ANBIETER: ReadonlyArray<{ id: SsoAnbieterId; name: string; variablen: string[] }> = [
  { id: "microsoft-entra-id", name: "Microsoft", variablen: ["AUTH_MICROSOFT_ENTRA_ID_ID", "AUTH_MICROSOFT_ENTRA_ID_SECRET", "AUTH_MICROSOFT_ENTRA_ID_ISSUER"] },
  { id: "google", name: "Google", variablen: ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"] },
];

type Umgebung = Record<string, string | undefined>;

/** Anbieter, deren Variablen alle gesetzt sind. */
export function konfigurierteAnbieter(env: Umgebung = process.env) {
  return SSO_ANBIETER.filter((a) => a.variablen.every((v) => !!env[v]?.trim()));
}

/** Erlaubte Domains aus SSO_DOMAINS (kommagetrennt, klein); leer = alle. */
export function erlaubteDomains(env: Umgebung = process.env): string[] {
  return (env.SSO_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export function domainErlaubt(email: string, env: Umgebung = process.env): boolean {
  const domains = erlaubteDomains(env);
  if (domains.length === 0) return true;
  const domain = email.toLowerCase().split("@")[1] ?? "";
  return domains.includes(domain);
}

/**
 * Prüft das Profil des Anbieters: E-Mail vorhanden und (bei Google) bestätigt, Domain erlaubt.
 * Liefert die E-Mail in Kleinbuchstaben oder null.
 */
export function ssoEmail(anbieter: string, profil: Record<string, unknown> | null | undefined, userEmail: string | null | undefined, env: Umgebung = process.env): string | null {
  const roh = (typeof profil?.email === "string" ? profil.email : null) ?? (typeof profil?.preferred_username === "string" ? profil.preferred_username : null) ?? userEmail ?? null;
  if (!roh || !roh.includes("@")) return null;
  if (anbieter === "google" && profil?.email_verified !== true) return null;
  const email = roh.trim().toLowerCase();
  return domainErlaubt(email, env) ? email : null;
}

/** Rückruf-Adresse, die beim Anbieter eingetragen werden muss. */
export const rueckrufPfad = (id: SsoAnbieterId) => `/api/auth/callback/${id}`;
