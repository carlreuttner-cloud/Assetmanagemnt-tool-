import { describe, expect, it } from "vitest";
import { BEDEUTUNG_FARBE, DESIGNS, DESIGN_PALETTE, kontrast, kontrastFehler, kontrastPaare } from "@/lib/farben";

describe("Kontrast der Design-Paletten (WCAG 2.1: Text 4,5:1, Fokus-Ring 3:1)", () => {
  it("Formel stimmt (Schwarz auf Weiß = 21, gleiche Farbe = 1)", () => {
    expect(kontrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(kontrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const d of DESIGNS) {
    it(`${d}: alle Paare (Text, Nebentext, Verweis, Akzent auf Seite/Karte/Kachel; Knopf; Seitenleiste; Fokus)`, () => {
      expect(kontrastFehler(d)).toEqual([]);
      const namen = kontrastPaare(d).map((p) => p.name);
      for (const f of ["Seite", "Karte", "Kachel"]) {
        expect(namen).toContain(`Nebentext (slate-500) auf ${f}`);
        expect(namen).toContain(`Verweis (sky-700) auf ${f}`);
        expect(namen).toContain(`Fokus-Ring auf ${f}`);
      }
      expect(namen).toContain("Knopftext auf Knopf");
      expect(namen).toContain("Nebentext (slate-400) auf Seitenleiste");
    });

    it(`${d}: Nebentext (slate-500) mindestens 4,6:1 auf Seite und Karte`, () => {
      const p = DESIGN_PALETTE[d];
      expect(kontrast(p.neutral[500], p.seite)).toBeGreaterThanOrEqual(4.6);
      expect(kontrast(p.neutral[500], p.karte)).toBeGreaterThanOrEqual(4.6);
    });

    it(`${d}: Bedeutungsfarben (rot, grün, ocker) als Text auf Karte und Kachel`, () => {
      const p = DESIGN_PALETTE[d];
      for (const farbe of [BEDEUTUNG_FARBE.negativ, BEDEUTUNG_FARBE.gut, BEDEUTUNG_FARBE.warnung])
        for (const hg of [p.karte, p.kachel]) expect(kontrast(farbe, hg)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${d}: genau eine Akzentfarbe (Knopf = teal-700 = Fokus = Export-Akzent)`, () => {
      const p = DESIGN_PALETTE[d];
      expect(p.akzent[700]).toBe(p.knopf);
      expect(p.fokus).toBe(p.knopf);
      expect(p.export.akzent).toBe(p.knopf);
    });
  }

  it("Klassisch: Verweise im selben Blau wie der Akzent", () => {
    expect(DESIGN_PALETTE.KLASSISCH.verweis[700]).toBe(DESIGN_PALETTE.KLASSISCH.knopf);
  });

  it("Warm: slate-400 erreicht keinen Textkontrast und ist deshalb nur für Linien und Gesperrtes da", () => {
    const p = DESIGN_PALETTE.WARM;
    expect(kontrast(p.neutral[400], p.seite)).toBeLessThan(4.5);
  });
});
