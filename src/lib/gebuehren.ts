/**
 * NAV (Net Asset Value) und Gebühren einer Gesellschaft. Reine Funktionen.
 *
 * NAV = Verkehrswerte der Häuser + Guthaben + liquide Mittel − Restschulden aller Darlehen
 * (Bank-, Nachrang- und Gesellschafterdarlehen). Jede Position trägt Stichtag und Quelle.
 * Fehlt ein Verkehrswert oder eine Restschuld, ist der NAV unbekannt (null); die Summe der
 * bekannten Teile wird nur als unvollständige Zwischensumme gezeigt. Fehlen nur liquide Mittel,
 * wird der NAV gezeigt, aber als unvollständig gekennzeichnet. Nichts wird geschätzt. Sonstiges Umlaufvermögen und sonstige Verbindlichkeiten
 * sind nicht erfasst und deshalb nicht enthalten (Hinweis in der Ansicht).
 *
 * Gebühren: Jahresgebühr = Bemessungsgrundlage × Satz (bzw. Festbetrag); je Abrechnungsperiode
 * der Anteil Monate/12, bei Beginn oder Ende der Regel innerhalb der Periode tagesgenau anteilig.
 * Bemessungsgrundlage ist der Wert zum Beginn der Periode (letzter bekannter Wert bis dahin).
 */
import { aufCent, dezimal, type Decimal } from "./geld";
import { plusTage, type IsoDatum } from "./datum";

export type NavLueckeArt = "verkehrswert" | "restschuld" | "liquideMittel" | "keineHaeuser";
export interface NavLuecke {
  art: NavLueckeArt;
  bezug?: string;
}

export interface NavPosition {
  art: "haus" | "kredit" | "guthaben" | "konto";
  id: string;
  name: string;
  /** positiv = Vermögen, negativ = Schuld; null = unbekannt */
  wert: Decimal | null;
  stichtag: IsoDatum | null;
  quelle: string | null;
}

export interface NavEingabe {
  stichtag: IsoDatum;
  haeuser: Array<{ id: string; name: string; verkehrswert: { wert: Decimal; stichtag: IsoDatum; quelle: string | null } | null }>;
  kredite: Array<{ id: string; name: string; restschuld: { betrag: Decimal; stichtag: IsoDatum; quelle: string | null } | null }>;
  guthaben: Array<{ id: string; name: string; betrag: Decimal; stichtag: IsoDatum; quelle: string | null }>;
  /** jüngster Stand je Bankkonto bis zum Stichtag */
  konten: Array<{ id: string; name: string; betrag: Decimal; stichtag: IsoDatum; quelle: string | null }>;
}

export interface NavErgebnis {
  stichtag: IsoDatum;
  positionen: NavPosition[];
  immobilien: Decimal;
  schulden: Decimal;
  guthaben: Decimal;
  liquideMittel: Decimal;
  /** Summe der bekannten Positionen */
  bekannt: Decimal;
  /** NAV; null, wenn ein Verkehrswert oder eine Restschuld fehlt */
  nav: Decimal | null;
  vollstaendig: boolean;
  luecken: NavLuecke[];
  /** ältester und jüngster Stichtag der verwendeten Werte (Werte mit verschiedenen Stichtagen) */
  stichtagVon: IsoDatum | null;
  stichtagBis: IsoDatum | null;
}

const NULL = dezimal(0);

export function rechneNav(e: NavEingabe): NavErgebnis {
  const positionen: NavPosition[] = [];
  const luecken: NavLuecke[] = [];
  if (e.haeuser.length === 0) luecken.push({ art: "keineHaeuser" });
  for (const h of e.haeuser) {
    positionen.push({ art: "haus", id: h.id, name: h.name, wert: h.verkehrswert?.wert ?? null, stichtag: h.verkehrswert?.stichtag ?? null, quelle: h.verkehrswert?.quelle ?? null });
    if (!h.verkehrswert) luecken.push({ art: "verkehrswert", bezug: h.name });
  }
  for (const g of e.guthaben) positionen.push({ art: "guthaben", id: g.id, name: g.name, wert: g.betrag, stichtag: g.stichtag, quelle: g.quelle });
  for (const k of e.konten) positionen.push({ art: "konto", id: k.id, name: k.name, wert: k.betrag, stichtag: k.stichtag, quelle: k.quelle });
  if (e.konten.length === 0) luecken.push({ art: "liquideMittel" });
  for (const k of e.kredite) {
    positionen.push({ art: "kredit", id: k.id, name: k.name, wert: k.restschuld ? k.restschuld.betrag.negated() : null, stichtag: k.restschuld?.stichtag ?? null, quelle: k.restschuld?.quelle ?? null });
    if (!k.restschuld) luecken.push({ art: "restschuld", bezug: k.name });
  }
  const summe = (art: NavPosition["art"]) => positionen.filter((p) => p.art === art && p.wert !== null).reduce((s, p) => s.plus(p.wert!), NULL);
  const immobilien = summe("haus");
  const schulden = summe("kredit").negated();
  const guthaben = summe("guthaben");
  const liquideMittel = summe("konto");
  const bekannt = immobilien.plus(guthaben).plus(liquideMittel).minus(schulden);
  const kernLuecke = luecken.some((l) => l.art !== "liquideMittel");
  const tage = positionen.map((p) => p.stichtag).filter((d): d is IsoDatum => d !== null).sort();
  return {
    stichtag: e.stichtag,
    positionen,
    immobilien,
    schulden,
    guthaben,
    liquideMittel,
    bekannt,
    nav: kernLuecke ? null : bekannt,
    vollstaendig: luecken.length === 0,
    luecken,
    stichtagVon: tage[0] ?? null,
    stichtagBis: tage[tage.length - 1] ?? null,
  };
}

/** NAV je Gesellschafter nach Beteiligung in Prozent; ohne Beteiligung unbekannt. */
export function navJeAnteil(nav: Decimal, gesellschafter: Array<{ id: string; name: string; beteiligungProzent: Decimal | null }>) {
  const zeilen = gesellschafter.map((g) => ({ ...g, nav: g.beteiligungProzent === null ? null : aufCent(nav.times(g.beteiligungProzent).dividedBy(100)) }));
  const bekannt = gesellschafter.filter((g) => g.beteiligungProzent !== null);
  const summeProzent = bekannt.reduce((s, g) => s.plus(g.beteiligungProzent!), NULL);
  return {
    zeilen,
    summeProzent,
    /** Beteiligungen fehlen oder ergeben nicht 100 % */
    unstimmig: bekannt.length < gesellschafter.length || !summeProzent.equals(100),
    jeProzent: aufCent(nav.dividedBy(100)),
  };
}

// ---------------------------------------------------------------------------
// Gebühren

export type Bemessung = "VERKEHRSWERT" | "NAV" | "EINGEZAHLTES_KAPITAL" | "SOLLMIETE_JAHR" | "FESTBETRAG" | "WATERFALL_GEWINN";
export type Abrechnung = "MONATLICH" | "QUARTALSWEISE" | "HALBJAEHRLICH" | "JAEHRLICH";

export interface GebuehrRegel {
  id: string;
  bezeichnung: string;
  art: "VERWALTUNG" | "PROMOTE";
  bemessung: Bemessung;
  satzProzent: Decimal | null;
  festbetragJahr: Decimal | null;
  gueltigAb: IsoDatum;
  gueltigBis: IsoDatum | null;
  abrechnung: Abrechnung;
}

export interface Basiswert {
  /** null = unbekannt */
  wert: Decimal | null;
  stichtag: IsoDatum | null;
  /** aus bekannten Teilen gebildet, aber unvollständig */
  unvollstaendig: boolean;
}

export type GebuehrLuecke = "satz" | "festbetrag" | "basis";

export interface GebuehrPeriode {
  von: IsoDatum;
  bis: IsoDatum;
  /** Anteil an der Jahresgebühr */
  anteil: Decimal;
  basisStichtag: IsoDatum;
  basis: Basiswert | null;
  jahresgebuehr: Decimal | null;
  gebuehr: Decimal | null;
  unvollstaendig: boolean;
  luecke: GebuehrLuecke | null;
}

const MONATE: Record<Abrechnung, number> = { MONATLICH: 1, QUARTALSWEISE: 3, HALBJAEHRLICH: 6, JAEHRLICH: 12 };

function tageZwischen(von: IsoDatum, bis: IsoDatum) {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000) + 1;
}

const monatsAnfang = (jahr: number, monat: number): IsoDatum => `${jahr}-${String(monat).padStart(2, "0")}-01`;

/** Abrechnungsperioden eines Kalenderjahres, auf die Gültigkeit der Regel gekürzt. */
export function perioden(regel: Pick<GebuehrRegel, "abrechnung" | "gueltigAb" | "gueltigBis">, jahr: number): Array<{ von: IsoDatum; bis: IsoDatum; anteil: Decimal }> {
  const schritt = MONATE[regel.abrechnung];
  const liste: Array<{ von: IsoDatum; bis: IsoDatum; anteil: Decimal }> = [];
  for (let m = 1; m <= 12; m += schritt) {
    const pVon = monatsAnfang(jahr, m);
    const pBis = m + schritt > 12 ? `${jahr}-12-31` : plusTage(monatsAnfang(jahr, m + schritt), -1);
    const von = regel.gueltigAb > pVon ? regel.gueltigAb : pVon;
    const bis = regel.gueltigBis && regel.gueltigBis < pBis ? regel.gueltigBis : pBis;
    if (von > bis) continue;
    const voll = dezimal(schritt).dividedBy(12);
    const anteil = von === pVon && bis === pBis ? voll : voll.times(tageZwischen(von, bis)).dividedBy(tageZwischen(pVon, pBis));
    liste.push({ von, bis, anteil });
  }
  return liste;
}

/** Laufende Gebühr je Periode; die Bemessungsgrundlage liefert `basisAm` (Wert zum Periodenbeginn). */
export function rechneGebuehren(regel: GebuehrRegel, jahr: number, basisAm: (bemessung: Bemessung, stichtag: IsoDatum) => Basiswert): GebuehrPeriode[] {
  return perioden(regel, jahr).map((p) => {
    const basisStichtag = p.von;
    let basis: Basiswert | null = null;
    let jahresgebuehr: Decimal | null = null;
    let luecke: GebuehrLuecke | null = null;
    if (regel.bemessung === "FESTBETRAG") {
      jahresgebuehr = regel.festbetragJahr;
      if (jahresgebuehr === null) luecke = "festbetrag";
    } else if (regel.satzProzent === null) {
      luecke = "satz";
    } else {
      basis = basisAm(regel.bemessung, basisStichtag);
      if (basis.wert === null) luecke = "basis";
      else jahresgebuehr = basis.wert.times(regel.satzProzent).dividedBy(100);
    }
    return {
      ...p,
      basisStichtag,
      basis,
      jahresgebuehr: jahresgebuehr === null ? null : aufCent(jahresgebuehr),
      gebuehr: jahresgebuehr === null ? null : aufCent(jahresgebuehr.times(p.anteil)),
      unvollstaendig: basis?.unvollstaendig ?? false,
      luecke,
    };
  });
}

/** Summe der Perioden; unbekannte Perioden machen die Summe unvollständig. */
export function summeGebuehren(perioden: GebuehrPeriode[]) {
  const bekannt = perioden.filter((p) => p.gebuehr !== null);
  return {
    summe: bekannt.reduce((s, p) => s.plus(p.gebuehr!), NULL),
    vollstaendig: bekannt.length === perioden.length && perioden.every((p) => !p.unvollstaendig),
  };
}

/** Latenter Promote: Satz × Gewinnstufe des Waterfalls (null, wenn Satz oder Gewinnstufe unbekannt). */
export function latenterPromote(satzProzent: Decimal | null, gewinnstufe: Decimal | null): Decimal | null {
  if (satzProzent === null || gewinnstufe === null) return null;
  if (gewinnstufe.lessThanOrEqualTo(0)) return dezimal(0);
  return aufCent(gewinnstufe.times(satzProzent).dividedBy(100));
}
