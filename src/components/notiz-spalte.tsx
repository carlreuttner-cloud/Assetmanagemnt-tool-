/**
 * Hilfen für die Spalte „Notizen“ (Einheiten, Mieter, Leerstand): Zelle mit Schnelleingabe, Filter „mit/ohne
 * Notiz“ und Sortierwert. Daten aus `ladeEinheitNotizen` (src/lib/daten/notizen.ts).
 */
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import type { EinheitNotizen } from "@/lib/daten/notizen";
import type { Formatierer } from "@/lib/format";
import { istIntern, NOTIZ_BEREICH } from "@/lib/notizen";
import { NotizZelle } from "./notiz-zelle";

export const NOTIZ_FILTER = ["mit", "ohne"] as const;
export type NotizFilter = (typeof NOTIZ_FILTER)[number];
export const notizFilterAus = (w: unknown): NotizFilter | undefined => (NOTIZ_FILTER as readonly unknown[]).includes(w) ? (w as NotizFilter) : undefined;

/** Recht, Notizen an Einheiten zu schreiben (intern, nicht nur lesend, Bereich Häuser); kein Bearbeiten-Modus nötig. */
export const darfEinheitNotiz = (kontext: Kontext) => istIntern(kontext.rolle) && !kontext.rechte.nurLesen && darf(kontext.rechte, NOTIZ_BEREICH.einheit);

export function passtNotizFilter(filter: NotizFilter | undefined, notizen: Map<string, EinheitNotizen>, einheitId: string): boolean {
  if (!filter) return true;
  return filter === "mit" ? notizen.has(einheitId) : !notizen.has(einheitId);
}

/** Sortierwert: Zeitpunkt der neuesten Notiz (neueste zuerst), ohne Notiz am Ende. */
export const notizSortwert = (notizen: Map<string, EinheitNotizen>, einheitId: string): string | null => notizen.get(einheitId)?.neueste.erstelltAm ?? null;

export function NotizSpalteZelle({ einheitId, notizen, stammNotiz, schreiben, t, f }: { einheitId: string; notizen: Map<string, EinheitNotizen>; stammNotiz?: string | null; schreiben: boolean; t: Texte; f: Formatierer }) {
  const n = notizen.get(einheitId);
  const ts = t.notizSpalte;
  return (
    <NotizZelle
      einheitId={einheitId}
      anzahl={n?.anzahl ?? 0}
      neueste={n ? { text: n.neueste.text, von: fuelle(ts.von, { autor: n.neueste.autor, datum: f.datumZeit(new Date(n.neueste.erstelltAm)) }) } : null}
      stammNotiz={stammNotiz}
      schreiben={schreiben}
      texte={{ weitere: ts.weitere, hinzufuegen: ts.hinzufuegen, platzhalter: ts.platzhalter, hinweis: ts.hinweis, speichert: ts.speichert, alle: ts.alle, stammdaten: ts.stammdaten }}
    />
  );
}
