/**
 * Word-Datei eines Berichts aus dem eingefrorenen `BerichtInhalt`. Läuft seit Prompt 10 über den
 * Analyse-Renderer (src/lib/docx/analyse.ts): Formatvorlagen, Deckblatt, Inhaltsverzeichnis, Kopf- und
 * Fußzeile, echte Tabellen. Wird eine Word-Vorlage mitgegeben, übernimmt die Datei deren
 * Formatvorlagen gleichen Namens, Schriften und Design. Zahlen kommen ausschließlich aus dem Bericht.
 */
import "server-only";
import type { Texte } from "@/i18n";
import { berichtForm, type BerichtInhalt, type BerichtStatusAngabe } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { fuelle } from "@/i18n/fuelle";
import { analyseDocx, type WordMarke } from "./analyse";
import { kompaktDocx } from "./kompakt";

/** Kompaktform (Prompt 11) über den eigenen Renderer; alte Berichte ohne Form bleiben ausführlich. */
export async function berichtDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, vorlage?: Map<string, Uint8Array> | null, marke?: WordMarke | null): Promise<Uint8Array> {
  if (berichtForm(inhalt.analyse) === "KOMPAKT") return kompaktDocx(inhalt, status, t, f, { vorlage, marke });
  return analyseDocx(inhalt, status, t, f, { vorlage, marke });
}

/** Zweite Datei der Kompaktform: Datenlücken und „Herleitung und Quellen“ mit jeder Zahl des Berichts. */
export async function herleitungDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, marke?: WordMarke | null): Promise<Uint8Array> {
  const tk = t.analysen.kompakt;
  return analyseDocx(inhalt, status, t, f, { marke, nurAnhang: { titel: tk.herleitungTitel, untertitel: fuelle(tk.herleitungUntertitel, { bericht: `${inhalt.titel} ${inhalt.umfang}` }) } });
}
