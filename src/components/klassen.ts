/**
 * Reine CSS-Klassen ohne Abhängigkeiten. Client-Komponenten importieren von hier statt aus `ui.tsx`,
 * damit die Server-Bausteine (und mit ihnen alle Oberflächentexte) nicht im Browser-Paket landen.
 */
export const rechts = "text-right tabular-nums";
export const zahl = rechts;

const KNOPF = {
  primaer: "bg-knopf text-knopf-text hover:bg-knopf-hover active:bg-akzent",
  sekundaer: "bg-white text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 active:bg-slate-100",
  gefahr: "bg-white text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50 active:bg-red-100",
};
export type KnopfArt = keyof typeof KNOPF;
export const knopfKlasse = (art: KnopfArt = "primaer") =>
  `inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${KNOPF[art]}`;

/** Knöpfe der Werkzeugleiste oben (Exportieren, Stichtage und Quellen, Bearbeiten, Präsentation). */
export const WERKZEUG_KNOPF =
  "inline-flex shrink-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors duration-150 hover:bg-slate-50 active:bg-slate-100 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50";

/** Segment-Schalter (z. B. Stichtag-Schnellwahl, Design): Rahmen und Segment je nach Zustand. */
export const SEGMENT_RAHMEN = "inline-flex shrink-0 rounded-md bg-white p-0.5 ring-1 ring-inset ring-slate-200";
export const segmentKlasse = (an: boolean) =>
  `rounded px-2.5 py-1 text-sm whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none ${an ? "bg-knopf font-medium text-knopf-text" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100"}`;
