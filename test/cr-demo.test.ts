import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { erzeugeCrDemo, verteile } from "../prisma/testdaten/cr-demo";

const d = erzeugeCrDemo();
const portfolio = (p: "P1" | "P2") => {
  const gs = d.gesellschaften.filter((g) => g.portfolio === p);
  const keys = new Set(gs.map((g) => g.schluessel));
  return { gs, hs: d.haeuser.filter((h) => keys.has(h.gesellschaft)) };
};

describe("Demo-Mandant CR Demo Immobilien", () => {
  it("ist reproduzierbar", () => {
    expect(JSON.stringify(erzeugeCrDemo())).toBe(JSON.stringify(d));
  });

  it("hat die gewünschte Struktur je Portfolio", () => {
    const p1 = portfolio("P1");
    const p2 = portfolio("P2");
    expect(p1.gs).toHaveLength(7);
    expect(p2.gs).toHaveLength(38);
    for (const g of p1.gs) expect(d.haeuser.filter((h) => h.gesellschaft === g.schluessel).length).toBeGreaterThanOrEqual(1);
    for (const g of p1.gs) expect(d.haeuser.filter((h) => h.gesellschaft === g.schluessel).length).toBeLessThanOrEqual(4);
    const anzahl = (n: number) => p2.gs.filter((g) => d.haeuser.filter((h) => h.gesellschaft === g.schluessel).length === n).length;
    expect([anzahl(1), anzahl(2), anzahl(3)]).toEqual([27, 8, 3]);
    for (const h of p1.hs) expect(h.marktwert.greaterThanOrEqualTo(5_000_000) && h.marktwert.lessThanOrEqualTo(12_000_000)).toBe(true);
    const ausreisser = p2.hs.filter((h) => h.marktwert.greaterThan(5_000_000));
    expect(ausreisser).toHaveLength(2);
    for (const h of p2.hs.filter((x) => !ausreisser.includes(x))) expect(h.marktwert.greaterThanOrEqualTo(2_000_000)).toBe(true);
  });

  it("hat 1.200 Einheiten mit 3 % Gewerbe, 20 % Stellplätzen und einigen Prozent Leerstand", () => {
    const e = d.haeuser.flatMap((h) => h.einheiten);
    expect(e).toHaveLength(1200);
    expect(e.filter((x) => x.art === "GEWERBE")).toHaveLength(36);
    expect(e.filter((x) => x.art === "STELLPLATZ")).toHaveLength(240);
    const leer = e.filter((x) => !x.vertraege.some((v) => v.ende === null)).length / e.length;
    expect(leer).toBeGreaterThan(0.02);
    expect(leer).toBeLessThan(0.07);
    // leere Einheiten haben eine erwartete Miete, vermietete genau einen laufenden Vertrag
    for (const x of e) expect(x.vertraege.filter((v) => v.ende === null).length === 0 ? !!x.erwarteteMiete : x.erwarteteMiete === null).toBe(true);
  });

  it("hat die gewünschten Kreditstrukturen", () => {
    const jeHaus = new Map<string, number>();
    for (const k of d.kredite) for (const h of k.haeuser) jeHaus.set(h.haus, (jeHaus.get(h.haus) ?? 0) + 1);
    expect(d.haeuser.every((h) => (jeHaus.get(h.schluessel) ?? 0) >= 1)).toBe(true);
    const mehrere = d.kredite.filter((k) => k.haeuser.length > 1);
    expect(mehrere).toHaveLength(1);
    expect(mehrere[0].haeuser).toHaveLength(3);
    expect(mehrere[0].haeuser.reduce((s, h) => s.plus(h.anteilProzent), dezimal(0)).toFixed(2)).toBe("100.00");
    const p1 = new Set(portfolio("P1").hs.map((h) => h.schluessel));
    const zwei = [...jeHaus.entries()].filter(([, n]) => n === 2).map(([h]) => h);
    expect(zwei.filter((h) => p1.has(h)).length).toBeGreaterThan(0);
    expect(zwei.filter((h) => !p1.has(h)).length).toBeGreaterThan(0);
    // Restschuld laut Saldenbestätigung liegt unter dem Ursprungsbetrag
    for (const k of d.kredite) for (const s of k.salden) expect(s.betrag.lessThan(k.ursprungsbetrag)).toBe(true);
  });

  it("Beteiligungen summieren sich je Gesellschaft auf 100 %, CR GmbH ist überall mit 2,5 bis 10 % dabei", () => {
    for (const g of d.gesellschaften) {
      const b = d.beteiligungen.filter((x) => x.gesellschaft === g.schluessel);
      expect(b.reduce((s, x) => s.plus(x.prozent), dezimal(0)).toFixed(2)).toBe("100.00");
      const cr = b.find((x) => x.investor === "I-CR")!;
      expect(cr.prozent.greaterThanOrEqualTo("2.5") && cr.prozent.lessThanOrEqualTo(10)).toBe(true);
      expect(b.length).toBeLessThanOrEqual(6);
      expect(new Set(b.map((x) => x.investor)).size).toBe(b.length);
    }
    for (const g of portfolio("P1").gs) expect(d.beteiligungen.filter((x) => x.gesellschaft === g.schluessel).map((x) => x.investor).sort()).toEqual(["I-CR", "I-NORDLICHT"]);
    const haupt = portfolio("P2").gs.filter((g) => d.beteiligungen.some((x) => x.gesellschaft === g.schluessel && x.investor === "I-ALBERS"));
    expect(haupt).toHaveLength(19);
    expect(new Set(d.investoren.map((i) => i.art))).toEqual(new Set(["PERSON", "STIFTUNG", "UNTERNEHMEN"]));
  });

  it("verteilt ganzzahlig nach Gewichten", () => {
    expect(verteile(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(verteile(5, [0, 2, 3])).toEqual([0, 2, 3]);
  });
});
