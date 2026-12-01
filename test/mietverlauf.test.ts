import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { lueckenGrenze, mietverlauf, zeitraumAb, type StandMieten } from "@/lib/mietverlauf";

const stand = (stichtag: string, soll: string | null, o: Partial<StandMieten> = {}): StandMieten => ({
  id: stichtag,
  stichtag,
  erstelltAm: `${stichtag}T10:00:00.000Z`,
  quelle: "Excel",
  sollMonat: soll === null ? null : dezimal(soll),
  sollUnvollstaendig: false,
  istMonat: null,
  istUnvollstaendig: false,
  ...o,
});

describe("mietverlauf", () => {
  it("rechnet je Stand Soll-Monatsmiete × 12 und filtert ab Ankauf bis Stichtag", () => {
    const p = mietverlauf([stand("2023-12-31", "900"), stand("2024-01-31", "1000"), stand("2024-02-29", "1100"), stand("2024-03-31", "1200")], { kaufdatum: "2024-01-15", stichtag: "2024-03-01" });
    expect(p.map((x) => x.stichtag)).toEqual(["2024-01-31", "2024-02-29"]);
    expect(p.map((x) => x.sollJahr?.toString())).toEqual(["12000", "13200"]);
  });

  it("nimmt bei gleichem Stichtag den zuletzt angelegten Stand", () => {
    const p = mietverlauf([stand("2024-01-31", "1000", { erstelltAm: "2024-02-05T00:00:00Z" }), stand("2024-01-31", "999", { erstelltAm: "2024-02-01T00:00:00Z" })], { kaufdatum: null, stichtag: "2024-12-31" });
    expect(p).toHaveLength(1);
    expect(p[0].sollJahr?.toString()).toBe("12000");
  });

  it("lässt unbekannte Werte leer statt 0 und markiert Lücken", () => {
    const p = mietverlauf([stand("2024-01-31", "1000"), stand("2024-02-29", null), stand("2024-03-31", "1000"), stand("2024-09-30", "1000")], { kaufdatum: null, stichtag: "2024-12-31" });
    expect(p[1].sollJahr).toBeNull();
    expect(p.map((x) => x.luecke)).toEqual([false, false, false, true]);
  });

  it("Lückengrenze mindestens 45 Tage, sonst doppelter Median", () => {
    expect(lueckenGrenze(["2024-01-01"])).toBe(45);
    expect(lueckenGrenze(["2024-01-01", "2024-04-01", "2024-07-01"])).toBeGreaterThan(180);
  });

  it("Zeitraum 12 Monate, 3 Jahre, seit Ankauf", () => {
    expect(zeitraumAb("12m", "2024-06-30")).toBe("2023-06-30");
    expect(zeitraumAb("3j", "2024-06-30")).toBe("2021-06-30");
    expect(zeitraumAb("alle", "2024-06-30")).toBeNull();
  });
});
