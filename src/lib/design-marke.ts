/**
 * Mandanten-Branding und Design zusammenführen (reine Funktionen): Ist eine eigene Farbe gesetzt,
 * ersetzt sie in allen drei Designs die Akzentfarbe. Hellere und dunklere Stufen werden in OKLCH aus
 * ihr gerechnet. Besteht eine Kontrastprüfung nicht (`kontrastFehler`), wird die Farbe schrittweise
 * dunkler gerechnet, bis alle Prüfungen bestehen; dann ist `angepasst` gesetzt (Hinweis unter
 * Einstellungen → Branding). Nur Aussehen, keine Zahlen.
 */
import { DESIGNS, designAttribut, farbSatz, kontrastFehler, paletteVariablen, type Design, type FarbSatz } from "./farben";
import { hexZuOklch, oklchZuHex } from "./farbraum";
import { normalisiereFarbe } from "./branding";

export interface MarkenAkzent {
  design: Design;
  /** helles oder dunkles Farbschema (im Dunkeln wird die Farbe heller gerechnet) */
  schema: "hell" | "dunkel";
  /** Wunschfarbe des Mandanten */
  wunsch: string;
  /** Tatsächlich verwendete Akzentfarbe (= Wunsch oder eine dunklere Stufe) */
  farbe: string;
  angepasst: boolean;
  palette: FarbSatz;
}

/**
 * Akzentskala aus einer Grundfarbe (OKLCH: gleicher Farbton, Helligkeit und Buntheit je Stufe). Im
 * Dunkeln umgekehrt: 50/100/200 sind dunkle Tönungen, 800 heller als die Grundfarbe.
 */
export function akzentStufen(hex: string, schema: "hell" | "dunkel" = "hell"): FarbSatz["akzent"] & { hover: string } {
  const { L, C, h } = hexZuOklch(hex);
  const ton = (l: number, c: number) => oklchZuHex({ L: Math.min(0.99, Math.max(0, l)), C: Math.max(0, c), h });
  if (schema === "dunkel")
    return {
      50: ton(0.27, Math.min(C, 0.035)),
      100: ton(0.31, Math.min(C, 0.05)),
      200: ton(0.4, Math.min(C, 0.07)),
      600: ton(L - 0.04, C),
      700: hex,
      800: ton(L + 0.07, C * 0.8),
      hover: ton(L + 0.04, C),
    };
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

function mitAkzent(p: FarbSatz, hex: string, schema: "hell" | "dunkel"): FarbSatz {
  const s = akzentStufen(hex, schema);
  const { hover, ...akzent } = s;
  return { ...p, akzent, knopf: hex, knopfHover: hover, fokus: hex };
}

/** Palette eines Designs mit der Farbe des Mandanten als Akzent (dunkler gerechnet, falls nötig). */
/**
 * Palette eines Designs mit der Farbe des Mandanten als Akzent. Hell: dunkler gerechnet, falls nötig.
 * Dunkel: die Farbe wird von vornherein hell und etwas weniger gesättigt (mindestens L 0,72, Buntheit
 * höchstens 0,12) und so lange heller gerechnet, bis alle Kontrastprüfungen auf den dunklen Flächen bestehen.
 */
export function markenAkzent(design: Design, wunschFarbe: string, schema: "hell" | "dunkel" = "hell"): MarkenAkzent | null {
  const wunsch = normalisiereFarbe(wunschFarbe);
  if (!wunsch) return null;
  const basis = farbSatz(design, schema);
  const o = hexZuOklch(wunsch);
  const C = schema === "dunkel" ? Math.min(o.C, 0.12) : o.C;
  let L = schema === "dunkel" ? Math.max(o.L, 0.72) : o.L;
  let farbe = schema === "dunkel" && (L !== o.L || C !== o.C) ? oklchZuHex({ L, C, h: o.h }) : wunsch;
  let palette = mitAkzent(basis, farbe, schema);
  for (let i = 0; i < 60 && kontrastFehler(palette).length > 0; i++) {
    L += schema === "dunkel" ? 0.01 : -0.01;
    farbe = oklchZuHex({ L, C, h: o.h });
    palette = mitAkzent(basis, farbe, schema);
  }
  return { design, schema, wunsch, farbe, angepasst: farbe !== wunsch, palette };
}

/** Akzent für alle Designs (helles bzw. dunkles Schema). */
export function markenAkzente(wunschFarbe: string | null | undefined, schema: "hell" | "dunkel" = "hell"): MarkenAkzent[] {
  if (!wunschFarbe) return [];
  return DESIGNS.map((d) => markenAkzent(d, wunschFarbe, schema)).filter((x): x is MarkenAkzent => x !== null);
}

/**
 * CSS, das die Akzent-Variablen je Design mit der Farbe des Mandanten überschreibt. `rahmen` ist der
 * Selektor des App-Rahmens; der Rahmen selbst und Vorschaukarten darin bekommen die Farben.
 */
export function markenCss(akzente: MarkenAkzent[], rahmen: string, dunkel: MarkenAkzent[] = []): string {
  const regeln = (liste: MarkenAkzent[], fs = "") =>
    liste.map((a) => {
      const d = `[data-design="${designAttribut(a.design)}"]${fs}`;
      const v = paletteVariablen(a.palette).filter((x) => /^--color-(teal|knopf|akzent|fokus)/.test(x));
      return `${rahmen}${d},${rahmen} ${d}{${v.join(";")}}`;
    });
  const teile = regeln(akzente);
  // Dunkel (nur Bildschirm; Druck bleibt hell): bei „dunkel“ immer, bei „automatisch“ nur bei dunklem Betriebssystem
  if (dunkel.length > 0)
    teile.push(
      `@media screen{${regeln(dunkel, '[data-farbschema="dunkel"]').join("")}}`,
      `@media screen and (prefers-color-scheme: dark){${regeln(dunkel, '[data-farbschema="automatisch"]').join("")}}`,
    );
  return teile.join("\n");
}
