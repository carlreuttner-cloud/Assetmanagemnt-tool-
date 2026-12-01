/**
 * Stichtags-Ansicht „Stand zum“: Auswahl und Prüfung des Stichtags, Vergleich zweier Stichtage.
 * Reine Funktionen, getestet in test/stand.test.ts.
 */
import { heute, monatsNummer, monatsende, istIsoDatum, type IsoDatum } from "./datum";
import type { Decimal } from "./geld";

/** Frühester wählbarer Stichtag. */
export const STAND_FRUEHESTENS: IsoDatum = "1990-01-01";

/**
 * Gewählter Stichtag oder null für „heute“: Nur gültige Daten in der Vergangenheit zählen;
 * heute, die Zukunft und ungültige Eingaben bedeuten die normale Ansicht.
 */
export function gueltigerStand(roh: string | null | undefined, heute: IsoDatum): IsoDatum | null {
  if (!roh || !istIsoDatum(roh)) return null;
  if (roh >= heute || roh < STAND_FRUEHESTENS) return null;
  return roh;
}

export type StandSchnellwahl = { art: "monat" | "quartal" | "jahr" | "vorjahr"; datum: IsoDatum };

/** Schnellwahl: letztes Monats-, Quartals- und Jahresende vor heute sowie das Jahresende davor. */
export function standSchnellwahl(heute: IsoDatum): StandSchnellwahl[] {
  const n = monatsNummer(heute);
  const monat = n % 12; // 0 = Januar
  const jahrBeginn = n - monat;
  return [
    { art: "monat", datum: monatsende(n - 1) },
    { art: "quartal", datum: monatsende(n - (monat % 3) - 1) },
    { art: "jahr", datum: monatsende(jahrBeginn - 1) },
    { art: "vorjahr", datum: monatsende(jahrBeginn - 13) },
  ];
}

export type StandDifferenz = { absolut: Decimal; prozent: Decimal | null } | null;

/**
 * Differenz B − A; null (unbekannt), sobald einer der beiden Werte fehlt. Die Änderung in Prozent
 * bezieht sich auf A und entfällt bei A = 0.
 */
export function standDifferenz(a: Decimal | null, b: Decimal | null): StandDifferenz {
  if (a === null || b === null) return null;
  const absolut = b.minus(a);
  return { absolut, prozent: a.isZero() ? null : absolut.dividedBy(a.abs()).times(100) };
}

/**
 * Stichtag einer Ansicht: der gewählte „Stand zum“, sonst heute. Seiten und Abfragen verwenden
 * ihn statt `heute()`, damit Kennzahlen, Diagramme und Exporte zum gewählten Tag rechnen.
 */
export function ansichtStichtag(kontext: { standZum?: IsoDatum | null }): IsoDatum {
  return kontext.standZum ?? heute();
}
