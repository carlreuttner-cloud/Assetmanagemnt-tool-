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

export const DESIGNS = ["KLASSISCH", "MODERN", "WARM"] as const;
export type Design = (typeof DESIGNS)[number];
export const DESIGN_STANDARD: Design = "KLASSISCH";

type Skala = Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950, string>;
type Akzentskala = Record<50 | 100 | 200 | 600 | 700 | 800, string>;
type Verweisskala = Record<50 | 100 | 200 | 700 | 800 | 900, string>;

/** Dichte eines Designs (Zeilenhöhe in Tabellen, Innenabstand von Karten und Kacheln; Werte in globals.css). */
export type Dichte = "kompakt" | "normal" | "luftig";

/**
 * Farb-Tokens eines Designs. Form, Schrift, Dichte und Bewegung stehen als CSS-Variablen in den Regeln
 * `[data-design=…]` in src/app/globals.css (Liste `FORM_TOKENS`, Test test/design-tokens.test.ts);
 * Komponenten lesen nur diese Tokens, es gibt keine Einzelausnahmen je Design in den Komponenten.
 */
export interface DesignPalette {
  /** Dichte (zur Beschreibung und Prüfung; die Abstände selbst stehen in globals.css) */
  dichte: Dichte;
  /** Graustufen der Oberfläche (ersetzen die Tailwind-Reihe „slate“). 400 nur für Linien und Gesperrtes, nie für Text (Test). */
  neutral: Skala;
  /** Die eine Akzentfarbe als Skala (ersetzt „teal“): Links, aktive Elemente, Sortierpfeil, ⓘ */
  akzent: Akzentskala;
  /** Hinweisflächen und Verweise (ersetzt „sky“) */
  verweis: Verweisskala;
  /** Flächen: Seite, Karten (ersetzt „white“ als Hintergrund), Kennzahl-Kacheln, Seitenleiste */
  seite: string;
  karte: string;
  kachel: string;
  leiste: string;
  /**
   * Hauptknopf = die Akzentfarbe (`--color-akzent`). `akzent[700]` (Tailwind „teal-700“, von vielen
   * Links benutzt) hat denselben Wert (Test).
   */
  knopf: string;
  knopfHover: string;
  knopfText: string;
  /** feine Linien (Kartenrand, Tabellenlinien) */
  linie: string;
  /** Fokus-Ring (mindestens 3:1 zu Seite, Karte und Kachel) */
  fokus: string;
  /**
   * Diagrammreihen (allgemein, ohne Bedeutung): acht Farben, ausgehend von der Okabe-Ito-Reihe an die
   * Stimmung des Designs angepasst; jede mindestens 3:1 zur Karte, alle Paare deutlich verschieden in
   * OKLab, auch bei simulierter Deuteranopie (Test test/diagramm-palette.test.ts).
   */
  diagramm: string[];
  /** Achsen: Raster (hell, nur waagerecht), Nulllinie, Beschriftung in der Nebentextfarbe */
  achse: { raster: string; null: string; text: string };
  /** PDF und Excel: Akzentfarbe der Überschriften, Linien und Kopfzeilen */
  export: { akzent: string; linie: string; kopfHintergrund: string; kopfText: string; titelSerif: boolean; abschnittLinie: boolean };
}

export const DESIGN_PALETTE: Record<Design, DesignPalette> = {
  /**
   * Klassisch („sachlich“, für Banken, Prüfer, institutionelle Investoren): kompakt, Dunkelblau als
   * einziger Akzent (auch für Verweise), kühle Graustufen, weiße Kacheln mit 1-px-Rahmen.
   */
  KLASSISCH: {
    dichte: "kompakt",
    neutral: {
      50: "#f8fafc",
      100: "#f1f4f8",
      200: "#e2e7ee",
      300: "#cbd3de",
      400: "#94a1b4",
      500: "#5a6981",
      600: "#46536a",
      700: "#334056",
      800: "#1f2a3c",
      900: "#111a2b",
      950: "#060b16",
    },
    akzent: { 50: "#eef2f8", 100: "#dbe3ef", 200: "#b9c7dd", 600: "#24467d", 700: "#1d3a6a", 800: "#172f56" },
    verweis: { 50: "#f1f5fb", 100: "#e1e9f5", 200: "#c6d4ea", 700: "#1d3a6a", 800: "#172f56", 900: "#14294a" },
    seite: "#f8f9fb",
    karte: "#ffffff",
    kachel: "#ffffff",
    leiste: "#14213a",
    knopf: "#1d3a6a",
    knopfHover: "#24467d",
    knopfText: "#ffffff",
    linie: "#e2e6ed",
    fokus: "#1d3a6a",
    // kühl: Marine, Himmelblau, Rost, Petrol, Violett, Grün, Beere, Dunkelbraun
    diagramm: ["#1d3a6a", "#418ad1", "#a24e10", "#116e56", "#7b358b", "#48a260", "#bf5da2", "#612c06"],
    achse: { raster: "#eceff3", null: "#94a1b4", text: "#5a6981" },
    export: { akzent: "#1d3a6a", linie: "#d5dbe5", kopfHintergrund: "#eef2f8", kopfText: "#1d3a6a", titelSerif: false, abschnittLinie: false },
  },
  /**
   * Modern („klar“, für technikaffine Asset Manager und jüngere Teams): hell und luftig, Indigo als
   * einziger Akzent, alle Kacheln auf derselben hellen neutralen Fläche (Tönung nur mit Bedeutung).
   */
  MODERN: {
    dichte: "luftig",
    neutral: {
      50: "#f8fafc",
      100: "#f1f5f9",
      200: "#e2e8f0",
      300: "#cbd5e1",
      400: "#94a3b8",
      500: "#5d6c84",
      600: "#475569",
      700: "#334155",
      800: "#1e293b",
      900: "#0f172a",
      950: "#020617",
    },
    akzent: { 50: "#eef2ff", 100: "#e0e7ff", 200: "#c7d2fe", 600: "#4f46e5", 700: "#4338ca", 800: "#3730a3" },
    verweis: { 50: "#eef2ff", 100: "#e0e7ff", 200: "#c7d2fe", 700: "#4338ca", 800: "#3730a3", 900: "#312e81" },
    seite: "#ffffff",
    karte: "#ffffff",
    kachel: "#f6f7f9",
    leiste: "#111827",
    knopf: "#4338ca",
    knopfHover: "#3b31b8",
    knopfText: "#ffffff",
    linie: "#eceff4",
    fokus: "#4338ca",
    // kräftig: Indigo, Orange, Ozeanblau, Magenta, Grün, Violett, Braun, Pink
    diagramm: ["#4338ca", "#d0560c", "#1685af", "#890185", "#2f751d", "#a053fd", "#6b2f01", "#e63f9f"],
    achse: { raster: "#f0f2f5", null: "#94a3b8", text: "#5d6c84" },
    export: { akzent: "#4338ca", linie: "#e2e6ee", kopfHintergrund: "#eef2ff", kopfText: "#3730a3", titelSerif: false, abschnittLinie: false },
  },
  /**
   * Warm („hochwertig“, für Family Offices, Privatinvestoren, Beiräte): Sand- und Steintöne, Bronze als
   * einziger Akzent, Kacheln auf heller warmer Fläche mit Bronzelinie links, Serifen in Titeln.
   */
  WARM: {
    dichte: "normal",
    neutral: {
      50: "#f7f3ec",
      100: "#efe9df",
      200: "#e2d9cb",
      300: "#cdc1ae",
      400: "#a39784",
      500: "#6a5f50",
      600: "#574e42",
      700: "#463f36",
      800: "#322c25",
      900: "#221e19",
      950: "#15120f",
    },
    akzent: { 50: "#f6efe4", 100: "#ecdfca", 200: "#dcc4a0", 600: "#8a6635", 700: "#74552b", 800: "#5e4423" },
    verweis: { 50: "#f7f1e7", 100: "#efe3d0", 200: "#e0cba9", 700: "#74552b", 800: "#654621", 900: "#4b341a" },
    seite: "#f3eee5",
    karte: "#fffdf9",
    kachel: "#fffdf9",
    leiste: "#29231c",
    knopf: "#74552b",
    knopfHover: "#674b25",
    knopfText: "#ffffff",
    linie: "#e4dacb",
    fokus: "#74552b",
    // erdig, klar verschiedene Farbtöne: Bronze, Stahlblau, Oliv, Lavendel, Aubergine, Salbei, Tinte, Moos
    diagramm: ["#74552b", "#3f6f8f", "#5f7a2e", "#9e6ec0", "#582d42", "#62908d", "#053279", "#353500"],
    achse: { raster: "#ede6da", null: "#a39784", text: "#6a5f50" },
    export: { akzent: "#74552b", linie: "#e0d5c4", kopfHintergrund: "#f3ece0", kopfText: "#5e4423", titelSerif: true, abschnittLinie: true },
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

/** Farb-Variablen einer Palette (ohne Selektor). */
export function paletteVariablen(p: DesignPalette): string[] {
  const v: string[] = [];
  for (const [k, w] of Object.entries(p.neutral)) v.push(`--color-slate-${k}:${w}`);
  for (const [k, w] of Object.entries(p.akzent)) v.push(`--color-teal-${k}:${w}`);
  for (const [k, w] of Object.entries(p.verweis)) v.push(`--color-sky-${k}:${w}`);
  v.push(
    `--color-white:${p.karte}`,
    `--color-seite:${p.seite}`,
    `--color-kachel:${p.kachel}`,
    `--color-leiste:${p.leiste}`,
    `--color-knopf:${p.knopf}`,
    `--color-knopf-hover:${p.knopfHover}`,
    `--color-knopf-text:${p.knopfText}`,
    `--color-akzent:${p.knopf}`,
    `--color-linie:${p.linie}`,
    `--color-fokus:${p.fokus}`,
    `--color-leiste-neben:${p.neutral[400]}`,
  );
  p.diagramm.forEach((w, i) => v.push(`--diagramm-${i + 1}:${w}`));
  v.push(`--achse-raster:${p.achse.raster}`, `--achse-null:${p.achse.null}`, `--achse-text:${p.achse.text}`);
  return v;
}

/**
 * CSS-Variablen aller Designs (eingebunden im Wurzel-Layout). Überschreibt die Tailwind-Reihen
 * slate/teal/sky und „white“ je Design, damit bestehende Klassen ohne Änderung das Design übernehmen,
 * und setzt eigene Variablen für Seite, Kachel, Seitenleiste, Knopf, Linien, Fokus und Diagramme.
 * Ohne `data-design` gilt das Standarddesign. Ein `data-design` weiter innen (Vorschaukarten) zeigt
 * dort das andere Design.
 */
export function designCss(): string {
  return DESIGNS.map((d) => {
    const auswahl = d === DESIGN_STANDARD ? `:root,[data-design="${designAttribut(d)}"]` : `[data-design="${designAttribut(d)}"]`;
    return `${auswahl}{${paletteVariablen(DESIGN_PALETTE[d]).join(";")}}`;
  }).join("\n");
}

/** Diagrammfarben als feste Werte (PDF, Excel), passend zum Design. */
export const diagrammFarbenFuer = (d: Design) => DESIGN_PALETTE[d].diagramm;
/** Achsenfarben als feste Werte (PDF), passend zum Design. */
export const achseFarbeFuer = (d: Design) => DESIGN_PALETTE[d].achse;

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

export type KontrastPaar = { name: string; text: string; hintergrund: string; min: number };

/**
 * Alle Paare eines Designs mit Mindestkontrast nach WCAG 2.1: Text 4,5:1 (1.4.3), Fokus-Ring 3:1 (1.4.11).
 * Text, Nebentext, Verweis und Akzent auf Seite, Karte und Kachel; Knopftext auf dem Knopf; Text in der
 * Seitenleiste; Achsenbeschriftung; Hinweisflächen; Export-Kopfzeile.
 */
export function kontrastPaare(d: Design | DesignPalette): KontrastPaar[] {
  const p = typeof d === "string" ? DESIGN_PALETTE[d] : d;
  const n = p.neutral;
  const paare: KontrastPaar[] = [];
  const text = (name: string, t: string, hg: string) => paare.push({ name, text: t, hintergrund: hg, min: 4.5 });
  for (const [flaeche, hg] of [
    ["Seite", p.seite],
    ["Karte", p.karte],
    ["Kachel", p.kachel],
  ] as const) {
    text(`Text (slate-900) auf ${flaeche}`, n[900], hg);
    text(`Text (slate-800) auf ${flaeche}`, n[800], hg);
    text(`Text (slate-700) auf ${flaeche}`, n[700], hg);
    text(`Text (slate-600) auf ${flaeche}`, n[600], hg);
    text(`Nebentext (slate-500) auf ${flaeche}`, n[500], hg);
    text(`Akzent/Links auf ${flaeche}`, p.knopf, hg);
    text(`Akzent-Text (teal-600) auf ${flaeche}`, p.akzent[600], hg);
    text(`Akzent-Text (teal-700) auf ${flaeche}`, p.akzent[700], hg);
    text(`Akzent-Text (teal-800) auf ${flaeche}`, p.akzent[800], hg);
    text(`Verweis (sky-700) auf ${flaeche}`, p.verweis[700], hg);
    text(`Achsenbeschriftung auf ${flaeche}`, p.achse.text, hg);
    paare.push({ name: `Fokus-Ring auf ${flaeche}`, text: p.fokus, hintergrund: hg, min: 3 });
  }
  text("Akzent 700 auf Akzent 50 (aktive Zeile)", p.akzent[700], p.akzent[50]);
  text("Akzent 800 auf Akzent 100 (aktiver Reiter)", p.akzent[800], p.akzent[100]);
  text("Verweis 900 auf Verweis 50 (Hinweis)", p.verweis[900], p.verweis[50]);
  text("Verweis 800 auf Verweis 100", p.verweis[800], p.verweis[100]);
  text("Knopftext auf Knopf", p.knopfText, p.knopf);
  text("Knopftext auf Knopf (Hover)", p.knopfText, p.knopfHover);
  text("Text (weiß) auf Seitenleiste", "#ffffff", p.leiste);
  text("Text (slate-200) auf Seitenleiste", n[200], p.leiste);
  text("Text (slate-300) auf Seitenleiste", n[300], p.leiste);
  text("Nebentext (slate-400) auf Seitenleiste", n[400], p.leiste);
  text("Export-Kopfzeile", p.export.kopfText, p.export.kopfHintergrund);
  return paare;
}

/** Paare unter ihrem Mindestwert (leer = alles bestanden). Gerundet auf zwei Stellen wie im Test. */
export function kontrastFehler(d: Design | DesignPalette): Array<KontrastPaar & { wert: number }> {
  return kontrastPaare(d)
    .map((x) => ({ ...x, wert: Math.round(kontrast(x.text, x.hintergrund) * 100) / 100 }))
    .filter((x) => x.wert < x.min);
}
