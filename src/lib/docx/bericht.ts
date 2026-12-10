/**
 * Word-Datei eines Berichts aus dem eingefrorenen `BerichtInhalt`. Läuft seit Prompt 10 über den
 * Analyse-Renderer (src/lib/docx/analyse.ts): Formatvorlagen, Deckblatt, Inhaltsverzeichnis, Kopf- und
 * Fußzeile, echte Tabellen. Wird eine Word-Vorlage mitgegeben, übernimmt die Datei deren
 * Formatvorlagen gleichen Namens, Schriften und Design. Zahlen kommen ausschließlich aus dem Bericht.
 */
import "server-only";
import type { Texte } from "@/i18n";
import type { BerichtInhalt, BerichtStatusAngabe } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { analyseDocx, type WordMarke } from "./analyse";

export async function berichtDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, vorlage?: Map<string, Uint8Array> | null, marke?: WordMarke | null): Promise<Uint8Array> {
  return analyseDocx(inhalt, status, t, f, { vorlage, marke });
}
