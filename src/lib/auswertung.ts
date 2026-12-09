/**
 * Auswertungen für die Ansicht „Auswertungen“ (Verläufe, Brücken, Fälligkeiten, Zins-Sensitivität,
 * Verteilungen, Klumpenrisiko, Ampel-Matrix, Vergleich). Reine Funktionen; gerechnet wird nur aus
 * den Ausgangsdaten (Grundregel „Berechnen statt eingeben“). Fehlende Werte bleiben null
 * („unbekannt“) und werden nie als 0 gezählt.
 */
import { SCHWELLEN_KENNZAHLEN } from "./schwellen";
import type { IsoDatum } from "./datum";
import { monateZwischen } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { gruppenKennzahlen, hausKennzahlen, vollstaendig, type HausDaten, type Kennzahlen } from "./kennzahlen";
import { restschuld, type KreditDaten, type ReferenzWert } from "./kredit";
import { monatsmieteBasis } from "./rueckstand";
import type { Liquiditaetsplan } from "./liquiditaet";
import { istVersicherungshinweis, type Ampel, type StatusWerte, type Warnung } from "./warnungen";
import { gruppenRisiko, kreditRisiko } from "./zinsrisiko";

const NULL = dezimal(0);

// ---------------------------------------------------------------------------
// 1. Verlauf
// ---------------------------------------------------------------------------

export interface VerlaufPunkt {
  datum: IsoDatum;
  /** Anzahl Häuser im Bestand an diesem Tag (ab Kaufdatum) */
  haeuser: number;
  verkehrswert: Decimal | null;
  restschuld: Decimal | null;
  ltv: Decimal | null;
  dscr: Decimal | null;
  sollJahr: Decimal | null;
  istJahr: Decimal | null;
  leerstandQuote: Decimal | null;
}

/**
 * Kennzahlen zu mehreren Stichtagen. Häuser zählen erst ab ihrem Kaufdatum (ohne Kaufdatum immer),
 * Kredite ab der Auszahlung. Werte mit Lücken sind null: fehlt an einem Tag ein Verkehrswert oder
 * ein Saldo, ist die Summe und damit der LTV an diesem Tag unbekannt. Die Mieten sind die heutigen
 * Vertragsmieten der am jeweiligen Tag laufenden Mietverhältnisse.
 */
export function verlauf(haeuser: HausDaten[], kredite: KreditDaten[], referenzwerte: ReferenzWert[], stichtage: IsoDatum[], ebene: "gruppe" | "haus" = "gruppe"): VerlaufPunkt[] {
  return stichtage.map((datum) => {
    const hs = haeuser.filter((h) => !h.kaufdatum || h.kaufdatum <= datum);
    const ks = kredite.filter((k) => !k.auszahlungsdatum || k.auszahlungsdatum <= datum);
    // Ebene Haus: Kredite nur mit dem Anteil, mit dem sie das Haus besichern.
    const k = ebene === "haus" && hs.length === 1 ? hausKennzahlen(hs[0], ks, referenzwerte, datum) : gruppenKennzahlen(hs, ks, referenzwerte, datum);
    const leer = hs.length === 0;
    return {
      datum,
      haeuser: hs.length,
      verkehrswert: leer || !vollstaendig(k.luecken.verkehrswert) ? null : k.verkehrswert,
      restschuld: ks.length === 0 ? (leer ? null : NULL) : vollstaendig(k.luecken.restschuld) ? k.restschuld : null,
      ltv: k.ltv,
      dscr: k.dscr,
      sollJahr: leer ? null : k.sollJahr,
      istJahr: leer ? null : k.istJahr,
      leerstandQuote: k.leerstandQuote,
    };
  });
}

/** Stichtage für den Verlauf: Quartalsenden der letzten `jahre` Jahre und der Stichtag selbst. */
export function verlaufStichtage(stichtag: IsoDatum, jahre = 5): IsoDatum[] {
  const [j, m] = stichtag.split("-").map(Number);
  const tage: IsoDatum[] = [];
  for (let jahr = j - jahre; jahr <= j; jahr++) {
    for (const [monat, tag] of [[3, 31], [6, 30], [9, 30], [12, 31]] as const) {
      const d = `${jahr}-${String(monat).padStart(2, "0")}-${tag}`;
      if (d < stichtag && (jahr > j - jahre || monat >= m)) tage.push(d);
    }
  }
  tage.push(stichtag);
  return tage;
}

export interface CovenantGrenzen {
  /** strengste Obergrenze LTV in Prozent */
  ltv: Decimal | null;
  /** strengste Untergrenze DSCR */
  dscr: Decimal | null;
}

/** Strengste Covenant-Grenzen der betrachteten Kredite (kleinste LTV-Obergrenze, größte DSCR-Untergrenze). */
export function strengsteGrenzen(covenants: Array<{ kennzahl: string; vergleich: "HOECHSTENS" | "MINDESTENS" | null; schwellenwert: Decimal | null; folge?: string | null }>): CovenantGrenzen {
  let ltv: Decimal | null = null;
  let dscr: Decimal | null = null;
  for (const c of covenants) {
    if (!c.schwellenwert || (c.folge && c.folge !== "COVENANT")) continue;
    const k = c.kennzahl.trim().toUpperCase();
    if (k === "LTV" && c.vergleich === "HOECHSTENS" && (!ltv || c.schwellenwert.lessThan(ltv))) ltv = c.schwellenwert;
    if (k === "DSCR" && c.vergleich === "MINDESTENS" && (!dscr || c.schwellenwert.greaterThan(dscr))) dscr = c.schwellenwert;
  }
  return { ltv, dscr };
}

// ---------------------------------------------------------------------------
// 4. Brücke von der Soll-Miete zum Cashflow nach Kapitaldienst
// ---------------------------------------------------------------------------

export type BrueckeSchluessel = "potenzial" | "leerstand" | "soll" | "minderung" | "ist" | "bewirtschaftung" | "noi" | "zinsen" | "tilgung" | "cashflow";

export interface BrueckeSchritt {
  schluessel: BrueckeSchluessel;
  wert: Decimal | null;
  art: "start" | "abzug" | "summe";
  /** Cashflow ohne Abzug der Bewirtschaftungskosten (solange der NOI unbekannt ist) */
  vorKosten?: boolean;
}

/**
 * Mietbrücke je Jahr: mögliche Miete bei Vollvermietung → Leerstand → Soll-JNKM → Abweichung Ist
 * → Ist-JNKM → Bewirtschaftungskosten → NOI → Zinsen → Tilgung → Cashflow nach Kapitaldienst.
 * Unbekannt: erwartete Miete leerer Einheiten fehlt (Leerstand), Bewirtschaftungskosten nicht für alle
 * Häuser vollständig (Bewirtschaftung, NOI; der Cashflow ist dann „vor Bewirtschaftungskosten“ wie
 * bisher), Kapitaldienst nicht für alle Kredite bekannt (Zinsen, Tilgung, Cashflow).
 */
export function mietbruecke(k: Kennzahlen): BrueckeSchritt[] {
  const leerBekannt = vollstaendig(k.luecken.erwarteteMiete);
  const kdBekannt = vollstaendig(k.luecken.kapitaldienst);
  const noi = k.noi;
  return [
    { schluessel: "potenzial", wert: leerBekannt ? k.sollJahr.plus(k.erwartetLeerJahr) : null, art: "start" },
    { schluessel: "leerstand", wert: leerBekannt ? k.erwartetLeerJahr : null, art: "abzug" },
    { schluessel: "soll", wert: k.sollJahr, art: "summe" },
    { schluessel: "minderung", wert: k.sollJahr.minus(k.istJahr), art: "abzug" },
    { schluessel: "ist", wert: k.istJahr, art: "summe" },
    { schluessel: "bewirtschaftung", wert: noi === null ? null : k.bewirtschaftungJahr, art: "abzug" },
    { schluessel: "noi", wert: noi, art: "summe" },
    { schluessel: "zinsen", wert: kdBekannt ? k.zinsenJahr : null, art: "abzug" },
    { schluessel: "tilgung", wert: kdBekannt ? k.tilgungJahr : null, art: "abzug" },
    { schluessel: "cashflow", wert: kdBekannt ? (noi ?? k.istJahr).minus(k.kapitaldienstJahr) : null, art: "summe", vorKosten: noi === null },
  ];
}

// ---------------------------------------------------------------------------
// 5. Fälligkeiten (Maturity Wall) und Zins-Sensitivität
// ---------------------------------------------------------------------------

export interface FaelligkeitJahr {
  /** Jahr als Text oder "offen" (kein Datum erfasst) */
  jahr: string;
  restschuld: Decimal;
  anzahl: number;
  /** Kredite ohne belegte Restschuld (nicht in der Summe) */
  ohneBeleg: number;
  kreditIds: string[];
}

/**
 * Belegte Restschuld heute nach Jahr des Laufzeitendes (`laufzeitBis`) bzw. des Zinsbindungsendes
 * (`zinsbindungBis`). Getilgte Kredite entfallen; Kredite ohne Datum stehen unter "offen".
 */
export function faelligkeiten(kredite: KreditDaten[], stichtag: IsoDatum, nach: "laufzeitBis" | "zinsbindungBis"): FaelligkeitJahr[] {
  const gruppen = new Map<string, FaelligkeitJahr>();
  for (const k of kredite) {
    const rest = restschuld(k, stichtag);
    if (rest !== null && rest.lessThanOrEqualTo(0)) continue;
    const datum = nach === "zinsbindungBis" && k.zinsArt === "VARIABEL" ? null : k[nach];
    const jahr = !datum ? "offen" : datum < stichtag ? stichtag.slice(0, 4) : datum.slice(0, 4);
    const g = gruppen.get(jahr) ?? { jahr, restschuld: NULL, anzahl: 0, ohneBeleg: 0, kreditIds: [] };
    g.restschuld = g.restschuld.plus(rest ?? 0);
    g.anzahl++;
    if (rest === null) g.ohneBeleg++;
    g.kreditIds.push(k.id);
    gruppen.set(jahr, g);
  }
  return [...gruppen.values()].sort((a, b) => (a.jahr === "offen" ? 1 : b.jahr === "offen" ? -1 : a.jahr.localeCompare(b.jahr)));
}

export interface SensitivitaetStufe {
  /** Zinsanstieg in Prozentpunkten */
  punkte: number;
  /** Mehrkosten in den nächsten 12 Monaten */
  mehrkosten: Decimal;
  /** Kredite mit Restschuld, deren Mehrkosten unbekannt sind */
  fehlend: number;
}

/** Mehrkosten der nächsten 12 Monate bei einem Zinsanstieg um 1, 2 und 3 Prozentpunkte (Rechnung wie „Zinsrisiko“). */
export function zinsSensitivitaet(kredite: KreditDaten[], referenzwerte: ReferenzWert[], stichtag: IsoDatum, stufen = [1, 2, 3]): SensitivitaetStufe[] {
  return stufen.map((punkte) => {
    const risiken = kredite.map((k) => kreditRisiko(k, referenzwerte, stichtag, punkte * 100)).filter((r) => r !== null);
    const g = gruppenRisiko(risiken);
    return { punkte, mehrkosten: g.mehrkosten, fehlend: g.mehrkostenFehlend + g.ohneBeleg };
  });
}

// ---------------------------------------------------------------------------
// 6. Verteilungen und Klumpenrisiko
// ---------------------------------------------------------------------------

export interface VerteilungTeil {
  schluessel: string;
  name: string;
  wert: Decimal;
  /** Anteil an der Summe in Prozent; null bei Summe 0 */
  anteil: Decimal | null;
  /** Einträge ohne Wert (z. B. Häuser ohne Verkehrswert), nicht in der Summe */
  unbekannt: number;
}

/**
 * Summe je Schlüssel, größte zuerst. Einträge mit `wert === null` werden nicht als 0 gezählt, sondern
 * je Gruppe unter `unbekannt` gemeldet.
 */
export function verteilung(eintraege: Array<{ schluessel: string; name: string; wert: Decimal | null }>): { teile: VerteilungTeil[]; summe: Decimal; unbekannt: number } {
  const gruppen = new Map<string, VerteilungTeil>();
  for (const e of eintraege) {
    const g = gruppen.get(e.schluessel) ?? { schluessel: e.schluessel, name: e.name, wert: NULL, anteil: null, unbekannt: 0 };
    if (e.wert === null) g.unbekannt++;
    else g.wert = g.wert.plus(e.wert);
    gruppen.set(e.schluessel, g);
  }
  const teile = [...gruppen.values()].sort((a, b) => b.wert.comparedTo(a.wert) || a.name.localeCompare(b.name, "de"));
  const summe = teile.reduce((s, t) => s.plus(t.wert), NULL);
  for (const t of teile) t.anteil = summe.isZero() ? null : t.wert.times(100).dividedBy(summe);
  return { teile, summe, unbekannt: teile.reduce((s, t) => s + t.unbekannt, 0) };
}

/** Schwellen für das Klumpenrisiko: Anteil des größten Einzelpostens in Prozent. */
export const KLUMPEN_SCHWELLEN = { bank: { gelb: 30, rot: 50 }, mieter: { gelb: 5, rot: 10 } } as const;

export interface Klumpen {
  groesster: VerteilungTeil | null;
  /** Anteil der drei größten in Prozent */
  top3: Decimal | null;
  ampel: Ampel;
}

/** Klumpenrisiko: größter Posten und Anteil der Top 3; Ampel nach dem größten Anteil. */
export function klumpen(teile: VerteilungTeil[], schwellen: { gelb: number; rot: number }): Klumpen {
  const groesster = teile[0] ?? null;
  const top3 = teile.length === 0 || teile[0].anteil === null ? null : teile.slice(0, 3).reduce((s, t) => s.plus(t.anteil ?? 0), NULL);
  const anteil = groesster?.anteil ?? null;
  const ampel: Ampel = anteil === null ? "gruen" : anteil.greaterThanOrEqualTo(schwellen.rot) ? "rot" : anteil.greaterThanOrEqualTo(schwellen.gelb) ? "gelb" : "gruen";
  return { groesster, top3, ampel };
}

// ---------------------------------------------------------------------------
// 3. Ampel-Matrix
// ---------------------------------------------------------------------------

export const MATRIX_SPALTEN = ["ltv", "dscr", "leerstand", "rueckstand", "zinsbindung", "liquiditaet"] as const;
export type MatrixSpalte = (typeof MATRIX_SPALTEN)[number];

/** Schwellen der Matrix, wenn kein Covenant die Grenze vorgibt (zentral in src/lib/schwellen.ts). */
export const MATRIX_SCHWELLEN = {
  ltv: SCHWELLEN_KENNZAHLEN.ltv,
  dscr: SCHWELLEN_KENNZAHLEN.dscr,
  leerstand: SCHWELLEN_KENNZAHLEN.leerstand,
  /** Rückstand in Monatsmieten (Soll) */
  rueckstand: SCHWELLEN_KENNZAHLEN.rueckstand,
  /** Monate bis zum nächsten Ende einer Zinsbindung */
  zinsbindung: SCHWELLEN_KENNZAHLEN.zinsbindung,
} as const;

export interface MatrixZelle {
  /** null = unbekannt bzw. nicht vorhanden (z. B. keine Kredite) */
  wert: Decimal | null;
  ampel: Ampel | "unbekannt" | "ohne";
  /** Zusatz für die Anzeige: Datum der Zinsbindung, Monat des tiefsten Bestands */
  datum?: IsoDatum | null;
  /** Grenze, gegen die geprüft wurde (Covenant oder Standardschwelle „rot“) */
  grenze?: Decimal | null;
  ausCovenant?: boolean;
}

export type MatrixZeile = Record<MatrixSpalte, MatrixZelle> & { punkte: number };

const stufe = (wert: Decimal, gelb: number | string, rot: number | string, hoeherIstSchlechter: boolean): Ampel =>
  hoeherIstSchlechter
    ? wert.greaterThanOrEqualTo(rot) ? "rot" : wert.greaterThanOrEqualTo(gelb) ? "gelb" : "gruen"
    : wert.lessThan(rot) ? "rot" : wert.lessThan(gelb) ? "gelb" : "gruen";

/**
 * Eine Zeile der Ampel-Matrix. LTV und DSCR werden gegen die strengste Covenant-Grenze der
 * Gesellschaft geprüft (rot = verletzt, gelb = weniger als 5 % Abstand), ohne Covenant gegen die
 * Standardschwellen. `punkte` sortiert „kritisch zuerst“ (rot = 10, gelb = 1, unbekannt = 2).
 */
export function matrixZeile(
  k: Kennzahlen,
  status: StatusWerte | null,
  grenzen: CovenantGrenzen,
  plan: Pick<Liquiditaetsplan, "tiefsterBestand" | "mindestliquiditaet" | "ersterEngpass"> | null,
  stichtag: IsoDatum,
  mitKrediten: boolean,
): MatrixZeile {
  const ohne: MatrixZelle = { wert: null, ampel: "ohne" };
  const unbekannt: MatrixZelle = { wert: null, ampel: "unbekannt" };
  const S = MATRIX_SCHWELLEN;

  const gegenGrenze = (wert: Decimal, grenze: Decimal, hoeherIstSchlechter: boolean): Ampel => {
    const verletzt = hoeherIstSchlechter ? wert.greaterThan(grenze) : wert.lessThan(grenze);
    if (verletzt) return "rot";
    const abstand = wert.minus(grenze).abs().times(100).dividedBy(grenze);
    return abstand.lessThan(5) ? "gelb" : "gruen";
  };

  const ltv: MatrixZelle = !mitKrediten
    ? ohne
    : k.ltv === null
      ? unbekannt
      : grenzen.ltv
        ? { wert: k.ltv, ampel: gegenGrenze(k.ltv, grenzen.ltv, true), grenze: grenzen.ltv, ausCovenant: true }
        : { wert: k.ltv, ampel: stufe(k.ltv, S.ltv.gelb, S.ltv.rot, true), grenze: dezimal(S.ltv.rot) };
  const dscr: MatrixZelle = !mitKrediten
    ? ohne
    : k.dscr === null
      ? unbekannt
      : grenzen.dscr
        ? { wert: k.dscr, ampel: gegenGrenze(k.dscr, grenzen.dscr, false), grenze: grenzen.dscr, ausCovenant: true }
        : { wert: k.dscr, ampel: stufe(k.dscr, S.dscr.gelb, S.dscr.rot, false), grenze: dezimal(S.dscr.rot) };
  const leerstand: MatrixZelle =
    k.leerstandQuote === null ? (k.haeuser === 0 ? ohne : unbekannt) : { wert: k.leerstandQuote, ampel: stufe(k.leerstandQuote, S.leerstand.gelb, S.leerstand.rot, true), grenze: dezimal(S.leerstand.rot) };

  let rueckstand: MatrixZelle = unbekannt;
  if (status && status.rueckstand !== null) {
    // Monatsmieten wie in der Rückstandsliste: Ist-Miete; ohne Ist-Miete die Soll-Miete
    const { miete } = monatsmieteBasis(k.istMonat, k.sollMonat);
    const monatsmieten = miete ? status.rueckstand.dividedBy(miete) : null;
    rueckstand = {
      wert: status.rueckstand,
      ampel: status.rueckstand.isZero() ? "gruen" : monatsmieten === null ? "gelb" : stufe(monatsmieten, S.rueckstand.gelb, S.rueckstand.rot, true),
    };
  } else if (k.haeuser === 0) rueckstand = ohne;

  let zinsbindung: MatrixZelle = ohne;
  if (mitKrediten && status?.zinsbindung) {
    const monate = dezimal(monateZwischen(stichtag, status.zinsbindung.bis));
    zinsbindung = { wert: monate, datum: status.zinsbindung.bis, ampel: stufe(monate, S.zinsbindung.gelb, S.zinsbindung.rot, false) };
  }

  let liquiditaet: MatrixZelle = unbekannt;
  if (plan?.tiefsterBestand) {
    const mindest = plan.mindestliquiditaet;
    liquiditaet = {
      wert: plan.tiefsterBestand.bestand,
      datum: plan.tiefsterBestand.monat,
      grenze: mindest,
      ampel: plan.ersterEngpass ? "rot" : mindest && plan.tiefsterBestand.bestand.lessThan(mindest) ? "gelb" : "gruen",
    };
  }

  const zeile = { ltv, dscr, leerstand, rueckstand, zinsbindung, liquiditaet };
  const punkte = MATRIX_SPALTEN.reduce((s, sp) => s + (zeile[sp].ampel === "rot" ? 10 : zeile[sp].ampel === "gelb" ? 1 : zeile[sp].ampel === "unbekannt" ? 2 : 0), 0);
  return { ...zeile, punkte };
}

// ---------------------------------------------------------------------------
// 2. Status je Haus (Karte)
// ---------------------------------------------------------------------------

/**
 * Status eines Hauses aus den Warnungen: eigene (Leerstand, Rückstand), die der Kredite, die es
 * besichern (Zinsbindung, Covenant, Ausschüttungssperre), und die Liquidität seiner Gesellschaft.
 * Rot bei mindestens einer dringenden Warnung, gelb bei anderen, sonst grün.
 */
export function hausStatus(
  haus: { id: string; gesellschaftId: string },
  kredite: Array<Pick<KreditDaten, "id" | "haeuser">>,
  warnungen: Warnung[],
): { ampel: Ampel; warnungen: Warnung[] } {
  const kreditIds = new Set(kredite.filter((k) => k.haeuser.some((x) => x.hausId === haus.id)).map((k) => k.id));
  const eigene = warnungen.filter((w) =>
    // Mietauslauf und Leverage-Spread sind (vorerst) Hinweise ohne Einfluss auf die Ampel
    istVersicherungshinweis(w) || w.art === "mietauslauf" || w.art === "leverage" || w.art === "einzahlung" ? false : w.art === "leerstand" || w.art === "rueckstand" ? w.hausId === haus.id : w.art === "liquiditaet" || w.art === "reichweite" ? w.gesellschaftId === haus.gesellschaftId : kreditIds.has(w.kreditId),
  );
  const ampel: Ampel = eigene.some((w) => w.stufe === "hoch") ? "rot" : eigene.length > 0 ? "gelb" : "gruen";
  return { ampel, warnungen: eigene };
}

// ---------------------------------------------------------------------------
// 9. Vergleich
// ---------------------------------------------------------------------------

export const VERGLEICH_ZEILEN = [
  "haeuser", "einheiten", "flaeche", "verkehrswert", "kaufpreis", "restschuld", "ltv", "sollJahr", "istJahr", "sollProM2", "leerstandQuote",
  "rueckstand", "kapitaldienstJahr", "dscr", "icr", "mietrendite", "bruttoanfangsrendite", "kaufpreisfaktor",
] as const;
export type VergleichZeile = (typeof VERGLEICH_ZEILEN)[number];

/** Ob ein höherer Wert besser (+1), schlechter (−1) oder ohne Wertung (0) ist. */
export const VERGLEICH_RICHTUNG: Record<VergleichZeile, 1 | -1 | 0> = {
  haeuser: 0, einheiten: 0, flaeche: 0, verkehrswert: 0, kaufpreis: 0, restschuld: 0, ltv: -1, sollJahr: 0, istJahr: 0, sollProM2: 0, leerstandQuote: -1,
  rueckstand: -1, kapitaldienstJahr: 0, dscr: 1, icr: 1, mietrendite: 1, bruttoanfangsrendite: 1, kaufpreisfaktor: 0,
};

/** Wert einer Vergleichszeile; null = unbekannt (Summen mit fehlenden Teilen gelten als unbekannt). */
export function vergleichWert(k: Kennzahlen, zeile: VergleichZeile): Decimal | null {
  switch (zeile) {
    case "haeuser": return dezimal(k.haeuser);
    case "einheiten": return dezimal(k.einheiten);
    case "verkehrswert": return vollstaendig(k.luecken.verkehrswert) && k.haeuser > 0 ? k.verkehrswert : null;
    case "kaufpreis": return vollstaendig(k.luecken.kaufpreis) && k.haeuser > 0 ? k.kaufpreis : null;
    case "restschuld": return vollstaendig(k.luecken.restschuld) ? k.restschuld : null;
    case "kapitaldienstJahr": return vollstaendig(k.luecken.kapitaldienst) ? k.kapitaldienstJahr : null;
    default: return k[zeile];
  }
}

/** Differenz B − A und Wertung für B gegenüber A; null, wenn ein Wert unbekannt ist. */
export function vergleichDifferenz(a: Decimal | null, b: Decimal | null, zeile: VergleichZeile): { differenz: Decimal; wertung: "besser" | "schlechter" | "neutral" } | null {
  if (a === null || b === null) return null;
  const differenz = b.minus(a);
  const richtung = VERGLEICH_RICHTUNG[zeile];
  const wertung = differenz.isZero() || richtung === 0 ? "neutral" : differenz.isPositive() === (richtung === 1) ? "besser" : "schlechter";
  return { differenz, wertung };
}
