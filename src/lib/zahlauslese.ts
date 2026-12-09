/**
 * Einzelwert aus einem Dokument auslesen („Dokument hochladen“ an einer unbekannten Stelle).
 * Die KI liest genau einen Wert ab und belegt ihn mit Seite und wörtlichem Zitat; gerechnet wird
 * nicht. Der Code prüft wie bei der Vertragsauslese: Format und Bereich, Zitat steht wirklich auf
 * der Seite (sonst verworfen), Wert steht im Zitat (sonst Warnung). Übernommen wird nur, was ein
 * Benutzer bestätigt. Reine Funktionen ohne Datenbank.
 */
import { z } from "zod";
import { istIsoDatum } from "./datum";
import { hilfeEintrag, type HilfeFeld, type HilfeTyp } from "./datenhilfe";
import { MAX_ZITAT, findeZitat, leseZahl, pruefeWert, wertImZitat, type FeldTyp } from "./vertragsauslese";

export const ZAHLAUSLESE_VERSION = 1;

/** Grenzen je Werttyp (Plausibilität, keine fachliche Prüfung). */
const BEREICH: Record<HilfeTyp, { min?: number; max?: number }> = {
  betrag: { min: 0, max: 10_000_000_000 },
  prozent: { min: -5, max: 30 },
  flaeche: { min: 0, max: 1_000_000 },
  datum: {},
};

/** Werttyp der Vertragsauslese (Fläche wird wie ein Betrag gelesen). */
export const auslesTyp = (typ: HilfeTyp): FeldTyp => (typ === "flaeche" ? "betrag" : typ);

export const ZAHLAUSLESE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["gefunden", "wert", "stichtag", "seite", "zitat", "hinweis"],
  properties: {
    gefunden: { type: "boolean", description: "true nur, wenn der gesuchte Wert eindeutig im Dokument steht" },
    wert: { type: "string", description: "Wert ohne Einheit: Zahl mit Punkt als Dezimaltrenner oder Datum JJJJ-MM-TT; leer, wenn nicht gefunden" },
    stichtag: { type: "string", description: "Stichtag des Werts (JJJJ-MM-TT), wenn das Dokument einen nennt, sonst leer" },
    seite: { type: "integer", description: "Seitennummer ab 1, wie im Dokument markiert; 0, wenn nicht gefunden" },
    zitat: { type: "string", description: "Wörtliches Zitat (eine Zeile oder ein Satz) von dieser Seite, das den Wert belegt" },
    hinweis: { type: "string", description: "Kurze Erläuterung bei Mehrdeutigkeit (z. B. mehrere Werte, Bedingung), sonst leer" },
  },
} as const;

const antwortRoh = z.object({
  gefunden: z.boolean(),
  wert: z.string().default(""),
  stichtag: z.string().default(""),
  seite: z.number().int().default(0),
  zitat: z.string().default(""),
  hinweis: z.string().default(""),
});

export type ZahlPruefung = "ok" | "wertNichtImZitat";
export type ZahlVerwurf = "nichtGefunden" | "format" | "bereich" | "zitatNichtGefunden" | "stichtagFehlt" | "leer";

export type GepruefteZahl =
  | {
      version: number;
      feld: HilfeFeld;
      status: "vorschlag";
      wert: string;
      stichtag: string | null;
      seite: number;
      zitat: string;
      hinweis: string;
      pruefung: ZahlPruefung;
      seitenAnzahl: number;
      gekuerzt: boolean;
    }
  | { version: number; feld: HilfeFeld; status: "verworfen"; grund: ZahlVerwurf; wert: string; seite: number | null; hinweis: string; seitenAnzahl: number; gekuerzt: boolean };

/** Prüft die Antwort der KI gegen die Seiten des Dokuments. Wirft bei falschem Format. */
export function pruefeZahl(json: unknown, feld: HilfeFeld, seiten: string[], gekuerzt: boolean): GepruefteZahl {
  const a = antwortRoh.parse(json);
  const e = hilfeEintrag(feld);
  const basis = { version: ZAHLAUSLESE_VERSION, feld, hinweis: a.hinweis.trim().slice(0, 300), seitenAnzahl: seiten.length, gekuerzt };
  const verwirf = (grund: ZahlVerwurf, wert = a.wert, seite: number | null = a.seite || null): GepruefteZahl => ({ ...basis, status: "verworfen", grund, wert, seite });
  if (!a.gefunden) return verwirf("nichtGefunden", "", null);
  const typ = auslesTyp(e.typ);
  const g = pruefeWert(typ, a.wert, BEREICH[e.typ].min, BEREICH[e.typ].max);
  if ("grund" in g) return verwirf(g.grund === "leer" ? "leer" : g.grund === "bereich" ? "bereich" : "format");
  const zitat = a.zitat.trim().slice(0, MAX_ZITAT);
  const seite = findeZitat(seiten, a.seite, zitat);
  if (seite === null) return verwirf("zitatNichtGefunden", g.wert);
  const stichtag = istIsoDatum(a.stichtag.trim()) ? a.stichtag.trim() : null;
  if (e.mitStichtag && !stichtag) return verwirf("stichtagFehlt", g.wert, seite);
  return { ...basis, status: "vorschlag", wert: g.wert, stichtag, seite, zitat, pruefung: wertImZitat(typ, g.wert, zitat) ? "ok" : "wertNichtImZitat" };
}

/** Suchwörter je Feld für die Beispielauslese ohne KI (Entwicklung ohne API-Schlüssel). */
const STICHWORTE: Record<HilfeFeld, RegExp> = {
  verkehrswert: /verkehrswert|marktwert/i,
  restschuld: /saldo|restschuld|darlehensstand|kontostand/i,
  kapitaldienst: /rate|kapitaldienst|annuität/i,
  sollzins: /sollzins|zinssatz|nominalzins/i,
  zinsbindung: /zinsbindung|festschreibung/i,
  laufzeit: /laufzeit|fällig|endfällig/i,
  kaufpreis: /kaufpreis/i,
  kaufdatum: /beurkundet|kaufvertrag vom|übergabe/i,
  bodenwert: /bodenwert/i,
  erwarteteMiete: /angebotsmiete|zielmiete|erwartete miete/i,
  flaeche: /wohnfläche|nutzfläche|fläche/i,
  bewirtschaftung: /nicht umlagefähig|verwaltervergütung|instandhaltung/i,
  kaufnebenkosten: /grunderwerbsteuer|notarkosten|erwerbsnebenkosten|kaufnebenkosten/i,
  mindestbestandHv: /mindestbestand|sockelbetrag|rücklage|liquiditätsreserve/i,
};
const DATUM = /(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/;
const ZAHL = /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/g;

/** Findet ein einfaches Muster zeilenweise; dieselbe Prüfung wie bei der KI folgt danach. */
export function demoZahl(feld: HilfeFeld, seiten: string[]): unknown {
  const e = hilfeEintrag(feld);
  const iso = (m: RegExpExecArray) => `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const stichtagIn = (text: string) => {
    const m = /(?:stichtag|zum|per|stand)\s*:?\s*(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/i.exec(text);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
  };
  for (let i = 0; i < seiten.length; i++) {
    for (const zeile of seiten[i].split("\n").map((z) => z.trim()).filter(Boolean)) {
      const treffer = STICHWORTE[feld].exec(zeile);
      if (!treffer) continue;
      const nach = zeile.slice(treffer.index + treffer[0].length);
      let wert: string | null = null;
      if (e.typ === "datum") {
        const m = DATUM.exec(nach);
        if (m) wert = iso(m);
      } else {
        const zahlen = [...nach.replace(DATUM, " ").matchAll(ZAHL)].map((m) => leseZahl(m[0])).filter((d) => d !== null);
        const passend = e.typ === "prozent" ? zahlen.find((d) => d.lessThan(30)) : zahlen.sort((x, y) => y.comparedTo(x))[0];
        if (passend) wert = passend.toFixed();
      }
      if (wert) return { gefunden: true, wert, stichtag: stichtagIn(zeile) || stichtagIn(seiten[i]), seite: i + 1, zitat: zeile.slice(0, MAX_ZITAT), hinweis: "" };
    }
  }
  return { gefunden: false, wert: "", stichtag: "", seite: 0, zitat: "", hinweis: "" };
}
