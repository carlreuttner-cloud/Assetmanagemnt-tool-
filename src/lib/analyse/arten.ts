/**
 * Katalog der Analysen (Prompt 10): jede Analyse ist eine Berichtsart im bestehenden Berichtsrahmen
 * (`src/lib/bericht.ts`) mit Empfänger, Standardgliederung und vorbelegtem Zeitraum. Reine Daten und
 * Funktionen ohne Datenbank; Bezeichnungen stehen in `src/i18n` (`analysen.arten`, `analysen.abschnitte`).
 */
import { plusTage, type IsoDatum } from "../datum";

export const ANALYSE_ARTEN = ["JAHRESBERICHT", "HALBJAHRESBERICHT", "CASHFLOWANALYSE", "GESELLSCHAFTERBERICHT"] as const;
export type AnalyseArt = (typeof ANALYSE_ARTEN)[number];

/** Empfänger steuert Ton und Erklärungen im Text, nie die Zahlen. */
export const EMPFAENGER = ["INTERN", "GESELLSCHAFTER", "BANK"] as const;
export type Empfaenger = (typeof EMPFAENGER)[number];

export const VERGLEICHE = ["VORPERIODE", "PLAN", "BEIDES"] as const;
export type Vergleich = (typeof VERGLEICHE)[number];

/** Art des vorbelegten Zeitraums */
export type ZeitraumArt = "geschaeftsjahr" | "halbjahr" | "frei";

/** Abschnitte, die jede Analyse rahmen (Grundaufbau 5.1); fachliche Abschnitte je Art dazwischen. */
export const RAHMEN_VORNE = ["aufEinenBlick"] as const;
export const RAHMEN_HINTEN = ["risiken", "ausblick", "datenluecken", "anhang"] as const;

/**
 * Abschnitte, die schon gebaut sind. Fachliche Abschnitte kommen mit den Schritten 4–6 dazu; bis dahin
 * zeigt das Fenster sie als „folgt“ und lässt sie beim Erstellen weg.
 */
export const VERFUEGBARE_ABSCHNITTE: ReadonlySet<string> = new Set([
  "aufEinenBlick",
  "grundlagen",
  "ereignisse",
  "vermietung",
  "ertragslage",
  "finanzlage",
  "vermoegenslage",
  "planIst",
  "kapital",
  "instandhaltung",
  "cashflowRechenweg",
  "cashflowMonate",
  "cashflowDrs",
  "cashflowVorschau",
  "ausschuettungsfaehig",
  "cashflowKennzahlen",
  "brief",
  "jahrInZahlen",
  "kapitalkonto",
  "haeuser",
  "finanzierung",
  "cashflowKurz",
  "beschluesse",
  "risiken",
  "ausblick",
  "datenluecken",
  "anhang",
  // Kompaktform (Prompt 11)
  "kompaktBlick",
  "kompaktBrief",
  "kompaktVermietung",
  "kompaktFinanzierung",
  "kompaktErgebnis",
  "kompaktKapital",
]);

export interface AnalyseDefinition {
  art: AnalyseArt;
  empfaenger: Empfaenger;
  zeitraum: ZeitraumArt;
  /** fachliche Abschnitte in Standardreihenfolge (IDs, Titel in i18n) */
  abschnitte: readonly string[];
  /** Beschlussvorschläge zulässig (nur „Die Geschäftsführung schlägt vor …“) */
  beschluesse: boolean;
  prio: 1 | 2;
}

export const ANALYSEN: Record<AnalyseArt, AnalyseDefinition> = {
  JAHRESBERICHT: {
    art: "JAHRESBERICHT",
    empfaenger: "INTERN",
    zeitraum: "geschaeftsjahr",
    abschnitte: ["grundlagen", "ereignisse", "vermietung", "ertragslage", "finanzlage", "vermoegenslage", "planIst", "kapital", "instandhaltung"],
    beschluesse: false,
    prio: 1,
  },
  HALBJAHRESBERICHT: {
    art: "HALBJAHRESBERICHT",
    empfaenger: "INTERN",
    zeitraum: "halbjahr",
    abschnitte: ["ereignisse", "vermietung", "ertragslage", "finanzlage", "vermoegenslage", "planIst"],
    beschluesse: false,
    prio: 1,
  },
  CASHFLOWANALYSE: {
    art: "CASHFLOWANALYSE",
    empfaenger: "INTERN",
    zeitraum: "frei",
    abschnitte: ["cashflowRechenweg", "cashflowMonate", "cashflowDrs", "cashflowVorschau", "ausschuettungsfaehig", "cashflowKennzahlen"],
    beschluesse: false,
    prio: 1,
  },
  GESELLSCHAFTERBERICHT: {
    art: "GESELLSCHAFTERBERICHT",
    empfaenger: "GESELLSCHAFTER",
    zeitraum: "geschaeftsjahr",
    abschnitte: ["brief", "jahrInZahlen", "kapitalkonto", "haeuser", "vermietung", "finanzierung", "cashflowKurz", "beschluesse"],
    beschluesse: true,
    prio: 1,
  },
};

/** Form von Jahres- und Halbjahresbericht (Prompt 11): Kompakt (ca. 6 Seiten, Standard) oder ausführlich (Prompt 10). */
export const BERICHT_FORMEN = ["KOMPAKT", "AUSFUEHRLICH"] as const;

/** Seitenplan der Kompaktform: jede Seite ein Abschnitt, feste Reihenfolge, Seite 1 Pflicht. */
export const JAHRESBERICHT_KOMPAKT_SEITEN = ["kompaktBlick", "kompaktBrief", "kompaktVermietung", "kompaktFinanzierung", "kompaktErgebnis", "kompaktKapital"] as const;
export type KompaktSeite = (typeof JAHRESBERICHT_KOMPAKT_SEITEN)[number];
/** Halbjahresbericht kompakt: ohne Brief der Geschäftsführung (ca. 5 Seiten). */
export const HALBJAHRESBERICHT_KOMPAKT_SEITEN: readonly KompaktSeite[] = JAHRESBERICHT_KOMPAKT_SEITEN.filter((x) => x !== "kompaktBrief");

/** Arten mit Wahl der Form */
export const mitForm = (art: AnalyseArt) => art === "JAHRESBERICHT" || art === "HALBJAHRESBERICHT";

export const kompaktSeiten = (art: AnalyseArt): readonly KompaktSeite[] => (art === "HALBJAHRESBERICHT" ? HALBJAHRESBERICHT_KOMPAKT_SEITEN : JAHRESBERICHT_KOMPAKT_SEITEN);

export const istKompaktSeite = (id: string): id is KompaktSeite => (JAHRESBERICHT_KOMPAKT_SEITEN as readonly string[]).includes(id);

/**
 * Gewählte Seiten der Kompaktform: feste Reihenfolge des Seitenplans, nur Seiten der Art, Seite 1
 * („Auf einen Blick“) ist immer dabei. Ohne Wahl alle Seiten.
 */
export function kompaktGliederung(art: AnalyseArt, wahl: readonly string[] | null | undefined): KompaktSeite[] {
  const gewaehlt = new Set(wahl ?? kompaktSeiten(art));
  return kompaktSeiten(art).filter((id) => id === "kompaktBlick" || gewaehlt.has(id));
}

/** Standardgliederung einer Art: Rahmen vorne, fachliche Abschnitte, Rahmen hinten. */
export function standardGliederung(art: AnalyseArt): string[] {
  return [...RAHMEN_VORNE, ...ANALYSEN[art].abschnitte, ...RAHMEN_HINTEN];
}

/**
 * Gewählte Gliederung prüfen: nur bekannte Abschnitte der Art, keine doppelten, „Datenlücken“ und
 * „Anhang“ sind Pflicht (Nachvollziehbarkeit) und stehen immer am Ende.
 */
export function gliederung(art: AnalyseArt, wahl: readonly string[] | null | undefined): string[] {
  const erlaubt = new Set(standardGliederung(art));
  const pflicht = ["datenluecken", "anhang"];
  const liste = [...new Set((wahl ?? standardGliederung(art)).filter((id) => erlaubt.has(id) && !pflicht.includes(id)))];
  return [...liste, ...pflicht];
}

export interface Zeitraum {
  von: IsoDatum;
  bis: IsoDatum;
}

/** Vorperiode gleicher Länge: Geschäftsjahr → Vorjahr, Halbjahr → gleiches Halbjahr Vorjahr, sonst Vorjahreszeitraum. */
export function vorperiode(z: Zeitraum): Zeitraum {
  const minusJahr = (d: IsoDatum) => {
    const [j, m, t] = d.split("-").map(Number);
    // 29.02. → 28.02. im Vorjahr
    const tag = m === 2 && t === 29 ? 28 : t;
    return `${j - 1}-${String(m).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
  };
  const bisMonatsende = z.bis.slice(5) === "02-29" ? `${Number(z.bis.slice(0, 4)) - 1}-02-28` : minusJahr(z.bis);
  return { von: minusJahr(z.von), bis: bisMonatsende };
}

/**
 * Vorbelegter Zeitraum zur Art, bezogen auf `heute`: letztes abgeschlossenes Kalender-Geschäftsjahr,
 * letztes abgeschlossenes Halbjahr bzw. bei frei die letzten zwölf vollen Monate.
 * `gjBeginnMonat` = erster Monat des Geschäftsjahrs (1 = Kalenderjahr).
 */
export function standardZeitraum(art: AnalyseArt, heute: IsoDatum, gjBeginnMonat = 1): Zeitraum {
  const [j, m] = heute.split("-").map(Number);
  const iso = (jahr: number, monat: number, tag: number) => `${jahr}-${String(monat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
  const monatsAnfang = (jahr: number, monat: number) => iso(jahr + Math.floor((monat - 1) / 12), ((monat - 1) % 12) + 1, 1);
  const art_ = ANALYSEN[art].zeitraum;
  // Beginn des laufenden Geschäftsjahrs
  const gjJahr = m >= gjBeginnMonat ? j : j - 1;
  const laufendBeginn = monatsAnfang(gjJahr, gjBeginnMonat);
  if (art_ === "geschaeftsjahr") {
    const von = monatsAnfang(gjJahr - 1, gjBeginnMonat);
    return { von, bis: plusTage(laufendBeginn, -1) };
  }
  if (art_ === "halbjahr") {
    const mitte = monatsAnfang(gjJahr, gjBeginnMonat + 6);
    // Halbjahresbericht = erstes Halbjahr des Geschäftsjahrs: das laufende, sobald es abgeschlossen ist, sonst das des Vorjahres
    if (heute >= mitte) return { von: laufendBeginn, bis: plusTage(mitte, -1) };
    return { von: monatsAnfang(gjJahr - 1, gjBeginnMonat), bis: plusTage(monatsAnfang(gjJahr - 1, gjBeginnMonat + 6), -1) };
  }
  const bis = plusTage(iso(j, m, 1), -1);
  return { von: monatsAnfang(j - 1, m), bis };
}
