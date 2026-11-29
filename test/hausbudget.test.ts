import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { abweichung, hausergebnis, planAusSumme, summiereBudgets, type BudgetWerte } from "@/lib/hausbudget";

const leer: BudgetWerte = { umsatzerloese: null, sonstigeErtraege: null, materialaufwand: null, personalaufwand: null, sonstigeAufwendungen: null, abschreibungen: null, zinsaufwendungen: null, investitionen: null };
const voll = (miete: number): BudgetWerte => ({ ...leer, umsatzerloese: dezimal(miete), sonstigeErtraege: dezimal(0), materialaufwand: dezimal(20000), personalaufwand: dezimal(0), sonstigeAufwendungen: dezimal(5000), abschreibungen: dezimal(30000), zinsaufwendungen: dezimal(25000) });

describe("Hausbudget", () => {
  it("summiert je Posten und zählt fehlende Häuser", () => {
    const s = summiereBudgets(["a", "b", "c"], [{ hausId: "a", ...voll(100000) }, { hausId: "b", ...voll(150000), investitionen: dezimal(40000) }]);
    expect(s.umsatzerloese).toEqual({ wert: dezimal(250000), bekannt: 2, fehlend: 1 });
    expect(s.investitionen.bekannt).toBe(1);
    expect(summiereBudgets(["a"], []).umsatzerloese.wert).toBeNull();
  });

  it("übernimmt in den Gesellschaftsplan nur vollständige Posten", () => {
    const s = summiereBudgets(["a", "b"], [{ hausId: "a", ...voll(100000) }, { hausId: "b", ...voll(150000), materialaufwand: null }]);
    const p = planAusSumme(s);
    expect(p.werte.umsatzerloese?.toFixed(0)).toBe("250000");
    expect(p.werte.materialaufwand).toBeNull();
    expect(p.unvollstaendig).toEqual(["materialaufwand"]);
  });

  it("Hausergebnis nur bei vollständigen Posten, Abweichung Ist − Plan", () => {
    expect(hausergebnis(voll(100000))?.toFixed(0)).toBe("20000");
    expect(hausergebnis({ ...voll(100000), abschreibungen: null })).toBeNull();
    expect(abweichung(dezimal(40000), dezimal(50000))).toEqual({ betrag: dezimal(10000), prozent: dezimal(25) });
    expect(abweichung(dezimal(40000), null)).toBeNull();
  });
});
