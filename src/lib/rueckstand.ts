/**
 * Mietrückstände mit Vergleich zum Vormonat (oder einem frei gewählten früheren Monat).
 *
 * Grundlage sind die gespeicherten Mieterlisten (Mieterstände): Jede Liste nennt je Einheit den
 * offenen Rückstand zu ihrem Stichtag. Fehlt für den Vergleichsmonat eine Liste oder hat die Liste
 * keine Rückstandsspalte, bleibt der Vergleichswert „unbekannt“ (null) und die Veränderung leer –
 * nie 0. Nur vor Mietbeginn ist der Rückstand sicher 0 (es gab noch kein Mietverhältnis).
 *
 * „In Monatsmieten“ teilt durch die Ist-Monatsmiete (tatsächlich gezahlte Nettokaltmiete).
 * Reine Funktionen, getestet in test/rueckstand.test.ts.
 */
import { monatsanfang, monatsende, monatsNummer, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";

/** Rückstand einer Einheit laut einer Mieterliste. */
export interface RueckstandPunkt {
  stichtag: IsoDatum;
  /** null = Liste ohne Rückstandsangabe (unbekannt) */
  betrag: Decimal | null;
  quelle: string;
}

/** Wert mit Stichtag und Quelle; betrag null = unbekannt. */
export interface RueckstandWert {
  betrag: Decimal | null;
  stichtag: IsoDatum | null;
  quelle: string | null;
}

/** Vergleich mit dem Monat `zurueck` Monate vor dem aktuellen Stand (1 = Vormonat) oder mit einem festen Monat. */
export type RueckstandVergleich = { zurueck: number } | { monat: IsoDatum };

export const VERGLEICH_ZURUECK = [1, 3, 6, 12] as const;

export const ENTWICKLUNGEN = ["gestiegen", "neu", "unveraendert", "gesunken", "ausgeglichen", "unbekannt"] as const;
/** „keiner“: weder jetzt noch im Vergleichsmonat im Rückstand (erscheint nicht in der Liste). */
export type Entwicklung = (typeof ENTWICKLUNGEN)[number] | "keiner";

/** Warum der Vergleichswert fehlt bzw. woher er stammt. */
export type VergleichGrund = "liste" | "keineListe" | "ohneRueckstand" | "vorMietbeginn" | "aktuellOhneStichtag";

export interface RueckstandEntwicklung {
  aktuell: RueckstandWert;
  /** gesuchter Vergleichsmonat (Monatsende); null, wenn der aktuelle Stand keinen Stichtag hat */
  vergleichMonat: IsoDatum | null;
  vergleich: RueckstandWert;
  vergleichGrund: VergleichGrund;
  /** aktuell − Vergleich; null, wenn einer der Werte unbekannt ist */
  veraenderung: Decimal | null;
  /** Monatsmiete als Teiler (Ist-Miete, bei Ist 0 die Soll-Miete) und ihre Basis */
  monatsmiete: Decimal | null;
  monatsmieteBasis: "ist" | "soll" | null;
  /** Rückstand ÷ Monatsmiete; null bei unbekanntem Rückstand oder ohne Miete */
  monatsmieten: Decimal | null;
  vergleichMonatsmieten: Decimal | null;
  veraenderungMonatsmieten: Decimal | null;
  entwicklung: Entwicklung;
  /** erster Monat (Monatsanfang) des ununterbrochenen Rückstands bis heute; `sicher` = false: Beginn liegt vor der ältesten bekannten Liste */
  seit: { monat: IsoDatum; sicher: boolean } | null;
  /** Dauer des Rückstands in Monaten (einschließlich aktuellem Monat) */
  dauerMonate: number | null;
  /** Verlauf der letzten 12 Monate bis zum aktuellen Stand (älteste zuerst); null = unbekannt */
  verlauf: Array<{ monat: IsoDatum; betrag: Decimal | null }>;
}

/**
 * Monatsmiete, durch die der Rückstand geteilt wird: die Ist-Monatsmiete; zahlt der Mieter gar nichts
 * (Ist-Miete 0 bzw. unbekannt), die vertragliche Soll-Monatsmiete, damit Mieter ohne Zahlung nicht aus
 * „über 2 Monatsmieten“ herausfallen. Die Basis wird angezeigt.
 */
export function monatsmieteBasis(ist: Decimal | null, soll?: Decimal | null): { miete: Decimal | null; basis: "ist" | "soll" | null } {
  if (ist && ist.greaterThan(0)) return { miete: ist, basis: "ist" };
  if (soll && soll.greaterThan(0)) return { miete: soll, basis: "soll" };
  return { miete: null, basis: null };
}

const UNBEKANNT: RueckstandWert = { betrag: null, stichtag: null, quelle: null };
const positiv = (d: Decimal | null | undefined): d is Decimal => !!d && d.greaterThan(0);

/** Neuester Punkt je Monat (bei mehreren Listen im selben Monat zählt die letzte). */
function jeMonat(punkte: RueckstandPunkt[]): Map<number, RueckstandPunkt> {
  const karte = new Map<number, RueckstandPunkt>();
  for (const p of punkte) {
    const m = monatsNummer(p.stichtag);
    const alt = karte.get(m);
    if (!alt || alt.stichtag < p.stichtag) karte.set(m, p);
  }
  return karte;
}

/**
 * Aktueller Rückstand zum Ansichtsstichtag.
 * - Heute (`standZum` leer): der gespeicherte Rückstand des Mietverhältnisses (wie überall in der App),
 *   mit seinem Stichtag; fehlt dieser, der Stichtag der neuesten Liste.
 * - Stichtags-Ansicht: der Wert der neuesten Mieterliste bis zum Stichtag.
 */
export function aktuellerRueckstand(
  mv: { rueckstand: Decimal; rueckstandStichtag: IsoDatum | null },
  punkte: RueckstandPunkt[],
  standZum: IsoDatum | null,
  quelleStammdaten: string,
): RueckstandWert {
  const bis = standZum ?? "9999-12-31";
  const neueste = punkte.filter((p) => p.stichtag <= bis).sort((a, b) => (a.stichtag < b.stichtag ? 1 : -1))[0];
  if (standZum) return neueste ? { betrag: neueste.betrag, stichtag: neueste.stichtag, quelle: neueste.quelle } : UNBEKANNT;
  const stichtag = mv.rueckstandStichtag ?? neueste?.stichtag ?? null;
  const ausListe = neueste && neueste.stichtag === stichtag && neueste.betrag !== null && neueste.betrag.equals(mv.rueckstand);
  return { betrag: mv.rueckstand, stichtag, quelle: ausListe ? neueste.quelle : quelleStammdaten };
}

/** Monatsende des Vergleichsmonats zum aktuellen Stichtag. */
export function vergleichsMonat(aktuellStichtag: IsoDatum, vergleich: RueckstandVergleich): IsoDatum {
  if ("monat" in vergleich) return monatsende(monatsNummer(vergleich.monat));
  return monatsende(monatsNummer(aktuellStichtag) - Math.max(1, vergleich.zurueck));
}

/**
 * Entwicklung des Rückstands eines Mietverhältnisses.
 * `punkte`: Rückstände dieses Mietverhältnisses laut Mieterlisten (nur Listen bis zum Ansichtsstichtag).
 */
export function rueckstandEntwicklung(eingabe: {
  beginn: IsoDatum;
  istMiete: Decimal;
  /** Soll-Monatsmiete; nur Basis, wenn die Ist-Miete 0 ist */
  sollMiete?: Decimal | null;
  aktuell: RueckstandWert;
  punkte: RueckstandPunkt[];
  vergleich: RueckstandVergleich;
}): RueckstandEntwicklung {
  const { aktuell, beginn } = eingabe;
  const monate = jeMonat(eingabe.punkte);
  const beginnNr = monatsNummer(beginn);
  const { miete, basis } = monatsmieteBasis(eingabe.istMiete, eingabe.sollMiete);
  const teile = (d: Decimal | null) => (d !== null && miete ? d.dividedBy(miete) : null);

  // Vergleichswert
  let vergleichMonat: IsoDatum | null = null;
  let vergleich: RueckstandWert = UNBEKANNT;
  let vergleichGrund: VergleichGrund = "aktuellOhneStichtag";
  if (aktuell.stichtag) {
    vergleichMonat = vergleichsMonat(aktuell.stichtag, eingabe.vergleich);
    const p = monate.get(monatsNummer(vergleichMonat));
    if (vergleichMonat < beginn) {
      vergleich = { betrag: dezimal(0), stichtag: vergleichMonat, quelle: null };
      vergleichGrund = "vorMietbeginn";
    } else if (!p) {
      vergleichGrund = "keineListe";
    } else {
      vergleich = { betrag: p.betrag, stichtag: p.stichtag, quelle: p.quelle };
      vergleichGrund = p.betrag === null ? "ohneRueckstand" : "liste";
    }
  }

  const a = aktuell.betrag;
  const v = vergleich.betrag;
  const veraenderung = a !== null && v !== null ? a.minus(v) : null;
  let entwicklung: Entwicklung;
  if (a === null) entwicklung = positiv(v) ? "unbekannt" : "keiner";
  else if (v === null) entwicklung = positiv(a) ? "unbekannt" : "keiner";
  else if (positiv(a) && !positiv(v)) entwicklung = "neu";
  else if (!positiv(a) && positiv(v)) entwicklung = "ausgeglichen";
  else if (!positiv(a)) entwicklung = "keiner";
  else entwicklung = a.greaterThan(v) ? "gestiegen" : a.lessThan(v) ? "gesunken" : "unveraendert";

  // Seit wann ununterbrochen im Rückstand
  let seit: RueckstandEntwicklung["seit"] = null;
  let dauerMonate: number | null = null;
  if (positiv(a) && aktuell.stichtag) {
    const jetzt = monatsNummer(aktuell.stichtag);
    let m = jetzt;
    let sicher = true;
    for (let i = 0; i < 600; i++) {
      const vor = m - 1;
      if (vor < beginnNr) break; // vor Mietbeginn kein Rückstand
      const p = monate.get(vor);
      if (!p || p.betrag === null) {
        sicher = false; // ältere Lage unbekannt: „seit spätestens“
        break;
      }
      if (!positiv(p.betrag)) break;
      m = vor;
    }
    seit = { monat: monatsanfang(m), sicher };
    dauerMonate = jetzt - m + 1;
  }

  // Verlauf der letzten 12 Monate
  const verlauf: RueckstandEntwicklung["verlauf"] = [];
  if (aktuell.stichtag) {
    const jetzt = monatsNummer(aktuell.stichtag);
    for (let m = jetzt - 11; m <= jetzt; m++) {
      const betrag = m === jetzt ? a : m < beginnNr ? null : (monate.get(m)?.betrag ?? null);
      verlauf.push({ monat: monatsanfang(m), betrag });
    }
  }

  return {
    aktuell,
    vergleichMonat,
    vergleich,
    vergleichGrund,
    veraenderung,
    monatsmiete: miete,
    monatsmieteBasis: basis,
    monatsmieten: teile(a),
    vergleichMonatsmieten: teile(v),
    veraenderungMonatsmieten: teile(veraenderung),
    entwicklung,
    seit,
    dauerMonate,
    verlauf,
  };
}

// ---------------------------------------------------------------------------
// Liste, Filter, Summen

export const RUECKSTAND_FILTER = ["alle", "gestiegen", "neu", "ueber2", "laenger3"] as const;
export type RueckstandFilter = (typeof RUECKSTAND_FILTER)[number];

/** Schwellen der Filter „über 2 Monatsmieten“ und „länger als 3 Monate“. */
export const FILTER_MONATSMIETEN = 2;
export const FILTER_DAUER_MONATE = 3;

export function passtFilter(e: Pick<RueckstandEntwicklung, "entwicklung" | "monatsmieten" | "dauerMonate">, filter: RueckstandFilter): boolean {
  switch (filter) {
    case "gestiegen":
      return e.entwicklung === "gestiegen";
    case "neu":
      return e.entwicklung === "neu";
    case "ueber2":
      return !!e.monatsmieten && e.monatsmieten.greaterThan(FILTER_MONATSMIETEN);
    case "laenger3":
      return e.dauerMonate !== null && e.dauerMonate > FILTER_DAUER_MONATE;
    default:
      return true;
  }
}

/** Standardreihenfolge: größte Erhöhung zuerst; unbekannte Veränderung am Ende (dort nach Rückstand absteigend). */
export function nachVeraenderung<T extends Pick<RueckstandEntwicklung, "veraenderung" | "aktuell">>(liste: T[]): T[] {
  return [...liste].sort((x, y) => {
    if (x.veraenderung && y.veraenderung) {
      const d = y.veraenderung.comparedTo(x.veraenderung);
      if (d !== 0) return d;
    } else if (x.veraenderung || y.veraenderung) return x.veraenderung ? -1 : 1;
    return (y.aktuell.betrag ?? dezimal(-1)).comparedTo(x.aktuell.betrag ?? dezimal(-1));
  });
}

export interface RueckstandSummen {
  aktuell: Decimal;
  /** Anzahl Mieter mit unbekanntem aktuellem Rückstand (Summe dann unvollständig) */
  aktuellUnbekannt: number;
  vergleich: Decimal;
  vergleichUnbekannt: number;
  /** Summe der Veränderungen der Mieter mit beiden Werten */
  veraenderung: Decimal;
  anzahl: Record<(typeof ENTWICKLUNGEN)[number], number>;
}

export function rueckstandSummen(liste: Array<Pick<RueckstandEntwicklung, "aktuell" | "vergleich" | "veraenderung" | "entwicklung">>): RueckstandSummen {
  const anzahl = Object.fromEntries(ENTWICKLUNGEN.map((e) => [e, 0])) as RueckstandSummen["anzahl"];
  let aktuell = dezimal(0);
  let vergleich = dezimal(0);
  let veraenderung = dezimal(0);
  let aktuellUnbekannt = 0;
  let vergleichUnbekannt = 0;
  for (const e of liste) {
    if (e.aktuell.betrag === null) aktuellUnbekannt++;
    else aktuell = aktuell.plus(e.aktuell.betrag);
    if (e.vergleich.betrag === null) vergleichUnbekannt++;
    else vergleich = vergleich.plus(e.vergleich.betrag);
    if (e.veraenderung) veraenderung = veraenderung.plus(e.veraenderung);
    if (e.entwicklung !== "keiner") anzahl[e.entwicklung]++;
  }
  return { aktuell, aktuellUnbekannt, vergleich, vergleichUnbekannt, veraenderung, anzahl };
}

/** Wertung für die Farbe: gestiegen = schlechter, gesunken/ausgeglichen = besser, sonst neutral. */
export function entwicklungTon(e: Entwicklung): "schlechter" | "besser" | "neutral" | "neu" | "unbekannt" {
  if (e === "gestiegen") return "schlechter";
  if (e === "gesunken" || e === "ausgeglichen") return "besser";
  if (e === "neu") return "neu";
  if (e === "unbekannt") return "unbekannt";
  return "neutral";
}

/** Pfeil zur Entwicklung (die Bedeutung steht immer zusätzlich als Text bzw. Tooltip). */
export function entwicklungPfeil(e: Entwicklung): string {
  switch (e) {
    case "gestiegen":
    case "neu":
      return "▲";
    case "gesunken":
    case "ausgeglichen":
      return "▼";
    case "unveraendert":
      return "→";
    default:
      return "?";
  }
}
