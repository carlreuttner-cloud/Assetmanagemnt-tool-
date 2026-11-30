/**
 * Seitenweise Ausgabe großer Listen (100 Einträge je Seite) mit Sortierung auf dem Server.
 *
 * Filter und Summen rechnen die Seiten weiter über die ganze Auswahl; an den Browser geht nur die
 * aktuelle Seite. Damit die Sortierung per Spaltenklick (Grundregel 2) über alle Seiten gilt, sortiert
 * der Server: Jede Spalte bekommt einen Sortwert wie `data-sortwert` (Zahl „1234.56“, Datum
 * „JJJJ-MM-TT“, Text; null oder "" = unbekannt, immer am Ende). Die Reihenfolge der Spalten muss der
 * Reihenfolge der Überschriften entsprechen (`null` = nicht sortierbar).
 *
 * URL-Parameter: `seite` (ab 1) und `sortierung` („Spalte-Richtung“, z. B. „3-ab“).
 */
import { leseZellwert, sortiere, spaltenArt, type Richtung, type SortZustand } from "@/lib/sortierung";

export const PRO_SEITE = 100;

type Suche = Record<string, string | string[] | undefined>;

export type Sortwert = string | null;
export type Spalten<T> = Array<((zeile: T) => Sortwert) | null>;

export interface Seite<T> {
  zeilen: T[];
  /** aktuelle Seite (ab 1) */
  seite: number;
  seiten: number;
  gesamt: number;
  /** Nummer des ersten und letzten Eintrags der Seite (ab 1; 0 bei leerer Liste) */
  von: number;
  bis: number;
  sortierung: SortZustand;
}

const ein = (w: string | string[] | undefined) => (typeof w === "string" ? w : undefined);

export function leseSortierung(text: string | undefined): SortZustand {
  const m = /^(\d{1,2})-(ab|auf)$/.exec(text ?? "");
  return m ? { spalte: Number(m[1]), richtung: m[2] as Richtung } : null;
}

export function sortierungText(z: SortZustand): string | undefined {
  return z ? `${z.spalte}-${z.richtung}` : undefined;
}

/** Sortiert (falls gewünscht) und schneidet die Seite aus der ganzen Liste. */
export function seitenweise<T>(liste: T[], sp: Suche, spalten: Spalten<T> = [], proSeite = PRO_SEITE): Seite<T> {
  let sortierung = leseSortierung(ein(sp.sortierung));
  const schluessel = sortierung ? spalten[sortierung.spalte] : null;
  if (!schluessel) sortierung = null;
  let zeilen = liste;
  if (sortierung && schluessel) {
    const werte = liste.map((z) => leseZellwert("", { sortwert: schluessel(z) ?? "" }));
    zeilen = sortiere(werte, sortierung, spaltenArt(werte)).map((i) => liste[i]);
  }
  const gesamt = zeilen.length;
  const seiten = Math.max(1, Math.ceil(gesamt / proSeite));
  const gewuenscht = Number.parseInt(ein(sp.seite) ?? "1", 10);
  const seite = Number.isFinite(gewuenscht) ? Math.min(Math.max(1, gewuenscht), seiten) : 1;
  const start = (seite - 1) * proSeite;
  const ausschnitt = zeilen.slice(start, start + proSeite);
  return { zeilen: ausschnitt, seite, seiten, gesamt, von: gesamt === 0 ? 0 : start + 1, bis: start + ausschnitt.length, sortierung };
}

/** Seitenzahlen für die Navigation: erste, letzte und die Nachbarn der aktuellen Seite; null = Lücke („…“). */
export function seitenNummern(seite: number, seiten: number): Array<number | null> {
  const nummern = new Set([1, seiten, seite - 2, seite - 1, seite, seite + 1, seite + 2].filter((n) => n >= 1 && n <= seiten));
  const sortiert = [...nummern].sort((a, b) => a - b);
  const ergebnis: Array<number | null> = [];
  sortiert.forEach((n, i) => {
    if (i > 0 && n - sortiert[i - 1] > 1) ergebnis.push(null);
    ergebnis.push(n);
  });
  return ergebnis;
}

/** Link auf eine Seite unter Beibehaltung aller übrigen Parameter (Filter, Sortierung). */
export function seitenLink(pfad: string, sp: Suche, seite: number): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (k === "seite") continue;
    if (typeof v === "string" && v !== "") p.set(k, v);
    else if (Array.isArray(v)) for (const x of v) p.append(k, x);
  }
  if (seite > 1) p.set("seite", String(seite));
  const text = p.toString();
  return text ? `${pfad}?${text}` : pfad;
}

/** Sortwert-Hilfen: Beträge/Zahlen als Text mit Punkt, unbekannt als null. */
export const zahlWert = (w: { toFixed(): string } | number | null | undefined): Sortwert =>
  w === null || w === undefined ? null : typeof w === "number" ? String(w) : w.toFixed();
