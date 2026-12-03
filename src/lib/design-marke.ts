/**
 * Mandanten-Branding und Design zusammenführen (reine Funktionen): Ist eine eigene Farbe gesetzt,
 * ersetzt sie in allen drei Designs die Akzentfarbe. Hellere und dunklere Stufen werden in OKLCH aus
 * ihr gerechnet. Besteht eine Kontrastprüfung nicht (`kontrastFehler`), wird die Farbe schrittweise
 * dunkler gerechnet, bis alle Prüfungen bestehen; dann ist `angepasst` gesetzt (Hinweis unter
 * Einstellungen → Branding). Nur Aussehen, keine Zahlen.
 */
import { DESIGNS, DESIGN_PALETTE, designAttribut, kontrastFehler, paletteVariablen, type Design, type DesignPalette } from "./farben";
import { hexZuOklch, oklchZuHex } from "./farbraum";
import { normalisiereFarbe } from "./branding";

export interface MarkenAkzent {
  design: Design;
  /** Wunschfarbe des Mandanten */
  wunsch: string;
  /** Tatsächlich verwendete Akzentfarbe (= Wunsch oder eine dunklere Stufe) */
  farbe: string;
  angepasst: boolean;
  palette: DesignPalette;
}

/** Akzentskala aus einer Grundfarbe (OKLCH: gleicher Farbton, Helligkeit und Buntheit je Stufe). */
export function akzentStufen(hex: string): DesignPalette["akzent"] & { hover: string } {
  const { L, C, h } = hexZuOklch(hex);
  const ton = (l: number, c: number) => oklchZuHex({ L: Math.min(0.99, Math.max(0, l)), C: Math.max(0, c), h });
  return {
    50: ton(0.97, Math.min(C, 0.025)),
    100: ton(0.935, Math.min(C, 0.045)),
    200: ton(0.87, Math.min(C, 0.08)),
    600: ton(L + 0.06, C),
    700: hex,
    800: ton(L - 0.07, C),
    hover: ton(L - 0.04, C),
  };
}

function mitAkzent(p: DesignPalette, hex: string): DesignPalette {
  const s = akzentStufen(hex);
  const { hover, ...akzent } = s;
  return { ...p, akzent, knopf: hex, knopfHover: hover, fokus: hex };
}

/** Palette eines Designs mit der Farbe des Mandanten als Akzent (dunkler gerechnet, falls nötig). */
export function markenAkzent(design: Design, wunschFarbe: string): MarkenAkzent | null {
  const wunsch = normalisiereFarbe(wunschFarbe);
  if (!wunsch) return null;
  const basis = DESIGN_PALETTE[design];
  const { C, h } = hexZuOklch(wunsch);
  let farbe = wunsch;
  let palette = mitAkzent(basis, farbe);
  let L = hexZuOklch(wunsch).L;
  for (let i = 0; i < 60 && kontrastFehler(palette).length > 0; i++) {
    L -= 0.01;
    farbe = oklchZuHex({ L, C, h });
    palette = mitAkzent(basis, farbe);
  }
  return { design, wunsch, farbe, angepasst: farbe !== wunsch, palette };
}

/** Akzent für alle Designs. */
export function markenAkzente(wunschFarbe: string | null | undefined): MarkenAkzent[] {
  if (!wunschFarbe) return [];
  return DESIGNS.map((d) => markenAkzent(d, wunschFarbe)).filter((x): x is MarkenAkzent => x !== null);
}

/**
 * CSS, das die Akzent-Variablen je Design mit der Farbe des Mandanten überschreibt. `rahmen` ist der
 * Selektor des App-Rahmens; der Rahmen selbst und Vorschaukarten darin bekommen die Farben.
 */
export function markenCss(akzente: MarkenAkzent[], rahmen: string): string {
  return akzente
    .map((a) => {
      const sel = `${rahmen}[data-design="${designAttribut(a.design)}"],${rahmen} [data-design="${designAttribut(a.design)}"]`;
      const v = paletteVariablen(a.palette).filter((x) => /^--color-(teal|knopf|akzent|fokus)/.test(x));
      return `${sel}{${v.join(";")}}`;
    })
    .join("\n");
}
