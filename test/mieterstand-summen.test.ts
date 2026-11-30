import { describe, expect, it } from "vitest";
import { dezimal, type Decimal } from "@/lib/geld";
import { standSummen, summenAusGruppen, type StandGruppe, type StandZeile } from "@/lib/mieterstand";
import type { Nutzungsart } from "@/lib/nutzungsart";

/** Baut dieselben Gruppen, die groupBy(standId, art, leer) in der Datenbank liefert. */
function gruppiere(zeilen: StandZeile[]): StandGruppe[] {
  const felder = ["flaeche", "sollMiete", "istMiete", "erwarteteMiete"] as const;
  const map = new Map<string, StandGruppe>();
  for (const z of zeilen) {
    const key = `${z.art}|${z.leer}`;
    const g = map.get(key) ?? { art: z.art, leer: z.leer, _count: { _all: 0, flaeche: 0, sollMiete: 0, istMiete: 0, erwarteteMiete: 0 }, _sum: { flaeche: null, sollMiete: null, istMiete: null, erwarteteMiete: null } };
    g._count._all++;
    for (const f of felder) {
      const w = z[f];
      if (w === null) continue;
      g._count[f]++;
      g._sum[f] = ((g._sum[f] as Decimal | null) ?? dezimal(0)).plus(w);
    }
    map.set(key, g);
  }
  return [...map.values()];
}

function zeile(art: Nutzungsart, leer: boolean | null, flaeche: string | null, soll: string | null, ist: string | null, erwartet: string | null): StandZeile {
  const d = (x: string | null) => (x === null ? null : dezimal(x));
  return { schluessel: Math.random().toString(), einheit: "x", art, flaeche: d(flaeche), leer, mieter: null, beginn: null, ende: null, sollMiete: d(soll), istMiete: d(ist), nebenkosten: null, erwarteteMiete: d(erwartet) } as StandZeile;
}

describe("Summen eines Mieterlisten-Stands aus der Datenbank", () => {
  const faelle: Record<string, StandZeile[]> = {
    leer: [],
    vollstaendig: [zeile("WOHNUNG", false, "70", "900", "900", null), zeile("WOHNUNG", true, "55", null, null, "700"), zeile("STELLPLATZ", false, null, "80", "80", null)],
    mitLuecken: [
      zeile("WOHNUNG", false, null, "900", "850.5", null),
      zeile("GEWERBE", true, "120", null, null, null),
      zeile("WOHNUNG", null, "60", null, null, null),
      zeile("STELLPLATZ", true, null, null, null, "75"),
    ],
    nurUnbekannt: [zeile("WOHNUNG", false, null, null, null, null)],
  };
  for (const [name, zeilen] of Object.entries(faelle)) {
    it(`gleiche Werte wie standSummen: ${name}`, () => {
      expect(JSON.stringify(summenAusGruppen(gruppiere(zeilen)))).toBe(JSON.stringify(standSummen(zeilen)));
    });
  }
});
