/**
 * Entwicklung der Jahresnettokaltmiete (Soll) je Hausverwaltung, Monat für Monat (reine Funktionen,
 * getestet in test/hv-mietentwicklung.test.ts).
 *
 * - Je Monat zählen die Häuser, die die Hausverwaltung am Monatsende betreut (Zuordnung mit Zeitraum,
 *   Wechsel mit Datum). Im laufenden Monat gilt der Ansichts-Stichtag statt des Monatsendes.
 * - Je Haus gilt der neueste Mieterlisten-Stand bis zu diesem Tag (seit Ankauf), wie im Diagramm auf der
 *   Hausseite: Σ Soll-Monatsmieten der vermieteten Einheiten × 12 (`jahresNettokaltmiete`).
 * - Ein Stand gilt nur so lange, wie er bei diesem Haus als lückenlos gilt (`lueckenGrenze`: doppelter
 *   üblicher Abstand, mindestens 45 Tage). Danach ist das Haus in diesem Monat unbekannt.
 * - Unbekannt statt 0: Häuser ohne gültigen Stand oder ohne Soll-Miete fehlen in der Summe, die Summe ist
 *   dann „unvollständig“; hat kein betreutes Haus einen Wert, bleibt der Monat eine Lücke (null).
 * - Veränderung in %: gegenüber dem ersten Monat des Zeitraums mit Wert (= 0 %) oder gegenüber dem
 *   Vorjahresmonat. Fehlt einer der beiden Werte, ist die Veränderung unbekannt.
 */
import { alsDbDatum, monatsende, monatsNummer, plusMonate, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { zuordnungAm, type Zuordnung } from "./hausverwaltung";
import { jahresNettokaltmiete } from "./miete";
import { lueckenGrenze, MIETVERLAUF_ZEITRAEUME, zeitraumAb, type MietverlaufZeitraum, type StandMieten } from "./mietverlauf";

export interface HausStandMieten extends StandMieten {
  hausId: string;
}

export interface HvMonat {
  /** Monatsende bzw. Ansichts-Stichtag im letzten Monat */
  tag: IsoDatum;
  /** Jahresnettokaltmiete (Soll) der betreuten Häuser mit Wert; null = unbekannt */
  jnkm: Decimal | null;
  /** mindestens ein betreutes Haus ohne Wert oder mit fehlenden Einzelmieten */
  unvollstaendig: boolean;
  /** betreute Häuser an diesem Tag */
  haeuser: number;
  /** davon mit Wert */
  haeuserMitWert: number;
  /** Stichtage der verwendeten Mieterlisten (frühester und neuester) */
  stichtagVon: IsoDatum | null;
  stichtagBis: IsoDatum | null;
  quellen: string[];
  /** Veränderung in % gegenüber dem ersten Monat mit Wert je Zeitraum */
  zumStart: Record<MietverlaufZeitraum, Decimal | null>;
  /** Veränderung in % gegenüber dem Vorjahresmonat */
  zumVorjahr: Decimal | null;
}

const TAG = 86_400_000;
const tage = (a: IsoDatum, b: IsoDatum) => (alsDbDatum(b).getTime() - alsDbDatum(a).getTime()) / TAG;

/** Veränderung in % (2 Nachkommastellen); unbekannt, wenn ein Wert fehlt oder die Basis 0 ist. */
export function veraenderungProzent(neu: Decimal | null, basis: Decimal | null): Decimal | null {
  if (!neu || !basis || basis.isZero()) return null;
  return neu.minus(basis).dividedBy(basis).times(100).toDecimalPlaces(2);
}

/** Monatstage vom ersten Stand bis zum Stichtag: Monatsenden, im letzten Monat der Stichtag. */
export function monatsTage(erster: IsoDatum | null, stichtag: IsoDatum): IsoDatum[] {
  if (!erster || erster > stichtag) return [];
  const ende = monatsNummer(stichtag);
  const tage: IsoDatum[] = [];
  for (let n = monatsNummer(erster); n <= ende; n++) tage.push(n === ende ? stichtag : monatsende(n));
  return tage;
}

/**
 * Verlauf je Monat für eine Hausverwaltung. `staende` enthält die Mieterlisten-Stände aller Häuser
 * (Mieten wie in `ladeMietverlauf`), `kaufdatum` das Ankaufsdatum je Haus (fehlt = alle Stände).
 */
export function hvMietentwicklung(
  staende: HausStandMieten[],
  o: { zuordnungen: Zuordnung[]; hausverwaltungId: string; stichtag: IsoDatum; kaufdatum?: Map<string, IsoDatum | null>; tage?: IsoDatum[] },
): HvMonat[] {
  // je Haus: je Stichtag der zuletzt angelegte Stand, seit Ankauf, bis zum Stichtag, aufsteigend
  const jeHaus = new Map<string, HausStandMieten[]>();
  for (const s of [...staende].sort((a, b) => (a.erstelltAm < b.erstelltAm ? -1 : 1))) {
    const kauf = o.kaufdatum?.get(s.hausId) ?? null;
    if (s.stichtag > o.stichtag || (kauf && s.stichtag < kauf)) continue;
    const liste = jeHaus.get(s.hausId) ?? [];
    const i = liste.findIndex((x) => x.stichtag === s.stichtag);
    if (i >= 0) liste[i] = s;
    else liste.push(s);
    jeHaus.set(s.hausId, liste);
  }
  const grenze = new Map<string, number>();
  for (const [hausId, liste] of jeHaus) {
    liste.sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
    grenze.set(hausId, lueckenGrenze(liste.map((s) => s.stichtag)));
  }
  const erster = [...jeHaus.values()].map((l) => l[0]?.stichtag).filter((x): x is IsoDatum => !!x).sort()[0] ?? null;
  const monate = o.tage ?? monatsTage(erster, o.stichtag);
  const hausIds = [...new Set(o.zuordnungen.map((z) => z.hausId))];

  const roh = monate.map((tag) => {
    const betreut = hausIds.filter((h) => {
      const kauf = o.kaufdatum?.get(h) ?? null;
      return (!kauf || kauf <= tag) && zuordnungAm(o.zuordnungen, h, tag)?.hausverwaltungId === o.hausverwaltungId;
    });
    let summe: Decimal = dezimal(0);
    let mitWert = 0;
    let unvollstaendig = false;
    const stichtage: IsoDatum[] = [];
    const quellen = new Set<string>();
    for (const h of betreut) {
      const liste = jeHaus.get(h) ?? [];
      const s = [...liste].reverse().find((x) => x.stichtag <= tag);
      if (!s || tage(s.stichtag, tag) > (grenze.get(h) ?? 45) || s.sollMonat === null) {
        unvollstaendig = true;
        continue;
      }
      summe = summe.plus(s.sollMonat);
      mitWert++;
      if (s.sollUnvollstaendig) unvollstaendig = true;
      stichtage.push(s.stichtag);
      quellen.add(s.quelle);
    }
    stichtage.sort();
    return {
      tag,
      jnkm: mitWert > 0 ? jahresNettokaltmiete(summe) : null,
      unvollstaendig,
      haeuser: betreut.length,
      haeuserMitWert: mitWert,
      stichtagVon: stichtage[0] ?? null,
      stichtagBis: stichtage.at(-1) ?? null,
      quellen: [...quellen].sort(),
    };
  });

  const basis = Object.fromEntries(
    MIETVERLAUF_ZEITRAEUME.map((z) => {
      const ab = zeitraumAb(z, o.stichtag);
      return [z, roh.find((p) => (!ab || p.tag >= ab) && p.jnkm !== null)?.jnkm ?? null];
    }),
  ) as Record<MietverlaufZeitraum, Decimal | null>;
  const nachMonat = new Map(roh.map((p) => [monatsNummer(p.tag), p]));
  return roh.map((p) => ({
    ...p,
    zumStart: Object.fromEntries(MIETVERLAUF_ZEITRAEUME.map((z) => [z, veraenderungProzent(p.jnkm, basis[z])])) as Record<MietverlaufZeitraum, Decimal | null>,
    zumVorjahr: veraenderungProzent(p.jnkm, nachMonat.get(monatsNummer(p.tag) - 12)?.jnkm ?? null),
  }));
}

/** Vergleich „aktuell“ gegen „vor 12 Monaten“ (gleicher Monat des Vorjahres) für die Tabelle. */
export function vergleichZwoelfMonate(verlauf: HvMonat[], stichtag: IsoDatum) {
  const aktuell = verlauf.find((p) => monatsNummer(p.tag) === monatsNummer(stichtag)) ?? null;
  const vorher = verlauf.find((p) => monatsNummer(p.tag) === monatsNummer(plusMonate(stichtag, -12))) ?? null;
  const differenz = aktuell?.jnkm && vorher?.jnkm ? aktuell.jnkm.minus(vorher.jnkm) : null;
  return { aktuell, vorher, differenz, prozent: veraenderungProzent(aktuell?.jnkm ?? null, vorher?.jnkm ?? null) };
}
