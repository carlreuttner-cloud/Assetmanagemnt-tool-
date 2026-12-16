import { describe, expect, it } from "vitest";
import { kostenJahr } from "@/lib/bewirtschaftung";
import { dezimal } from "@/lib/geld";
import { demoBewirtschaftung } from "../prisma/testdaten/ertrag";

const HEUTE = "2026-11-30";
const alsEintraege = (z: ReturnType<typeof demoBewirtschaftung>) => z.map((x) => ({ jahr: x.jahr, art: x.art, betrag: dezimal(x.betrag) }));

describe("Demo-Bewirtschaftungskosten", () => {
  it("liefert Jahre seit dem Kauf, höchstens sieben zurück, mit allen vier Arten", () => {
    const z = demoBewirtschaftung(0, 120_000, "2016-03-01", HEUTE);
    expect([...new Set(z.map((x) => x.jahr))]).toEqual([2019, 2020, 2021, 2022, 2023, 2024, 2025]);
    expect(z).toHaveLength(28);
    expect(kostenJahr(alsEintraege(z), HEUTE)).toMatchObject({ jahr: 2025, vollstaendig: true });
  });

  it("beginnt bei Kauf ab Juli im Folgejahr", () => {
    const z = demoBewirtschaftung(1, 80_000, "2021-08-15", HEUTE);
    expect(Math.min(...z.map((x) => x.jahr))).toBe(2022);
  });

  it("gibt kürzlich gekauften Häusern eine kurze Historie mit aktuellem Wert", () => {
    const plan = demoBewirtschaftung(2, 90_000, "2026-02-01", HEUTE);
    expect(plan.every((x) => x.jahr === 2026 && x.quelle.startsWith("Wirtschaftsplan"))).toBe(true);
    expect(kostenJahr(alsEintraege(plan), HEUTE)).toMatchObject({ jahr: 2026, vollstaendig: true });
    const vorjahr = demoBewirtschaftung(2, 90_000, "2025-09-01", HEUTE);
    expect([...new Set(vorjahr.map((x) => x.jahr))]).toEqual([2025]);
  });

  it("lässt bei Lücken-Häusern das letzte Jahr weg, das Vorjahr bleibt maßgeblich", () => {
    const luecke = demoBewirtschaftung(5, 100_000, "2019-01-10", HEUTE);
    expect(luecke.some((x) => x.jahr === 2025)).toBe(false);
    expect(kostenJahr(alsEintraege(luecke), HEUTE)).toMatchObject({ jahr: 2024, vollstaendig: true });
    const teil = demoBewirtschaftung(3, 100_000, "2019-01-10", HEUTE);
    expect(kostenJahr(alsEintraege(teil), HEUTE)).toMatchObject({ jahr: 2024, vollstaendig: true });
  });

  it("rechnet ältere Jahre mit Preissteigerung zurück und lässt Häuser ohne Miete leer", () => {
    const z = demoBewirtschaftung(0, 120_000, "2016-03-01", HEUTE).filter((x) => x.art === "VERWALTUNG");
    const wert = (j: number) => Number(z.find((x) => x.jahr === j)!.betrag);
    expect(wert(2019)).toBeLessThan(wert(2024));
    expect(demoBewirtschaftung(0, 0, "2016-03-01", HEUTE)).toEqual([]);
  });
});
