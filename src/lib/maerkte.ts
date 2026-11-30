/**
 * Ansicht „Märkte“ (Teil 2, Phase 77): eigener Bestand je Stadt und Stadtteil (Häuser, Fläche, Wert,
 * Miete je m²) neben den erfassten Marktwerten. Marktdaten überschreiben nie eigene Daten; sie
 * stehen daneben: Miete je m² gegen Marktmiete, Mietsteigerungspotenzial, Verkehrswert gegen den
 * Wert laut Marktfaktor. Reine Funktionen; fehlende Werte bleiben unbekannt.
 */
import { dezimal, type Decimal } from "./geld";
import type { IsoDatum } from "./datum";
import { hausSummen, verkehrswertEintragAm, type HausDaten } from "./kennzahlen";
import { abweichungZumMarkt, mietpotenzialJahr, passenderMarktwert, type Marktdatum, type Treffer } from "./marktvergleich";
import { jahresNettokaltmiete } from "./miete";

export interface MarktHaus {
  id: string;
  name: string;
  ort: string | null;
  stadtteil: string | null;
  breitengrad: Decimal | null;
  laengengrad: Decimal | null;
  daten: HausDaten;
}

/** Lage deutscher Großstädte (Stadtmitte, gerundet) für die Übersichtskarte, wenn kein Haus der Stadt Koordinaten hat. */
export const STADT_LAGE: Record<string, [number, number]> = {
  berlin: [52.52, 13.405], hamburg: [53.551, 9.994], münchen: [48.137, 11.575], köln: [50.938, 6.96], "frankfurt am main": [50.11, 8.682], stuttgart: [48.776, 9.183],
  düsseldorf: [51.227, 6.773], leipzig: [51.34, 12.375], dortmund: [51.514, 7.465], essen: [51.456, 7.012], bremen: [53.079, 8.802], dresden: [51.05, 13.738],
  hannover: [52.376, 9.732], nürnberg: [49.452, 11.077], duisburg: [51.435, 6.763], bochum: [51.482, 7.216], wuppertal: [51.256, 7.151], bielefeld: [52.03, 8.532],
  bonn: [50.737, 7.098], münster: [51.961, 7.626], mannheim: [49.487, 8.466], karlsruhe: [49.007, 8.404], augsburg: [48.371, 10.898], wiesbaden: [50.078, 8.24],
  mönchengladbach: [51.181, 6.443], gelsenkirchen: [51.518, 7.086], aachen: [50.776, 6.084], braunschweig: [52.269, 10.521], chemnitz: [50.828, 12.921], kiel: [54.323, 10.123],
  halle: [51.483, 11.97], magdeburg: [52.131, 11.64], "freiburg im breisgau": [47.999, 7.842], krefeld: [51.339, 6.586], mainz: [49.993, 8.247], lübeck: [53.866, 10.687],
  erfurt: [50.978, 11.029], oberhausen: [51.497, 6.863], rostock: [54.092, 12.099], kassel: [51.313, 9.48], hagen: [51.36, 7.475], potsdam: [52.39, 13.065],
  saarbrücken: [49.24, 6.997], hamm: [51.674, 7.815], ludwigshafen: [49.477, 8.445], oldenburg: [53.144, 8.214], osnabrück: [52.28, 8.047], leverkusen: [51.046, 7.004],
  darmstadt: [49.873, 8.651], heidelberg: [49.399, 8.672], regensburg: [49.013, 12.102], würzburg: [49.792, 9.932], ingolstadt: [48.766, 11.426], ulm: [48.401, 9.988],
  wolfsburg: [52.423, 10.787], göttingen: [51.541, 9.916], heilbronn: [49.142, 9.219], pforzheim: [48.892, 8.695], konstanz: [47.678, 9.173], jena: [50.927, 11.589],
  koblenz: [50.357, 7.589], trier: [49.75, 6.637], schwerin: [53.636, 11.401], cottbus: [51.756, 14.333], flensburg: [54.794, 9.447], passau: [48.567, 13.432],
};

/** Grober Umriss Deutschlands (Länge, Breite) für die Übersichtskarte; nur zur Orientierung. */
export const UMRISS: Array<[number, number]> = [
  [8.6, 54.9], [9.4, 54.8], [10.0, 54.5], [11.0, 54.4], [12.1, 54.2], [13.4, 54.6], [14.2, 53.9], [14.4, 53.2], [14.1, 52.8], [14.7, 52.1],
  [14.7, 51.5], [15.0, 51.1], [14.3, 51.0], [13.8, 50.7], [12.5, 50.3], [12.2, 50.2], [12.5, 49.7], [13.8, 48.8], [13.0, 48.3], [13.0, 47.5],
  [12.2, 47.6], [11.0, 47.4], [10.2, 47.3], [9.6, 47.5], [8.6, 47.7], [7.6, 47.6], [7.6, 48.3], [8.2, 49.0], [6.7, 49.2], [6.4, 49.8],
  [6.1, 50.1], [6.0, 50.8], [6.1, 51.6], [6.8, 51.9], [7.0, 52.4], [7.1, 53.2], [7.0, 53.7], [8.0, 53.7], [8.6, 53.9], [8.9, 54.4],
];

const norm = (s: string | null) => (s ?? "").trim().toLocaleLowerCase("de-DE");

export interface MarktHausZeile {
  haus: MarktHaus;
  flaeche: Decimal;
  vermieteteWohnflaeche: Decimal;
  sollWohnenMonat: Decimal;
  /** Soll-Nettokaltmiete Wohnen ÷ vermietete Wohnfläche; null ohne vermietete Wohnfläche */
  mieteM2: Decimal | null;
  marktMiete: Treffer | null;
  /** (Markt − eigen) × vermietete Wohnfläche × 12; positiv = Potenzial */
  potenzial: Decimal | null;
  verkehrswert: { wert: Decimal; stichtag: IsoDatum } | null;
  sollJahr: Decimal;
  /** Soll-Miete der vermieteten Stellplätze je Monat und deren Anzahl */
  stellplatzSollMonat: Decimal;
  stellplaetzeVermietet: number;
  /** leere Fläche ohne Stellplätze (für den Vergleich mit dem Marktleerstand) */
  leerFlaeche: Decimal;
}

export interface MarktGruppe {
  schluessel: string;
  name: string | null;
  haeuser: MarktHausZeile[];
  flaeche: Decimal;
  vermieteteWohnflaeche: Decimal;
  sollWohnenMonat: Decimal;
  mieteM2: Decimal | null;
  /** Summe der bekannten Verkehrswerte; `verkehrswertFehlt` = Häuser ohne Verkehrswert */
  verkehrswert: Decimal | null;
  verkehrswertFehlt: number;
  /** Verkehrswert ÷ Fläche, nur wenn alle Verkehrswerte bekannt sind */
  wertM2: Decimal | null;
  sollJahr: Decimal;
  /** Verkehrswert ÷ Soll-Jahresnettokaltmiete, nur wenn alle Verkehrswerte bekannt sind */
  eigenerFaktor: Decimal | null;
  marktMiete: Treffer | null;
  mieteAbweichung: ReturnType<typeof abweichungZumMarkt>;
  /** Summe der positiven Potenziale je Haus (Häuser über Markt werden nicht gegengerechnet) */
  potenzial: Decimal | null;
  potenzialHaeuser: number;
  /** Marktfaktor: erfasster Kaufpreisfaktor, sonst 100 ÷ Marktrendite */
  marktFaktor: { faktor: Decimal; treffer: Treffer; ausRendite: boolean } | null;
  /** Soll-JNKM × Marktfaktor (nur zum Vergleich, ersetzt nie den Verkehrswert) */
  wertLautMarktfaktor: Decimal | null;
  /** Ø Soll-Miete je vermietetem Stellplatz; null ohne vermietete Stellplätze */
  stellplatzMiete: Decimal | null;
  stellplatzMarkt: Treffer | null;
  /** eigener Leerstand nach Fläche in Prozent; null ohne Fläche */
  leerstandProzent: Decimal | null;
  leerstandMarkt: Treffer | null;
  bodenrichtwert: Treffer | null;
}

export interface Stadt extends MarktGruppe {
  stadtteile: MarktGruppe[];
  /** Lage für die Karte: Mittel der Hauskoordinaten, sonst Stadtmitte aus der Tabelle; null = unbekannt */
  lage: { breite: number; laenge: number; quelle: "haeuser" | "stadt" } | null;
}

const summeAnzahl = (zeilen: MarktHausZeile[]) => zeilen.reduce((s, z) => s + z.stellplaetzeVermietet, 0);

function gruppe(schluessel: string, name: string | null, zeilen: MarktHausZeile[], ort: string | null, stadtteil: string | null, markt: Marktdatum[], stichtag: IsoDatum): MarktGruppe {
  const summe = (w: (z: MarktHausZeile) => Decimal) => zeilen.reduce((s, z) => s.plus(w(z)), dezimal(0));
  const flaeche = summe((z) => z.flaeche);
  const vermietet = summe((z) => z.vermieteteWohnflaeche);
  const soll = summe((z) => z.sollWohnenMonat);
  const sollJahr = summe((z) => z.sollJahr);
  const fehlt = zeilen.filter((z) => !z.verkehrswert).length;
  const bekannt = zeilen.filter((z) => z.verkehrswert);
  const verkehrswert = bekannt.length ? bekannt.reduce((s, z) => s.plus(z.verkehrswert!.wert), dezimal(0)) : null;
  const voll = fehlt === 0 ? verkehrswert : null;
  const mieteM2 = vermietet.greaterThan(0) ? soll.dividedBy(vermietet) : null;
  const marktMiete = passenderMarktwert(markt, "MIETE_WOHNEN", { ort, stadtteil }, stichtag);
  const positiv = zeilen.filter((z) => z.potenzial?.greaterThan(0));
  const mitMarkt = zeilen.filter((z) => z.potenzial !== null);
  const faktor = passenderMarktwert(markt, "KAUFPREISFAKTOR", { ort, stadtteil }, stichtag);
  const rendite = faktor ? null : passenderMarktwert(markt, "RENDITE", { ort, stadtteil }, stichtag);
  const marktFaktor = faktor ? { faktor: faktor.datum.wert, treffer: faktor, ausRendite: false } : rendite && !rendite.datum.wert.isZero() ? { faktor: dezimal(100).dividedBy(rendite.datum.wert), treffer: rendite, ausRendite: true } : null;
  return {
    schluessel,
    name,
    haeuser: zeilen,
    flaeche,
    vermieteteWohnflaeche: vermietet,
    sollWohnenMonat: soll,
    mieteM2,
    verkehrswert,
    verkehrswertFehlt: fehlt,
    wertM2: voll && flaeche.greaterThan(0) ? voll.dividedBy(flaeche) : null,
    sollJahr,
    eigenerFaktor: voll && sollJahr.greaterThan(0) ? voll.dividedBy(sollJahr) : null,
    marktMiete,
    mieteAbweichung: abweichungZumMarkt(mieteM2, marktMiete?.datum.wert ?? null),
    potenzial: mitMarkt.length ? positiv.reduce((s, z) => s.plus(z.potenzial!), dezimal(0)) : null,
    potenzialHaeuser: mitMarkt.length,
    marktFaktor,
    wertLautMarktfaktor: marktFaktor && sollJahr.greaterThan(0) ? sollJahr.times(marktFaktor.faktor) : null,
    stellplatzMiete: summeAnzahl(zeilen) > 0 ? summe((z) => z.stellplatzSollMonat).dividedBy(summeAnzahl(zeilen)) : null,
    stellplatzMarkt: passenderMarktwert(markt, "MIETE_STELLPLATZ", { ort, stadtteil }, stichtag),
    leerstandProzent: flaeche.greaterThan(0) ? summe((z) => z.leerFlaeche).dividedBy(flaeche).times(100) : null,
    leerstandMarkt: passenderMarktwert(markt, "LEERSTAND", { ort, stadtteil }, stichtag),
    bodenrichtwert: passenderMarktwert(markt, "BODENRICHTWERT", { ort, stadtteil }, stichtag),
  };
}

/** Eigener Bestand je Stadt (und Stadtteil) mit den passenden Marktwerten zum Stichtag. Häuser ohne Ort bilden die Gruppe „unbekannt“ (name null). */
export function maerkte(haeuser: MarktHaus[], markt: Marktdatum[], stichtag: IsoDatum): Stadt[] {
  const zeilen = haeuser.map((h): MarktHausZeile => {
    const s = hausSummen(h.daten, stichtag);
    const w = s.nachArt.WOHNUNG;
    const vermietet = w.flaeche.minus(w.leerFlaeche);
    const mieteM2 = vermietet.greaterThan(0) ? w.sollMonat.dividedBy(vermietet) : null;
    const marktMiete = passenderMarktwert(markt, "MIETE_WOHNEN", { hausId: h.id, ort: h.ort, stadtteil: h.stadtteil }, stichtag);
    return {
      haus: h,
      flaeche: s.flaeche,
      vermieteteWohnflaeche: vermietet,
      sollWohnenMonat: w.sollMonat,
      mieteM2,
      marktMiete,
      potenzial: mietpotenzialJahr(mieteM2, marktMiete?.datum.wert ?? null, vermietet),
      verkehrswert: verkehrswertEintragAm(h.daten, stichtag),
      sollJahr: jahresNettokaltmiete(s.sollMonat),
      stellplatzSollMonat: s.nachArt.STELLPLATZ.sollMonat,
      stellplaetzeVermietet: s.nachArt.STELLPLATZ.einheiten - s.nachArt.STELLPLATZ.leereEinheiten,
      leerFlaeche: s.leerFlaeche,
    };
  });
  const jeStadt = new Map<string, MarktHausZeile[]>();
  for (const z of zeilen) jeStadt.set(norm(z.haus.ort), [...(jeStadt.get(norm(z.haus.ort)) ?? []), z]);
  const staedte = [...jeStadt.entries()].map(([schluessel, liste]): Stadt => {
    const ort = liste[0].haus.ort?.trim() || null;
    const jeTeil = new Map<string, MarktHausZeile[]>();
    for (const z of liste) if (z.haus.stadtteil?.trim()) jeTeil.set(norm(z.haus.stadtteil), [...(jeTeil.get(norm(z.haus.stadtteil)) ?? []), z]);
    const mitLage = liste.filter((z) => z.haus.breitengrad && z.haus.laengengrad);
    const mittel = (w: (z: MarktHausZeile) => Decimal) => mitLage.reduce((s, z) => s.plus(w(z)), dezimal(0)).dividedBy(mitLage.length).toDecimalPlaces(4).toString();
    const tabelle = STADT_LAGE[schluessel];
    return {
      ...gruppe(schluessel, ort, liste, ort, null, markt, stichtag),
      stadtteile: [...jeTeil.entries()].map(([k, l]) => gruppe(`${schluessel}/${k}`, l[0].haus.stadtteil!.trim(), l, ort, l[0].haus.stadtteil!.trim(), markt, stichtag)).sort((a, b) => a.name!.localeCompare(b.name!, "de")),
      lage: mitLage.length ? { breite: Number(mittel((z) => z.haus.breitengrad!)), laenge: Number(mittel((z) => z.haus.laengengrad!)), quelle: "haeuser" } : tabelle ? { breite: tabelle[0], laenge: tabelle[1], quelle: "stadt" } : null,
    };
  });
  return staedte.sort((a, b) => (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name, "de")));
}

/** Kartenprojektion (flächennah für Deutschland): x aus der Länge, gestaucht mit cos(51°), y aus der Breite. */
export const KARTE = { breite: 420, hoehe: 560, west: 5.6, ost: 15.3, nord: 55.2, sued: 47.1 };
export function kartenPunkt(laenge: number, breite: number): { x: number; y: number } {
  return { x: Math.round(((laenge - KARTE.west) / (KARTE.ost - KARTE.west)) * KARTE.breite * 10) / 10, y: Math.round(((KARTE.nord - breite) / (KARTE.nord - KARTE.sued)) * KARTE.hoehe * 10) / 10 };
}
