/**
 * Verlauf der Jahresnettokaltmiete eines Hauses aus allen gespeicherten Mieterlisten-Ständen (reine
 * Funktionen, getestet in test/mietverlauf.test.ts).
 *
 * - Je Stand: Summe der Soll-Monatsmieten der vermieteten Einheiten × 12 (`jahresNettokaltmiete`);
 *   erwartete Mieten leerer Einheiten zählen nicht mit. Optional ebenso die Ist-Miete.
 * - Mehrere Stände zum selben Stichtag: der zuletzt angelegte gilt (wie überall bei Mieterlisten).
 * - Nur Stände seit Ankauf (Kaufdatum unbekannt = alle) und bis zum Ansichts-Stichtag.
 * - Unbekannt statt 0: Stände ohne Mieten (z. B. reine Leerstandslisten) oder ohne bekannte Soll-Miete
 *   haben keinen Wert; fehlen einzelne Mieten, ist der Wert „unvollständig“. Fehlende Stände bleiben eine
 *   Lücke: liegt zwischen zwei Ständen mehr als das Doppelte des üblichen Abstands (mindestens 45 Tage),
 *   wird die Linie unterbrochen statt verbunden.
 */
import { alsDbDatum, plusMonate, type IsoDatum } from "./datum";
import type { Decimal } from "./geld";
import { jahresNettokaltmiete } from "./miete";

export const MIETVERLAUF_ZEITRAEUME = ["12m", "3j", "alle"] as const;
export type MietverlaufZeitraum = (typeof MIETVERLAUF_ZEITRAEUME)[number];

export interface StandMieten {
  id: string;
  stichtag: IsoDatum;
  erstelltAm: string;
  quelle: string;
  /** Monatswerte; null = unbekannt */
  sollMonat: Decimal | null;
  sollUnvollstaendig: boolean;
  istMonat: Decimal | null;
  istUnvollstaendig: boolean;
}

export interface VerlaufPunkt {
  stichtag: IsoDatum;
  quelle: string;
  sollJahr: Decimal | null;
  sollUnvollstaendig: boolean;
  istJahr: Decimal | null;
  istUnvollstaendig: boolean;
  /** vor diesem Punkt fehlen Stände: Linie unterbrechen */
  luecke: boolean;
}

const TAG = 86_400_000;
const tage = (a: IsoDatum, b: IsoDatum) => (alsDbDatum(b).getTime() - alsDbDatum(a).getTime()) / TAG;

/** Größter Abstand in Tagen, der noch als lückenlos gilt (doppelter Median, mindestens 45 Tage). */
export function lueckenGrenze(stichtage: IsoDatum[]): number {
  const abstaende = stichtage.slice(1).map((s, i) => tage(stichtage[i], s)).sort((a, b) => a - b);
  if (abstaende.length === 0) return 45;
  const mitte = abstaende[Math.floor(abstaende.length / 2)];
  return Math.max(45, mitte * 2);
}

export function mietverlauf(staende: StandMieten[], o: { kaufdatum: IsoDatum | null; stichtag: IsoDatum }): VerlaufPunkt[] {
  // je Stichtag der zuletzt angelegte Stand
  const je = new Map<IsoDatum, StandMieten>();
  for (const s of [...staende].sort((a, b) => (a.erstelltAm < b.erstelltAm ? -1 : 1))) je.set(s.stichtag, s);
  const liste = [...je.values()]
    .filter((s) => s.stichtag <= o.stichtag && (!o.kaufdatum || s.stichtag >= o.kaufdatum))
    .sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
  const grenze = lueckenGrenze(liste.map((s) => s.stichtag));
  return liste.map((s, i) => ({
    stichtag: s.stichtag,
    quelle: s.quelle,
    sollJahr: s.sollMonat ? jahresNettokaltmiete(s.sollMonat) : null,
    sollUnvollstaendig: s.sollUnvollstaendig,
    istJahr: s.istMonat ? jahresNettokaltmiete(s.istMonat) : null,
    istUnvollstaendig: s.istUnvollstaendig,
    luecke: i > 0 && tage(liste[i - 1].stichtag, s.stichtag) > grenze,
  }));
}

/** Erster Stichtag des gewählten Zeitraums (null = seit Ankauf, also alle Punkte). */
export function zeitraumAb(zeitraum: MietverlaufZeitraum, stichtag: IsoDatum): IsoDatum | null {
  if (zeitraum === "12m") return plusMonate(stichtag, -12);
  if (zeitraum === "3j") return plusMonate(stichtag, -36);
  return null;
}
