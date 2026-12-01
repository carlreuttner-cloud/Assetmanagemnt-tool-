/**
 * Seitenweise Ausgabe großer Listen (100 Einträge je Seite) mit Sortierung auf dem Server.
 *
 * Filter und Summen rechnen die Seiten weiter über die ganze Auswahl; an den Browser geht nur die
 * aktuelle Seite. Damit die Sortierung per Spaltenklick (Grundregel 2) über alle Seiten gilt, sortiert
 * der Server: Jede Spalte bekommt einen Sortwert wie `data-sortwert` (Zahl „1234.56“, Datum
 * „JJJJ-MM-TT“, Text; null oder "" = unbekannt, immer am Ende). Die Reihenfolge der Spalten muss der
 * Reihenfolge der Überschriften entsprechen (`null` = nicht sortierbar).
 *
 * URL-Parameter: `seite` (ab 1) und `sortierung` („Spalte-Richtung“, z. B. „3-ab“). Stehen mehrere
 * seitenweise Listen auf einer Seite, bekommt jede ein eigenes Präfix (z. B. „inv“ → `invseite`,
 * `invsortierung`), damit Blättern und Sortieren der einen Liste die andere nicht verändert.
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
  /** Namen der URL-Parameter dieser Liste */
  parameter: Parameter;
}

export interface Parameter {
  seite: string;
  sortierung: string;
}

export const parameterNamen = (praefix = ""): Parameter => ({ seite: `${praefix}seite`, sortierung: `${praefix}sortierung` });

const ein = (w: string | string[] | undefined) => (typeof w === "string" ? w : undefined);

export function leseSortierung(text: string | undefined): SortZustand {
  const m = /^(\d{1,2})-(ab|auf)$/.exec(text ?? "");
  return m ? { spalte: Number(m[1]), richtung: m[2] as Richtung } : null;
}

/** Sortiert (falls gewünscht) und schneidet die Seite aus der ganzen Liste. */
export function seitenweise<T>(liste: T[], sp: Suche, spalten: Spalten<T> = [], proSeite = PRO_SEITE, praefix = ""): Seite<T> {
  const parameter = parameterNamen(praefix);
  let sortierung = leseSortierung(ein(sp[parameter.sortierung]));
  const schluessel = sortierung ? spalten[sortierung.spalte] : null;
  if (!schluessel) sortierung = null;
  const zeilen = sortiereNach(liste, sortierung, spalten);
  const gesamt = zeilen.length;
  const seiten = Math.max(1, Math.ceil(gesamt / proSeite));
  const gewuenscht = Number.parseInt(ein(sp[parameter.seite]) ?? "1", 10);
  const seite = Number.isFinite(gewuenscht) ? Math.min(Math.max(1, gewuenscht), seiten) : 1;
  const start = (seite - 1) * proSeite;
  const ausschnitt = zeilen.slice(start, start + proSeite);
  return { zeilen: ausschnitt, seite, seiten, gesamt, von: gesamt === 0 ? 0 : start + 1, bis: start + ausschnitt.length, sortierung, parameter };
}

/**
 * Seitenweise Ausgabe von Gruppen (Zeile mit Unterzeilen, z. B. Gesellschaft mit ihren Gesellschaftern):
 * Je Seite höchstens `proSeite` Zeilen, eine Gruppe wird aber nie geteilt (eine einzelne zu große Gruppe
 * steht allein auf ihrer Seite). `von`, `bis` und `gesamt` zählen Zeilen, nicht Gruppen.
 */
export function seitenweiseGruppen<T>(
  gruppen: T[],
  sp: Suche,
  spalten: Spalten<T>,
  zeilenJeGruppe: (g: T) => number,
  proSeite = PRO_SEITE,
  praefix = "",
): Seite<T> {
  const parameter = parameterNamen(praefix);
  let sortierung = leseSortierung(ein(sp[parameter.sortierung]));
  if (!sortierung || !spalten[sortierung.spalte]) sortierung = null;
  const sortiert = sortiereNach(gruppen, sortierung, spalten);
  const seitenListe: Array<{ start: number; zeilen: T[]; anzahl: number }> = [];
  let zaehler = 0;
  for (const g of sortiert) {
    const n = Math.max(1, zeilenJeGruppe(g));
    const letzte = seitenListe.at(-1);
    if (letzte && letzte.anzahl + n <= proSeite) {
      letzte.zeilen.push(g);
      letzte.anzahl += n;
    } else seitenListe.push({ start: zaehler, zeilen: [g], anzahl: n });
    zaehler += n;
  }
  const seiten = Math.max(1, seitenListe.length);
  const gewuenscht = Number.parseInt(ein(sp[parameter.seite]) ?? "1", 10);
  const seite = Number.isFinite(gewuenscht) ? Math.min(Math.max(1, gewuenscht), seiten) : 1;
  const aktuell = seitenListe[seite - 1];
  return {
    zeilen: aktuell?.zeilen ?? [],
    seite,
    seiten,
    gesamt: zaehler,
    von: aktuell ? aktuell.start + 1 : 0,
    bis: aktuell ? aktuell.start + aktuell.anzahl : 0,
    sortierung,
    parameter,
  };
}

/** Sortiert eine Liste nach dem Sortierzustand (z. B. Unterzeilen einer Gruppe wie ihre Gruppe); ohne Zustand unverändert. */
export function sortiereNach<T>(liste: T[], sortierung: SortZustand, spalten: Spalten<T>): T[] {
  const schluessel = sortierung ? spalten[sortierung.spalte] : null;
  if (!sortierung || !schluessel) return liste;
  const werte = liste.map((z) => leseZellwert("", { sortwert: schluessel(z) ?? "" }));
  return sortiere(werte, sortierung, spaltenArt(werte)).map((i) => liste[i]);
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
export function seitenLink(pfad: string, sp: Suche, seite: number, parameter = "seite"): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (k === parameter) continue;
    if (typeof v === "string" && v !== "") p.set(k, v);
    else if (Array.isArray(v)) for (const x of v) p.append(k, x);
  }
  if (seite > 1) p.set(parameter, String(seite));
  const text = p.toString();
  return text ? `${pfad}?${text}` : pfad;
}

/** Sortwert-Hilfen: Beträge/Zahlen als Text mit Punkt, unbekannt als null. */
export const zahlWert = (w: { toFixed(): string } | number | null | undefined): Sortwert =>
  w === null || w === undefined ? null : typeof w === "number" ? String(w) : w.toFixed();
