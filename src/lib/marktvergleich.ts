/**
 * Marktvergleich: eigene Miete, Rendite und Zinsen gegen erfasste Marktwerte. Reine Funktionen.
 *
 * Ein Marktwert gilt für ein Haus, einen Stadtteil, einen Ort oder allgemein; genommen wird der
 * spezifischste und davon der jüngste (Haus vor Stadtteil vor Ort vor allgemein). Es wird nichts geschätzt: Ohne passenden
 * Marktwert bleibt der Vergleich unbekannt. Jeder Marktwert trägt Quelle und Stichtag; Werte, die
 * älter als 12 Monate sind, werden als veraltet gekennzeichnet.
 */
import { monatsNummer, type IsoDatum } from "./datum";
import type { Decimal } from "./geld";

export const MARKT_ARTEN = ["MIETE_WOHNEN", "MIETE_GEWERBE", "MIETE_STELLPLATZ", "RENDITE", "ZINS", "KAUFPREISFAKTOR", "BODENRICHTWERT", "LEERSTAND"] as const;
export type MarktArt = (typeof MARKT_ARTEN)[number];

/** Einheit eines Marktwerts für die Anzeige: €/m² (Miete, Bodenrichtwert), € je Stellplatz, Faktor oder Prozent. */
export function marktEinheit(art: MarktArt): "m2" | "stellplatz" | "faktor" | "prozent" {
  if (art === "MIETE_WOHNEN" || art === "MIETE_GEWERBE" || art === "BODENRICHTWERT") return "m2";
  if (art === "MIETE_STELLPLATZ") return "stellplatz";
  if (art === "KAUFPREISFAKTOR") return "faktor";
  return "prozent";
}

export interface Marktdatum {
  id: string;
  art: MarktArt;
  hausId: string | null;
  ort: string | null;
  wert: Decimal;
  stichtag: IsoDatum;
  quelle: string;
  zinsbindungJahre: number | null;
  /** Stadtteil innerhalb des Orts (Ansicht „Märkte“) */
  stadtteil?: string | null;
  /** Spanne laut Quelle */
  wertVon?: Decimal | null;
  wertBis?: Decimal | null;
  link?: string | null;
  abgerufenAm?: IsoDatum | null;
}

export type Geltung = "haus" | "stadtteil" | "ort" | "allgemein";

export interface Treffer {
  datum: Marktdatum;
  geltung: Geltung;
  veraltet: boolean;
}

const norm = (s: string | null) => (s ?? "").trim().toLocaleLowerCase("de-DE");
export const ALTER_MONATE = 12;

export function veraltet(stichtag: IsoDatum, heute: IsoDatum): boolean {
  return monatsNummer(heute) - monatsNummer(stichtag) > ALTER_MONATE;
}

/** Spezifischster, jüngster Marktwert bis zum Stichtag; bei ZINS zusätzlich passend zur Zinsbindung. */
export function passenderMarktwert(
  daten: Marktdatum[],
  art: MarktArt,
  ziel: { hausId?: string | null; ort?: string | null; stadtteil?: string | null; zinsbindungJahre?: number | null },
  heute: IsoDatum,
): Treffer | null {
  let kandidaten = daten.filter((d) => d.art === art && d.stichtag <= heute);
  if (art === "ZINS") {
    const gesucht = ziel.zinsbindungJahre ?? null;
    if (gesucht === null) kandidaten = kandidaten.filter((d) => d.zinsbindungJahre === null);
    else {
      const mitBindung = kandidaten.filter((d) => d.zinsbindungJahre !== null);
      // nächstliegende erfasste Zinsbindung; bei Gleichstand die längere
      const abstand = (d: Marktdatum) => Math.abs(d.zinsbindungJahre! - gesucht);
      const min = Math.min(...mitBindung.map(abstand));
      const naechste = mitBindung.filter((d) => abstand(d) === min);
      const laengste = Math.max(...naechste.map((d) => d.zinsbindungJahre!));
      kandidaten = naechste.filter((d) => d.zinsbindungJahre === laengste);
    }
  }
  const stufe = (d: Marktdatum): Geltung | null => {
    if (d.hausId) return d.hausId === ziel.hausId ? "haus" : null;
    if (!d.ort) return "allgemein";
    if (norm(d.ort) !== norm(ziel.ort ?? null)) return null;
    if (!d.stadtteil) return "ort";
    return norm(d.stadtteil) === norm(ziel.stadtteil ?? null) ? "stadtteil" : null;
  };
  for (const g of ["haus", "stadtteil", "ort", "allgemein"] as const) {
    const passend = kandidaten.filter((d) => stufe(d) === g).sort((a, b) => (a.stichtag < b.stichtag ? 1 : a.stichtag > b.stichtag ? -1 : 0));
    if (passend[0]) return { datum: passend[0], geltung: g, veraltet: veraltet(passend[0].stichtag, heute) };
  }
  return null;
}

/** Abweichung eigen − Markt, absolut und in Prozent des Marktwerts. */
export function abweichungZumMarkt(eigen: Decimal | null, markt: Decimal | null): { differenz: Decimal; prozent: Decimal | null } | null {
  if (eigen === null || markt === null) return null;
  const differenz = eigen.minus(markt);
  return { differenz, prozent: markt.isZero() ? null : differenz.dividedBy(markt).times(100) };
}

/** Mehr- oder Mindermiete pro Jahr, wenn die vermietete Fläche zur Marktmiete vermietet wäre: (Markt − eigen) × Fläche × 12. */
export function mietpotenzialJahr(eigenProM2: Decimal | null, marktProM2: Decimal | null, vermieteteFlaeche: Decimal): Decimal | null {
  if (eigenProM2 === null || marktProM2 === null) return null;
  return marktProM2.minus(eigenProM2).times(vermieteteFlaeche).times(12);
}

/** Verbleibende Zinsbindung in ganzen Jahren (aufgerundet); null ohne Bindung, 0 wenn abgelaufen. */
export function restbindungJahre(zinsbindungBis: IsoDatum | null, heute: IsoDatum): number | null {
  if (!zinsbindungBis) return null;
  const monate = monatsNummer(zinsbindungBis) - monatsNummer(heute);
  return monate <= 0 ? 0 : Math.ceil(monate / 12);
}
