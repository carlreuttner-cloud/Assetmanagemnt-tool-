import { describe, expect, it } from "vitest";
import { monatsende, monatsNummer } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import type { BuchungDaten, KreditDaten, PlanZeileDaten } from "@/lib/kredit";
import {
  handlungsbedarf,
  letzterVollstaendigerMonat,
  monatAusSchluessel,
  monatSchluessel,
  monatsverlauf,
  spiegelMonat,
  spiegelZeile,
  summiereSpiegel,
} from "@/lib/kreditspiegel";
import { ermittleWarnungen, ampelJeGesellschaft } from "@/lib/warnungen";

const NOV = monatsNummer("2026-11-30");

/**
 * Plan: Restschuld 100.000 zum 31.07.2026, monatlich 250 Zins und 250 Tilgung (vereinfacht),
 * Buchungen wie Plan mit Kontostand nach Tilgung.
 */
function planZeilen(von: string, bis: string): PlanZeileDaten[] {
  const z: PlanZeileDaten[] = [];
  let rest = dezimal(100000);
  for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) {
    rest = rest.minus(250);
    z.push({ faelligAm: monatsende(m), zins: dezimal(250), tilgung: dezimal(250), rate: dezimal(500), restschuld: rest });
  }
  return z;
}
function buchungenWiePlan(plan: PlanZeileDaten[], bis: string): BuchungDaten[] {
  const b: BuchungDaten[] = [];
  for (const z of plan) {
    if (z.faelligAm > bis) break;
    b.push({ datum: z.faelligAm, art: "ZINS", betrag: z.zins, saldoNach: null });
    b.push({ datum: z.faelligAm, art: "TILGUNG", betrag: z.tilgung, saldoNach: z.restschuld });
  }
  return b;
}

const PLAN = planZeilen("2025-08-31", "2030-12-31");

function kredit(teil: Partial<KreditDaten> = {}): KreditDaten {
  return {
    id: "K1",
    gesellschaftId: "G1",
    bezeichnung: "Darlehen",
    zinsArt: "FEST",
    sollzins: dezimal(3),
    referenzzins: null,
    marge: null,
    ursprungsbetrag: dezimal(120000),
    auszahlungsdatum: "2025-07-15",
    zinsbindungBis: "2030-12-31",
    laufzeitBis: "2030-12-31",
    zahlweise: "MONATLICH",
    tilgungsart: "ANNUITAET",
    anfaenglicheTilgung: null,
    ratenbetrag: dezimal(500),
    haeuser: [],
    buchungen: buchungenWiePlan(PLAN, "2026-11-30"),
    salden: [],
    tilgungsplaene: [{ version: 1, gueltigAb: "2025-07-15", zeilen: PLAN }],
    ...teil,
  };
}

describe("Kreditspiegel: Monate", () => {
  it("nimmt als Voreinstellung den letzten vollständigen Monat", () => {
    expect(monatSchluessel(letzterVollstaendigerMonat("2026-12-01"))).toBe("2026-11");
    expect(monatSchluessel(letzterVollstaendigerMonat("2026-11-30"))).toBe("2026-11");
    expect(monatSchluessel(letzterVollstaendigerMonat("2026-11-29"))).toBe("2026-10");
    expect(monatAusSchluessel("2026-11")).toBe(NOV);
    expect(monatAusSchluessel("2026-13")).toBeNull();
    expect(monatAusSchluessel("x")).toBeNull();
  });
});

describe("Kreditspiegel: Bank gegen Plan", () => {
  it("zeigt bei planmäßiger Zahlung keine Abweichung und die Veränderung zum Vormonat", () => {
    const z = spiegelZeile(kredit(), NOV);
    expect(z.bank.zins?.toFixed(2)).toBe("250.00");
    expect(z.plan?.tilgung.toFixed(2)).toBe("250.00");
    expect(z.abweichung.zins?.toFixed(2)).toBe("0.00");
    expect(z.abweichung.restschuld?.toFixed(2)).toBe("0.00");
    expect(z.veraenderung?.toFixed(2)).toBe("-250.00");
    expect(z.markierungen).toEqual([]);
  });

  it("markiert eine Abweichung ab 1 € (Zins höher, Tilgung kleiner, Restschuld höher)", () => {
    const k = kredit();
    k.buchungen = k.buchungen.map((b) =>
      b.datum === "2026-11-30" ? (b.art === "ZINS" ? { ...b, betrag: dezimal("323.18") } : { ...b, betrag: dezimal("176.82"), saldoNach: b.saldoNach!.plus("73.18") }) : b,
    );
    const z = spiegelMonat(k, NOV);
    expect(z.abweichung.zins?.toFixed(2)).toBe("73.18");
    expect(z.abweichung.tilgung?.toFixed(2)).toBe("-73.18");
    expect(z.abweichung.restschuld?.toFixed(2)).toBe("73.18");
    expect(z.markierungen).toContain("abweichung");
    expect(handlungsbedarf(z)).toEqual(["abweichung"]);
  });

  it("wertet Cent-Rundungen nicht als Abweichung", () => {
    const k = kredit();
    k.buchungen = k.buchungen.map((b) => (b.datum === "2026-11-30" && b.art === "ZINS" ? { ...b, betrag: dezimal("250.40") } : b));
    expect(spiegelMonat(k, NOV).markierungen).not.toContain("abweichung");
  });

  it("markiert eine fehlende Buchung und zeigt den Bankwert als unbekannt statt 0", () => {
    const k = kredit();
    k.buchungen = k.buchungen.filter((b) => !(b.datum === "2026-11-30" && b.art === "TILGUNG"));
    const z = spiegelMonat(k, NOV);
    expect(z.bank.tilgung).toBeNull();
    expect(z.abweichung.tilgung).toBeNull();
    expect(z.fehlt).toEqual(["TILGUNG"]);
    expect(z.markierungen).toContain("buchungFehlt");
    // Restschuld laut Beleg stammt aus dem Vormonat: kein Vergleich mit dem Plan
    expect(z.restschuldImMonat).toBe(false);
    expect(z.abweichung.restschuld).toBeNull();
  });

  it("markiert eine Sondertilgung und rechnet sie nicht in die planmäßige Tilgung", () => {
    const k = kredit();
    const rest = PLAN.find((p) => p.faelligAm === "2026-11-30")!.restschuld;
    k.buchungen = [...k.buchungen, { datum: "2026-11-30", art: "SONDERTILGUNG", betrag: dezimal(5000), saldoNach: rest.minus(5000) }];
    const z = spiegelMonat(k, NOV);
    expect(z.bank.sondertilgung.toFixed(2)).toBe("5000.00");
    expect(z.abweichung.tilgung?.toFixed(2)).toBe("0.00");
    expect(z.abweichung.restschuld?.toFixed(2)).toBe("-5000.00");
    expect(z.markierungen).toEqual(["abweichung", "sondertilgung"]);
  });

  it("lässt die Plan-Spalten ohne Tilgungsplan unbekannt und schätzt nichts", () => {
    const z = spiegelMonat(kredit({ tilgungsplaene: [] }), NOV);
    expect(z.plan).toBeNull();
    expect(z.planLuecke).toBe("keinPlan");
    expect(z.abweichung).toEqual({ zins: null, tilgung: null, restschuld: null });
    expect(z.markierungen).toEqual(["keinPlan"]);
  });

  it("zeigt den Monatsverlauf der letzten 12 Monate mit älteren Monaten zuerst", () => {
    const v = monatsverlauf(kredit(), NOV, 12);
    expect(v).toHaveLength(12);
    expect(monatSchluessel(v[0].monat)).toBe("2025-12");
    expect(monatSchluessel(v[11].monat)).toBe("2026-11");
  });
});

describe("Kreditspiegel: Summen und Arbeitsliste", () => {
  it("zählt unbekannte Werte nicht als 0", () => {
    const k2 = kredit({ id: "K2" });
    k2.buchungen = k2.buchungen.filter((b) => !(b.datum === "2026-11-30" && b.art === "ZINS"));
    const s = summiereSpiegel([spiegelZeile(kredit(), NOV), spiegelZeile(k2, NOV)]);
    expect(s.bankZins.toFixed(2)).toBe("250.00");
    expect(s.fehlt.bankZins).toBe(1);
    expect(s.markierungen.buchungFehlt).toBe(1);
  });

  it("meldet Abweichungen als Hinweis in der Arbeitsliste, ohne die Ampel zu ändern", () => {
    const k = kredit();
    k.buchungen = k.buchungen.filter((b) => !(b.datum === "2026-11-30" && b.art === "TILGUNG"));
    const w = ermittleWarnungen([], [k], [], [], "2026-12-01");
    const ks = w.find((x) => x.art === "kreditspiegel");
    expect(ks).toMatchObject({ kreditId: "K1", monat: "2026-11-30", stufe: "mittel", fehlt: ["TILGUNG"] });
    expect(ampelJeGesellschaft(w.map((warnung) => ({ warnung, gesellschaftId: "G1" }))).get("G1")).toBeUndefined();
  });
});
