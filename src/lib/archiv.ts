/**
 * GoBD-Archiv (reine Funktionen): Vorschlag für das Ende der Aufbewahrungsfrist und Prüfsummenvergleich.
 *
 * Fristen nur für Kategorien mit eindeutiger Regel; sonst bleibt die Frist unbekannt und der Benutzer
 * legt sie selbst fest. Die Frist beginnt mit dem Schluss des Kalenderjahres, in dem das Dokument
 * entstanden ist (§ 147 Abs. 4 AO). Ohne Dokumentdatum gibt es keinen Vorschlag, weil der
 * Fristbeginn sonst geschätzt wäre.
 */
import { createHash } from "node:crypto";
import type { IsoDatum } from "./datum";

/** Jahre je Kategorie mit Rechtsgrundlage. Vorschlag – mit der Steuerberatung abstimmen. */
export const AUFBEWAHRUNG: Readonly<Record<string, { jahre: number; grundlage: string }>> = {
  Jahresabschluss: { jahre: 10, grundlage: "§ 147 Abs. 1 Nr. 1, Abs. 3 AO; § 257 Abs. 1 Nr. 1, Abs. 4 HGB" },
  Kontoauszug: { jahre: 8, grundlage: "§ 147 Abs. 1 Nr. 4, Abs. 3 AO (Buchungsbeleg)" },
  Saldenbestätigung: { jahre: 8, grundlage: "§ 147 Abs. 1 Nr. 4, Abs. 3 AO (Buchungsbeleg)" },
};

export type FristVorschlag = { bis: IsoDatum; jahre: number; grundlage: string; beginn: number } | { bis: null; grund: "kategorieOhneRegel" | "datumFehlt" };

/** Ende der Aufbewahrungsfrist: 31.12. des Entstehungsjahres + Jahre. */
export function fristVorschlag(kategorie: string | null, dokumentDatum: IsoDatum | null): FristVorschlag {
  const regel = kategorie ? AUFBEWAHRUNG[kategorie] : undefined;
  if (!regel) return { bis: null, grund: "kategorieOhneRegel" };
  if (!dokumentDatum) return { bis: null, grund: "datumFehlt" };
  const beginn = Number(dokumentDatum.slice(0, 4));
  return { bis: `${beginn + regel.jahre}-12-31` as IsoDatum, jahre: regel.jahre, grundlage: regel.grundlage, beginn };
}

/** Ob ein archiviertes Dokument noch gesperrt ist (Frist unbekannt oder nicht abgelaufen). */
export function loeschenGesperrt(d: { archiviertAm: Date | null; aufbewahrenBis: IsoDatum | null }, heute: IsoDatum): boolean {
  if (!d.archiviertAm) return false;
  return !d.aufbewahrenBis || d.aufbewahrenBis >= heute;
}

export const sha256 = (daten: Uint8Array) => createHash("sha256").update(daten).digest("hex");

export type PruefErgebnis = "ok" | "abweichend" | "fehlt" | "ohnePruefsumme";

/** Vergleicht die gespeicherte Prüfsumme mit dem Inhalt der Datei (null = Datei fehlt). */
export function vergleichePruefsumme(gespeichert: string | null, inhalt: Uint8Array | null): PruefErgebnis {
  if (!inhalt) return "fehlt";
  if (!gespeichert) return "ohnePruefsumme";
  return sha256(inhalt) === gespeichert ? "ok" : "abweichend";
}
