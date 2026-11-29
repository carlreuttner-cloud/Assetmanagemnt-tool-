import { describe, expect, it } from "vitest";
import { rechneDcf, sensitivitaet, type DcfAnnahmen, type DcfGrundlage } from "@/lib/dcf";
import { dezimal } from "@/lib/geld";

const g: DcfGrundlage = { sollMonat: dezimal(10000), erwartetLeerMonat: dezimal(500), leerOhneErwartung: 0, flaeche: dezimal(1000) };
const a: DcfAnnahmen = {
  haltedauer: 2,
  mietsteigerung: dezimal(2),
  mietausfall: dezimal(2),
  bewirtschaftung: dezimal(10),
  instandhaltungQm: dezimal(12),
  kostensteigerung: dezimal(2),
  diskontzins: dezimal(5),
  exitRendite: dezimal(5),
  verkaufskosten: dezimal(2),
  leerstandEinrechnen: false,
};

describe("DCF", () => {
  it("rechnet Reinerträge, Barwerte und Verkaufswert nachvollziehbar", () => {
    const e = rechneDcf(g, a);
    expect(e.fehlend).toEqual([]);
    expect(e.rohertrag1.toFixed(2)).toBe("120000.00");
    expect(e.jahre.map((j) => j.reinertrag.toFixed(2))).toEqual(["93600.00", "95472.00"]);
    expect(e.jahre[0].barwert.toFixed(2)).toBe("89142.86");
    expect(e.reinertragExit!.toFixed(2)).toBe("97381.44");
    expect(e.verkaufswert!.toFixed(2)).toBe("1947628.80");
    expect(e.verkaufBarwert!.toFixed(2)).toBe("1731225.60");
    expect(e.wert!.toFixed(2)).toBe("1906964.38");
    expect(e.nettoanfangsrendite!.toFixed(2)).toBe("4.91");
  });

  it("rechnet die erwartete Miete für Leerstand nur auf Wunsch ein", () => {
    expect(rechneDcf(g, { ...a, leerstandEinrechnen: true }).rohertrag1.toFixed(2)).toBe("126000.00");
    expect(rechneDcf({ ...g, leerOhneErwartung: 2 }, { ...a, leerstandEinrechnen: true }).unvollstaendig).toBe(true);
    expect(rechneDcf({ ...g, leerOhneErwartung: 2 }, a).unvollstaendig).toBe(false);
  });

  it("fehlende Annahmen ergeben einen unbekannten Wert statt einer Schätzung", () => {
    const e = rechneDcf(g, { ...a, diskontzins: null, verkaufskosten: null });
    expect(e.fehlend).toEqual(["diskontzins", "verkaufskosten"]);
    expect(e.wert).toBeNull();
    expect(e.jahre).toEqual([]);
  });

  it("Sensitivität: höherer Diskontzins oder höhere Exit-Rendite senkt den Wert", () => {
    const s = sensitivitaet(g, a, [dezimal("-0.5"), dezimal(0), dezimal("0.5")])!;
    expect(s[1][1].wert!.toFixed(2)).toBe("1906964.38");
    expect(s[2][1].wert!.lessThan(s[1][1].wert!)).toBe(true);
    expect(s[1][2].wert!.lessThan(s[1][1].wert!)).toBe(true);
  });
});
