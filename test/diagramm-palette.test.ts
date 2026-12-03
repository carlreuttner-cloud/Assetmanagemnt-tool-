import { describe, expect, it } from "vitest";
import { DESIGNS, farbSatz, kontrast } from "@/lib/farben";
import { deuteranopie, oklabAbstand } from "@/lib/farbraum";

/**
 * Diagrammpaletten je Design (Aufgabe: WCAG 1.4.11 und Farbenschwäche): jede Farbe mindestens 3:1
 * zur Karte; alle Paare in OKLab mindestens MIN_ABSTAND auseinander, nach Simulation der
 * Deuteranopie (Machado 2009) mindestens MIN_ABSTAND_DEUTAN. Zum Vergleich: der kleinste Abstand,
 * den das Auge sicher unterscheidet, liegt in OKLab bei etwa 0,02.
 */
const MIN_ABSTAND = 0.1;
const MIN_ABSTAND_DEUTAN = 0.06;

describe("Farbraum", () => {
  it("Abstand: gleich = 0, Schwarz–Weiß = 1", () => {
    expect(oklabAbstand("#123456", "#123456")).toBe(0);
    expect(oklabAbstand("#000000", "#ffffff")).toBeCloseTo(1, 2);
  });
  it("Deuteranopie lässt Grau unverändert und rückt Rot und Grün zusammen", () => {
    expect(deuteranopie("#808080")).toBe("#808080");
    expect(oklabAbstand(deuteranopie("#d62728"), deuteranopie("#2ca02c"))).toBeLessThan(oklabAbstand("#d62728", "#2ca02c") / 2);
  });
});

describe("Diagrammpaletten", () => {
  for (const d of DESIGNS)
    for (const schema of ["hell", "dunkel"] as const) {
      const p = farbSatz(d, schema);
      const name = `${d} ${schema}`;
      it(`${name}: 8 verschiedene Farben, jede mindestens 3:1 zur Karte`, () => {
        expect(p.diagramm).toHaveLength(8);
        expect(new Set(p.diagramm).size).toBe(8);
        for (const f of p.diagramm) expect(kontrast(f, p.karte), f).toBeGreaterThanOrEqual(3);
        for (const f of p.diagramm) expect(kontrast(f, p.kachel), f).toBeGreaterThanOrEqual(3);
      });
      it(`${name}: alle Paare deutlich verschieden, auch bei Deuteranopie`, () => {
        const zuNah: string[] = [];
        for (let i = 0; i < 8; i++)
          for (let j = i + 1; j < 8; j++) {
            const [a, b] = [p.diagramm[i], p.diagramm[j]];
            if (oklabAbstand(a, b) < MIN_ABSTAND) zuNah.push(`${a}/${b} normal`);
            if (oklabAbstand(deuteranopie(a), deuteranopie(b)) < MIN_ABSTAND_DEUTAN) zuNah.push(`${a}/${b} Deuteranopie`);
          }
        expect(zuNah).toEqual([]);
      });
      it(`${name}: Achsenbeschriftung in der Nebentextfarbe, Raster heller als die Linien`, () => {
        expect(p.achse.text).toBe(p.neutral[500]);
        expect(kontrast(p.achse.raster, p.karte)).toBeLessThan(kontrast(p.linie, p.karte) + 0.05);
      });
    }
});
