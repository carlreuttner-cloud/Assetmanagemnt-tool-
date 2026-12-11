/**
 * Investorenrenditen aus den erfassten Kapitalbewegungen: IRR (XIRR, Act/365), Eigenkapital-Multiple
 * (Rückflüsse ÷ Einlagen) und Cash-on-Cash je Jahr. Gerechnet wird nur mit datierten Zahlungen; Zahlungen
 * ohne Datum werden gezählt und die Werte als unvollständig gekennzeichnet. `rendite` ist realisiert (ohne
 * Restwert der Beteiligung); `renditeInklNav` setzt zusätzlich den heutigen Anteil am NAV als Rückfluss am
 * Stichtag an (unrealisiert). Reine Funktionen.
 */
import type { IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import type { Bewegung } from "./kapitalkonto";

export interface Zahlung {
  datum: IsoDatum;
  /** aus Sicht des Investors: Einlage negativ, Rückzahlung und Ausschüttung positiv */
  betrag: Decimal;
}

const tage = (von: IsoDatum, bis: IsoDatum) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);

export function zahlungsstrom(bewegungen: Bewegung[], bis: IsoDatum): { zahlungen: Zahlung[]; ohneDatum: number } {
  const zahlungen = bewegungen
    .filter((b): b is Bewegung & { datum: IsoDatum } => b.datum !== null && b.datum <= bis)
    .map((b) => ({ datum: b.datum, betrag: b.art === "EINLAGE" ? b.betrag.negated() : b.betrag }))
    .sort((a, b) => a.datum.localeCompare(b.datum));
  return { zahlungen, ohneDatum: bewegungen.filter((b) => b.datum === null).length };
}

/**
 * Abzinsungsfaktoren (1 + r)^(Tage/365), zwischengespeichert: Die Bisektion beginnt für jeden
 * Zahlungsstrom mit denselben Zinssätzen, und viele Zahlungen liegen gleich weit vom ersten
 * Zahlungstag entfernt. Das Ergebnis ist genau dasselbe wie bei der Rechnung je Zahlung.
 */
const FAKTOREN = new Map<string, Decimal>();
const MAX_FAKTOREN = 100_000;
function abzinsung(basis: Decimal, schluesselBasis: string, t: number): Decimal {
  const schluessel = `${schluesselBasis}|${t}`;
  let f = FAKTOREN.get(schluessel);
  if (!f) {
    if (FAKTOREN.size >= MAX_FAKTOREN) FAKTOREN.clear();
    FAKTOREN.set(schluessel, (f = basis.pow(dezimal(t).dividedBy(365))));
  }
  return f;
}

/** Kapitalwert der Zahlungen zum ersten Zahlungstag bei Zins r (als Dezimalbruch). */
function kapitalwert(z: Zahlung[], r: Decimal): Decimal {
  const start = z[0].datum;
  const basis = r.plus(1);
  const schluessel = basis.toFixed();
  return z.reduce((s, x) => s.plus(x.betrag.dividedBy(abzinsung(basis, schluessel, tage(start, x.datum)))), dezimal(0));
}

export type IrrGrund = "keineZahlungen" | "keineEinlage" | "keinRueckfluss" | "keineLoesung";

/** Ergebnisse je Zahlungsstrom (z. B. Investor mit nur einer Beteiligung = derselbe Strom wie der Gesellschafter). */
const ERGEBNISSE = new Map<string, { irr: Decimal | null; grund: IrrGrund | null }>();
const MAX_ERGEBNISSE = 10_000;

/** Interner Zinsfuß p. a. in Prozent (Bisektion zwischen −99,99 % und 1.000 %); null mit Grund, wenn nicht bestimmbar. */
export function xirr(zahlungen: Zahlung[]): { irr: Decimal | null; grund: IrrGrund | null } {
  const schluessel = zahlungen.map((z) => `${z.datum}:${z.betrag.toFixed()}`).join(";");
  const bekannt = ERGEBNISSE.get(schluessel);
  if (bekannt) return bekannt;
  const ergebnis = rechneXirr(zahlungen);
  if (ERGEBNISSE.size >= MAX_ERGEBNISSE) ERGEBNISSE.clear();
  ERGEBNISSE.set(schluessel, ergebnis);
  return ergebnis;
}

/**
 * Vorzeichen des Kapitalwerts bei Zins r, ohne ihn mit 40 Stellen auszurechnen: Die Bisektion braucht
 * je Schritt nur das Vorzeichen. Solange der Kapitalwert deutlich von 0 entfernt ist, genügt dafür eine
 * Überschlagsrechnung; ihr Fehler liegt unter 1e-13 der Summe der Beträge, als sicher gilt das
 * Vorzeichen erst ab dem 10.000-Fachen davon (1e-9). In allen anderen Fällen (nahe 0, Überlauf)
 * entscheidet wie bisher die genaue Rechnung. Der Weg der Bisektion und damit das Ergebnis bleiben
 * Stelle für Stelle gleich (Test „xirr: schneller Weg = genaue Rechnung“); der Überschlag selbst wird
 * nie ausgegeben oder gespeichert.
 */
function vorzeichen(z: Zahlung[], ueberschlag: { jahre: number[]; betraege: number[] } | null, r: Decimal): { null: boolean; negativ: boolean } {
  if (ueberschlag) {
    const basis = r.plus(1).toNumber();
    let summe = 0;
    let betragsSumme = 0;
    for (let i = 0; i < ueberschlag.jahre.length; i++) {
      const teil = ueberschlag.betraege[i] / Math.pow(basis, ueberschlag.jahre[i]);
      summe += teil;
      betragsSumme += Math.abs(teil);
    }
    if (Number.isFinite(betragsSumme) && Math.abs(summe) > 1e-9 * betragsSumme) return { null: false, negativ: summe < 0 };
  }
  const f = kapitalwert(z, r);
  return { null: f.isZero(), negativ: f.isNegative() };
}

function rechneXirr(zahlungen: Zahlung[], nurGenau = false): { irr: Decimal | null; grund: IrrGrund | null } {
  if (zahlungen.length === 0) return { irr: null, grund: "keineZahlungen" };
  if (!zahlungen.some((z) => z.betrag.isNegative())) return { irr: null, grund: "keineEinlage" };
  if (!zahlungen.some((z) => z.betrag.greaterThan(0))) return { irr: null, grund: "keinRueckfluss" };
  const start = zahlungen[0].datum;
  const ueberschlag = nurGenau ? null : { jahre: zahlungen.map((z) => tage(start, z.datum) / 365), betraege: zahlungen.map((z) => z.betrag.toNumber()) };
  let lo = dezimal("-0.9999");
  let hi = dezimal(10);
  let fLo = vorzeichen(zahlungen, ueberschlag, lo);
  const fHi = vorzeichen(zahlungen, ueberschlag, hi);
  if (fLo.null) return { irr: lo.times(100), grund: null };
  if (fLo.negativ === fHi.negativ) return { irr: null, grund: "keineLoesung" };
  for (let i = 0; i < 200; i++) {
    const mid = lo.plus(hi).dividedBy(2);
    const fMid = vorzeichen(zahlungen, ueberschlag, mid);
    if (fMid.null || hi.minus(lo).abs().lessThan("1e-12")) return { irr: mid.times(100), grund: null };
    if (fMid.negativ === fLo.negativ) {
      lo = mid;
      fLo = fMid;
    } else hi = mid;
  }
  return { irr: lo.plus(hi).dividedBy(2).times(100), grund: null };
}

/** Nur für den Test: dieselbe Bisektion, jedes Vorzeichen aus der genauen Rechnung (ohne Überschlag, ohne Zwischenspeicher). */
export const xirrNurGenau = (zahlungen: Zahlung[]) => rechneXirr(zahlungen, true);

export interface CashOnCashJahr {
  jahr: number;
  ausschuettungen: Decimal;
  /** Einlagen − Rückzahlungen bis Jahresende (bzw. Stichtag im laufenden Jahr) */
  kapital: Decimal;
  /** Ausschüttungen ÷ Kapital in Prozent; null ohne Kapital */
  quote: Decimal | null;
}

export interface Rendite {
  einlagen: Decimal;
  rueckzahlungen: Decimal;
  ausschuettungen: Decimal;
  /** Rückzahlungen + Ausschüttungen */
  rueckfluesse: Decimal;
  /** Rückflüsse ÷ Einlagen; null ohne Einlagen */
  multiple: Decimal | null;
  irr: Decimal | null;
  irrGrund: IrrGrund | null;
  ersteZahlung: IsoDatum | null;
  letzteZahlung: IsoDatum | null;
  ohneDatum: number;
  anzahl: number;
  cashOnCash: CashOnCashJahr[];
}

/** Kennzahlen aus den datierten Zahlungen bis zum Stichtag; Cash-on-Cash für die letzten `jahre` Jahre mit Kapital. */
export function rendite(bewegungen: Bewegung[], stichtag: IsoDatum, jahre = 5): Rendite {
  const { zahlungen, ohneDatum } = zahlungsstrom(bewegungen, stichtag);
  const datiert = bewegungen.filter((b) => b.datum !== null && b.datum <= stichtag);
  const summe = (art: Bewegung["art"], bis?: IsoDatum, von?: IsoDatum) =>
    datiert.filter((b) => b.art === art && (!bis || b.datum! <= bis) && (!von || b.datum! >= von)).reduce((s, b) => s.plus(b.betrag), dezimal(0));
  const einlagen = summe("EINLAGE");
  const rueckzahlungen = summe("RUECKZAHLUNG");
  const ausschuettungen = summe("AUSSCHUETTUNG");
  const rueckfluesse = rueckzahlungen.plus(ausschuettungen);
  const { irr, grund } = xirr(zahlungen);

  const cashOnCash: CashOnCashJahr[] = [];
  if (zahlungen.length > 0) {
    const ende = Number(stichtag.slice(0, 4));
    const start = Math.max(Number(zahlungen[0].datum.slice(0, 4)), ende - jahre + 1);
    for (let j = ende; j >= start; j--) {
      const bis = j === ende ? stichtag : `${j}-12-31`;
      const kapital = summe("EINLAGE", bis).minus(summe("RUECKZAHLUNG", bis));
      const aus = summe("AUSSCHUETTUNG", bis, `${j}-01-01`);
      cashOnCash.push({ jahr: j, ausschuettungen: aus, kapital, quote: kapital.greaterThan(0) ? aus.times(100).dividedBy(kapital) : null });
    }
  }

  return {
    einlagen,
    rueckzahlungen,
    ausschuettungen,
    rueckfluesse,
    multiple: einlagen.isZero() ? null : rueckfluesse.dividedBy(einlagen),
    irr,
    irrGrund: grund,
    ersteZahlung: zahlungen[0]?.datum ?? null,
    letzteZahlung: zahlungen[zahlungen.length - 1]?.datum ?? null,
    ohneDatum,
    anzahl: zahlungen.length,
    cashOnCash,
  };
}


/** IRR und Multiple einschließlich des heutigen Werts der Beteiligung (Anteil am NAV) als Rückfluss am Stichtag. */
export interface RenditeInklNav {
  /** angesetzter Restwert (negativer NAV-Anteil wird wegen beschränkter Haftung mit 0 angesetzt) */
  restwert: Decimal;
  /** NAV-Anteil vor der Untergrenze 0 */
  navAnteil: Decimal;
  stichtag: IsoDatum;
  multiple: Decimal | null;
  irr: Decimal | null;
  irrGrund: IrrGrund | null;
}

export function renditeInklNav(bewegungen: Bewegung[], stichtag: IsoDatum, navAnteil: Decimal): RenditeInklNav {
  const r = rendite(bewegungen, stichtag, 1);
  const restwert = navAnteil.isNegative() ? dezimal(0) : navAnteil;
  const { zahlungen } = zahlungsstrom(bewegungen, stichtag);
  const mitRestwert = restwert.isZero() ? zahlungen : [...zahlungen, { datum: stichtag, betrag: restwert }];
  const { irr, grund } = xirr(mitRestwert);
  return { restwert, navAnteil, stichtag, multiple: r.einlagen.isZero() ? null : r.rueckfluesse.plus(restwert).dividedBy(r.einlagen), irr, irrGrund: grund };
}
