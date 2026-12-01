/**
 * Zins- und Tilgungszahlungen je Kredit und Quartal: vergangene Monate aus gebuchten
 * Ist-Zahlungen (Buchungsarten Zins und Tilgung), kommende Monate als Plan aus dem
 * gültigen Tilgungsplan bzw. aus Restschuld, Zinssatz und Rate (gleiche Rechnung wie die
 * Liquiditätsplanung, `kapitaldienstPlan`). Sondertilgungen (nur Ist) und Schlusszahlungen
 * am Laufzeitende (nur Plan) stehen getrennt und zählen nicht zu „Zinsen + Tilgung“.
 *
 * Fehlende Ist-Buchungen werden nie mit Planwerten aufgefüllt, sondern als Lücke gezählt;
 * fehlt eine Angabe für den Plan (Restschuld, Zinssatz), ist der Planwert unbekannt.
 * Reine Funktionen ohne Datenbankzugriff.
 */
import { monatsende, monatsNummer, type IsoDatum } from "./datum";
import { Decimal, dezimal } from "./geld";
import { PERIODEN_PRO_JAHR, restschuldNachweis, type KreditDaten, type ReferenzWert } from "./kredit";
import { kapitaldienstPlan, type KapitaldienstQuelle, type KreditLuecke } from "./liquiditaet";

const NULL = dezimal(0);

export type ZahlungsArt = "ist" | "plan" | "gemischt";

/** Ein Quartal als Nummer (Jahr × 4 + Quartal − 1), damit sich leicht rechnen lässt. */
export type QuartalNr = number;

export const quartalVonMonat = (monatNr: number): QuartalNr => Math.floor(monatNr / 3);
export const quartalVonDatum = (datum: IsoDatum): QuartalNr => quartalVonMonat(monatsNummer(datum));
export const quartalJahr = (q: QuartalNr) => Math.floor(q / 4);
/** 1 bis 4 */
export const quartalImJahr = (q: QuartalNr) => (q % 4) + 1;
export const quartalsende = (q: QuartalNr): IsoDatum => monatsende(q * 3 + 2);
export const quartalsanfang = (q: QuartalNr): IsoDatum => `${quartalJahr(q)}-${String((q % 4) * 3 + 1).padStart(2, "0")}-01`;
/** Schlüssel für Adressen, z. B. „2026-4“ */
export const quartalSchluessel = (q: QuartalNr) => `${quartalJahr(q)}-${quartalImJahr(q)}`;
export function quartalAusSchluessel(text: string | undefined): QuartalNr | null {
  const m = text?.match(/^(\d{4})-([1-4])$/);
  return m ? Number(m[1]) * 4 + Number(m[2]) - 1 : null;
}

export interface ZahlungsMonat {
  /** Monatsende */
  monat: IsoDatum;
  art: "ist" | "plan";
  zins: Decimal;
  tilgung: Decimal;
  /** Ist: gebuchte Sondertilgungen */
  sondertilgung: Decimal;
  /** Plan: Restschuld, die am Laufzeitende auf einmal fällig wird */
  schlusszahlung: Decimal;
  /** Plan: Herkunft des Planwerts */
  quelle?: KapitaldienstQuelle;
  /** Plan nach Ende der Zinsbindung: gerechnet mit dem bisherigen Zinssatz (Annahme) */
  nachZinsbindung?: boolean;
}

export interface QuartalKredit {
  kreditId: string;
  quartal: QuartalNr;
  art: ZahlungsArt;
  /** null = unbekannt (alle fälligen Zahlungen fehlen) */
  zins: Decimal | null;
  tilgung: Decimal | null;
  summe: Decimal | null;
  sondertilgung: Decimal;
  schlusszahlung: Decimal;
  monate: ZahlungsMonat[];
  /** Vergangene Zahlungsmonate ohne gebuchte Zins- oder Tilgungszahlung */
  fehlendeIst: IsoDatum[];
  /** Kommende Zahlungsmonate ohne Planwert und der Grund */
  fehlendePlan: IsoDatum[];
  planLuecke: KreditLuecke["grund"] | null;
  /** mindestens ein Monat fehlt: Summe unvollständig */
  unvollstaendig: boolean;
}

export interface QuartalSumme {
  quartal: QuartalNr;
  art: ZahlungsArt;
  zins: Decimal | null;
  tilgung: Decimal | null;
  summe: Decimal | null;
  sondertilgung: Decimal;
  schlusszahlung: Decimal;
  kredite: number;
  /** Kredite mit fehlenden Monaten bzw. unbekanntem Wert */
  unvollstaendig: number;
}

/** Ob in einem Monat eine Rate fällig ist (nach der Zahlweise, ab dem Monat nach der Auszahlung bis zum Laufzeitende). */
export function zahlungsmonat(k: KreditDaten, m: number): boolean {
  if (k.auszahlungsdatum && m <= monatsNummer(k.auszahlungsdatum)) return false;
  if (k.laufzeitBis && m > monatsNummer(k.laufzeitBis)) return false;
  return (m + 1) % (12 / PERIODEN_PRO_JAHR[k.zahlweise]) === 0;
}

/** Ob der Kredit zu Beginn des Monats laut Beleg schon vollständig zurückgezahlt war. */
export function zurueckgezahlt(k: KreditDaten, m: number): boolean {
  const n = restschuldNachweis(k, monatsende(m - 1));
  return n !== null && n.herkunft !== "nichtAusgezahlt" && n.betrag.lessThanOrEqualTo(0);
}

/**
 * Zahlungen eines Kredits je Quartal von `von` bis `bis` (Quartalsnummern).
 * Ein Monat gilt als Ist, wenn er vor dem laufenden Monat liegt oder im laufenden Monat schon
 * Zins oder Tilgung gebucht ist; sonst als Plan.
 */
export function quartalsZahlungen(k: KreditDaten, referenzwerte: ReferenzWert[], heute: IsoDatum, von: QuartalNr, bis: QuartalNr): QuartalKredit[] {
  const aktuell = monatsNummer(heute);
  const ersterMonat = von * 3;
  const letzterMonat = bis * 3 + 2;

  // Ist-Buchungen je Monat
  const ist = new Map<number, { zins: Decimal; tilgung: Decimal; sonder: Decimal; laufend: boolean }>();
  for (const b of k.buchungen) {
    if (b.art !== "ZINS" && b.art !== "TILGUNG" && b.art !== "SONDERTILGUNG") continue;
    const m = monatsNummer(b.datum);
    if (m < ersterMonat || m > letzterMonat || m > aktuell) continue;
    const e = ist.get(m) ?? { zins: NULL, tilgung: NULL, sonder: NULL, laufend: false };
    if (b.art === "ZINS") e.zins = e.zins.plus(b.betrag);
    else if (b.art === "TILGUNG") e.tilgung = e.tilgung.plus(b.betrag);
    else e.sonder = e.sonder.plus(b.betrag);
    if (b.art !== "SONDERTILGUNG") e.laufend = true;
    ist.set(m, e);
  }
  const istMonat = (m: number) => m < aktuell || (m === aktuell && !!ist.get(m)?.laufend);

  // Plan ab dem ersten Monat, der nicht Ist ist (auch vor dem Zeitraum, damit die Restschuld fortgeschrieben wird)
  const planStart = istMonat(aktuell) ? aktuell + 1 : aktuell;
  const plan = planStart <= letzterMonat ? kapitaldienstPlan(k, referenzwerte, heute, planStart, letzterMonat) : { monate: new Map(), luecke: null };
  const zinsbindungNr = k.zinsArt === "FEST" && k.zinsbindungBis ? monatsNummer(k.zinsbindungBis) : null;

  const ergebnis: QuartalKredit[] = [];
  for (let q = von; q <= bis; q++) {
    const monate: ZahlungsMonat[] = [];
    const fehlendeIst: IsoDatum[] = [];
    const fehlendePlan: IsoDatum[] = [];
    let erwartet = 0;
    for (let m = q * 3; m <= q * 3 + 2; m++) {
      const faellig = zahlungsmonat(k, m) && !zurueckgezahlt(k, m);
      if (faellig) erwartet++;
      if (istMonat(m)) {
        const e = ist.get(m);
        if (e) monate.push({ monat: monatsende(m), art: "ist", zins: e.zins, tilgung: e.tilgung, sondertilgung: e.sonder, schlusszahlung: NULL });
        if (faellig && !e?.laufend) fehlendeIst.push(monatsende(m));
      } else {
        const p = plan.monate.get(m);
        if (p) {
          monate.push({
            monat: monatsende(m),
            art: "plan",
            zins: p.zins,
            tilgung: p.tilgung,
            sondertilgung: NULL,
            schlusszahlung: p.schluss,
            quelle: p.quelle,
            nachZinsbindung: zinsbindungNr !== null && m > zinsbindungNr && p.quelle === "berechnet",
          });
        } else if (faellig && plan.luecke) fehlendePlan.push(monatsende(m));
      }
    }
    const summe = (w: (x: ZahlungsMonat) => Decimal) => monate.reduce((s, x) => s.plus(w(x)), NULL);
    const istTeil = monate.some((x) => x.art === "ist") || fehlendeIst.length > 0;
    const planTeil = monate.some((x) => x.art === "plan") || fehlendePlan.length > 0;
    const art: ZahlungsArt = istTeil && planTeil ? "gemischt" : istTeil || q * 3 + 2 < aktuell ? "ist" : "plan";
    const fehlt = fehlendeIst.length + fehlendePlan.length;
    // Fehlen alle fälligen Zahlungen, ist der Wert unbekannt (nicht 0).
    const unbekannt = fehlt > 0 && fehlt >= erwartet && !monate.some((x) => !x.zins.isZero() || !x.tilgung.isZero());
    const zins = unbekannt ? null : summe((x) => x.zins);
    const tilgung = unbekannt ? null : summe((x) => x.tilgung);
    ergebnis.push({
      kreditId: k.id,
      quartal: q,
      art,
      zins,
      tilgung,
      summe: zins && tilgung ? zins.plus(tilgung) : null,
      sondertilgung: summe((x) => x.sondertilgung),
      schlusszahlung: summe((x) => x.schlusszahlung),
      monate,
      fehlendeIst,
      fehlendePlan,
      planLuecke: fehlendePlan.length > 0 ? plan.luecke : null,
      unvollstaendig: fehlt > 0,
    });
  }
  return ergebnis;
}

/** Summe mehrerer Kredite in einem Quartal; unbekannte Teile machen die Summe unvollständig (nie 0). */
export function summiereQuartal(quartal: QuartalNr, zeilen: QuartalKredit[]): QuartalSumme {
  const teile = zeilen.filter((z) => z.quartal === quartal);
  const bekannt = teile.filter((z) => z.summe !== null);
  const plus = (w: (z: QuartalKredit) => Decimal | null, liste = teile) => liste.reduce((s, z) => s.plus(w(z) ?? NULL), NULL);
  const arten = new Set(teile.map((z) => z.art));
  const art: ZahlungsArt = arten.has("gemischt") || (arten.has("ist") && arten.has("plan")) ? "gemischt" : arten.has("plan") ? "plan" : "ist";
  const alleUnbekannt = teile.length > 0 && bekannt.length === 0;
  return {
    quartal,
    art,
    zins: alleUnbekannt ? null : plus((z) => z.zins, bekannt),
    tilgung: alleUnbekannt ? null : plus((z) => z.tilgung, bekannt),
    summe: alleUnbekannt ? null : plus((z) => z.summe, bekannt),
    sondertilgung: plus((z) => z.sondertilgung),
    schlusszahlung: plus((z) => z.schlusszahlung),
    kredite: teile.length,
    unvollstaendig: teile.filter((z) => z.unvollstaendig).length,
  };
}

/** Standardzeitraum: die vier vergangenen Quartale, das laufende und die vier kommenden. */
export function standardZeitraum(heute: IsoDatum): { von: QuartalNr; bis: QuartalNr } {
  const jetzt = quartalVonDatum(heute);
  return { von: jetzt - 4, bis: jetzt + 4 };
}
