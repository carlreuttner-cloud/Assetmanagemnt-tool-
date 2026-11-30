/**
 * DCF-Bewertung je Haus (Discounted Cashflow, ohne Finanzierung). Reine Funktionen.
 *
 * Grundlage ist die heutige Soll-Jahresnettokaltmiete der laufenden Mietverhältnisse, auf Wunsch
 * plus der erwarteten Miete der leeren Einheiten. Alle übrigen Annahmen gibt der Benutzer ein;
 * fehlt eine, bleibt das Ergebnis unbekannt (es wird nichts geschätzt).
 *
 * Jahr t = 1 … N (Jahresende-Konvention):
 *   Rohertrag_t       = Rohertrag_1 × (1 + Mietsteigerung)^(t−1)
 *   Mietausfall_t     = Rohertrag_t × Mietausfall-Quote
 *   Bewirtschaftung_t = Rohertrag_t × Bewirtschaftungs-Quote
 *   Instandhaltung_t  = Fläche × Instandhaltung je m² × (1 + Kostensteigerung)^(t−1)
 *   Reinertrag_t      = Rohertrag_t − Mietausfall_t − Bewirtschaftung_t − Instandhaltung_t
 *   Barwert_t         = Reinertrag_t ÷ (1 + Diskontzins)^t
 * Verkaufswert am Ende von Jahr N = Reinertrag_(N+1) ÷ Exit-Rendite, abzüglich Verkaufskosten,
 * abgezinst mit (1 + Diskontzins)^N. DCF-Wert = Summe der Barwerte + Barwert des Verkaufs.
 */
import { dezimal, type Decimal } from "./geld";
import { jahresNettokaltmiete } from "./miete";

export interface DcfAnnahmen {
  haltedauer: number | null;
  mietsteigerung: Decimal | null;
  mietausfall: Decimal | null;
  bewirtschaftung: Decimal | null;
  /** € je m² und Jahr */
  instandhaltungQm: Decimal | null;
  kostensteigerung: Decimal | null;
  diskontzins: Decimal | null;
  exitRendite: Decimal | null;
  verkaufskosten: Decimal | null;
  /** erwartete Miete der leeren Einheiten in den Rohertrag einrechnen */
  leerstandEinrechnen: boolean;
}

export const ANNAHMEN = ["haltedauer", "mietsteigerung", "mietausfall", "bewirtschaftung", "instandhaltungQm", "kostensteigerung", "diskontzins", "exitRendite", "verkaufskosten"] as const;
export type Annahme = (typeof ANNAHMEN)[number];

export interface DcfGrundlage {
  /** Soll-Nettokaltmiete pro Monat der vermieteten Einheiten */
  sollMonat: Decimal;
  /** Erwartete Nettokaltmiete pro Monat der leeren Einheiten (bekannte Teile) */
  erwartetLeerMonat: Decimal;
  /** leere Einheiten ohne erwartete Miete */
  leerOhneErwartung: number;
  /** Wohn- und Gewerbefläche in m² */
  flaeche: Decimal;
}

export interface DcfJahr {
  jahr: number;
  rohertrag: Decimal;
  mietausfall: Decimal;
  bewirtschaftung: Decimal;
  instandhaltung: Decimal;
  reinertrag: Decimal;
  abzinsung: Decimal;
  barwert: Decimal;
}

export interface DcfErgebnis {
  /** fehlende Annahmen; bei mindestens einer ist das Ergebnis unbekannt */
  fehlend: Annahme[];
  /** Rohertrag im ersten Jahr: JNKM der Vermietung plus ggf. erwartete Miete für Leerstand */
  rohertrag1: Decimal;
  jnkmVermietet: Decimal;
  jnkmLeerstand: Decimal;
  /** true, wenn leere Einheiten ohne erwartete Miete eingerechnet werden sollten */
  unvollstaendig: boolean;
  jahre: DcfJahr[];
  /** Reinertrag im Jahr N+1 (Grundlage des Verkaufswerts) */
  reinertragExit: Decimal | null;
  verkaufswert: Decimal | null;
  verkaufskosten: Decimal | null;
  verkaufNetto: Decimal | null;
  verkaufBarwert: Decimal | null;
  summeBarwerte: Decimal | null;
  wert: Decimal | null;
  /** Reinertrag Jahr 1 ÷ DCF-Wert in Prozent */
  nettoanfangsrendite: Decimal | null;
  /** DCF-Wert ÷ Rohertrag Jahr 1 */
  faktor: Decimal | null;
  /** Anteil des Verkaufs am DCF-Wert in Prozent */
  anteilVerkauf: Decimal | null;
}

const p = (w: Decimal) => w.dividedBy(100);

export function rechneDcf(g: DcfGrundlage, a: DcfAnnahmen): DcfErgebnis {
  const jnkmVermietet = jahresNettokaltmiete(g.sollMonat);
  const jnkmLeerstand = a.leerstandEinrechnen ? jahresNettokaltmiete(g.erwartetLeerMonat) : dezimal(0);
  const rohertrag1 = jnkmVermietet.plus(jnkmLeerstand);
  const fehlend = ANNAHMEN.filter((k) => a[k] === null);
  const basis = { fehlend, rohertrag1, jnkmVermietet, jnkmLeerstand, unvollstaendig: a.leerstandEinrechnen && g.leerOhneErwartung > 0 };
  const leer: DcfErgebnis = {
    ...basis,
    jahre: [],
    reinertragExit: null,
    verkaufswert: null,
    verkaufskosten: null,
    verkaufNetto: null,
    verkaufBarwert: null,
    summeBarwerte: null,
    wert: null,
    nettoanfangsrendite: null,
    faktor: null,
    anteilVerkauf: null,
  };
  if (fehlend.length > 0 || a.exitRendite!.lessThanOrEqualTo(0) || a.haltedauer! < 1) return leer;

  const n = a.haltedauer!;
  const zeile = (t: number) => {
    const rohertrag = rohertrag1.times(dezimal(1).plus(p(a.mietsteigerung!)).pow(t - 1));
    const mietausfall = rohertrag.times(p(a.mietausfall!));
    const bewirtschaftung = rohertrag.times(p(a.bewirtschaftung!));
    const instandhaltung = g.flaeche.times(a.instandhaltungQm!).times(dezimal(1).plus(p(a.kostensteigerung!)).pow(t - 1));
    const reinertrag = rohertrag.minus(mietausfall).minus(bewirtschaftung).minus(instandhaltung);
    const abzinsung = dezimal(1).dividedBy(dezimal(1).plus(p(a.diskontzins!)).pow(t));
    return { jahr: t, rohertrag, mietausfall, bewirtschaftung, instandhaltung, reinertrag, abzinsung, barwert: reinertrag.times(abzinsung) };
  };
  const jahre = Array.from({ length: n }, (_, i) => zeile(i + 1));
  const reinertragExit = zeile(n + 1).reinertrag;
  const verkaufswert = reinertragExit.dividedBy(p(a.exitRendite!));
  const verkaufskosten = verkaufswert.times(p(a.verkaufskosten!));
  const verkaufNetto = verkaufswert.minus(verkaufskosten);
  const verkaufBarwert = verkaufNetto.times(jahre[n - 1].abzinsung);
  const summeBarwerte = jahre.reduce((s, j) => s.plus(j.barwert), dezimal(0));
  const wert = summeBarwerte.plus(verkaufBarwert);
  const positiv = wert.greaterThan(0);
  return {
    ...basis,
    jahre,
    reinertragExit,
    verkaufswert,
    verkaufskosten,
    verkaufNetto,
    verkaufBarwert,
    summeBarwerte,
    wert,
    nettoanfangsrendite: positiv ? jahre[0].reinertrag.dividedBy(wert).times(100) : null,
    faktor: positiv && !rohertrag1.isZero() ? wert.dividedBy(rohertrag1) : null,
    anteilVerkauf: positiv ? verkaufBarwert.dividedBy(wert).times(100) : null,
  };
}

/** Sensitivität: DCF-Wert bei veränderten Diskontzinsen (Zeilen) und Exit-Renditen (Spalten), Schritte in Prozentpunkten. */
export function sensitivitaet(g: DcfGrundlage, a: DcfAnnahmen, schritte: Decimal[]): { diskontzins: Decimal; exitRendite: Decimal; wert: Decimal | null }[][] | null {
  if (a.diskontzins === null || a.exitRendite === null) return null;
  return schritte.map((sd) =>
    schritte.map((se) => {
      const diskontzins = a.diskontzins!.plus(sd);
      const exitRendite = a.exitRendite!.plus(se);
      const wert = diskontzins.lessThanOrEqualTo(-100) || exitRendite.lessThanOrEqualTo(0) ? null : rechneDcf(g, { ...a, diskontzins, exitRendite }).wert;
      return { diskontzins, exitRendite, wert };
    }),
  );
}
