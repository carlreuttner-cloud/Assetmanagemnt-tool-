/**
 * Datumshilfen. Reine Kalenderdaten (Stichtage, Vertragsdaten) werden im Code als Text
 * "JJJJ-MM-TT" geführt; so gibt es keine Zeitzonenfehler und Vergleiche gehen mit < und >.
 * Die Datenbank liefert @db.Date als Date um 00:00 UTC.
 */
import { datumFormat } from "./intl";

export type IsoDatum = string;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Date (aus der Datenbank) als "JJJJ-MM-TT". */
export function isoDatum(datum: Date): IsoDatum;
export function isoDatum(datum: Date | null | undefined): IsoDatum | null;
export function isoDatum(datum: Date | null | undefined): IsoDatum | null {
  if (!datum) return null;
  // Schneller Weg für übliche Jahre (wird je Seite zehntausendfach aufgerufen); sonst wie bisher über toISOString.
  const jahr = datum.getUTCFullYear();
  if (!(jahr >= 1000 && jahr <= 9999)) return datum.toISOString().slice(0, 10);
  return `${jahr}-${ZWEI[datum.getUTCMonth() + 1]}-${ZWEI[datum.getUTCDate()]}`;
}
const ZWEI = Array.from({ length: 32 }, (_, i) => String(i).padStart(2, "0"));

/** "JJJJ-MM-TT" als Date für die Datenbank (00:00 UTC). */
export function alsDbDatum(datum: IsoDatum): Date {
  if (!istIsoDatum(datum)) throw new TypeError(`Ungültiges Datum: "${datum}"`);
  return new Date(`${datum}T00:00:00Z`);
}

const TAGE_IM_MONAT = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function istIsoDatum(text: string): boolean {
  if (!ISO.test(text)) return false;
  // Kalenderprüfung durch Rechnen statt über ein Date-Objekt (gleiches Ergebnis, wird sehr oft aufgerufen).
  const z = (i: number) => text.charCodeAt(i) - 48;
  const jahr = z(0) * 1000 + z(1) * 100 + z(2) * 10 + z(3);
  const monat = z(5) * 10 + z(6);
  const tag = z(8) * 10 + z(9);
  if (monat < 1 || monat > 12 || tag < 1) return false;
  const schaltjahr = jahr % 4 === 0 && (jahr % 100 !== 0 || jahr % 400 === 0);
  return tag <= (monat === 2 && schaltjahr ? 29 : TAGE_IM_MONAT[monat - 1]);
}

/** Heutiges Datum in Deutschland (Europe/Berlin) als "JJJJ-MM-TT". */
export function heute(zeitzone = "Europe/Berlin"): IsoDatum {
  return datumFormat("en-CA", { timeZone: zeitzone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** Fortlaufende Monatsnummer (Jahr × 12 + Monat − 1). */
export function monatsNummer(datum: IsoDatum): number {
  // Schneller Weg für "JJJJ-MM…" (wird in Schleifen über Tilgungspläne sehr oft aufgerufen); sonst wie bisher.
  if (datum.length >= 7 && datum.charCodeAt(4) === 45) {
    const z = (i: number) => datum.charCodeAt(i) - 48;
    const j1 = z(0), j2 = z(1), j3 = z(2), j4 = z(3), m1 = z(5), m2 = z(6);
    const ziffer = (n: number) => n >= 0 && n <= 9;
    if (ziffer(j1) && ziffer(j2) && ziffer(j3) && ziffer(j4) && ziffer(m1) && ziffer(m2) && (datum.length === 7 || datum.charCodeAt(7) === 45)) {
      return (j1 * 1000 + j2 * 100 + j3 * 10 + j4) * 12 + m1 * 10 + m2 - 1;
    }
  }
  const [jahr, monat] = datum.split("-").map(Number);
  return jahr * 12 + monat - 1;
}

export function monatsende(nummer: number): IsoDatum {
  const jahr = Math.floor(nummer / 12);
  const monat = (nummer % 12) + 1;
  const tag = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
  return `${jahr}-${zwei(monat)}-${zwei(tag)}`;
}

export function monatsanfang(nummer: number): IsoDatum {
  const jahr = Math.floor(nummer / 12);
  return `${jahr}-${zwei((nummer % 12) + 1)}-01`;
}

/** Addiert Monate; der Tag wird auf das Monatsende begrenzt (31.01. + 1 = 28./29.02.). */
export function plusMonate(datum: IsoDatum, monate: number): IsoDatum {
  const [j, m, t] = datum.split("-").map(Number);
  const ziel = j * 12 + (m - 1) + monate;
  const jahr = Math.floor(ziel / 12);
  const monat = (ziel % 12) + 1;
  const letzter = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
  return `${jahr}-${zwei(monat)}-${zwei(Math.min(t, letzter))}`;
}

export function plusTage(datum: IsoDatum, tage: number): IsoDatum {
  const d = alsDbDatum(datum);
  d.setUTCDate(d.getUTCDate() + tage);
  return isoDatum(d);
}

/** Ganze Monate zwischen zwei Daten (negativ, wenn `bis` vor `von` liegt). */
export function monateZwischen(von: IsoDatum, bis: IsoDatum): number {
  return monatsNummer(bis) - monatsNummer(von);
}

/** Formatiert "JJJJ-MM-TT" oder ein Date als "TT.MM.JJJJ". */
export function formatDatum(datum: IsoDatum | Date | null | undefined, sprache = "de-DE"): string {
  if (!datum) return "–";
  const d = typeof datum === "string" ? alsDbDatum(datum) : datum;
  return datumFormat(sprache, { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

/** "MM/JJJJ" für Monatsangaben in Tabellen und Grafiken. */
export function formatMonat(datum: IsoDatum, sprache = "de-DE"): string {
  return datumFormat(sprache, { timeZone: "UTC", month: "2-digit", year: "numeric" }).format(alsDbDatum(datum));
}

function zwei(n: number) {
  return String(n).padStart(2, "0");
}

/** Tage von `von` bis `bis` (bis − von); negativ, wenn `bis` vor `von` liegt. */
export function tageZwischen(von: IsoDatum, bis: IsoDatum): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
}
