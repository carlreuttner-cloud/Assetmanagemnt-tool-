/**
 * Texte der Analysen: Zahlen stehen im KI-Text nur als Verweis [[F12]]; der Code setzt den Wert in
 * der Schreibweise des Berichts ein. Unbekannte Werte werden zu einem sichtbaren Platzhalter
 * „[unbekannt: …]“, unbekannte Verweise sind Fehler, Ziffern ohne Verweis „fremde Zahlen“.
 * Reine Funktionen ohne Datenbank.
 */
import type { Fakt } from "./fakten";

/** Ein Stück Text nach dem Einsetzen der Verweise. */
export interface TextTeil {
  text: string;
  /** Kennung des eingesetzten Fakts */
  fakt?: string;
  /** Platzhalter für einen unbekannten Wert (gelb markiert) */
  luecke?: boolean;
  /** Verweis auf eine Kennung, die es nicht gibt */
  fehler?: boolean;
}

export interface AbschnittText {
  /** Text mit Verweisen [[F…]], Absätze durch Leerzeile getrennt */
  text: string;
  /** Modell bzw. „Beispieltext ohne KI“ */
  modell: string;
  erstelltAm: string;
  /** Beispieltext ohne KI (Demo-Modus) */
  demo?: boolean;
  /** Ergebnis der Prüfung beim Erzeugen bzw. Speichern */
  geprueft: { unbekannteVerweise: string[]; fremdeZahlen: string[]; laenge?: "leer" | "zuLang" };
  /** Fremde Zahlen, die eine Person ausdrücklich bestätigt hat */
  bestaetigt?: string[];
  bearbeitetVon?: string;
  bearbeitetAm?: string;
}

const VERWEIS = /\[\[\s*([FENG]\d+)\s*\]\]/g;

/** Setzt die Werte der Fakten ein. `luecke(f)` liefert den Platzhaltertext eines unbekannten Werts. */
export function ersetzeVerweise(text: string, fakten: ReadonlyMap<string, Fakt> | readonly Fakt[], luecke: (f: Fakt) => string): TextTeil[] {
  const jeId = fakten instanceof Map ? (fakten as ReadonlyMap<string, Fakt>) : new Map((fakten as readonly Fakt[]).map((f) => [f.id, f]));
  const teile: TextTeil[] = [];
  let pos = 0;
  for (const m of text.matchAll(VERWEIS)) {
    if (m.index! > pos) teile.push({ text: text.slice(pos, m.index) });
    const f = jeId.get(m[1]);
    if (!f) teile.push({ text: m[0], fehler: true });
    else if (f.roh == null && f.art === "wert") teile.push({ text: luecke(f), fakt: f.id, luecke: true });
    else teile.push({ text: f.text, fakt: f.id });
    pos = m.index! + m[0].length;
  }
  if (pos < text.length) teile.push({ text: text.slice(pos) });
  return teile;
}

/** Text in Absätze (getrennt durch Leerzeile). */
export const absaetze = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Kennungen, auf die der Text verweist, die es aber nicht gibt. */
export function unbekannteVerweise(text: string, fakten: readonly Fakt[]): string[] {
  const ids = new Set(fakten.map((f) => f.id));
  return [...new Set([...text.matchAll(VERWEIS)].map((m) => m[1]).filter((id) => !ids.has(id)))];
}

/**
 * Ziffern außerhalb von Verweisen, die keine Jahreszahl und kein Datum aus den Fakten sind. Erlaubt
 * sind nur Jahreszahlen und Datumsangaben, die in Zeitraum, Stichtag oder Wert eines Fakts vorkommen.
 */
export function fremdeZahlenImText(text: string, fakten: readonly Fakt[]): string[] {
  const ohne = text.replace(VERWEIS, " ");
  const erlaubt = new Set<string>();
  for (const f of fakten)
    for (const quelle of [f.zeitraum, f.stichtag, f.art !== "wert" ? f.text : null, f.typ === "datum" ? f.roh : null, f.typ === "datum" ? f.text : null]) {
      if (!quelle) continue;
      for (const m of quelle.matchAll(/\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{4}|\d{4}/g)) {
        erlaubt.add(m[0]);
        // ISO-Datum auch in deutscher Schreibweise (01.07.2026 und 1.7.2026)
        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m[0]);
        if (iso) {
          erlaubt.add(`${iso[3]}.${iso[2]}.${iso[1]}`);
          erlaubt.add(`${Number(iso[3])}.${Number(iso[2])}.${iso[1]}`);
        }
        // Datum TT.MM.JJJJ: auch die Jahreszahl allein
        const jahr = m[0].match(/\d{4}/);
        if (jahr) erlaubt.add(jahr[0]);
      }
    }
  const gefunden = ohne.match(/\d{1,2}\.\d{1,2}\.\d{4}|\d+(?:[.,]\d+)*/g) ?? [];
  return [...new Set(gefunden.filter((x) => !erlaubt.has(x)))];
}

/** Höchstlänge eines Abschnittstexts in Zeichen (Prüfung „zu lang“; gespeichert wird höchstens das Doppelte). */
export const MAX_TEXT_ZEICHEN = 4000;

/** Prüfung eines Abschnittstexts (beim Erzeugen und nach dem Bearbeiten): Verweise, fremde Zahlen, Länge. */
export function pruefeAbschnittText(text: string, fakten: readonly Fakt[]): AbschnittText["geprueft"] {
  const g: AbschnittText["geprueft"] = { unbekannteVerweise: unbekannteVerweise(text, fakten), fremdeZahlen: fremdeZahlenImText(text, fakten) };
  if (!text.trim()) g.laenge = "leer";
  else if (text.length > MAX_TEXT_ZEICHEN) g.laenge = "zuLang";
  return g;
}

/** Offene Prüfpunkte eines Texts, die eine Freigabe sperren: unbekannte Verweise und nicht bestätigte fremde Zahlen. */
export function offenePruefpunkte(text: Pick<AbschnittText, "geprueft" | "bestaetigt">): { verweise: string[]; fremd: string[] } {
  const ok = new Set(text.bestaetigt ?? []);
  return { verweise: text.geprueft.unbekannteVerweise, fremd: text.geprueft.fremdeZahlen.filter((z) => !ok.has(z)) };
}
