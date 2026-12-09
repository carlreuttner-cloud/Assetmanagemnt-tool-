/**
 * Deckung Zins & Tilgung („Monatsübersicht: Deckung Zins & Tilgung“): Reicht das Geld, das schon da
 * ist, für die nächste Zins- und Tilgungszahlung? Je Gesellschaft genau eine Stufe:
 *
 * - Reicht: Gesellschaftskonto (G) − Fällig (F) ≥ 0.
 * - Übertrag nötig: G − F < 0, aber G + HV verfügbar (H) − F ≥ 0. Vorschlag aus den HV-Konten,
 *   größte verfügbare Stände zuerst (`uebertragsVorschlag`).
 * - Einzahlung nötig: G + H − F < 0 (nach Übertrag aller verfügbaren HV-Guthaben).
 * - Unbekannt: G oder eine fällige Rate fehlt; oder HV-Geld wird gebraucht und die bekannten
 *   HV-Konten reichen nicht, während der Stand eines HV-Kontos fehlt (Teilvorschlag aus den bekannten).
 *
 * Regeln:
 * - Zahltermin = frühestes Monatsende nach dem gewählten Monat, an dem ein Kredit der Gesellschaft eine
 *   Rate zahlt (`zahlungsmonat`, ohne zurückgezahlte Kredite).
 * - Zeitraum „nächste Zahlperiode“: nur monatliche Kredite → bis Ende Folgemonat; mindestens ein
 *   quartalsweiser Kredit → bis zum nächsten Quartalsende (monatliche Raten bis dahin zählen mit);
 *   nur halbjährliche/jährliche Kredite → bis zum Zahltermin. „bis Quartalsende“: immer bis zum
 *   nächsten Quartalsende. Halbjährliche/jährliche Raten nach dem Zeitraum stehen nur als Hinweis da.
 * - Fällig = Zins + planmäßige Tilgung + endfällige Schlusszahlung aller Kredite im Zeitraum, dieselben
 *   Beträge wie „Zins & Tilgung je Quartal“ (`quartalsZahlungen`, Sicht zum gewählten Monatsende).
 * - HV verfügbar je Konto = jüngster belegter Stand bis zum Monatsende − Überweisungen an die
 *   Gesellschaft nach dem Stichtag des Stands bis zum Monatsende (die sind schon im Gesellschaftskonto)
 *   − Mindestbestand, nie unter 0. Überweisungen nach dem Monatsende zählen nicht: Das Geld steckt
 *   dann noch im HV-Stand und nicht im Gesellschaftskonto (nichts doppelt).
 * - Kein Zufluss eingerechnet (keine erwarteten Ausschüttungen, Einnahmen oder laufenden Ausgaben).
 * - Mindestliquidität ändert die Stufe nicht, ergibt nur eine Hinweismarke.
 * - Fehlende Werte bleiben unbekannt (null), nie 0. Reine Funktionen ohne Datenbankzugriff.
 */
import { monatsende, monatsNummer, tageZwischen, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { uebertragsVorschlag, type StandWert, type Uebertrag } from "./gesellschaftskonto";
import type { KreditDaten, ReferenzWert } from "./kredit";
import type { KapitaldienstQuelle, KreditLuecke } from "./liquiditaet";
import { quartalsZahlungen, quartalVonMonat, zahlungsmonat, zurueckgezahlt } from "./quartalszahlungen";
import { SCHWELLEN_DECKUNG } from "./schwellen";

const NULL = dezimal(0);
const summe = (liste: Decimal[]) => liste.reduce((s, x) => s.plus(x), NULL);

export type ZeitraumWahl = "periode" | "quartal";
type Zahlweise = KreditDaten["zahlweise"];

/** Wie weit nach dem Monatsende nach dem nächsten Zahltermin gesucht wird (Monate). */
const SUCHE_MONATE = 12;

/** Erstes Quartalsende-Monat nach dem Monat `m`. */
export const naechstesQuartalsende = (m: number) => (m % 3 === 2 ? m + 3 : m + 2 - (m % 3));

/** Ob der Kredit im Monat eine Rate zahlt (Zahlweise, Laufzeit, nicht schon zurückgezahlt). */
export const zahltIm = (k: KreditDaten, m: number) => zahlungsmonat(k, m) && !zurueckgezahlt(k, m);

// ---------------------------------------------------------------------------
// Zeitraum

export interface DeckungsZeitraum {
  monat: number;
  ende: IsoDatum;
  /** frühester Zahltermin nach dem Monatsende; null = kein Kredit zahlt in den nächsten 12 Monaten */
  zahltermin: number | null;
  bisMonat: number;
  /** Zahlweise, die den Zeitraum bestimmt (monatlich, Quartal, bei nur halbjährlich/jährlich deren Termin) */
  periode: Zahlweise | null;
  /** Zeitraum bis Quartalsende gewählt (Umschalter) */
  bisQuartalsende: boolean;
}

export function deckungsZeitraum(kredite: KreditDaten[], monat: number, wahl: ZeitraumWahl = "periode"): DeckungsZeitraum {
  let zahltermin: number | null = null;
  const aktiv = new Set<Zahlweise>();
  const amTermin = new Set<Zahlweise>();
  for (let n = monat + 1; n <= monat + SUCHE_MONATE; n++) {
    for (const k of kredite) {
      if (!zahltIm(k, n)) continue;
      aktiv.add(k.zahlweise);
      if (zahltermin === null) zahltermin = n;
      if (n === zahltermin) amTermin.add(k.zahlweise);
    }
  }
  const qEnde = naechstesQuartalsende(monat);
  const basis = { monat, ende: monatsende(monat), zahltermin };
  if (wahl === "quartal") return { ...basis, bisMonat: Math.max(qEnde, zahltermin ?? qEnde), periode: aktiv.has("QUARTALSWEISE") ? "QUARTALSWEISE" : null, bisQuartalsende: true };
  if (zahltermin === null) return { ...basis, bisMonat: monat + 1, periode: null, bisQuartalsende: false };
  if (aktiv.has("QUARTALSWEISE")) return { ...basis, bisMonat: Math.max(qEnde, zahltermin), periode: "QUARTALSWEISE", bisQuartalsende: false };
  if (aktiv.has("MONATLICH")) return { ...basis, bisMonat: Math.max(monat + 1, zahltermin), periode: "MONATLICH", bisQuartalsende: false };
  return { ...basis, bisMonat: zahltermin, periode: amTermin.has("HALBJAEHRLICH") ? "HALBJAEHRLICH" : "JAEHRLICH", bisQuartalsende: false };
}

// ---------------------------------------------------------------------------
// Fällige Raten

export interface DeckungRate {
  monat: IsoDatum;
  zins: Decimal;
  tilgung: Decimal;
  schlusszahlung: Decimal;
  quelle?: KapitaldienstQuelle;
  /** nach Ende der Zinsbindung mit bisherigem Zinssatz gerechnet */
  annahme: boolean;
}

export interface DeckungKredit {
  kreditId: string;
  bezeichnung: string;
  zahlweise: Zahlweise;
  raten: DeckungRate[];
  zins: Decimal;
  tilgung: Decimal;
  schlusszahlung: Decimal;
  summe: Decimal;
  /** fällige Monate ohne Planwert (Restschuld oder Zinssatz fehlt) */
  fehlt: IsoDatum[];
  grund: KreditLuecke["grund"] | null;
}

export interface SpaetereRate {
  kreditId: string;
  bezeichnung: string;
  zahlweise: Zahlweise;
  monat: IsoDatum;
  /** null = unbekannt (Planangabe fehlt) */
  betrag: Decimal | null;
}

/** Raten je Kredit im Zeitraum (Sicht zum Monatsende) und Hinweise auf spätere Halbjahres-/Jahresraten. */
export function faelligeRaten(kredite: KreditDaten[], referenzwerte: ReferenzWert[], z: DeckungsZeitraum): { kredite: DeckungKredit[]; spaeter: SpaetereRate[] } {
  const heute = monatsende(z.monat);
  const liste: DeckungKredit[] = [];
  const spaeter: SpaetereRate[] = [];
  for (const k of kredite) {
    const raten: DeckungRate[] = [];
    const fehlt: IsoDatum[] = [];
    let grund: KreditLuecke["grund"] | null = null;
    // ab dem Quartal des gewählten Monats rechnen: nur so sieht quartalsZahlungen die Ist-Buchung des
    // Monatsendes selbst und schreibt die Restschuld ab dem richtigen Monat fort (wie „Zins & Tilgung je Quartal“)
    for (const q of quartalsZahlungen(k, referenzwerte, heute, quartalVonMonat(z.monat), quartalVonMonat(z.bisMonat))) {
      for (const r of q.monate) {
        const m = monatsNummer(r.monat);
        if (m <= z.monat || m > z.bisMonat) continue;
        if (r.zins.isZero() && r.tilgung.isZero() && r.schlusszahlung.isZero()) continue;
        raten.push({ monat: r.monat, zins: r.zins, tilgung: r.tilgung, schlusszahlung: r.schlusszahlung, quelle: r.quelle, annahme: !!r.nachZinsbindung });
      }
      for (const f of [...q.fehlendePlan, ...q.fehlendeIst]) {
        const m = monatsNummer(f);
        if (m > z.monat && m <= z.bisMonat) {
          fehlt.push(f);
          grund = q.planLuecke ?? grund;
        }
      }
    }
    if (raten.length > 0 || fehlt.length > 0) {
      const zins = summe(raten.map((r) => r.zins));
      const tilgung = summe(raten.map((r) => r.tilgung));
      const schluss = summe(raten.map((r) => r.schlusszahlung));
      liste.push({ kreditId: k.id, bezeichnung: k.bezeichnung, zahlweise: k.zahlweise, raten, zins, tilgung, schlusszahlung: schluss, summe: zins.plus(tilgung).plus(schluss), fehlt, grund });
    } else if (k.zahlweise === "HALBJAEHRLICH" || k.zahlweise === "JAEHRLICH") {
      // nächste Rate nach dem Zeitraum: nur Hinweis
      for (let n = z.bisMonat + 1; n <= z.bisMonat + SUCHE_MONATE; n++) {
        if (!zahltIm(k, n)) continue;
        const r = quartalsZahlungen(k, referenzwerte, heute, quartalVonMonat(z.monat), quartalVonMonat(n))
          .flatMap((q) => q.monate)
          .find((x) => monatsNummer(x.monat) === n);
        spaeter.push({ kreditId: k.id, bezeichnung: k.bezeichnung, zahlweise: k.zahlweise, monat: monatsende(n), betrag: r ? r.zins.plus(r.tilgung).plus(r.schlusszahlung) : null });
        break;
      }
    }
  }
  return { kredite: liste, spaeter };
}

// ---------------------------------------------------------------------------
// HV verfügbar

export interface HvKontoEingabe {
  hvKontoId: string;
  hausId: string;
  haus: string;
  /** jüngster belegter Stand bis zum Monatsende; null = keiner */
  stand: { betrag: Decimal; stichtag: IsoDatum; quelle: string; kautionen?: Decimal | null } | null;
  veraltet: boolean;
  /**
   * Mindestbestand, den die Hausverwaltung auf dem Konto behält. Leer = „nicht festgelegt“: dann zählt
   * der ganze Stand als verfügbar. Das ist bewusst keine Datenlücke („unbekannt“), sondern eine
   * Entscheidung des Eigentümers (Absprache mit der HV), die noch nicht getroffen wurde; die Zeile
   * zeigt dafür eine eigene Marke mit Link zum Nachtragen.
   */
  mindestbestand: Decimal | null;
  /** Überweisungen dieses Kontos an die Gesellschaft (Datum, Betrag) */
  ueberweisungen: Array<{ datum: IsoDatum; betrag: Decimal }>;
}

export interface HvVerfuegbar extends HvKontoEingabe {
  /** Überweisungen nach dem Stichtag des Stands bis zum Monatsende (schon im Gesellschaftskonto) */
  schonUeberwiesen: Decimal;
  /** null = Stand fehlt */
  verfuegbar: Decimal | null;
}

export function hvVerfuegbar(konten: HvKontoEingabe[], ende: IsoDatum): HvVerfuegbar[] {
  return konten.map((k) => {
    if (!k.stand) return { ...k, schonUeberwiesen: NULL, verfuegbar: null };
    const schon = summe(k.ueberweisungen.filter((u) => u.datum > k.stand!.stichtag && u.datum <= ende).map((u) => u.betrag));
    const rest = k.stand.betrag.minus(schon).minus(k.mindestbestand ?? NULL);
    return { ...k, schonUeberwiesen: schon, verfuegbar: rest.isNegative() ? NULL : rest };
  });
}

// ---------------------------------------------------------------------------
// Ergebnis

export type DeckungStufe = "reicht" | "uebertrag" | "einzahlung" | "unbekannt" | "keineRate";

export type DeckungErgebnis =
  | { stufe: "reicht"; puffer: Decimal }
  | { stufe: "uebertrag"; fehlbetrag: Decimal; uebertraege: Uebertrag[]; pufferNach: Decimal }
  | { stufe: "einzahlung"; betrag: Decimal; uebertraege: Uebertrag[]; hvSumme: Decimal }
  | { stufe: "unbekannt"; konto: boolean; raten: string[]; hv: string[]; fehlbetrag: Decimal | null; uebertraege: Uebertrag[] }
  | { stufe: "keineRate" };

export interface Deckung {
  zeitraum: DeckungsZeitraum;
  kredite: DeckungKredit[];
  spaeter: SpaetereRate[];
  zins: Decimal;
  tilgung: Decimal;
  schlusszahlung: Decimal;
  /** Fällig F; null = mindestens eine Rate unbekannt */
  faellig: Decimal | null;
  konto: StandWert | null;
  /** G − F */
  ueberdeckung: Decimal | null;
  hv: HvVerfuegbar[];
  /** Summe der bekannten verfügbaren HV-Guthaben */
  hvSumme: Decimal;
  /** Häuser ohne HV-Stand */
  hvFehlt: string[];
  /** G + H − F (H nur bekannte Konten) */
  ueberdeckungMitHv: Decimal | null;
  ergebnis: DeckungErgebnis;
  mindestliquiditaet: Decimal | null;
  /** Puffer (bzw. Puffer nach Übertrag) unter der Mindestliquidität */
  unterMindest: boolean;
  /** Häuser, deren HV-Konto keinen Mindestbestand hat */
  ohneMindestbestand: string[];
  /** HV-Stände älter als ALT_GRENZE_TAGE */
  veraltet: string[];
}

export function rechneDeckung(e: {
  monat: number;
  wahl?: ZeitraumWahl;
  kredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  konto: StandWert | null;
  hvKonten: HvKontoEingabe[];
  mindestliquiditaet: Decimal | null;
}): Deckung {
  const zeitraum = deckungsZeitraum(e.kredite, e.monat, e.wahl);
  const { kredite, spaeter } = faelligeRaten(e.kredite, e.referenzwerte, zeitraum);
  const zins = summe(kredite.map((k) => k.zins)).toDecimalPlaces(2);
  const tilgung = summe(kredite.map((k) => k.tilgung)).toDecimalPlaces(2);
  const schlusszahlung = summe(kredite.map((k) => k.schlusszahlung)).toDecimalPlaces(2);
  const fehlendeRaten = kredite.filter((k) => k.fehlt.length > 0).map((k) => k.bezeichnung);
  const faellig = fehlendeRaten.length ? null : zins.plus(tilgung).plus(schlusszahlung);
  const hv = hvVerfuegbar(e.hvKonten, zeitraum.ende);
  const bekannt = hv.filter((k) => k.verfuegbar !== null);
  const hvSumme = summe(bekannt.map((k) => k.verfuegbar!));
  const hvFehlt = hv.filter((k) => k.verfuegbar === null).map((k) => k.haus);
  const konto = e.konto ? { ...e.konto, betrag: e.konto.betrag.toDecimalPlaces(2) } : null;
  const ueberdeckung = konto && faellig ? konto.betrag.minus(faellig) : null;
  const ueberdeckungMitHv = ueberdeckung ? ueberdeckung.plus(hvSumme) : null;
  const quellen = bekannt.map((k) => ({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, betrag: k.verfuegbar, stichtag: k.stand!.stichtag, veraltet: k.veraltet }));

  let ergebnis: DeckungErgebnis;
  if (kredite.length === 0 && zeitraum.zahltermin === null) ergebnis = { stufe: "keineRate" };
  else if (!konto || !faellig) ergebnis = { stufe: "unbekannt", konto: !konto, raten: fehlendeRaten, hv: [], fehlbetrag: null, uebertraege: [] };
  else if (!ueberdeckung!.isNegative()) ergebnis = { stufe: "reicht", puffer: ueberdeckung! };
  else {
    const fehlbetrag = ueberdeckung!.negated();
    const v = uebertragsVorschlag(fehlbetrag, quellen);
    if (!ueberdeckungMitHv!.isNegative()) ergebnis = { stufe: "uebertrag", fehlbetrag, uebertraege: v.uebertraege, pufferNach: ueberdeckungMitHv! };
    else if (hvFehlt.length > 0) ergebnis = { stufe: "unbekannt", konto: false, raten: [], hv: hvFehlt, fehlbetrag, uebertraege: v.uebertraege };
    else ergebnis = { stufe: "einzahlung", betrag: ueberdeckungMitHv!.negated(), uebertraege: v.uebertraege, hvSumme };
  }
  const puffer = ergebnis.stufe === "reicht" ? ergebnis.puffer : ergebnis.stufe === "uebertrag" ? ergebnis.pufferNach : null;
  return {
    zeitraum,
    kredite,
    spaeter,
    zins,
    tilgung,
    schlusszahlung,
    faellig,
    konto,
    ueberdeckung,
    hv,
    hvSumme,
    hvFehlt,
    ueberdeckungMitHv,
    ergebnis,
    mindestliquiditaet: e.mindestliquiditaet,
    unterMindest: !!(puffer && e.mindestliquiditaet && puffer.lessThan(e.mindestliquiditaet)),
    ohneMindestbestand: hv.filter((k) => k.mindestbestand === null).map((k) => k.haus),
    veraltet: hv.filter((k) => k.veraltet).map((k) => k.haus),
  };
}

// ---------------------------------------------------------------------------
// Sortierung, Kacheln, Warnung

const RANG: Record<DeckungStufe, number> = { einzahlung: 0, uebertrag: 1, unbekannt: 2, reicht: 3, keineRate: 4 };

/** Sortierung der Liste: Einzahlung (größte zuerst), Übertrag (größter zuerst), unbekannt, reicht (kleinster Puffer zuerst), ohne Rate. */
export function vergleicheDeckung(a: Deckung, b: Deckung): number {
  const r = RANG[a.ergebnis.stufe] - RANG[b.ergebnis.stufe];
  if (r !== 0) return r;
  const wert = (d: Deckung) => (d.ergebnis.stufe === "einzahlung" ? d.ergebnis.betrag.negated() : d.ergebnis.stufe === "uebertrag" ? d.ergebnis.fehlbetrag.negated() : d.ergebnis.stufe === "reicht" ? d.ergebnis.puffer : NULL);
  return wert(a).comparedTo(wert(b));
}

/** Sortwert für die Spalte „Ergebnis“ (kleiner = dringender). */
export function deckungSortwert(d: Deckung): string {
  const e = d.ergebnis;
  const betrag = e.stufe === "einzahlung" ? e.betrag.negated() : e.stufe === "uebertrag" ? e.fehlbetrag.negated() : e.stufe === "reicht" ? e.puffer : NULL;
  return dezimal(RANG[e.stufe]).times(1e12).plus(betrag).toFixed(2);
}

export type DeckungWarnung = { stufe: "hoch" | "mittel"; zahltermin: IsoDatum; betrag: Decimal; art: "einzahlung" | "uebertrag" };

/**
 * Warnung „Einzahlung nötig“: hoch bei Stufe Einzahlung; mittel bei Übertrag nötig, wenn bis zum
 * Zahltermin weniger als `SCHWELLEN_DECKUNG.uebertragTage` Tage bleiben (ab `heute`).
 */
export function deckungWarnung(d: Deckung, heute: IsoDatum): DeckungWarnung | null {
  const termin = d.zeitraum.zahltermin === null ? null : monatsende(d.zeitraum.zahltermin);
  if (!termin) return null;
  if (d.ergebnis.stufe === "einzahlung") return { stufe: "hoch", zahltermin: termin, betrag: d.ergebnis.betrag, art: "einzahlung" };
  if (d.ergebnis.stufe === "uebertrag" && tageZwischen(heute, termin) < SCHWELLEN_DECKUNG.uebertragTage) return { stufe: "mittel", zahltermin: termin, betrag: d.ergebnis.fehlbetrag, art: "uebertrag" };
  return null;
}
