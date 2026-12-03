/**
 * Dokumentarten einer Versicherungspolice. Gespeichert als Kategorie des Dokuments (wie die übrigen
 * Kategorien der Dateiablage), verknüpft über `Dokument.versicherungId`.
 */
export const VERSICHERUNG_DOKUMENTARTEN = ["Versicherungspolice", "Versicherungsnachtrag", "Sicherungsschein", "Versicherungsnachweis an Bank"] as const;
