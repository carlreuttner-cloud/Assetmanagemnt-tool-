/**
 * Gemeinsame Bausteine der Seiten-Exporte (src/lib/export/seiten/*): Kopf, Fuß, Abkürzungen und
 * Wert-Hilfen. Seiten-Exporte bekommen dieselben, schon gerechneten Daten wie die Seite und bauen
 * daraus ein ExportModell; sie rechnen nichts neu, was die Seite anders zeigt.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { abkuerzungenIn } from "@/lib/export-auswahl";
import type { Decimal } from "@/lib/geld";
import type { IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import type { ExportModell, ExportWert, Formel, SpaltenTyp } from "@/lib/export/modell";

/** Wer exportiert wann: vom Server aus dem Kontext (siehe `exportKopf`). */
export type ExportKopf = {
  mandant: string;
  benutzer: string;
  /** Stichtag der Ansicht (bei „Stand zum“ dieser Stand) */
  stichtag: IsoDatum;
  standZum: IsoDatum | null;
  /** Tag der Erstellung */
  heute: IsoDatum;
};

/** Grundgerüst eines Modells: Kopf, Fuß-Überschriften; Abschnitte und Spalten füllt die Seite. */
export function rahmen(
  t: Texte,
  f: Formatierer,
  kopf: ExportKopf,
  o: { blatt: string; titel: string; wer?: string[]; filter?: string[]; bezeichnung: string },
): ExportModell {
  const tk = t.export.klassisch;
  const filter = (o.filter ?? []).filter(Boolean).join(" · ");
  return {
    blatt: o.blatt,
    titel: o.titel,
    wer: [fuelle(tk.wer, { mandant: kopf.mandant }), ...(o.wer ?? [])].filter(Boolean).join(" · "),
    wann: [
      fuelle(tk.wann, { stichtag: f.datum(kopf.stichtag), erstellt: f.datum(kopf.heute), von: kopf.benutzer }),
      kopf.standZum ? fuelle(tk.standZum, { datum: f.datum(kopf.standZum) }) : "",
      filter ? fuelle(tk.filter, { filter }) : tk.keineFilter,
    ]
      .filter(Boolean)
      .join(" · "),
    aufEinenBlickTitel: tk.aufEinenBlick,
    aufEinenBlick: [],
    kopf: { nr: tk.nr, bezeichnung: o.bezeichnung, herleitung: tk.herleitung },
    spalten: [],
    abschnitte: [],
    diagramme: [],
    hinweise: [],
    abkuerzungen: [],
    quellen: [],
    fuss: {
      hinweise: tk.hinweise,
      abkuerzungen: tk.abkuerzungen,
      quellen: tk.quellen,
      unbekannt: tk.unbekannt,
      diagrammdaten: tk.diagrammdaten,
      basis: tk.basis,
      veraenderung: tk.veraenderung,
      luecke: tk.luecke,
    },
  };
}

/** Trägt die Abkürzungen aus dem Glossar ein, die im Blatt vorkommen. */
export function mitAbkuerzungen(m: ExportModell, t: Texte): ExportModell {
  const texte = [
    m.titel,
    ...m.aufEinenBlick.flatMap((k) => [k.bezeichnung, k.zusatz ?? ""]),
    ...m.spalten.map((s) => s.titel),
    ...m.abschnitte.flatMap((a) => [a.titel ?? "", ...(a.spalten ?? []).map((s) => s.titel), ...a.zeilen.flatMap((z) => [z.bezeichnung, z.herleitung ?? ""])]),
    ...m.diagramme.map((d) => d.titel),
    ...m.hinweise.map((h) => h.text),
  ];
  const glossar = glossarKurz(t);
  return { ...m, abkuerzungen: abkuerzungenIn(texte, Object.keys(glossar)).map((kurz) => ({ kurz, lang: glossar[kurz] })) };
}

/** Glossar als „Kürzel → Erklärung“ (für den Fuß „Abkürzungen“). */
export function glossarKurz(t: Texte): Record<string, string> {
  return Object.fromEntries(
    Object.entries(t.glossar)
      .filter(([k]) => k !== "titel")
      .map(([, v]) => [(v as { kurz: string }).kurz, (v as { lang: string }).lang]),
  );
}

/** Zellwert aus einer Dezimalzahl (null = unbekannt). */
export const wert = (d: Decimal | null | undefined, extra: { typ?: SpaltenTyp; stellen?: number; formel?: Formel } = {}): ExportWert => ({
  w: d == null ? null : d.toString(),
  ...extra,
});

/** Prozentwert der App (53,2) als Anteil für Excel (0,532). */
export const anteil = (prozent: Decimal | null | undefined, extra: { typ?: SpaltenTyp; stellen?: number; formel?: Formel } = {}): ExportWert =>
  wert(prozent == null ? null : prozent.dividedBy(100), extra);

/** Fester Text in einer Zahlenspalte („variabel“, „–“). */
export const text = (inhalt: string): ExportWert => ({ w: null, text: inhalt });

/** Datum (ISO) oder unbekannt. */
export const datum = (d: IsoDatum | null | undefined): ExportWert => ({ w: d ?? null });

/** Summe einer Liste von Dezimalwerten: unbekannte Werte fehlen (wie SUMME in Excel); `luecken` zählt sie. */
export function summe(werte: Array<Decimal | null | undefined>, start: Decimal): { wert: Decimal; luecken: number } {
  let s = start;
  let luecken = 0;
  for (const w of werte) {
    if (w == null) luecken++;
    else s = s.plus(w);
  }
  return { wert: s, luecken };
}
