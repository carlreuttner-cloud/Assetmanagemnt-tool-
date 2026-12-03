/**
 * Reine CSS-Klassen ohne Abhängigkeiten. Client-Komponenten importieren von hier statt aus `ui.tsx`,
 * damit die Server-Bausteine (und mit ihnen alle Oberflächentexte) nicht im Browser-Paket landen.
 */
export const rechts = "text-right tabular-nums";
export const zahl = rechts;

const KNOPF = {
  primaer: "bg-knopf text-white hover:bg-knopf-hover",
  sekundaer: "bg-white text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50",
  gefahr: "bg-white text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50",
};
export type KnopfArt = keyof typeof KNOPF;
export const knopfKlasse = (art: KnopfArt = "primaer") =>
  `inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${KNOPF[art]}`;
