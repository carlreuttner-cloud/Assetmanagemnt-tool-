/**
 * Rechenbausteine der Liniendiagramme (Skala, Achsenbeschriftung), auf dem Server und im Browser nutzbar.
 * Gleiche Rechnung wie bisher im Server-Diagramm, damit die Achsen unverändert bleiben.
 */
import type { IsoDatum } from "./datum";
import { formatierer } from "./format";
import type { Decimal } from "./geld";

/** Achsenbeschriftung als Daten (Funktionen können nicht vom Server in den Browser). */
export type AchsenFormat = { art: "betragKurz" | "betragGanz" | "betrag" | "zahl" | "faktor" } | { art: "prozent"; stellen?: number };

function rundeSkala(min: Decimal, max: Decimal) {
  const spanne = max.minus(min);
  if (spanne.isZero()) return { min: min.minus(min.abs().times("0.1")), max: max.plus(max.abs().times("0.1")).plus(1) };
  return { min: min.minus(spanne.times("0.05")), max: max.plus(spanne.times("0.05")) };
}

/** y-Bereich und Rasterwerte für die gegebenen Werte (5 Linien). */
export function skala(werte: Decimal[], o: { ab0?: boolean; grenzen?: Decimal[] }): { min: Decimal; max: Decimal; ticks: Decimal[] } | null {
  if (werte.length === 0) return null;
  let yMin = werte.reduce((m, w) => (w.lessThan(m) ? w : m), werte[0]);
  let yMax = werte.reduce((m, w) => (w.greaterThan(m) ? w : m), werte[0]);
  for (const g of o.grenzen ?? []) {
    if (g.lessThan(yMin)) yMin = g;
    if (g.greaterThan(yMax)) yMax = g;
  }
  if (o.ab0 && yMin.greaterThan(0)) yMin = yMin.times(0);
  ({ min: yMin, max: yMax } = rundeSkala(yMin, yMax));
  if (o.ab0 && yMin.lessThan(0) && werte.every((w) => w.greaterThanOrEqualTo(0))) yMin = yMin.times(0);
  return { min: yMin, max: yMax, ticks: [0, 1, 2, 3, 4].map((i) => yMin.plus(yMax.minus(yMin).times(i).dividedBy(4))) };
}

/** Beschriftete x-Werte: jede n-te plus die letzte; eine zu nah an der letzten entfällt. */
export function xBeschriftungen(xs: IsoDatum[], hoechstens = 6): IsoDatum[] {
  const m = Math.max(2, hoechstens);
  return [...new Set(xs)].sort().filter((_, i, l) => {
    const n = Math.ceil(l.length / m);
    return l.length <= m || i === l.length - 1 || (i % n === 0 && l.length - 1 - i >= n / 2);
  });
}

export function formatiereAchse(achse: AchsenFormat, wert: Decimal, sprache: string, waehrung: string): string {
  const f = formatierer({ sprache, waehrung });
  if (achse.art === "prozent") return f.prozent(wert, achse.stellen ?? 2);
  if (achse.art === "zahl") return f.zahl(wert);
  if (achse.art === "faktor") return f.faktor(wert);
  return f[achse.art](wert);
}

