import type { Kontext } from "./kontext";

/**
 * Datenbankzugriff, der verkaufte Häuser (samt Einheiten, Mietverträgen …) mitliest; sonst wie `kontext.db`.
 * Nur für den Reiter „Verkaufte Häuser“, die Hausseite eines verkauften Hauses und Prüfungen vor dem Ändern.
 * Eigene Datei ohne Laufzeit-Abhängigkeit auf die Anmeldung, damit reine Prüfungen (datensatz.ts) sie nutzen können.
 */
export function dbMitVerkauften(kontext: Kontext): Kontext["db"] {
  return kontext.dbZum ? kontext.dbZum(kontext.standZum ?? null, { mitVerkauften: true }) : kontext.db;
}
