import { describe, expect, it } from "vitest";
import { BEDEUTUNG_FARBE, DESIGNS, DESIGN_PALETTE, kontrast, kontrastPaare } from "@/lib/farben";

describe("Kontrast der Design-Paletten (WCAG AA, mindestens 4,5:1)", () => {
  it("Formel stimmt (Schwarz auf Weiß = 21, gleiche Farbe = 1)", () => {
    expect(kontrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(kontrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const d of DESIGNS) {
    it(`${d}: alle Text-/Hintergrund-Paare`, () => {
      const zuSchwach = kontrastPaare(d)
        .map((x) => ({ ...x, wert: Math.round(kontrast(x.text, x.hintergrund) * 100) / 100 }))
        .filter((x) => x.wert < 4.5);
      expect(zuSchwach).toEqual([]);
    });

    it(`${d}: Bedeutungsfarben (rot, grün, ocker) als Text auf der Karte`, () => {
      const karte = DESIGN_PALETTE[d].karte;
      for (const farbe of [BEDEUTUNG_FARBE.negativ, BEDEUTUNG_FARBE.gut, BEDEUTUNG_FARBE.warnung]) expect(kontrast(farbe, karte)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${d}: genau eine Akzentfarbe (Knopf = teal-700 = Export-Akzent)`, () => {
      const p = DESIGN_PALETTE[d];
      expect(p.akzent[700]).toBe(p.knopf);
      expect(p.export.akzent).toBe(p.knopf);
    });
  }
});
