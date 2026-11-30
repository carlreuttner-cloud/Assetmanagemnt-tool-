/**
 * Branding je Mandant (reine Funktionen): Farbe prüfen, Kontrast berechnen, Logo-Typ erkennen.
 * Die Akzentfarbe wird für Überschriften und Linien auf weißem Grund verwendet und muss deshalb
 * gut lesbar sein (Kontrast mindestens 4,5 : 1 nach WCAG 2.1, Stufe AA).
 */
export const MIN_KONTRAST = 4.5;
export const MAX_LOGO_KB = 1024;
export const LOGO_TYPEN = ["image/png", "image/jpeg"] as const;
export type LogoTyp = (typeof LOGO_TYPEN)[number];
/** Neutrale Standardfarbe (Schiefer), wenn keine eigene Farbe gesetzt ist */
export const STANDARD_FARBE = "#1e293b";

/** #rgb oder #rrggbb → #rrggbb in Kleinbuchstaben, sonst null. */
export function normalisiereFarbe(eingabe: string): string | null {
  const t = eingabe.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return null;
}

/** Anteile 0–1 je Kanal. */
export function farbeAlsRgb(hex: string): { r: number; g: number; b: number } {
  const n = normalisiereFarbe(hex) ?? STANDARD_FARBE;
  return { r: parseInt(n.slice(1, 3), 16) / 255, g: parseInt(n.slice(3, 5), 16) / 255, b: parseInt(n.slice(5, 7), 16) / 255 };
}

function leuchtdichte(hex: string): number {
  const kanal = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const { r, g, b } = farbeAlsRgb(hex);
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

/** Kontrastverhältnis zweier Farben (1 bis 21). */
export function kontrast(a: string, b: string): number {
  const [h, d] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x);
  return (h + 0.05) / (d + 0.05);
}

/** Logo-Typ aus dem Inhalt (nicht aus dem Dateinamen); nur PNG und JPEG, weil PDFs nur diese einbetten. */
export function logoTyp(daten: Uint8Array): LogoTyp | null {
  if (daten.length >= 8 && daten[0] === 0x89 && daten[1] === 0x50 && daten[2] === 0x4e && daten[3] === 0x47) return "image/png";
  if (daten.length >= 3 && daten[0] === 0xff && daten[1] === 0xd8 && daten[2] === 0xff) return "image/jpeg";
  return null;
}

/** Logo in ein Feld einpassen, Seitenverhältnis bleibt. */
export function einpassen(breite: number, hoehe: number, maxBreite: number, maxHoehe: number) {
  if (breite <= 0 || hoehe <= 0) return { breite: 0, hoehe: 0 };
  const f = Math.min(maxBreite / breite, maxHoehe / hoehe, 1);
  return { breite: breite * f, hoehe: hoehe * f };
}
