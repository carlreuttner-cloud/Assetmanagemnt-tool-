import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { abweichungZumMarkt, mietpotenzialJahr, passenderMarktwert, restbindungJahre, type Marktdatum } from "@/lib/marktvergleich";

const m = (x: Partial<Marktdatum> & Pick<Marktdatum, "id" | "art" | "wert" | "stichtag">): Marktdatum => ({ hausId: null, ort: null, quelle: "Test", zinsbindungJahre: null, ...x });

const daten: Marktdatum[] = [
  m({ id: "a", art: "MIETE_WOHNEN", wert: dezimal("11.5"), stichtag: "2026-06-30" }),
  m({ id: "o1", art: "MIETE_WOHNEN", ort: "Hamburg", wert: dezimal("14.2"), stichtag: "2025-06-30" }),
  m({ id: "o2", art: "MIETE_WOHNEN", ort: "hamburg ", wert: dezimal("14.8"), stichtag: "2026-06-30" }),
  m({ id: "h", art: "MIETE_WOHNEN", hausId: "H1", wert: dezimal("15.9"), stichtag: "2024-01-31" }),
  m({ id: "z10", art: "ZINS", wert: dezimal("3.6"), stichtag: "2026-11-01", zinsbindungJahre: 10 }),
  m({ id: "z5", art: "ZINS", wert: dezimal("3.3"), stichtag: "2026-11-01", zinsbindungJahre: 5 }),
  m({ id: "zv", art: "ZINS", wert: dezimal("3.9"), stichtag: "2026-11-01" }),
];

describe("Marktvergleich", () => {
  it("nimmt Haus vor Ort vor allgemein, jeweils den jüngsten", () => {
    expect(passenderMarktwert(daten, "MIETE_WOHNEN", { hausId: "H1", ort: "Hamburg" }, "2026-11-29")).toMatchObject({ geltung: "haus", veraltet: true, datum: { id: "h" } });
    expect(passenderMarktwert(daten, "MIETE_WOHNEN", { hausId: "H2", ort: "Hamburg" }, "2026-11-29")).toMatchObject({ geltung: "ort", veraltet: false, datum: { id: "o2" } });
    expect(passenderMarktwert(daten, "MIETE_WOHNEN", { hausId: "H3", ort: "Berlin" }, "2026-11-29")?.datum.id).toBe("a");
    expect(passenderMarktwert(daten, "MIETE_GEWERBE", { ort: "Berlin" }, "2026-11-29")).toBeNull();
    // Werte nach dem Stichtag zählen nicht
    expect(passenderMarktwert(daten, "MIETE_WOHNEN", { ort: "Hamburg" }, "2026-01-01")?.datum.id).toBe("o1");
  });

  it("nimmt den Stadtteil vor dem Ort, aber nie den Wert eines anderen Stadtteils", () => {
    const d = [...daten, m({ id: "s", art: "MIETE_WOHNEN", ort: "Hamburg", stadtteil: "Altona", wert: dezimal("16.4"), stichtag: "2026-03-31" })];
    expect(passenderMarktwert(d, "MIETE_WOHNEN", { ort: "Hamburg", stadtteil: "altona" }, "2026-11-29")).toMatchObject({ geltung: "stadtteil", datum: { id: "s" } });
    expect(passenderMarktwert(d, "MIETE_WOHNEN", { ort: "Hamburg", stadtteil: "Eimsbüttel" }, "2026-11-29")).toMatchObject({ geltung: "ort", datum: { id: "o2" } });
    expect(passenderMarktwert(d, "MIETE_WOHNEN", { ort: "Hamburg" }, "2026-11-29")?.datum.id).toBe("o2");
  });

  it("Zins nach nächstliegender Zinsbindung, variabel nur gegen variabel", () => {
    expect(passenderMarktwert(daten, "ZINS", { zinsbindungJahre: 8 }, "2026-11-29")?.datum.id).toBe("z10");
    expect(passenderMarktwert(daten, "ZINS", { zinsbindungJahre: 7 }, "2026-11-29")?.datum.id).toBe("z5");
    expect(passenderMarktwert(daten, "ZINS", { zinsbindungJahre: null }, "2026-11-29")?.datum.id).toBe("zv");
    expect(restbindungJahre("2031-03-31", "2026-11-29")).toBe(5);
    expect(restbindungJahre("2025-12-31", "2026-11-29")).toBe(0);
  });

  it("Abweichung und Mietpotenzial", () => {
    expect(abweichungZumMarkt(dezimal(12), dezimal(15))).toEqual({ differenz: dezimal(-3), prozent: dezimal(-20) });
    expect(abweichungZumMarkt(null, dezimal(15))).toBeNull();
    expect(mietpotenzialJahr(dezimal(12), dezimal("14.5"), dezimal(1000))?.toFixed(0)).toBe("30000");
  });
});
