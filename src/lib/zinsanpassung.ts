/**
 * Variable Kredite: nächster Zinsanpassungstermin und Prognose des neuen Zinssatzes, der neuen
 * Rate bzw. Zinslast zum heutigen Referenzzins. Reine Funktionen ohne Datenbankzugriff.
 *
 * - Termine: alle `zinsanpassungMonate` Monate ab `zinsanpassungAb`; fehlt der Abstand, wird er aus
 *   dem Referenzzins abgeleitet („3M-EURIBOR“ → 3 Monate), fehlt der Termin, ab der Auszahlung.
 *   Ohne beides: unbekannt.
 * - Aktueller Satz: Referenzzins am letzten Anpassungstermin (Fixing), mindestens Floor, plus Marge,
 *   mit den dann laufenden Zinssicherungen. Neuer Satz: derselbe Weg mit dem heutigen Referenzzins
 *   und den Sicherungen am Anpassungstermin. Das ist eine Prognose; der tatsächliche Satz ergibt sich
 *   aus dem Referenzzins am Anpassungstermin.
 * - Zinslast je Zahlung = belegte Restschuld × Satz ÷ 100 ÷ Zahlungen je Jahr (auf Cent).
 *   Rate: Annuität = vereinbarte Rate (bleibt, der Tilgungsanteil ändert sich); Ratentilgung =
 *   Tilgung + Zins; endfällig = Zins.
 */
import { monatsNummer, plusMonate, type IsoDatum } from "./datum";
import { aufCent, dezimal, type Decimal } from "./geld";
import {
  gesicherterSatz,
  PERIODEN_PRO_JAHR,
  referenzzinsAm,
  restschuldNachweis,
  zinsUntergrenze,
  type GesicherterSatz,
  type KreditDaten,
  type ReferenzWert,
  type RestschuldNachweis,
} from "./kredit";

const NULL = dezimal(0);

/** Hinweise in der Arbeitsliste für Anpassungen in höchstens so vielen Tagen. */
export const ZINSANPASSUNG_HINWEIS_TAGE = 90;

export type AnpassungFehlt = "referenzzins" | "intervall" | "termin" | "referenzwert" | "referenzwertLetzte" | "restschuld" | "rate";

export interface AnpassungTermin {
  naechste: IsoDatum;
  /** letzter Termin vor dem nächsten (Fixing des heutigen Satzes); null vor der ersten Anpassung */
  letzte: IsoDatum | null;
  monate: number;
  /** Herkunft des Abstands: Vertrag oder aus dem Namen des Referenzzinses */
  intervallHerkunft: "vertrag" | "referenz";
  /** Herkunft der Termine: Vertrag oder ab Auszahlung gerechnet */
  terminHerkunft: "vertrag" | "auszahlung";
  basis: IsoDatum;
}

/** Laufzeit des Referenzzinses aus dem Namen, z. B. „3M-EURIBOR“ → 3, „6M EURIBOR“ → 6, „12M“ → 12. */
export function laufzeitAusReferenz(referenz: string | null): number | null {
  const m = referenz?.match(/(\d{1,2})\s*M(?![a-z])/i);
  const n = m ? Number(m[1]) : null;
  return n && n >= 1 && n <= 12 ? n : null;
}

/** Nächster Anpassungstermin ab dem Stichtag (einschließlich) oder null, wenn unbekannt. */
export function anpassungsTermin(
  k: Pick<KreditDaten, "zinsArt" | "referenzzins" | "zinsanpassungMonate" | "zinsanpassungAb" | "auszahlungsdatum" | "laufzeitBis">,
  stichtag: IsoDatum,
): { termin: AnpassungTermin | null; fehlt: AnpassungFehlt[] } {
  if (k.zinsArt !== "VARIABEL") return { termin: null, fehlt: [] };
  const fehlt: AnpassungFehlt[] = [];
  const ausVertrag = k.zinsanpassungMonate && k.zinsanpassungMonate > 0 ? k.zinsanpassungMonate : null;
  const monate = ausVertrag ?? laufzeitAusReferenz(k.referenzzins);
  if (!monate) fehlt.push("intervall");
  const basis = k.zinsanpassungAb ?? k.auszahlungsdatum ?? null;
  if (!basis) fehlt.push("termin");
  if (!monate || !basis) return { termin: null, fehlt };
  // erster Termin ≥ Stichtag: so viele Abstände weiter, wie zwischen Basis und Stichtag liegen
  let schritte = Math.max(0, Math.floor((monatsNummer(stichtag) - monatsNummer(basis)) / monate));
  let naechste = plusMonate(basis, schritte * monate);
  while (naechste < stichtag) naechste = plusMonate(basis, ++schritte * monate);
  if (k.laufzeitBis && naechste > k.laufzeitBis) return { termin: null, fehlt };
  const letzte = schritte > 0 ? plusMonate(basis, (schritte - 1) * monate) : null;
  return {
    termin: { naechste, letzte, monate, intervallHerkunft: ausVertrag ? "vertrag" : "referenz", terminHerkunft: k.zinsanpassungAb ? "vertrag" : "auszahlung", basis },
    fehlt,
  };
}

export interface ZinsanpassungPrognose {
  kreditId: string;
  termin: AnpassungTermin | null;
  /** Referenzzins heute (letzter erfasster Wert bis zum Stichtag) */
  referenzHeute: ReferenzWert | null;
  /** Referenzzins am letzten Anpassungstermin */
  referenzLetzte: ReferenzWert | null;
  marge: Decimal | null;
  floor: Decimal;
  /** Floor im Vertrag erfasst (sonst übliche 0 %) */
  floorErfasst: boolean;
  satzAktuell: GesicherterSatz | null;
  satzNeu: GesicherterSatz | null;
  restschuld: RestschuldNachweis | null;
  zahlungenJeJahr: number;
  zinsAktuell: Decimal | null;
  zinsNeu: Decimal | null;
  rateAktuell: Decimal | null;
  rateNeu: Decimal | null;
  /** Rate neu − Rate aktuell */
  veraenderungRate: Decimal | null;
  /** Zinslast je Jahr neu − aktuell (Zins je Zahlung × Zahlungen je Jahr) */
  veraenderungZinsJahr: Decimal | null;
  fehlt: AnpassungFehlt[];
}

function tilgungJeZahlung(k: Pick<KreditDaten, "ratenbetrag" | "anfaenglicheTilgung" | "ursprungsbetrag" | "zahlweise">): Decimal | null {
  if (k.ratenbetrag) return k.ratenbetrag;
  if (!k.anfaenglicheTilgung) return null;
  return aufCent(k.ursprungsbetrag.times(k.anfaenglicheTilgung).dividedBy(100 * PERIODEN_PRO_JAHR[k.zahlweise]));
}

/** Prognose zur nächsten Zinsanpassung eines variablen Kredits zum heutigen Referenzzins. */
export function zinsanpassungPrognose(k: KreditDaten, referenzwerte: ReferenzWert[], stichtag: IsoDatum): ZinsanpassungPrognose {
  const { termin, fehlt } = anpassungsTermin(k, stichtag);
  if (!k.referenzzins) fehlt.push("referenzzins");
  const restschuld = restschuldNachweis(k, stichtag);
  const saldo = restschuld?.betrag ?? null;
  if (saldo === null) fehlt.push("restschuld");
  const referenzHeute = k.referenzzins ? referenzzinsAm(referenzwerte, k.referenzzins, stichtag) : null;
  if (k.referenzzins && !referenzHeute) fehlt.push("referenzwert");
  const referenzLetzte = k.referenzzins && termin?.letzte ? referenzzinsAm(referenzwerte, k.referenzzins, termin.letzte) : null;
  if (k.referenzzins && termin?.letzte && !referenzLetzte) fehlt.push("referenzwertLetzte");

  const satzNeu = referenzHeute && termin ? gesicherterSatz(k, referenzHeute.satz, termin.naechste, saldo) : null;
  const satzAktuell = referenzLetzte && termin?.letzte ? gesicherterSatz(k, referenzLetzte.satz, termin.letzte, saldo) : null;
  const n = PERIODEN_PRO_JAHR[k.zahlweise];
  const zins = (s: GesicherterSatz | null) => (s && saldo !== null ? aufCent(saldo.times(s.satz).dividedBy(100 * n)) : null);
  const zinsAktuell = zins(satzAktuell);
  const zinsNeu = zins(satzNeu);
  const rate = (z: Decimal | null): Decimal | null => {
    if (z === null) return null;
    if (k.tilgungsart === "ENDFAELLIG") return z;
    if (k.tilgungsart === "ANNUITAET") return k.ratenbetrag ?? null;
    const t = tilgungJeZahlung(k);
    return t === null ? null : t.plus(z);
  };
  const rateAktuell = rate(zinsAktuell);
  const rateNeu = rate(zinsNeu);
  if ((zinsAktuell !== null || zinsNeu !== null) && (rateAktuell === null || rateNeu === null) && k.tilgungsart !== "ENDFAELLIG") fehlt.push("rate");
  return {
    kreditId: k.id,
    termin,
    referenzHeute,
    referenzLetzte,
    marge: k.marge,
    floor: zinsUntergrenze(k),
    floorErfasst: k.zinsFloor !== null && k.zinsFloor !== undefined,
    satzAktuell,
    satzNeu,
    restschuld,
    zahlungenJeJahr: n,
    zinsAktuell,
    zinsNeu,
    rateAktuell,
    rateNeu,
    veraenderungRate: rateAktuell && rateNeu ? rateNeu.minus(rateAktuell) : null,
    veraenderungZinsJahr: zinsAktuell && zinsNeu ? zinsNeu.minus(zinsAktuell).times(n) : null,
    fehlt,
  };
}

/** Ob der Kredit für die Zinsanpassung zählt: variabel und nicht vollständig zurückgezahlt. */
export function mitZinsanpassung(k: KreditDaten, stichtag: IsoDatum): boolean {
  if (k.zinsArt !== "VARIABEL") return false;
  if (k.laufzeitBis && k.laufzeitBis < stichtag) return false;
  const r = restschuldNachweis(k, stichtag);
  return r === null || r.herkunft === "nichtAusgezahlt" || r.betrag.greaterThan(NULL);
}
