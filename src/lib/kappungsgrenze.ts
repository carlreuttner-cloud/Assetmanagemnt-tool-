/**
 * Kappungsgrenze nach § 558 Abs. 3 BGB (nur Wohnraum, Erhöhung auf die Vergleichsmiete):
 * Innerhalb von drei Jahren darf die Miete um höchstens 20 % steigen, in Gebieten mit
 * Kappungsgrenzen-Verordnung um höchstens 15 %. Maßgeblich ist die Miete drei Jahre vor dem
 * Wirksamwerden der Erhöhung (bei jüngeren Verträgen die Anfangsmiete).
 *
 * Die Prüfung ist nur ein Hinweis und blockiert nichts. Erhöhungen nach §§ 559, 560 BGB
 * (Modernisierung, Betriebskosten) zählen nicht mit; sie sind nicht erfasst. Ob das Haus in
 * einem Gebiet mit Verordnung liegt, ist nicht erfasst, daher werden beide Grenzen gezeigt.
 *
 * Ist die Ausgangsmiete nicht belegt (Erhöhung innerhalb der drei Jahre und keine Mieterliste
 * mit der Miete davor), bleibt das Ergebnis „unbekannt“ – es wird nichts geschätzt.
 */
import { plusMonate, type IsoDatum } from "./datum";
import { aufCent, dezimal, type Decimal } from "./geld";

export const KAPPUNGSGRENZE_ALLGEMEIN = 20;
export const KAPPUNGSGRENZE_VERORDNUNG = 15;
export const KAPPUNG_ZEITRAUM_MONATE = 36;

/** Miete eines Mietverhältnisses laut einer gespeicherten Mieterliste (Mieterstand). */
export interface MieteLautListe {
  stichtag: IsoDatum;
  miete: Decimal;
  quelle: string;
}

export interface KappungEingabe {
  /** heutige vertragliche Nettokaltmiete je Monat */
  aktuelleMiete: Decimal;
  beginn: IsoDatum;
  letzteMieterhoehung: IsoDatum | null;
  /** Wirksamwerden der geplanten Erhöhung */
  wirksamAb: IsoDatum;
  /** Mieten laut gespeicherten Mieterlisten für dieses Mietverhältnis */
  historie?: MieteLautListe[];
}

export type KappungErgebnis =
  | {
      art: "berechnet";
      /** Beginn des Drei-Jahres-Zeitraums */
      zeitraumAb: IsoDatum;
      ausgangsmiete: Decimal;
      /** „unveraendert“: seit Zeitraumbeginn bzw. Mietbeginn keine Erhöhung; sonst Mieterliste */
      herkunft: "unveraendert" | "mieterliste";
      quelle: string | null;
      quelleStichtag: IsoDatum | null;
      /** bisherige Steigerung im Zeitraum in Prozent der Ausgangsmiete */
      bisherProzent: Decimal | null;
      grenzen: Array<{ prozent: number; hoechstmiete: Decimal; spielraum: Decimal }>;
    }
  | { art: "unbekannt"; zeitraumAb: IsoDatum; grund: "ausgangsmiete" };

/**
 * true, wenn im Zeitraum schon erhöht wurde und die Ausgangsmiete deshalb aus den Mieterlisten kommt
 * (nur dann wird `historie` gebraucht).
 */
export function brauchtHistorie(e: Pick<KappungEingabe, "beginn" | "letzteMieterhoehung" | "wirksamAb">): boolean {
  const zeitraumAb = plusMonate(e.wirksamAb, -KAPPUNG_ZEITRAUM_MONATE);
  return e.letzteMieterhoehung !== null && e.letzteMieterhoehung > e.beginn && e.letzteMieterhoehung > zeitraumAb;
}

export function kappungsgrenze(e: KappungEingabe): KappungErgebnis {
  const zeitraumAb = plusMonate(e.wirksamAb, -KAPPUNG_ZEITRAUM_MONATE);
  const erhoeht = brauchtHistorie(e);
  let ausgangsmiete: Decimal | null = null;
  let herkunft: "unveraendert" | "mieterliste" = "unveraendert";
  let quelle: string | null = null;
  let quelleStichtag: IsoDatum | null = null;
  if (!erhoeht) ausgangsmiete = e.aktuelleMiete;
  else {
    // Miete zu Beginn des Zeitraums (bzw. Anfangsmiete), belegt durch eine Mieterliste vor der letzten Erhöhung.
    const ab = e.beginn > zeitraumAb ? e.beginn : zeitraumAb;
    const passend = (e.historie ?? [])
      .filter((h) => h.stichtag >= e.beginn && h.stichtag < e.letzteMieterhoehung!)
      .sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
    // bevorzugt der letzte Stand bis Zeitraumbeginn, sonst der erste Stand danach (vor der Erhöhung)
    const treffer = [...passend].reverse().find((h) => h.stichtag <= ab) ?? passend.find((h) => h.stichtag >= ab) ?? null;
    if (treffer) {
      ausgangsmiete = treffer.miete;
      herkunft = "mieterliste";
      quelle = treffer.quelle;
      quelleStichtag = treffer.stichtag;
    }
  }
  if (ausgangsmiete === null || ausgangsmiete.isZero()) return { art: "unbekannt", zeitraumAb, grund: "ausgangsmiete" };
  const basis = ausgangsmiete;
  return {
    art: "berechnet",
    zeitraumAb,
    ausgangsmiete: basis,
    herkunft,
    quelle,
    quelleStichtag,
    bisherProzent: e.aktuelleMiete.minus(basis).dividedBy(basis).times(100).toDecimalPlaces(2),
    grenzen: [KAPPUNGSGRENZE_ALLGEMEIN, KAPPUNGSGRENZE_VERORDNUNG].map((prozent) => {
      const hoechstmiete = aufCent(basis.times(dezimal(1).plus(dezimal(prozent).dividedBy(100))));
      return { prozent, hoechstmiete, spielraum: hoechstmiete.minus(e.aktuelleMiete) };
    }),
  };
}

/** Liegt eine geplante neue Miete über der Grenze? null = nicht prüfbar. */
export function ueberGrenze(k: KappungErgebnis, neueMiete: Decimal, prozent: number = KAPPUNGSGRENZE_ALLGEMEIN): boolean | null {
  if (k.art !== "berechnet") return null;
  const g = k.grenzen.find((x) => x.prozent === prozent);
  return g ? neueMiete.greaterThan(g.hoechstmiete) : null;
}

/** Kurztext für Hinweise (Fristen, Serienbriefe, Mietvertrag). */
export function kappungText(
  k: KappungErgebnis,
  t: { berechnet: string; unbekannt: string; quelleListe: string; quelleUnveraendert: string },
  f: { betrag: (d: Decimal) => string; datum: (d: IsoDatum) => string; prozent: (d: Decimal, stellen?: number) => string },
): string {
  const fuelle = (text: string, w: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, x: string) => w[x] ?? "");
  if (k.art === "unbekannt") return fuelle(t.unbekannt, { ab: f.datum(k.zeitraumAb) });
  const [a, v] = k.grenzen;
  return fuelle(t.berechnet, {
    ab: f.datum(k.zeitraumAb),
    ausgang: f.betrag(k.ausgangsmiete),
    herkunft: k.herkunft === "mieterliste" ? fuelle(t.quelleListe, { quelle: k.quelle ?? "", datum: k.quelleStichtag ? f.datum(k.quelleStichtag) : "" }) : t.quelleUnveraendert,
    max20: f.betrag(a.hoechstmiete),
    spiel20: f.betrag(a.spielraum),
    max15: f.betrag(v.hoechstmiete),
    spiel15: f.betrag(v.spielraum),
  });
}
