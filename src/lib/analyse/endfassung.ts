/**
 * Vergleich einer hochgeladenen Endfassung (Word) mit dem eingefrorenen Bericht: Welche Zahlen der
 * Datei kommen im Bericht nicht vor („fremd“), welche Werte des Berichts fehlen in der Datei? Nur ein
 * Hinweis, blockiert nichts. Reine Funktionen.
 */
import type { BerichtInhalt } from "../bericht";

/** Leerzeichen-Varianten (geschütztes und schmales Leerzeichen) vereinheitlichen. */
const norm = (s: string) => s.replace(/[   ]/g, " ");

/**
 * Auffällige Zahlen eines Texts: mit Tausenderpunkt oder Dezimalkomma; Jahreszahlen, Seitenzahlen
 * und Gliederungsnummern bleiben außen vor.
 */
export function auffaelligeZahlen(text: string): string[] {
  const t = norm(text).replace(/\d{1,2}\.\d{1,2}\.\d{4}/g, " ");
  return [...new Set(t.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+/g) ?? [])];
}

/** Alle Texte des eingefrorenen Berichts, in denen Zahlen stehen dürfen. */
function berichtsTexte(inhalt: BerichtInhalt): string[] {
  const liste: string[] = [];
  for (const f of inhalt.fakten ?? []) liste.push(f.text, f.bezeichnung, f.zeitraum ?? "");
  for (const a of inhalt.abschnitte)
    for (const b of a.bloecke) {
      if (b.art === "text") liste.push(b.text);
      if (b.art === "angaben") for (const z of b.zeilen) liste.push(z.label, z.wert.text);
      if (b.art === "tabelle") for (const zeile of [...b.zeilen, ...(b.summe ? [b.summe] : [])]) for (const z of zeile) liste.push(z.text);
      if (b.art === "diagramm") liste.push(...b.diagramm.x);
    }
  for (const l of inhalt.luecken) liste.push(l.text);
  return liste.map(norm);
}

export interface EndfassungVergleich {
  /** Zahlen der Datei, die im Bericht nicht vorkommen */
  fremd: string[];
  /** Werte des Berichts (Kennung und Text), die in der Datei nicht mehr stehen */
  fehlend: string[];
}

export function vergleicheEndfassung(zeilen: readonly string[], inhalt: BerichtInhalt, max = 20): EndfassungVergleich {
  const datei = norm(zeilen.join("\n"));
  const erlaubt = new Set(berichtsTexte(inhalt).flatMap(auffaelligeZahlen));
  const fremd = auffaelligeZahlen(datei).filter((z) => !erlaubt.has(z));
  const fehlend = (inhalt.fakten ?? [])
    .filter((f) => f.art === "wert" && f.roh !== null && (f.typ === "betrag" || f.typ === "prozent" || f.typ === "faktor"))
    .filter((f) => !datei.includes(norm(f.text).replace(/\*$/, "")))
    .map((f) => `${f.id} ${norm(f.text)}`);
  return { fremd: fremd.slice(0, max), fehlend: fehlend.slice(0, max) };
}
