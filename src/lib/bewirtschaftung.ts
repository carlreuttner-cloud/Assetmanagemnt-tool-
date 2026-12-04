/**
 * Nicht umlagefähige Bewirtschaftungskosten je Haus (Ausgangsdaten des NOI). Reine Funktionen.
 *
 * Gespeichert werden je Haus, Kalenderjahr und Kostenart ein Jahresbetrag mit Quelle (z. B.
 * „HV-Jahresabrechnung 2025“). Maßgeblich für den NOI ist das letzte Kalenderjahr bis zum Stichtag,
 * in dem alle vier Arten erfasst sind. Fehlt in jedem Jahr mindestens eine Art, bleibt der NOI
 * unbekannt; genannt werden die Arten, die im jüngsten erfassten Jahr fehlen. Eine Art ohne Kosten
 * wird ausdrücklich mit 0 erfasst (belegt), nie stillschweigend ergänzt.
 */
import type { IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";

export const BEWIRTSCHAFTUNG_ARTEN = ["VERWALTUNG", "INSTANDHALTUNG", "BETRIEBSKOSTEN", "SONSTIGES"] as const;
export type BewirtschaftungArt = (typeof BEWIRTSCHAFTUNG_ARTEN)[number];

export interface BewirtschaftungEintrag {
  jahr: number;
  art: BewirtschaftungArt;
  betrag: Decimal;
  quelle?: string | null;
  stichtag?: IsoDatum | null;
}

export interface KostenJahr {
  /** maßgebliches Kalenderjahr; null, wenn bis zum Stichtag nichts erfasst ist */
  jahr: number | null;
  vollstaendig: boolean;
  /** Summe der vier Arten (nur bei vollständigem Jahr, sonst 0) */
  summe: Decimal;
  jeArt: Partial<Record<BewirtschaftungArt, Decimal>>;
  /** Arten, die im maßgeblichen Jahr fehlen */
  fehlend: BewirtschaftungArt[];
  /** Einträge des maßgeblichen Jahres (für Quelle und Stichtag in der Herleitung) */
  eintraege: BewirtschaftungEintrag[];
}

/** Kosten des letzten vollständig erfassten Kalenderjahres bis zum Stichtag. */
export function kostenJahr(eintraege: BewirtschaftungEintrag[], stichtag: IsoDatum): KostenJahr {
  const bisJahr = Number(stichtag.slice(0, 4));
  const jahre = [...new Set(eintraege.filter((e) => e.jahr <= bisJahr).map((e) => e.jahr))].sort((a, b) => b - a);
  const imJahr = (j: number) => eintraege.filter((e) => e.jahr === j);
  const fehlendIn = (j: number) => BEWIRTSCHAFTUNG_ARTEN.filter((a) => !imJahr(j).some((e) => e.art === a));
  const voll = jahre.find((j) => fehlendIn(j).length === 0);
  if (voll === undefined) {
    const juengstes = jahre[0] ?? null;
    return {
      jahr: juengstes,
      vollstaendig: false,
      summe: dezimal(0),
      jeArt: {},
      fehlend: juengstes === null ? [...BEWIRTSCHAFTUNG_ARTEN] : fehlendIn(juengstes),
      eintraege: juengstes === null ? [] : imJahr(juengstes),
    };
  }
  const liste = imJahr(voll);
  const jeArt: Partial<Record<BewirtschaftungArt, Decimal>> = {};
  for (const e of liste) jeArt[e.art] = (jeArt[e.art] ?? dezimal(0)).plus(e.betrag);
  return { jahr: voll, vollstaendig: true, summe: liste.reduce((s, e) => s.plus(e.betrag), dezimal(0)), jeArt, fehlend: [], eintraege: liste };
}
