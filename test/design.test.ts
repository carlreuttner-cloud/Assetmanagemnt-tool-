import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import {
  AENDERUNG_FARBE,
  BEDEUTUNG_FARBE,
  DESIGNS,
  DESIGN_PALETTE,
  DESIGN_STANDARD,
  NUTZUNGSART_FARBE,
  designCss,
  wirksamesDesign,
} from "@/lib/farben";
import { covenantGrenzen, verlaufStichtage, vorjahrDatum } from "@/components/kennzahl-verlauf";
import { dezimal } from "@/lib/geld";

describe("Designs", () => {
  it("Reihenfolge Klassisch, Modern, Warm (Schalter, Einstellungen, Vorschau), Klassisch ist Standard", () => {
    expect(DESIGNS).toEqual(["KLASSISCH", "MODERN", "WARM"]);
    expect(DESIGN_STANDARD).toBe("KLASSISCH");
  });

  it("eigene Wahl vor Voreinstellung des Mandanten, sonst Standard", () => {
    expect(wirksamesDesign("WARM", "MODERN")).toBe("WARM");
    expect(wirksamesDesign(null, "MODERN")).toBe("MODERN");
    expect(wirksamesDesign(undefined, null)).toBe(DESIGN_STANDARD);
    expect(wirksamesDesign("UNSINN", "AUCH")).toBe(DESIGN_STANDARD);
  });

  it("jedes Design hat Texte und eine vollständige Palette", () => {
    const t = texte();
    for (const d of DESIGNS) {
      expect(t.design[d]).toBeTruthy();
      const p = DESIGN_PALETTE[d];
      expect(p.diagramm).toHaveLength(8);
      for (const w of [p.seite, p.karte, p.kachel, p.leiste, p.knopf, p.knopfHover, p.knopfText, p.linie, p.fokus, p.export.akzent, ...p.diagramm, ...Object.values(p.neutral), ...Object.values(p.akzent), ...Object.values(p.verweis)])
        expect(w).toMatch(/^#[0-9a-f]{6}$/);
      expect(Object.keys(p.neutral)).toHaveLength(11);
      expect(t.design.untertitel[d]).toBeTruthy();
      expect(t.design.zielgruppe[d]).toBeTruthy();
    }
  });

  it("CSS-Variablen je Design, Standard auch ohne Attribut", () => {
    const css = designCss();
    expect(css).toContain(':root,[data-design="klassisch"]');
    expect(css).toContain('[data-design="warm"]');
    expect(css).toContain('[data-design="modern"]');
    expect(css).toContain("--color-slate-50:#f7f3ec");
    expect(css).toContain("--diagramm-1:");
  });

  it("Bedeutungsfarben sind keine Design-Variablen (in allen Designs gleich)", () => {
    const css = designCss();
    for (const w of [...Object.values(NUTZUNGSART_FARBE), BEDEUTUNG_FARBE.gut, BEDEUTUNG_FARBE.negativ, BEDEUTUNG_FARBE.warnung, AENDERUNG_FARBE.besser.text, AENDERUNG_FARBE.schlechter.text])
      expect(css).not.toContain(w);
    // Tailwind-Reihen für gut/Warnung/schlecht werden nicht überschrieben
    expect(css).not.toMatch(/--color-(emerald|amber|red)-/);
  });
});

describe("Zusätze unter Kennzahlen", () => {
  it("Vorjahrestag", () => {
    expect(vorjahrDatum("2026-12-01")).toBe("2025-12-01");
    expect(vorjahrDatum("2028-02-29")).toBe("2027-02-28");
  });

  it("Verlauf: elf Monatsenden und der Stichtag", () => {
    const s = verlaufStichtage("2026-12-01");
    expect(s).toHaveLength(12);
    expect(s[0]).toBe("2026-01-31");
    expect(s[10]).toBe("2026-11-30");
    expect(s[11]).toBe("2026-12-01");
  });

  it("Covenant-Grenzen: Spanne nur aus Auflagen mit Schwellenwert, Kredite gezählt", () => {
    const c = (kreditId: string, kennzahl: string, wert: string | null, folge = "COVENANT") => ({ kreditId, kennzahl, schwellenwert: wert === null ? null : dezimal(wert), folge });
    const g = covenantGrenzen([c("a", "LTV", "70"), c("b", "LTV", "65"), c("b", "LTV", "75"), c("c", "LTV", null), c("d", "LTV", "50", "AUSSCHUETTUNGSSPERRE"), c("e", "DSCR", "1.2")], "LTV")!;
    expect(g.von.toString()).toBe("65");
    expect(g.bis.toString()).toBe("75");
    expect(g.anzahl).toBe(2);
    expect(covenantGrenzen([], "DSCR")).toBeNull();
  });
});
