/**
 * Texte einer Analyse mit dem eingefrorenen Inhalt verbinden: Die Texte liegen je Abschnitt in einer
 * eigenen Tabelle (parallel geschrieben), Ansicht und Exporte lesen den Inhalt mit `texte`. PDF und
 * Excel kennen keine Verweise; für sie werden die Texte mit eingesetzten Werten zu Textblöcken.
 * Reine Funktionen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { BerichtInhalt } from "../bericht";
import type { Fakt } from "./fakten";
import { absaetze, ersetzeVerweise, offenePruefpunkte, type AbschnittText } from "./text";

/** Datenbankzeile eines Analysetexts (Prisma `Analysetext`). */
export interface AnalysetextZeile {
  abschnitt: string;
  text: string;
  modell: string;
  demo: boolean;
  geprueft: unknown;
  bestaetigt: string[];
  erstelltAm: Date;
  bearbeitetVonName: string | null;
  bearbeitetAm: Date | null;
}

export function alsAbschnittText(z: AnalysetextZeile): AbschnittText {
  const g = (z.geprueft ?? {}) as Partial<AbschnittText["geprueft"]>;
  return {
    text: z.text,
    modell: z.modell,
    erstelltAm: z.erstelltAm.toISOString(),
    ...(z.demo ? { demo: true } : {}),
    geprueft: { unbekannteVerweise: g.unbekannteVerweise ?? [], fremdeZahlen: g.fremdeZahlen ?? [], ...(g.laenge ? { laenge: g.laenge } : {}) },
    bestaetigt: z.bestaetigt,
    ...(z.bearbeitetVonName && z.bearbeitetAm ? { bearbeitetVon: z.bearbeitetVonName, bearbeitetAm: z.bearbeitetAm.toISOString() } : {}),
  };
}

/** Inhalt mit den gespeicherten Texten (nur Abschnitte der Gliederung). */
export function mitTexten(inhalt: BerichtInhalt, zeilen: readonly AnalysetextZeile[]): BerichtInhalt {
  if (inhalt.version !== 2) return inhalt;
  const ids = new Set(inhalt.abschnitte.map((a) => a.id));
  const texte = Object.fromEntries(zeilen.filter((z) => ids.has(z.abschnitt)).map((z) => [z.abschnitt, alsAbschnittText(z)]));
  return { ...inhalt, texte };
}

/** Platzhalter eines unbekannten Werts im Text: „[unbekannt: Bezeichnung, Zeitraum, was fehlt]“. */
export const lueckePlatzhalter = (t: Texte) => (x: Fakt) => fuelle(t.analysen.word.luecke, { was: [x.bezeichnung, x.zeitraum, x.fehlt].filter(Boolean).join(", ") });

/** Für PDF, Excel und die alte Ansicht: Texte mit eingesetzten Werten als Textblöcke vor den Tabellen. */
export function texteAlsBloecke(inhalt: BerichtInhalt, t: Texte): BerichtInhalt {
  if (!inhalt.texte || !inhalt.fakten) return inhalt;
  const fakten = new Map(inhalt.fakten.map((x) => [x.id, x]));
  const luecke = lueckePlatzhalter(t);
  return {
    ...inhalt,
    abschnitte: inhalt.abschnitte.map((a) => {
      const text = inhalt.texte?.[a.id];
      if (!text) return a;
      const bloecke = absaetze(text.text).map((roh) => ({ art: "text" as const, text: ersetzeVerweise(roh, fakten, luecke).map((x) => x.text).join("") }));
      const herkunft = text.demo ? t.analysen.word.beispieltext : fuelle(t.analysen.word.textHerkunft, { modell: text.modell, datum: text.erstelltAm.slice(0, 10) });
      return { ...a, bloecke: [...bloecke, { art: "text" as const, text: herkunft, ton: "hinweis" as const }, ...a.bloecke] };
    }),
  };
}

/** Offene Prüfpunkte aller Texte (sperren die Freigabe) und Zahl der Abschnitte ohne Text. */
export function offeneTextpunkte(inhalt: BerichtInhalt): { verweise: number; fremd: number } {
  let verweise = 0;
  let fremd = 0;
  for (const text of Object.values(inhalt.texte ?? {})) {
    const o = offenePruefpunkte(text);
    verweise += o.verweise.length;
    fremd += o.fremd.length;
  }
  return { verweise, fremd };
}
