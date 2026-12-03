import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import {
  AENDERUNG_FARBE,
  BEDEUTUNG_FARBE,
  BEDEUTUNG_FARBE_FEST,
  DESIGNS,
  FARBSCHEMATA,
  FESTE_FARBEN,
  alsFarbschema,
  farbSatz,
  wirksamesFarbschema,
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
      expect(p.export.akzent).toMatch(/^#[0-9a-f]{6}$/);
      // 3 Designs × hell/dunkel: jede Fassung vollständig mit denselben Feldern
      for (const schema of ["hell", "dunkel"] as const) {
        const f = farbSatz(d, schema);
        for (const w of [
          f.seite,
          f.karte,
          f.kachel,
          f.erhoben,
          f.leiste,
          f.leisteText,
          f.knopf,
          f.knopfHover,
          f.knopfText,
          f.linie,
          f.fokus,
          f.achse.raster,
          f.achse.null,
          f.achse.text,
          ...f.diagramm,
          ...Object.values(f.neutral),
          ...Object.values(f.akzent),
          ...Object.values(f.verweis),
        ])
          expect(w, `${d} ${schema}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(Object.keys(f.neutral)).toHaveLength(11);
        expect(Object.keys(f.akzent)).toEqual(Object.keys(p.akzent));
        expect(Object.keys(f.verweis)).toEqual(Object.keys(p.verweis));
        expect(f.diagramm).toHaveLength(8);
      }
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

  it("Bedeutungsfarben sind in allen Designs gleich: hell unverändert, dunkel einmal für alle Designs", () => {
    const css = designCss();
    // Oberfläche liest Variablen, PDF/Excel feste helle Werte
    expect(BEDEUTUNG_FARBE.negativ).toBe("var(--fest-bedeutung-negativ)");
    expect(NUTZUNGSART_FARBE.WOHNUNG).toBe("var(--fest-nutzung-wohnung)");
    expect(AENDERUNG_FARBE.besser.text).toBe("var(--fest-aenderung-besser-text)");
    expect(BEDEUTUNG_FARBE_FEST.negativ).toBe("#be123c");
    // hell: feste Werte einmal an :root, Tailwind-Reihen für gut/Warnung/schlecht unverändert
    const hell = css.slice(0, css.indexOf("@media"));
    expect(hell).toContain(`--fest-bedeutung-negativ:${FESTE_FARBEN.hell.bedeutung.negativ}`);
    expect(hell).not.toMatch(/--color-(emerald|amber|red|violet)-/);
    // dunkel: dieselbe Fassung, nicht je Design
    expect(css.match(/--color-red-700:/g)).toHaveLength(2); // je einmal für „dunkel“ und „automatisch“
    expect(css).toContain(`--fest-bedeutung-negativ:${FESTE_FARBEN.dunkel.bedeutung.negativ}`);
    expect(Object.keys(FESTE_FARBEN.dunkel)).toEqual(Object.keys(FESTE_FARBEN.hell));
  });

  it("Farbschema: eigene Wahl vor Voreinstellung, sonst hell; Reihenfolge Hell, Dunkel, Automatisch", () => {
    expect(FARBSCHEMATA).toEqual(["HELL", "DUNKEL", "AUTOMATISCH"]);
    expect(wirksamesFarbschema("DUNKEL", "HELL")).toBe("DUNKEL");
    expect(wirksamesFarbschema(null, "AUTOMATISCH")).toBe("AUTOMATISCH");
    expect(wirksamesFarbschema(undefined, null)).toBe("HELL");
    expect(alsFarbschema("dunkel")).toBe("DUNKEL");
    expect(alsFarbschema("lila")).toBeNull();
    const t = texte();
    for (const f of FARBSCHEMATA) {
      expect(t.farbschema[f]).toBeTruthy();
      expect(t.farbschema.tipp[f]).toBeTruthy();
    }
  });

  it("Farbschema-CSS: dunkel je Design, automatisch nur per Media-Query, Druck bleibt hell", () => {
    const css = designCss();
    for (const d of ["klassisch", "modern", "warm"]) {
      expect(css).toContain(`[data-design="${d}"][data-farbschema="dunkel"]{`);
      expect(css).toContain(`[data-design="${d}"][data-farbschema="automatisch"]{`);
    }
    expect(css).toContain(':root[data-farbschema="dunkel"]');
    expect(css).toMatch(/@media screen and \(prefers-color-scheme: dark\)\{[^]*\[data-farbschema="automatisch"\]/);
    expect(css).toContain('[data-farbschema="automatisch"]{color-scheme:light dark}');
    // alles Dunkle steht in @media screen (Druck und „PDF“ über den Druckdialog sind hell)
    const ausserhalb = css.replace(/@media screen[^{]*\{[^]*$/, "");
    expect(ausserhalb).not.toContain("dunkel");
    expect(ausserhalb).not.toContain("automatisch");
    // Seitenleiste behält im Dunkeln die hellen Graustufen
    expect(css).toContain(`[data-design="warm"][data-farbschema="dunkel"] [data-leiste]{--color-slate-50:${DESIGN_PALETTE.WARM.neutral[50]}`);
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
    const c = (kreditId: string, kennzahl: string, wert: string | null, folge = "COVENANT") => ({
      kreditId,
      kennzahl,
      schwellenwert: wert === null ? null : dezimal(wert),
      folge,
    });
    const g = covenantGrenzen([c("a", "LTV", "70"), c("b", "LTV", "65"), c("b", "LTV", "75"), c("c", "LTV", null), c("d", "LTV", "50", "AUSSCHUETTUNGSSPERRE"), c("e", "DSCR", "1.2")], "LTV")!;
    expect(g.von.toString()).toBe("65");
    expect(g.bis.toString()).toBe("75");
    expect(g.anzahl).toBe(2);
    expect(covenantGrenzen([], "DSCR")).toBeNull();
  });
});
