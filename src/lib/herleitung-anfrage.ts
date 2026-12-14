import "server-only";
import { cookies, headers } from "next/headers";
import { HERLEITUNG_COOKIE, HERLEITUNG_KOPFZEILE, setzeHerleitungenSpaeter } from "./herleitung-modus";

/**
 * Am Anfang einer Seite mit sehr vielen Herleitungen aufrufen: Die Seite gibt dann nur Platzhalter aus,
 * außer der Browser fordert sie mit allen Herleitungen an (Kopfzeile beim Aufklappen; Cookie als
 * Rückfall, wenn sich eine Herleitung nicht zuordnen ließ).
 */
export async function herleitungenBeimAufklappen() {
  if ((await headers()).get(HERLEITUNG_KOPFZEILE) === "1") return;
  if ((await cookies()).get(HERLEITUNG_COOKIE)?.value === "1") return;
  setzeHerleitungenSpaeter();
}
