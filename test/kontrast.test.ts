import { describe, expect, it } from "vitest";
import { BEDEUTUNG_SKALEN_DUNKEL, DESIGNS, DESIGN_PALETTE, FESTE_FARBEN, farbSatz, kontrast, kontrastFehler, kontrastPaare } from "@/lib/farben";

const SCHEMATA = ["hell", "dunkel"] as const;

describe("Kontrast der Design-Paletten (WCAG 2.1: Text 4,5:1, Fokus-Ring 3:1)", () => {
  it("Formel stimmt (Schwarz auf Weiß = 21, gleiche Farbe = 1)", () => {
    expect(kontrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(kontrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const d of DESIGNS)
    for (const schema of SCHEMATA) {
      const p = farbSatz(d, schema);
      const name = `${d} ${schema}`;
      it(`${name}: alle Paare (Text, Nebentext, Verweis, Akzent auf Seite/Karte/Kachel; Knopf; Seitenleiste; Menü; Fokus)`, () => {
        expect(kontrastFehler(d, schema)).toEqual([]);
        const namen = kontrastPaare(d, schema).map((x) => x.name);
        for (const f of ["Seite", "Karte", "Kachel"]) {
          expect(namen).toContain(`Nebentext (slate-500) auf ${f}`);
          expect(namen).toContain(`Verweis (sky-700) auf ${f}`);
          expect(namen).toContain(`Akzent-Text (teal-700) auf ${f}`);
          expect(namen).toContain(`Fokus-Ring auf ${f}`);
        }
        expect(namen).toContain("Knopftext auf Knopf");
        expect(namen).toContain("Nebentext (slate-400) auf Seitenleiste");
      });

      it(`${name}: Nebentext (slate-500) mindestens 4,6:1 auf Seite und Karte`, () => {
        expect(kontrast(p.neutral[500], p.seite)).toBeGreaterThanOrEqual(4.6);
        expect(kontrast(p.neutral[500], p.karte)).toBeGreaterThanOrEqual(4.6);
      });

      it(`${name}: Bedeutungsfarben (rot, grün, ocker, violett) als Text auf Karte und Kachel mindestens 4,5:1`, () => {
        const b = FESTE_FARBEN[schema].bedeutung;
        for (const farbe of [b.negativ, b.gut, b.warnung, ...(schema === "dunkel" ? [b.variabel, b.summe] : [])])
          for (const hg of [p.karte, p.kachel]) expect(kontrast(farbe, hg), `${farbe} auf ${hg}`).toBeGreaterThanOrEqual(4.5);
      });

      it(`${name}: genau eine Akzentfarbe (Knopf = teal-700 = Fokus)`, () => {
        expect(p.akzent[700]).toBe(p.knopf);
        expect(p.fokus).toBe(p.knopf);
        if (schema === "hell") expect(DESIGN_PALETTE[d].export.akzent).toBe(p.knopf);
      });
    }

  for (const d of DESIGNS) {
    const p = farbSatz(d, "dunkel");
    it(`${d} dunkel: Tailwind-Reihen für Bedeutung als Text auf Karte, Kachel und ihren eigenen Flächen`, () => {
      const fehler: string[] = [];
      for (const [reihe, sk] of Object.entries(BEDEUTUNG_SKALEN_DUNKEL)) {
        for (const stufe of [600, 700, 800, 900] as const) for (const hg of [p.seite, p.karte, p.kachel]) if (kontrast(sk[stufe], hg) < 4.5) fehler.push(`${reihe}-${stufe} auf ${hg}`);
        for (const [t, h] of [
          [700, 50],
          [800, 50],
          [900, 50],
          [700, 100],
          [800, 100],
          [900, 100],
          [800, 200],
          [900, 200],
        ] as const)
          if (kontrast(sk[t], sk[h]) < 4.5) fehler.push(`${reihe}-${t} auf ${reihe}-${h}`);
      }
      expect(fehler).toEqual([]);
    });
    it(`${d} dunkel: Änderungs- und Rückstandsfarben lesbar (Text auf eigener Fläche und auf der Karte)`, () => {
      const f = FESTE_FARBEN.dunkel;
      for (const x of [...Object.values(f.aenderung), ...Object.values(f.rueckstand)]) {
        expect(kontrast(x.text, x.hintergrund)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(x.text, p.karte)).toBeGreaterThanOrEqual(4.5);
      }
      for (const w of Object.values(f.nutzung)) expect(kontrast(w, p.karte)).toBeGreaterThanOrEqual(3);
    });
    it(`${d} dunkel: kein reines Schwarz oder Weiß, Karte heller als Seite, Menüs heller als Karte`, () => {
      for (const w of [p.seite, p.karte, p.kachel, p.erhoben, p.leiste, p.neutral[900], p.neutral[950], p.leisteText]) expect(["#000000", "#ffffff"]).not.toContain(w);
      const L = (x: string) => kontrast(x, "#000000");
      expect(L(p.karte)).toBeGreaterThan(L(p.seite));
      expect(L(p.erhoben)).toBeGreaterThan(L(p.karte));
      expect(L(p.leiste)).toBeLessThan(L(p.seite));
    });
  }

  it("Klassisch: Verweise im selben Blau wie der Akzent (hell und dunkel)", () => {
    expect(DESIGN_PALETTE.KLASSISCH.verweis[700]).toBe(DESIGN_PALETTE.KLASSISCH.knopf);
    expect(DESIGN_PALETTE.KLASSISCH.dunkel.verweis[700]).toBe(DESIGN_PALETTE.KLASSISCH.dunkel.knopf);
  });

  it("Warm: slate-400 erreicht keinen Textkontrast und ist deshalb nur für Linien und Gesperrtes da", () => {
    const p = DESIGN_PALETTE.WARM;
    expect(kontrast(p.neutral[400], p.seite)).toBeLessThan(4.5);
  });
});
