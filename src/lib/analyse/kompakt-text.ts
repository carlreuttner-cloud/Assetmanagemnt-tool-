/**
 * Texte der Kompaktform (Prompt 11): je Seite ein Text (Tabelle `Analysetext`), dessen Absätze feste
 * Rollen haben. So bleiben Vorschau, Bearbeiten, Prüfung und Freigabe wie bei Prompt 10.
 *
 * - Seite 1 (`kompaktBlick`): jeder Absatz ist ein Satz von „In fünf Sätzen“ (höchstens 5, je ≤ 25 Wörter).
 * - Seite 2 (`kompaktBrief`): Absatz 1 = Überschrift (≤ 60 Zeichen), Absatz 2 = hervorgehobener erster
 *   Satz, danach die Absätze des Briefs (zusammen 250–350 Wörter). Anrede und Gruß setzt die Ausgabe.
 * - Seiten 3–6: Absatz 1 = Überschrift (≤ 60 Zeichen), Absatz 2 = Einleitung (≤ 2 Sätze).
 *
 * Platzregel: Was nicht passt, wird gekürzt, nicht umbrochen (zu lange Überschrift → fester Titel,
 * mehr Sätze → die ersten, Brief → Absätze bis zur Höchstzahl Wörter); jede Kürzung ist ein Hinweis
 * für die Prüfleiste. Gezählt wird mit eingesetzten Werten. Reine Funktionen.
 */
import { fuelle } from "@/i18n/fuelle";
import type { Texte } from "@/i18n";
import type { Formatierer } from "../format";
import type { KompaktSeite } from "./arten";
import type { Fakt } from "./fakten";
import { absaetze, ersetzeVerweise } from "./text";

export const KOMPAKT_GRENZEN = {
  ueberschriftZeichen: 60,
  saetze: 5,
  satzWoerter: 25,
  einleitungSaetze: 2,
  briefWoerterMin: 250,
  briefWoerterMax: 350,
} as const;

export type KompaktHinweis =
  | { art: "ueberschriftLang"; zeichen: number }
  | { art: "zuVieleSaetze"; anzahl: number }
  | { art: "satzLang"; nr: number; woerter: number }
  | { art: "einleitungLang"; saetze: number }
  | { art: "briefKurz"; woerter: number }
  | { art: "briefLang"; woerter: number }
  | { art: "leer" };

export interface KompaktText {
  /** Überschrift (Seiten 2–6); null = fester Titel des Themas */
  ueberschrift: string | null;
  /** Einleitung (Seiten 3–6), höchstens zwei Sätze */
  einleitung: string | null;
  /** In fünf Sätzen (Seite 1) */
  saetze: string[];
  /** Brief (Seite 2): hervorgehobener erster Satz und die übrigen Absätze */
  briefErster: string | null;
  brief: string[];
  hinweise: KompaktHinweis[];
}

/** Text mit eingesetzten Werten (für Längen; Lücken zählen als ein Wort). */
const eingesetzt = (roh: string, fakten: ReadonlyMap<string, Fakt>) => ersetzeVerweise(roh, fakten, () => "unbekannt").map((x) => x.text).join("");
export const woerter = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Sätze: Ende an . ! ? gefolgt von Leerzeichen und Großbuchstabe oder Ziffer (Abkürzungen wie „z. B.“ bleiben zusammen). */
export const saetze = (text: string) =>
  text
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\d„"(])/u)
    .map((x) => x.trim())
    .filter(Boolean);

/** Zerlegt den Text einer Seite in seine Rollen und kürzt nach den Platzregeln. `roh` enthält die Verweise [[F…]]. */
export function zerlegeKompaktText(seite: KompaktSeite, roh: string | null | undefined, fakten: readonly Fakt[]): KompaktText {
  const jeId = new Map(fakten.map((x) => [x.id, x]));
  const g = KOMPAKT_GRENZEN;
  const teile = absaetze(roh ?? "");
  const aus: KompaktText = { ueberschrift: null, einleitung: null, saetze: [], briefErster: null, brief: [], hinweise: [] };
  if (!teile.length) {
    aus.hinweise.push({ art: "leer" });
    return aus;
  }
  if (seite === "kompaktBlick") {
    // Ein Absatz je Satz; ein Absatz mit mehreren Sätzen zählt als mehrere
    const liste = teile.flatMap((x) => saetze(x));
    if (liste.length > g.saetze) aus.hinweise.push({ art: "zuVieleSaetze", anzahl: liste.length });
    aus.saetze = liste.slice(0, g.saetze);
    aus.saetze.forEach((x, i) => {
      const n = woerter(eingesetzt(x, jeId));
      if (n > g.satzWoerter) aus.hinweise.push({ art: "satzLang", nr: i + 1, woerter: n });
    });
    return aus;
  }
  const [kopf, ...rest] = teile;
  const kopfText = eingesetzt(kopf, jeId);
  if (kopfText.length > g.ueberschriftZeichen) aus.hinweise.push({ art: "ueberschriftLang", zeichen: kopfText.length });
  else aus.ueberschrift = kopf;
  if (seite === "kompaktBrief") {
    const [erster, ...weitere] = rest;
    aus.briefErster = erster ?? null;
    // Brief bis zur Höchstzahl Wörter: ganze Absätze, der Rest entfällt
    let summe = erster ? woerter(eingesetzt(erster, jeId)) : 0;
    const gesamt = summe + weitere.reduce((x, a) => x + woerter(eingesetzt(a, jeId)), 0);
    for (const a of weitere) {
      const n = woerter(eingesetzt(a, jeId));
      if (summe + n > g.briefWoerterMax && aus.brief.length > 0) break;
      aus.brief.push(a);
      summe += n;
    }
    if (gesamt > g.briefWoerterMax) aus.hinweise.push({ art: "briefLang", woerter: gesamt });
    else if (gesamt < g.briefWoerterMin) aus.hinweise.push({ art: "briefKurz", woerter: gesamt });
    return aus;
  }
  const einleitung = rest.join(" ");
  const s = saetze(einleitung);
  if (s.length > g.einleitungSaetze) aus.hinweise.push({ art: "einleitungLang", saetze: s.length });
  aus.einleitung = s.length ? s.slice(0, g.einleitungSaetze).join(" ") : null;
  return aus;
}

/** Hinweis der Längenprüfung (Kompaktform) als Satz. */
export function kompaktHinweisText(h: KompaktHinweis, t: Texte, f: Formatierer): string {
  const tt = t.analysen.kompakt.platz.text;
  const g = KOMPAKT_GRENZEN;
  const z = (n: number) => f.zahl(n, 0);
  switch (h.art) {
    case "ueberschriftLang":
      return fuelle(tt.ueberschriftLang, { zeichen: z(h.zeichen), max: g.ueberschriftZeichen });
    case "zuVieleSaetze":
      return fuelle(tt.zuVieleSaetze, { anzahl: h.anzahl, max: g.saetze });
    case "satzLang":
      return fuelle(tt.satzLang, { nr: h.nr, woerter: h.woerter, max: g.satzWoerter });
    case "einleitungLang":
      return fuelle(tt.einleitungLang, { saetze: h.saetze, max: g.einleitungSaetze });
    case "briefKurz":
      return fuelle(tt.briefKurz, { woerter: z(h.woerter), min: g.briefWoerterMin });
    case "briefLang":
      return fuelle(tt.briefLang, { woerter: z(h.woerter), max: g.briefWoerterMax });
    case "leer":
      return tt.leer;
  }
}
