/**
 * Herleitungen (ⓘ) erst beim Aufklappen laden: Auf Seiten mit sehr vielen Werten machen die zugeklappten
 * Herleitungen den größten Teil des Seitenquelltexts aus. Ruft eine Seite `herleitungenBeimAufklappen()`
 * auf (src/lib/herleitung-anfrage.ts), gibt `MitHerleitung` in dieser Anfrage nur den Wert mit ⓘ und
 * einen Platzhalter aus. Beim ersten Aufklappen holt der Browser dieselbe Adresse noch einmal mit allen
 * Herleitungen und setzt sie ein (src/components/herleitung-steuerung.tsx).
 *
 * Der Zustand gilt je Anfrage (`cache` von React), nie über Anfragen oder Benutzer hinweg.
 */
import { cache } from "react";

/** Kopfzeile bzw. Cookie, mit denen der Browser die Seite mit allen Herleitungen anfordert. */
export const HERLEITUNG_KOPFZEILE = "x-herleitungen";
export const HERLEITUNG_COOKIE = "herleitungen_voll";

const zustand = cache(() => ({ spaeter: false, marke: "" }));

/** Für diese Anfrage nur Platzhalter ausgeben. */
export function setzeHerleitungenSpaeter() {
  const z = zustand();
  z.spaeter = true;
  // Marke je Seitenaufbau: daran erkennt der Browser, ob eine schon geladene Herleitung noch zum Stand der Seite passt
  z.marke = Math.random().toString(36).slice(2, 10);
}

/** Marke der Anfrage, wenn Herleitungen erst beim Aufklappen kommen; sonst null (vollständig ausgeben). */
export const herleitungSpaeter = (): string | null => (zustand().spaeter ? zustand().marke : null);

export type HerleitungLage = "links" | "rechts" | "ecke";

/** Klassen des aufgeklappten Kastens (Server und Browser brauchen dieselben; der Platzhalter bekommt sie erst beim Aufklappen). */
export const herleitungInhaltKlasse = (lage: HerleitungLage) =>
  `z-20 mt-1 w-72 max-w-[85vw] rounded-lg border border-slate-200 bg-white p-3 text-left text-xs font-normal normal-case tracking-normal whitespace-normal text-slate-700 shadow-lg ${
    lage === "rechts" ? "relative ml-auto" : lage === "ecke" ? "absolute right-0" : "absolute left-0"
  }`;
