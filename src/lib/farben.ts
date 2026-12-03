/**
 * Alle Farben für Diagramme und Kennzeichnungen an einer Stelle.
 *
 * Nutzungsarten haben in der ganzen App immer dieselbe Farbe: gedeckt, nicht zu hell und auf
 * Weiß gut lesbar. Blau, Ocker und Pflaume sind gedämpfte Töne der für Farbenschwache
 * unterscheidbaren Okabe-Ito-Reihe (Blau, Orange, Rotviolett) und haben auf Weiß mindestens
 * 3:1 Kontrast. Für die Unterscheidung steht immer zusätzlich der Text daneben.
 */
import type { Nutzungsart } from "./nutzungsart";

/** Kräftige, gedeckte Farbe je Nutzungsart (Diagramme, Punkte, Ränder). */
export const NUTZUNGSART_FARBE: Record<Nutzungsart, string> = {
  WOHNUNG: "#3d6f99", // gedecktes Blau
  GEWERBE: "#a86d2a", // Ocker
  STELLPLATZ: "#955b84", // Pflaume
};

/** Helle Tönung derselben Farbe (Hintergrund von Marken). */
export const NUTZUNGSART_HINTERGRUND: Record<Nutzungsart, string> = {
  WOHNUNG: "#e6eef5",
  GEWERBE: "#f6ece0",
  STELLPLATZ: "#f3e8f0",
};

/** Ruhige, neutrale Farbe für den vermieteten Teil im Ringdiagramm (deutlich heller als die Nutzungsarten). */
export const VERMIETET_FARBE = "#d3dae3";

/** Rand bzw. Platzhalter, z. B. Ring ohne bekannte Fläche. */
export const NEUTRAL_FARBE = "#cbd5e1";

/**
 * Reihenfolge der Farben für allgemeine Diagramme (Kredite, Gesellschaften …) in der Oberfläche:
 * CSS-Variablen, deren Werte je Design unten in `DESIGN_PALETTE` stehen. Für PDF/Excel feste Werte
 * über `diagrammFarbenFuer(design)`.
 */
export const DIAGRAMM_FARBEN = Array.from({ length: 8 }, (_, i) => `var(--diagramm-${i + 1})`);

/**
 * Symbol je Linie (zusätzlich zur Farbe, damit Linien auch ohne Farbsehen unterscheidbar sind):
 * am Linienende, in der Legende und an einzelnen Punkten. Gestrichelt bleibt für Vergleichs- und
 * Teilwerte reserviert und dient nicht zur Unterscheidung.
 */
export const LINIEN_SYMBOLE = ["kreis", "quadrat", "dreieck", "raute", "plus", "dreieckUnten", "kreuz", "fuenfeck"] as const;
export type LinienSymbol = (typeof LINIEN_SYMBOLE)[number];

/** Farbe und Symbol der i-ten Linie. Ab der neunten Linie wiederholen sich die Farben mit anderem Symbol. */
export function linienStil(i: number): { farbe: string; symbol: LinienSymbol } {
  const n = DIAGRAMM_FARBEN.length;
  return { farbe: DIAGRAMM_FARBEN[i % n], symbol: LINIEN_SYMBOLE[(i + Math.floor(i / n)) % LINIEN_SYMBOLE.length] };
}

/**
 * Gedämpfte Farben für Änderungen zwischen zwei Ständen: Text und heller Hintergrund.
 * Die Bedeutung steht immer zusätzlich als Pfeil und im Tooltip, damit sie ohne Farbe lesbar ist.
 */
export const AENDERUNG_FARBE = {
  besser: { text: "#2f6b4a", hintergrund: "#e5f1ea", rand: "#a9cdb7" }, // gedecktes Grün
  schlechter: { text: "#9a4038", hintergrund: "#f7e7e4", rand: "#deb3ac" }, // gedämpftes Ziegelrot
  neutral: { text: "#3f5f7f", hintergrund: "#e7edf4", rand: "#b3c3d6" }, // Schieferblau
} as const;

/**
 * Entwicklung eines Mietrückstands zum Vergleichsmonat: gestiegen = gedämpftes Rot, gesunken bzw.
 * ausgeglichen = Grün, unverändert = neutral, „neu“ mit eigener Markierung (Ocker), unbekannt = grau.
 * Pfeil und Text stehen immer daneben, damit die Bedeutung ohne Farbe lesbar ist.
 */
export const RUECKSTAND_FARBE = {
  schlechter: AENDERUNG_FARBE.schlechter,
  besser: AENDERUNG_FARBE.besser,
  neutral: { text: "#475569", hintergrund: "#f1f5f9", rand: "#cbd5e1" }, // Schiefergrau
  neu: { text: "#8a5413", hintergrund: "#fbf0dc", rand: "#e4c48f" }, // Ocker
  unbekannt: { text: "#64748b", hintergrund: "#ffffff", rand: "#cbd5e1" },
} as const;

/** Achsen und Raster in Diagrammen (Oberfläche, je Design; feste Werte für PDF über `achseFarbeFuer`). */
export const ACHSE_FARBE = { raster: "var(--achse-raster)", null: "var(--achse-null)", text: "var(--achse-text)" } as const;

/** Bedeutungsfarben in Diagrammen (gleiche Töne wie die ersten Diagrammfarben bzw. Tailwind-Paletten). */
export const BEDEUTUNG_FARBE = {
  negativ: "#be123c", // z. B. negativer Wert, Abzug, fällige Zinsbindung
  gut: "#0f766e",
  warnung: "#b45309", // z. B. Mindestliquidität
  variabel: "#7c3aed",
  summe: "#334155", // dunkles Schiefer für Summen und Gesamtlinien
  unbekannt: "#94a3b8",
  vergleich: "#64748b", // gestrichelte Vergleichslinie (Basis)
} as const;

/** Entwurf (Schraffur bzw. Legende). */
export const ENTWURF_FARBE = { schraffur: "#ccfbf1", legende: "#99f6e4" } as const;

/** Kurzes Hervorheben eines Sprungziels. */
export const SPRUNGZIEL_FARBE = "#fef9c3";

/** Übersichtskarte „Märkte“: Landfläche und Schrift auf den Stadtkreisen. */
export const KARTEN_FARBE = { land: "#f8fafc", schrift: "#ffffff" } as const;

/** Zahlungen in Diagrammen: Ist (gebucht) kräftig, Plan hell. */
export const ZAHLUNG_FARBE = { ist: "#0f766e", plan: "#99d5cf" } as const;

// ---------------------------------------------------------------------------------------------
// Designs (umschaltbar je Benutzer, Voreinstellung je Mandant): nur Farben, Schrift und Abstände.
// Zahlen, Berechnungen und Inhalte sind in allen Designs gleich. Bedeutungsfarben (Nutzungsarten,
// gut/schlecht/Warnung, Änderungen) bleiben in allen Designs identisch und stehen oben.
// ---------------------------------------------------------------------------------------------

export const DESIGNS = ["KLASSISCH", "WARM", "MODERN"] as const;
export type Design = (typeof DESIGNS)[number];
export const DESIGN_STANDARD: Design = "KLASSISCH";

type Skala = Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950, string>;
type Teilskala = Partial<Skala>;

export interface DesignPalette {
  /** Graustufen der Oberfläche (ersetzen die Tailwind-Reihe „slate“); fehlt = Tailwind-Standard */
  neutral?: Skala;
  /** Akzent (ersetzt „teal“): aktive Elemente, Sortierpfeil, Fokus */
  akzent: Teilskala;
  /** Verweise und Info-Hinweise (ersetzt „sky“) */
  verweis: Teilskala;
  /** Flächen: Seite, Karten (ersetzt „white“ als Hintergrund), Seitenleiste */
  seite: string;
  karte: string;
  leiste: string;
  /**
   * Die eine Akzentfarbe des Designs: Hauptknöpfe, Links, aktive Reiter und Fokus (`--color-akzent`).
   * `akzent[700]` (Tailwind „teal-700“, von vielen Links benutzt) muss denselben Wert haben (Test).
   */
  knopf: string;
  knopfHover: string;
  /** feine Linien (Kartenrand, Tabellenlinien) */
  linie: string;
  /**
   * Diagrammreihen (allgemein, ohne Bedeutung): acht klar unterscheidbare Farbtöne, angelehnt an
   * Okabe-Ito und Tableau 10, je Design abgestimmt; jede hat mindestens 3:1 Kontrast zur Karte (Test).
   */
  diagramm: string[];
  achse: { raster: string; null: string; text: string };
  /** Modern: dezente Tönung je Kennzahl-Kachel (der Reihe nach) */
  kachelToene: string[];
  /** PDF und Excel: Akzentfarbe der Überschriften, Linien und Kopfzeilen */
  export: { akzent: string; linie: string; kopfHintergrund: string; kopfText: string; titelSerif: boolean };
}

export const DESIGN_PALETTE: Record<Design, DesignPalette> = {
  /** Klassisch: viel Weiß, Dunkelblau als Akzent, feine graue Linien (ruhig wie Bank-Software). */
  KLASSISCH: {
    akzent: { 50: "#eef2f8", 100: "#dbe3ef", 200: "#b9c7dd", 600: "#24467d", 700: "#1d3a6a", 800: "#172f56" },
    verweis: { 50: "#f1f5fb", 100: "#e1e9f5", 200: "#c6d4ea", 700: "#1f4b8a", 800: "#1a3f74", 900: "#14315a" },
    seite: "#f9fafb",
    karte: "#ffffff",
    leiste: "#14213a",
    knopf: "#1d3a6a",
    knopfHover: "#24467d",
    linie: "#e3e7ee",
    diagramm: ["#1d3a6a", "#c26a0e", "#2f86c0", "#8b55a8", "#2e8b7e", "#c2456e", "#5f6b7d", "#8a6a2e"],
    achse: { raster: "#e6e9ef", null: "#94a3b8", text: "#64748b" },
    kachelToene: [],
    export: { akzent: "#1d3a6a", linie: "#d5dbe5", kopfHintergrund: "#eef2f8", kopfText: "#1d3a6a", titelSerif: false },
  },
  /** Warm: Sand- und Steintöne, Bronze als Akzent, Serifenschrift für Seitentitel (wie eine Privatbank). */
  WARM: {
    neutral: {
      50: "#f7f3ec",
      100: "#efe9df",
      200: "#e2d9cb",
      300: "#cdc1ae",
      400: "#a39784",
      500: "#736859",
      600: "#5c5347",
      700: "#463f36",
      800: "#322c25",
      900: "#221e19",
      950: "#15120f",
    },
    akzent: { 50: "#f6efe4", 100: "#ecdfca", 200: "#dcc4a0", 600: "#8a6635", 700: "#74552b", 800: "#5e4423" },
    verweis: { 50: "#f7f1e7", 100: "#efe3d0", 200: "#e0cba9", 700: "#7a5627", 800: "#654621", 900: "#4b341a" },
    seite: "#f3eee5",
    karte: "#fffdf9",
    leiste: "#29231c",
    knopf: "#74552b",
    knopfHover: "#8a6635",
    linie: "#e4dacb",
    diagramm: ["#74552b", "#3f6f8f", "#c0621f", "#5f7a2e", "#8e5a7e", "#2f8580", "#a9763a", "#4a4540"],
    achse: { raster: "#e8dfd1", null: "#a39784", text: "#736859" },
    kachelToene: [],
    export: { akzent: "#74552b", linie: "#e0d5c4", kopfHintergrund: "#f3ece0", kopfText: "#5e4423", titelSerif: true },
  },
  /** Modern: weiß und luftig, große Kennzahlen in sanft getönten Karten, runde Ecken. */
  MODERN: {
    akzent: { 50: "#eef2ff", 100: "#e0e7ff", 200: "#c7d2fe", 600: "#4f46e5", 700: "#4338ca", 800: "#3730a3" },
    verweis: { 50: "#eef2ff", 100: "#e0e7ff", 200: "#c7d2fe", 700: "#4338ca", 800: "#3730a3", 900: "#312e81" },
    seite: "#ffffff",
    karte: "#ffffff",
    leiste: "#111827",
    knopf: "#4338ca",
    knopfHover: "#4f46e5",
    linie: "#eceff4",
    diagramm: ["#4338ca", "#d4621a", "#0a82c4", "#b026c2", "#0e8f8f", "#d0457f", "#5b6b80", "#5f8a1f"],
    achse: { raster: "#eef1f5", null: "#94a3b8", text: "#64748b" },
    kachelToene: ["#eef2ff", "#ecf6fd", "#f4effd", "#ebf7f8", "#fbf3ea", "#f1f3f6"],
    export: { akzent: "#4338ca", linie: "#e2e6ee", kopfHintergrund: "#eef2ff", kopfText: "#3730a3", titelSerif: false },
  },
};

/** Gültiges Design oder null. */
export function alsDesign(w: string | null | undefined): Design | null {
  return DESIGNS.includes(w as Design) ? (w as Design) : null;
}

/** Wirksames Design: eigene Wahl des Benutzers, sonst Voreinstellung des Mandanten, sonst Standard. */
export function wirksamesDesign(eigene: string | null | undefined, voreinstellung: string | null | undefined): Design {
  return alsDesign(eigene) ?? alsDesign(voreinstellung) ?? DESIGN_STANDARD;
}

/** Wert des Attributs `data-design` (klein geschrieben). */
export const designAttribut = (d: Design) => d.toLowerCase();

/**
 * CSS-Variablen aller Designs (eingebunden im Wurzel-Layout). Überschreibt die Tailwind-Reihen
 * slate/teal/sky und „white“ je Design, damit bestehende Klassen ohne Änderung das Design übernehmen,
 * und setzt eigene Variablen für Seite, Seitenleiste, Knopf, Linien, Diagramme und Kachel-Tönung.
 * Ohne `data-design` gilt das Standarddesign.
 */
export function designCss(): string {
  return DESIGNS.map((d) => {
    const p = DESIGN_PALETTE[d];
    const v: string[] = [];
    if (p.neutral) for (const [k, w] of Object.entries(p.neutral)) v.push(`--color-slate-${k}:${w}`);
    for (const [k, w] of Object.entries(p.akzent)) v.push(`--color-teal-${k}:${w}`);
    for (const [k, w] of Object.entries(p.verweis)) v.push(`--color-sky-${k}:${w}`);
    v.push(`--color-white:${p.karte}`, `--color-seite:${p.seite}`, `--color-leiste:${p.leiste}`, `--color-knopf:${p.knopf}`, `--color-knopf-hover:${p.knopfHover}`, `--color-akzent:${p.knopf}`, `--color-linie:${p.linie}`);
    p.diagramm.forEach((w, i) => v.push(`--diagramm-${i + 1}:${w}`));
    v.push(`--achse-raster:${p.achse.raster}`, `--achse-null:${p.achse.null}`, `--achse-text:${p.achse.text}`);
    p.kachelToene.forEach((w, i) => v.push(`--kachel-ton-${i + 1}:${w}`));
    const auswahl = d === DESIGN_STANDARD ? `:root,[data-design="${designAttribut(d)}"]` : `[data-design="${designAttribut(d)}"]`;
    return `${auswahl}{${v.join(";")}}`;
  }).join("\n");
}

/** Diagrammfarben als feste Werte (PDF, Excel), passend zum Design. */
export const diagrammFarbenFuer = (d: Design) => DESIGN_PALETTE[d].diagramm;
/** Achsenfarben als feste Werte (PDF), passend zum Design. */
export const achseFarbeFuer = (d: Design) => DESIGN_PALETTE[d].achse;

/**
 * Tailwind-Standard der Graustufen „slate“ (als Hex), für Designs ohne eigene `neutral`-Reihe.
 * Nur für Prüfungen (Kontrast) und feste Ausgaben; die Oberfläche nutzt die Tailwind-Variablen.
 */
export const SLATE_STANDARD = { 300: "#cad5e2", 400: "#90a1b9", 500: "#62748e", 600: "#45556c", 700: "#314158", 900: "#0f172b" } as const;

/** Relative Leuchtdichte nach WCAG 2.x. */
function leuchtdichte(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis zweier Farben (#rrggbb) nach WCAG 2.x, 1 bis 21. */
export function kontrast(a: string, b: string): number {
  const [x, y] = [leuchtdichte(a), leuchtdichte(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Text-/Hintergrund-Paare eines Designs, die mindestens 4,5:1 erreichen müssen (WCAG AA für Text):
 * Fließ- und Nebentext, Links und Akzent auf Seite und Karte, Knopftext, Achsenbeschriftung, Seitenleiste.
 */
export function kontrastPaare(d: Design): Array<{ name: string; text: string; hintergrund: string }> {
  const p = DESIGN_PALETTE[d];
  const n = p.neutral ?? SLATE_STANDARD;
  const paare: Array<[string, string, string]> = [];
  for (const [flaeche, hg] of [
    ["Karte", p.karte],
    ["Seite", p.seite],
  ] as const) {
    paare.push([`Nebentext (slate-500) auf ${flaeche}`, n[500], hg]);
    paare.push([`Text (slate-600) auf ${flaeche}`, n[600], hg]);
    paare.push([`Text (slate-700) auf ${flaeche}`, n[700], hg]);
    paare.push([`Akzent/Links auf ${flaeche}`, p.knopf, hg]);
    paare.push([`Akzent 700 (teal-700) auf ${flaeche}`, p.akzent[700]!, hg]);
    paare.push([`Verweis (sky-700) auf ${flaeche}`, p.verweis[700]!, hg]);
    paare.push([`Achsenbeschriftung auf ${flaeche}`, p.achse.text, hg]);
  }
  paare.push(["Akzent 700 auf Akzent 50 (aktive Zeile)", p.akzent[700]!, p.akzent[50]!]);
  paare.push(["Verweis 900 auf Verweis 50 (Hinweis)", p.verweis[900]!, p.verweis[50]!]);
  paare.push(["Knopftext auf Knopf", "#ffffff", p.knopf]);
  paare.push(["Knopftext auf Knopf (Hover)", "#ffffff", p.knopfHover]);
  paare.push(["Text auf Seitenleiste", "#ffffff", p.leiste]);
  paare.push(["Export-Kopfzeile", p.export.kopfText, p.export.kopfHintergrund]);

  return paare.map(([name, text, hintergrund]) => ({ name, text, hintergrund }));
}
