/**
 * Vergleich zweier Stichtage: Kennzahlen zu A und B nebeneinander mit Differenz.
 * Reine Funktionen, getestet in test/stand.test.ts. Fehlt ein Wert, bleibt er unbekannt (null),
 * und damit auch die Differenz; Summen mit fehlenden Teilen sind als unvollständig markiert.
 */
import { dezimal, type Decimal } from "./geld";
import { summeOderUnbekannt, vollstaendig, type Kennzahlen, type LueckenArt } from "./kennzahlen";
import { standDifferenz, type StandDifferenz } from "./stand";

export const VERGLEICH_ZEILEN = ["haeuser", "einheiten", "verkehrswert", "restschuld", "eigenkapital", "ltv", "sollMonat", "sollJahr", "istMonat", "istJahr", "leerstand", "kapitaldienst", "dscr", "icr"] as const;
export type VergleichSchluessel = (typeof VERGLEICH_ZEILEN)[number];
export type VergleichArt = "anzahl" | "betrag" | "prozent" | "faktor";

export type VergleichWert = { wert: Decimal | null; unvollstaendig: boolean };
export type VergleichZeile = { schluessel: VergleichSchluessel; art: VergleichArt; a: VergleichWert; b: VergleichWert; differenz: StandDifferenz; unvollstaendig: boolean };

const ART: Record<VergleichSchluessel, VergleichArt> = {
  haeuser: "anzahl",
  einheiten: "anzahl",
  verkehrswert: "betrag",
  restschuld: "betrag",
  eigenkapital: "betrag",
  ltv: "prozent",
  sollMonat: "betrag",
  sollJahr: "betrag",
  istMonat: "betrag",
  istJahr: "betrag",
  leerstand: "prozent",
  kapitaldienst: "betrag",
  dscr: "faktor",
  icr: "faktor",
};

/** Wert einer Kennzahl für den Vergleich; null = unbekannt. */
export function vergleichWert(k: Kennzahlen, schluessel: VergleichSchluessel): VergleichWert {
  const l = k.luecken;
  const summe = (wert: Decimal, ...arten: LueckenArt[]): VergleichWert => {
    const unbekannt = arten.some((a) => summeOderUnbekannt(wert, l[a]) === null);
    return { wert: unbekannt ? null : wert, unvollstaendig: !unbekannt && arten.some((a) => !vollstaendig(l[a])) };
  };
  const quote = (wert: Decimal | null): VergleichWert => ({ wert, unvollstaendig: false });
  switch (schluessel) {
    case "haeuser":
      return quote(dezimal(k.haeuser));
    case "einheiten":
      return quote(dezimal(k.einheiten));
    case "verkehrswert":
      return summe(k.verkehrswert, "verkehrswert");
    case "restschuld":
      return summe(k.restschuld, "restschuld");
    case "eigenkapital":
      // nur mit vollständigem Verkehrswert und vollständiger Restschuld
      return quote(vollstaendig(l.verkehrswert) && vollstaendig(l.restschuld) ? k.verkehrswert.minus(k.restschuld) : null);
    case "ltv":
      return quote(k.ltv);
    case "sollMonat":
      return summe(k.sollMonat, "miete");
    case "sollJahr":
      return summe(k.sollJahr, "miete");
    case "istMonat":
      return summe(k.istMonat, "miete");
    case "istJahr":
      return summe(k.istJahr, "miete");
    case "leerstand":
      return quote(k.leerstandQuote);
    case "kapitaldienst":
      return summe(k.kapitaldienstJahr, "kapitaldienst");
    case "dscr":
      return quote(k.dscr);
    case "icr":
      return quote(k.icr);
  }
}

/** Alle Zeilen des Vergleichs A gegen B. */
export function vergleichsZeilen(a: Kennzahlen, b: Kennzahlen, schluessel: readonly VergleichSchluessel[] = VERGLEICH_ZEILEN): VergleichZeile[] {
  return schluessel.map((s) => {
    const wa = vergleichWert(a, s);
    const wb = vergleichWert(b, s);
    return { schluessel: s, art: ART[s], a: wa, b: wb, differenz: standDifferenz(wa.wert, wb.wert), unvollstaendig: wa.unvollstaendig || wb.unvollstaendig };
  });
}
