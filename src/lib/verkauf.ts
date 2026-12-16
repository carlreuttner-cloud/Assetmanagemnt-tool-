/**
 * Verkaufte Häuser: Kennzahlen aus den Ausgangsdaten von Kauf und Verkauf. Gespeichert werden nur
 * Kaufpreis, Kaufnebenkosten, Verkaufsdatum, Verkaufspreis, Verkaufskosten, Kreditablöse und
 * Vorfälligkeitsentschädigung (laut Kaufvertrag bzw. Bankabrechnung); alles andere wird hier gerechnet.
 * Fehlt eine Ausgangszahl, ist das Ergebnis unbekannt (null) und `fehlt` nennt die Angabe. Reine Funktionen.
 */
import type { IsoDatum } from "./datum";
import { tageZwischen } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { jahresNettokaltmiete } from "./miete";

export interface VerkaufEingabe {
  kaufdatum: IsoDatum | null;
  kaufpreis: Decimal | null;
  kaufnebenkosten: Decimal | null;
  verkaufsdatum: IsoDatum;
  verkaufspreis: Decimal | null;
  verkaufskosten: Decimal | null;
  kreditabloese: Decimal | null;
  vorfaelligkeit: Decimal | null;
  /** Summe der erfassten Investitionen bis zum Verkauf (keine erfassten = 0, das ist eine Liste, keine Lücke) */
  investitionen: Decimal;
  /** letzter Verkehrswert bis zum Verkaufsdatum */
  verkehrswert: { wert: Decimal; stichtag: IsoDatum } | null;
  /** Soll-Monatsmiete der letzten Mieterliste bis zum Verkaufsdatum */
  miete: { sollMonat: Decimal | null; unvollstaendig: boolean; stichtag: IsoDatum } | null;
}

export type VerkaufLuecke = "kaufdatum" | "kaufpreis" | "kaufnebenkosten" | "verkaufspreis" | "verkaufskosten" | "kreditabloese" | "vorfaelligkeit" | "verkehrswert" | "miete";

export interface Ergebnis {
  wert: Decimal | null;
  fehlt: VerkaufLuecke[];
}

export interface VerkaufKennzahlen {
  /** Haltedauer in Jahren (Tage ÷ 365,25) */
  haltedauer: Ergebnis;
  /** Gesamtinvestition: Kaufpreis + Kaufnebenkosten + Investitionen */
  einsatz: Ergebnis;
  /** Nettoverkaufserlös: Verkaufspreis − Verkaufskosten */
  nettoerloes: Ergebnis;
  /** Veräußerungsergebnis: Nettoverkaufserlös − Gesamtinvestition (vor Steuern, ohne laufende Erträge) */
  gewinn: Ergebnis;
  /** Wertänderung pro Jahr: (Verkaufspreis ÷ Kaufpreis)^(1 ÷ Haltedauer) − 1, in Prozent */
  wertaenderungPa: Ergebnis;
  /** Verkaufsfaktor: Verkaufspreis ÷ Soll-Jahresnettokaltmiete zum Verkauf */
  faktor: Ergebnis & { jnkm: Decimal | null; mieteUnvollstaendig: boolean };
  /** Verkaufspreis im Vergleich zum letzten Verkehrswert vor dem Verkauf, in Prozent */
  abweichungVerkehrswert: Ergebnis;
  /** Zufluss an die Gesellschaft: Verkaufspreis − Verkaufskosten − Kreditablöse − Vorfälligkeitsentschädigung */
  zufluss: Ergebnis;
}

const ergebnis = (fehlt: VerkaufLuecke[], rechne: () => Decimal | null): Ergebnis => (fehlt.length ? { wert: null, fehlt } : { wert: rechne(), fehlt: [] });

function luecken(e: VerkaufEingabe, felder: VerkaufLuecke[]): VerkaufLuecke[] {
  return felder.filter((f) => {
    switch (f) {
      case "verkehrswert":
        return !e.verkehrswert;
      case "miete":
        return !e.miete || e.miete.sollMonat === null || e.miete.sollMonat.isZero();
      default:
        return e[f] === null;
    }
  });
}

export function haltedauerJahre(kaufdatum: IsoDatum, verkaufsdatum: IsoDatum): Decimal {
  return dezimal(tageZwischen(kaufdatum, verkaufsdatum)).dividedBy(dezimal("365.25"));
}

export function verkaufKennzahlen(e: VerkaufEingabe): VerkaufKennzahlen {
  const jahre = e.kaufdatum ? haltedauerJahre(e.kaufdatum, e.verkaufsdatum) : null;
  const haltedauer = ergebnis(luecken(e, ["kaufdatum"]), () => jahre);
  const einsatz = ergebnis(luecken(e, ["kaufpreis", "kaufnebenkosten"]), () => e.kaufpreis!.plus(e.kaufnebenkosten!).plus(e.investitionen));
  const nettoerloes = ergebnis(luecken(e, ["verkaufspreis", "verkaufskosten"]), () => e.verkaufspreis!.minus(e.verkaufskosten!));
  const gewinn = ergebnis([...nettoerloes.fehlt, ...einsatz.fehlt], () => nettoerloes.wert!.minus(einsatz.wert!));
  const wertaenderungPa = ergebnis(luecken(e, ["kaufpreis", "verkaufspreis", "kaufdatum"]), () => {
    if (!jahre || jahre.lte(0) || e.kaufpreis!.lte(0) || e.verkaufspreis!.lte(0)) return null;
    // Decimal.pow mit gebrochenem Exponenten rechnet genau genug (über ln/exp)
    return e.verkaufspreis!.dividedBy(e.kaufpreis!).pow(dezimal(1).dividedBy(jahre)).minus(1).times(100);
  });
  const jnkm = e.miete?.sollMonat ? jahresNettokaltmiete(e.miete.sollMonat) : null;
  const faktor = {
    ...ergebnis(luecken(e, ["verkaufspreis", "miete"]), () => e.verkaufspreis!.dividedBy(jnkm!)),
    jnkm,
    mieteUnvollstaendig: e.miete?.unvollstaendig ?? false,
  };
  const abweichungVerkehrswert = ergebnis(luecken(e, ["verkaufspreis", "verkehrswert"]), () =>
    e.verkehrswert!.wert.isZero() ? null : e.verkaufspreis!.dividedBy(e.verkehrswert!.wert).minus(1).times(100),
  );
  const zufluss = ergebnis(luecken(e, ["verkaufspreis", "verkaufskosten", "kreditabloese", "vorfaelligkeit"]), () =>
    e.verkaufspreis!.minus(e.verkaufskosten!).minus(e.kreditabloese!).minus(e.vorfaelligkeit!),
  );
  return { haltedauer, einsatz, nettoerloes, gewinn, wertaenderungPa, faktor, abweichungVerkehrswert, zufluss };
}

/** Summe über mehrere Verkäufe; fehlt ein Teil, ist sie unvollständig (Teilsumme der bekannten Werte). */
export function summeErgebnisse(werte: Ergebnis[]): { wert: Decimal | null; unvollstaendig: boolean; bekannt: number } {
  const bekannt = werte.filter((w): w is Ergebnis & { wert: Decimal } => w.wert !== null);
  return {
    wert: bekannt.length === 0 ? null : bekannt.reduce((s, w) => s.plus(w.wert), dezimal(0)),
    unvollstaendig: bekannt.length < werte.length,
    bekannt: bekannt.length,
  };
}

/** Ist das Haus zum Tag verkauft (Übergang Nutzen/Lasten am oder vor dem Tag)? */
export function istVerkauft(verkaufsdatum: IsoDatum | null, tag: IsoDatum): boolean {
  return verkaufsdatum !== null && verkaufsdatum <= tag;
}
