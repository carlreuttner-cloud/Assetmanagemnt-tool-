/**
 * Form-, Schrift-, Dichte- und Bewegungs-Tokens der Designs. Die Werte stehen nur in den Regeln
 * `[data-design=…]` in src/app/globals.css (Test test/design-tokens.test.ts prüft, dass jedes Design
 * jedes Token setzt); Farben stehen in src/lib/farben.ts (`DESIGN_PALETTE`).
 */
export const FORM_TOKENS = [
  // Schrift: Familien (nur Systemschriften), Skala, Gewichte, Ziffern
  "--schrift-titel",
  "--schrift-text",
  "--schrift-kennzahl",
  "--groesse-seitentitel",
  "--groesse-abschnitt",
  "--groesse-kartentitel",
  "--groesse-text",
  "--groesse-klein",
  "--groesse-kennzahl",
  "--groesse-kennzahl-gross",
  "--gewicht-seitentitel",
  "--gewicht-abschnitt",
  "--gewicht-kennzahl",
  "--laufweite-seitentitel",
  "--ziffern-titel",
  "--tabelle-kopf-schreibweise",
  "--tabelle-kopf-laufweite",
  // Dichte
  "--tabelle-zeile",
  "--abstand-karte",
  "--abstand-kachel",
  "--abstand-kacheln",
  // Form
  "--radius-klein",
  "--radius-gross",
  "--rahmen",
  "--schatten",
  // Bewegung
  "--dauer",
] as const;
