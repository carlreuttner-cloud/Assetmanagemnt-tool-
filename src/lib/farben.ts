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

/** Reihenfolge der Farben für allgemeine Diagramme (Kredite, Gesellschaften …). */
export const DIAGRAMM_FARBEN = ["#0f766e", "#1d4ed8", "#b45309", "#7c3aed", "#be123c", "#4d7c0f", "#0369a1", "#a16207"];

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

/** Achsen und Raster in Diagrammen. */
export const ACHSE_FARBE = { raster: "#e2e8f0", null: "#94a3b8", text: "#64748b" } as const;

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
