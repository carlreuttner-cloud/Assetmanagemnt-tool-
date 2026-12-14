import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import type { Bewegung } from "@/lib/kapitalkonto";
import { rendite, xirr, xirrNurGenau } from "@/lib/rendite";

const b = (art: Bewegung["art"], datum: string | null, betrag: string): Bewegung => ({ art, datum, betrag: dezimal(betrag) });

describe("Investorenrenditen", () => {
  it("XIRR: 1.000 → 1.100 nach einem Jahr = 10 %", () => {
    const r = xirr([{ datum: "2025-01-01", betrag: dezimal(-1000) }, { datum: "2026-01-01", betrag: dezimal(1100) }]);
    expect(r.irr?.toFixed(4)).toBe("10.0000");
  });

  it("XIRR mit mehreren Zahlungen", () => {
    // −1000, +100 nach 1 Jahr, +1100 nach 2 Jahren → 10 %
    const r = xirr([
      { datum: "2023-01-01", betrag: dezimal(-1000) },
      { datum: "2024-01-01", betrag: dezimal(100) },
      { datum: "2024-12-31", betrag: dezimal(1100) },
    ]);
    expect(Number(r.irr)).toBeCloseTo(10, 1);
  });

  it("XIRR bleibt bei wiederholtem Aufruf gleich und unterscheidet abweichende Zahlungsströme (Zwischenspeicher)", () => {
    const strom = (rueck: string) => [
      { datum: "2021-03-01", betrag: dezimal(-250000) },
      ...Array.from({ length: 20 }, (_, i) => ({ datum: `${2021 + Math.floor(i / 4)}-${String((i % 4) * 3 + 3).padStart(2, "0")}-15`, betrag: dezimal(4000) })),
      { datum: "2026-06-30", betrag: dezimal(rueck) },
    ];
    const erst = xirr(strom("260000")).irr?.toFixed(10);
    expect(xirr(strom("260000")).irr?.toFixed(10)).toBe(erst);
    expect(xirr(strom("270000")).irr?.toFixed(10)).not.toBe(erst);
    // Vergleich mit dem Kapitalwert: am gefundenen Zins ist der Barwert ≈ 0
    const r = dezimal(erst!).dividedBy(100).plus(1);
    const t0 = new Date("2021-03-01").getTime();
    const barwert = strom("260000").reduce((s, z) => s.plus(z.betrag.dividedBy(r.pow(dezimal((new Date(z.datum).getTime() - t0) / 86400000).dividedBy(365)))), dezimal(0));
    expect(barwert.abs().lessThan(1)).toBe(true);
  });

  it("xirr: schneller Weg = genaue Rechnung, Stelle für Stelle (auch ohne Lösung und bei extremen Zinsen)", () => {
    // fester Zufall, damit der Test immer dieselben Zahlungsströme prüft
    let saat = 20261211;
    const zufall = () => ((saat = (saat * 1103515245 + 12345) % 2147483648) / 2147483648);
    const tag = (n: number) => new Date(Date.UTC(2012, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
    const stroeme = Array.from({ length: 24 }, (_, nr) => {
      const anzahl = 2 + Math.floor(zufall() * 14);
      const tage = Array.from({ length: anzahl }, () => Math.floor(zufall() * (nr % 7 === 0 ? 40 : 5000))).sort((a, b) => a - b);
      return tage.map((t, i) => ({
        datum: tag(t),
        betrag: dezimal((i === 0 || zufall() < 0.2 ? -1 : 1) * Math.round(zufall() * (nr % 5 === 0 ? 50_000_000 : 300_000) * 100)).dividedBy(100),
      }));
    });
    // Sonderfälle: fast Totalverlust, sehr hoher Zins, Rückfluss am selben Tag, Lösung genau auf einem Bisektionspunkt
    stroeme.push([{ datum: "2020-01-01", betrag: dezimal(-100000) }, { datum: "2025-01-01", betrag: dezimal("0.01") }]);
    stroeme.push([{ datum: "2026-01-01", betrag: dezimal(-1000) }, { datum: "2026-01-31", betrag: dezimal(1200) }]);
    stroeme.push([{ datum: "2026-01-01", betrag: dezimal(-1000) }, { datum: "2026-01-01", betrag: dezimal(1000) }]);
    stroeme.push([{ datum: "2025-01-01", betrag: dezimal(-1000) }, { datum: "2026-01-01", betrag: dezimal("5500.05") }]);
    let mitLoesung = 0;
    for (const strom of stroeme) {
      const genau = xirrNurGenau(strom);
      const schnell = xirr(strom);
      expect(schnell.grund).toBe(genau.grund);
      expect(schnell.irr?.toFixed() ?? null).toBe(genau.irr?.toFixed() ?? null);
      if (genau.irr) mitLoesung++;
    }
    expect(mitLoesung).toBeGreaterThan(12);
  }, 60_000);

  it("nennt den Grund, wenn kein IRR bestimmbar ist", () => {
    expect(xirr([]).grund).toBe("keineZahlungen");
    expect(xirr([{ datum: "2025-01-01", betrag: dezimal(-5) }]).grund).toBe("keinRueckfluss");
    expect(xirr([{ datum: "2025-01-01", betrag: dezimal(5) }]).grund).toBe("keineEinlage");
  });

  it("rechnet Multiple und Cash-on-Cash nur aus datierten Zahlungen", () => {
    const r = rendite(
      [
        b("EINLAGE", "2022-03-01", "1000000"),
        b("EINLAGE", "2024-06-30", "200000"),
        b("AUSSCHUETTUNG", "2024-12-15", "60000"),
        b("AUSSCHUETTUNG", "2025-12-15", "72000"),
        b("RUECKZAHLUNG", "2026-03-31", "100000"),
        b("AUSSCHUETTUNG", null, "50000"),
      ],
      "2026-11-28",
      3,
    );
    expect(r.einlagen.toString()).toBe("1200000");
    expect(r.rueckfluesse.toString()).toBe("232000");
    expect(r.multiple?.toFixed(4)).toBe("0.1933");
    expect(r.ohneDatum).toBe(1);
    expect(r.irr?.isNegative()).toBe(true);
    expect(r.cashOnCash.map((c) => [c.jahr, c.ausschuettungen.toString(), c.kapital.toString(), c.quote?.toFixed(1)])).toEqual([
      [2026, "0", "1100000", "0.0"],
      [2025, "72000", "1200000", "6.0"],
      [2024, "60000", "1200000", "5.0"],
    ]);
  });
});
