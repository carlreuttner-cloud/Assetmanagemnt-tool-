import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { kostenJahr, type BewirtschaftungEintrag } from "@/lib/bewirtschaftung";
import { addiere, hausSummen, kennzahlenAus, leereSummen, type HausDaten, type Summen } from "@/lib/kennzahlen";
import { cashflowNachKapitaldienst, debtYield, leverageSpread, nettoanfangsrendite, noi, noiRendite, wale } from "@/lib/ertrag";

const d = (w: number | string) => dezimal(w);
const STICHTAG = "2026-06-30";

const kosten = (jahr: number, betraege: [number, number, number, number]): BewirtschaftungEintrag[] =>
  (["VERWALTUNG", "INSTANDHALTUNG", "BETRIEBSKOSTEN", "SONSTIGES"] as const).map((art, i) => ({ jahr, art, betrag: d(betraege[i]), quelle: `HV-Jahresabrechnung ${jahr}` }));

function haus(id: string, opt: Partial<HausDaten> & { istMonat?: number; sollMonat?: number } = {}): HausDaten {
  const ist = opt.istMonat ?? 10_000;
  return {
    id,
    gesellschaftId: "g1",
    kaufpreis: d(1_500_000),
    verkehrswerte: [{ stichtag: "2025-12-31", wert: d(2_000_000) }],
    einheiten: [{ id: `${id}-e`, art: "WOHNUNG", flaeche: d(500), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-01-01", ende: null, istMiete: d(ist), sollMiete: d(opt.sollMonat ?? ist), rueckstand: d(0) }] }],
    kaufnebenkosten: d(150_000),
    bewirtschaftung: kosten(2025, [6_000, 10_000, 2_000, 2_000]),
    ...opt,
  };
}

/** Kapitaldienst und Restschuld ohne Kreditdaten: direkt in die Summen setzen. */
function mitKredit(s: Summen, rest: number, zins: number, tilgung: number): Summen {
  const k = leereSummen();
  k.restschuld = d(rest);
  k.zinsenJahr = d(zins);
  k.tilgungJahr = d(tilgung);
  k.luecken.restschuld = { bekannt: 1, fehlend: 0, von: "2026-03-31", bis: "2026-03-31", geschaetzt: 0 };
  k.luecken.kapitaldienst = { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 };
  return addiere(s, k);
}

describe("Bewirtschaftungskosten: maßgebliches Jahr", () => {
  it("nimmt das letzte vollständige Kalenderjahr bis zum Stichtag", () => {
    const k = kostenJahr([...kosten(2024, [1, 1, 1, 1]), ...kosten(2025, [5, 6, 7, 8]), ...kosten(2027, [9, 9, 9, 9])], STICHTAG);
    expect(k.jahr).toBe(2025);
    expect(k.vollstaendig).toBe(true);
    expect(k.summe.toFixed()).toBe("26");
  });
  it("überspringt ein unvollständiges jüngeres Jahr", () => {
    const k = kostenJahr([...kosten(2024, [1, 2, 3, 4]), { jahr: 2025, art: "VERWALTUNG", betrag: d(7) }], STICHTAG);
    expect(k.jahr).toBe(2024);
    expect(k.summe.toFixed()).toBe("10");
  });
  it("nennt die fehlenden Arten, wenn kein Jahr vollständig ist", () => {
    const k = kostenJahr([{ jahr: 2025, art: "VERWALTUNG", betrag: d(7) }, { jahr: 2025, art: "SONSTIGES", betrag: d(0) }], STICHTAG);
    expect(k.vollstaendig).toBe(false);
    expect(k.fehlend).toEqual(["INSTANDHALTUNG", "BETRIEBSKOSTEN"]);
  });
  it("ohne Einträge fehlen alle Arten", () => {
    expect(kostenJahr([], STICHTAG).fehlend).toHaveLength(4);
  });
});

describe("NOI, NIY, NOI-Rendite, Debt Yield, Cashflow", () => {
  it("Normalfall je Haus", () => {
    const s = mitKredit(hausSummen(haus("h1"), STICHTAG), 1_000_000, 30_000, 20_000);
    const k = kennzahlenAus(s);
    // Ist-JNKM 120.000 − Kosten 20.000
    expect(k.noi?.toFixed()).toBe("100000");
    expect(k.bewirtschaftungJahr.toFixed()).toBe("20000");
    // 100.000 / (1.500.000 + 150.000) × 100
    expect(k.niy?.toFixed(4)).toBe("6.0606");
    expect(k.noiRendite?.toFixed()).toBe("5");
    expect(k.debtYieldNoi?.toFixed()).toBe("10");
    expect(k.debtYieldIst?.toFixed()).toBe("12");
    expect(k.cashflow?.toFixed()).toBe("50000");
    expect(k.cashflowVorKosten?.toFixed()).toBe("70000");
    expect(k.dscrNoi?.toFixed()).toBe("2");
    // DSCR bleibt auf Ist-Miete
    expect(k.dscr?.toFixed(1)).toBe("2.4");
    expect(k.luecken.bewirtschaftung).toMatchObject({ bekannt: 1, fehlend: 0, von: "2025-12-31" });
  });

  it("fehlende Kosten → NOI und alle NOI-Kennzahlen unbekannt, Cashflow vor Kosten bleibt", () => {
    const h = haus("h1", { bewirtschaftung: kosten(2025, [1, 1, 1, 1]).slice(0, 3) });
    const k = kennzahlenAus(mitKredit(hausSummen(h, STICHTAG), 1_000_000, 30_000, 20_000));
    expect(k.noi).toBeNull();
    expect(k.niy).toBeNull();
    expect(k.noiRendite).toBeNull();
    expect(k.debtYieldNoi).toBeNull();
    expect(k.cashflow).toBeNull();
    expect(k.dscrNoi).toBeNull();
    expect(k.cashflowVorKosten?.toFixed()).toBe("70000");
    expect(k.kostenFehlend.SONSTIGES).toBe(1);
    expect(k.kostenFehlend.VERWALTUNG).toBe(0);
  });

  it("fehlende Kaufnebenkosten → nur NIY unbekannt", () => {
    const k = kennzahlenAus(hausSummen(haus("h1", { kaufnebenkosten: null }), STICHTAG));
    expect(k.niy).toBeNull();
    expect(k.noiRendite?.toFixed()).toBe("5");
  });

  it("Division durch 0 → unbekannt", () => {
    const k = kennzahlenAus(hausSummen(haus("h1", { verkehrswerte: [{ stichtag: "2025-12-31", wert: d(0) }], kaufpreis: d(0), kaufnebenkosten: d(0) }), STICHTAG));
    expect(k.noiRendite).toBeNull();
    expect(k.niy).toBeNull();
    expect(k.debtYieldNoi).toBeNull();
    expect(noiRendite(d(1), d(0))).toBeNull();
    expect(nettoanfangsrendite(d(1), d(0), d(0))).toBeNull();
    expect(debtYield(d(1), d(0))).toBeNull();
  });

  it("Gruppe: Summe nur vollständig, wenn alle Häuser Kosten haben", () => {
    const s = addiere(hausSummen(haus("h1"), STICHTAG), hausSummen(haus("h2", { bewirtschaftung: [] }), STICHTAG));
    const k = kennzahlenAus(s);
    expect(k.noi).toBeNull();
    // Teilsumme nur des bekannten Hauses (wird als unvollständig angezeigt)
    expect(k.noiTeilJahr.toFixed()).toBe("100000");
    expect(k.luecken.bewirtschaftung).toMatchObject({ bekannt: 1, fehlend: 1 });
    expect(k.kostenFehlend.VERWALTUNG).toBe(1);
  });

  it("gemischte Stichtage: verschiedene Kostenjahre werden mit Spanne geführt", () => {
    const s = addiere(hausSummen(haus("h1", { bewirtschaftung: kosten(2024, [1_000, 1_000, 1_000, 1_000]) }), STICHTAG), hausSummen(haus("h2"), STICHTAG));
    const k = kennzahlenAus(s);
    expect(k.noi?.toFixed()).toBe(String(240_000 - 4_000 - 20_000));
    expect(k.luecken.bewirtschaftung.von).toBe("2024-12-31");
    expect(k.luecken.bewirtschaftung.bis).toBe("2025-12-31");
  });

  it("reine Funktionen", () => {
    expect(noi(d(120), d(20))?.toFixed()).toBe("100");
    expect(noi(null, d(20))).toBeNull();
    expect(noi(d(120), null)).toBeNull();
    expect(cashflowNachKapitaldienst(d(100), d(30), d(20))?.toFixed()).toBe("50");
    expect(cashflowNachKapitaldienst(d(100), null, d(20))).toBeNull();
    expect(leverageSpread(d(5), d("3.5"))?.toFixed()).toBe("1.5");
    expect(leverageSpread(d(3), d(4))?.toFixed()).toBe("-1");
    expect(leverageSpread(null, d(4))).toBeNull();
  });
});

describe("WALT und Mietauslaufprofil", () => {
  const mv = (ende: string | null, soll: number, optionEnde: string | null = null) => ({ beginn: "2020-01-01", ende, optionEnde, istMiete: d(soll), sollMiete: d(soll), rueckstand: d(0) });
  const gewerbe = (mvs: ReturnType<typeof mv>[]) => [{ einheiten: mvs.map((m, i) => ({ id: `e${i}`, art: "GEWERBE" as const, flaeche: d(100), erwarteteMiete: null, mietverhaeltnisse: [m] })) }];

  it("Normalfall: gewichtet mit Soll-JNKM, unbefristet getrennt", () => {
    const w = wale(gewerbe([mv("2027-06-30", 1_000), mv("2029-06-30", 2_000), mv(null, 1_000)]), STICHTAG);
    // Restlaufzeiten ≈ 1 und 3 Jahre, gewichtet 12.000 und 24.000
    expect(w.walt?.toFixed(1)).toBe("2.3");
    expect(w.anteilUnbefristet?.toFixed()).toBe("25");
    expect(w.profilProzent.bis12?.toFixed()).toBe("25");
    expect(w.profilProzent.bis36?.toFixed()).toBe("50");
    expect(w.waltOptionen).toBeNull();
  });

  it("WALT inkl. Optionen nur mit erfasster Option", () => {
    const w = wale(gewerbe([mv("2027-06-30", 1_000, "2032-06-30")]), STICHTAG);
    expect(w.walt?.toFixed(1)).toBe("1.0");
    expect(w.waltOptionen?.toFixed(1)).toBe("6.0");
    expect(w.mitOption).toBe(1);
  });

  it("ohne befristete Verträge oder ohne Miete unbekannt", () => {
    expect(wale(gewerbe([mv(null, 1_000)]), STICHTAG).walt).toBeNull();
    const leer = wale([{ einheiten: [] }], STICHTAG);
    expect(leer.walt).toBeNull();
    expect(leer.anteilUnbefristet).toBeNull();
  });

  it("Filter nach Nutzungsart und Miete unbekannt (Stichtags-Ansicht)", () => {
    const h = [{ einheiten: [...gewerbe([mv("2027-01-31", 1_000)])[0].einheiten, { id: "w", art: "WOHNUNG" as const, flaeche: d(50), erwarteteMiete: null, mietverhaeltnisse: [{ ...mv("2030-01-01", 500), mieteUnbekannt: true }] }] }];
    expect(wale(h, STICHTAG, "WOHNUNG").mieteUnbekannt).toBe(1);
    expect(wale(h, STICHTAG, "WOHNUNG").walt).toBeNull();
    expect(wale(h, STICHTAG, "GEWERBE").profilProzent.bis12?.toFixed()).toBe("100");
  });
});
