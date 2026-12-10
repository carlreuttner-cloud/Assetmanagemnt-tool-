import { PostfachFehler } from "./typen";

/**
 * Einziger Weg ins Netz für Microsoft Graph und Gmail. Es gibt genau zwei Arten von Aufrufen:
 *  - `lies`: immer GET, nur an die fest hinterlegten Lese-Adressen. Eine andere Methode lässt sich nicht angeben.
 *  - `holeZugriffstoken`: POST ausschließlich an die Anmelde-Adressen der Anbieter (Token holen, ändert kein Postfach).
 */
const LESE_ADRESSEN = ["https://graph.microsoft.com/v1.0/", "https://gmail.googleapis.com/gmail/v1/"];
const ANMELDE_ADRESSEN = ["https://login.microsoftonline.com/", "https://oauth2.googleapis.com/token"];

export type Abruf = typeof fetch;

function fehlerAus(status: number): PostfachFehler {
  return new PostfachFehler(status === 401 ? "anmeldung" : status === 403 ? "berechtigung" : "antwort", `HTTP ${status}`);
}

export async function lies(abruf: Abruf, url: string, token: string, kopf: Record<string, string> = {}): Promise<Response> {
  if (!LESE_ADRESSEN.some((a) => url.startsWith(a))) throw new PostfachFehler("nurLesen", "Adresse nicht erlaubt");
  let antwort: Response;
  try {
    antwort = await abruf(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, ...kopf }, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new PostfachFehler("verbindung");
  }
  if (!antwort.ok) throw fehlerAus(antwort.status);
  return antwort;
}

export async function liesJson<T>(abruf: Abruf, url: string, token: string, kopf: Record<string, string> = {}): Promise<T> {
  return (await (await lies(abruf, url, token, kopf)).json()) as T;
}

export async function holeZugriffstoken(abruf: Abruf, url: string, felder: Record<string, string>): Promise<string> {
  if (!ANMELDE_ADRESSEN.some((a) => url.startsWith(a))) throw new PostfachFehler("nurLesen", "Adresse nicht erlaubt");
  let antwort: Response;
  try {
    antwort = await abruf(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(felder).toString(), signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new PostfachFehler("verbindung");
  }
  if (!antwort.ok) throw new PostfachFehler("anmeldung", `HTTP ${antwort.status}`);
  const token = ((await antwort.json()) as { access_token?: string }).access_token;
  if (!token) throw new PostfachFehler("anmeldung");
  return token;
}
