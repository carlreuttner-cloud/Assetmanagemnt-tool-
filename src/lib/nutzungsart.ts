/**
 * Nutzungsarten (Wohnen, Gewerbe, Stellplätze) an einer Stelle: Reihenfolge, Farben und Maß.
 *
 * - Jede Nutzungsart hat in der ganzen App dieselbe Farbe; definiert in src/lib/farben.ts.
 * - Alle Nutzungsarten werden in m² geführt (Carl, 30.11.2026: Stellplätze pro m²); bei Stellplätzen
 *   steht die Stückzahl zusätzlich daneben. Stellplatzflächen gehören nicht zur Wohn- und
 *   Gewerbefläche: sie fließen nicht in die Gesamtfläche, die Leerstandsquote des Hauses oder die
 *   Miete je m² von Wohnen und Gewerbe, haben aber eine eigene Leerstandsquote nach m².
 * - Texte stehen in src/i18n (`nutzungsarten`, `einheitArten`).
 */

export const NUTZUNGSARTEN = ["WOHNUNG", "GEWERBE", "STELLPLATZ"] as const;
export type Nutzungsart = (typeof NUTZUNGSARTEN)[number];

export { NUTZUNGSART_FARBE, NUTZUNGSART_HINTERGRUND } from "./farben";

/** true, wenn die Fläche zur Wohn- und Gewerbefläche zählt (Wohnen, Gewerbe); Stellplätze haben eine eigene Fläche. */
export const inFlaeche = (art: Nutzungsart) => art !== "STELLPLATZ";

/** Wert eines URL-Parameters als Nutzungsart; sonst undefined (= alle). */
export function nutzungsartAus(wert: unknown): Nutzungsart | undefined {
  return NUTZUNGSARTEN.find((a) => a === wert);
}
