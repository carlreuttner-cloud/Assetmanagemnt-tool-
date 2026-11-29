/**
 * Budget je Haus und Summe je Gesellschaft. Reine Funktionen.
 *
 * Die Summe eines Postens nennt, wie viele Häuser einen Wert haben. Fehlt ein Haus, ist die Summe
 * unvollständig; in den Plan der Gesellschaft wird ein Posten nur übernommen, wenn alle Häuser ihn
 * haben (sonst bleibt er unbekannt statt zu niedrig). Ist-Investitionen kommen aus den erfassten
 * Investitionen mit Datum im Geschäftsjahr.
 */
import { dezimal, type Decimal } from "./geld";

export const BUDGET_POSTEN = ["umsatzerloese", "sonstigeErtraege", "materialaufwand", "personalaufwand", "sonstigeAufwendungen", "abschreibungen", "zinsaufwendungen"] as const;
export type BudgetPosten = (typeof BUDGET_POSTEN)[number];
export const BUDGET_FELDER = [...BUDGET_POSTEN, "investitionen"] as const;
export type BudgetFeld = (typeof BUDGET_FELDER)[number];

export type BudgetWerte = Record<BudgetFeld, Decimal | null>;

/** Datenbankzeile (Decimal-Felder) als Budgetwerte */
export function alsWerte(b: Record<BudgetFeld, { toFixed(): string } | null>): BudgetWerte {
  return Object.fromEntries(BUDGET_FELDER.map((x) => [x, b[x] === null ? null : dezimal(b[x])])) as BudgetWerte;
}

export interface PostenSumme {
  /** Summe der bekannten Werte; null, wenn kein Haus einen Wert hat */
  wert: Decimal | null;
  bekannt: number;
  fehlend: number;
}

/** Summe je Feld über alle Häuser der Gesellschaft; Häuser ohne Budget zählen bei jedem Feld als fehlend. */
export function summiereBudgets(hausIds: string[], budgets: Array<{ hausId: string } & BudgetWerte>): Record<BudgetFeld, PostenSumme> {
  const jeHaus = new Map(budgets.map((b) => [b.hausId, b]));
  const ergebnis = {} as Record<BudgetFeld, PostenSumme>;
  for (const feld of BUDGET_FELDER) {
    let wert: Decimal | null = null;
    let bekannt = 0;
    let fehlend = 0;
    for (const id of hausIds) {
      const w = jeHaus.get(id)?.[feld] ?? null;
      if (w === null) fehlend++;
      else {
        bekannt++;
        wert = (wert ?? dezimal(0)).plus(w);
      }
    }
    ergebnis[feld] = { wert, bekannt, fehlend };
  }
  return ergebnis;
}

/** Werte für den Plan der Gesellschaft: nur vollständige Posten, alle anderen null. */
export function planAusSumme(summe: Record<BudgetFeld, PostenSumme>): { werte: Record<BudgetPosten, Decimal | null>; unvollstaendig: BudgetPosten[] } {
  const werte = {} as Record<BudgetPosten, Decimal | null>;
  const unvollstaendig: BudgetPosten[] = [];
  for (const p of BUDGET_POSTEN) {
    const s = summe[p];
    werte[p] = s.fehlend === 0 ? s.wert : null;
    if (s.fehlend > 0 && s.bekannt > 0) unvollstaendig.push(p);
  }
  return { werte, unvollstaendig };
}

/** Ergebnis vor Steuern eines Hausbudgets (Erträge − Aufwand); null, wenn ein Posten fehlt. */
export function hausergebnis(b: BudgetWerte): Decimal | null {
  if (BUDGET_POSTEN.some((p) => b[p] === null)) return null;
  return b.umsatzerloese!
    .plus(b.sonstigeErtraege!)
    .minus(b.materialaufwand!)
    .minus(b.personalaufwand!)
    .minus(b.sonstigeAufwendungen!)
    .minus(b.abschreibungen!)
    .minus(b.zinsaufwendungen!);
}

/** Abweichung Ist − Plan und in Prozent des Plans; null, wenn eine Seite fehlt. */
export function abweichung(plan: Decimal | null, ist: Decimal | null): { betrag: Decimal; prozent: Decimal | null } | null {
  if (plan === null || ist === null) return null;
  const betrag = ist.minus(plan);
  return { betrag, prozent: plan.isZero() ? null : betrag.dividedBy(plan.abs()).times(100) };
}
