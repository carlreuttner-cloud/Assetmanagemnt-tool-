/**
 * Gesellschaftskonto und Monatsende-Übersicht: Kontostand je Monatsende aus Anfangsbestand und
 * Bewegungen, Abgleich mit dem belegten Kontostand, Ausblick bis zum Ende des nächsten Quartals
 * („reicht“ oder „Übertrag nötig“) und Reichweite des Guthabens. Reine Funktionen ohne Datenbankzugriff.
 *
 * Bewegungen des Gesellschaftskontos (nichts wird doppelt erfasst):
 * - Ausschüttungen der Hausverwaltungen (HV-Konten → Gesellschaft),
 * - Zins, Tilgung, Sondertilgung, Gebühren und Auszahlungen der Kredite (Kreditbuchungen = Bankbuchung),
 * - Einlagen, Rückzahlungen und Ausschüttungen der Gesellschafter (Kapitalkonten),
 * - alles Übrige als eigene Bewegung (Steuern, Steuerberater, Asset-Management-Fee, Bankgebühren,
 *   sonstige Rechnungen und Einnahmen).
 *
 * Regeln:
 * - Belegter Stand zum Monatsende = Summe der jüngsten Kontostände je Konto im Monat (Kontoauszug).
 *   Fehlt für ein bekanntes Konto der Stand im Monat, ist der belegte Stand unbekannt.
 * - Berechneter Stand = Stand Vormonatsende (belegt, sonst berechnet) + Zuflüsse − Abflüsse des Monats.
 *   Abweichung = belegt − berechnet; sie wird angezeigt, nie stillschweigend ausgeglichen.
 * - Ausblick: Monate nach dem gewählten Monatsende bis zum Ende des folgenden Quartals.
 *   Erwartete HV-Ausschüttung = Summe der Ausschüttungen der letzten 12 Monate ÷ 4 je Quartal
 *   (kürzere Historie: ÷ Anzahl Quartale seit der ersten Ausschüttung), gleichmäßig je Monat.
 *   Ausreißer (Abweichung > 30 % vom Median desselben HV-Kontos) zählen mit und werden markiert.
 *   Zins und Tilgung laut Tilgungsplan bzw. Kreditkonditionen (Zahlweise je Kredit), Schlusszahlungen
 *   nicht (Anschlussfinanzierung). Laufende Ausgaben je Art: geplante Positionen der
 *   Liquiditätsplanung im Quartal, sonst Durchschnitt der letzten 12 Monate.
 *   Ergebnis: tiefster erwarteter Monatsendstand ≥ 0 → „reicht“ mit diesem Puffer, sonst
 *   „Übertrag nötig“ in Höhe des Fehlbetrags mit Vorschlag aus den HV-Konten.
 * - Reichweite: gleiche Fortschreibung über 12 Quartale; letztes Quartalsende mit Stand ≥ 0.
 * - Fehlende Werte bleiben unbekannt (null), nie 0.
 */
import { monatsende, monatsNummer, tageZwischen, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import type { KreditDaten, ReferenzWert } from "./kredit";
import type { PlanpositionDaten } from "./liquiditaet";
import { quartalsZahlungen, quartalVonMonat, type QuartalNr } from "./quartalszahlungen";

const NULL = dezimal(0);

// ---------------------------------------------------------------------------
// Bewegungen

export const BEWEGUNGSARTEN = [
  "HV_AUSSCHUETTUNG",
  "EINLAGE",
  "KREDIT_AUSZAHLUNG",
  "SONSTIGE_EINNAHME",
  "ZINS",
  "TILGUNG",
  "SONDERTILGUNG",
  "KREDITGEBUEHR",
  "STEUER",
  "STEUERBERATER",
  "AM_FEE",
  "BANKGEBUEHR",
  "SONSTIGE_AUSGABE",
  "INVESTITION",
  "AUSSCHUETTUNG",
] as const;
export type BewegungsArt = (typeof BEWEGUNGSARTEN)[number];

/** Arten, die selbst erfasst werden (Kontobewegung); alle anderen kommen aus anderen Ansichten. */
export const EIGENE_ARTEN = ["SONSTIGE_EINNAHME", "STEUER", "STEUERBERATER", "AM_FEE", "BANKGEBUEHR", "SONSTIGE_AUSGABE", "INVESTITION"] as const;
export type EigeneArt = (typeof EIGENE_ARTEN)[number];

export const ZUFLUSS_ARTEN: ReadonlySet<BewegungsArt> = new Set<BewegungsArt>(["HV_AUSSCHUETTUNG", "EINLAGE", "KREDIT_AUSZAHLUNG", "SONSTIGE_EINNAHME"]);

/** Laufende Ausgaben: im Ausblick geplant oder als Durchschnitt der letzten 12 Monate fortgeschrieben (einmalige Investitionen nicht). */
export const LAUFENDE_AUSGABEN = ["STEUER", "STEUERBERATER", "AM_FEE", "BANKGEBUEHR", "KREDITGEBUEHR", "SONSTIGE_AUSGABE"] as const;
export type LaufendeAusgabe = (typeof LAUFENDE_AUSGABEN)[number];

export type Herkunft = "hv" | "kredit" | "kapital" | "konto";

export interface Bewegung {
  id: string;
  datum: IsoDatum;
  art: BewegungsArt;
  /** immer positiv; Richtung aus der Art */
  betrag: Decimal;
  text: string;
  quelle: string;
  herkunft: Herkunft;
  /** Haus bzw. Kredit bzw. Gesellschafter, auf den sich die Bewegung bezieht */
  bezugId?: string;
}

export const istZufluss = (art: BewegungsArt) => ZUFLUSS_ARTEN.has(art);
/** Betrag mit Vorzeichen: Zufluss positiv, Abfluss negativ. */
export const mitVorzeichen = (b: Pick<Bewegung, "art" | "betrag">) => (istZufluss(b.art) ? b.betrag : b.betrag.negated());

const summe = (liste: Decimal[]) => liste.reduce((s, x) => s.plus(x), NULL);

// ---------------------------------------------------------------------------
// Belegte Kontostände (Kontoauszug)

export interface Bankstand {
  id: string;
  konto: string;
  stichtag: IsoDatum;
  betrag: Decimal;
  quelle: string;
}

export interface BelegterStand {
  betrag: Decimal;
  /** jüngster Stichtag der Konten */
  stichtag: IsoDatum;
  vonStichtag: IsoDatum;
  quellen: string[];
  staende: Bankstand[];
}

/**
 * Belegter Stand zum Ende des Monats `m`: je Konto der jüngste Stand im Monat. Fehlt einem Konto,
 * das bis dahin schon einen Stand hatte, der Stand im Monat, ist der belegte Stand unbekannt.
 */
export function belegtImMonat(staende: Bankstand[], m: number): { stand: BelegterStand | null; fehlendeKonten: string[] } {
  const ende = monatsende(m);
  const bekannt = new Set(staende.filter((s) => s.stichtag <= ende).map((s) => s.konto));
  const jeKonto = new Map<string, Bankstand>();
  for (const s of staende) {
    if (monatsNummer(s.stichtag) !== m) continue;
    const bisher = jeKonto.get(s.konto);
    if (!bisher || s.stichtag >= bisher.stichtag) jeKonto.set(s.konto, s);
  }
  const fehlendeKonten = [...bekannt].filter((k) => !jeKonto.has(k)).sort((a, b) => a.localeCompare(b, "de"));
  if (jeKonto.size === 0 || fehlendeKonten.length > 0) return { stand: null, fehlendeKonten };
  const liste = [...jeKonto.values()].sort((a, b) => a.konto.localeCompare(b.konto, "de"));
  const tage = liste.map((s) => s.stichtag).sort();
  return {
    stand: { betrag: summe(liste.map((s) => s.betrag)), stichtag: tage.at(-1)!, vonStichtag: tage[0], quellen: [...new Set(liste.map((s) => s.quelle).filter(Boolean))], staende: liste },
    fehlendeKonten,
  };
}

// ---------------------------------------------------------------------------
// Kontoverlauf je Monat

export interface StandWert {
  betrag: Decimal;
  art: "belegt" | "berechnet";
  stichtag: IsoDatum;
}

export interface KontoMonat {
  monat: number;
  ende: IsoDatum;
  /** Stand zum Vormonatsende; null im ersten Monat */
  anfang: StandWert | null;
  bewegungen: Bewegung[];
  jeArt: Map<BewegungsArt, Decimal>;
  zufluesse: Decimal;
  abfluesse: Decimal;
  /** Anfang + Zuflüsse − Abflüsse; null im ersten Monat */
  berechnet: Decimal | null;
  belegt: BelegterStand | null;
  fehlendeKonten: string[];
  /** belegt − berechnet; null, wenn eins von beiden fehlt */
  abweichung: Decimal | null;
  /** belegt, sonst berechnet */
  stand: StandWert | null;
}

export function bewegungenJeArt(bewegungen: Bewegung[]): Map<BewegungsArt, Decimal> {
  const jeArt = new Map<BewegungsArt, Decimal>();
  for (const b of bewegungen) jeArt.set(b.art, (jeArt.get(b.art) ?? NULL).plus(b.betrag));
  return jeArt;
}

/**
 * Kontoverlauf vom ersten Monat mit belegtem Stand bis `bisMonat`. Ohne belegten Stand ist kein
 * Anfangsbestand bekannt: leere Liste.
 */
export function kontoverlauf(staende: Bankstand[], bewegungen: Bewegung[], bisMonat: number): KontoMonat[] {
  const erster = staende.length ? Math.min(...staende.map((s) => monatsNummer(s.stichtag))) : null;
  if (erster === null || erster > bisMonat) return [];
  const jeMonat = new Map<number, Bewegung[]>();
  for (const b of bewegungen) {
    const m = monatsNummer(b.datum);
    if (m >= erster && m <= bisMonat) jeMonat.set(m, [...(jeMonat.get(m) ?? []), b]);
  }
  const monate: KontoMonat[] = [];
  let vorher: StandWert | null = null;
  for (let m = erster; m <= bisMonat; m++) {
    const liste = (jeMonat.get(m) ?? []).sort((a, b) => a.datum.localeCompare(b.datum));
    const zufluesse = summe(liste.filter((b) => istZufluss(b.art)).map((b) => b.betrag));
    const abfluesse = summe(liste.filter((b) => !istZufluss(b.art)).map((b) => b.betrag));
    const { stand: belegt, fehlendeKonten } = belegtImMonat(staende, m);
    // erster Monat: nur der belegte Stand (Anfangsbestand), keine Rechnung
    const berechnet: Decimal | null = m === erster || !vorher ? null : vorher.betrag.plus(zufluesse).minus(abfluesse);
    const stand: StandWert | null = belegt ? { betrag: belegt.betrag, art: "belegt", stichtag: belegt.stichtag } : berechnet ? { betrag: berechnet, art: "berechnet", stichtag: monatsende(m) } : null;
    monate.push({
      monat: m,
      ende: monatsende(m),
      anfang: m === erster ? null : vorher,
      bewegungen: liste,
      jeArt: bewegungenJeArt(liste),
      zufluesse,
      abfluesse,
      berechnet,
      belegt,
      fehlendeKonten,
      abweichung: belegt && berechnet ? belegt.betrag.minus(berechnet) : null,
      stand,
    });
    vorher = stand;
  }
  return monate;
}

/** Abweichungen unter einem Cent gelten als abgeglichen. */
export const abgeglichen = (abweichung: Decimal | null) => abweichung !== null && abweichung.abs().lessThan("0.01");

// ---------------------------------------------------------------------------
// Fehlende Kreditbuchungen (Bankbuchung fehlt, obwohl eine Rate fällig war)

export function fehlendeKreditbuchungen(kredite: KreditDaten[], referenzwerte: ReferenzWert[], heute: IsoDatum, vonMonat: number, bisMonat: number): Array<{ kreditId: string; bezeichnung: string; monat: IsoDatum }> {
  const liste: Array<{ kreditId: string; bezeichnung: string; monat: IsoDatum }> = [];
  for (const k of kredite) {
    for (const q of quartalsZahlungen(k, referenzwerte, heute, quartalVonMonat(vonMonat), quartalVonMonat(bisMonat)))
      for (const f of q.fehlendeIst) if (monatsNummer(f) >= vonMonat && monatsNummer(f) <= bisMonat) liste.push({ kreditId: k.id, bezeichnung: k.bezeichnung, monat: f });
  }
  return liste.sort((a, b) => a.monat.localeCompare(b.monat));
}

// ---------------------------------------------------------------------------
// Ausschüttungen der Hausverwaltung: Durchschnitt je Quartal

/** Abweichung vom Median der Ausschüttungen desselben HV-Kontos, ab der eine Ausschüttung als Ausreißer gilt */
export const AUSREISSER_PROZENT = 30;

export interface HvAusschuettung {
  id: string;
  datum: IsoDatum;
  betrag: Decimal;
  hvKontoId: string;
  haus: string;
  quelle: string;
}

export interface HvZufluss {
  /** Zeitraum: nach `von` bis einschließlich `bis` (12 Monate) */
  von: IsoDatum;
  bis: IsoDatum;
  ausschuettungen: Array<HvAusschuettung & { ausreisser: boolean; median: Decimal | null }>;
  summe: Decimal;
  /** Teiler: 4 Quartale, bei kürzerer Historie die Quartale seit der ersten Ausschüttung */
  quartale: number;
  kurz: boolean;
  ersteAusschuettung: IsoDatum | null;
  /** null = keine Ausschüttung erfasst */
  jeQuartal: Decimal | null;
}

const median = (werte: Decimal[]): Decimal | null => {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a.comparedTo(b));
  const mitte = Math.floor(s.length / 2);
  return s.length % 2 ? s[mitte] : s[mitte - 1].plus(s[mitte]).dividedBy(2);
};

/** Durchschnittliche HV-Ausschüttung je Quartal aus den 12 Monaten bis zum Ende des Monats `m`. */
export function hvZufluss(liste: HvAusschuettung[], m: number): HvZufluss {
  const bis = monatsende(m);
  const von = monatsende(m - 12);
  const bisher = liste.filter((a) => a.datum <= bis);
  const erste = bisher.map((a) => a.datum).sort()[0] ?? null;
  const darin = bisher.filter((a) => a.datum > von).sort((a, b) => a.datum.localeCompare(b.datum));
  const jeKonto = new Map<string, Decimal[]>();
  for (const a of darin) jeKonto.set(a.hvKontoId, [...(jeKonto.get(a.hvKontoId) ?? []), a.betrag]);
  const ausschuettungen = darin.map((a) => {
    const werte = jeKonto.get(a.hvKontoId)!;
    const med = werte.length >= 3 ? median(werte) : null;
    return { ...a, median: med, ausreisser: !!med && med.greaterThan(0) && a.betrag.minus(med).abs().dividedBy(med).times(100).greaterThan(AUSREISSER_PROZENT) };
  });
  const s = summe(darin.map((a) => a.betrag));
  const quartale = erste ? Math.max(1, Math.min(4, quartalVonMonat(m) - quartalVonMonat(monatsNummer(erste)) + 1)) : 4;
  return {
    von,
    bis,
    ausschuettungen,
    summe: s,
    quartale,
    kurz: quartale < 4,
    ersteAusschuettung: erste,
    jeQuartal: darin.length ? s.dividedBy(quartale).toDecimalPlaces(2) : null,
  };
}

// ---------------------------------------------------------------------------
// Durchschnitt der laufenden Ausgaben je Art

export interface ArtDurchschnitt {
  art: LaufendeAusgabe;
  summe: Decimal;
  /** Anzahl Monate der Grundlage (12, bei kürzerer Kontohistorie weniger) */
  monate: number;
  jeMonat: Decimal;
}

/** Durchschnitt je Monat der letzten 12 Monate bis Ende Monat `m`; `abMonat` = erster Monat mit Kontohistorie. */
export function durchschnittJeArt(bewegungen: Bewegung[], m: number, abMonat: number): ArtDurchschnitt[] {
  const monate = Math.max(1, Math.min(12, m - abMonat + 1));
  const von = m - monate + 1;
  return LAUFENDE_AUSGABEN.map((art) => {
    const s = summe(bewegungen.filter((b) => b.art === art && monatsNummer(b.datum) >= von && monatsNummer(b.datum) <= m).map((b) => b.betrag));
    return { art, summe: s, monate, jeMonat: s.dividedBy(monate) };
  });
}

// ---------------------------------------------------------------------------
// Fortschreibung (Ausblick und Reichweite)

export interface PlanDaten extends PlanpositionDaten {
  /** Art der Ausgabe (nur Art AUSGABE); null = sonstige Ausgabe */
  kontoArt?: EigeneArt | null;
}

/** Art der Fortschreibung, zu der eine Planposition zählt. */
export function planArt(p: PlanDaten): BewegungsArt {
  if (p.art === "AUSSCHUETTUNG") return "AUSSCHUETTUNG";
  if (p.art === "EINNAHME") return "SONSTIGE_EINNAHME";
  return p.kontoArt && p.kontoArt !== "SONSTIGE_EINNAHME" ? p.kontoArt : "SONSTIGE_AUSGABE";
}

export interface ArtWert {
  betrag: Decimal;
  herkunft: "plan" | "durchschnitt";
  positionen: string[];
}

export interface ProjektionMonat {
  monat: number;
  ende: IsoDatum;
  hv: Decimal;
  zins: Decimal;
  tilgung: Decimal;
  /** laufende Ausgaben je Art und geplante Ausschüttungen an Gesellschafter */
  ausgaben: Map<BewegungsArt, ArtWert>;
  einnahmen: Decimal;
  saldo: Decimal;
  bestand: Decimal;
  /** fällige Rate ohne Planwert (Kapitaldienst unvollständig) */
  luecke: boolean;
  schlusszahlung: Decimal;
  /** Plan nach Ende der Zinsbindung mit bisherigem Zinssatz */
  annahme: boolean;
  jeKredit: Map<string, { zins: Decimal; tilgung: Decimal }>;
}

/**
 * Fortschreibung des Kontostands Monat für Monat ab dem Ende des Monats `startMonat` bis `bisMonat`.
 * `heute` für die Kreditrechnung ist das Ende des Startmonats (Sicht zum gewählten Monatsende).
 */
export function projektion(e: {
  start: Decimal;
  startMonat: number;
  bisMonat: number;
  hvJeQuartal: Decimal;
  kredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  positionen: PlanDaten[];
  durchschnitte: ArtDurchschnitt[];
}): ProjektionMonat[] {
  const heute = monatsende(e.startMonat);
  const vonQ = quartalVonMonat(e.startMonat + 1);
  const bisQ = quartalVonMonat(e.bisMonat);
  // Kapitaldienst je Monat und Kredit (Plan; Ist nur, falls schon gebucht)
  const dienst = new Map<number, { zins: Decimal; tilgung: Decimal; schluss: Decimal; annahme: boolean; jeKredit: Map<string, { zins: Decimal; tilgung: Decimal }> }>();
  const luecken = new Set<number>();
  for (const k of e.kredite) {
    for (const q of quartalsZahlungen(k, e.referenzwerte, heute, vonQ, bisQ)) {
      for (const z of q.monate) {
        const m = monatsNummer(z.monat);
        if (m <= e.startMonat || m > e.bisMonat) continue;
        const d = dienst.get(m) ?? { zins: NULL, tilgung: NULL, schluss: NULL, annahme: false, jeKredit: new Map() };
        d.zins = d.zins.plus(z.zins);
        d.tilgung = d.tilgung.plus(z.tilgung);
        d.schluss = d.schluss.plus(z.schlusszahlung);
        d.annahme ||= !!z.nachZinsbindung;
        const j = d.jeKredit.get(k.id) ?? { zins: NULL, tilgung: NULL };
        d.jeKredit.set(k.id, { zins: j.zins.plus(z.zins), tilgung: j.tilgung.plus(z.tilgung) });
        dienst.set(m, d);
      }
      for (const f of [...q.fehlendePlan, ...q.fehlendeIst]) if (monatsNummer(f) > e.startMonat && monatsNummer(f) <= e.bisMonat) luecken.add(monatsNummer(f));
    }
  }
  // Planpositionen je Art und Quartal
  const plan = new Map<string, PlanDaten[]>();
  for (const p of e.positionen) {
    const schluessel = `${planArt(p)}|${quartalVonMonat(monatsNummer(p.monat))}`;
    plan.set(schluessel, [...(plan.get(schluessel) ?? []), p]);
  }
  const schnitt = new Map(e.durchschnitte.map((d) => [d.art, d.jeMonat]));
  const hvMonat = e.hvJeQuartal.dividedBy(3);

  const monate: ProjektionMonat[] = [];
  let bestand = e.start;
  for (let m = e.startMonat + 1; m <= e.bisMonat; m++) {
    const q = quartalVonMonat(m);
    const ausgaben = new Map<BewegungsArt, ArtWert>();
    for (const art of [...LAUFENDE_AUSGABEN, "INVESTITION", "AUSSCHUETTUNG"] as const) {
      const geplant = plan.get(`${art}|${q}`);
      if (geplant) {
        const imMonat = geplant.filter((p) => monatsNummer(p.monat) === m);
        if (imMonat.length) ausgaben.set(art, { betrag: summe(imMonat.map((p) => p.betrag)), herkunft: "plan", positionen: imMonat.map((p) => p.bezeichnung) });
      } else if (art !== "AUSSCHUETTUNG" && art !== "INVESTITION") {
        const w = schnitt.get(art);
        if (w && !w.isZero()) ausgaben.set(art, { betrag: w, herkunft: "durchschnitt", positionen: [] });
      }
    }
    const einnahmen = summe((plan.get(`SONSTIGE_EINNAHME|${q}`) ?? []).filter((p) => monatsNummer(p.monat) === m).map((p) => p.betrag));
    const d = dienst.get(m);
    const zins = d?.zins ?? NULL;
    const tilgung = d?.tilgung ?? NULL;
    const saldo = hvMonat.plus(einnahmen).minus(zins).minus(tilgung).minus(summe([...ausgaben.values()].map((a) => a.betrag)));
    bestand = bestand.plus(saldo);
    monate.push({
      monat: m,
      ende: monatsende(m),
      hv: hvMonat,
      zins,
      tilgung,
      ausgaben,
      einnahmen,
      saldo,
      bestand,
      luecke: luecken.has(m),
      schlusszahlung: d?.schluss ?? NULL,
      annahme: d?.annahme ?? false,
      jeKredit: d?.jeKredit ?? new Map(),
    });
  }
  return monate;
}

// ---------------------------------------------------------------------------
// Übertrag aus HV-Konten

export interface HvKontoQuelle {
  hvKontoId: string;
  hausId: string;
  haus: string;
  /** null = kein Stand bekannt */
  betrag: Decimal | null;
  stichtag: IsoDatum | null;
  veraltet: boolean;
}

export interface Uebertrag {
  hvKontoId: string;
  hausId: string;
  haus: string;
  betrag: Decimal;
  /** Stand des HV-Kontos vor dem Übertrag */
  stand: Decimal;
  stichtag: IsoDatum | null;
}

/**
 * Vorschlag für Überträge von HV-Konten: Deckt ein Konto den Fehlbetrag allein, das mit dem
 * größten Stand; sonst nacheinander die größten Stände. Konten ohne Stand oder mit Stand ≤ 0
 * werden nicht vorgeschlagen.
 */
export function uebertragsVorschlag(fehlbetrag: Decimal, konten: HvKontoQuelle[]): { uebertraege: Uebertrag[]; rest: Decimal } {
  const verfuegbar = konten.filter((k) => k.betrag && k.betrag.greaterThan(0)).sort((a, b) => b.betrag!.comparedTo(a.betrag!));
  const uebertraege: Uebertrag[] = [];
  let rest = fehlbetrag;
  for (const k of verfuegbar) {
    if (!rest.greaterThan(0)) break;
    const betrag = k.betrag!.lessThan(rest) ? k.betrag! : rest;
    uebertraege.push({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, betrag, stand: k.betrag!, stichtag: k.stichtag });
    rest = rest.minus(betrag);
  }
  return { uebertraege, rest: rest.greaterThan(0) ? rest : NULL };
}

// ---------------------------------------------------------------------------
// Ausblick bis zum Ende des nächsten Quartals

/** Ausblick: Monate nach dem Monatsende `m` bis zum Ende des folgenden Quartals. */
export const ausblickZeitraum = (m: number) => ({ vonMonat: m + 1, bisMonat: (quartalVonMonat(m) + 1) * 3 + 2, quartal: quartalVonMonat(m) + 1 });

export type AusblickErgebnis =
  | { art: "reicht"; puffer: Decimal }
  | { art: "uebertrag"; fehlbetrag: Decimal; uebertraege: Uebertrag[]; rest: Decimal }
  | { art: "unbekannt"; grund: "kontostand" | "zufluss" };

export interface Ausblick {
  vonMonat: number;
  bisMonat: number;
  quartal: QuartalNr;
  hv: Decimal | null;
  zins: Decimal;
  tilgung: Decimal;
  /** Summe laufende Ausgaben und geplante Ausschüttungen je Art */
  ausgaben: Map<BewegungsArt, ArtWert>;
  ausgabenSumme: Decimal;
  einnahmen: Decimal;
  /** erwarteter Stand am Quartalsende */
  ende: Decimal | null;
  tiefster: { betrag: Decimal; ende: IsoDatum } | null;
  unvollstaendig: boolean;
  schlusszahlung: Decimal;
  annahme: boolean;
  jeKredit: Map<string, { zins: Decimal; tilgung: Decimal }>;
  monate: ProjektionMonat[];
  ergebnis: AusblickErgebnis;
}

export const REICHWEITE_QUARTALE = 12;
/** Hinweis in der Arbeitsliste, wenn das Guthaben weniger Quartale reicht */
export const REICHWEITE_HINWEIS_QUARTALE = 4;

export type ReichweiteStatus =
  | { art: "unbekannt"; grund: "kontostand" | "zufluss" }
  | { art: "reicht"; bis: QuartalNr }
  /** bis = letztes Quartal mit Stand ≥ 0; null = reicht schon zum ersten Quartalsende nicht */
  | { art: "endet"; bis: QuartalNr | null; ersteLuecke: QuartalNr; quartaleBisLuecke: number; fehlbetragJeQuartal: Decimal | null };

export interface ReichweiteQuartal {
  quartal: QuartalNr;
  hv: Decimal;
  kapitaldienst: Decimal;
  ausgaben: Decimal;
  einnahmen: Decimal;
  saldo: Decimal;
  bestand: Decimal;
  reicht: boolean;
  luecke: boolean;
  schlusszahlung: Decimal;
}

export interface Monatsende {
  monat: number;
  start: StandWert | null;
  zufluss: HvZufluss;
  /** im Modell verwendete HV-Ausschüttung je Quartal (Annahme der Gesellschaft oder Durchschnitt) */
  hvJeQuartal: Decimal | null;
  hvQuelle: "annahme" | "durchschnitt" | null;
  durchschnitte: ArtDurchschnitt[];
  ausblick: Ausblick | null;
  quartale: ReichweiteQuartal[];
  reichweite: ReichweiteStatus;
}

/**
 * Ausblick und Reichweite zum Ende des Monats `m`. `start` = Stand des Gesellschaftskontos zum
 * Monatsende (belegt oder berechnet).
 */
export function monatsendeAusblick(e: {
  monat: number;
  start: StandWert | null;
  ausschuettungen: HvAusschuettung[];
  zuflussAnnahme: Decimal | null;
  bewegungen: Bewegung[];
  kontoAbMonat: number | null;
  kredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  positionen: PlanDaten[];
  hvKonten: HvKontoQuelle[];
  quartale?: number;
}): Monatsende {
  const zufluss = hvZufluss(e.ausschuettungen, e.monat);
  const hvJeQuartal = e.zuflussAnnahme ?? zufluss.jeQuartal;
  const hvQuelle = e.zuflussAnnahme ? ("annahme" as const) : zufluss.jeQuartal ? ("durchschnitt" as const) : null;
  const durchschnitte = durchschnittJeArt(e.bewegungen, e.monat, e.kontoAbMonat ?? e.monat - 11);
  const basis = { monat: e.monat, start: e.start, zufluss, hvJeQuartal, hvQuelle, durchschnitte };
  const grund = !e.start ? ("kontostand" as const) : !hvJeQuartal ? ("zufluss" as const) : null;
  if (grund) return { ...basis, ausblick: null, quartale: [], reichweite: { art: "unbekannt", grund } };

  const jetzt = quartalVonMonat(e.monat);
  const letztesQ = jetzt + (e.quartale ?? REICHWEITE_QUARTALE);
  const monate = projektion({
    start: e.start!.betrag,
    startMonat: e.monat,
    bisMonat: letztesQ * 3 + 2,
    hvJeQuartal: hvJeQuartal!,
    kredite: e.kredite,
    referenzwerte: e.referenzwerte,
    positionen: e.positionen,
    durchschnitte,
  });

  // Ausblick bis zum Ende des nächsten Quartals
  const z = ausblickZeitraum(e.monat);
  const fenster = monate.filter((x) => x.monat >= z.vonMonat && x.monat <= z.bisMonat);
  const ausgaben = new Map<BewegungsArt, ArtWert>();
  const jeKredit = new Map<string, { zins: Decimal; tilgung: Decimal }>();
  for (const x of fenster) {
    for (const [art, w] of x.ausgaben) {
      const a = ausgaben.get(art);
      ausgaben.set(art, a ? { betrag: a.betrag.plus(w.betrag), herkunft: a.herkunft === "plan" || w.herkunft === "plan" ? "plan" : "durchschnitt", positionen: [...a.positionen, ...w.positionen] } : { ...w });
    }
    for (const [id, w] of x.jeKredit) {
      const a = jeKredit.get(id) ?? { zins: NULL, tilgung: NULL };
      jeKredit.set(id, { zins: a.zins.plus(w.zins), tilgung: a.tilgung.plus(w.tilgung) });
    }
  }
  const tiefsterMonat = fenster.reduce<ProjektionMonat | null>((t, x) => (!t || x.bestand.lessThan(t.bestand) ? x : t), null);
  const tiefster = tiefsterMonat ? { betrag: tiefsterMonat.bestand.toDecimalPlaces(2), ende: tiefsterMonat.ende } : null;
  let ergebnis: AusblickErgebnis;
  if (!tiefster || !tiefster.betrag.isNegative()) ergebnis = { art: "reicht", puffer: tiefster?.betrag ?? e.start!.betrag };
  else {
    const fehlbetrag = tiefster.betrag.negated();
    ergebnis = { art: "uebertrag", fehlbetrag, ...uebertragsVorschlag(fehlbetrag, e.hvKonten) };
  }
  const ausblick: Ausblick = {
    vonMonat: z.vonMonat,
    bisMonat: z.bisMonat,
    quartal: z.quartal,
    hv: summe(fenster.map((x) => x.hv)).toDecimalPlaces(2),
    zins: summe(fenster.map((x) => x.zins)),
    tilgung: summe(fenster.map((x) => x.tilgung)),
    ausgaben: new Map([...ausgaben].map(([k, w]) => [k, { ...w, betrag: w.betrag.toDecimalPlaces(2) }])),
    ausgabenSumme: summe([...ausgaben.values()].map((w) => w.betrag)).toDecimalPlaces(2),
    einnahmen: summe(fenster.map((x) => x.einnahmen)),
    ende: fenster.at(-1)?.bestand.toDecimalPlaces(2) ?? null,
    tiefster,
    unvollstaendig: fenster.some((x) => x.luecke),
    schlusszahlung: summe(fenster.map((x) => x.schlusszahlung)),
    annahme: fenster.some((x) => x.annahme),
    jeKredit,
    monate: fenster,
    ergebnis,
  };

  // Reichweite: Quartalsenden ab dem nächsten (das laufende Quartal zählt mit seinen restlichen Monaten)
  const quartale: ReichweiteQuartal[] = [];
  for (let q = jetzt; q <= letztesQ; q++) {
    const im = monate.filter((x) => quartalVonMonat(x.monat) === q);
    if (im.length === 0) continue;
    const ausgabenQ = summe(im.flatMap((x) => [...x.ausgaben.values()].map((w) => w.betrag)));
    quartale.push({
      quartal: q,
      hv: summe(im.map((x) => x.hv)).toDecimalPlaces(2),
      kapitaldienst: summe(im.map((x) => x.zins.plus(x.tilgung))),
      ausgaben: ausgabenQ.toDecimalPlaces(2),
      einnahmen: summe(im.map((x) => x.einnahmen)),
      saldo: summe(im.map((x) => x.saldo)).toDecimalPlaces(2),
      bestand: im.at(-1)!.bestand.toDecimalPlaces(2),
      reicht: !im.at(-1)!.bestand.isNegative(),
      luecke: im.some((x) => x.luecke),
      schlusszahlung: summe(im.map((x) => x.schlusszahlung)),
    });
  }
  const idx = quartale.findIndex((q) => !q.reicht);
  let reichweite: ReichweiteStatus;
  if (idx === -1) reichweite = { art: "reicht", bis: quartale.at(-1)?.quartal ?? jetzt };
  else {
    const danach = quartale.slice(idx);
    const mittel = summe(danach.map((q) => q.saldo)).dividedBy(danach.length);
    reichweite = {
      art: "endet",
      bis: idx === 0 ? null : quartale[idx - 1].quartal,
      ersteLuecke: quartale[idx].quartal,
      quartaleBisLuecke: idx,
      fehlbetragJeQuartal: mittel.isNegative() ? mittel.negated().toDecimalPlaces(2) : null,
    };
  }
  return { ...basis, ausblick, quartale, reichweite };
}

/** Sortierwert „kritisch zuerst“: Quartale bis zur Lücke; reicht = 999; unbekannt = null. */
export function reichweiteSortwert(s: ReichweiteStatus): number | null {
  if (s.art === "unbekannt") return null;
  if (s.art === "reicht") return 999;
  return s.quartaleBisLuecke;
}

/** Ob ein Stand mehr als `grenze` Tage vor dem Stichtag liegt. */
export const standAlt = (stichtag: IsoDatum, bezug: IsoDatum, grenze: number) => tageZwischen(stichtag, bezug) > grenze;
