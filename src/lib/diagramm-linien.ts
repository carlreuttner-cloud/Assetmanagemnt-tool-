/**
 * Reine Hilfen für Liniendiagramme mit vielen Linien (ohne React, auch für PDF und Tests):
 * Vorauswahl der wichtigsten Linien, Beschriftungen am Linienende ohne Überlappung,
 * Reihenfolge im Fadenkreuz-Tooltip und Symbole je Linie.
 */
import type { LinienSymbol } from "./farben";

/** Ab so vielen Linien werden nur die wichtigsten vorne gezeigt, der Rest dünn grau im Hintergrund. */
export const MAX_VORNE = 6;
/** So viele Linien sind bei vielen Linien vorausgewählt (nach letztem Wert). */
export const VORAUSWAHL = 5;

/**
 * Vorausgewählte Gruppen: alle, solange es höchstens `MAX_VORNE` sind; sonst die `VORAUSWAHL` mit dem
 * höchsten letzten bekannten Wert (Gruppen ohne Wert zuletzt, bei Gleichstand die ursprüngliche Reihenfolge).
 */
export function vorauswahl(gruppen: Array<{ gruppe: string; letzter: number | null }>): string[] {
  if (gruppen.length <= MAX_VORNE) return gruppen.map((g) => g.gruppe);
  return gruppen
    .map((g, i) => ({ ...g, i }))
    .sort((a, b) => (a.letzter === null ? 1 : 0) - (b.letzter === null ? 1 : 0) || (b.letzter ?? 0) - (a.letzter ?? 0) || a.i - b.i)
    .slice(0, VORAUSWAHL)
    .map((g) => g.gruppe);
}

/**
 * Beschriftungen am rechten Linienende senkrecht auseinanderschieben: Reihenfolge bleibt wie die
 * Lage der Linienenden, Mindestabstand `abstand`, alles innerhalb von `oben`…`unten` (Bildschirm-y).
 */
export function beschriftungenVerteilen<T extends { y: number }>(eintraege: T[], oben: number, unten: number, abstand: number): Array<T & { yText: number }> {
  const sortiert = [...eintraege].sort((a, b) => a.y - b.y).map((e) => ({ ...e, yText: Math.min(unten, Math.max(oben, e.y)) }));
  // Von oben nach unten: jeder mindestens `abstand` unter dem vorigen
  for (let i = 1; i < sortiert.length; i++) sortiert[i].yText = Math.max(sortiert[i].yText, sortiert[i - 1].yText + abstand);
  // Unten überstehende nach oben zurückschieben
  const ueber = sortiert.length ? sortiert[sortiert.length - 1].yText - unten : 0;
  if (ueber > 0) {
    sortiert[sortiert.length - 1].yText = unten;
    for (let i = sortiert.length - 2; i >= 0; i--) sortiert[i].yText = Math.min(sortiert[i].yText, sortiert[i + 1].yText - abstand);
  }
  return sortiert;
}

/** Tooltip-Reihenfolge: nach Wert absteigend, „unbekannt“ (null) immer am Ende, sonst stabil. */
export function nachWertAbsteigend<T extends { wert: number | null }>(zeilen: T[]): T[] {
  return zeilen
    .map((z, i) => ({ z, i }))
    .sort((a, b) => (a.z.wert === null ? 1 : 0) - (b.z.wert === null ? 1 : 0) || (b.z.wert ?? 0) - (a.z.wert ?? 0) || a.i - b.i)
    .map((x) => x.z);
}

/** Nächster x-Wert (Datum) zur Bildschirmposition. */
export function naechsterX(xs: Array<{ x: string; px: number }>, mx: number): string | null {
  let bester: { x: string; d: number } | null = null;
  for (const e of xs) {
    const d = Math.abs(e.px - mx);
    if (!bester || d < bester.d) bester = { x: e.x, d };
  }
  return bester?.x ?? null;
}

/** SVG-Pfad eines Symbols um (cx, cy) mit Radius r (y nach unten wie im Browser). */
export function symbolPfad(symbol: LinienSymbol, cx: number, cy: number, r: number): string {
  const p = (pts: Array<[number, number]>) => `M${pts.map(([x, y]) => `${(cx + x).toFixed(2)},${(cy + y).toFixed(2)}`).join("L")}Z`;
  const w = r * 0.35;
  switch (symbol) {
    case "kreis":
      return `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
    case "quadrat":
      return p([[-r * 0.85, -r * 0.85], [r * 0.85, -r * 0.85], [r * 0.85, r * 0.85], [-r * 0.85, r * 0.85]]);
    case "dreieck":
      return p([[0, -r * 1.1], [r, r * 0.8], [-r, r * 0.8]]);
    case "dreieckUnten":
      return p([[0, r * 1.1], [r, -r * 0.8], [-r, -r * 0.8]]);
    case "raute":
      return p([[0, -r * 1.15], [r * 1.05, 0], [0, r * 1.15], [-r * 1.05, 0]]);
    case "plus":
      return p([[-w, -r], [w, -r], [w, -w], [r, -w], [r, w], [w, w], [w, r], [-w, r], [-w, w], [-r, w], [-r, -w], [-w, -w]]);
    case "kreuz": {
      const d = Math.SQRT1_2;
      const pts: Array<[number, number]> = [[-w, -r], [w, -r], [w, -w], [r, -w], [r, w], [w, w], [w, r], [-w, r], [-w, w], [-r, w], [-r, -w], [-w, -w]];
      return p(pts.map(([x, y]) => [(x - y) * d, (x + y) * d]));
    }
    case "fuenfeck":
      return p(Array.from({ length: 5 }, (_, i) => [r * 1.05 * Math.sin((i * 2 * Math.PI) / 5), -r * 1.05 * Math.cos((i * 2 * Math.PI) / 5)] as [number, number]));
  }
}
