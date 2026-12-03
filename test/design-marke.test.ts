import { describe, expect, it } from "vitest";
import { DESIGNS, kontrastFehler } from "@/lib/farben";
import { hexZuOklch } from "@/lib/farbraum";
import { akzentStufen, markenAkzent, markenAkzente, markenCss } from "@/lib/design-marke";

describe("Mandantenfarbe als Akzent", () => {
  it("dunkle Farbe wird in allen Designs unverändert übernommen", () => {
    for (const d of DESIGNS) {
      const a = markenAkzent(d, "#0b5d1e")!;
      expect(a.farbe).toBe("#0b5d1e");
      expect(a.angepasst).toBe(false);
      expect(a.palette.knopf).toBe("#0b5d1e");
      expect(a.palette.akzent[700]).toBe("#0b5d1e");
      expect(kontrastFehler(a.palette)).toEqual([]);
    }
  });

  it("zu helle Farbe wird dunkler gerechnet, bis alle Kontrastprüfungen bestehen (gleicher Farbton)", () => {
    for (const d of DESIGNS) {
      const a = markenAkzent(d, "#f5c400")!;
      expect(a.angepasst).toBe(true);
      expect(kontrastFehler(a.palette)).toEqual([]);
      expect(hexZuOklch(a.farbe).L).toBeLessThan(hexZuOklch("#f5c400").L);
      expect(Math.abs(hexZuOklch(a.farbe).h - hexZuOklch("#f5c400").h)).toBeLessThan(8);
    }
  });

  it("Stufen in OKLCH: 50/100/200 heller, 800 dunkler, gleicher Farbton", () => {
    const s = akzentStufen("#2463a8");
    const L = (x: string) => hexZuOklch(x).L;
    expect(L(s[50])).toBeGreaterThan(L(s[100]));
    expect(L(s[100])).toBeGreaterThan(L(s[200]));
    expect(L(s[200])).toBeGreaterThan(L(s[600]));
    expect(L(s[600])).toBeGreaterThan(L(s[700]));
    expect(L(s[700])).toBeGreaterThan(L(s[800]));
  });

  it("ungültige oder fehlende Farbe: keine Änderung", () => {
    expect(markenAkzent("WARM", "blau")).toBeNull();
    expect(markenAkzente(null)).toEqual([]);
  });

  it("CSS überschreibt nur Akzent-Variablen, für Rahmen und Vorschauen", () => {
    const css = markenCss(markenAkzente("#0b5d1e"), "#rahmen");
    expect(css).toContain('#rahmen[data-design="warm"],#rahmen [data-design="warm"]');
    expect(css).toContain("--color-teal-700:#0b5d1e");
    expect(css).toContain("--color-akzent:#0b5d1e");
    expect(css).not.toContain("--color-slate-");
    expect(css).not.toContain("--diagramm-");
  });
});
