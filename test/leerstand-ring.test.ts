import { describe, expect, it } from "vitest";
import { leerstandRing } from "@/components/nutzungsart";
import { texte } from "@/i18n";
import { DESIGNS, FESTE_FARBEN, NUTZUNGSART_FARBE, VERMIETET_FARBE, farbSatz } from "@/lib/farben";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { ArtSummen } from "@/lib/kennzahlen";
import type { Nutzungsart } from "@/lib/nutzungsart";

const t = texte();
const f = formatierer();
const art = (einheiten: number, leer: number, flaeche: number, leerFlaeche: number): ArtSummen => ({
  einheiten,
  leereEinheiten: leer,
  flaeche: dezimal(flaeche),
  leerFlaeche: dezimal(leerFlaeche),
  sollMonat: dezimal(0),
  istMonat: dezimal(0),
  erwartetLeerMonat: dezimal(0),
});
const daten = (w: ArtSummen, g: ArtSummen, s: ArtSummen): Record<Nutzungsart, ArtSummen> => ({ WOHNUNG: w, GEWERBE: g, STELLPLATZ: s });

describe("Leerstand-Ring", () => {
  it("teilt die gesamte Fläche in vermietet und leer je Nutzungsart", () => {
    const r = leerstandRing(daten(art(10, 2, 800, 100), art(2, 1, 200, 50), art(20, 5, 0, 0)), t, f);
    expect(r.quote?.toString()).toBe("15");
    expect(r.aussen.map((x) => x.schluessel)).toEqual(["vermietet", "WOHNUNG", "GEWERBE"]);
    expect(r.aussen.map((x) => x.anteil)).toEqual([0.85, 0.1, 0.05]);
    expect(r.aussen[0].farbe).toBe(VERMIETET_FARBE);
    expect(r.aussen[1].farbe).toBe(NUTZUNGSART_FARBE.WOHNUNG);
    // Stellplätze nach Stück im inneren Ring, nicht in der Flächenquote
    expect(r.innen.map((x) => x.anteil)).toEqual([0.75, 0.25]);
    expect(r.stellplaetze).toContain("5 von 20 Stück");
    expect(r.keinLeerstand).toBe(false);
  });

  it("zeigt bei 0 % Leerstand einen vollen Ring „vermietet“", () => {
    const r = leerstandRing(daten(art(4, 0, 300, 0), art(0, 0, 0, 0), art(0, 0, 0, 0)), t, f);
    expect(r.keinLeerstand).toBe(true);
    expect(r.aussen).toHaveLength(1);
    expect(r.aussen[0].anteil).toBe(1);
    expect(r.innen).toEqual([]);
  });

  it("lässt die Quote ohne bekannte Fläche unbekannt statt 0", () => {
    const r = leerstandRing(daten(art(0, 0, 0, 0), art(0, 0, 0, 0), art(3, 1, 0, 0)), t, f);
    expect(r.quote).toBeNull();
    expect(r.aussen).toEqual([]);
    expect(r.keinLeerstand).toBe(false);
  });
});

/** Relativer Kontrast nach WCAG 2.x */
function kontrast(a: string, b: string) {
  const l = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [h, d] = [l(a), l(b)].sort((x, y) => y - x);
  return (h + 0.05) / (d + 0.05);
}

describe("Farbpalette", () => {
  it("Nutzungsarten haben auf Weiß und gegen „vermietet“ mindestens 3:1 Kontrast", () => {
    for (const farbe of Object.values(FESTE_FARBEN.hell.nutzung)) {
      expect(kontrast(farbe, "#ffffff")).toBeGreaterThanOrEqual(3);
      expect(kontrast(farbe, FESTE_FARBEN.hell.vermietet)).toBeGreaterThanOrEqual(2.2);
    }
  });

  it("im Dunkeln: Nutzungsarten auf der dunklen Karte jedes Designs mindestens 3:1, gegen „vermietet“ unterscheidbar", () => {
    for (const d of DESIGNS)
      for (const farbe of Object.values(FESTE_FARBEN.dunkel.nutzung)) {
        expect(kontrast(farbe, farbSatz(d, "dunkel").karte)).toBeGreaterThanOrEqual(3);
        expect(kontrast(farbe, FESTE_FARBEN.dunkel.vermietet)).toBeGreaterThanOrEqual(2.2);
      }
  });

  it("die Oberfläche liest die Farben als Variablen (hell/dunkel per CSS)", () => {
    expect(NUTZUNGSART_FARBE.GEWERBE).toBe("var(--fest-nutzung-gewerbe)");
    expect(VERMIETET_FARBE).toBe("var(--fest-vermietet)");
  });
});
