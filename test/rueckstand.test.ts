import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import {
  aktuellerRueckstand,
  entwicklungTon,
  nachVeraenderung,
  passtFilter,
  rueckstandEntwicklung,
  rueckstandSummen,
  vergleichsMonat,
  type RueckstandPunkt,
  type RueckstandVergleich,
} from "@/lib/rueckstand";

const d = (x: string | number) => dezimal(x);
const p = (stichtag: string, betrag: string | null): RueckstandPunkt => ({ stichtag, betrag: betrag === null ? null : d(betrag), quelle: `Liste ${stichtag}` });
const VORMONAT: RueckstandVergleich = { zurueck: 1 };

function rechne(aktuell: string | null, punkte: RueckstandPunkt[], opt: { beginn?: string; ist?: string; vergleich?: RueckstandVergleich; stichtag?: string | null } = {}) {
  return rueckstandEntwicklung({
    beginn: opt.beginn ?? "2020-01-01",
    istMiete: d(opt.ist ?? "500"),
    aktuell: { betrag: aktuell === null ? null : d(aktuell), stichtag: opt.stichtag === undefined ? "2026-11-30" : opt.stichtag, quelle: "Liste 11/2026" },
    punkte,
    vergleich: opt.vergleich ?? VORMONAT,
  });
}

describe("Vergleichsmonat", () => {
  it("nimmt das Ende des Vormonats bzw. n Monate zurück oder einen festen Monat", () => {
    expect(vergleichsMonat("2026-11-30", { zurueck: 1 })).toBe("2026-10-31");
    expect(vergleichsMonat("2026-03-15", { zurueck: 1 })).toBe("2026-02-28");
    expect(vergleichsMonat("2026-11-30", { zurueck: 3 })).toBe("2026-08-31");
    expect(vergleichsMonat("2026-11-30", { zurueck: 12 })).toBe("2025-11-30");
    expect(vergleichsMonat("2026-11-30", { monat: "2026-05-01" })).toBe("2026-05-31");
  });
});

describe("Entwicklung zum Vormonat", () => {
  it("gestiegen: Veränderung in € und in Monatsmieten (÷ Ist-Miete)", () => {
    const e = rechne("1500", [p("2026-10-31", "1000"), p("2026-09-30", "500"), p("2026-08-31", "0")]);
    expect(e.entwicklung).toBe("gestiegen");
    expect(e.vergleich.betrag?.toFixed(2)).toBe("1000.00");
    expect(e.vergleich.stichtag).toBe("2026-10-31");
    expect(e.veraenderung?.toFixed(2)).toBe("500.00");
    expect(e.monatsmieten?.toFixed(1)).toBe("3.0");
    expect(e.veraenderungMonatsmieten?.toFixed(1)).toBe("1.0");
    expect(e.seit).toEqual({ monat: "2026-09-01", sicher: true });
    expect(e.dauerMonate).toBe(3);
    expect(entwicklungTon(e.entwicklung)).toBe("schlechter");
  });

  it("gesunken, unverändert", () => {
    expect(rechne("500", [p("2026-10-31", "1000")]).entwicklung).toBe("gesunken");
    expect(entwicklungTon("gesunken")).toBe("besser");
    const u = rechne("500", [p("2026-10-31", "500")]);
    expect(u.entwicklung).toBe("unveraendert");
    expect(u.veraenderung?.toFixed(2)).toBe("0.00");
  });

  it("neu im Rückstand und ausgeglichen (bleibt mit Vergleichswert sichtbar)", () => {
    const neu = rechne("500", [p("2026-10-31", "0")]);
    expect(neu.entwicklung).toBe("neu");
    expect(neu.seit).toEqual({ monat: "2026-11-01", sicher: true });
    expect(neu.dauerMonate).toBe(1);
    const aus = rechne("0", [p("2026-10-31", "750")]);
    expect(aus.entwicklung).toBe("ausgeglichen");
    expect(aus.veraenderung?.toFixed(2)).toBe("-750.00");
    expect(aus.seit).toBeNull();
    expect(rechne("0", [p("2026-10-31", "0")]).entwicklung).toBe("keiner");
  });

  it("fehlende Vormonatsliste: unbekannt statt 0, Veränderung leer", () => {
    const e = rechne("1000", [p("2026-09-30", "1000")]);
    expect(e.vergleich.betrag).toBeNull();
    expect(e.vergleichGrund).toBe("keineListe");
    expect(e.veraenderung).toBeNull();
    expect(e.veraenderungMonatsmieten).toBeNull();
    expect(e.entwicklung).toBe("unbekannt");
    // Lücke im Verlauf: Beginn des Rückstands nur „seit spätestens“
    expect(e.seit).toEqual({ monat: "2026-11-01", sicher: false });
  });

  it("Liste ohne Rückstandsspalte: unbekannt", () => {
    const e = rechne("1000", [p("2026-10-31", null)]);
    expect(e.vergleichGrund).toBe("ohneRueckstand");
    expect(e.vergleich.betrag).toBeNull();
    expect(e.entwicklung).toBe("unbekannt");
  });

  it("vor Mietbeginn ist der Rückstand sicher 0: neu", () => {
    const e = rechne("800", [], { beginn: "2026-11-01" });
    expect(e.vergleichGrund).toBe("vorMietbeginn");
    expect(e.vergleich.betrag?.toFixed(2)).toBe("0.00");
    expect(e.entwicklung).toBe("neu");
    expect(e.seit).toEqual({ monat: "2026-11-01", sicher: true });
  });

  it("ohne Stichtag des aktuellen Werts kein Vergleich", () => {
    const e = rechne("300", [], { stichtag: null });
    expect(e.vergleichGrund).toBe("aktuellOhneStichtag");
    expect(e.entwicklung).toBe("unbekannt");
    expect(e.verlauf).toEqual([]);
  });

  it("Ist-Miete 0: Monatsmieten unbekannt", () => {
    const e = rechne("300", [p("2026-10-31", "100")], { ist: "0" });
    expect(e.monatsmieten).toBeNull();
    expect(e.veraenderungMonatsmieten).toBeNull();
    expect(e.veraenderung?.toFixed(2)).toBe("200.00");
  });

  it("frei gewählter früherer Vergleichsmonat", () => {
    const punkte = [p("2026-10-31", "900"), p("2026-08-31", "300"), p("2026-07-31", "0")];
    const e = rechne("1200", punkte, { vergleich: { zurueck: 3 } });
    expect(e.vergleichMonat).toBe("2026-08-31");
    expect(e.veraenderung?.toFixed(2)).toBe("900.00");
    expect(rechne("1200", punkte, { vergleich: { monat: "2026-07-01" } }).entwicklung).toBe("neu");
  });

  it("Verlauf der letzten 12 Monate, unbekannte Monate und Monate vor Mietbeginn als null", () => {
    const e = rechne("600", [p("2026-10-31", "400"), p("2026-09-30", "0"), p("2026-08-31", null)], { beginn: "2026-03-01" });
    expect(e.verlauf).toHaveLength(12);
    expect(e.verlauf[0].monat).toBe("2025-12-01");
    expect(e.verlauf.at(-1)).toEqual({ monat: "2026-11-01", betrag: d("600") });
    expect(e.verlauf.at(-2)?.betrag?.toFixed(0)).toBe("400");
    expect(e.verlauf.at(-3)?.betrag?.toFixed(0)).toBe("0");
    expect(e.verlauf.at(-4)?.betrag).toBeNull();
    expect(e.verlauf[0].betrag).toBeNull(); // vor Mietbeginn
  });

  it("mehrere Listen im selben Monat: die letzte zählt", () => {
    const e = rechne("500", [p("2026-10-15", "900"), p("2026-10-31", "500")]);
    expect(e.entwicklung).toBe("unveraendert");
  });
});

describe("aktueller Rückstand", () => {
  const punkte = [p("2026-10-31", "400"), p("2026-11-30", "600")];
  it("heute: gespeicherter Rückstand des Mietverhältnisses (Zahlen wie überall), Quelle aus der passenden Liste", () => {
    const a = aktuellerRueckstand({ rueckstand: d("600"), rueckstandStichtag: "2026-11-30" }, punkte, null, "Stammdaten");
    expect(a).toEqual({ betrag: d("600"), stichtag: "2026-11-30", quelle: "Liste 2026-11-30" });
    const geaendert = aktuellerRueckstand({ rueckstand: d("650"), rueckstandStichtag: "2026-11-30" }, punkte, null, "Stammdaten");
    expect(geaendert.quelle).toBe("Stammdaten");
    // Rückstand 0 ohne eigenen Stichtag: Stichtag der neuesten Liste
    expect(aktuellerRueckstand({ rueckstand: d("0"), rueckstandStichtag: null }, punkte, null, "Stammdaten").stichtag).toBe("2026-11-30");
  });
  it("Stichtags-Ansicht: neueste Liste bis zum Stichtag, sonst unbekannt", () => {
    expect(aktuellerRueckstand({ rueckstand: d("600"), rueckstandStichtag: "2026-11-30" }, punkte, "2026-11-15", "S").betrag?.toFixed(0)).toBe("400");
    expect(aktuellerRueckstand({ rueckstand: d("600"), rueckstandStichtag: "2026-11-30" }, punkte, "2026-01-01", "S").betrag).toBeNull();
  });
});

describe("Filter, Sortierung und Summen", () => {
  const liste = [
    { name: "A", ...rechne("1500", [p("2026-10-31", "1000"), p("2026-09-30", "500"), p("2026-08-31", "200"), p("2026-07-31", "100"), p("2026-06-30", "0")]) },
    { name: "B", ...rechne("500", [p("2026-10-31", "0")]) },
    { name: "C", ...rechne("0", [p("2026-10-31", "750")]) },
    { name: "D", ...rechne("1000", [p("2026-09-30", "1000")]) },
    { name: "E", ...rechne("400", [p("2026-10-31", "600")]) },
    { name: "F", ...rechne("300", [p("2026-10-31", "300")]) },
  ];
  it("filtert gestiegen, neu, über 2 Monatsmieten, länger als 3 Monate", () => {
    const namen = (f: Parameters<typeof passtFilter>[1]) => liste.filter((e) => passtFilter(e, f)).map((e) => e.name);
    expect(namen("gestiegen")).toEqual(["A"]);
    expect(namen("neu")).toEqual(["B"]);
    expect(namen("ueber2")).toEqual(["A"]); // 3,0 Monatsmieten; D hat genau 2,0
    expect(namen("laenger3")).toEqual(["A"]); // seit 07/2026 = 5 Monate
    expect(namen("alle")).toHaveLength(6);
  });
  it("sortiert nach Veränderung, größte Erhöhung zuerst, unbekannt am Ende", () => {
    expect(nachVeraenderung(liste).map((e) => e.name)).toEqual(["A", "B", "F", "E", "C", "D"]);
  });
  it("Summen: unbekannte Vergleichswerte zählen nicht als 0", () => {
    const s = rueckstandSummen(liste);
    expect(s.aktuell.toFixed(2)).toBe("3700.00");
    expect(s.vergleich.toFixed(2)).toBe("2650.00");
    expect(s.vergleichUnbekannt).toBe(1);
    expect(s.veraenderung.toFixed(2)).toBe("50.00"); // 500 + 500 − 750 − 200 + 0, ohne D
    expect(s.anzahl).toEqual({ gestiegen: 1, neu: 1, unveraendert: 1, gesunken: 1, ausgeglichen: 1, unbekannt: 1 });
  });
});

describe("CR-Demo: alle Fälle der Rückstandsentwicklung", async () => {
  const { erzeugeCrDemo, CR_HEUTE } = await import("../prisma/testdaten/cr-demo");
  const { erzeugeCrHistorie } = await import("../prisma/testdaten/cr-demo-historie");
  const demo = erzeugeCrDemo();
  const historie = erzeugeCrHistorie(demo);
  const namen = demo.mieter.map((m) => m.name);

  it("kommen gestiegen, gesunken, neu, ausgeglichen, unverändert und Vormonat unbekannt vor; heutiger Listenwert = Rückstand im Mietverhältnis", () => {
    const zaehler: Record<string, number> = {};
    for (const haus of demo.haeuser) {
      const listen = historie.mieterstaende.filter((s) => s.haus === haus.schluessel);
      for (const e of haus.einheiten) {
        for (const v of e.vertraege) {
          if (v.ende !== null && v.ende < CR_HEUTE) continue;
          const punkte = listen.flatMap((s) => s.zeilen.filter((z) => z.einheit === e.schluessel && z.mieter === namen[v.mieter] && z.beginn === v.beginn).map((z) => ({ stichtag: s.stichtag, betrag: z.rueckstand, quelle: "Demo" })));
          const heute = punkte.find((x) => x.stichtag === CR_HEUTE);
          if (heute) expect(heute.betrag?.toFixed(2)).toBe(v.rueckstand.toFixed(2));
          const aktuell = aktuellerRueckstand({ rueckstand: v.rueckstand, rueckstandStichtag: v.rueckstandStichtag }, punkte, null, "Stammdaten");
          const r = rueckstandEntwicklung({ beginn: v.beginn, istMiete: v.istMiete, aktuell, punkte, vergleich: VORMONAT });
          zaehler[r.entwicklung] = (zaehler[r.entwicklung] ?? 0) + 1;
        }
      }
    }
    for (const fall of ["gestiegen", "gesunken", "neu", "ausgeglichen", "unveraendert", "unbekannt"]) expect(zaehler[fall] ?? 0, fall).toBeGreaterThan(0);
  });
});

describe("Basis Monatsmiete", () => {
  it("Ist-Miete, bei Ist 0 die Soll-Miete", async () => {
    const { monatsmieteBasis } = await import("@/lib/rueckstand");
    expect(monatsmieteBasis(d("400"), d("500"))).toEqual({ miete: d("400"), basis: "ist" });
    expect(monatsmieteBasis(d("0"), d("500"))).toEqual({ miete: d("500"), basis: "soll" });
    expect(monatsmieteBasis(d("0"), null)).toEqual({ miete: null, basis: null });
    const e = rueckstandEntwicklung({ beginn: "2020-01-01", istMiete: d("0"), sollMiete: d("500"), aktuell: { betrag: d("1500"), stichtag: "2026-11-30", quelle: "x" }, punkte: [], vergleich: VORMONAT });
    expect(e.monatsmieten?.toFixed(1)).toBe("3.0");
    expect(e.monatsmieteBasis).toBe("soll");
  });
});

describe("Hauswarnung Rückstand: Monatsmieten auf Basis der Ist-Miete", async () => {
  const { ermittleWarnungen } = await import("@/lib/warnungen");
  const mv = (soll: string, ist: string, rueckstand: string) => ({ beginn: "2020-01-01", ende: null, sollMiete: d(soll), istMiete: d(ist), rueckstand: d(rueckstand) });
  it("zählt ab 2 Ist-Monatsmieten; ohne Zahlung zählt die Soll-Miete und wird gesondert gezählt", () => {
    const haus = {
      id: "h1", gesellschaftId: "g1", kaufpreis: null, verkehrswerte: [],
      einheiten: [
        { id: "e1", art: "WOHNUNG" as const, flaeche: d("60"), erwarteteMiete: null, mietverhaeltnisse: [mv("500", "400", "800")] }, // 2,0 Ist (bisher 1,6 Soll)
        { id: "e2", art: "WOHNUNG" as const, flaeche: d("60"), erwarteteMiete: null, mietverhaeltnisse: [mv("500", "0", "1000")] }, // Ist 0: 2,0 Soll
        { id: "e3", art: "WOHNUNG" as const, flaeche: d("60"), erwarteteMiete: null, mietverhaeltnisse: [mv("500", "500", "900")] }, // 1,8
      ],
    };
    const w = ermittleWarnungen([haus], [], [], [], "2026-12-01").find((x) => x.art === "rueckstand");
    expect(w).toMatchObject({ art: "rueckstand", stufe: "hoch", anzahl: 3, anzahlHoch: 2, anzahlHochSoll: 1 });
  });
});
