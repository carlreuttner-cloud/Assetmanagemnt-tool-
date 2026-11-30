import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import { KARTE, kartenPunkt, maerkte, type MarktHaus } from "@/lib/maerkte";
import type { Marktdatum } from "@/lib/marktvergleich";

const stichtag = "2026-11-30";

const haus = (id: string, ort: string | null, stadtteil: string | null, flaeche: number, miete: number | null, verkehrswert: number | null, lage: [string, string] | null = null): MarktHaus => ({
  id,
  name: `Haus ${id}`,
  ort,
  stadtteil,
  breitengrad: lage ? dezimal(lage[0]) : null,
  laengengrad: lage ? dezimal(lage[1]) : null,
  daten: {
    id,
    gesellschaftId: "g1",
    kaufpreis: null,
    verkehrswerte: verkehrswert === null ? [] : [{ stichtag: "2026-06-30", wert: dezimal(verkehrswert) }],
    einheiten: [
      { id: `${id}-e1`, art: "WOHNUNG", flaeche: dezimal(flaeche), erwarteteMiete: null, mietverhaeltnisse: miete === null ? [] : [{ beginn: "2020-01-01", ende: null, istMiete: dezimal(miete), sollMiete: dezimal(miete), rueckstand: dezimal(0) }] },
    ],
  } as unknown as HausDaten,
});

const m = (x: Partial<Marktdatum> & Pick<Marktdatum, "id" | "art" | "wert" | "stichtag">): Marktdatum => ({ hausId: null, ort: null, quelle: "Mietspiegel", zinsbindungJahre: null, ...x });

const haeuser = [
  haus("1", "Hamburg", "Altona", 100, 1200, 400000, ["53.5500", "9.9300"]),
  haus("2", "hamburg ", "Altona", 100, 1800, 500000, ["53.5600", "9.9500"]),
  haus("3", "Hamburg", null, 200, null, null),
  haus("4", "Kleinstadt", null, 50, 500, 100000),
  haus("5", null, null, 80, 800, null),
];
const markt = [
  m({ id: "hh", art: "MIETE_WOHNEN", ort: "Hamburg", wert: dezimal("14"), stichtag: "2026-06-30" }),
  m({ id: "alt", art: "MIETE_WOHNEN", ort: "Hamburg", stadtteil: "Altona", wert: dezimal("16"), stichtag: "2026-06-30" }),
  m({ id: "f", art: "KAUFPREISFAKTOR", ort: "Hamburg", wert: dezimal("25"), stichtag: "2026-06-30" }),
  m({ id: "r", art: "RENDITE", ort: "Kleinstadt", wert: dezimal("5"), stichtag: "2026-06-30" }),
];

describe("Märkte", () => {
  const staedte = maerkte(haeuser, markt, stichtag);
  const hh = staedte.find((s) => s.name === "Hamburg")!;

  it("fasst Häuser je Stadt unabhängig von Schreibweise zusammen; ohne Ort am Ende", () => {
    expect(staedte.map((s) => [s.name, s.haeuser.length])).toEqual([["Hamburg", 3], ["Kleinstadt", 1], [null, 1]]);
    expect(hh.flaeche.toString()).toBe("400");
  });

  it("rechnet Miete je m² nur über vermietete Wohnfläche", () => {
    expect(hh.vermieteteWohnflaeche.toString()).toBe("200");
    expect(hh.mieteM2?.toString()).toBe("15");
    expect(hh.haeuser.find((z) => z.haus.id === "3")?.mieteM2).toBeNull();
  });

  it("lässt Wert je m² und eigenen Faktor unbekannt, wenn ein Verkehrswert fehlt", () => {
    expect(hh.verkehrswert?.toString()).toBe("900000");
    expect(hh.verkehrswertFehlt).toBe(1);
    expect(hh.wertM2).toBeNull();
    expect(hh.eigenerFaktor).toBeNull();
    const altona = hh.stadtteile[0];
    expect(altona.name).toBe("Altona");
    expect(altona.wertM2?.toString()).toBe("4500");
    expect(altona.eigenerFaktor?.toString()).toBe("25");
  });

  it("nimmt je Stadtteil den Stadtteilwert und zählt nur positives Potenzial", () => {
    const altona = hh.stadtteile[0];
    expect(altona.marktMiete).toMatchObject({ geltung: "stadtteil", datum: { id: "alt" } });
    // Haus 1: (16 − 12) × 100 × 12 = 4.800; Haus 2 liegt mit 18 über Markt und wird nicht gegengerechnet
    expect(hh.haeuser.map((z) => z.potenzial?.toString() ?? null)).toEqual(["4800", "-2400", null]);
    expect(hh.potenzial?.toString()).toBe("4800");
    expect(hh.potenzialHaeuser).toBe(2);
    expect(hh.marktMiete?.datum.id).toBe("hh");
  });

  it("vergleicht mit dem Marktfaktor, ersatzweise 100 ÷ Marktrendite; ohne Marktwert unbekannt", () => {
    expect(hh.marktFaktor).toMatchObject({ ausRendite: false });
    expect(hh.wertLautMarktfaktor?.toString()).toBe("900000");
    const klein = staedte.find((s) => s.name === "Kleinstadt")!;
    expect(klein.marktFaktor?.ausRendite).toBe(true);
    expect(klein.marktFaktor?.faktor.toString()).toBe("20");
    expect(klein.wertLautMarktfaktor?.toString()).toBe("120000");
    expect(klein.marktMiete).toBeNull();
    expect(klein.potenzial).toBeNull();
    const ohne = staedte.at(-1)!;
    expect(ohne.marktFaktor).toBeNull();
    expect(ohne.wertLautMarktfaktor).toBeNull();
  });

  it("legt die Stadt auf das Mittel der Hauskoordinaten, sonst unbekannt", () => {
    expect(hh.lage).toEqual({ breite: 53.555, laenge: 9.94, quelle: "haeuser" });
    expect(staedte.find((s) => s.name === "Kleinstadt")!.lage).toBeNull();
    expect(maerkte([haus("9", "München", null, 10, 100, null)], [], stichtag)[0].lage?.quelle).toBe("stadt");
    const p = kartenPunkt(9.94, 53.555);
    expect(p.x).toBeGreaterThan(0);
    expect(p.x).toBeLessThan(KARTE.breite);
    expect(p.y).toBeLessThan(KARTE.hoehe / 2);
  });
});
