import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { rechneLiquiditaet } from "@/lib/liquiditaet";
import { ampelJeGesellschaft, ermittleWarnungen, type CovenantDaten } from "@/lib/warnungen";
import { AUSNAHME_INVESTOREN, CR_HEUTE, erzeugeCrDemo, PROBLEME, verteile } from "../prisma/testdaten/cr-demo";
import { erzeugeCrHistorie, rechendaten } from "../prisma/testdaten/cr-demo-historie";

const d = erzeugeCrDemo();
const h = erzeugeCrHistorie(d);
const portfolio = (p: "P1" | "P2") => {
  const gs = d.gesellschaften.filter((g) => g.portfolio === p);
  const keys = new Set(gs.map((g) => g.schluessel));
  return { gs, hs: d.haeuser.filter((x) => keys.has(x.gesellschaft)) };
};
const jahreGehalten = (kaufdatum: string) => (Date.parse(CR_HEUTE) - Date.parse(kaufdatum)) / (365.25 * 86_400_000);

describe("Demo-Mandant CR Demo Immobilien", () => {
  it("ist reproduzierbar", () => {
    // erzeugeCrHistorie ergänzt die Covenants der Kredite, daher beide Schritte vergleichen
    const neu = erzeugeCrDemo();
    const neuH = erzeugeCrHistorie(neu);
    expect(JSON.stringify(neu)).toBe(JSON.stringify(d));
    expect(JSON.stringify(neuH.kapitalbewegungen)).toBe(JSON.stringify(h.kapitalbewegungen));
    expect(neuH.dokumente.length).toBe(h.dokumente.length);
  });

  it("hat die gewünschte Struktur je Portfolio", () => {
    const p1 = portfolio("P1");
    const p2 = portfolio("P2");
    expect(p1.gs).toHaveLength(7);
    expect(p2.gs).toHaveLength(38);
    for (const g of p1.gs) {
      const n = d.haeuser.filter((x) => x.gesellschaft === g.schluessel).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
    }
    const anzahl = (n: number) => p2.gs.filter((g) => d.haeuser.filter((x) => x.gesellschaft === g.schluessel).length === n).length;
    expect([anzahl(1), anzahl(2), anzahl(3)]).toEqual([27, 8, 3]);
  });

  it("hat 1.200 Einheiten mit 3 % Gewerbe, 20 % Stellplätzen und einigen Prozent Leerstand", () => {
    const e = d.haeuser.flatMap((x) => x.einheiten);
    expect(e).toHaveLength(1200);
    expect(e.filter((x) => x.art === "GEWERBE")).toHaveLength(36);
    expect(e.filter((x) => x.art === "STELLPLATZ")).toHaveLength(240);
    // Leerstand nach Fläche (ohne Stellplätze) insgesamt 4 bis 4,5 %, verteilt auf viele Häuser
    const flaechig = e.filter((x) => x.art !== "STELLPLATZ");
    // leer = heute kein laufender Vertrag (gekündigte Verträge mit Auszug nach heute zählen noch als vermietet)
    const istLeer = (x: (typeof e)[number]) => !x.vertraege.some((v) => v.ende === null || v.ende >= CR_HEUTE);
    const flaeche = flaechig.reduce((s, x) => s.plus(x.flaeche), dezimal(0));
    const leer = flaechig.filter(istLeer).reduce((s, x) => s.plus(x.flaeche), dezimal(0));
    const quote = leer.dividedBy(flaeche).times(100).toNumber();
    expect(quote).toBeGreaterThanOrEqual(4);
    expect(quote).toBeLessThanOrEqual(4.5);
    expect(d.haeuser.filter((x) => x.einheiten.some((y) => y.art !== "STELLPLATZ" && istLeer(y))).length).toBeGreaterThan(30);
    // leere Einheiten haben eine erwartete Miete
    for (const x of e.filter(istLeer)) expect(x.erwarteteMiete).not.toBeNull();
    // vermietete Einheiten haben genau einen laufenden Vertrag
    for (const x of e) expect(x.vertraege.filter((v) => v.ende === null).length).toBeLessThanOrEqual(1);
  });

  it("Haltedauer meist 5 bis 8 Jahre, rund 5 % in den letzten 2 Jahren gekauft", () => {
    const jahre = d.haeuser.map((x) => jahreGehalten(x.kaufdatum));
    const neu = d.haeuser.filter((x) => x.neu);
    expect(neu.length).toBeGreaterThanOrEqual(3);
    expect(neu.length).toBeLessThanOrEqual(5);
    for (const x of neu) expect(jahreGehalten(x.kaufdatum)).toBeLessThan(2);
    expect(jahre.filter((j) => j >= 5 && j <= 8).length / jahre.length).toBeGreaterThan(0.7);
  });

  it("LTV meist 50 bis 70 %, Kredite passend zu Kaufpreis und Wert", () => {
    const r = rechendaten(d, h.bewertungen);
    const ltvs: number[] = [];
    for (const haus of d.haeuser) {
      const kredite = d.kredite.filter((k) => k.haeuser.some((x) => x.haus === haus.schluessel));
      const darlehen = kredite.reduce((s, k) => s.plus(k.ursprungsbetrag.times(k.haeuser.find((x) => x.haus === haus.schluessel)!.anteilProzent).dividedBy(100)), dezimal(0));
      expect(darlehen.dividedBy(haus.kaufpreis).toNumber()).toBeLessThan(0.95);
      ltvs.push(darlehen.dividedBy(haus.marktwert).toNumber());
    }
    expect(ltvs.filter((x) => x >= 0.45 && x <= 0.8).length / ltvs.length).toBeGreaterThan(0.85);
    expect(r.haeuser).toHaveLength(d.haeuser.length);
  });

  it("nur wenige kleine Lücken: Mieterlisten, Kreditverträge und Anteile immer vorhanden", () => {
    const luecken = d.haeuser.filter((x) => x.luecken.length > 0);
    // Carl 30.11.: Lücken nur bei etwa 5–10 % der Häuser
    expect(luecken.length / d.haeuser.length).toBeGreaterThanOrEqual(0.05);
    expect(luecken.length / d.haeuser.length).toBeLessThanOrEqual(0.1);
    for (const x of d.haeuser.filter((y) => y.neu)) expect(x.luecken).toEqual([]);
    for (const x of d.haeuser) {
      // Jedes Haus hat einen Verkehrswert aus einem Gutachten (Portfolio-LTV ist nie „unbekannt“);
      // beim Haus mit der Lücke „gutachten“ fehlt nur das jüngste Gutachten zum 31.12.2025.
      const stichtage = h.bewertungen.filter((b) => b.haus === x.schluessel && b.gutachten).map((b) => b.stichtag).sort();
      expect(stichtage.length).toBeGreaterThan(0);
      if (!x.neu) expect(stichtage.at(-1)).toBe(x.luecken.includes("gutachten") ? "2024-12-31" : "2025-12-31");
      // Mieterliste für jeden Monat seit dem Ankauf
      const monate = h.mieterstaende.filter((s) => s.haus === x.schluessel).length;
      const kauf = new Date(x.kaufdatum);
      expect(monate).toBe((2026 - kauf.getUTCFullYear()) * 12 + 10 - kauf.getUTCMonth() + 1);
    }
    // jede Gesellschaft hat Einlagen auf dem Kapitalkonto
    for (const g of d.gesellschaften) expect(h.kapitalbewegungen.some((b) => d.beteiligungen[b.beteiligung].gesellschaft === g.schluessel && b.art === "EINLAGE")).toBe(true);
    // Lücke Tilgungsplan: nur der neue Plan zum zweiten Kreditvertrag fehlt, der ursprüngliche ist da
    for (const x of luecken.filter((y) => y.luecken.includes("tilgungsplan"))) {
      const ks = d.kredite.filter((k) => k.haeuser.some((y) => y.haus === x.schluessel));
      expect(ks.filter((k) => k.tilgungsplan === null)).toHaveLength(1);
      expect(ks.some((k) => k.tilgungsplan !== null)).toBe(true);
    }
  });

  it("Beteiligungen: je Gesellschaft 100 %, Pool-Investoren höchstens 2 Beteiligungen mit verschiedenen Prozentsätzen", () => {
    for (const g of d.gesellschaften) {
      const b = d.beteiligungen.filter((x) => x.gesellschaft === g.schluessel);
      expect(b.reduce((s, x) => s.plus(x.prozent), dezimal(0)).toFixed(2)).toBe("100.00");
      const cr = b.find((x) => x.investor === "I-CR")!;
      expect(cr.prozent.greaterThanOrEqualTo("2.5") && cr.prozent.lessThanOrEqualTo(10)).toBe(true);
      expect(new Set(b.map((x) => x.investor)).size).toBe(b.length);
      // runde Zahlen: Vielfache von 0,5 %
      for (const x of b) expect(x.prozent.times(2).isInteger()).toBe(true);
    }
    for (const g of portfolio("P1").gs) expect(d.beteiligungen.filter((x) => x.gesellschaft === g.schluessel).map((x) => x.investor).sort()).toEqual(["I-CR", "I-NORDVELT"]);
    expect(portfolio("P2").gs.filter((g) => d.beteiligungen.some((x) => x.gesellschaft === g.schluessel && x.investor === "I-VELMAR"))).toHaveLength(19);
    const jeInvestor = new Map<string, string[]>();
    for (const b of d.beteiligungen) if (!AUSNAHME_INVESTOREN.has(b.investor)) jeInvestor.set(b.investor, [...(jeInvestor.get(b.investor) ?? []), b.prozent.toFixed(2)]);
    expect(jeInvestor.size).toBeGreaterThan(40);
    for (const prozente of jeInvestor.values()) {
      expect(prozente.length).toBeLessThanOrEqual(2);
      expect(new Set(prozente).size).toBe(prozente.length);
    }
    expect(new Set(d.investoren.map((i) => i.art))).toEqual(new Set(["PERSON", "STIFTUNG", "UNTERNEHMEN"]));
  });

  it("genau die 8 schwachen Gesellschaften (4 je Portfolio) stehen auf rot", () => {
    const r = rechendaten(d, h.bewertungen);
    const covenants: CovenantDaten[] = d.kredite.flatMap((k) =>
      k.covenants.map((c) => ({ kreditId: k.schluessel, kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: c.schwellenwert, folge: c.folge })),
    );
    const liquiditaet = d.gesellschaften.map((g) => ({
      gesellschaftId: g.schluessel,
      plan: rechneLiquiditaet({
        haeuser: r.haeuser.filter((x) => x.gesellschaftId === g.schluessel),
        kredite: r.kredite.filter((k) => k.gesellschaftId === g.schluessel),
        referenzwerte: r.referenzwerte,
        massnahmen: [],
        positionen: h.planpositionen.filter((p) => p.gesellschaft === g.schluessel).map((p, i) => ({ id: `${g.schluessel}-${i}`, art: p.art, monat: p.monat, betrag: p.betrag, bezeichnung: p.bezeichnung })),
        kontostaende: h.kontostaende.filter((k) => k.gesellschaft === g.schluessel).map((k, i) => ({ id: `${g.schluessel}-k${i}`, konto: k.konto, stichtag: k.stichtag, betrag: k.betrag, quelle: k.quelle })),
        mindestliquiditaet: h.mindestliquiditaet.get(g.schluessel) ?? null,
        heute: CR_HEUTE,
      }),
    }));
    const warnungen = ermittleWarnungen(r.haeuser, r.kredite, covenants, r.referenzwerte, CR_HEUTE, liquiditaet);
    const hausGes = new Map(r.haeuser.map((x) => [x.id, x.gesellschaftId]));
    const kreditGes = new Map(r.kredite.map((k) => [k.id, k.gesellschaftId]));
    const ampel = ampelJeGesellschaft(
      warnungen.map((w) => ({
        warnung: w,
        gesellschaftId: "gesellschaftId" in w ? w.gesellschaftId : "hausId" in w ? (hausGes.get(w.hausId) ?? null) : (kreditGes.get(w.kreditId) ?? null),
      })),
    );
    const rot = [...ampel.entries()].filter(([, a]) => a.ampel === "rot").map(([g]) => g).sort();
    const schwach = d.gesellschaften.filter((g) => g.problem).map((g) => g.schluessel).sort();
    expect(schwach).toHaveLength(8);
    expect(rot).toEqual(schwach);
    for (const p of ["P1", "P2"] as const) expect(portfolio(p).gs.filter((g) => g.problem)).toHaveLength(4);
    expect(new Set(d.gesellschaften.map((g) => g.problem).filter(Boolean))).toEqual(new Set(PROBLEME.map((p) => p.problem)));
  });

  it("verteilt ganzzahlig nach Gewichten", () => {
    expect(verteile(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(verteile(5, [0, 2, 3])).toEqual([0, 2, 3]);
  });
});
