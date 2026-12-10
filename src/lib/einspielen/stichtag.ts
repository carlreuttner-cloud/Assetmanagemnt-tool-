/**
 * Stichtag einer Quelle (der Stand, auf den sie sich bezieht, nicht das Upload-Datum). Reine Funktionen.
 * Erkannt wird nur, was wörtlich dasteht; ein Monat ohne Jahr bleibt unbekannt.
 */
import type { IsoDatum } from "@/lib/datum";

export type StichtagFund = { datum: IsoDatum; quelle: "inhalt" | "dateiname" | "hinweis"; beleg: string };

const MONATE = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const MONATE_KURZ = ["jan", "feb", "mrz", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];

const zwei = (n: number) => String(n).padStart(2, "0");

function gueltig(jahr: number, monat: number, tag: number): IsoDatum | null {
  if (jahr < 1990 || jahr > 2100 || monat < 1 || monat > 12 || tag < 1) return null;
  const letzter = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
  if (tag > letzter) return null;
  return `${jahr}-${zwei(monat)}-${zwei(tag)}` as IsoDatum;
}

export const monatsende = (jahr: number, monat: number): IsoDatum | null => gueltig(jahr, monat, new Date(Date.UTC(jahr, monat, 0)).getUTCDate());

const TAG = String.raw`(\d{1,2})\.\s?(\d{1,2})\.\s?((?:19|20)\d{2})`;
/** Datum nach einem Stichwort: „Stand: 30.11.2026“, „zum 30.11.2026“, „Stichtag 30.11.2026“, „per 30.11.2026“ */
const NACH_STICHWORT = new RegExp(String.raw`(?:stand|stichtag|zum|per|saldo zum|wertermittlungsstichtag|bewertungsstichtag)\s*:?\s*(?:vom\s+|der\s+)?${TAG}`, "i");
/** Datum der Unterschrift bzw. Ausstellung: „Hamburg, den 15.11.2026“ */
const AUSGESTELLT = new RegExp(String.raw`,\s*den\s+${TAG}`, "i");
const ISO = /\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/;
const MONAT_JAHR = new RegExp(String.raw`\b(?:(ende|anfang|mitte)\s+)?(${[...MONATE, ...MONATE_KURZ].join("|")})\.?\s+((?:19|20)\d{2})\b`, "i");
const MONAT_ZAHL = /\b(0?[1-9]|1[0-2])[/.]((?:19|20)\d{2})\b/;
const JAHR_MONAT = /\b((?:19|20)\d{2})[-_.](0[1-9]|1[0-2])\b/;

/** Erstes ausdrückliches Datum eines Textes; `nurStichwort`: nur nach „Stand“, „zum“, „Stichtag“ … */
export function leseDatumAus(text: string, nurStichwort: boolean): { datum: IsoDatum; beleg: string } | null {
  const m = NACH_STICHWORT.exec(text);
  if (m) {
    const d = gueltig(Number(m[3]), Number(m[2]), Number(m[1]));
    if (d) return { datum: d, beleg: m[0].trim() };
  }
  if (nurStichwort) {
    const a = AUSGESTELLT.exec(text);
    const d = a ? gueltig(Number(a[3]), Number(a[2]), Number(a[1])) : null;
    return d ? { datum: d, beleg: a![0].replace(/^,\s*/, "").trim() } : null;
  }
  const tag = new RegExp(TAG).exec(text);
  if (tag) {
    const d = gueltig(Number(tag[3]), Number(tag[2]), Number(tag[1]));
    if (d) return { datum: d, beleg: tag[0] };
  }
  const iso = ISO.exec(text);
  if (iso) {
    const d = gueltig(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (d) return { datum: d, beleg: iso[0] };
  }
  const mj = MONAT_JAHR.exec(text);
  if (mj) {
    const name = mj[2].toLowerCase();
    const monat = (MONATE.indexOf(name) >= 0 ? MONATE.indexOf(name) : MONATE_KURZ.indexOf(name)) + 1;
    const jahr = Number(mj[3]);
    const lage = (mj[1] ?? "ende").toLowerCase();
    const d = lage === "anfang" ? gueltig(jahr, monat, 1) : lage === "mitte" ? gueltig(jahr, monat, 15) : monatsende(jahr, monat);
    if (d) return { datum: d, beleg: mj[0] };
  }
  const mz = MONAT_ZAHL.exec(text);
  if (mz) {
    const d = monatsende(Number(mz[2]), Number(mz[1]));
    if (d) return { datum: d, beleg: mz[0] };
  }
  const jm = JAHR_MONAT.exec(text);
  if (jm) {
    const d = monatsende(Number(jm[1]), Number(jm[2]));
    if (d) return { datum: d, beleg: jm[0] };
  }
  return null;
}

/**
 * Stichtag aus Hinweis des Benutzers, Inhalt und Dateiname (in dieser Reihenfolge). Im Inhalt zählt nur ein
 * Datum nach einem Stichwort („Stand“, „zum“ …) oder das Ausstellungsdatum („Ort, den …“), damit kein beliebiges Datum (z. B. Mietbeginn) zum Stichtag wird.
 */
export function findeStichtag(e: { hinweis?: string | null; text?: string | null; dateiname?: string | null }): StichtagFund | null {
  const ausHinweis = e.hinweis ? leseDatumAus(e.hinweis, false) : null;
  if (ausHinweis) return { ...ausHinweis, quelle: "hinweis" };
  const ausInhalt = e.text ? leseDatumAus(e.text.slice(0, 6000), true) : null;
  if (ausInhalt) return { ...ausInhalt, quelle: "inhalt" };
  const ausName = e.dateiname ? leseDatumAus(e.dateiname.replace(/[_]/g, " ").replace(/\.[a-z0-9]{2,5}$/i, ""), false) : null;
  if (ausName) return { ...ausName, quelle: "dateiname" };
  return null;
}
