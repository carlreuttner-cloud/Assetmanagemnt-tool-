/**
 * Vertragsauslese (reine Funktionen): Mietverträge, Kreditverträge, Gutachten und Versicherungspolicen werden nach festen Feldern
 * durchsucht. Die KI liefert je Feld nur einen Vorschlag mit Fundstelle (Seite und wörtliches
 * Zitat). Der Code prüft jeden Vorschlag:
 * 1. Feld bekannt, Wert im Format und Bereich des Feldes (Datum, Betrag, Prozent, Text),
 * 2. das Zitat steht wirklich auf der genannten Seite des Dokuments (sonst verworfen),
 * 3. bei Datum, Betrag und Prozent steht der Wert auch im Zitat (sonst Warnung).
 * Übernommen wird nur, was ein Benutzer bestätigt. Gerechnet wird nicht: Die KI liest ab.
 */
import { z } from "zod";
import { istIsoDatum, type IsoDatum } from "./datum";
import { dezimal, type Decimal } from "./geld";

export const AUSLESE_VERSION = 1;

export type VertragsArt = "MIETVERTRAG" | "KREDITVERTRAG" | "GUTACHTEN" | "VERSICHERUNG";
/** `zahl`: Zahl ohne Einheit (z. B. Monate, Anpassungsfaktor) */
export type FeldTyp = "datum" | "betrag" | "prozent" | "zahl" | "text";

/**
 * Felder je Vertragsart. `spalte`: wird bei Übernahme zusätzlich in diese Spalte geschrieben
 * (Mietverhältnis bzw. Kredit); ohne Spalte nur als Vertragsangabe mit Quelle.
 * Die Anfangsmiete wird bewusst nicht in die Soll-Miete geschrieben, weil spätere Erhöhungen
 * sonst überschrieben würden.
 */
export const FELDER: Record<VertragsArt, ReadonlyArray<{ feld: string; typ: FeldTyp; spalte?: string; min?: number; max?: number; ganzzahl?: boolean }>> = {
  MIETVERTRAG: [
    { feld: "beginn", typ: "datum", spalte: "beginn" },
    { feld: "ende", typ: "datum", spalte: "ende" },
    { feld: "anfangsmiete", typ: "betrag", min: 0, max: 10_000_000 },
    { feld: "laufzeit", typ: "text" },
    { feld: "indexierung", typ: "text" },
    { feld: "staffel", typ: "text" },
    { feld: "optionen", typ: "text" },
    { feld: "optionEnde", typ: "datum", spalte: "optionEnde" },
    { feld: "kuendigungsfrist", typ: "text" },
  ],
  KREDITVERTRAG: [
    { feld: "ursprungsbetrag", typ: "betrag", spalte: "ursprungsbetrag", min: 0, max: 10_000_000_000 },
    { feld: "sollzins", typ: "prozent", spalte: "sollzins", min: 0, max: 30 },
    { feld: "referenzzins", typ: "text", spalte: "referenzzins" },
    { feld: "marge", typ: "prozent", spalte: "marge", min: -5, max: 15 },
    { feld: "zinsbindungBis", typ: "datum", spalte: "zinsbindungBis" },
    { feld: "laufzeitBis", typ: "datum", spalte: "laufzeitBis" },
    { feld: "sondertilgung", typ: "text" },
    { feld: "sicherheiten", typ: "text" },
  ],
  // Verkehrswertgutachten: Werte „laut Gutachten“; der Verkehrswert selbst wird nur abgeglichen,
  // weil er mit dem Verkehrswert-Verlauf verknüpft ist und dort gepflegt wird.
  GUTACHTEN: [
    { feld: "verkehrswert", typ: "betrag", min: 0, max: 10_000_000_000 },
    { feld: "bodenwert", typ: "betrag", spalte: "bodenwert", min: 0, max: 10_000_000_000 },
    { feld: "gebaeudewert", typ: "betrag", spalte: "gebaeudewert", min: 0, max: 10_000_000_000 },
    { feld: "ertragswert", typ: "betrag", spalte: "ertragswert", min: 0, max: 10_000_000_000 },
    { feld: "sachwert", typ: "betrag", spalte: "sachwert", min: 0, max: 10_000_000_000 },
    { feld: "rohertragJahr", typ: "betrag", spalte: "rohertragJahr", min: 0, max: 1_000_000_000 },
    { feld: "reinertragJahr", typ: "betrag", spalte: "reinertragJahr", min: 0, max: 1_000_000_000 },
    { feld: "liegenschaftszins", typ: "prozent", spalte: "liegenschaftszins", min: 0, max: 15 },
  ],
  // Versicherungspolice oder Nachtrag: Werte gelten danach „laut Police“ bzw. „laut Nachtrag“ (Quelle je Feld).
  VERSICHERUNG: [
    { feld: "versicherer", typ: "text", spalte: "versicherer" },
    { feld: "policennummer", typ: "text", spalte: "policennummer" },
    { feld: "versicherungsnehmer", typ: "text", spalte: "versicherungsnehmer" },
    { feld: "versicherungsbeginn", typ: "datum", spalte: "beginn" },
    { feld: "versicherungsablauf", typ: "datum", spalte: "ablauf" },
    { feld: "kuendigungsfristMonate", typ: "zahl", spalte: "kuendigungsfristMonate", min: 0, max: 36, ganzzahl: true },
    { feld: "verlaengerung", typ: "text" },
    { feld: "versicherungssumme", typ: "betrag", spalte: "versicherungssumme", min: 0, max: 10_000_000_000 },
    { feld: "wert1914", typ: "betrag", spalte: "wert1914", min: 0, max: 1_000_000_000 },
    { feld: "anpassungsfaktor", typ: "zahl", spalte: "anpassungsfaktor", min: 1, max: 100 },
    { feld: "selbstbehalt", typ: "betrag", spalte: "selbstbehalt", min: 0, max: 100_000_000 },
    { feld: "jahrespraemie", typ: "betrag", spalte: "jahrespraemie", min: 0, max: 100_000_000 },
    { feld: "risiken", typ: "text" },
    { feld: "mietausfallMonate", typ: "zahl", spalte: "mietausfallMonate", min: 1, max: 60, ganzzahl: true },
  ],
};

export const COVENANT_KENNZAHLEN = ["LTV", "DSCR", "ICR"] as const;
export const MAX_ZITAT = 400;
export const MAX_TEXTWERT = 600;
/** Höchstens so viele Zeichen Dokumenttext gehen an die KI (rund 60 Seiten). */
export const MAX_ZEICHEN = 180_000;

export function feldDefinition(art: VertragsArt, feld: string) {
  return FELDER[art].find((f) => f.feld === feld) ?? null;
}

// ---------------------------------------------------------------------------
// Antwortformat der KI
// ---------------------------------------------------------------------------

export function ausleseSchema(art: VertragsArt) {
  const fundstelle = {
    seite: { type: "integer", description: "Seitennummer ab 1, wie im Dokument markiert" },
    zitat: { type: "string", description: "Wörtliches Zitat (ein Satz oder eine Zeile) von dieser Seite, das den Wert belegt" },
  };
  const schema: Record<string, unknown> = {
    type: "object",
    additionalProperties: false,
    required: ["vorschlaege", "covenants", "nichtGefunden", "zusammenfassung"],
    properties: {
      vorschlaege: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["feld", "wert", "seite", "zitat", "hinweis"],
          properties: { feld: { type: "string", enum: FELDER[art].map((f) => f.feld) }, wert: { type: "string" }, ...fundstelle, hinweis: { type: "string" } },
        },
      },
      covenants: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["kennzahl", "vergleich", "schwellenwert", "seite", "zitat"],
          properties: {
            kennzahl: { type: "string", enum: [...COVENANT_KENNZAHLEN] },
            vergleich: { type: "string", enum: ["HOECHSTENS", "MINDESTENS"] },
            schwellenwert: { type: "string" },
            ...fundstelle,
          },
        },
      },
      nichtGefunden: { type: "array", items: { type: "string", enum: FELDER[art].map((f) => f.feld) } },
      zusammenfassung: { type: "string" },
    },
  };
  return schema;
}

const vorschlagRoh = z.object({ feld: z.string(), wert: z.string(), seite: z.number().int(), zitat: z.string(), hinweis: z.string().default("") });
const covenantRoh = z.object({ kennzahl: z.string(), vergleich: z.enum(["HOECHSTENS", "MINDESTENS"]), schwellenwert: z.string(), seite: z.number().int(), zitat: z.string() });
const antwortRoh = z.object({
  vorschlaege: z.array(vorschlagRoh),
  covenants: z.array(covenantRoh).default([]),
  nichtGefunden: z.array(z.string()).default([]),
  zusammenfassung: z.string().default(""),
});

// ---------------------------------------------------------------------------
// Prüfung
// ---------------------------------------------------------------------------

export type Pruefung = "ok" | "wertNichtImZitat";
export type VerwurfGrund = "unbekanntesFeld" | "format" | "bereich" | "zitatNichtGefunden" | "doppelt" | "leer";

export type GeprueftVorschlag = { feld: string; typ: FeldTyp; wert: string; seite: number; zitat: string; hinweis: string; pruefung: Pruefung };
export type GeprueftCovenant = { kennzahl: string; vergleich: "HOECHSTENS" | "MINDESTENS"; schwellenwert: string; seite: number; zitat: string; pruefung: Pruefung };
export type Verworfen = { feld: string; wert: string; grund: VerwurfGrund; seite: number | null };

export interface GepruefteAuslese {
  version: number;
  art: VertragsArt;
  seitenAnzahl: number;
  /** true, wenn nicht der ganze Text an die KI ging (MAX_ZEICHEN) */
  gekuerzt: boolean;
  vorschlaege: GeprueftVorschlag[];
  covenants: GeprueftCovenant[];
  verworfen: Verworfen[];
  nichtGefunden: string[];
  zusammenfassung: string;
}

/** Vergleichbare Schreibweise: Kleinbuchstaben, Trennstriche am Zeilenende entfernt, Leerraum vereinheitlicht. */
export function normalisiere(text: string): string {
  return text
    .replace(/­/g, "")
    .replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2")
    .replace(/[„“”"«»]/g, '"')
    .replace(/[‚‘’']/g, "'")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Seite (ab 1), auf der das Zitat steht: zuerst die genannte, sonst die erste passende; null = nirgends. */
export function findeZitat(seiten: string[], seite: number, zitat: string): number | null {
  // Auslassungspunkte und ein Trennstrich am Ende (Zeile endet mitten im Wort) zählen nicht.
  const z = normalisiere(zitat)
    .replace(/^\.{3}|\.{3}$|…/g, "")
    .trim()
    .replace(/(\p{L})-$/u, "$1");
  if (z.length < 4) return null;
  const auf = (n: number) => n >= 1 && n <= seiten.length && normalisiere(seiten[n - 1]).includes(z);
  if (auf(seite)) return seite;
  for (let n = 1; n <= seiten.length; n++) if (auf(n)) return n;
  return null;
}

const MONATE = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];

/** Liest eine Zahl in deutscher Schreibweise ("1.234,56", "3,25", "1234.5"). */
export function leseZahl(text: string): Decimal | null {
  const t = text.trim().replace(/\s|€|%|eur(o)?/gi, "");
  if (!/^-?[\d.,]+$/.test(t)) return null;
  let n: string;
  if (t.includes(",")) n = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) n = t.replace(/\./g, "");
  else n = t;
  if (!/^-?\d+(\.\d+)?$/.test(n)) return null;
  return dezimal(n);
}

/** Alle Zahlen eines Textes in deutscher Schreibweise. */
function zahlenIn(text: string): Decimal[] {
  return [...text.matchAll(/-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?|-?\d+\.\d+/g)].flatMap((m) => {
    const d = leseZahl(m[0]);
    return d ? [d] : [];
  });
}

/** Steht der Wert (Datum, Betrag, Prozent) im Zitat? Bei Text immer ja. */
export function wertImZitat(typ: FeldTyp, wert: string, zitat: string): boolean {
  const z = normalisiere(zitat);
  if (typ === "text") return true;
  if (typ === "datum") {
    const [j, m, t] = wert.split("-").map(Number);
    const formen = [
      `${String(t).padStart(2, "0")}.${String(m).padStart(2, "0")}.${j}`,
      `${t}.${m}.${j}`,
      `${String(t).padStart(2, "0")}.${String(m).padStart(2, "0")}.${String(j).slice(2)}`,
      `${t}. ${MONATE[m - 1]} ${j}`,
      `${String(t).padStart(2, "0")}. ${MONATE[m - 1]} ${j}`,
    ];
    return formen.some((f) => z.replace(/(\d)\.\s+(\d)/g, "$1.$2").includes(f));
  }
  const w = leseZahl(wert);
  return w !== null && zahlenIn(z).some((x) => x.equals(w));
}

/** Prüft und vereinheitlicht einen Wert; null = Format oder Bereich falsch. */
export function pruefeWert(typ: FeldTyp, roh: string, min?: number, max?: number, ganzzahl = false): { wert: string } | { grund: VerwurfGrund } {
  const w = roh.trim();
  if (w === "") return { grund: "leer" };
  if (typ === "text") return w.length <= MAX_TEXTWERT ? { wert: w } : { grund: "format" };
  if (typ === "datum") return istIsoDatum(w) ? { wert: w } : { grund: "format" };
  const d = leseZahl(w);
  if (!d) return { grund: "format" };
  if (typ === "zahl" && ganzzahl && !d.isInteger()) return { grund: "format" };
  if ((min !== undefined && d.lessThan(min)) || (max !== undefined && d.greaterThan(max))) return { grund: "bereich" };
  return { wert: d.toFixed() };
}

/** Prüft die Antwort der KI gegen die Seiten des Dokuments. Wirft bei falschem Format. */
export function pruefeAuslese(json: unknown, art: VertragsArt, seiten: string[], gekuerzt: boolean): GepruefteAuslese {
  const a = antwortRoh.parse(json);
  const vorschlaege: GeprueftVorschlag[] = [];
  const verworfen: Verworfen[] = [];

  for (const v of a.vorschlaege) {
    const def = feldDefinition(art, v.feld);
    const zitat = v.zitat.trim().slice(0, MAX_ZITAT);
    if (!def) {
      verworfen.push({ feld: v.feld, wert: v.wert, grund: "unbekanntesFeld", seite: v.seite });
      continue;
    }
    const geprueft = pruefeWert(def.typ, v.wert, def.min, def.max, def.ganzzahl);
    if ("grund" in geprueft) {
      verworfen.push({ feld: v.feld, wert: v.wert, grund: geprueft.grund, seite: v.seite });
      continue;
    }
    const seite = findeZitat(seiten, v.seite, zitat);
    if (seite === null) {
      verworfen.push({ feld: v.feld, wert: geprueft.wert, grund: "zitatNichtGefunden", seite: v.seite });
      continue;
    }
    if (vorschlaege.some((x) => x.feld === v.feld)) {
      verworfen.push({ feld: v.feld, wert: geprueft.wert, grund: "doppelt", seite });
      continue;
    }
    vorschlaege.push({
      feld: v.feld,
      typ: def.typ,
      wert: geprueft.wert,
      seite,
      zitat,
      hinweis: v.hinweis.trim().slice(0, 300),
      pruefung: wertImZitat(def.typ, geprueft.wert, zitat) ? "ok" : "wertNichtImZitat",
    });
  }

  const covenants: GeprueftCovenant[] = [];
  if (art === "KREDITVERTRAG") {
    for (const c of a.covenants) {
      const kennzahl = c.kennzahl.trim().toUpperCase();
      const zitat = c.zitat.trim().slice(0, MAX_ZITAT);
      const feld = `covenant:${kennzahl}`;
      if (!(COVENANT_KENNZAHLEN as readonly string[]).includes(kennzahl)) {
        verworfen.push({ feld, wert: c.schwellenwert, grund: "unbekanntesFeld", seite: c.seite });
        continue;
      }
      const geprueft = pruefeWert("prozent", c.schwellenwert, 0, kennzahl === "LTV" ? 200 : 20);
      if ("grund" in geprueft) {
        verworfen.push({ feld, wert: c.schwellenwert, grund: geprueft.grund, seite: c.seite });
        continue;
      }
      const seite = findeZitat(seiten, c.seite, zitat);
      if (seite === null) {
        verworfen.push({ feld, wert: geprueft.wert, grund: "zitatNichtGefunden", seite: c.seite });
        continue;
      }
      covenants.push({ kennzahl, vergleich: c.vergleich, schwellenwert: geprueft.wert, seite, zitat, pruefung: wertImZitat("prozent", c.schwellenwert, zitat) ? "ok" : "wertNichtImZitat" });
    }
  }

  const bekannt = new Set(FELDER[art].map((f) => f.feld));
  const nichtGefunden = [...new Set(a.nichtGefunden)].filter((f) => bekannt.has(f) && !vorschlaege.some((v) => v.feld === f));
  return { version: AUSLESE_VERSION, art, seitenAnzahl: seiten.length, gekuerzt, vorschlaege, covenants, verworfen, nichtGefunden, zusammenfassung: a.zusammenfassung.trim().slice(0, 1500) };
}

/** Dokumenttext für die KI: Seiten mit Markierung, höchstens MAX_ZEICHEN. */
export function dokumentAlsText(seiten: string[]): { text: string; gekuerzt: boolean } {
  const teile: string[] = [];
  let laenge = 0;
  let gekuerzt = false;
  for (let i = 0; i < seiten.length; i++) {
    const teil = `=== Seite ${i + 1} ===\n${seiten[i]}`;
    if (laenge + teil.length > MAX_ZEICHEN) {
      gekuerzt = true;
      break;
    }
    teile.push(teil);
    laenge += teil.length;
  }
  return { text: teile.join("\n\n"), gekuerzt };
}

// ---------------------------------------------------------------------------
// Beispielauslese ohne KI (Entwicklung ohne API-Schlüssel)
// ---------------------------------------------------------------------------

const DATUM = /(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/;
/** Zuerst Zahlen mit Nachkommastellen ("2.450,00", "3,15"), sonst ganze Zahlen. */
const ZAHL_KOMMA = /(\d{1,3}(?:\.\d{3})*,\d+)/;
const ZAHL = /(\d{1,3}(?:\.\d{3})+|\d+)(?![.,]?\d)/;
const zahlIn = (text: string) => (ZAHL_KOMMA.exec(text) ?? ZAHL.exec(text))?.[1] ?? null;

type Regel = { feld: string; stichwort: RegExp; wert: "datum" | "zahl" | "zeile" };
const REGELN: Record<VertragsArt, Regel[]> = {
  MIETVERTRAG: [
    { feld: "beginn", stichwort: /mietbeginn|beginnt am|mietverhältnis beginnt/i, wert: "datum" },
    { feld: "ende", stichwort: /endet am|befristet bis|abgeschlossen bis|mietende/i, wert: "datum" },
    { feld: "laufzeit", stichwort: /verlängert sich/i, wert: "zeile" },
    { feld: "anfangsmiete", stichwort: /nettokaltmiete|grundmiete|nettomiete/i, wert: "zahl" },
    { feld: "indexierung", stichwort: /verbraucherpreisindex|indexmiete|wertsicherung/i, wert: "zeile" },
    { feld: "staffel", stichwort: /staffelmiete|erhöht sich die miete/i, wert: "zeile" },
    { feld: "optionen", stichwort: /option|verlängerungsrecht/i, wert: "zeile" },
    { feld: "kuendigungsfrist", stichwort: /kündigungsfrist|kündigen mit einer frist/i, wert: "zeile" },
  ],
  KREDITVERTRAG: [
    { feld: "ursprungsbetrag", stichwort: /darlehensbetrag|nennbetrag|kreditbetrag/i, wert: "zahl" },
    { feld: "sollzins", stichwort: /sollzins/i, wert: "zahl" },
    { feld: "marge", stichwort: /marge|aufschlag/i, wert: "zahl" },
    { feld: "zinsbindungBis", stichwort: /zinsbindung|zinsfestschreibung/i, wert: "datum" },
    { feld: "laufzeitBis", stichwort: /laufzeit bis|endfällig am|rückzahlung am/i, wert: "datum" },
    { feld: "sondertilgung", stichwort: /sondertilgung/i, wert: "zeile" },
    { feld: "sicherheiten", stichwort: /grundschuld|sicherheit/i, wert: "zeile" },
  ],
  GUTACHTEN: [
    { feld: "verkehrswert", stichwort: /verkehrswert/i, wert: "zahl" },
    { feld: "bodenwert", stichwort: /bodenwert/i, wert: "zahl" },
    { feld: "gebaeudewert", stichwort: /gebäudewert|gebäudeertragswert|sachwert der baulichen anlagen/i, wert: "zahl" },
    { feld: "ertragswert", stichwort: /^ertragswert|vorläufiger ertragswert/i, wert: "zahl" },
    { feld: "sachwert", stichwort: /^sachwert|vorläufiger sachwert/i, wert: "zahl" },
    { feld: "rohertragJahr", stichwort: /rohertrag/i, wert: "zahl" },
    { feld: "reinertragJahr", stichwort: /reinertrag/i, wert: "zahl" },
    { feld: "liegenschaftszins", stichwort: /liegenschaftszins/i, wert: "zahl" },
  ],
  VERSICHERUNG: [
    { feld: "versicherer", stichwort: /^versicherer\s*:/i, wert: "zeile" },
    { feld: "versicherungsnehmer", stichwort: /^versicherungsnehmer\s*:/i, wert: "zeile" },
    { feld: "risiken", stichwort: /^versicherte gefahren|^versicherte risiken/i, wert: "zeile" },
    { feld: "policennummer", stichwort: /versicherungsschein-nr|policennummer|police nr|versicherungsnummer/i, wert: "zeile" },
    { feld: "versicherungsbeginn", stichwort: /versicherungsbeginn|beginn der versicherung/i, wert: "datum" },
    { feld: "versicherungsablauf", stichwort: /ablauf|versicherungsende|endet am/i, wert: "datum" },
    { feld: "kuendigungsfristMonate", stichwort: /kündigungsfrist/i, wert: "zahl" },
    { feld: "verlaengerung", stichwort: /verlängert sich/i, wert: "zeile" },
    { feld: "versicherungssumme", stichwort: /versicherungssumme/i, wert: "zahl" },
    { feld: "wert1914", stichwort: /wert 1914|versicherungswert 1914/i, wert: "zahl" },
    { feld: "anpassungsfaktor", stichwort: /anpassungsfaktor|neuwertfaktor/i, wert: "zahl" },
    { feld: "selbstbehalt", stichwort: /selbstbehalt|selbstbeteiligung/i, wert: "zahl" },
    { feld: "jahrespraemie", stichwort: /jahresbeitrag|jahresprämie|beitrag jährlich/i, wert: "zahl" },
    { feld: "mietausfallMonate", stichwort: /mietausfall/i, wert: "zahl" },
  ],
};

/** Findet einfache Muster zeilenweise; dieselbe Prüfung wie bei der KI folgt danach. */
export function demoAuslese(art: VertragsArt, seiten: string[]): unknown {
  const vorschlaege: Array<{ feld: string; wert: string; seite: number; zitat: string; hinweis: string }> = [];
  const covenants: Array<{ kennzahl: string; vergleich: string; schwellenwert: string; seite: number; zitat: string }> = [];
  seiten.forEach((text, i) => {
    for (const zeile of text.split("\n").map((z) => z.trim()).filter(Boolean)) {
      for (const r of REGELN[art]) {
        if (!r.stichwort.test(zeile) || vorschlaege.some((v) => v.feld === r.feld)) continue;
        // Wert hinter dem Stichwort suchen (eine Zeile kann mehrere Daten enthalten).
        const nach = zeile.slice((zeile.search(r.stichwort) ?? 0) + 1);
        let wert: string | null = null;
        if (r.wert === "datum") {
          const m = DATUM.exec(nach);
          if (m) wert = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
        } else if (r.wert === "zahl") wert = zahlIn(nach);
        else if (art === "VERSICHERUNG" && /:\s*\S{3,}/.test(zeile)) wert = zeile.slice(zeile.indexOf(":") + 1).trim().slice(0, MAX_TEXTWERT);
        else if (zeile.length >= 30) wert = zeile.slice(0, MAX_TEXTWERT);
        if (wert) vorschlaege.push({ feld: r.feld, wert, seite: i + 1, zitat: zeile.slice(0, MAX_ZITAT), hinweis: "" });
      }
      if (art === "KREDITVERTRAG") {
        for (const k of COVENANT_KENNZAHLEN) {
          if (!new RegExp(`\\b${k}\\b`).test(zeile) || covenants.some((c) => c.kennzahl === k)) continue;
          const zahl = zahlIn(zeile.slice(zeile.indexOf(k) + k.length));
          if (!zahl) continue;
          const vergleich = /mindestens|nicht unter|nicht unterschreiten|≥/i.test(zeile) ? "MINDESTENS" : "HOECHSTENS";
          covenants.push({ kennzahl: k, vergleich, schwellenwert: zahl, seite: i + 1, zitat: zeile.slice(0, MAX_ZITAT) });
        }
      }
    }
  });
  const nichtGefunden = FELDER[art].map((f) => f.feld).filter((f) => !vorschlaege.some((v) => v.feld === f));
  return { vorschlaege, covenants, nichtGefunden, zusammenfassung: "" };
}

/** Wert für die Spalte: Datum als ISO-Text, Zahl als Decimal, Text unverändert. */
export function spaltenWert(typ: FeldTyp, wert: string): IsoDatum | Decimal | string {
  if (typ === "datum") return wert as IsoDatum;
  if (typ === "betrag" || typ === "prozent" || typ === "zahl") return dezimal(wert);
  return wert;
}
