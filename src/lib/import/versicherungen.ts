/**
 * Excel-Import von Versicherungspolicen (Vorlage aus der Ansicht „Versicherungen“). Reine Funktionen:
 * Spalten werden über ihre Überschrift erkannt, Häuser und Gesellschaften über den Namen. Fehlende
 * Angaben bleiben leer (unbekannt), nichts wird geschätzt; unlesbare Werte sind Fehler der Zeile.
 */
import { isoDatum, type IsoDatum } from "../datum";
import type { Decimal } from "../geld";
import { RISIKEN, VERSICHERUNG_ARTEN, VERSICHERUNG_ZAHLWEISEN, type Risiko, type VersicherungArt, type VersicherungZahlweise } from "../versicherung";
import { leseDatum, leseZahl, normalisiere } from "./csv";

/** Spalten der Vorlage in fester Reihenfolge. */
export const IMPORT_SPALTEN = [
  "haus",
  "gesellschaft",
  "art",
  "bezeichnung",
  "versicherer",
  "makler",
  "policennummer",
  "versicherungsnehmer",
  "beginn",
  "ablauf",
  "kuendigungsfristMonate",
  "automatischeVerlaengerung",
  "versicherungssumme",
  "wert1914",
  "anpassungsfaktor",
  "selbstbehalt",
  "jahrespraemie",
  "zahlweise",
  ...RISIKEN,
  "mietausfallMonate",
  "quelle",
  "stand",
] as const;
export type ImportSpalte = (typeof IMPORT_SPALTEN)[number];

export type ImportFehler =
  | { art: "hausUnbekannt"; name: string }
  | { art: "gesellschaftUnbekannt"; name: string }
  | { art: "bezugFehlt" }
  | { art: "artUnbekannt"; wert: string }
  | { art: "versichererFehlt" }
  | { art: "wertFalsch"; spalte: ImportSpalte; wert: string };

export interface ImportPolice {
  hausId: string | null;
  gesellschaftId: string;
  art: VersicherungArt;
  bezeichnung: string | null;
  versicherer: string;
  makler: string | null;
  policennummer: string | null;
  versicherungsnehmer: string | null;
  beginn: IsoDatum | null;
  ablauf: IsoDatum | null;
  kuendigungsfristMonate: number | null;
  automatischeVerlaengerung: boolean | null;
  versicherungssumme: Decimal | null;
  wert1914: Decimal | null;
  anpassungsfaktor: Decimal | null;
  selbstbehalt: Decimal | null;
  jahrespraemie: Decimal | null;
  zahlweise: VersicherungZahlweise | null;
  mietausfallMonate: number | null;
  quelle: string | null;
  stand: IsoDatum | null;
  risiken: Record<Risiko, boolean | null>;
}

export interface ImportZeile {
  /** Zeilennummer in der Datei (1 = Überschrift) */
  zeile: number;
  police: ImportPolice | null;
  fehler: ImportFehler[];
  /** Anzeige in der Vorschau */
  haus: string | null;
  gesellschaft: string | null;
}

export interface ImportBestand {
  haeuser: Array<{ id: string; bezeichnung: string; gesellschaftId: string }>;
  gesellschaften: Array<{ id: string; name: string }>;
}

export interface ImportTexte {
  /** Überschrift je Spalte (wie in der Vorlage) */
  spalten: Record<ImportSpalte, string>;
  arten: Record<VersicherungArt, string>;
  artenKurz: Record<VersicherungArt, string>;
  zahlweisen: Record<VersicherungZahlweise, string>;
  ja: string;
  nein: string;
}

type Zelle = string | number | boolean | Date | null | undefined;

function text(z: Zelle): string {
  if (z == null) return "";
  if (z instanceof Date) return isoDatum(z) ?? "";
  return String(z).trim();
}

/** Liest die Zeilen der Tabelle (erste Zeile = Überschrift). Leere Zeilen werden übersprungen. */
export function leseVersicherungsImport(tabelle: Zelle[][], bestand: ImportBestand, t: ImportTexte): { zeilen: ImportZeile[]; fehlendeSpalten: ImportSpalte[] } {
  const kopf = (tabelle[0] ?? []).map((z) => normalisiere(text(z)));
  const index = new Map<ImportSpalte, number>();
  for (const s of IMPORT_SPALTEN) {
    const i = kopf.indexOf(normalisiere(t.spalten[s]));
    if (i >= 0) index.set(s, i);
  }
  const fehlendeSpalten = (["versicherer", "art"] as const).filter((s) => !index.has(s));
  if (fehlendeSpalten.length || (!index.has("haus") && !index.has("gesellschaft"))) return { zeilen: [], fehlendeSpalten: [...fehlendeSpalten, ...(!index.has("haus") && !index.has("gesellschaft") ? (["haus"] as const) : [])] };

  const hausNach = new Map(bestand.haeuser.map((h) => [normalisiere(h.bezeichnung), h]));
  const gesNach = new Map(bestand.gesellschaften.map((g) => [normalisiere(g.name), g]));
  const artNach = new Map<string, VersicherungArt>();
  for (const a of VERSICHERUNG_ARTEN) for (const w of [a, t.arten[a], t.artenKurz[a]]) artNach.set(normalisiere(w), a);
  const zahlNach = new Map<string, VersicherungZahlweise>();
  for (const z of VERSICHERUNG_ZAHLWEISEN) for (const w of [z, t.zahlweisen[z]]) zahlNach.set(normalisiere(w), z);
  const ja = new Set(["ja", "j", "x", "yes", "true", "1", normalisiere(t.ja)]);
  const nein = new Set(["nein", "n", "no", "false", "0", normalisiere(t.nein)]);

  const zeilen: ImportZeile[] = [];
  tabelle.slice(1).forEach((roh, i) => {
    const wert = (s: ImportSpalte): Zelle => (index.has(s) ? roh[index.get(s)!] : null);
    const txt = (s: ImportSpalte) => text(wert(s)) || null;
    if (IMPORT_SPALTEN.every((s) => !txt(s))) return;
    const fehler: ImportFehler[] = [];
    const falsch = (spalte: ImportSpalte, w: string) => fehler.push({ art: "wertFalsch", spalte, wert: w });
    const datum = (s: ImportSpalte): IsoDatum | null => {
      const z = wert(s);
      if (z instanceof Date) return isoDatum(z);
      const w = text(z);
      if (!w) return null;
      const d = leseDatum(w);
      if (!d) falsch(s, w);
      return d;
    };
    const zahl = (s: ImportSpalte, min = 0): Decimal | null => {
      const z = wert(s);
      const w = text(z);
      if (!w) return null;
      // Excel-Zahlen kommen als number: als Text mit Punkt lesen (keine Gleitkommarechnung)
      const d = typeof z === "number" ? leseZahl(String(z)) : leseZahl(w);
      if (!d || d.lessThan(min)) {
        falsch(s, w);
        return null;
      }
      return d;
    };
    const ganz = (s: ImportSpalte, min: number, max: number): number | null => {
      const d = zahl(s);
      if (d === null) return null;
      if (!d.isInteger() || d.lessThan(min) || d.greaterThan(max)) {
        falsch(s, text(wert(s)));
        return null;
      }
      return d.toNumber();
    };
    const jaNein = (s: ImportSpalte): boolean | null => {
      const w = txt(s);
      if (!w) return null;
      const n = normalisiere(w);
      if (ja.has(n)) return true;
      if (nein.has(n)) return false;
      falsch(s, w);
      return null;
    };

    const hausText = txt("haus");
    const gesText = txt("gesellschaft");
    const haus = hausText ? hausNach.get(normalisiere(hausText)) : undefined;
    if (hausText && !haus) fehler.push({ art: "hausUnbekannt", name: hausText });
    const ges = gesText ? gesNach.get(normalisiere(gesText)) : undefined;
    if (gesText && !ges) fehler.push({ art: "gesellschaftUnbekannt", name: gesText });
    if (!hausText && !gesText) fehler.push({ art: "bezugFehlt" });
    const gesellschaftId = haus?.gesellschaftId ?? ges?.id ?? null;
    const artText = txt("art") ?? "";
    const art = artNach.get(normalisiere(artText));
    if (!art) fehler.push({ art: "artUnbekannt", wert: artText });
    const versicherer = txt("versicherer");
    if (!versicherer) fehler.push({ art: "versichererFehlt" });
    const zw = txt("zahlweise");
    const zahlweise = zw ? (zahlNach.get(normalisiere(zw)) ?? null) : null;
    if (zw && !zahlweise) falsch("zahlweise", zw);

    const police: Omit<ImportPolice, "hausId" | "gesellschaftId" | "art" | "versicherer"> = {
      bezeichnung: txt("bezeichnung"),
      makler: txt("makler"),
      policennummer: txt("policennummer"),
      versicherungsnehmer: txt("versicherungsnehmer"),
      beginn: datum("beginn"),
      ablauf: datum("ablauf"),
      kuendigungsfristMonate: ganz("kuendigungsfristMonate", 0, 36),
      automatischeVerlaengerung: jaNein("automatischeVerlaengerung"),
      versicherungssumme: zahl("versicherungssumme"),
      wert1914: zahl("wert1914"),
      anpassungsfaktor: zahl("anpassungsfaktor"),
      selbstbehalt: zahl("selbstbehalt"),
      jahrespraemie: zahl("jahrespraemie"),
      zahlweise,
      mietausfallMonate: ganz("mietausfallMonate", 1, 60),
      quelle: txt("quelle"),
      stand: datum("stand"),
      risiken: Object.fromEntries(RISIKEN.map((r) => [r, jaNein(r)])) as Record<Risiko, boolean | null>,
    };
    zeilen.push({
      zeile: i + 2,
      fehler,
      haus: haus?.bezeichnung ?? hausText,
      gesellschaft: (ges?.name ?? gesText) || (haus ? (bestand.gesellschaften.find((g) => g.id === haus.gesellschaftId)?.name ?? null) : null),
      police: fehler.length || !gesellschaftId || !art || !versicherer ? null : { ...police, hausId: haus?.id ?? null, gesellschaftId, art, versicherer },
    });
  });
  return { zeilen, fehlendeSpalten: [] };
}
