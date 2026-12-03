/**
 * Dokumentarten einer Versicherungspolice. Gespeichert als Kategorie des Dokuments (wie die übrigen
 * Kategorien der Dateiablage), verknüpft über `Dokument.versicherungId`.
 */
export const VERSICHERUNG_DOKUMENTARTEN = ["Versicherungspolice", "Versicherungsnachtrag", "Sicherungsschein", "Versicherungsnachweis an Bank"] as const;
export type VersicherungDokumentart = (typeof VERSICHERUNG_DOKUMENTARTEN)[number];

/** Kategorien, deren Dokument als Police ausgelesen werden kann (Police und Nachträge). */
export const AUSLESBAR: readonly string[] = ["Versicherungspolice", "Versicherungsnachtrag", "Nachweis Gebäudeversicherung"];
