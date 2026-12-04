/**
 * Ampel-Schwellen an einer Stelle. Alle Ampeln (Übersicht, Risikomatrix, Warnungen, neue Kennzahlen)
 * lesen von hier. Gibt es einen Covenant, gilt die strengere Grenze von Covenant und Schwelle.
 *
 * Richtung: `hoeher` = ein höherer Wert ist schlechter (gelb ab, rot ab); `niedriger` = ein
 * niedrigerer Wert ist schlechter (gelb unter, rot unter).
 */
export const SCHWELLEN_KENNZAHLEN = {
  /** Mietauslauf Gewerbe: Anteil der Gewerbe-JNKM eines Hauses, der in 12 Monaten ausläuft, in Prozent (mehr als) */
  mietauslaufGewerbe12: { gelb: 20, rot: 40, richtung: "hoeher" },
  /** Debt Yield auf NOI-Basis in Prozent */
  debtYieldNoi: { gelb: 9, rot: 7, richtung: "niedriger" },
  /** Leverage-Spread in Prozentpunkten */
  leverageSpread: { gelb: 1, rot: 0, richtung: "niedriger" },
} as const;
