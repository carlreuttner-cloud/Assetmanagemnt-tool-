/**
 * Ampel-Schwellen an einer Stelle. Alle Ampeln (Übersicht, Risikomatrix, Gesellschaften-Tabelle,
 * Hinweise der neuen Kennzahlen) lesen von hier. Gibt es einen Covenant, gilt die strengere Grenze
 * von Covenant und Schwelle (siehe `ampelMitSchwelle`).
 *
 * Richtung: `hoeher` = ein höherer Wert ist schlechter (gelb ab, rot ab); `niedriger` = ein
 * niedrigerer Wert ist schlechter (gelb unter, rot unter).
 */
import { dezimal, type Decimal } from "./geld";

export type Richtung = "hoeher" | "niedriger";
export interface Schwelle {
  gelb: number | string;
  rot: number | string;
  richtung: Richtung;
}

export const SCHWELLEN_KENNZAHLEN = {
  /** Loan to Value in Prozent */
  ltv: { gelb: 65, rot: 75, richtung: "hoeher" },
  /** DSCR (Ist-Miete ÷ Kapitaldienst) */
  dscr: { gelb: "1.3", rot: "1.1", richtung: "niedriger" },
  /** Leerstandsquote nach Fläche in Prozent */
  leerstand: { gelb: 5, rot: 10, richtung: "hoeher" },
  /** Rückstand in Monatsmieten (Risikomatrix) */
  rueckstand: { gelb: "0.25", rot: 1, richtung: "hoeher" },
  /** Monate bis zum nächsten Ende einer Zinsbindung */
  zinsbindung: { gelb: 24, rot: 12, richtung: "niedriger" },
  /** Mietauslauf Gewerbe: Anteil der Gewerbe-JNKM eines Hauses, der in 12 Monaten ausläuft, in Prozent (mehr als) */
  mietauslaufGewerbe12: { gelb: 20, rot: 40, richtung: "hoeher" },
  /** Debt Yield auf NOI-Basis in Prozent */
  debtYieldNoi: { gelb: 9, rot: 7, richtung: "niedriger" },
  /** Leverage-Spread in Prozentpunkten */
  leverageSpread: { gelb: 1, rot: 0, richtung: "niedriger" },
} as const satisfies Record<string, Schwelle>;

/**
 * Deckung Zins & Tilgung (Monatsübersicht, src/lib/deckung.ts): Warnung „Übertrag nötig“ (mittel), wenn bis
 * zum nächsten Zahltermin weniger als so viele Tage bleiben. „Einzahlung nötig“ ist immer dringend (hoch).
 */
export const SCHWELLEN_DECKUNG = { uebertragTage: 14 } as const;

export type SchwellenKennzahl = keyof typeof SCHWELLEN_KENNZAHLEN;
export type AmpelStufe = "gruen" | "gelb" | "rot";

export interface AmpelErgebnis {
  ampel: AmpelStufe;
  gelb: Decimal;
  rot: Decimal;
  richtung: Richtung;
  /** Covenant-Grenze, wenn sie strenger als die Standardschwelle ist und deshalb gilt */
  covenant: Decimal | null;
}

/** Abstand, ab dem ein Wert knapp am Covenant gelb wird (wie in der Risikomatrix): 5 % der Grenze. */
const KNAPP = dezimal("0.05");

/**
 * Ampel eines Werts gegen die Standardschwelle und (falls vorhanden) die Covenant-Grenze; es gilt
 * jeweils die strengere. Ohne Wert null (unbekannt, keine Farbe).
 */
export function ampelMitSchwelle(wert: Decimal | null, art: SchwellenKennzahl, covenant: Decimal | null = null): AmpelErgebnis | null {
  if (wert === null) return null;
  const s: Schwelle = SCHWELLEN_KENNZAHLEN[art];
  const hoeher = s.richtung === "hoeher";
  let gelb = dezimal(s.gelb);
  let rot = dezimal(s.rot);
  let gilt: Decimal | null = null;
  if (covenant) {
    const knapp = hoeher ? covenant.times(dezimal(1).minus(KNAPP)) : covenant.times(dezimal(1).plus(KNAPP));
    if (hoeher ? covenant.lessThan(rot) : covenant.greaterThan(rot)) {
      rot = covenant;
      gilt = covenant;
    }
    if (hoeher ? knapp.lessThan(gelb) : knapp.greaterThan(gelb)) gelb = knapp;
  }
  const ampel: AmpelStufe = hoeher
    ? wert.greaterThanOrEqualTo(rot) ? "rot" : wert.greaterThanOrEqualTo(gelb) ? "gelb" : "gruen"
    : wert.lessThan(rot) ? "rot" : wert.lessThan(gelb) ? "gelb" : "gruen";
  return { ampel, gelb, rot, richtung: s.richtung, covenant: gilt };
}
