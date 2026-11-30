import { describe, expect, it } from "vitest";
import { ermittleFehlendeDaten, jeGesellschaft, stufe, type LueckenHaus } from "@/lib/fehlende-daten";
import { dezimal } from "@/lib/geld";
import type { KreditDaten } from "@/lib/kredit";

const haus = (teil: Partial<LueckenHaus> = {}): LueckenHaus => ({
  id: "h1",
  gesellschaftId: "g1",
  name: "Lindenhof 3",
  kaufpreis: dezimal(1_000_000),
  kaufdatum: "2020-01-01",
  bodenwertBekannt: true,
  verkehrswerte: [{ stichtag: "2025-12-31", wert: dezimal(1_500_000) }],
  einheitNamen: { e1: "WE 01", e2: "WE 02" },
  einheiten: [
    { id: "e1", art: "WOHNUNG", flaeche: dezimal(70), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-01-01", ende: null, istMiete: dezimal(700), sollMiete: dezimal(700), rueckstand: dezimal(0) }] },
    { id: "e2", art: "WOHNUNG", flaeche: dezimal(0), erwarteteMiete: null, mietverhaeltnisse: [] },
  ],
  ...teil,
});

const kredit = (teil: Partial<KreditDaten> = {}): KreditDaten =>
  ({
    id: "k1",
    gesellschaftId: "g1",
    bezeichnung: "Darlehen",
    zinsArt: "FEST",
    sollzins: dezimal(3),
    referenzzins: null,
    marge: null,
    ursprungsbetrag: dezimal(800_000),
    auszahlungsdatum: "2020-01-01",
    zinsbindungBis: "2030-01-01",
    laufzeitBis: "2040-01-01",
    zahlweise: "MONATLICH",
    tilgungsart: "ANNUITAET",
    anfaenglicheTilgung: dezimal(2),
    ratenbetrag: null,
    haeuser: [{ hausId: "h1", anteilProzent: dezimal(100) }],
    buchungen: [],
    salden: [],
    tilgungsplaene: [],
    zinssicherungen: [],
    ...teil,
  }) as KreditDaten;

describe("Fehlende Daten", () => {
  it("findet fehlende Ausgangswerte und sortiert die wichtigsten nach oben", () => {
    const liste = ermittleFehlendeDaten([haus({ verkehrswerte: [], kaufpreis: null })], [{ daten: kredit({ sollzins: null }), name: "Darlehen 1" }], "2026-11-30");
    const felder = liste.map((w) => w.feld);
    // Verkehrswert und Restschuld (Gewicht 5) zuerst, Kaufpreis und Fläche danach
    expect(felder.slice(0, 2).sort()).toEqual(["restschuld", "verkehrswert"]);
    expect(felder).toEqual(expect.arrayContaining(["sollzins", "kaufpreis", "flaeche", "erwarteteMiete"]));
    // Vermietete Einheit ohne erwartete Miete ist keine Lücke, die leere schon
    expect(liste.filter((w) => w.feld === "erwarteteMiete").map((w) => w.objektId)).toEqual(["e2"]);
    expect(liste.find((w) => w.feld === "flaeche")?.objektName).toBe("Lindenhof 3 · WE 02");
  });

  it("meldet nichts, wenn alle Werte da sind; Verkehrswert nach dem Stichtag zählt nicht", () => {
    const voll = haus({ einheiten: [haus().einheiten[0]] });
    const k = kredit({ salden: [{ id: "s", stichtag: "2025-12-31", stichtagHinweis: null, art: "DARLEHEN", betrag: dezimal(700_000), quelle: "BANKBESTAETIGUNG", quelleText: null, status: "BELEGT" }] } as Partial<KreditDaten>);
    expect(ermittleFehlendeDaten([voll], [{ daten: k, name: "D" }], "2026-11-30")).toEqual([]);
    const spaeter = haus({ einheiten: [], verkehrswerte: [{ stichtag: "2027-01-01", wert: dezimal(1) }] });
    expect(ermittleFehlendeDaten([spaeter], [], "2026-11-30").map((w) => w.feld)).toEqual(["verkehrswert"]);
  });

  it("variable Kredite brauchen keinen Sollzins und keine Zinsbindung; Zählung je Gesellschaft", () => {
    const liste = ermittleFehlendeDaten([], [{ daten: kredit({ zinsArt: "VARIABEL", sollzins: null, zinsbindungBis: null }), name: "Var" }], "2026-11-30");
    expect(liste.map((w) => w.feld)).toEqual(["restschuld"]);
    const z = jeGesellschaft(liste).get("g1")!;
    expect(z).toMatchObject({ anzahl: 1, hoch: 1 });
    expect(stufe("kaufdatum")).toBe("gering");
  });
});
