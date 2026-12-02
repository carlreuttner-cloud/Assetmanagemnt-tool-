/**
 * Konten der Hausverwaltung (HV-Konten) und Gesellschaftskonten: jüngster belegter Stand je Konto
 * bis zum Stichtag, Alter des Stands, Summen mit Kennzeichnung „unvollständig“ und Überweisungen der
 * Hausverwaltung an die Gesellschaft je Quartal. Reine Funktionen ohne Datenbankzugriff.
 *
 * Regeln:
 * - Ein Kontostand gilt nur mit Stichtag und Quelle; fehlt er, ist der Stand unbekannt (nie 0).
 * - Ein Stand ist „veraltet“, wenn er mehr als ALT_GRENZE_TAGE vor dem Stichtag der Ansicht liegt.
 * - Summen über mehrere Konten nennen den ältesten und jüngsten Stichtag (keine stillen Mischungen)
 *   und zählen Konten ohne Stand als fehlend.
 */
import { tageZwischen, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";

/** Ab so vielen Tagen Abstand zum Stichtag gilt ein Kontostand als veraltet. */
export const ALT_GRENZE_TAGE = 45;

export interface KontostandEintrag {
  id: string;
  stichtag: IsoDatum;
  betrag: Decimal;
  quelle: string;
}

export interface KontoStand<T extends KontostandEintrag = KontostandEintrag> {
  stand: T | null;
  /** Tage zwischen Stichtag des Stands und Stichtag der Ansicht */
  alterTage: number | null;
  veraltet: boolean;
}

/** Jüngster Stand bis zum Stichtag (bei gleichem Tag der zuletzt in der Liste). */
export function letzterStand<T extends KontostandEintrag>(staende: T[], stichtag: IsoDatum): KontoStand<T> {
  let stand: T | null = null;
  for (const s of staende) if (s.stichtag <= stichtag && (!stand || s.stichtag >= stand.stichtag)) stand = s;
  const alterTage = stand ? tageZwischen(stand.stichtag, stichtag) : null;
  return { stand, alterTage, veraltet: alterTage !== null && alterTage > ALT_GRENZE_TAGE };
}

export interface KontenSumme {
  /** Summe der bekannten Stände; null, wenn kein Konto einen Stand hat */
  summe: Decimal | null;
  konten: number;
  /** Konten ohne Stand bis zum Stichtag */
  ohneStand: number;
  veraltet: number;
  vonStichtag: IsoDatum | null;
  bisStichtag: IsoDatum | null;
}

export function summiereStaende(staende: Array<KontoStand>): KontenSumme {
  const bekannt = staende.filter((s) => s.stand);
  const tage = bekannt.map((s) => s.stand!.stichtag).sort();
  return {
    summe: bekannt.length ? bekannt.reduce((s, x) => s.plus(x.stand!.betrag), dezimal(0)) : null,
    konten: staende.length,
    ohneStand: staende.length - bekannt.length,
    veraltet: staende.filter((s) => s.veraltet).length,
    vonStichtag: tage[0] ?? null,
    bisStichtag: tage.at(-1) ?? null,
  };
}

/** Gesellschaftskonten: Stände je Kontobezeichnung, jüngster Stand je Konto bis zum Stichtag. */
export function gesellschaftsKonten<T extends KontostandEintrag & { konto: string }>(staende: T[], stichtag: IsoDatum): Array<{ konto: string } & KontoStand<T>> {
  const jeKonto = new Map<string, T[]>();
  for (const s of staende) jeKonto.set(s.konto, [...(jeKonto.get(s.konto) ?? []), s]);
  return [...jeKonto.entries()]
    .map(([konto, liste]) => ({ konto, ...letzterStand(liste, stichtag) }))
    .filter((k) => k.stand !== null)
    .sort((a, b) => a.konto.localeCompare(b.konto, "de"));
}

// ---------------------------------------------------------------------------
// IBAN

/** IBAN ohne Leerzeichen in Großbuchstaben. */
export const ibanKompakt = (iban: string) => iban.replace(/\s+/g, "").toUpperCase();

/** IBAN in Vierergruppen. */
export const ibanLesbar = (iban: string) => ibanKompakt(iban).replace(/(.{4})/g, "$1 ").trim();

/** Prüfsumme nach ISO 13616 (Modulo 97). */
export function ibanGueltig(iban: string): boolean {
  const k = ibanKompakt(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(k)) return false;
  const umgestellt = (k.slice(4) + k.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const ziffer of umgestellt) rest = (rest * 10 + Number(ziffer)) % 97;
  return rest === 1;
}

// ---------------------------------------------------------------------------
// Überweisungen der Hausverwaltung an die Gesellschaft

export interface UeberweisungEintrag {
  id: string;
  datum: IsoDatum;
  betrag: Decimal;
  quelle: string;
}
