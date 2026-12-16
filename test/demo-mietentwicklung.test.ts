import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { CR_HEUTE, erzeugeCrDemo, type CrVertrag } from "../prisma/testdaten/cr-demo";
import { sollAm } from "../prisma/testdaten/cr-demo-historie";
import { mietentscheidungen } from "../prisma/testdaten/cr-demo-mietentwicklung";

const vertrag = (stufen: CrVertrag["stufen"]): CrVertrag => ({
  schluessel: "T", mieter: 0, beginn: "2018-01-01", ende: null, sollMiete: dezimal(1100), istMiete: dezimal(1100),
  letzteMieterhoehung: null, erhoehungProzent: null, minderungAb: null, rueckstand: dezimal(0), rueckstandStichtag: null, notiz: null, stufen,
});

describe("Demo-Mietentwicklung", () => {
  it("rechnet die Miete von heute über alle späteren Stufen zurück", () => {
    const v = vertrag([
      { ab: "2021-05-01", prozent: 10, art: "MIETERHOEHUNG", erklaert: true, notiz: null },
      { ab: "2024-05-01", prozent: -10, art: "SENKUNG", erklaert: true, notiz: null },
    ]);
    expect(sollAm(v, CR_HEUTE).toFixed(2)).toBe("1100.00");
    expect(sollAm(v, "2023-12-31").toFixed(2)).toBe("1222.22");
    expect(sollAm(v, "2020-12-31").toFixed(2)).toBe("1111.11");
  });

  it("lässt die heutigen Mieten unverändert und erzeugt Staffel, Index, Senkungen und Kündigungen", () => {
    const d = erzeugeCrDemo();
    const vertraege = d.haeuser.flatMap((h) => h.einheiten.flatMap((e) => e.vertraege));
    for (const v of vertraege) expect(sollAm(v, CR_HEUTE).equals(v.sollMiete)).toBe(true);
    const arten = new Set(vertraege.flatMap((v) => (v.stufen ?? []).map((s) => s.art)));
    expect([...arten].sort()).toEqual(["INDEXANPASSUNG", "MIETERHOEHUNG", "SENKUNG", "STAFFEL"]);
    expect(vertraege.filter((v) => v.ende !== null && v.ende > CR_HEUTE).length).toBeGreaterThan(5);
    const e = mietentscheidungen(d.haeuser);
    expect(e.some((x) => x.art === "KORREKTUR")).toBe(true);
    expect(e.every((x) => x.datum <= CR_HEUTE)).toBe(true);
  });
});
