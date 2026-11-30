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

/**
 * Verträge (jede Kategorie, die auf „vertrag“ endet, z. B. Miet-, Kauf-, Darlehens-, Gesellschaftsvertrag)
 * werden so lange wie möglich aufbewahrt (Vorgabe Carl, 30.11.): unbefristet, nie automatisch gelöscht.
 * Mindestens gilt die längste gesetzliche Frist von 10 Jahren; erst danach kann ein Admin ein Fristende setzen.
 */
export const VERTRAG_MINDEST_JAHRE = 10;
export const VERTRAG_GRUNDLAGE = "Vorgabe: so lange wie möglich (unbefristet); Mindestfrist 10 Jahre (§ 147 Abs. 3 AO, § 257 Abs. 4 HGB)";

export function istVertrag(kategorie: string | null): boolean {
  return !!kategorie && /vertrag$/i.test(kategorie.trim());
}

export type FristVorschlag =
  | { bis: IsoDatum; jahre: number; grundlage: string; beginn: number }
  | { bis: null; dauerhaft: true; mindestBis: IsoDatum | null; mindestJahre: number; grundlage: string }
  | { bis: null; grund: "kategorieOhneRegel" | "datumFehlt" };

/** Ende der Mindestfrist: 31.12. des Entstehungsjahres + Jahre (ohne Datum unbekannt). */
function fristEnde(dokumentDatum: IsoDatum | null, jahre: number): IsoDatum | null {
  return dokumentDatum ? (`${Number(dokumentDatum.slice(0, 4)) + jahre}-12-31` as IsoDatum) : null;
}

/** Ende der Aufbewahrungsfrist: 31.12. des Entstehungsjahres + Jahre; Verträge unbefristet. */
export function fristVorschlag(kategorie: string | null, dokumentDatum: IsoDatum | null): FristVorschlag {
  if (istVertrag(kategorie)) return { bis: null, dauerhaft: true, mindestBis: fristEnde(dokumentDatum, VERTRAG_MINDEST_JAHRE), mindestJahre: VERTRAG_MINDEST_JAHRE, grundlage: VERTRAG_GRUNDLAGE };
  const regel = kategorie ? AUFBEWAHRUNG[kategorie] : undefined;
  if (!regel) return { bis: null, grund: "kategorieOhneRegel" };
  if (!dokumentDatum) return { bis: null, grund: "datumFehlt" };
  const beginn = Number(dokumentDatum.slice(0, 4));
  return { bis: fristEnde(dokumentDatum, regel.jahre)!, jahre: regel.jahre, grundlage: regel.grundlage, beginn };
}

/**
 * Darf für ein unbefristet archiviertes Dokument dieses Fristende gesetzt werden? Nur nicht in der
 * Vergangenheit und bei Verträgen nicht vor Ende der Mindestfrist; ohne Dokumentdatum ist die
 * Mindestfrist unbekannt, dann gilt heute + 10 Jahre.
 */
export function fruehestesFristende(kategorie: string | null, dokumentDatum: IsoDatum | null, heute: IsoDatum): IsoDatum {
  if (!istVertrag(kategorie)) return heute;
  const mindest = fristEnde(dokumentDatum, VERTRAG_MINDEST_JAHRE) ?? fristEnde(heute, VERTRAG_MINDEST_JAHRE)!;
  return mindest > heute ? mindest : heute;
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
