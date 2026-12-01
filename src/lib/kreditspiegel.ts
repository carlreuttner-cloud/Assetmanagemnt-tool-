/**
 * Kreditspiegel: je Kredit und Monat die belegte Restschuld (Vergleichsmonat und gewählter Monat),
 * Zins und Tilgung laut Bank (Kreditbuchungen) und laut Tilgungsplan für denselben Monat und die
 * Abweichung Bank gegen Plan. Reine Funktionen ohne Datenbankzugriff.
 *
 * Regeln:
 * - Restschuld nur aus Belegen (`restschuldNachweis`), nie aus Buchungssummen oder dem Plan.
 * - Plan nur aus einem hinterlegten Tilgungsplan; ohne Plan sind die Plan-Spalten „unbekannt“
 *   (es wird nicht aus Konditionen geschätzt).
 * - Fehlt eine fällige Buchung, ist der Bankwert „unbekannt“ (nicht 0) und der Kredit ist mit
 *   „Buchung fehlt“ markiert.
 * - Abweichungen ab 1 € (Betrag) gelten als Abweichung; kleinere sind Rundung.
 */
import { monatsende, monatsNummer, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { gueltigerTilgungsplan, restschuldNachweis, type KreditDaten, type RestschuldNachweis, type TilgungsplanDaten } from "./kredit";
import { zahlungsmonat, zurueckgezahlt } from "./quartalszahlungen";

const NULL = dezimal(0);

/** Ab diesem Betrag (in €) gilt ein Unterschied Bank gegen Plan als Abweichung. */
export const ABWEICHUNG_AB = dezimal(1);

export type Markierung = "abweichung" | "buchungFehlt" | "sondertilgung" | "keinPlan";
export const MARKIERUNGEN: readonly Markierung[] = ["abweichung", "buchungFehlt", "sondertilgung", "keinPlan"];

/** Warum für einen Monat kein Planwert vorliegt. */
export type PlanLuecke = "keinPlan" | "ausserhalb";

export interface SpiegelMonat {
  kreditId: string;
  /** Monatsnummer (Jahr × 12 + Monat − 1) */
  monat: number;
  monatsende: IsoDatum;
  /** Restschuld am Ende des Monats laut Beleg (null = unbekannt) */
  restschuld: RestschuldNachweis | null;
  /** Belegstand liegt im Monat selbst (sonst älter, mit eigenem Stichtag gezeigt) */
  restschuldImMonat: boolean;
  /** Laut Plan ist im Monat eine Rate fällig */
  faellig: boolean;
  bank: {
    /** null = fällig, aber nicht gebucht (unbekannt) */
    zins: Decimal | null;
    tilgung: Decimal | null;
    sondertilgung: Decimal;
    /** Tage der Buchungen (für die Herleitung) */
    tage: IsoDatum[];
  };
  /** null = kein Planwert (siehe `planLuecke`) */
  plan: { zins: Decimal; tilgung: Decimal; restschuld: Decimal | null; version: number; faelligAm: IsoDatum[] } | null;
  planLuecke: PlanLuecke | null;
  /** Bank − Plan; null, wenn eine Seite unbekannt ist */
  abweichung: { zins: Decimal | null; tilgung: Decimal | null; restschuld: Decimal | null };
  /** fehlende Buchungsarten im Monat */
  fehlt: Array<"ZINS" | "TILGUNG">;
  markierungen: Markierung[];
}

export interface SpiegelZeile extends SpiegelMonat {
  /** Vergleichsmonat (Standard: Vormonat) */
  vergleichMonat: number;
  vergleich: RestschuldNachweis | null;
  vergleichImMonat: boolean;
  /** Restschuld aktuell − Restschuld im Vergleichsmonat; null, wenn eine fehlt */
  veraenderung: Decimal | null;
}

/** Letzter vollständiger Monat zum Stichtag: am Monatsletzten der Monat selbst, sonst der Vormonat. */
export function letzterVollstaendigerMonat(stichtag: IsoDatum): number {
  const m = monatsNummer(stichtag);
  return monatsende(m) === stichtag ? m : m - 1;
}

/** „2026-11“ → Monatsnummer; ungültig → null */
export function monatAusSchluessel(text: string | undefined | null): number | null {
  const m = text?.match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return Number(m[1]) * 12 + Number(m[2]) - 1;
}

export const monatSchluessel = (m: number) => monatsende(m).slice(0, 7);

const imMonat = (d: IsoDatum, m: number) => monatsNummer(d) === m;

/** Plan des Monats: Zeilen des am Monatsende gültigen Plans, die im Monat fällig sind. */
function planImMonat(k: KreditDaten, m: number): { plan: SpiegelMonat["plan"]; luecke: PlanLuecke | null } {
  if (k.tilgungsplaene.length === 0) return { plan: null, luecke: "keinPlan" };
  const ende = monatsende(m);
  const p: TilgungsplanDaten | null = gueltigerTilgungsplan(k, ende);
  if (!p || p.zeilen.length === 0) return { plan: null, luecke: "keinPlan" };
  const daten = p.zeilen.map((z) => z.faelligAm).sort();
  const erster = monatsNummer(daten[0]);
  const letzter = monatsNummer(daten[daten.length - 1]);
  // Monat vor dem ersten bzw. nach dem letzten Planmonat: der Plan sagt dazu nichts
  // (z. B. nach dem Ende der Zinsbindung). Ausnahme: nach vollständiger Tilgung laut Plan.
  const zeilen = p.zeilen.filter((z) => imMonat(z.faelligAm, m));
  const letzteZeile = p.zeilen.reduce((a, b) => (b.faelligAm > a.faelligAm ? b : a));
  if (m < erster || (m > letzter && !letzteZeile.restschuld.isZero())) return { plan: null, luecke: "ausserhalb" };
  let rest: Decimal | null = null;
  let bisher: string | null = null;
  for (const z of p.zeilen) if (z.faelligAm <= ende && (bisher === null || z.faelligAm >= bisher)) { rest = z.restschuld; bisher = z.faelligAm; }
  return {
    plan: {
      zins: zeilen.reduce((s, z) => s.plus(z.zins), NULL),
      tilgung: zeilen.reduce((s, z) => s.plus(z.tilgung), NULL),
      restschuld: rest,
      version: p.version,
      faelligAm: zeilen.map((z) => z.faelligAm),
    },
    luecke: null,
  };
}

/** Kreditspiegel eines Kredits für einen Monat (ohne Vergleichsmonat). */
export function spiegelMonat(k: KreditDaten, m: number): SpiegelMonat {
  const ende = monatsende(m);
  const restschuld = restschuldNachweis(k, ende);
  const restschuldImMonat = !!restschuld && (restschuld.herkunft === "nichtAusgezahlt" || imMonat(restschuld.stichtag, m));
  const { plan, luecke } = planImMonat(k, m);

  let zins = NULL;
  let tilgung = NULL;
  let sonder = NULL;
  let zinsGebucht = false;
  let tilgungGebucht = false;
  const tage = new Set<IsoDatum>();
  for (const b of k.buchungen) {
    if (!imMonat(b.datum, m)) continue;
    if (b.art === "ZINS") { zins = zins.plus(b.betrag); zinsGebucht = true; }
    else if (b.art === "TILGUNG") { tilgung = tilgung.plus(b.betrag); tilgungGebucht = true; }
    else if (b.art === "SONDERTILGUNG") sonder = sonder.plus(b.betrag);
    else continue;
    tage.add(b.datum);
  }

  // Fällig: laut Plan eine Rate im Monat; ohne Plan nach Zahlweise und Laufzeit.
  const vorAuszahlung = !!k.auszahlungsdatum && m <= monatsNummer(k.auszahlungsdatum);
  const faellig = !vorAuszahlung && (plan ? plan.faelligAm.length > 0 && !plan.zins.plus(plan.tilgung).isZero() : zahlungsmonat(k, m) && !zurueckgezahlt(k, m));
  const tilgungErwartet = plan ? !plan.tilgung.isZero() : k.tilgungsart !== "ENDFAELLIG";
  const fehlt: SpiegelMonat["fehlt"] = [];
  if (faellig && !zinsGebucht && (plan ? !plan.zins.isZero() : true)) fehlt.push("ZINS");
  if (faellig && !tilgungGebucht && tilgungErwartet) fehlt.push("TILGUNG");
  const bankZins = fehlt.includes("ZINS") ? null : zins;
  const bankTilgung = fehlt.includes("TILGUNG") ? null : tilgung;

  const diff = (a: Decimal | null, b: Decimal | null | undefined) => (a === null || b === null || b === undefined ? null : a.minus(b));
  const abweichung = {
    zins: plan ? diff(bankZins, plan.zins) : null,
    tilgung: plan ? diff(bankTilgung, plan.tilgung) : null,
    restschuld: plan && restschuld && restschuldImMonat ? diff(restschuld.betrag, plan.restschuld) : null,
  };
  const markierungen: Markierung[] = [];
  if ([abweichung.zins, abweichung.tilgung, abweichung.restschuld].some((d) => d !== null && istAbweichung(d))) markierungen.push("abweichung");
  if (fehlt.length > 0) markierungen.push("buchungFehlt");
  if (sonder.greaterThan(0)) markierungen.push("sondertilgung");
  const getilgt = !!restschuld && restschuld.herkunft !== "nichtAusgezahlt" && restschuld.betrag.lessThanOrEqualTo(0) && tage.size === 0;
  if (!plan && !vorAuszahlung && !getilgt) markierungen.push("keinPlan");

  return {
    kreditId: k.id,
    monat: m,
    monatsende: ende,
    restschuld,
    restschuldImMonat,
    faellig,
    bank: { zins: bankZins, tilgung: bankTilgung, sondertilgung: sonder, tage: [...tage].sort() },
    plan,
    planLuecke: plan ? null : luecke,
    abweichung,
    fehlt,
    markierungen,
  };
}

export const istAbweichung = (d: Decimal) => d.abs().greaterThanOrEqualTo(ABWEICHUNG_AB);

/** Kreditspiegel-Zeile: gewählter Monat mit Restschuld im Vergleichsmonat und Veränderung. */
export function spiegelZeile(k: KreditDaten, m: number, vergleichMonat: number = m - 1): SpiegelZeile {
  const aktuell = spiegelMonat(k, m);
  const vergleich = restschuldNachweis(k, monatsende(vergleichMonat));
  const vergleichImMonat = !!vergleich && (vergleich.herkunft === "nichtAusgezahlt" || imMonat(vergleich.stichtag, vergleichMonat));
  return {
    ...aktuell,
    vergleichMonat,
    vergleich,
    vergleichImMonat,
    veraenderung: aktuell.restschuld && vergleich ? aktuell.restschuld.betrag.minus(vergleich.betrag) : null,
  };
}

/** Ob ein Kredit im Monat für den Spiegel relevant ist (ausgezahlt und nicht schon länger getilgt). */
export function imSpiegel(z: SpiegelZeile): boolean {
  const offen = (n: RestschuldNachweis | null) => n === null || (n.herkunft !== "nichtAusgezahlt" && n.betrag.greaterThan(0));
  return offen(z.restschuld) || offen(z.vergleich) || z.bank.tage.length > 0;
}

/** Monatsverlauf der letzten `anzahl` Monate bis einschließlich `bis` (älteste zuerst). */
export function monatsverlauf(k: KreditDaten, bis: number, anzahl = 12): SpiegelMonat[] {
  return Array.from({ length: anzahl }, (_, i) => spiegelMonat(k, bis - anzahl + 1 + i));
}

export interface SpiegelSumme {
  kredite: number;
  vergleich: Decimal;
  aktuell: Decimal;
  veraenderung: Decimal;
  bankZins: Decimal;
  bankTilgung: Decimal;
  sondertilgung: Decimal;
  planZins: Decimal;
  planTilgung: Decimal;
  abweichungZins: Decimal;
  abweichungTilgung: Decimal;
  abweichungRestschuld: Decimal;
  /** Anzahl Kredite, deren Wert in der jeweiligen Spalte unbekannt ist und nicht mitgezählt wurde */
  fehlt: Record<"vergleich" | "aktuell" | "veraenderung" | "bankZins" | "bankTilgung" | "planZins" | "planTilgung" | "abweichungZins" | "abweichungTilgung" | "abweichungRestschuld", number>;
  markierungen: Record<Markierung, number>;
}

/** Summe mehrerer Zeilen; unbekannte Werte zählen nicht als 0, sondern werden je Spalte gezählt. */
export function summiereSpiegel(zeilen: SpiegelZeile[]): SpiegelSumme {
  const fehlt: SpiegelSumme["fehlt"] = { vergleich: 0, aktuell: 0, veraenderung: 0, bankZins: 0, bankTilgung: 0, planZins: 0, planTilgung: 0, abweichungZins: 0, abweichungTilgung: 0, abweichungRestschuld: 0 };
  const summe = (schluessel: keyof SpiegelSumme["fehlt"], wert: (z: SpiegelZeile) => Decimal | null | undefined) =>
    zeilen.reduce((s, z) => {
      const w = wert(z);
      if (w === null || w === undefined) {
        fehlt[schluessel]++;
        return s;
      }
      return s.plus(w);
    }, NULL);
  const markierungen = Object.fromEntries(MARKIERUNGEN.map((m) => [m, zeilen.filter((z) => z.markierungen.includes(m)).length])) as Record<Markierung, number>;
  return {
    kredite: zeilen.length,
    vergleich: summe("vergleich", (z) => z.vergleich?.betrag),
    aktuell: summe("aktuell", (z) => z.restschuld?.betrag),
    veraenderung: summe("veraenderung", (z) => z.veraenderung),
    bankZins: summe("bankZins", (z) => z.bank.zins),
    bankTilgung: summe("bankTilgung", (z) => z.bank.tilgung),
    sondertilgung: zeilen.reduce((s, z) => s.plus(z.bank.sondertilgung), NULL),
    planZins: summe("planZins", (z) => z.plan?.zins),
    planTilgung: summe("planTilgung", (z) => z.plan?.tilgung),
    abweichungZins: summe("abweichungZins", (z) => z.abweichung.zins),
    abweichungTilgung: summe("abweichungTilgung", (z) => z.abweichung.tilgung),
    abweichungRestschuld: summe("abweichungRestschuld", (z) => z.abweichung.restschuld),
    fehlt,
    markierungen,
  };
}

/** Für die Arbeitsliste: Markierungen, die ein Handeln verlangen (Abweichung, fehlende Buchung). */
export function handlungsbedarf(z: SpiegelMonat): Markierung[] {
  return z.markierungen.filter((m) => m === "abweichung" || m === "buchungFehlt");
}

