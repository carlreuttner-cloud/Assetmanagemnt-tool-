/**
 * „So bekommst du diese Zahl“ (Teil 3): zentrale Tabelle je Ausgangswert. Für jedes Feld steht hier
 * an einer Stelle, aus welchen Dokumenten der Wert am besten kommt, wer diese Dokumente meist hat,
 * wo der Wert gespeichert wird und wie wichtig er ist (welche Kennzahlen ohne ihn „unbekannt“ bleiben).
 * Alle Ansichten (Hinweis am Wert, Seite „Wert nachtragen“, Übersicht „Fehlende Daten“) lesen nur
 * diese Tabelle. Reine Definitionen ohne Datenbank; Texte in src/i18n (`datenhilfe`).
 */
import type { Bereich } from "./auth/rechte";
import type { BearbeitbareTabelle } from "./bearbeiten";
import type { Kategorie, AbsenderArt } from "./dokument-vorschlag";
import type { LueckenArt } from "./kennzahlen";

/** Dokumentarten, aus denen ein Wert kommen kann (Bezeichnungen in `t.datenhilfe.dokumente`). */
export type HilfeDokument =
  | "gutachten"
  | "bankbewertung"
  | "kaufvertrag"
  | "anlagenverzeichnis"
  | "saldenbestaetigung"
  | "kontoauszug"
  | "jahresabschluss"
  | "darlehensvertrag"
  | "tilgungsplan"
  | "zinsanpassung"
  | "mieterliste"
  | "wohnflaechenberechnung"
  | "grundriss"
  | "mietvertrag"
  | "bodenrichtwert"
  | "vermietungsangebot"
  | "hvAbrechnung"
  | "wegAbrechnung"
  | "hausbudget"
  | "notarrechnung"
  | "grunderwerbsteuerbescheid"
  | "maklerrechnung"
  | "hvAbsprache";

/** Objekt, an dem der Wert hängt. */
export type HilfeBezug = "haus" | "kredit" | "einheit";

/** Wie ein Wert gespeichert wird: als Feld eines Datensatzes, als Verkehrswert mit Stichtag oder als belegter Saldo. */
export type HilfeZiel =
  | { art: "feld"; tabelle: BearbeitbareTabelle; feld: string }
  | { art: "verkehrswert" }
  | { art: "saldo" }
  /** Wert gehört in eine eigene Erfassung (z. B. Gutachten); dort nachtragen */
  | { art: "erfassung"; pfad: (id: string) => string };

export type HilfeTyp = "betrag" | "prozent" | "datum" | "flaeche";

/** Kennzahlen, die ohne den Wert unbekannt bleiben (Bezeichnungen in `t.datenhilfe.kennzahlen`). */
export type HilfeKennzahl =
  | "ltv"
  | "eigenkapital"
  | "mietrendite"
  | "beleihungsreserve"
  | "bruttoanfangsrendite"
  | "kaufpreisfaktor"
  | "restschuld"
  | "dscr"
  | "icr"
  | "debtYield"
  | "kapitaldienst"
  | "zinsrisiko"
  | "refinanzierung"
  | "leerstand"
  | "mieteJeQm"
  | "vollvermietung"
  | "gebaeudewert"
  | "afa"
  | "noi"
  | "niy"
  | "noiRendite"
  | "debtYieldNoi"
  | "cashflow"
  | "leverageSpread"
  | "hvVerfuegbar";

export interface HilfeEintrag {
  bezug: HilfeBezug;
  typ: HilfeTyp;
  /** Wert gilt zu einem Stichtag (Verkehrswert, Saldo): Stichtag ist Pflicht */
  mitStichtag: boolean;
  /** Beste Quelldokumente, das beste zuerst */
  dokumente: readonly HilfeDokument[];
  /** Wer das Dokument meist hat */
  inhaber: readonly AbsenderArt[];
  /** Kategorie, unter der ein hier hochgeladenes Dokument abgelegt wird */
  kategorie: Kategorie;
  ziel: HilfeZiel;
  /** Recht „schreiben“ in diesem Bereich nötig */
  bereich: Bereich;
  /** Welche Kennzahlen ohne den Wert unbekannt bleiben */
  blockiert: readonly HilfeKennzahl[];
  /** 1 (gering) bis 5 (sehr wichtig): Grundlage der Sortierung in „Fehlende Daten“ */
  gewicht: 1 | 2 | 3 | 4 | 5;
}

export const DATENHILFE = {
  verkehrswert: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: true,
    dokumente: ["gutachten", "bankbewertung"],
    inhaber: ["GUTACHTER", "BANK"],
    kategorie: "Verkehrswertgutachten",
    ziel: { art: "verkehrswert" },
    bereich: "haeuser",
    blockiert: ["ltv", "eigenkapital", "mietrendite", "beleihungsreserve", "gebaeudewert"],
    gewicht: 5,
  },
  restschuld: {
    bezug: "kredit",
    typ: "betrag",
    mitStichtag: true,
    dokumente: ["saldenbestaetigung", "kontoauszug", "jahresabschluss"],
    inhaber: ["BANK", "STEUERBERATER"],
    kategorie: "Saldenbestätigung",
    ziel: { art: "saldo" },
    bereich: "gesellschaften",
    blockiert: ["restschuld", "ltv", "eigenkapital", "beleihungsreserve", "refinanzierung"],
    gewicht: 5,
  },
  kapitaldienst: {
    bezug: "kredit",
    typ: "betrag",
    mitStichtag: false,
    // Kapitaldienst = Zins- und Tilgungsbuchungen der letzten 12 Monate; sonst Hochrechnung aus Restschuld und Zinssatz.
    dokumente: ["kontoauszug", "tilgungsplan", "darlehensvertrag"],
    inhaber: ["BANK"],
    kategorie: "Kontoauszug",
    ziel: { art: "erfassung", pfad: (id) => `/gesellschaften/kredite/${id}#buchungen` },
    bereich: "gesellschaften",
    blockiert: ["kapitaldienst", "dscr", "icr"],
    gewicht: 4,
  },
  sollzins: {
    bezug: "kredit",
    typ: "prozent",
    mitStichtag: false,
    dokumente: ["darlehensvertrag", "zinsanpassung", "kontoauszug"],
    inhaber: ["BANK"],
    kategorie: "Darlehensvertrag",
    ziel: { art: "feld", tabelle: "Kredit", feld: "sollzins" },
    bereich: "gesellschaften",
    blockiert: ["kapitaldienst", "icr", "zinsrisiko"],
    gewicht: 4,
  },
  zinsbindung: {
    bezug: "kredit",
    typ: "datum",
    mitStichtag: false,
    dokumente: ["darlehensvertrag", "zinsanpassung"],
    inhaber: ["BANK"],
    kategorie: "Darlehensvertrag",
    ziel: { art: "feld", tabelle: "Kredit", feld: "zinsbindungBis" },
    bereich: "gesellschaften",
    blockiert: ["zinsrisiko", "refinanzierung"],
    gewicht: 3,
  },
  laufzeit: {
    bezug: "kredit",
    typ: "datum",
    mitStichtag: false,
    dokumente: ["darlehensvertrag"],
    inhaber: ["BANK"],
    kategorie: "Darlehensvertrag",
    ziel: { art: "feld", tabelle: "Kredit", feld: "laufzeitBis" },
    bereich: "gesellschaften",
    blockiert: ["refinanzierung"],
    gewicht: 2,
  },
  kaufpreis: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: false,
    dokumente: ["kaufvertrag", "anlagenverzeichnis"],
    inhaber: ["NOTAR", "STEUERBERATER"],
    kategorie: "Kaufvertrag",
    ziel: { art: "feld", tabelle: "Haus", feld: "kaufpreis" },
    bereich: "haeuser",
    blockiert: ["bruttoanfangsrendite", "kaufpreisfaktor", "afa"],
    gewicht: 3,
  },
  kaufdatum: {
    bezug: "haus",
    typ: "datum",
    mitStichtag: false,
    dokumente: ["kaufvertrag"],
    inhaber: ["NOTAR"],
    kategorie: "Kaufvertrag",
    ziel: { art: "feld", tabelle: "Haus", feld: "kaufdatum" },
    bereich: "haeuser",
    blockiert: ["afa"],
    gewicht: 1,
  },
  bodenwert: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: true,
    dokumente: ["gutachten", "bodenrichtwert"],
    inhaber: ["GUTACHTER", "BEHOERDE"],
    kategorie: "Verkehrswertgutachten",
    ziel: { art: "erfassung", pfad: (id) => `/haeuser/${id}/gutachten` },
    bereich: "haeuser",
    blockiert: ["gebaeudewert", "afa"],
    gewicht: 2,
  },
  erwarteteMiete: {
    bezug: "einheit",
    typ: "betrag",
    mitStichtag: false,
    dokumente: ["mieterliste", "vermietungsangebot"],
    inhaber: ["HAUSVERWALTUNG"],
    kategorie: "Mietvertrag",
    ziel: { art: "feld", tabelle: "Einheit", feld: "erwarteteMiete" },
    bereich: "haeuser",
    blockiert: ["vollvermietung"],
    gewicht: 2,
  },
  flaeche: {
    bezug: "einheit",
    typ: "flaeche",
    mitStichtag: false,
    dokumente: ["mieterliste", "wohnflaechenberechnung", "grundriss", "mietvertrag"],
    inhaber: ["HAUSVERWALTUNG", "GUTACHTER"],
    kategorie: "Mietvertrag",
    ziel: { art: "feld", tabelle: "Einheit", feld: "flaeche" },
    bereich: "haeuser",
    blockiert: ["leerstand", "mieteJeQm"],
    gewicht: 3,
  },
  bewirtschaftung: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: false,
    // Je Kalenderjahr und Kostenart (Verwaltung, Instandhaltung, nicht umlagefähige Betriebskosten, Sonstiges)
    dokumente: ["hvAbrechnung", "wegAbrechnung", "hausbudget"],
    inhaber: ["HAUSVERWALTUNG", "STEUERBERATER"],
    kategorie: "Mietvertrag",
    ziel: { art: "erfassung", pfad: (id) => `/haeuser/${id}#bewirtschaftung` },
    bereich: "haeuser",
    blockiert: ["noi", "niy", "noiRendite", "debtYieldNoi", "cashflow", "leverageSpread"],
    gewicht: 3,
  },
  kaufnebenkosten: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: false,
    dokumente: ["notarrechnung", "grunderwerbsteuerbescheid", "maklerrechnung", "anlagenverzeichnis"],
    inhaber: ["NOTAR", "BEHOERDE", "STEUERBERATER"],
    kategorie: "Kaufvertrag",
    ziel: { art: "feld", tabelle: "Haus", feld: "kaufnebenkosten" },
    bereich: "haeuser",
    blockiert: ["niy"],
    gewicht: 1,
  },
  // Mindestbestand je HV-Konto: Absprache mit der Hausverwaltung (keine Messung); leer = nicht festgelegt.
  mindestbestandHv: {
    bezug: "haus",
    typ: "betrag",
    mitStichtag: false,
    dokumente: ["hvAbsprache"],
    inhaber: ["HAUSVERWALTUNG"],
    kategorie: "Mietvertrag",
    ziel: { art: "erfassung", pfad: (id) => `/haeuser/${id}#hv-konten` },
    bereich: "haeuser",
    blockiert: ["hvVerfuegbar"],
    gewicht: 1,
  },
} as const satisfies Record<string, HilfeEintrag>;

export type HilfeFeld = keyof typeof DATENHILFE;

export const HILFE_FELDER = Object.keys(DATENHILFE) as HilfeFeld[];

export function istHilfeFeld(feld: string): feld is HilfeFeld {
  return feld in DATENHILFE;
}

export function hilfeEintrag(feld: HilfeFeld): HilfeEintrag {
  return DATENHILFE[feld];
}

/** Welches Hilfe-Feld zu einer Lücke der Kennzahlen gehört. */
export const LUECKE_ZU_FELD: Partial<Record<LueckenArt, HilfeFeld>> = {
  verkehrswert: "verkehrswert",
  kaufpreis: "kaufpreis",
  restschuld: "restschuld",
  kapitaldienst: "kapitaldienst",
  erwarteteMiete: "erwarteteMiete",
  bewirtschaftung: "bewirtschaftung",
  kaufnebenkosten: "kaufnebenkosten",
};

/** Verweis auf die Stelle, an der ein bestimmter Wert nachgetragen wird. */
export interface HilfeVerweis {
  feld: HilfeFeld;
  /** ID des Hauses, Kredits bzw. der Einheit; fehlt sie, wird nur der Hinweis gezeigt */
  id?: string;
}

/** Seite „Wert nachtragen“ für ein Objekt (Hochladen oder Selbst eingeben). */
export function hilfePfad(v: HilfeVerweis & { id: string }, abschnitt?: "hochladen" | "eingeben"): string {
  return `/datenhilfe/${v.feld}/${encodeURIComponent(v.id)}${abschnitt ? `#${abschnitt}` : ""}`;
}

/** Rang zum Sortieren fehlender Werte: Gewicht zuerst, dann Anzahl blockierter Kennzahlen. */
export function wichtigkeit(feld: HilfeFeld): number {
  const e = hilfeEintrag(feld);
  return e.gewicht * 100 + e.blockiert.length;
}
