/**
 * Farbräume für Prüfungen und abgeleitete Farbstufen (reine Funktionen, Server und Browser):
 * sRGB ↔ OKLab/OKLCH (Björn Ottosson 2020), Abstand in OKLab und eine Simulation der
 * Deuteranopie (Rot-Grün-Schwäche) mit der Matrix von Machado, Oliveira und Fernandes (2009,
 * Schweregrad 1,0) im linearen RGB.
 */

export type Rgb = [number, number, number];
export type Oklab = { L: number; a: number; b: number };
export type Oklch = { L: number; C: number; h: number };

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** #rrggbb → lineares RGB (0–1). */
export function hexZuLinear(hex: string): Rgb {
  return [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;
}

/** Lineares RGB → #rrggbb (auf den sRGB-Bereich begrenzt). */
export function linearZuHex(rgb: Rgb): string {
  return (
    "#" +
    rgb
      .map((c) => Math.round(Math.min(1, Math.max(0, gamma(Math.min(1, Math.max(0, c))))) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function linearZuOklab([r, g, b]: Rgb): Oklab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function oklabZuLinear({ L, a, b }: Oklab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export const hexZuOklab = (hex: string) => linearZuOklab(hexZuLinear(hex));

export function hexZuOklch(hex: string): Oklch {
  const { L, a, b } = hexZuOklab(hex);
  return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180) / Math.PI };
}

/** Im sRGB darstellbar? (kleine Toleranz für Rundung) */
function imBereich(rgb: Rgb) {
  return rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
}

/**
 * OKLCH → #rrggbb. Liegt die Farbe außerhalb von sRGB, wird die Buntheit (C) bei gleicher
 * Helligkeit und gleichem Farbton verringert, bis sie darstellbar ist.
 */
export function oklchZuHex({ L, C, h }: Oklch): string {
  const rad = (h * Math.PI) / 180;
  let c = C;
  for (let i = 0; i < 40; i++) {
    const rgb = oklabZuLinear({ L, a: c * Math.cos(rad), b: c * Math.sin(rad) });
    if (imBereich(rgb)) return linearZuHex(rgb);
    c *= 0.92;
  }
  return linearZuHex(oklabZuLinear({ L, a: 0, b: 0 }));
}

/** Euklidischer Abstand zweier Farben in OKLab (0 = gleich, Schwarz–Weiß = 1). */
export function oklabAbstand(x: string, y: string): number {
  const p = hexZuOklab(x);
  const q = hexZuOklab(y);
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
}

/** Simulierte Wahrnehmung bei Deuteranopie (Machado et al. 2009, Schweregrad 1,0). */
export function deuteranopie(hex: string): string {
  const [r, g, b] = hexZuLinear(hex);
  return linearZuHex([0.367322 * r + 0.860646 * g - 0.227968 * b, 0.280085 * r + 0.672501 * g + 0.047413 * b, -0.01182 * r + 0.04294 * g + 0.968881 * b]);
}
