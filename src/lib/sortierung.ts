/**
 * Sortieren in allen Tabellen (Grundregel 2). Reine Funktionen, im Browser und in Tests nutzbar.
 *
 * - Zahlen und Datumswerte: 1. Klick absteigend (größte zuerst), 2. Klick aufsteigend.
 * - Text: 1. Klick A–Z, 2. Klick Z–A. 3. Klick: ursprüngliche Reihenfolge.
 * - „Unbekannt“ (leer, „–“, „unbekannt“) steht immer am Ende, in beiden Richtungen.
 *
 * Zahlen werden als Decimal verglichen (keine Gleitkommazahlen), Beträge werden hier nur geordnet, nie gerechnet.
 */
import Decimal from "decimal.js";

export type Richtung = "ab" | "auf";
export type SortZustand = { spalte: number; richtung: Richtung } | null;
export type SpaltenArt = "zahl" | "datum" | "text";

export type Zellwert =
  | { art: "unbekannt" }
  | { art: "zahl"; wert: Decimal; text: string }
  | { art: "datum"; wert: string; text: string }
  | { art: "text"; text: string };

const UNBEKANNT = /^(|[–—-]|\?|unbekannt|k\. ?a\.|n\/a|keine angabe)$/i;
/** Einheiten hinter einer Zahl, damit „2. OG links“ nicht als Zahl gilt. */
const EINHEIT =
  /^\s*(€|eur|t€|tsd\.? ?€|mio\.? ?€?|%|pp|prozentpunkte|m²|m2|qm|x|×|jahre?|j\.|monate?|mon\.|tage?|stk\.?|stück|kwh(\/\(?m²\s?a\)?)?|€\/m²|\/ ?m²)?\s*(\(.*\))?\s*$/i;
const ZAHL = /^\s*([+\-−–]?)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/;
const DATUM = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/;
const MONAT_JAHR = /^\s*(\d{1,2})\/(\d{4})(?!\d)/;

/** Liest einen angezeigten Zellentext (deutsche Schreibweise) als Sortierwert. */
export function leseZellwert(roh: string, optionen: { sortwert?: string | null; unbekannt?: boolean } = {}): Zellwert {
  if (optionen.unbekannt) return { art: "unbekannt" };
  const sw = optionen.sortwert?.trim();
  if (sw !== undefined && sw !== null && sw !== "") {
    if (/^-?\d+(\.\d+)?$/.test(sw)) return { art: "zahl", wert: new Decimal(sw), text: sw };
    if (/^\d{4}-\d{2}-\d{2}/.test(sw)) return { art: "datum", wert: sw.slice(0, 10), text: sw };
    return { art: "text", text: sw };
  }
  if (sw === "") return { art: "unbekannt" };
  const text = roh.replace(/\s+/g, " ").trim();
  if (UNBEKANNT.test(text)) return { art: "unbekannt" };

  const d = DATUM.exec(text);
  if (d) {
    const iso = `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    return { art: "datum", wert: iso, text };
  }
  const mj = MONAT_JAHR.exec(text);
  if (mj && EINHEIT.test(text.slice(mj[0].length))) return { art: "datum", wert: `${mj[2]}-${mj[1].padStart(2, "0")}-01`, text };

  const z = ZAHL.exec(text);
  if (z && EINHEIT.test(text.slice(z[0].length))) {
    const vorzeichen = z[1] && z[1] !== "+" ? "-" : "";
    const ganz = z[2].replace(/\./g, "");
    const wert = new Decimal(`${vorzeichen}${ganz}${z[3] ? `.${z[3]}` : ""}`);
    return { art: "zahl", wert, text };
  }
  return { art: "text", text };
}

/** Art einer Spalte: Zahl oder Datum nur, wenn alle bekannten Werte es sind; sonst Text. */
export function spaltenArt(werte: Zellwert[]): SpaltenArt {
  const bekannt = werte.filter((w) => w.art !== "unbekannt");
  if (bekannt.length === 0) return "text";
  if (bekannt.every((w) => w.art === "zahl")) return "zahl";
  if (bekannt.every((w) => w.art === "datum")) return "datum";
  return "text";
}

/** Nächster Zustand nach einem Klick auf die Überschrift der Spalte. */
export function naechsterZustand(aktuell: SortZustand, spalte: number, art: SpaltenArt): SortZustand {
  const erste: Richtung = art === "text" ? "auf" : "ab";
  const zweite: Richtung = erste === "ab" ? "auf" : "ab";
  if (!aktuell || aktuell.spalte !== spalte) return { spalte, richtung: erste };
  if (aktuell.richtung === erste) return { spalte, richtung: zweite };
  return null;
}

const textVergleich = (a: string, b: string) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" });

function vergleiche(a: Zellwert, b: Zellwert, art: SpaltenArt): number {
  if (art === "zahl" && a.art === "zahl" && b.art === "zahl") return a.wert.comparedTo(b.wert);
  if (art === "datum" && a.art === "datum" && b.art === "datum") return a.wert < b.wert ? -1 : a.wert > b.wert ? 1 : 0;
  const ta = a.art === "unbekannt" ? "" : a.text;
  const tb = b.art === "unbekannt" ? "" : b.text;
  return textVergleich(ta, tb);
}

/**
 * Neue Reihenfolge (Indizes der Zeilen). Ohne Zustand die ursprüngliche Reihenfolge.
 * Stabil: gleiche Werte behalten ihre ursprüngliche Reihenfolge. Unbekannte Werte immer am Ende.
 */
export function sortiere(werte: Zellwert[], zustand: { richtung: Richtung } | null, art: SpaltenArt): number[] {
  const indizes = werte.map((_, i) => i);
  if (!zustand) return indizes;
  const faktor = zustand.richtung === "ab" ? -1 : 1;
  return indizes.sort((i, j) => {
    const a = werte[i];
    const b = werte[j];
    const ua = a.art === "unbekannt";
    const ub = b.art === "unbekannt";
    if (ua || ub) return ua && ub ? i - j : ua ? 1 : -1;
    return vergleiche(a, b, art) * faktor || i - j;
  });
}

/** Schlüssel, unter dem die Sortierung einer Tabelle je Ansicht gemerkt wird. */
export function sortSchluessel(pfad: string, tabelle: string): string {
  return `sortierung:${pfad}:${tabelle}`;
}

export function leseGemerkt(text: string | null): SortZustand {
  if (!text) return null;
  try {
    const w = JSON.parse(text) as { spalte?: unknown; richtung?: unknown };
    if (typeof w.spalte === "number" && Number.isInteger(w.spalte) && w.spalte >= 0 && (w.richtung === "ab" || w.richtung === "auf"))
      return { spalte: w.spalte, richtung: w.richtung };
  } catch {
    // ungültiger Eintrag: wie nicht gemerkt
  }
  return null;
}
