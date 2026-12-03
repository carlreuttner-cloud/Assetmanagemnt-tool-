/**
 * Versicherungen (reine Funktionen ohne Datenbank). Gespeichert werden nur Angaben laut Police;
 * berechnet werden hier:
 *
 * - Laufende Versicherungsperiode: Ablauf laut Police; verlängert sich die Police automatisch und ist
 *   der Ablauf vorbei, wird um die Verlängerungsdauer (meist 12 Monate) bis zum ersten Ablauf ab dem
 *   Stichtag fortgeschrieben. Eine gekündigte Police endet zum Kündigungsdatum.
 * - Letzter Kündigungstermin = Ablauf der Periode − Kündigungsfrist (nur bei automatischer Verlängerung;
 *   ist der Termin der laufenden Periode vorbei, gilt der Termin der folgenden Periode).
 * - Status je Police (abgelaufen, Kündigung verpasst, Nachweis an Bank fehlt, läuft bald ab,
 *   Kündigungsfrist läuft bald ab, aktiv, beginnt später, unbekannt).
 * - Versicherungssumme: laut Police oder Wert 1914 × Anpassungsfaktor (gleitender Neuwert); liegen
 *   beide vor, wird verglichen und eine Abweichung über 1 % gemeldet.
 * - Pflichtdeckung je Haus: Wohngebäude (bei reinen Gewerbehäusern auch Gewerbe/Inhalt) und
 *   Haftpflicht immer, dazu jede Art, die ein Kreditvertrag für das Haus verlangt. Elementar und
 *   Mietausfall gelten auch als gedeckt, wenn eine aktive Gebäudepolice das Risiko einschließt.
 * - Unterversicherung (Richtwert): Versicherungssumme der Gebäudepolicen ÷ Wiederaufbauwert bzw.
 *   Gebäudewert laut Gutachten.
 * - Versicherungsauflagen je Kredit: passende aktive Police, Sicherungsschein für die Bank und
 *   Nachweis zum letzten Termin.
 *
 * Fehlende Angaben bleiben unbekannt (null) und werden als Lücke gezeigt, nie als 0 ergänzt.
 */
import { letzterTesttermin, testTermine } from "./covenant-nachweis";
import { plusMonate, plusTage, type IsoDatum } from "./datum";
import { aufCent, dezimal, type Decimal } from "./geld";

export const VERSICHERUNG_ARTEN = ["WOHNGEBAEUDE", "GEWERBE_INHALT", "HAFTPFLICHT", "ELEMENTAR", "GLAS", "MIETAUSFALL", "TERROR", "BAULEISTUNG", "SONSTIGE"] as const;
export type VersicherungArt = (typeof VERSICHERUNG_ARTEN)[number];

export const VERSICHERUNG_ZAHLWEISEN = ["JAEHRLICH", "HALBJAEHRLICH", "VIERTELJAEHRLICH", "MONATLICH"] as const;
export type VersicherungZahlweise = (typeof VERSICHERUNG_ZAHLWEISEN)[number];

export const RISIKEN = ["feuer", "leitungswasser", "sturmHagel", "elementar", "mietausfall"] as const;
export type Risiko = (typeof RISIKEN)[number];

/** Arten, die eine Gebäudepolice sind (Risiken Elementar und Mietausfall können darin eingeschlossen sein). */
export const GEBAEUDE_ARTEN: readonly VersicherungArt[] = ["WOHNGEBAEUDE", "GEWERBE_INHALT"];

/** Voreinstellungen der Vorlaufzeiten (Tage), einstellbar je Mandant. */
export const VORLAUF_ABLAUF_TAGE = 90;
export const VORLAUF_KUENDIGUNG_TAGE = 30;
/** Abweichung zwischen Summe laut Police und Wert 1914 × Faktor, ab der ein Hinweis erscheint (Prozent). */
export const SUMME_TOLERANZ_PROZENT = 1;

export interface KreditBezug {
  kreditId: string;
  sicherungsschein: boolean;
  sicherungsscheinDatum: IsoDatum | null;
  nachweisAnBankAm: IsoDatum | null;
}

export interface PoliceDaten {
  id: string;
  gesellschaftId: string;
  /** null = Police für die ganze Gesellschaft */
  hausId: string | null;
  art: VersicherungArt;
  beginn: IsoDatum | null;
  ablauf: IsoDatum | null;
  kuendigungsfristMonate: number | null;
  automatischeVerlaengerung: boolean | null;
  verlaengerungMonate: number;
  kuendigenZum: IsoDatum | null;
  gekuendigtZum: IsoDatum | null;
  versicherungssumme: Decimal | null;
  wert1914: Decimal | null;
  anpassungsfaktor: Decimal | null;
  jahrespraemie: Decimal | null;
  risiken: Record<Risiko, boolean | null>;
  kredite: KreditBezug[];
}

// ---------------------------------------------------------------------------
// Laufzeit

export interface Laufzeit {
  /** Ende der laufenden (bzw. letzten) Versicherungsperiode; null = unbekannt */
  periodeEnde: IsoDatum | null;
  /** true, wenn der Ablauf laut Police fortgeschrieben wurde */
  fortgeschrieben: boolean;
  /** verlängert sich nach `periodeEnde` automatisch weiter */
  verlaengertSich: boolean;
  /** Nächster letzter Kündigungstermin ab dem Stichtag (nur bei automatischer Verlängerung) */
  kuendigungstermin: { datum: IsoDatum; zumAblauf: IsoDatum } | null;
  /** Kündigungstermin fehlt, weil die Kündigungsfrist nicht erfasst ist */
  fristFehlt: boolean;
}

/** Laufende Periode und letzter Kündigungstermin zum Stichtag. */
export function laufzeit(p: Pick<PoliceDaten, "ablauf" | "automatischeVerlaengerung" | "verlaengerungMonate" | "gekuendigtZum" | "kuendigungsfristMonate">, stichtag: IsoDatum): Laufzeit {
  if (p.gekuendigtZum) return { periodeEnde: p.gekuendigtZum, fortgeschrieben: false, verlaengertSich: false, kuendigungstermin: null, fristFehlt: false };
  if (!p.ablauf) return { periodeEnde: null, fortgeschrieben: false, verlaengertSich: p.automatischeVerlaengerung === true, kuendigungstermin: null, fristFehlt: false };
  const auto = p.automatischeVerlaengerung === true;
  const schritt = p.verlaengerungMonate > 0 ? p.verlaengerungMonate : 12;
  let ende = p.ablauf;
  let fortgeschrieben = false;
  if (auto) {
    for (let i = 0; ende < stichtag && i < 600; i++) {
      ende = plusMonate(p.ablauf, schritt * (i + 1));
      fortgeschrieben = true;
    }
  }
  if (!auto) return { periodeEnde: ende, fortgeschrieben, verlaengertSich: false, kuendigungstermin: null, fristFehlt: false };
  if (p.kuendigungsfristMonate === null) return { periodeEnde: ende, fortgeschrieben, verlaengertSich: true, kuendigungstermin: null, fristFehlt: true };
  let zumAblauf = ende;
  let datum = plusMonate(zumAblauf, -p.kuendigungsfristMonate);
  if (datum < stichtag) {
    zumAblauf = plusMonate(zumAblauf, schritt);
    datum = plusMonate(zumAblauf, -p.kuendigungsfristMonate);
  }
  return { periodeEnde: ende, fortgeschrieben, verlaengertSich: true, kuendigungstermin: { datum, zumAblauf }, fristFehlt: false };
}

/** Letzter Termin, um zu einem bestimmten Ablauf zu kündigen; null ohne Kündigungsfrist. */
export function kuendigungsterminZum(ablauf: IsoDatum, kuendigungsfristMonate: number | null): IsoDatum | null {
  return kuendigungsfristMonate === null ? null : plusMonate(ablauf, -kuendigungsfristMonate);
}

// ---------------------------------------------------------------------------
// Status

export const POLICE_STATUS = ["abgelaufen", "kuendigungVerpasst", "nachweisFehlt", "laeuftBald", "kuendigungBald", "unbekannt", "zukuenftig", "aktiv"] as const;
export type PoliceStatus = (typeof POLICE_STATUS)[number];

export type Vorlauf = { ablaufTage: number; kuendigungTage: number };

export interface PoliceBewertung {
  laufzeit: Laufzeit;
  /** Alle zutreffenden Status, wichtigster zuerst; mindestens einer */
  status: PoliceStatus[];
  /** am Stichtag in Kraft: true, false oder null (Ablauf unbekannt) */
  aktiv: boolean | null;
  /** verpasster Kündigungstermin (bei geplanter Kündigung) */
  verpasst: IsoDatum | null;
}

/**
 * Status einer Police zum Stichtag. `nachweisFehlt` kommt aus der Prüfung der Kreditauflagen
 * (`pruefeAuflage`), weil nur dort bekannt ist, ob eine Bank einen Nachweis verlangt.
 */
export function bewertePolice(p: PoliceDaten, stichtag: IsoDatum, vorlauf: Vorlauf, nachweisFehlt = false): PoliceBewertung {
  const lz = laufzeit(p, stichtag);
  const status: PoliceStatus[] = [];
  const beginntSpaeter = !!p.beginn && p.beginn > stichtag;
  const abgelaufen = !!lz.periodeEnde && lz.periodeEnde < stichtag;
  let verpasst: IsoDatum | null = null;
  if (abgelaufen) status.push("abgelaufen");
  if (!abgelaufen && p.kuendigenZum && !p.gekuendigtZum) {
    const termin = kuendigungsterminZum(p.kuendigenZum, p.kuendigungsfristMonate) ?? p.kuendigenZum;
    if (termin < stichtag) {
      status.push("kuendigungVerpasst");
      verpasst = termin;
    }
  }
  if (nachweisFehlt && !abgelaufen) status.push("nachweisFehlt");
  if (!abgelaufen && !lz.verlaengertSich && lz.periodeEnde && lz.periodeEnde <= plusTage(stichtag, vorlauf.ablaufTage)) status.push("laeuftBald");
  if (!abgelaufen && !verpasst && lz.kuendigungstermin && lz.kuendigungstermin.datum <= plusTage(stichtag, vorlauf.kuendigungTage)) status.push("kuendigungBald");
  if (!lz.periodeEnde && !abgelaufen) status.push("unbekannt");
  if (beginntSpaeter) status.push("zukuenftig");
  if (status.length === 0) status.push("aktiv");
  const aktiv = beginntSpaeter || abgelaufen ? false : lz.periodeEnde ? true : null;
  return { laufzeit: lz, status, aktiv, verpasst };
}

/** Darstellung des Status (Ton der Marke). */
export function statusTon(s: PoliceStatus): "schlecht" | "warnung" | "gut" | "neutral" {
  if (s === "abgelaufen" || s === "kuendigungVerpasst" || s === "nachweisFehlt") return "schlecht";
  if (s === "laeuftBald" || s === "kuendigungBald") return "warnung";
  if (s === "aktiv") return "gut";
  return "neutral";
}

/**
 * Nachfolger einer abgelaufenen Police: eine andere, nicht abgelaufene Police derselben Art für
 * dasselbe Haus (bzw. dieselbe Gesellschaft bei Gesellschaftspolicen), die nicht vorher beginnt.
 */
export function nachfolger<T extends PoliceDaten>(p: T, alle: T[], stichtag: IsoDatum): T | null {
  return (
    alle.find(
      (x) =>
        x.id !== p.id &&
        x.art === p.art &&
        x.hausId === p.hausId &&
        x.gesellschaftId === p.gesellschaftId &&
        (!p.beginn || !x.beginn || x.beginn >= p.beginn) &&
        !(laufzeit(x, stichtag).periodeEnde! < stichtag),
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Versicherungssumme und Prämie

export interface Summe {
  /** maßgebliche Summe: laut Police, sonst aus Wert 1914 × Faktor; null = unbekannt */
  wert: Decimal | null;
  herkunft: "police" | "wert1914" | null;
  /** Wert 1914 × Anpassungsfaktor, wenn beides erfasst ist */
  ausWert1914: Decimal | null;
  /** Summe laut Police weicht um mehr als SUMME_TOLERANZ_PROZENT vom Wert 1914 × Faktor ab */
  abweichung: Decimal | null;
}

export function versicherungssumme(p: Pick<PoliceDaten, "versicherungssumme" | "wert1914" | "anpassungsfaktor">): Summe {
  const ausWert1914 = p.wert1914 && p.anpassungsfaktor ? aufCent(p.wert1914.times(p.anpassungsfaktor)) : null;
  const wert = p.versicherungssumme ?? ausWert1914;
  let abweichung: Decimal | null = null;
  if (p.versicherungssumme && ausWert1914 && !p.versicherungssumme.isZero()) {
    const d = ausWert1914.minus(p.versicherungssumme);
    if (d.abs().dividedBy(p.versicherungssumme).times(100).greaterThan(SUMME_TOLERANZ_PROZENT)) abweichung = d;
  }
  return { wert, herkunft: p.versicherungssumme ? "police" : ausWert1914 ? "wert1914" : null, ausWert1914, abweichung };
}

/** Summe mit Kennzeichen, ob Teile fehlen (unbekannte Teile werden nie als 0 gezählt). */
export interface Teilsumme {
  summe: Decimal;
  bekannt: number;
  gesamt: number;
}
export const vollstaendig = (s: Teilsumme) => s.bekannt === s.gesamt;

export function summiere(werte: Array<Decimal | null>): Teilsumme {
  return werte.reduce<Teilsumme>((s, w) => (w ? { summe: s.summe.plus(w), bekannt: s.bekannt + 1, gesamt: s.gesamt + 1 } : { ...s, gesamt: s.gesamt + 1 }), { summe: dezimal(0), bekannt: 0, gesamt: 0 });
}

/** Prämie je m² und Jahr; null, wenn Fläche fehlt oder die Prämiensumme unvollständig ist. */
export function praemieJeQm(praemie: Teilsumme, flaeche: Decimal | null): Decimal | null {
  if (!flaeche || flaeche.isZero() || !vollstaendig(praemie) || praemie.gesamt === 0) return null;
  return praemie.summe.dividedBy(flaeche);
}

// ---------------------------------------------------------------------------
// Deckung

/** Policen, die für ein Haus gelten: eigene und Gesellschaftspolicen derselben Gesellschaft. */
export function policenFuerHaus<T extends Pick<PoliceDaten, "hausId" | "gesellschaftId">>(haus: { id: string; gesellschaftId: string }, policen: T[]): T[] {
  return policen.filter((p) => p.hausId === haus.id || (p.hausId === null && p.gesellschaftId === haus.gesellschaftId));
}

/** Deckt die Police die Art ab (eigene Police der Art oder eingeschlossenes Risiko einer Gebäudepolice)? */
export function decktArt(p: Pick<PoliceDaten, "art" | "risiken">, art: VersicherungArt, nurGewerbe = false): boolean {
  if (p.art === art) return true;
  if (art === "WOHNGEBAEUDE" && nurGewerbe && p.art === "GEWERBE_INHALT") return true;
  if (art === "ELEMENTAR" && GEBAEUDE_ARTEN.includes(p.art)) return p.risiken.elementar === true;
  if (art === "MIETAUSFALL" && GEBAEUDE_ARTEN.includes(p.art)) return p.risiken.mietausfall === true;
  return false;
}

export type DeckungErgebnis = "ok" | "fehlt" | "unklar";

export interface Deckung {
  art: VersicherungArt;
  /** Grund der Anforderung: Standard und/oder Kredite mit Auflage */
  standard: boolean;
  kreditIds: string[];
  ergebnis: DeckungErgebnis;
  policeIds: string[];
}

/** Pflichtdeckung, wenn kein Kredit mehr verlangt. */
export const STANDARD_PFLICHT: readonly VersicherungArt[] = ["WOHNGEBAEUDE", "HAFTPFLICHT"];

/**
 * Pflichtdeckung eines Hauses: Standard (Wohngebäude, Haftpflicht) und Arten aus den Auflagen der
 * Kredite, die das Haus belasten. „unklar“: nur Policen mit unbekanntem Ablauf decken die Art.
 */
export function pflichtdeckung(
  haus: { id: string; gesellschaftId: string; nurGewerbe: boolean },
  policen: PoliceDaten[],
  auflagen: Array<{ kreditId: string; art: VersicherungArt }>,
  stichtag: IsoDatum,
): Deckung[] {
  const anforderungen = new Map<VersicherungArt, { standard: boolean; kreditIds: string[] }>();
  for (const art of STANDARD_PFLICHT) anforderungen.set(art, { standard: true, kreditIds: [] });
  for (const a of auflagen) {
    const x = anforderungen.get(a.art) ?? { standard: false, kreditIds: [] };
    if (!x.kreditIds.includes(a.kreditId)) x.kreditIds.push(a.kreditId);
    anforderungen.set(a.art, x);
  }
  const eigene = policenFuerHaus(haus, policen);
  return [...anforderungen.entries()].map(([art, grund]) => {
    const passend = eigene.filter((p) => decktArt(p, art, haus.nurGewerbe));
    const aktiv = passend.filter((p) => policeAktiv(p, stichtag) === true);
    const unklar = passend.filter((p) => policeAktiv(p, stichtag) === null);
    const ergebnis: DeckungErgebnis = aktiv.length ? "ok" : unklar.length ? "unklar" : "fehlt";
    return { art, ...grund, ergebnis, policeIds: (aktiv.length ? aktiv : unklar).map((p) => p.id) };
  });
}

export function policeAktiv(p: PoliceDaten, stichtag: IsoDatum): boolean | null {
  if (p.beginn && p.beginn > stichtag) return false;
  const lz = laufzeit(p, stichtag);
  if (!lz.periodeEnde) return null;
  return lz.periodeEnde >= stichtag;
}

/**
 * Versicherungsnachweis für die Dokumenten-Checkliste: laufende Gebäudepolice des Hauses (bzw. der
 * Gesellschaft) mit dem jüngsten Stand; gültig bis zum Ende der laufenden Periode. Ohne Stand
 * und Beginn kein Nachweis (Datum unbekannt).
 */
export function gebaeudenachweis<T extends PoliceDaten & { stand: IsoDatum | null }>(
  haus: { id: string; gesellschaftId: string; nurGewerbe: boolean },
  policen: T[],
  stichtag: IsoDatum,
): { police: T; datum: IsoDatum; gueltigBis: IsoDatum } | null {
  let best: { police: T; datum: IsoDatum; gueltigBis: IsoDatum } | null = null;
  for (const p of policenFuerHaus(haus, policen)) {
    if (!decktArt(p, "WOHNGEBAEUDE", haus.nurGewerbe) || policeAktiv(p, stichtag) !== true) continue;
    const datum = p.stand ?? p.beginn;
    const ende = laufzeit(p, stichtag).periodeEnde;
    if (!datum || !ende) continue;
    if (!best || datum > best.datum) best = { police: p, datum, gueltigBis: ende };
  }
  return best;
}


// ---------------------------------------------------------------------------
// Unterversicherung (Richtwert)

export type Vergleichswert = { wert: Decimal; art: "wiederaufbauwert" | "gebaeudewert" | "gebaeudewertAbgeleitet"; stichtag: IsoDatum | null };

export interface Unterversicherung {
  summe: Decimal | null;
  vergleich: Vergleichswert | null;
  /** Versicherungssumme ÷ Vergleichswert in Prozent; null = unbekannt */
  quote: Decimal | null;
  /** Richtwert unterschritten (Quote unter 100 %) */
  hinweis: boolean;
}

/**
 * Vergleich der Versicherungssumme der aktiven Gebäudepolicen eines Hauses mit dem Wiederaufbauwert
 * (falls erfasst), sonst mit dem Gebäudewert laut Gutachten bzw. Verkehrswert − Bodenwert. Nur ein
 * Richtwert: Der Gebäudewert ist ein Zeitwert, die Versicherung deckt meist den Neuwert.
 */
export function unterversicherung(summen: Array<Decimal | null>, vergleich: Vergleichswert | null): Unterversicherung {
  const s = summiere(summen);
  const summe = s.gesamt > 0 && vollstaendig(s) ? s.summe : null;
  const quote = summe && vergleich && !vergleich.wert.isZero() ? summe.dividedBy(vergleich.wert).times(100) : null;
  return { summe, vergleich, quote, hinweis: !!quote && quote.lessThan(100) };
}

/** Vergleichswert: Wiederaufbauwert vor Gebäudewert laut Gutachten vor Verkehrswert − Bodenwert. */
export function vergleichswert(
  wiederaufbauwert: Decimal | null,
  gutachten: { stichtag: IsoDatum; gebaeudewert: Decimal | null; verkehrswert: Decimal; bodenwert: Decimal | null } | null,
): Vergleichswert | null {
  if (wiederaufbauwert) return { wert: wiederaufbauwert, art: "wiederaufbauwert", stichtag: null };
  if (!gutachten) return null;
  if (gutachten.gebaeudewert) return { wert: gutachten.gebaeudewert, art: "gebaeudewert", stichtag: gutachten.stichtag };
  if (gutachten.bodenwert) return { wert: gutachten.verkehrswert.minus(gutachten.bodenwert), art: "gebaeudewertAbgeleitet", stichtag: gutachten.stichtag };
  return null;
}

// ---------------------------------------------------------------------------
// Auflagen im Kreditvertrag

export interface AuflageDaten {
  id: string;
  kreditId: string;
  art: VersicherungArt;
  sicherungsscheinErforderlich: boolean;
  nachweisErsterTermin: IsoDatum | null;
  nachweisIntervallMonate: number | null;
}

export type AuflageMangel = "keinePolice" | "unklar" | "ohneSicherungsschein" | "nachweisFehlt";

export interface AuflagePruefung {
  auflage: AuflageDaten;
  hausId: string;
  mangel: AuflageMangel[];
  /** Policen, die die Art abdecken (aktiv bzw. mit unbekanntem Ablauf) */
  policeIds: string[];
  /** zuletzt fälliger Nachweistermin bis zum Stichtag */
  letzterTermin: IsoDatum | null;
  /** nächster Nachweistermin nach dem Stichtag */
  naechsterTermin: IsoDatum | null;
}

/** Nachweistermine einer Auflage im Zeitraum [von, bis]. */
export function nachweisTermine(a: AuflageDaten, von: IsoDatum, bis: IsoDatum): IsoDatum[] {
  if (!a.nachweisErsterTermin || !a.nachweisIntervallMonate) return [];
  return testTermine(a.nachweisErsterTermin, a.nachweisIntervallMonate, von, bis);
}

/**
 * Prüft eine Auflage für ein belastetes Haus: passende Police (aktiv), Sicherungsschein für die Bank
 * dieses Kredits (falls verlangt) und Nachweis an die Bank seit dem vorletzten Termin.
 */
export function pruefeAuflage(a: AuflageDaten, haus: { id: string; gesellschaftId: string; nurGewerbe: boolean }, policen: PoliceDaten[], stichtag: IsoDatum): AuflagePruefung {
  const passend = policenFuerHaus(haus, policen).filter((p) => decktArt(p, a.art, haus.nurGewerbe));
  const aktiv = passend.filter((p) => policeAktiv(p, stichtag) === true);
  const unklar = passend.filter((p) => policeAktiv(p, stichtag) === null);
  const relevant = aktiv.length ? aktiv : unklar;
  const mangel: AuflageMangel[] = [];
  if (relevant.length === 0) mangel.push("keinePolice");
  else if (!aktiv.length) mangel.push("unklar");
  const bezug = relevant.flatMap((p) => p.kredite.filter((k) => k.kreditId === a.kreditId));
  if (relevant.length && a.sicherungsscheinErforderlich && !bezug.some((k) => k.sicherungsschein)) mangel.push("ohneSicherungsschein");
  const letzter = a.nachweisErsterTermin && a.nachweisIntervallMonate ? letzterTesttermin(a.nachweisErsterTermin, a.nachweisIntervallMonate, stichtag) : null;
  const naechster = a.nachweisErsterTermin && a.nachweisIntervallMonate ? (testTermine(a.nachweisErsterTermin, a.nachweisIntervallMonate, plusTage(stichtag, 1), plusMonate(stichtag, a.nachweisIntervallMonate + 1))[0] ?? null) : null;
  if (relevant.length && letzter) {
    const ab = plusMonate(letzter, -a.nachweisIntervallMonate!);
    if (!bezug.some((k) => k.nachweisAnBankAm && k.nachweisAnBankAm > ab)) mangel.push("nachweisFehlt");
  }
  return { auflage: a, hausId: haus.id, mangel, policeIds: relevant.map((p) => p.id), letzterTermin: letzter, naechsterTermin: naechster };
}

/**
 * Sicherungsschein fehlt: Gebäudepolice (bzw. von einer Auflage verlangte Art) auf einem Haus, das
 * ein Bankkredit belastet, ohne Sicherungsschein für mindestens einen dieser Kredite.
 * Liefert die Kredite ohne Sicherungsschein.
 */
export function ohneSicherungsschein(p: PoliceDaten, bankKrediteDesHauses: string[], auflagenArten: (kreditId: string) => VersicherungArt[]): string[] {
  return bankKrediteDesHauses.filter((k) => {
    const relevant = p.art === "WOHNGEBAEUDE" || auflagenArten(k).includes(p.art);
    return relevant && !p.kredite.some((x) => x.kreditId === k && x.sicherungsschein);
  });
}

// ---------------------------------------------------------------------------
// Termine für Fristenkalender und Arbeitsliste

export type VersicherungsTerminArt = "ablauf" | "kuendigung" | "verpasst" | "ohneNachfolger";

/**
 * Termine einer Police: Ablauf (ohne Verlängerung), letzter Kündigungstermin (mit Verlängerung),
 * verpasster Kündigungstermin und Ablauf ohne Nachfolger (dringend, Datum in der Vergangenheit).
 * Abgelaufene Policen mit Nachfolger liefern nichts mehr.
 */
export function versicherungsTermine(b: PoliceBewertung, hatNachfolger: boolean, stichtag: IsoDatum): Array<{ art: VersicherungsTerminArt; datum: IsoDatum }> {
  const lz = b.laufzeit;
  if (b.status.includes("abgelaufen")) return hatNachfolger || !lz.periodeEnde ? [] : [{ art: "ohneNachfolger", datum: lz.periodeEnde }];
  const termine: Array<{ art: VersicherungsTerminArt; datum: IsoDatum }> = [];
  if (b.verpasst) termine.push({ art: "verpasst", datum: b.verpasst });
  if (lz.periodeEnde && !lz.verlaengertSich && lz.periodeEnde >= stichtag) termine.push({ art: "ablauf", datum: lz.periodeEnde });
  if (!b.verpasst && lz.kuendigungstermin) termine.push({ art: "kuendigung", datum: lz.kuendigungstermin.datum });
  return termine;
}
