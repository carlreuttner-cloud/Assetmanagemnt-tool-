/**
 * Kapitaldienst zum Quartalsende je Gesellschaft: Reicht das Gesellschaftskonto für die bis zum
 * Quartalsende fälligen Zinsen und Tilgungen, und aus welchem HV-Konto wäre ein Übertrag nötig?
 * Reine Funktionen ohne Datenbankzugriff.
 *
 * Regeln:
 * - Fällig = Zins und Tilgung aller Monate nach dem Stichtag des Gesellschaftskontos (ohne Stand:
 *   nach dem Stichtag der Ansicht) bis zum Quartalsende. Grundlage ist dieselbe Rechnung wie in
 *   „Zins & Tilgung je Quartal“ (`quartalsZahlungen`): gebuchte Ist-Zahlungen, sonst Tilgungsplan
 *   bzw. Kreditkonditionen nach der Zahlweise des Kredits. Sondertilgungen zählen nicht; eine
 *   Schlusszahlung am Laufzeitende wird nur als Hinweis genannt (Anschlussfinanzierung).
 * - Kontostand = Summe der jüngsten belegten Stände je Gesellschaftskonto; ohne Stand unbekannt.
 * - Ergebnis: Kontostand ≥ Fällig → Puffer = Kontostand − Fällig; liegt der Puffer unter der
 *   Mindestliquidität der Gesellschaft, wird das markiert. Sonst Fehlbetrag = Fällig − Kontostand und ein Vorschlag, aus welchen HV-Konten übertragen werden könnte (größter Stand
 *   zuerst, nur positive Stände; reicht keins allein, mehrere). Reicht auch das nicht, bleibt ein Rest.
 * - Unvollständige Zahlungen (fehlende Buchung, fehlende Angabe für den Plan) machen das Ergebnis
 *   „unvollständig“; unbekannte Teile werden nie als 0 gezählt.
 */
import type { IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import type { KreditDaten, ReferenzWert } from "./kredit";
import { quartalsende, quartalsZahlungen, quartalVonDatum, type QuartalNr, type ZahlungsMonat } from "./quartalszahlungen";

const NULL = dezimal(0);

export interface FaelligKredit {
  kreditId: string;
  zins: Decimal;
  tilgung: Decimal;
  summe: Decimal;
  monate: ZahlungsMonat[];
  /** Zahlungsmonate ohne Buchung bzw. ohne Planwert im Zeitraum */
  fehlend: IsoDatum[];
  /** Schlusszahlung im Zeitraum (nicht in der Summe) */
  schlusszahlung: Decimal;
  /** Plan nach Ende der Zinsbindung mit bisherigem Zinssatz */
  annahme: boolean;
}

/** Zins und Tilgung eines Kredits in den Monaten nach `ab` bis zum Ende des Quartals `bis`. */
export function faelligBis(k: KreditDaten, referenzwerte: ReferenzWert[], heute: IsoDatum, ab: IsoDatum, bis: QuartalNr): FaelligKredit {
  const von = Math.min(quartalVonDatum(ab), bis);
  const zeilen = quartalsZahlungen(k, referenzwerte, heute, von, bis);
  const monate = zeilen.flatMap((z) => z.monate).filter((m) => m.monat > ab && m.monat <= quartalsende(bis));
  const fehlend = zeilen.flatMap((z) => [...z.fehlendeIst, ...z.fehlendePlan]).filter((m) => m > ab);
  const zins = monate.reduce((s, m) => s.plus(m.zins), NULL);
  const tilgung = monate.reduce((s, m) => s.plus(m.tilgung), NULL);
  return {
    kreditId: k.id,
    zins,
    tilgung,
    summe: zins.plus(tilgung),
    monate,
    fehlend,
    schlusszahlung: monate.reduce((s, m) => s.plus(m.schlusszahlung), NULL),
    annahme: monate.some((m) => m.nachZinsbindung),
  };
}

export interface HvKontoQuelle {
  hvKontoId: string;
  hausId: string;
  haus: string;
  /** null = kein Stand bekannt */
  betrag: Decimal | null;
  stichtag: IsoDatum | null;
  veraltet: boolean;
}

export interface Uebertrag {
  hvKontoId: string;
  hausId: string;
  haus: string;
  betrag: Decimal;
  /** Stand des HV-Kontos vor dem Übertrag */
  stand: Decimal;
  stichtag: IsoDatum | null;
}

/**
 * Vorschlag für Überträge von HV-Konten: Deckt ein Konto den Fehlbetrag allein, das mit dem
 * größten Stand; sonst nacheinander die größten Stände. Konten ohne Stand oder mit Stand ≤ 0
 * werden nicht vorgeschlagen.
 */
export function uebertragsVorschlag(fehlbetrag: Decimal, konten: HvKontoQuelle[]): { uebertraege: Uebertrag[]; rest: Decimal } {
  const verfuegbar = konten.filter((k) => k.betrag && k.betrag.greaterThan(0)).sort((a, b) => b.betrag!.comparedTo(a.betrag!));
  const uebertraege: Uebertrag[] = [];
  let rest = fehlbetrag;
  for (const k of verfuegbar) {
    if (!rest.greaterThan(0)) break;
    const betrag = k.betrag!.lessThan(rest) ? k.betrag! : rest;
    uebertraege.push({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, betrag, stand: k.betrag!, stichtag: k.stichtag });
    rest = rest.minus(betrag);
  }
  return { uebertraege, rest: rest.greaterThan(0) ? rest : NULL };
}

export type QuartalErgebnis =
  | { art: "reicht"; puffer: Decimal; unterMindest: boolean }
  | { art: "fehlbetrag"; fehlbetrag: Decimal; uebertraege: Uebertrag[]; rest: Decimal }
  | { art: "unbekannt"; grund: "kontostand" | "kapitaldienst" };

export interface KapitaldienstQuartal {
  gesellschaftId: string;
  quartal: QuartalNr;
  /** Zahlungen nach diesem Tag zählen (Stichtag des Gesellschaftskontos bzw. der Ansicht) */
  ab: IsoDatum;
  kredite: FaelligKredit[];
  faellig: { zins: Decimal; tilgung: Decimal; summe: Decimal; unvollstaendig: boolean; schlusszahlung: Decimal; annahme: boolean };
  kontostand: Decimal | null;
  hvSumme: Decimal | null;
  mindestpuffer: Decimal | null;
  ergebnis: QuartalErgebnis;
}

export function kapitaldienstQuartal(e: {
  gesellschaftId: string;
  quartal: QuartalNr;
  heute: IsoDatum;
  kredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  /** Summe der Gesellschaftskonten und jüngster Stichtag; null = unbekannt */
  kontostand: { betrag: Decimal; stichtag: IsoDatum } | null;
  hvKonten: HvKontoQuelle[];
  mindestpuffer: Decimal | null;
}): KapitaldienstQuartal {
  const ab = e.kontostand && e.kontostand.stichtag < quartalsende(e.quartal) ? e.kontostand.stichtag : e.heute;
  const kredite = e.kredite
    .map((k) => faelligBis(k, e.referenzwerte, e.heute, ab, e.quartal))
    .filter((k) => !k.summe.isZero() || k.fehlend.length > 0 || !k.schlusszahlung.isZero());
  const plus = (w: (k: FaelligKredit) => Decimal) => kredite.reduce((s, k) => s.plus(w(k)), NULL);
  const faellig = {
    zins: plus((k) => k.zins),
    tilgung: plus((k) => k.tilgung),
    summe: plus((k) => k.summe),
    unvollstaendig: kredite.some((k) => k.fehlend.length > 0),
    schlusszahlung: plus((k) => k.schlusszahlung),
    annahme: kredite.some((k) => k.annahme),
  };
  const bekannteHv = e.hvKonten.filter((k) => k.betrag !== null);
  const hvSumme = bekannteHv.length ? bekannteHv.reduce((s, k) => s.plus(k.betrag!), NULL) : null;
  let ergebnis: QuartalErgebnis;
  const alleFehlen = kredite.length > 0 && kredite.every((k) => k.summe.isZero() && k.fehlend.length > 0);
  if (!e.kontostand) ergebnis = { art: "unbekannt", grund: "kontostand" };
  else if (alleFehlen) ergebnis = { art: "unbekannt", grund: "kapitaldienst" };
  else if (e.kontostand.betrag.greaterThanOrEqualTo(faellig.summe)) {
    const puffer = e.kontostand.betrag.minus(faellig.summe);
    ergebnis = { art: "reicht", puffer, unterMindest: !!e.mindestpuffer && puffer.lessThan(e.mindestpuffer) };
  } else {
    const fehlbetrag = faellig.summe.minus(e.kontostand.betrag);
    ergebnis = { art: "fehlbetrag", fehlbetrag, ...uebertragsVorschlag(fehlbetrag, e.hvKonten) };
  }
  return { gesellschaftId: e.gesellschaftId, quartal: e.quartal, ab, kredite, faellig, kontostand: e.kontostand?.betrag ?? null, hvSumme, mindestpuffer: e.mindestpuffer, ergebnis };
}
