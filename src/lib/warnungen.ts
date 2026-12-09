/**
 * Warnungen für die Übersicht (reine Funktionen). Texte kommen aus src/i18n; hier stehen nur
 * Art, Dringlichkeit und Werte.
 *
 * Schwellen:
 * - Zinsbindung: abgelaufen oder in höchstens 12 Monaten = hoch, in 13 bis 24 Monaten = mittel.
 * - Covenant: verletzt = hoch; knapp (Abstand zum Schwellenwert unter 5 % des Schwellenwerts) = mittel.
 * - Ausschüttungssperre: aktiv (Bedingung verletzt) = hoch; knapp wie bei Covenants = mittel.
 * - Rückstand: je Haus; hoch, sobald ein Mieter mit mindestens zwei Monatsmieten (Soll) im
 *   Rückstand ist (Grenze für eine fristlose Kündigung nach § 543 BGB), sonst mittel.
 * - Leerstand: je Haus nach Fläche; ab 10 % hoch, darunter mittel.
 * - Liquidität: je Gesellschaft aus der 12-Monats-Planung; Bestand unter 0 (Engpass) = hoch,
 *   unter der Mindestliquidität = mittel. Ohne Anfangsbestand keine Warnung (unbekannt).
 * - Kreditspiegel: je Kredit im letzten vollständigen Monat bei Abweichung vom Tilgungsplan (ab 1 €)
 *   oder fehlender Buchung = mittel (nur Hinweis, zählt nicht für die Ampel).
 * - Zinsanpassung: variabler Kredit mit Anpassungstermin in den nächsten 90 Tagen = mittel
 *   (Prognose zum heutigen Referenzzins; nur Hinweis, zählt nicht für die Ampel).
 * - Mietauslauf Gewerbe: je Haus mehr als 20 % der Gewerbe-JNKM laufen in 12 Monaten aus = mittel,
 *   mehr als 40 % = hoch (Schwellen in src/lib/schwellen.ts; zählt vorerst nicht für die Ampel).
 * - Leverage-Spread: je Gesellschaft NOI-Rendite auf Verkehrswert unter dem Ø-Zins = mittel
 *   (zählt vorerst nicht für die Ampel).
 * - Einzahlung nötig (Deckung Zins & Tilgung, src/lib/deckung.ts): Gesellschaftskonto und verfügbare
 *   HV-Guthaben reichen nicht für die Raten bis zum Ende der Zahlperiode = hoch; Übertrag nötig mit
 *   weniger als `SCHWELLEN_DECKUNG.uebertragTage` Tagen bis zum Zahltermin = mittel (nur Hinweis,
 *   zählt nicht für die Ampel).
 */
import { dezimal, type Decimal } from "./geld";
import { monatsende, plusTage, type IsoDatum } from "./datum";
import { covenantKennzahlen, hausKennzahlen, istAktiv, type HausDaten } from "./kennzahlen";
import { covenantPuffer, type Folge } from "./covenant";
import { monatsmieteBasis } from "./rueckstand";
import { restschuld, zinsbindung, type KreditDaten, type ReferenzWert } from "./kredit";
import type { Liquiditaetsplan } from "./liquiditaet";
import type { AuflageMangel, VersicherungArt } from "./versicherung";
import { handlungsbedarf, letzterVollstaendigerMonat, spiegelMonat, type Markierung } from "./kreditspiegel";
import { mitZinsanpassung, zinsanpassungPrognose, ZINSANPASSUNG_HINWEIS_TAGE } from "./zinsanpassung";
import { durchschnittszins, leverageSpread, wale } from "./ertrag";
import { gruppenKennzahlen } from "./kennzahlen";
import { SCHWELLEN_KENNZAHLEN } from "./schwellen";

export type WarnStufe = "hoch" | "mittel";

export type Warnung =
  | { art: "zinsbindung"; stufe: WarnStufe; kreditId: string; bis: IsoDatum; monate: number; restschuld: Decimal | null }
  | ({ art: "covenant" } & CovenantWarnung)
  | ({ art: "sperre" } & CovenantWarnung)
  | {
      art: "rueckstand"; stufe: WarnStufe; hausId: string; anzahl: number;
      /** Mieter mit Rückstand ≥ 2 Monatsmieten (Ist-Miete; bei Ist 0 Soll-Miete, gezählt in anzahlHochSoll) */
      anzahlHoch: number; anzahlHochSoll?: number; summe: Decimal;
      /** Summe der Rückstände laut Mieterliste des Vormonats (null = unbekannt); nur zur Anzeige der Entwicklung */
      vormonat?: { summe: Decimal | null; stichtag: IsoDatum | null };
    }
  | { art: "leerstand"; stufe: WarnStufe; hausId: string; quote: Decimal; leereEinheiten: number; einheiten: number; erwartetMonat: Decimal }
  | { art: "liquiditaet"; stufe: WarnStufe; gesellschaftId: string; monat: IsoDatum; bestand: Decimal; mindest: Decimal | null }
  | {
      art: "kreditspiegel"; stufe: WarnStufe; kreditId: string; monat: IsoDatum; markierungen: Markierung[];
      /** größte Abweichung Bank gegen Plan (Betrag) unter Zins, Tilgung und Restschuld; null = keine berechenbar */
      abweichung: Decimal | null;
      fehlt: Array<"ZINS" | "TILGUNG">;
    }
  | { art: "zinsanpassung"; stufe: WarnStufe; kreditId: string; datum: IsoDatum; satzAktuell: Decimal | null; satzNeu: Decimal | null; veraenderungZinsJahr: Decimal | null }
  /** Guthaben des Gesellschaftskontos reicht weniger als 4 Quartale (Reichweite; Quartalsnummern) */
  | { art: "reichweite"; stufe: WarnStufe; gesellschaftId: string; bis: number | null; ersteLuecke: number; fehlbetrag: Decimal | null }
  /** Deckung Zins & Tilgung (src/lib/deckung.ts): Einzahlung nötig = hoch; Übertrag nötig kurz vor dem Zahltermin = mittel */
  | { art: "einzahlung"; stufe: WarnStufe; gesellschaftId: string; zahltermin: IsoDatum; betrag: Decimal; deckung: "einzahlung" | "uebertrag" }
  /** Police abgelaufen ohne Nachfolger, Kündigung verpasst oder bald fällig (Ansicht „Versicherungen“) */
  | { art: "versicherung"; stufe: WarnStufe; policeId: string; gesellschaftId: string; hausId: string | null; grund: "ohneNachfolger" | "verpasst" | "laeuftBald" | "kuendigungBald"; datum: IsoDatum; versicherer: string; versicherungsart: VersicherungArt }
  /** Pflichtdeckung eines Hauses unvollständig (fehlt) oder unklar (Ablauf unbekannt) */
  | { art: "versicherungsluecke"; stufe: WarnStufe; hausId: string; fehlt: VersicherungArt[]; unklar: VersicherungArt[] }
  /** Versicherungsauflage eines Kredits für ein belastetes Haus nicht erfüllt */
  | { art: "versicherungsauflage"; stufe: WarnStufe; kreditId: string; hausId: string; versicherungsart: VersicherungArt; mangel: AuflageMangel[] }
  /** Anteil der Gewerbe-JNKM eines Hauses, der in den nächsten 12 Monaten ausläuft */
  | { art: "mietauslauf"; stufe: WarnStufe; hausId: string; anteil: Decimal; betrag: Decimal }
  /** NOI-Rendite auf Verkehrswert einer Gesellschaft unter dem Ø-Zins ihrer Kredite */
  | { art: "leverage"; stufe: WarnStufe; gesellschaftId: string; spread: Decimal; rendite: Decimal; zins: Decimal };

/** Hinweise ohne Einfluss auf die Ampel je Gesellschaft (Datenpflege bzw. Termine, kein Risiko an sich). */
/** Versicherungshinweise ändern die Ampel (noch) nicht: Deckung ist kein Kennzahlenrisiko und die Ampel-Regeln bleiben vergleichbar. */
/** Mietauslauf und Leverage-Spread (neu seit Dezember 2026) ändern die Ampel vorerst nicht, damit die Ampeln vergleichbar bleiben. */
export const NUR_HINWEIS: ReadonlyArray<Warnung["art"]> = ["kreditspiegel", "zinsanpassung", "reichweite", "einzahlung", "versicherung", "versicherungsluecke", "versicherungsauflage", "mietauslauf", "leverage"];

/** Versicherungshinweise (Ansicht „Versicherungen“): fließen nicht in Ampeln von Auswertungen und One-Pager ein. */
export function istVersicherungshinweis(w: Warnung): w is Extract<Warnung, { art: "versicherung" | "versicherungsluecke" | "versicherungsauflage" }> {
  return w.art === "versicherung" || w.art === "versicherungsluecke" || w.art === "versicherungsauflage";
}

export interface CovenantWarnung {
  stufe: WarnStufe;
  kreditId: string;
  kennzahl: string;
  vergleich: "HOECHSTENS" | "MINDESTENS";
  schwellenwert: Decimal;
  wert: Decimal;
  /** Abstand relativ zum Schwellenwert in Prozent (negativ = verletzt) */
  abstandRelativ: Decimal | null;
}

export interface CovenantDaten {
  kreditId: string;
  kennzahl: string;
  vergleich: "HOECHSTENS" | "MINDESTENS" | null;
  schwellenwert: Decimal | null;
  /** fehlt = Covenant */
  folge?: Folge;
}

export const SCHWELLEN = {
  covenantKnappProzent: 5,
  rueckstandMonatsmieten: 2,
  leerstandHochProzent: SCHWELLEN_KENNZAHLEN.leerstand.rot,
} as const;

export function ermittleWarnungen(
  haeuser: HausDaten[],
  kredite: KreditDaten[],
  covenants: CovenantDaten[],
  referenzwerte: ReferenzWert[],
  stichtag: IsoDatum,
  liquiditaet: Array<{ gesellschaftId: string; plan: Liquiditaetsplan }> = [],
): Warnung[] {
  const warnungen: Warnung[] = [];

  for (const { gesellschaftId, plan } of liquiditaet) {
    const monat = plan.ersterEngpass ?? plan.ersteUnterschreitung;
    if (!monat) continue;
    // tiefster Bestand ab dem ersten Problemmonat
    const tiefster = plan.monate.filter((m) => m.monat >= monat && m.bestand !== null).reduce((t, m) => (m.bestand!.lessThan(t) ? m.bestand! : t), plan.monate.find((m) => m.monat === monat)!.bestand!);
    warnungen.push({ art: "liquiditaet", stufe: plan.ersterEngpass ? "hoch" : "mittel", gesellschaftId, monat, bestand: tiefster, mindest: plan.mindestliquiditaet });
  }

  const spiegelMonatNr = letzterVollstaendigerMonat(stichtag);
  for (const k of kredite) {
    // Kreditspiegel: Abweichung vom Tilgungsplan oder fehlende Buchung im letzten vollständigen Monat
    const sp = spiegelMonat(k, spiegelMonatNr);
    const bedarf = handlungsbedarf(sp);
    if (bedarf.length > 0) {
      const abw = [sp.abweichung.zins, sp.abweichung.tilgung, sp.abweichung.restschuld].filter((d): d is Decimal => d !== null).map((d) => d.abs());
      warnungen.push({
        art: "kreditspiegel",
        stufe: "mittel",
        kreditId: k.id,
        monat: monatsende(spiegelMonatNr),
        markierungen: sp.markierungen,
        abweichung: abw.length ? abw.reduce((a, b) => (b.greaterThan(a) ? b : a)) : null,
        fehlt: sp.fehlt,
      });
    }
    // Nächste Zinsanpassung variabler Kredite in den kommenden 90 Tagen (Prognose zum heutigen Referenzzins)
    if (mitZinsanpassung(k, stichtag)) {
      const p = zinsanpassungPrognose(k, referenzwerte, stichtag);
      if (p.termin && p.termin.naechste <= plusTage(stichtag, ZINSANPASSUNG_HINWEIS_TAGE)) {
        warnungen.push({
          art: "zinsanpassung",
          stufe: "mittel",
          kreditId: k.id,
          datum: p.termin.naechste,
          satzAktuell: p.satzAktuell?.satz ?? null,
          satzNeu: p.satzNeu?.satz ?? null,
          veraenderungZinsJahr: p.veraenderungZinsJahr,
        });
      }
    }

    const zb = zinsbindung(k, stichtag);
    const rest = restschuld(k, stichtag);
    if (zb.bis && zb.monate !== null && (rest === null || rest.greaterThan(0)) && zb.stufe !== "spaeter" && zb.stufe !== "keine") {
      warnungen.push({
        art: "zinsbindung",
        stufe: zb.stufe === "unter24" ? "mittel" : "hoch",
        kreditId: k.id,
        bis: zb.bis,
        monate: zb.monate,
        restschuld: rest,
      });
    }

    const eigene = covenants.filter((c) => c.kreditId === k.id);
    if (eigene.length === 0) continue;
    const kz = covenantKennzahlen(k, haeuser, kredite, referenzwerte, stichtag);
    for (const c of eigene) {
      const p = covenantPuffer(c, kz);
      if (!p || !c.vergleich) continue;
      const knapp = p.abstandRelativ !== null && p.abstandRelativ.lessThan(SCHWELLEN.covenantKnappProzent);
      if (!p.eingehalten || knapp) {
        const basis: CovenantWarnung = {
          stufe: p.eingehalten ? "mittel" : "hoch",
          kreditId: k.id,
          kennzahl: c.kennzahl.trim().toUpperCase(),
          vergleich: c.vergleich,
          schwellenwert: p.schwellenwert,
          wert: p.wert,
          abstandRelativ: p.abstandRelativ,
        };
        warnungen.push(c.folge === "AUSSCHUETTUNGSSPERRE" ? { art: "sperre", ...basis } : { art: "covenant", ...basis });
      }
    }
  }

  for (const h of haeuser) {
    let anzahl = 0;
    let anzahlHoch = 0;
    let anzahlHochSoll = 0;
    let summe = dezimal(0);
    for (const m of h.einheiten.flatMap((e) => e.mietverhaeltnisse)) {
      if (m.rueckstand.lessThanOrEqualTo(0)) continue;
      anzahl++;
      summe = summe.plus(m.rueckstand);
      // Monatsmieten wie in der Rückstandsliste: Ist-Miete, zahlt der Mieter nichts, die Soll-Miete
      const { miete, basis } = monatsmieteBasis(m.istMiete, m.sollMiete);
      if (miete && m.rueckstand.greaterThanOrEqualTo(miete.times(SCHWELLEN.rueckstandMonatsmieten))) {
        anzahlHoch++;
        if (basis === "soll") anzahlHochSoll++;
      }
    }
    if (anzahl > 0) warnungen.push({ art: "rueckstand", stufe: anzahlHoch > 0 ? "hoch" : "mittel", hausId: h.id, anzahl, anzahlHoch, anzahlHochSoll, summe });

    const kz = hausKennzahlen(h, [], referenzwerte, stichtag);
    if (kz.leerstandQuote && kz.leerstandQuote.greaterThan(0)) {
      warnungen.push({
        art: "leerstand",
        stufe: kz.leerstandQuote.greaterThanOrEqualTo(SCHWELLEN.leerstandHochProzent) ? "hoch" : "mittel",
        hausId: h.id,
        quote: kz.leerstandQuote,
        leereEinheiten: h.einheiten.filter((e) => !e.mietverhaeltnisse.some((m) => istAktiv(m, stichtag))).length,
        einheiten: h.einheiten.length,
        erwartetMonat: kz.erwartetLeerMonat,
      });
    }
  }

  // Mietauslauf Gewerbe je Haus (Anteil der Gewerbe-JNKM, der in 12 Monaten ausläuft)
  const SA = SCHWELLEN_KENNZAHLEN.mietauslaufGewerbe12;
  for (const h of haeuser) {
    const g = wale([h], stichtag, "GEWERBE");
    const anteil = g.profilProzent.bis12;
    if (anteil && anteil.greaterThan(SA.gelb)) warnungen.push({ art: "mietauslauf", stufe: anteil.greaterThan(SA.rot) ? "hoch" : "mittel", hausId: h.id, anteil, betrag: g.profil.bis12 });
  }

  // Leverage-Spread je Gesellschaft: NOI-Rendite auf Verkehrswert unter dem Ø-Zins
  for (const gesellschaftId of [...new Set(haeuser.map((h) => h.gesellschaftId))]) {
    const ks = kredite.filter((k) => k.gesellschaftId === gesellschaftId);
    if (ks.length === 0) continue;
    const rendite = gruppenKennzahlen(haeuser.filter((h) => h.gesellschaftId === gesellschaftId), ks, referenzwerte, stichtag).noiRendite;
    const zins = durchschnittszins(ks, referenzwerte, stichtag).wert;
    const spread = leverageSpread(rendite, zins);
    if (spread !== null && spread.lessThan(SCHWELLEN_KENNZAHLEN.leverageSpread.rot)) warnungen.push({ art: "leverage", stufe: "mittel", gesellschaftId, spread, rendite: rendite!, zins: zins! });
  }

  // Ertragshinweise (Mietauslauf, Leverage-Spread) nach den übrigen Warnungen, damit die bisherige Reihenfolge bleibt
  const rang = (w: Warnung) => (w.art === "mietauslauf" || w.art === "leverage" ? 2 : 0) + (w.stufe === "hoch" ? 0 : 1);
  return warnungen.sort((a, b) => rang(a) - rang(b));
}

// ---------------------------------------------------------------------------
// Ampel je Gesellschaft (Gesellschaftsübersicht, „kritisch zuerst“)
// ---------------------------------------------------------------------------

export type Ampel = "rot" | "gelb" | "gruen";

export interface AmpelGrund {
  art: Warnung["art"];
  stufe: WarnStufe;
  /** bei Covenant und Ausschüttungssperre die Kennzahl (LTV, DSCR, ICR) */
  kennzahl: string | null;
  anzahl: number;
}

export interface AmpelStand {
  ampel: Ampel;
  /** konkrete Werte neben der Ampel */
  werte?: StatusWerte;
  /** Sortierwert: dringende Warnungen × 10 + Warnungen zum Beobachten */
  punkte: number;
  gruende: AmpelGrund[];
}

export const AMPEL_GRUEN: AmpelStand = { ampel: "gruen", punkte: 0, gruende: [] };

/**
 * Ampel je Gesellschaft aus den Warnungen: rot bei mindestens einer dringenden Warnung (hoch), gelb bei
 * nur mittleren, ohne Warnung grün. Gründe zusammengefasst nach Art, Stufe und Kennzahl, dringende zuerst.
 */
export function ampelJeGesellschaft(eintraege: Array<{ warnung: Warnung; gesellschaftId: string | null }>): Map<string, AmpelStand> {
  const ergebnis = new Map<string, AmpelStand>();
  for (const { warnung: w, gesellschaftId } of eintraege) {
    if (!gesellschaftId || NUR_HINWEIS.includes(w.art)) continue;
    const stand = ergebnis.get(gesellschaftId) ?? { ampel: "gruen" as Ampel, punkte: 0, gruende: [] };
    const kennzahl = w.art === "covenant" || w.art === "sperre" ? w.kennzahl : null;
    const grund = stand.gruende.find((g) => g.art === w.art && g.stufe === w.stufe && g.kennzahl === kennzahl);
    if (grund) grund.anzahl++;
    else stand.gruende.push({ art: w.art, stufe: w.stufe, kennzahl, anzahl: 1 });
    stand.punkte += w.stufe === "hoch" ? 10 : 1;
    stand.ampel = stand.ampel === "rot" || w.stufe === "hoch" ? "rot" : "gelb";
    ergebnis.set(gesellschaftId, stand);
  }
  for (const stand of ergebnis.values()) stand.gruende.sort((a, b) => (a.stufe === b.stufe ? 0 : a.stufe === "hoch" ? -1 : 1));
  return ergebnis;
}


// ---------------------------------------------------------------------------
// Statuswerte je Gesellschaft (neben der Ampel): Leerstand, Rückstände, nächste Zinsbindung, Covenant
// ---------------------------------------------------------------------------

export interface StatusWerte {
  /** Leerstand nach Fläche in Prozent; null ohne Fläche */
  leerstand: Decimal | null;
  /** Summe der Mietrückstände laut letzter Liste; null ohne Leserecht für Rückstände */
  rueckstand: Decimal | null;
  /** nächstes Ende einer Zinsbindung (ab Stichtag) eines Kredits mit Restschuld */
  zinsbindung: { bis: IsoDatum; kreditId: string } | null;
  /** knappster Covenant der Gesellschaft (kleinster Abstand zur Grenze) */
  covenant: { kennzahl: string; eingehalten: boolean; wert: Decimal; schwellenwert: Decimal; abstandRelativ: Decimal | null; kreditId: string } | null;
  /** Anzahl Covenants mit berechenbarem Puffer */
  covenants: number;
}

export function statusWerte(
  gesellschaftId: string,
  haeuser: HausDaten[],
  kredite: KreditDaten[],
  covenants: CovenantDaten[],
  referenzwerte: ReferenzWert[],
  stichtag: IsoDatum,
  mitRueckstand: boolean,
): StatusWerte {
  const hs = haeuser.filter((h) => h.gesellschaftId === gesellschaftId);
  const ks = kredite.filter((k) => k.gesellschaftId === gesellschaftId);
  let flaeche = dezimal(0);
  let leer = dezimal(0);
  for (const h of hs) {
    const kz = hausKennzahlen(h, [], referenzwerte, stichtag);
    flaeche = flaeche.plus(kz.flaeche);
    if (kz.leerstandQuote) leer = leer.plus(kz.flaeche.times(kz.leerstandQuote).dividedBy(100));
  }
  const rueckstand = mitRueckstand ? hs.flatMap((h) => h.einheiten.flatMap((e) => e.mietverhaeltnisse)).reduce((s, m) => (m.rueckstand.greaterThan(0) ? s.plus(m.rueckstand) : s), dezimal(0)) : null;
  let zb: StatusWerte["zinsbindung"] = null;
  for (const k of ks) {
    const z = zinsbindung(k, stichtag);
    const rest = restschuld(k, stichtag);
    if (!z.bis || z.bis < stichtag || (rest !== null && !rest.greaterThan(0))) continue;
    if (!zb || z.bis < zb.bis) zb = { bis: z.bis, kreditId: k.id };
  }
  let cov: StatusWerte["covenant"] = null;
  let anzahl = 0;
  for (const k of ks) {
    const eigene = covenants.filter((c) => c.kreditId === k.id);
    if (eigene.length === 0) continue;
    const kz = covenantKennzahlen(k, haeuser, kredite, referenzwerte, stichtag);
    for (const c of eigene) {
      const p = covenantPuffer(c, kz);
      if (!p) continue;
      anzahl++;
      const kandidat = { kennzahl: c.kennzahl.trim().toUpperCase(), eingehalten: p.eingehalten, wert: p.wert, schwellenwert: p.schwellenwert, abstandRelativ: p.abstandRelativ, kreditId: k.id };
      const schlechter = !cov || (cov.eingehalten && !p.eingehalten) || (cov.eingehalten === p.eingehalten && (p.abstandRelativ ?? dezimal(0)).lessThan(cov.abstandRelativ ?? dezimal(0)));
      if (schlechter) cov = kandidat;
    }
  }
  return { leerstand: flaeche.greaterThan(0) ? leer.dividedBy(flaeche).times(100) : null, rueckstand, zinsbindung: zb, covenant: cov, covenants: anzahl };
}
