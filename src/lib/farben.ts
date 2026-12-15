/**
 * Alle Farben für Diagramme und Kennzeichnungen an einer Stelle.
 *
 * Nutzungsarten haben in der ganzen App immer dieselbe Farbe: gedeckt, nicht zu hell und auf
 * Weiß gut lesbar. Blau, Ocker und Pflaume sind gedämpfte Töne der für Farbenschwache
 * unterscheidbaren Okabe-Ito-Reihe (Blau, Orange, Rotviolett) und haben auf Weiß mindestens
 * 3:1 Kontrast. Für die Unterscheidung steht immer zusätzlich der Text daneben.
 */
import type { Nutzungsart } from "./nutzungsart";

/**
 * Feste Bedeutungsfarben (Nutzungsarten, Änderungen, Rückstände, gut/Warnung/schlecht …) in heller und
 * dunkler Fassung. Sie sind in allen drei Designs gleich. Die Oberfläche liest sie als CSS-Variablen
 * (unten, z. B. `NUTZUNGSART_FARBE`), die im Dunkelmodus auf die dunkle Fassung umschalten; PDF und
 * Excel nehmen immer die helle Fassung als feste Werte (`FESTE_FARBEN.hell`, z. B. `BEDEUTUNG_FARBE_FEST`).
 * Die Bedeutung steht immer zusätzlich als Text, Pfeil oder Symbol daneben.
 */
const FEST_HELL = {
  /** Kräftige, gedeckte Farbe je Nutzungsart (Diagramme, Punkte, Ränder) */
  nutzung: { WOHNUNG: "#3d6f99", GEWERBE: "#a86d2a", STELLPLATZ: "#955b84" }, // gedecktes Blau, Ocker, Pflaume
  /** Helle Tönung derselben Farbe (Hintergrund von Marken) */
  nutzungHintergrund: { WOHNUNG: "#e6eef5", GEWERBE: "#f6ece0", STELLPLATZ: "#f3e8f0" },
  /** Ruhige, neutrale Farbe für den vermieteten Teil im Ringdiagramm (deutlich heller als die Nutzungsarten) */
  vermietet: "#d3dae3",
  /** Rand bzw. Platzhalter, z. B. Ring ohne bekannte Fläche */
  neutral: "#cbd5e1",
  /** Änderungen zwischen zwei Ständen: gedecktes Grün, gedämpftes Ziegelrot, Schieferblau */
  aenderung: {
    besser: { text: "#2f6b4a", hintergrund: "#e5f1ea", rand: "#a9cdb7" },
    schlechter: { text: "#9a4038", hintergrund: "#f7e7e4", rand: "#deb3ac" },
    neutral: { text: "#3f5f7f", hintergrund: "#e7edf4", rand: "#b3c3d6" },
  },
  /** Rückstand: unverändert Schiefergrau, „neu“ Ocker, unbekannt grau */
  rueckstand: {
    neutral: { text: "#475569", hintergrund: "#f1f5f9", rand: "#cbd5e1" },
    neu: { text: "#8a5413", hintergrund: "#fbf0dc", rand: "#e4c48f" },
    unbekannt: { text: "#64748b", hintergrund: "#ffffff", rand: "#cbd5e1" },
  },
  /** Bedeutungsfarben in Diagrammen */
  bedeutung: {
    negativ: "#be123c", // z. B. negativer Wert, Abzug, fällige Zinsbindung
    gut: "#0f766e",
    warnung: "#b45309", // z. B. Mindestliquidität
    variabel: "#7c3aed",
    summe: "#334155", // dunkles Schiefer für Summen und Gesamtlinien
    unbekannt: "#94a3b8",
    vergleich: "#64748b", // gestrichelte Vergleichslinie (Basis)
  },
  /** Entwurf (Schraffur bzw. Legende) */
  entwurf: { schraffur: "#ccfbf1", legende: "#99f6e4" },
  /** Kurzes Hervorheben eines Sprungziels */
  sprungziel: "#fef9c3",
  /** Übersichtskarte „Märkte“: Landfläche und Schrift auf den Stadtkreisen */
  karten: { land: "#f8fafc", schrift: "#ffffff" },
  /** Zahlungen in Diagrammen: Ist (gebucht) kräftig, Plan hell */
  zahlung: { ist: "#0f766e", plan: "#99d5cf" },
  /** Markierte Tabellenzeilen (z. B. Deckung Zins & Tilgung: Übertrag nötig = warnung, Einzahlung nötig = schlecht) */
  zeile: { warnung: "#fdf6e7", schlecht: "#fbeceb" },
};

/** Dieselben Bedeutungen im Dunkeln: aufgehellt und etwas weniger gesättigt, Flächen als dunkle Tönung. */
const FEST_DUNKEL: typeof FEST_HELL = {
  nutzung: { WOHNUNG: "#7ea7d0", GEWERBE: "#d39a5a", STELLPLATZ: "#c690b8" },
  nutzungHintergrund: { WOHNUNG: "#1d2b3a", GEWERBE: "#33261a", STELLPLATZ: "#2f2130" },
  vermietet: "#3a4454",
  neutral: "#4b5567",
  aenderung: {
    besser: { text: "#8fd3ad", hintergrund: "#15291f", rand: "#2f5a43" },
    schlechter: { text: "#f0a49b", hintergrund: "#33191a", rand: "#6b3530" },
    neutral: { text: "#a9c0da", hintergrund: "#182434", rand: "#344861" },
  },
  rueckstand: {
    neutral: { text: "#b6c0cc", hintergrund: "#1e252f", rand: "#3b4553" },
    neu: { text: "#ecb46c", hintergrund: "#33240f", rand: "#6e4f22" },
    unbekannt: { text: "#9aa5b3", hintergrund: "#161b22", rand: "#3b4553" },
  },
  bedeutung: {
    negativ: "#f58a9b",
    gut: "#4fc7b5",
    warnung: "#e8a55a",
    variabel: "#b49af5",
    summe: "#d3dae3",
    unbekannt: "#6f7a89",
    vergleich: "#9aa4b2",
  },
  entwurf: { schraffur: "#17403c", legende: "#2b6d66" },
  sprungziel: "#4a4114",
  karten: { land: "#1c232d", schrift: "#0f141c" },
  zahlung: { ist: "#4fc7b5", plan: "#285e58" },
  zeile: { warnung: "#2a2212", schlecht: "#2e1718" },
};

/** Feste Werte (#rrggbb) beider Fassungen: `hell` für PDF und Excel, beide für Tests. */
export const FESTE_FARBEN = { hell: FEST_HELL, dunkel: FEST_DUNKEL } as const;

type FarbBaum = string | { [k: string]: FarbBaum };
type VarBaum<T> = T extends string ? string : { readonly [K in keyof T]: VarBaum<T[K]> };

/** Gleiche Form wie `baum`, aber mit `var(--fest-…)` statt der Werte (für die Oberfläche). */
function alsVariablen<T extends FarbBaum>(baum: T, pfad: string): VarBaum<T> {
  if (typeof baum === "string") return `var(--fest-${pfad})` as VarBaum<T>;
  return Object.fromEntries(Object.entries(baum).map(([k, v]) => [k, alsVariablen(v, `${pfad}-${k.toLowerCase()}`)])) as VarBaum<T>;
}

/** Deklarationen `--fest-…:#…` einer Fassung. */
function festeVariablen(baum: FarbBaum, pfad = ""): string[] {
  if (typeof baum === "string") return [`--fest${pfad}:${baum}`];
  return Object.entries(baum).flatMap(([k, v]) => festeVariablen(v, `${pfad}-${k.toLowerCase()}`));
}

const V = Object.fromEntries(Object.entries(FEST_HELL).map(([k, v]) => [k, alsVariablen(v as FarbBaum, k.toLowerCase())])) as { [K in keyof typeof FEST_HELL]: VarBaum<(typeof FEST_HELL)[K]> };

/** Kräftige, gedeckte Farbe je Nutzungsart (Oberfläche; hell/dunkel über CSS-Variablen). */
export const NUTZUNGSART_FARBE: Record<Nutzungsart, string> = V.nutzung;
/** Getönter Hintergrund derselben Farbe (Marken). */
export const NUTZUNGSART_HINTERGRUND: Record<Nutzungsart, string> = V.nutzungHintergrund;
/** Vermieteter Teil im Ringdiagramm. */
export const VERMIETET_FARBE = V.vermietet;
/** Rand bzw. Platzhalter, z. B. Ring ohne bekannte Fläche. */
export const NEUTRAL_FARBE = V.neutral;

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
 * Gedämpfte Farben für Änderungen zwischen zwei Ständen: Text, Hintergrund und Rand.
 * Die Bedeutung steht immer zusätzlich als Pfeil und im Tooltip, damit sie ohne Farbe lesbar ist.
 */
export const AENDERUNG_FARBE = V.aenderung;

/**
 * Entwicklung eines Mietrückstands zum Vergleichsmonat: gestiegen = gedämpftes Rot, gesunken bzw.
 * ausgeglichen = Grün, unverändert = neutral, „neu“ mit eigener Markierung (Ocker), unbekannt = grau.
 * Pfeil und Text stehen immer daneben, damit die Bedeutung ohne Farbe lesbar ist.
 */
export const RUECKSTAND_FARBE = {
  schlechter: V.aenderung.schlechter,
  besser: V.aenderung.besser,
  neutral: V.rueckstand.neutral,
  neu: V.rueckstand.neu,
  unbekannt: V.rueckstand.unbekannt,
} as const;

/** Achsen und Raster in Diagrammen (Oberfläche, je Design; feste Werte für PDF über `achseFarbeFuer`). */
export const ACHSE_FARBE = { raster: "var(--achse-raster)", null: "var(--achse-null)", text: "var(--achse-text)" } as const;

/** Bedeutungsfarben in Diagrammen (Oberfläche). */
export const BEDEUTUNG_FARBE = V.bedeutung;
/** Dieselben als feste helle Werte (PDF, Excel). */
export const BEDEUTUNG_FARBE_FEST = FEST_HELL.bedeutung;

/** Entwurf (Schraffur bzw. Legende). */
export const ENTWURF_FARBE = V.entwurf;

/** Kurzes Hervorheben eines Sprungziels. */
export const SPRUNGZIEL_FARBE = V.sprungziel;

/** Übersichtskarte „Märkte“: Landfläche und Schrift auf den Stadtkreisen. */
export const KARTEN_FARBE = V.karten;

/** Zahlungen in Diagrammen: Ist (gebucht) kräftig, Plan hell. */
export const ZAHLUNG_FARBE = V.zahlung;

/** Hintergrund markierter Tabellenzeilen (Text daneben nennt immer die Bedeutung). */
export const ZEILEN_FARBE = V.zeile;

/**
 * Tailwind-Reihen für Bedeutung (rot, ocker, grün, violett …) im Dunkeln: helle Stufen werden zu dunklen,
 * gedämpften Tönungen, dunkle Stufen zu hellen, gut lesbaren Tönen (OKLCH, gleicher Farbton). So bleiben
 * Klassen wie `text-red-700` oder `bg-amber-50` unverändert und behalten ihre Bedeutung. Gleich in allen Designs.
 */
export const BEDEUTUNG_SKALEN_DUNKEL: Record<"red" | "rose" | "orange" | "amber" | "yellow" | "emerald" | "violet", Skala> = {
  red: { 50: "#3a1d1c", 100: "#492221", 200: "#612e2d", 300: "#834241", 400: "#bd605f", 500: "#dd7573", 600: "#f08e8b", 700: "#fca7a3", 800: "#fcc2bf", 900: "#fdd7d5", 950: "#fee9e7" },
  rose: { 50: "#391d20", 100: "#482127", 200: "#612d35", 300: "#82414b", 400: "#bc5f6d", 500: "#dc7483", 600: "#ef8d9a", 700: "#fba6af", 800: "#ffbfc6", 900: "#ffd5d9", 950: "#fee8ea" },
  orange: { 50: "#381f11", 100: "#472511", 200: "#5f3218", 300: "#7f4726", 400: "#b86838", 500: "#d77e49", 600: "#eb9666", 700: "#fbac7f", 800: "#ffc4a4", 900: "#fed8c4", 950: "#ffeade" },
  amber: { 50: "#34230b", 100: "#412905", 200: "#583806", 300: "#774f12", 400: "#ac731a", 500: "#c9892b", 600: "#dda151", 700: "#edb56e", 800: "#f4cb99", 900: "#f9dcba", 950: "#fcecd9" },
  yellow: { 50: "#2d260d", 100: "#382f0a", 200: "#4b3f0d", 300: "#66571a", 400: "#947f26", 500: "#af9737", 600: "#c3ad59", 700: "#d5c174", 800: "#e1d39d", 900: "#ebe2bd", 950: "#f4efdb" },
  emerald: { 50: "#0e2d20", 100: "#083826", 200: "#0a4c34", 300: "#176749", 400: "#21966b", 500: "#34b181", 600: "#5bc698", 700: "#79d7ad", 800: "#a2e4c4", 900: "#c1edd7", 950: "#ddf5e9" },
  violet: { 50: "#28223a", 100: "#31284a", 200: "#433763", 300: "#5c4d85", 400: "#8670c0", 500: "#9e87e0", 600: "#b39ef2", 700: "#c5b4fc", 800: "#d5caff", 900: "#e3dcfe", 950: "#efecfe" },
};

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
export interface FarbSatz {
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
  /** Aufgeklappte Menüs, Tooltips und Dialoge (im Dunkeln etwas heller als die Karte; hell = Karte) */
  erhoben: string;
  /** Heller Text auf der Seitenleiste (ersetzt dort „white“ im Dunkeln; nie reines Weiß im Dunkeln) */
  leisteText: string;
  /** Graustufen innerhalb der Seitenleiste (im Dunkeln die hellen Stufen, weil die Leiste in beiden Schemata dunkel ist) */
  leisteNeutral?: Skala;
  /** Abdunkelung hinter Dialogen (hell: slate-900 des Designs; im Dunkeln die Farbe der Seitenleiste, damit der Schleier abdunkelt statt aufzuhellen) */
  schleier?: string;
  /** Schatten von Karten und Kacheln im Dunkeln (Tiefe entsteht dort durch Helligkeit, nicht durch Schatten) */
  schatten?: string;
  /** Schatten aufgeklappter Elemente im Dunkeln (feiner heller Rand statt Schatten) */
  schattenErhoben?: string;
}

/**
 * Farb-Tokens eines Designs: der helle Satz direkt, der dunkle unter `dunkel` (gleiche Felder). Dazu
 * Dichte und die Farben für PDF und Excel, die immer hell sind.
 */
export interface DesignPalette extends FarbSatz {
  /** Dichte (zur Beschreibung und Prüfung; die Abstände selbst stehen in globals.css) */
  dichte: Dichte;
  /** PDF und Excel: Akzentfarbe der Überschriften, Linien und Kopfzeilen (immer hell) */
  export: { akzent: string; linie: string; kopfHintergrund: string; kopfText: string; titelSerif: boolean; abschnittLinie: boolean };
  /** Dunkle Fassung desselben Designs (Farbschema „dunkel“ bzw. „automatisch“ bei dunklem Betriebssystem) */
  dunkel: FarbSatz;
}

const HELL: Record<Design, Omit<DesignPalette, "dunkel">> = {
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
    erhoben: "#ffffff",
    leisteText: "#ffffff",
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
    erhoben: "#ffffff",
    leisteText: "#ffffff",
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
    erhoben: "#fffdf9",
    leisteText: "#ffffff",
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

/**
 * Dunkle Fassungen (Regeln aus docs/design/prompts/3-reihenfolge-und-dark-mode.md): kein reines Schwarz
 * oder Weiß; Seite sehr dunkel und zum Design getönt, Karten etwas heller, Menüs und Tooltips noch heller
 * (`erhoben`); Tiefe durch Helligkeit statt Schatten. Die neutrale Skala läuft umgekehrt (slate-50 sehr
 * dunkel, slate-900 sehr hell), damit bestehende Klassen ohne `dark:` stimmen. Akzent heller und weniger
 * gesättigt, Knopf hell mit dunkler Schrift. Diagrammfarben aufgehellt, weniger gesättigt, Abstände wie hell
 * (Tests test/kontrast.test.ts und test/diagramm-palette.test.ts). Die Seitenleiste ist dunkler als die
 * Seite und behält innen die hellen Graustufen des Designs (`leisteNeutral`).
 *
 * Klassisch: Graphit mit einem Hauch Marineblau, helles Stahlblau. Modern: fast neutrales Schwarzgrau,
 * helles Indigo (Lavendel). Warm: Espresso und Mokka, helle Bronze bzw. Messing.
 */
const DUNKEL: Record<Design, FarbSatz> = {
  KLASSISCH: {
    neutral: { 50: "#1d232c", 100: "#232932", 200: "#2d333c", 300: "#3f464f", 400: "#5c646e", 500: "#a3a8af", 600: "#b6bbc2", 700: "#c7cdd3", 800: "#d6dbe2", 900: "#e1e7ed", 950: "#edf2f9" },
    akzent: { 50: "#1b2736", 100: "#203245", 200: "#314a65", 600: "#93b4db", 700: "#9dc1ea", 800: "#bad7f9" },
    verweis: { 50: "#1b2736", 100: "#203245", 200: "#314a65", 700: "#9dc1ea", 800: "#bad7f9", 900: "#d4e7fc" },
    seite: "#0d131b",
    karte: "#151b23",
    kachel: "#151b23",
    erhoben: "#1e252d",
    leiste: "#080e15",
    leisteText: "#e3e8ef",
    knopf: "#9dc1ea",
    knopfHover: "#afd0f5",
    knopfText: "#0d131b",
    linie: "#282e37",
    fokus: "#9dc1ea",
    diagramm: ["#7793c2", "#adc7fe", "#efa175", "#7bbea6", "#cc8edb", "#9be6aa", "#fbb2dc", "#ba8669"],
    achse: { raster: "#1f262e", null: "#5c646e", text: "#a3a8af" },
  },
  MODERN: {
    neutral: { 50: "#222326", 100: "#28292c", 200: "#323336", 300: "#444549", 400: "#626367", 500: "#a7a7aa", 600: "#bababd", 700: "#cbcccf", 800: "#dadadd", 900: "#e5e6e9", 950: "#f1f2f5" },
    akzent: { 50: "#22243c", 100: "#2b2c4e", 200: "#404272", 600: "#a5abed", 700: "#b1b7fd", 800: "#cbd1fd" },
    verweis: { 50: "#22243c", 100: "#2b2c4e", 200: "#404272", 700: "#b1b7fd", 800: "#cbd1fd", 900: "#dfe2ff" },
    seite: "#0b0c0f",
    karte: "#151619",
    kachel: "#1b1c1f",
    erhoben: "#242529",
    leiste: "#07080b",
    leisteText: "#e7e8eb",
    knopf: "#b1b7fd",
    knopfHover: "#c2c7fe",
    knopfText: "#0b0c0f",
    linie: "#2d2e31",
    fokus: "#b1b7fd",
    diagramm: ["#9198fe", "#fab68e", "#86c9fa", "#d177d1", "#85c177", "#e2ceff", "#bd8362", "#eba0ca"],
    achse: { raster: "#242529", null: "#626367", text: "#a7a7aa" },
  },
  WARM: {
    neutral: { 50: "#28221c", 100: "#2e2822", 200: "#38312b", 300: "#4a443d", 400: "#69625b", 500: "#aba7a2", 600: "#beb9b5", 700: "#d0cbc7", 800: "#dfdad5", 900: "#eae5e0", 950: "#f6f1ec" },
    akzent: { 50: "#302413", 100: "#3d2d14", 200: "#59431f", 600: "#caac7e", 700: "#d9b887", 800: "#ead0a8" },
    verweis: { 50: "#302413", 100: "#3d2d14", 200: "#59431f", 700: "#d9b887", 800: "#ead0a8", 900: "#f3e2c9" },
    seite: "#16100b",
    karte: "#1e1813",
    kachel: "#1e1813",
    erhoben: "#28221c",
    leiste: "#100b06",
    leisteText: "#ece7e2",
    knopf: "#d9b887",
    knopfHover: "#e5c79b",
    knopfText: "#16100b",
    linie: "#332c27",
    fokus: "#d9b887",
    diagramm: ["#ccac89", "#95bddd", "#b3d274", "#e1c2fd", "#b48ca7", "#bce0d3", "#6e97da", "#8d986f"],
    achse: { raster: "#2a241e", null: "#69625b", text: "#aba7a2" },
  },
};

const SCHATTEN_DUNKEL = "none";
const SCHATTEN_ERHOBEN_DUNKEL = "0 0 0 1px rgb(255 255 255 / 0.08), 0 12px 32px -8px rgb(0 0 0 / 0.6)";

export const DESIGN_PALETTE: Record<Design, DesignPalette> = Object.fromEntries(
  DESIGNS.map((d) => [d, { ...HELL[d], dunkel: { ...DUNKEL[d], leisteNeutral: HELL[d].neutral, schleier: DUNKEL[d].leiste, schatten: SCHATTEN_DUNKEL, schattenErhoben: SCHATTEN_ERHOBEN_DUNKEL } }]),
) as Record<Design, DesignPalette>;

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

// ---------------------------------------------------------------------------------------------
// Farbschema (hell, dunkel, automatisch): eigene Einstellung je Benutzer, unabhängig vom Design.
// ---------------------------------------------------------------------------------------------

export const FARBSCHEMATA = ["HELL", "DUNKEL", "AUTOMATISCH"] as const;
export type Farbschema = (typeof FARBSCHEMATA)[number];
export const FARBSCHEMA_STANDARD: Farbschema = "HELL";
/** Cookie, das die Wahl spiegelt, damit auch die Anmeldeseite und <html> ohne Datenbank dunkel erscheinen. */
export const FARBSCHEMA_COOKIE = "farbschema";

/** Gültiges Farbschema oder null (Groß- oder Kleinschreibung). */
export function alsFarbschema(w: string | null | undefined): Farbschema | null {
  const g = w?.toUpperCase();
  return FARBSCHEMATA.includes(g as Farbschema) ? (g as Farbschema) : null;
}

/** Wirksames Farbschema: eigene Wahl, sonst Voreinstellung des Mandanten, sonst hell. */
export function wirksamesFarbschema(eigene: string | null | undefined, voreinstellung: string | null | undefined): Farbschema {
  return alsFarbschema(eigene) ?? alsFarbschema(voreinstellung) ?? FARBSCHEMA_STANDARD;
}

/** Wert des Attributs `data-farbschema` (klein geschrieben). */
export const farbschemaAttribut = (f: Farbschema) => f.toLowerCase();

/** Farb-Variablen einer Palette (ohne Selektor). */
export function paletteVariablen(p: FarbSatz): string[] {
  const v: string[] = [];
  for (const [k, w] of Object.entries(p.neutral)) v.push(`--color-slate-${k}:${w}`);
  for (const [k, w] of Object.entries(p.akzent)) v.push(`--color-teal-${k}:${w}`);
  for (const [k, w] of Object.entries(p.verweis)) v.push(`--color-sky-${k}:${w}`);
  v.push(
    `--color-white:${p.karte}`,
    `--color-seite:${p.seite}`,
    `--color-kachel:${p.kachel}`,
    `--color-erhoben:${p.erhoben}`,
    `--color-leiste:${p.leiste}`,
    `--color-knopf:${p.knopf}`,
    `--color-knopf-hover:${p.knopfHover}`,
    `--color-knopf-text:${p.knopfText}`,
    `--color-akzent:${p.knopf}`,
    `--color-linie:${p.linie}`,
    `--color-fokus:${p.fokus}`,
    `--color-leiste-neben:${(p.leisteNeutral ?? p.neutral)[400]}`,
    `--color-schleier:${p.schleier ?? p.neutral[900]}`,
  );
  p.diagramm.forEach((w, i) => v.push(`--diagramm-${i + 1}:${w}`));
  v.push(`--achse-raster:${p.achse.raster}`, `--achse-null:${p.achse.null}`, `--achse-text:${p.achse.text}`);
  if (p.schatten) v.push(`--schatten:${p.schatten}`);
  if (p.schattenErhoben) v.push(`--schatten-erhoben:${p.schattenErhoben}`);
  return v;
}

/** Variablen innerhalb der Seitenleiste im Dunkeln: helle Graustufen des Designs, heller Text statt „white“. */
export function leisteVariablen(p: FarbSatz): string[] {
  const n = p.leisteNeutral ?? p.neutral;
  return [...Object.entries(n).map(([k, w]) => `--color-slate-${k}:${w}`), `--color-white:${p.leisteText}`];
}

/** Selektor für ein Design in einem Farbschema (Attribute am selben Element, Standarddesign auch an <html>). */
const designWahl = (d: Design, schema?: "dunkel" | "automatisch") => {
  const fs = schema ? `[data-farbschema="${schema}"]` : "";
  const sel = `[data-design="${designAttribut(d)}"]${fs}`;
  return d === DESIGN_STANDARD ? `:root${fs},${sel}` : sel;
};

/** Regeln des Dunkelmodus für ein Farbschema-Attribut (dunkel bzw. automatisch). */
function dunkelRegeln(schema: "dunkel" | "automatisch"): string {
  const fs = `[data-farbschema="${schema}"]`;
  const regeln: string[] = [];
  // Bedeutungsfarben: Tailwind-Reihen und feste Farben, in allen Designs gleich
  const bed = Object.entries(BEDEUTUNG_SKALEN_DUNKEL).flatMap(([f, sk]) => Object.entries(sk).map(([k, w]) => `--color-${f}-${k}:${w}`));
  // nur an Elementen mit Design (App-Rahmen, Anmeldeseite): <html> spiegelt das Cookie und könnte kurz abweichen
  regeln.push(`${fs}{color-scheme:dark}`, `[data-design]${fs}{${[...bed, ...festeVariablen(FEST_DUNKEL)].join(";")}}`);
  for (const d of DESIGNS) {
    const p = DESIGN_PALETTE[d].dunkel;
    const a = designAttribut(d);
    regeln.push(`${designWahl(d, schema)}{${paletteVariablen(p).join(";")}}`);
    // Seitenleiste (und Markenfläche der Anmeldeseite): bleibt dunkel mit hellen Graustufen
    regeln.push(`[data-design="${a}"]${fs} [data-leiste]{${leisteVariablen(p).join(";")}}`);
  }
  // Seitenleiste hebt sich mit einer feinen Trennlinie vom Inhalt ab
  regeln.push(`${fs} aside[data-leiste]{box-shadow:inset -1px 0 0 var(--color-linie)}`);
  // Markenfläche der Anmeldeseite: Lichtschein in einer gedämpften Akzentstufe statt im hellen Knopf-Ton
  regeln.push(`${fs} [data-anmeldeseite] [data-leiste]{--color-knopf:var(--color-teal-200)}`);
  // Menüs, Tooltips, Dialoge (alles mit Schatten): etwas heller als die Karte, feiner heller Rand statt Schatten
  regeln.push(
    `${fs} :where(.shadow,.shadow-md,.shadow-lg,.shadow-xl,.shadow-2xl,[role="dialog"],[role="tooltip"],[role="menu"],[role="listbox"]){--color-white:var(--color-erhoben)}`,
    `${fs} :where(.shadow,.shadow-md,.shadow-lg,.shadow-xl,.shadow-2xl){box-shadow:var(--schatten-erhoben)}`,
  );
  return regeln.join("\n");
}

/**
 * CSS-Variablen aller Designs und Farbschemata (eingebunden im Wurzel-Layout). Überschreibt die
 * Tailwind-Reihen slate/teal/sky und „white“ je Design, damit bestehende Klassen ohne Änderung das Design
 * übernehmen, und setzt eigene Variablen für Seite, Kachel, Seitenleiste, Knopf, Linien, Fokus und
 * Diagramme. Ohne `data-design` gilt das Standarddesign. Ein `data-design` weiter innen (Vorschaukarten)
 * zeigt dort das andere Design.
 *
 * Farbschema: `data-farbschema="hell|dunkel|automatisch"` steht am selben Element wie `data-design` und an
 * <html>. „dunkel“ schaltet die dunkle Fassung ein, „automatisch“ nur per CSS bei dunklem Betriebssystem
 * (`prefers-color-scheme`), also ohne JavaScript und ohne Aufblitzen. Alles Dunkle gilt nur für den
 * Bildschirm (`@media screen`): Druck und „PDF“ über den Druckdialog bleiben hell.
 */
export function designCss(): string {
  const hell = DESIGNS.map((d) => `${designWahl(d)}{${paletteVariablen(DESIGN_PALETTE[d]).join(";")}}`);
  return [
    ...hell,
    `:root{${festeVariablen(FEST_HELL).join(";")}}`,
    `@media screen{[data-farbschema="hell"]{color-scheme:light}[data-farbschema="automatisch"]{color-scheme:light dark}`,
    dunkelRegeln("dunkel"),
    `}`,
    `@media screen and (prefers-color-scheme: dark){`,
    dunkelRegeln("automatisch"),
    `}`,
  ].join("\n");
}

/** Farbsatz eines Designs im hellen oder dunklen Schema. */
export const farbSatz = (d: Design, schema: "hell" | "dunkel" = "hell"): FarbSatz => (schema === "dunkel" ? DESIGN_PALETTE[d].dunkel : DESIGN_PALETTE[d]);

/** Diagrammfarben als feste Werte (PDF, Excel, immer hell), passend zum Design. */
export const diagrammFarbenFuer = (d: Design) => DESIGN_PALETTE[d].diagramm;
/** Achsenfarben als feste Werte (PDF, immer hell), passend zum Design. */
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
export function kontrastPaare(d: Design | FarbSatz, schema: "hell" | "dunkel" = "hell"): KontrastPaar[] {
  const p: FarbSatz = typeof d === "string" ? farbSatz(d, schema) : d;
  const n = p.neutral;
  const ln = p.leisteNeutral ?? n;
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
  text("Text (weiß) auf Seitenleiste", p.leisteText, p.leiste);
  text("Text (slate-200) auf Seitenleiste", ln[200], p.leiste);
  text("Text (slate-300) auf Seitenleiste", ln[300], p.leiste);
  text("Nebentext (slate-400) auf Seitenleiste", ln[400], p.leiste);
  text("Text auf Menü/Tooltip (erhoben)", n[900], p.erhoben);
  text("Nebentext auf Menü/Tooltip (erhoben)", n[500], p.erhoben);
  if ("export" in p) {
    const e = (p as DesignPalette).export;
    text("Export-Kopfzeile", e.kopfText, e.kopfHintergrund);
  }
  return paare;
}

/** Paare unter ihrem Mindestwert (leer = alles bestanden). Gerundet auf zwei Stellen wie im Test. */
export function kontrastFehler(d: Design | FarbSatz, schema: "hell" | "dunkel" = "hell"): Array<KontrastPaar & { wert: number }> {
  return kontrastPaare(d, schema)
    .map((x) => ({ ...x, wert: Math.round(kontrast(x.text, x.hintergrund) * 100) / 100 }))
    .filter((x) => x.wert < x.min);
}

/**
 * Excel-Exporte im Layout „Klassisch“ (Vorlage docs/design/excel-vorlagen/Vorlage-A-Klassisch.xlsx):
 * gilt für alle Benutzer, unabhängig vom gewählten Design. Akzent und Band aus dem Design Klassisch,
 * Rot nur für Lücken („unbekannt“, „Unvollständig: …“), Grau für Nummern, Herleitung und Fuß.
 */
export const EXCEL_KLASSISCH = {
  akzent: DESIGN_PALETTE.KLASSISCH.export.akzent,
  band: DESIGN_PALETTE.KLASSISCH.export.kopfHintergrund,
  kopfText: "#ffffff",
  text: "#000000",
  grau: "#64748b",
  hellgrau: "#94a3b8",
  linie: DESIGN_PALETTE.KLASSISCH.export.akzent,
  luecke: "#b91c1c",
  diagramm: DESIGN_PALETTE.KLASSISCH.diagramm,
} as const;

/**
 * Word-Berichte (Analysen, Prompt 10): immer hell. Überschriften in der Akzentfarbe des Mandanten
 * (Branding), sonst Klassisch-Akzent; Gelb nur für Lücken im Text, Rot für „unbekannt“ in Tabellen.
 * Werte ohne #, wie OOXML sie erwartet.
 */
export const WORD_ANALYSE = {
  akzent: DESIGN_PALETTE.KLASSISCH.export.akzent.slice(1),
  kopfText: "FFFFFF",
  text: "1E293B",
  grau: "64748B",
  linie: "CBD5E1",
  unbekannt: "B91C1C",
  warnung: "B45309",
  gut: "047857",
  wasserzeichen: "C0C0C0",
  diagramm: DESIGN_PALETTE.KLASSISCH.diagramm.map((f) => f.replace("#", "").toUpperCase()),
  /** Kompaktform: Vorjahre im Diagramm, Kopf der Tabellen, Flächen der Kästen */
  diagrammGrau: "A8B3BF",
  kopfGrau: "64748B",
  linieDunkel: "1E293B",
  flaecheGrau: "EDF0F2",
  lueckeFlaeche: "FBF5E8",
} as const;
