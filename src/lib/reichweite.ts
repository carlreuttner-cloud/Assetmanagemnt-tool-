/**
 * Reichweite des Gesellschaftskontos („Wie lange reicht das Guthaben?“): typischer Zufluss der
 * Hausverwaltungen je Quartal, künftiger Kapitaldienst und geplante Zahlungen, Fortschreibung des
 * Kontostands Quartal für Quartal. Reine Funktionen ohne Datenbankzugriff.
 *
 * Regeln:
 * - Zufluss je Quartal = Durchschnitt der Überweisungen der Hausverwaltungen an die Gesellschaft in
 *   den letzten 4 abgeschlossenen Quartalen. Quartale vor der ersten erfassten Überweisung zählen
 *   nicht mit (kürzere Historie, so gekennzeichnet). Ausreißer: Quartalssumme weicht mehr als
 *   AUSREISSER_PROZENT vom Median ab; sie zählen mit, werden aber markiert.
 *   Eine eigene Annahme der Gesellschaft (Zufluss je Quartal) ersetzt den Durchschnitt.
 * - Kapitaldienst = Zins und Tilgung je Monat wie in „Zins & Tilgung je Quartal“ (Ist, sonst Plan
 *   nach der Zahlweise). Schlusszahlungen am Laufzeitende zählen nicht (Anschlussfinanzierung
 *   angenommen) und werden als Hinweis genannt.
 * - Sonstige Zahlungen = Planpositionen der Liquiditätsplanung (Ausgaben und Ausschüttungen als
 *   Abfluss, sonstige Einnahmen als Zufluss).
 * - Fortschreibung ab dem jüngsten Kontostand: jeder Monat nach dessen Stichtag mit Zufluss ÷ 3,
 *   abzüglich Kapitaldienst und Planpositionen des Monats. Der Stand am Quartalsende ist der Punkt
 *   im Diagramm.
 * - „Reicht bis“ = letztes Quartalsende, an dem der Stand noch mindestens den Mindestpuffer
 *   (Mindestliquidität; fehlt sie, 0) erreicht. Ohne Kontostand oder Zufluss: unbekannt.
 */
import { monatsende, monatsNummer, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import type { KreditDaten, ReferenzWert } from "./kredit";
import type { PlanpositionDaten } from "./liquiditaet";
import { quartalsZahlungen, quartalVonDatum, type QuartalNr } from "./quartalszahlungen";

const NULL = dezimal(0);
/** Abweichung vom Median, ab der ein Quartal als Ausreißer markiert wird */
export const AUSREISSER_PROZENT = 30;
/** Fortschreibung über so viele Quartale ab dem laufenden */
export const REICHWEITE_QUARTALE = 12;
/** Hinweis in der Arbeitsliste, wenn das Guthaben in weniger Quartalen nicht mehr reicht */
export const REICHWEITE_HINWEIS_QUARTALE = 4;

export interface ZuflussQuartal {
  quartal: QuartalNr;
  summe: Decimal;
  anzahl: number;
  ausreisser: boolean;
}

export interface Zufluss {
  quartale: ZuflussQuartal[];
  /** Durchschnitt je Quartal; null = keine Überweisung erfasst */
  durchschnitt: Decimal | null;
  median: Decimal | null;
  /** weniger als 4 Quartale Historie */
  kurz: boolean;
  ersteUeberweisung: IsoDatum | null;
}

const median = (werte: Decimal[]): Decimal | null => {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a.comparedTo(b));
  const mitte = Math.floor(s.length / 2);
  return s.length % 2 ? s[mitte] : s[mitte - 1].plus(s[mitte]).dividedBy(2);
};

/** Zufluss je Quartal aus den Überweisungen der letzten 4 abgeschlossenen Quartale vor `heute`. */
export function zuflussJeQuartal(ueberweisungen: Array<{ datum: IsoDatum; betrag: Decimal }>, heute: IsoDatum): Zufluss {
  const jetzt = quartalVonDatum(heute);
  const bisher = ueberweisungen.filter((u) => u.datum <= heute);
  const erste = bisher.map((u) => u.datum).sort()[0] ?? null;
  if (!erste) return { quartale: [], durchschnitt: null, median: null, kurz: false, ersteUeberweisung: null };
  const ab = Math.max(jetzt - 4, quartalVonDatum(erste));
  const quartale: ZuflussQuartal[] = [];
  for (let q = ab; q < jetzt; q++) {
    const darin = bisher.filter((u) => quartalVonDatum(u.datum) === q);
    quartale.push({ quartal: q, summe: darin.reduce((s, u) => s.plus(u.betrag), NULL), anzahl: darin.length, ausreisser: false });
  }
  if (quartale.length === 0) return { quartale, durchschnitt: null, median: null, kurz: true, ersteUeberweisung: erste };
  const m = median(quartale.map((q) => q.summe));
  if (m && m.greaterThan(0) && quartale.length >= 3)
    for (const q of quartale) q.ausreisser = q.summe.minus(m).abs().dividedBy(m).times(100).greaterThan(AUSREISSER_PROZENT);
  return {
    quartale,
    durchschnitt: quartale.reduce((s, q) => s.plus(q.summe), NULL).dividedBy(quartale.length).toDecimalPlaces(2),
    median: m,
    kurz: quartale.length < 4,
    ersteUeberweisung: erste,
  };
}

export interface ReichweiteQuartal {
  quartal: QuartalNr;
  zufluss: Decimal;
  kapitaldienst: Decimal;
  abfluesse: Decimal;
  einnahmen: Decimal;
  /** Zufluss + Einnahmen − Kapitaldienst − Abflüsse im Quartal (ab dem Kontostand) */
  saldo: Decimal;
  /** Stand am Quartalsende */
  bestand: Decimal;
  reicht: boolean;
  /** Kapitaldienst unvollständig (fehlende Buchung oder Planangabe) */
  luecke: boolean;
  schlusszahlung: Decimal;
}

export type ReichweiteStatus =
  | { art: "unbekannt"; grund: "kontostand" | "zufluss" }
  /** reicht über alle Quartale der Fortschreibung */
  | { art: "reicht"; bis: QuartalNr }
  /** letztes Quartal mit ausreichendem Stand; null = reicht schon im laufenden Quartal nicht */
  | { art: "endet"; bis: QuartalNr | null; ersteLuecke: QuartalNr; quartaleBisLuecke: number; fehlbetragJeQuartal: Decimal | null };

export interface Reichweite {
  start: { betrag: Decimal; stichtag: IsoDatum } | null;
  zufluss: Zufluss;
  /** im Modell verwendeter Zufluss je Quartal */
  zuflussAnnahme: Decimal | null;
  zuflussQuelle: "durchschnitt" | "annahme" | null;
  mindestpuffer: Decimal | null;
  quartale: ReichweiteQuartal[];
  status: ReichweiteStatus;
}

export function reichweite(e: {
  heute: IsoDatum;
  kontostand: { betrag: Decimal; stichtag: IsoDatum } | null;
  ueberweisungen: Array<{ datum: IsoDatum; betrag: Decimal }>;
  zuflussAnnahme: Decimal | null;
  kredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  positionen: PlanpositionDaten[];
  mindestpuffer: Decimal | null;
  anzahl?: number;
}): Reichweite {
  const zufluss = zuflussJeQuartal(e.ueberweisungen, e.heute);
  const annahme = e.zuflussAnnahme ?? zufluss.durchschnitt;
  const basis = { start: e.kontostand, zufluss, zuflussAnnahme: annahme, zuflussQuelle: e.zuflussAnnahme ? ("annahme" as const) : zufluss.durchschnitt ? ("durchschnitt" as const) : null, mindestpuffer: e.mindestpuffer };
  if (!e.kontostand) return { ...basis, quartale: [], status: { art: "unbekannt", grund: "kontostand" } };
  if (!annahme) return { ...basis, quartale: [], status: { art: "unbekannt", grund: "zufluss" } };

  const jetzt = quartalVonDatum(e.heute);
  const startQ = Math.min(quartalVonDatum(e.kontostand.stichtag), jetzt);
  const endQ = jetzt + (e.anzahl ?? REICHWEITE_QUARTALE) - 1;
  const ersterMonat = monatsNummer(e.kontostand.stichtag) + (monatsende(monatsNummer(e.kontostand.stichtag)) > e.kontostand.stichtag ? 0 : 1);
  const letzterMonat = endQ * 3 + 2;

  // Kapitaldienst je Monat (Ist bzw. Plan), Lücken und Schlusszahlungen
  const dienst = new Map<number, { betrag: Decimal; schluss: Decimal }>();
  const luecken = new Set<number>();
  for (const k of e.kredite) {
    for (const z of quartalsZahlungen(k, e.referenzwerte, e.heute, startQ, endQ)) {
      for (const m of z.monate) {
        const nr = monatsNummer(m.monat);
        if (m.monat <= e.kontostand.stichtag) continue;
        const d = dienst.get(nr) ?? { betrag: NULL, schluss: NULL };
        dienst.set(nr, { betrag: d.betrag.plus(m.zins).plus(m.tilgung), schluss: d.schluss.plus(m.schlusszahlung) });
      }
      for (const f of [...z.fehlendeIst, ...z.fehlendePlan]) if (f > e.kontostand.stichtag) luecken.add(quartalVonDatum(f));
    }
  }
  const zuflussMonat = annahme.dividedBy(3);
  const quartale: ReichweiteQuartal[] = [];
  let bestand = e.kontostand.betrag;
  const grenze = e.mindestpuffer ?? NULL;
  for (let q = startQ; q <= endQ; q++) {
    const z = { zufluss: NULL, kapitaldienst: NULL, abfluesse: NULL, einnahmen: NULL, schluss: NULL };
    for (let m = q * 3; m <= q * 3 + 2; m++) {
      if (m < ersterMonat || m > letzterMonat) continue;
      z.zufluss = z.zufluss.plus(zuflussMonat);
      const d = dienst.get(m);
      if (d) {
        z.kapitaldienst = z.kapitaldienst.plus(d.betrag);
        z.schluss = z.schluss.plus(d.schluss);
      }
      for (const p of e.positionen) {
        if (monatsNummer(p.monat) !== m) continue;
        if (p.art === "EINNAHME") z.einnahmen = z.einnahmen.plus(p.betrag);
        else z.abfluesse = z.abfluesse.plus(p.betrag);
      }
    }
    const saldo = z.zufluss.plus(z.einnahmen).minus(z.kapitaldienst).minus(z.abfluesse);
    bestand = bestand.plus(saldo);
    if (q < jetzt) continue; // vergangene Quartale nach dem Kontostand fließen nur in den Bestand ein
    quartale.push({
      quartal: q,
      zufluss: z.zufluss.toDecimalPlaces(2),
      kapitaldienst: z.kapitaldienst,
      abfluesse: z.abfluesse,
      einnahmen: z.einnahmen,
      saldo: saldo.toDecimalPlaces(2),
      bestand: bestand.toDecimalPlaces(2),
      reicht: bestand.greaterThanOrEqualTo(grenze),
      luecke: luecken.has(q),
      schlusszahlung: z.schluss,
    });
  }
  const ersteLueckeIdx = quartale.findIndex((q) => !q.reicht);
  if (ersteLueckeIdx === -1) return { ...basis, quartale, status: { art: "reicht", bis: endQ } };
  const danach = quartale.slice(ersteLueckeIdx);
  const mittel = danach.reduce((s, q) => s.plus(q.saldo), NULL).dividedBy(danach.length);
  return {
    ...basis,
    quartale,
    status: {
      art: "endet",
      bis: ersteLueckeIdx === 0 ? null : quartale[ersteLueckeIdx - 1].quartal,
      ersteLuecke: quartale[ersteLueckeIdx].quartal,
      quartaleBisLuecke: ersteLueckeIdx,
      fehlbetragJeQuartal: mittel.isNegative() ? mittel.negated().toDecimalPlaces(2) : null,
    },
  };
}

/** Sortierwert „kritisch zuerst“: Anzahl Quartale bis zur Lücke; reicht = sehr groß; unbekannt = null. */
export function reichweiteSortwert(r: Reichweite): number | null {
  if (r.status.art === "unbekannt") return null;
  if (r.status.art === "reicht") return 999;
  return r.status.quartaleBisLuecke;
}

