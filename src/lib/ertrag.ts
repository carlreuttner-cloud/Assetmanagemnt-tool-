/**
 * Ertrags- und Finanzierungskennzahlen aus den Immobilien-Kursen (NOI, NIY, NOI-Rendite, Debt Yield,
 * Cashflow nach Kapitaldienst, Leverage-Spread, WALT, Mietauslaufprofil). Reine Funktionen.
 *
 * Jede Funktion gibt null („unbekannt“) zurück, wenn eine Ausgangszahl fehlt oder der Nenner 0 ist;
 * fehlende Werte werden nie als 0 gezählt und nie geschätzt.
 */
import { plusMonate, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";
import { istAktiv, type HausDaten } from "./kennzahlen";
import { jahresNettokaltmiete } from "./miete";
import { NUTZUNGSARTEN, type Nutzungsart } from "./nutzungsart";
import { gruppenRisiko, kreditRisiko, type Gewichtet } from "./zinsrisiko";
import type { KreditDaten, ReferenzWert } from "./kredit";

type Wert = Decimal | null;
const NULL = dezimal(0);

/** NOI (Reinertrag, Jahr) = Ist-Jahresnettokaltmiete − nicht umlagefähige Bewirtschaftungskosten. */
export function noi(istJahr: Wert, kosten: Wert): Wert {
  return istJahr === null || kosten === null ? null : istJahr.minus(kosten);
}

const prozent = (zaehler: Wert, nenner: Wert): Wert => (zaehler === null || nenner === null || nenner.isZero() ? null : zaehler.times(100).dividedBy(nenner));

/** Nettoanfangsrendite (NIY) = NOI ÷ (Kaufpreis + Kaufnebenkosten) × 100. */
export function nettoanfangsrendite(noiJahr: Wert, kaufpreis: Wert, kaufnebenkosten: Wert): Wert {
  return kaufpreis === null || kaufnebenkosten === null ? null : prozent(noiJahr, kaufpreis.plus(kaufnebenkosten));
}

/** NOI-Rendite auf den Verkehrswert = NOI ÷ Verkehrswert × 100. */
export function noiRendite(noiJahr: Wert, verkehrswert: Wert): Wert {
  return prozent(noiJahr, verkehrswert);
}

/** Debt Yield = Ertrag (NOI oder Ist-JNKM) ÷ Restschuld × 100; ohne Restschuld (≤ 0) unbekannt. */
export function debtYield(ertrag: Wert, restschuld: Wert): Wert {
  return restschuld === null || restschuld.lessThanOrEqualTo(0) ? null : prozent(ertrag, restschuld);
}

/** Cashflow nach Kapitaldienst (Jahr) = NOI − Zinsen − Tilgung. */
export function cashflowNachKapitaldienst(noiJahr: Wert, zinsen: Wert, tilgung: Wert): Wert {
  return noiJahr === null || zinsen === null || tilgung === null ? null : noiJahr.minus(zinsen).minus(tilgung);
}

/** Leverage-Spread in Prozentpunkten = NOI-Rendite auf Verkehrswert − gewichteter Ø-Sollzins. */
export function leverageSpread(noiRenditeProzent: Wert, durchschnittszins: Wert): Wert {
  return noiRenditeProzent === null || durchschnittszins === null ? null : noiRenditeProzent.minus(durchschnittszins);
}

/**
 * Gewichteter Ø-Zins der Kredite (Gewicht: belegte Restschuld heute), wie in „Zinsrisiko“. Für ein
 * Haus zählen die Kredite mit ihrem Anteil am Haus (`anteilFuer`).
 */
export function durchschnittszins(kredite: KreditDaten[], referenzwerte: ReferenzWert[], stichtag: IsoDatum, anteilFuer?: (k: KreditDaten) => Decimal | null): Gewichtet {
  const risiken = kredite.flatMap((k) => {
    const r = kreditRisiko(k, referenzwerte, stichtag, 100);
    if (!r) return [];
    const anteil = anteilFuer ? anteilFuer(k) : dezimal(100);
    if (!anteil) return [];
    return [{ ...r, restschuld: r.restschuld === null ? null : r.restschuld.times(anteil).dividedBy(100) }];
  });
  return gruppenRisiko(risiken).durchschnittszins;
}

/** Anteil eines Kredits an einem Haus in Prozent (null, wenn der Kredit das Haus nicht belastet). */
export const anteilAmHaus = (hausId: string) => (k: KreditDaten) => k.haeuser.find((x) => x.hausId === hausId)?.anteilProzent ?? null;

// ---------------------------------------------------------------------------
// WALT und Mietauslaufprofil
// ---------------------------------------------------------------------------

export const AUSLAUF_STUFEN = ["bis12", "bis24", "bis36", "spaeter", "unbefristet"] as const;
export type AuslaufStufe = (typeof AUSLAUF_STUFEN)[number];

export interface Wale {
  /** Weighted Average Lease Term bis Vertragsende in Jahren; null ohne befristete Verträge */
  walt: Decimal | null;
  /** WALT bis zum Ende inkl. Verlängerungsoptionen; null, wenn keine Option erfasst ist */
  waltOptionen: Decimal | null;
  /** Soll-JNKM aller aktiven Mietverhältnisse (mit bekannter Miete) */
  sollJahr: Decimal;
  /** Soll-JNKM der befristeten Verträge */
  befristetJahr: Decimal;
  /** Anteil unbefristet in Prozent der Soll-JNKM; null ohne Miete */
  anteilUnbefristet: Decimal | null;
  /** Soll-JNKM je Auslaufstufe */
  profil: Record<AuslaufStufe, Decimal>;
  /** Anteil je Stufe in Prozent der Soll-JNKM; null ohne Miete */
  profilProzent: Record<AuslaufStufe, Decimal | null>;
  /** Mietverhältnisse ohne bekannte Miete (Stichtags-Ansicht), nicht gezählt */
  mieteUnbekannt: number;
  /** Anzahl Verträge mit Option */
  mitOption: number;
  vertraege: number;
}

const TAGE_JE_JAHR = dezimal("365.25");
const tage = (von: IsoDatum, bis: IsoDatum) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);

/**
 * WALT und Mietauslaufprofil über die aktiven Mietverhältnisse der Häuser, optional nur einer
 * Nutzungsart. WALT = Σ (Restlaufzeit bis Mietende × Soll-JNKM) ÷ Σ Soll-JNKM der befristeten
 * Verträge. Unbefristete Verträge gehen nicht in den WALT ein, sondern als eigener Anteil.
 */
export function wale(haeuser: Pick<HausDaten, "einheiten">[], stichtag: IsoDatum, art?: Nutzungsart): Wale {
  const profil = Object.fromEntries(AUSLAUF_STUFEN.map((s) => [s, NULL])) as Record<AuslaufStufe, Decimal>;
  let sollJahr = NULL;
  let befristetJahr = NULL;
  let gewichtet = NULL;
  let gewichtetOption = NULL;
  let mitOption = 0;
  let mieteUnbekannt = 0;
  let vertraege = 0;
  const grenze = (monate: number) => plusMonate(stichtag, monate);
  for (const h of haeuser)
    for (const e of h.einheiten) {
      if (art && e.art !== art) continue;
      for (const m of e.mietverhaeltnisse) {
        if (!istAktiv(m, stichtag)) continue;
        if (m.mieteUnbekannt) {
          mieteUnbekannt++;
          continue;
        }
        vertraege++;
        const jahr = jahresNettokaltmiete(m.sollMiete);
        sollJahr = sollJahr.plus(jahr);
        if (m.ende === null) {
          profil.unbefristet = profil.unbefristet.plus(jahr);
          continue;
        }
        befristetJahr = befristetJahr.plus(jahr);
        const rest = dezimal(Math.max(0, tage(stichtag, m.ende))).dividedBy(TAGE_JE_JAHR);
        gewichtet = gewichtet.plus(rest.times(jahr));
        const optionEnde = m.optionEnde && m.optionEnde > m.ende ? m.optionEnde : null;
        if (optionEnde) mitOption++;
        gewichtetOption = gewichtetOption.plus(dezimal(Math.max(0, tage(stichtag, optionEnde ?? m.ende))).dividedBy(TAGE_JE_JAHR).times(jahr));
        const stufe: AuslaufStufe = m.ende <= grenze(12) ? "bis12" : m.ende <= grenze(24) ? "bis24" : m.ende <= grenze(36) ? "bis36" : "spaeter";
        profil[stufe] = profil[stufe].plus(jahr);
      }
    }
  const anteil = (w: Decimal) => (sollJahr.isZero() ? null : w.times(100).dividedBy(sollJahr));
  return {
    walt: befristetJahr.isZero() ? null : gewichtet.dividedBy(befristetJahr),
    waltOptionen: befristetJahr.isZero() || mitOption === 0 ? null : gewichtetOption.dividedBy(befristetJahr),
    sollJahr,
    befristetJahr,
    anteilUnbefristet: anteil(profil.unbefristet),
    profil,
    profilProzent: Object.fromEntries(AUSLAUF_STUFEN.map((s) => [s, anteil(profil[s])])) as Record<AuslaufStufe, Decimal | null>,
    mieteUnbekannt,
    mitOption,
    vertraege,
  };
}

/** WALT je Nutzungsart (Gewerbe, Wohnen, Stellplätze) und gesamt. */
export function waleNachArt(haeuser: Pick<HausDaten, "einheiten">[], stichtag: IsoDatum): Record<Nutzungsart | "gesamt", Wale> {
  return { gesamt: wale(haeuser, stichtag), ...(Object.fromEntries(NUTZUNGSARTEN.map((a) => [a, wale(haeuser, stichtag, a)])) as Record<Nutzungsart, Wale>) };
}
