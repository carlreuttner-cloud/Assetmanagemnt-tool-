/**
 * Leerstände im Detail: aktuelle Leerstände mit vorheriger Vermietung (Nutzung, Fläche, Miete),
 * geplanter Soll-Miete und dem Durchschnitt des Hauses, dazu ehemalige Leerstände. Reine Funktionen.
 *
 * Grundlagen:
 * - Vorherige Vermietung = das zuletzt beendete Mietverhältnis der Einheit (vertragliche
 *   Soll-Miete zuletzt). Nutzung und Fläche damals stammen aus der jüngsten Mieterliste, in der die
 *   Einheit in diesem Mietverhältnis vermietet war; ohne Mieterliste gelten die heutigen
 *   Stammdaten der Einheit (so gekennzeichnet). Ohne beendetes Mietverhältnis: die jüngste
 *   Mieterliste, in der die Einheit vermietet war; sonst unbekannt.
 * - Geplante Soll-Miete = erwartete Miete der Einheit (Nettokaltmiete je Monat). Fehlt sie, bleibt
 *   sie unbekannt.
 * - Hausdurchschnitt = Summe der Soll-Mieten ÷ Summe der Flächen der heute vermieteten Einheiten
 *   derselben Nutzungsart im selben Haus (€/m² und Monat). Einheiten ohne Fläche zählen nicht mit.
 * - Ehemalige Leerstände = Lücken zwischen zwei Mietverhältnissen einer Einheit sowie Leerstände
 *   laut gespeicherten Mieterlisten (auch alte Leerstandslisten), wenn die Einheit danach wieder
 *   vermietet wurde. Ohne bekanntes Ende des Vormietverhältnisses beginnt der Leerstand
 *   „spätestens“ mit dem ersten Stand, der ihn zeigt.
 *
 * Nichts wird geschätzt: Fehlende Werte sind null und werden in der Ansicht als „unbekannt“ gezeigt.
 */
import { monateZwischen, plusTage, tageZwischen, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import type { Nutzungsart } from "./nutzungsart";

export interface LeerMietverhaeltnis {
  id: string;
  mieter: string;
  beginn: IsoDatum;
  ende: IsoDatum | null;
  sollMiete: Decimal;
  /** Anfangsmiete laut Vertrag (bestätigte Vertragsangabe), falls erfasst */
  anfangsmiete?: Decimal | null;
}

export interface LeerStandZeile {
  stichtag: IsoDatum;
  quelle: string;
  leer: boolean | null;
  art: Nutzungsart;
  flaeche: Decimal | null;
  sollMiete: Decimal | null;
  /** Mietbeginn laut Liste, um die Zeile einem Mietverhältnis zuzuordnen */
  beginn: IsoDatum | null;
}

export interface LeerEinheit {
  id: string;
  hausId: string;
  bezeichnung: string;
  art: Nutzungsart;
  flaeche: Decimal;
  erwarteteMiete: Decimal | null;
  mietverhaeltnisse: LeerMietverhaeltnis[];
  staende: LeerStandZeile[];
}

export interface Vormiete {
  /** null, wenn nur aus einer Mieterliste bekannt */
  mietverhaeltnisId: string | null;
  mieter: string | null;
  beginn: IsoDatum | null;
  ende: IsoDatum | null;
  sollMiete: Decimal | null;
  art: Nutzungsart;
  flaeche: Decimal | null;
  /** Herkunft von Nutzung und Fläche */
  flaecheQuelle: { art: "mieterliste"; quelle: string; stichtag: IsoDatum } | { art: "stammdaten" };
  /** Herkunft der Miete */
  mieteQuelle: "mietvertrag" | "mieterliste";
  mieteJeM2: Decimal | null;
}

const jeM2 = (miete: Decimal | null, flaeche: Decimal | null) => (miete && flaeche && !flaeche.isZero() ? miete.dividedBy(flaeche) : null);

const aktiv = (m: Pick<LeerMietverhaeltnis, "beginn" | "ende">, stichtag: IsoDatum) => m.beginn <= stichtag && (m.ende === null || m.ende >= stichtag);

export const istLeer = (e: Pick<LeerEinheit, "mietverhaeltnisse">, stichtag: IsoDatum) => !e.mietverhaeltnisse.some((m) => aktiv(m, stichtag));

/**
 * Ob die Auswertungen dieser Datei für die Einheit die Mieterlisten-Zeilen „vermietet“ lesen: nur bei
 * einem Leerstand zum Stichtag (Vormiete, „leer seit“) oder einem ehemaligen Leerstand (Lücke zwischen
 * zwei Mietverhältnissen oder eine Liste, die die Einheit leer zeigt). Für alle anderen Einheiten
 * braucht der Lader diese Zeilen nicht zu holen; das Ergebnis ist dasselbe.
 */
export function brauchtVermietetZeilen(e: Pick<LeerEinheit, "mietverhaeltnisse">, hatLeerZeile: boolean, stichtag: IsoDatum): boolean {
  if (hatLeerZeile || istLeer(e, stichtag)) return true;
  const mvs = e.mietverhaeltnisse.filter((m) => m.beginn <= stichtag).sort((a, b) => (a.beginn < b.beginn ? -1 : 1));
  return mvs.some((nach, i) => i > 0 && mvs[i - 1].ende !== null && mvs[i - 1].ende! < plusTage(nach.beginn, -1));
}

/** Vermietung vor dem Leerstand, der zum Stichtag besteht (bzw. vor dem Datum `vor`). */
export function vormiete(e: LeerEinheit, vor: IsoDatum): Vormiete | null {
  const beendet = e.mietverhaeltnisse.filter((m) => m.ende !== null && m.ende < vor).sort((a, b) => (a.ende! < b.ende! ? 1 : -1))[0];
  const vermietetInListe = (z: LeerStandZeile) => z.leer === false && z.stichtag < vor;
  if (beendet) {
    // jüngste Zeile einer Mieterliste aus diesem Mietverhältnis
    const zeile = e.staende
      .filter((z) => vermietetInListe(z) && z.stichtag >= beendet.beginn && z.stichtag <= beendet.ende! && (z.beginn === null || z.beginn === beendet.beginn))
      .sort((a, b) => (a.stichtag < b.stichtag ? 1 : -1))[0];
    const flaeche = zeile?.flaeche ?? e.flaeche;
    const ausListe = zeile && zeile.flaeche !== null;
    return {
      mietverhaeltnisId: beendet.id,
      mieter: beendet.mieter,
      beginn: beendet.beginn,
      ende: beendet.ende,
      sollMiete: beendet.sollMiete,
      art: zeile?.art ?? e.art,
      flaeche,
      flaecheQuelle: ausListe ? { art: "mieterliste", quelle: zeile.quelle, stichtag: zeile.stichtag } : { art: "stammdaten" },
      mieteQuelle: "mietvertrag",
      mieteJeM2: jeM2(beendet.sollMiete, flaeche),
    };
  }
  const zeile = e.staende.filter((z) => vermietetInListe(z) && z.sollMiete !== null).sort((a, b) => (a.stichtag < b.stichtag ? 1 : -1))[0];
  if (!zeile) return null;
  const flaeche = zeile.flaeche ?? e.flaeche;
  return {
    mietverhaeltnisId: null,
    mieter: null,
    beginn: zeile.beginn,
    ende: null,
    sollMiete: zeile.sollMiete,
    art: zeile.art,
    flaeche,
    flaecheQuelle: zeile.flaeche !== null ? { art: "mieterliste", quelle: zeile.quelle, stichtag: zeile.stichtag } : { art: "stammdaten" },
    mieteQuelle: "mieterliste",
    mieteJeM2: jeM2(zeile.sollMiete, flaeche),
  };
}

export interface HausDurchschnitt {
  art: Nutzungsart;
  /** Soll-Miete je m² und Monat; null ohne vermietete Einheit mit Fläche */
  jeM2: Decimal | null;
  sollMonat: Decimal;
  flaeche: Decimal;
  einheiten: number;
  /** vermietete Einheiten der Art ohne Fläche (zählen nicht mit) */
  ohneFlaeche: number;
}

/** Durchschnittliche Soll-Miete je m² der heute vermieteten Einheiten einer Nutzungsart im Haus. */
export function hausDurchschnitt(einheiten: LeerEinheit[], hausId: string, art: Nutzungsart, stichtag: IsoDatum): HausDurchschnitt {
  let sollMonat = dezimal(0);
  let flaeche = dezimal(0);
  let anzahl = 0;
  let ohneFlaeche = 0;
  for (const e of einheiten) {
    if (e.hausId !== hausId || e.art !== art) continue;
    const laufend = e.mietverhaeltnisse.filter((m) => aktiv(m, stichtag));
    if (laufend.length === 0) continue;
    if (e.flaeche.isZero()) {
      ohneFlaeche++;
      continue;
    }
    anzahl++;
    flaeche = flaeche.plus(e.flaeche);
    for (const m of laufend) sollMonat = sollMonat.plus(m.sollMiete);
  }
  return { art, jeM2: flaeche.isZero() ? null : sollMonat.dividedBy(flaeche), sollMonat, flaeche, einheiten: anzahl, ohneFlaeche };
}

/** Veränderung in Prozent: (neu − alt) ÷ alt × 100; null, wenn ein Wert fehlt oder alt 0 ist. */
export function veraenderungProzent(neu: Decimal | null, alt: Decimal | null): Decimal | null {
  if (!neu || !alt || alt.isZero()) return null;
  return neu.minus(alt).dividedBy(alt).times(100);
}

export interface AktuellerLeerstand {
  einheit: LeerEinheit;
  vormiete: Vormiete | null;
  /** geplante Soll-Miete (erwartete Miete) */
  soll: Decimal | null;
  sollJeM2: Decimal | null;
  /** geplante Soll-Miete gegenüber Vormiete (je m², damit Flächenänderungen nicht verzerren) */
  gegenVormiete: Decimal | null;
  haus: HausDurchschnitt;
  gegenHaus: Decimal | null;
}

export function aktuelleLeerstaende(einheiten: LeerEinheit[], stichtag: IsoDatum): AktuellerLeerstand[] {
  return einheiten
    .filter((e) => istLeer(e, stichtag))
    .map((e) => {
      const vm = vormiete(e, stichtag);
      const sollJeM2 = jeM2(e.erwarteteMiete, e.flaeche);
      const haus = hausDurchschnitt(einheiten, e.hausId, e.art, stichtag);
      return {
        einheit: e,
        vormiete: vm,
        soll: e.erwarteteMiete,
        sollJeM2,
        gegenVormiete: veraenderungProzent(sollJeM2, vm?.mieteJeM2 ?? null),
        haus,
        gegenHaus: veraenderungProzent(sollJeM2, haus.jeM2),
      };
    });
}

export interface EhemaligerLeerstand {
  einheit: LeerEinheit;
  /** erster leerer Tag */
  von: IsoDatum;
  /** true, wenn nur „spätestens ab“ bekannt (aus einer Mieterliste) */
  vonSpaetestens: boolean;
  /** letzter leerer Tag (Tag vor der Neuvermietung) */
  bis: IsoDatum;
  monate: number;
  quelle: "mietvertraege" | "mieterliste";
  /** Mieterliste(n), die den Leerstand zeigen */
  listen: Array<{ quelle: string; stichtag: IsoDatum }>;
  vormiete: Vormiete | null;
  nachmiete: {
    mietverhaeltnisId: string;
    mieter: string;
    beginn: IsoDatum;
    /** Anfangsmiete laut Vertrag, sonst heutige Soll-Miete */
    miete: Decimal;
    mieteArt: "anfangsmiete" | "heutigeSollMiete";
    jeM2: Decimal | null;
  };
  /** Nachmiete gegenüber Vormiete je m² in Prozent */
  veraenderung: Decimal | null;
}

/**
 * Ehemalige Leerstände einer Einheit bis zum Stichtag, neueste zuerst. Ein Leerstand gilt als
 * beendet, wenn danach ein Mietverhältnis begonnen hat (spätestens zum Stichtag).
 */
export function ehemaligeLeerstaende(e: LeerEinheit, stichtag: IsoDatum): EhemaligerLeerstand[] {
  const mvs = [...e.mietverhaeltnisse].filter((m) => m.beginn <= stichtag).sort((a, b) => (a.beginn < b.beginn ? -1 : 1));
  const ergebnis: EhemaligerLeerstand[] = [];
  const leereListen = e.staende.filter((z) => z.leer === true).sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));

  mvs.forEach((nach, i) => {
    const vor = mvs[i - 1] ?? null;
    let von: IsoDatum | null = null;
    let spaetestens = false;
    let quelle: EhemaligerLeerstand["quelle"] = "mietvertraege";
    if (vor && vor.ende !== null && vor.ende < plusTage(nach.beginn, -1)) von = plusTage(vor.ende, 1);
    // Leerstand laut Mieterliste vor diesem Mietverhältnis (und nach dem Ende des vorigen)
    const listen = leereListen.filter((z) => z.stichtag < nach.beginn && (!vor || (vor.ende !== null && z.stichtag > vor.ende)));
    if (!von && listen.length > 0) {
      von = vor?.ende ? plusTage(vor.ende, 1) : listen[0].stichtag;
      spaetestens = !vor?.ende;
      quelle = "mieterliste";
    }
    if (!von) return;
    const bis = plusTage(nach.beginn, -1);
    const vm = vormiete(e, von);
    const miete = nach.anfangsmiete ?? nach.sollMiete;
    const nachJeM2 = jeM2(miete, e.flaeche);
    ergebnis.push({
      einheit: e,
      von,
      vonSpaetestens: spaetestens,
      bis,
      monate: Math.max(0, monateZwischen(von, nach.beginn)),
      quelle,
      listen: listen.map((z) => ({ quelle: z.quelle, stichtag: z.stichtag })),
      vormiete: vm,
      nachmiete: { mietverhaeltnisId: nach.id, mieter: nach.mieter, beginn: nach.beginn, miete, mieteArt: nach.anfangsmiete ? "anfangsmiete" : "heutigeSollMiete", jeM2: nachJeM2 },
      veraenderung: veraenderungProzent(nachJeM2, vm?.mieteJeM2 ?? null),
    });
  });
  return ergebnis.reverse();
}

/** Investitionen (Kostenpositionen) einer Einheit in einem Zeitraum, z. B. während eines Leerstands. */
export function summeImZeitraum(investitionen: Array<{ datum: IsoDatum; betrag: Decimal }>, von: IsoDatum, bis: IsoDatum): { summe: Decimal; anzahl: number } {
  const imZeitraum = investitionen.filter((i) => i.datum >= von && i.datum <= bis);
  return { summe: imZeitraum.reduce((s, i) => s.plus(i.betrag), dezimal(0)), anzahl: imZeitraum.length };
}

// ---------------------------------------------------------------------------
// Status je Leerstand, Freigabe zur Vermietung und entgangene Soll-Miete

export const LEERSTAND_STATUS = ["IN_RENOVIERUNG", "FREIGEGEBEN", "IN_VERMARKTUNG", "MIETVERTRAG_UNTERSCHRIEBEN"] as const;
export type LeerstandStatus = (typeof LEERSTAND_STATUS)[number];

export interface Leerstandsmeldung {
  id: string;
  gemeldetAm: IsoDatum;
  status: LeerstandStatus;
  freigegebenAb: IsoDatum | null;
  einzugAb: IsoDatum | null;
  quelle: string;
}

export interface LeerstandStand {
  /** jüngste Meldung seit Beginn des Leerstands (bis zum Stichtag); null = kein Status gemeldet */
  meldung: Leerstandsmeldung | null;
  /** Freigabe zur Vermietung bis zum Stichtag (jüngste Meldung mit Freigabedatum); null = unbekannt bzw. noch nicht freigegeben */
  freigegebenSeit: { datum: IsoDatum; quelle: string } | null;
  /** gemeldete Freigabe nach dem Stichtag (z. B. Renovierung bis …) */
  freigabeGeplant: { datum: IsoDatum; quelle: string } | null;
  tageLeer: number | null;
  tageFreigegeben: number | null;
}

/**
 * Stand eines Leerstands zum Stichtag aus den Meldungen. Es zählen nur Meldungen ab dem Beginn des
 * laufenden Leerstands (`leerSeit`; unbekannt = alle bis zum Stichtag), damit ein früherer Leerstand
 * der Einheit nicht nachwirkt. Bei mehreren Meldungen am selben Tag gilt die zuletzt angelegte
 * (Reihenfolge der Liste). Nichts wird geschätzt.
 */
export function leerstandStand(meldungen: Leerstandsmeldung[], leerSeit: IsoDatum | null, stichtag: IsoDatum): LeerstandStand {
  const gueltig = meldungen.filter((m) => m.gemeldetAm <= stichtag && (!leerSeit || m.gemeldetAm >= leerSeit));
  const sortiert = gueltig.map((m, i) => ({ m, i })).sort((a, b) => (a.m.gemeldetAm === b.m.gemeldetAm ? a.i - b.i : a.m.gemeldetAm < b.m.gemeldetAm ? -1 : 1));
  const meldung = sortiert.at(-1)?.m ?? null;
  const mitFreigabe = sortiert.filter((x) => x.m.freigegebenAb !== null).at(-1)?.m ?? null;
  // „freigegeben“ ohne Datum: ab dem Meldetag
  const freigabeDatum = mitFreigabe?.freigegebenAb ?? sortiert.filter((x) => x.m.status !== "IN_RENOVIERUNG").at(0)?.m.gemeldetAm ?? null;
  const freigabeQuelle = mitFreigabe?.quelle ?? sortiert.filter((x) => x.m.status !== "IN_RENOVIERUNG").at(0)?.m.quelle ?? "";
  const freigegebenSeit = freigabeDatum && freigabeDatum <= stichtag ? { datum: freigabeDatum, quelle: freigabeQuelle } : null;
  return {
    meldung,
    freigegebenSeit,
    freigabeGeplant: freigabeDatum && freigabeDatum > stichtag ? { datum: freigabeDatum, quelle: freigabeQuelle } : null,
    tageLeer: leerSeit ? Math.max(0, tageZwischen(leerSeit, stichtag)) : null,
    tageFreigegeben: freigegebenSeit ? Math.max(0, tageZwischen(freigegebenSeit.datum, stichtag)) : null,
  };
}

/**
 * Entgangene Soll-Miete über eine Anzahl Tage: erwartete Monats-Nettokaltmiete × 12 ÷ 365 × Tage.
 * null, wenn die erwartete Miete oder der Beginn unbekannt ist (nie 0).
 */
export function entgangeneMiete(erwarteteMiete: Decimal | null, tage: number | null): Decimal | null {
  if (!erwarteteMiete || tage === null) return null;
  return erwarteteMiete.times(12).dividedBy(365).times(tage).toDecimalPlaces(2);
}
