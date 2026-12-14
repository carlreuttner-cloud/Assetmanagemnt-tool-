/**
 * Auswahl vor dem Excel-Export: welche Abschnitte und Spalten des Exportmodells auf das Blatt
 * kommen, und Prüfregeln dazu (reiner Code, ohne KI). Die KI-Prüfung bekommt nur Abschnitts- und
 * Spaltennamen, nie Zellwerte. Abkürzungen stehen immer im Fuß des Blatts.
 */
import { abschnittSpalten, blickWert, type ExportModell } from "@/lib/export/modell";

/** Eine Spaltengruppe: die Spalten des Modells (id „“) oder eines Abschnitts mit eigenen Spalten. */
export type ExportTabelleInfo = {
  id: string;
  /** Name der Gruppe (Seitentitel bzw. Abschnitt) */
  blatt: string;
  /** Spaltennamen nach dem Aufteilen von Monat/Jahr (Excel-Spalten) */
  spalten: string[];
};

export type ExportAbschnittInfo = { id: string; titel: string; zeilen: number; gruppe: string };

export type ExportAuswahl = {
  /** „Auf einen Blick“ */
  kacheln: boolean;
  abschnitte: Record<string, boolean>;
  /** Je Spaltengruppe: Spalte an/aus */
  spalten: Record<string, boolean[]>;
};

export type AuswahlHinweis = { art: "warnung" | "hinweis"; text: string; tabelle?: string };

export type AuswahlTexte = {
  leer: string;
  /** {tabelle}, {spalte}, {fehlt} */
  monatJahr: string;
  /** {tabelle} */
  keineSpalten: string;
  monat: string;
  jahr: string;
};

const titelOhneUmbruch = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/-\s(?=\p{Ll})/gu, "");

/** Spaltengruppen und Abschnitte eines Modells für den Auswahldialog. */
export function auswahlInfo(m: ExportModell): { gruppen: ExportTabelleInfo[]; abschnitte: ExportAbschnittInfo[] } {
  const gruppen: ExportTabelleInfo[] = [];
  if (m.spalten.length) gruppen.push({ id: "", blatt: m.titel, spalten: m.spalten.map((s) => titelOhneUmbruch(s.titel)) });
  for (const a of m.abschnitte) if (a.spalten?.length) gruppen.push({ id: a.id, blatt: a.titel ?? m.titel, spalten: a.spalten.map((s) => titelOhneUmbruch(s.titel)) });
  const abschnitte = m.abschnitte.map((a) => ({
    id: a.id,
    titel: [a.nr, a.titel].filter(Boolean).join(" ") || a.zeilen[0]?.bezeichnung || a.id,
    zeilen: a.zeilen.length,
    gruppe: a.spalten?.length ? a.id : "",
  }));
  return { gruppen, abschnitte };
}

/** Leere Auswahl: alles an. */
export function alleAn(gruppen: ExportTabelleInfo[], abschnitte: Array<{ id: string }>, kacheln: boolean): ExportAuswahl {
  return {
    kacheln,
    abschnitte: Object.fromEntries(abschnitte.map((a) => [a.id, true])),
    spalten: Object.fromEntries(gruppen.map((g) => [g.id, g.spalten.map(() => true)])),
  };
}

const fuelle = (text: string, werte: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => werte[k] ?? "");

/** Abkürzungen aus dem Glossar, die in den Texten als eigenes Wort vorkommen. */
export function abkuerzungenIn(texte: string[], begriffe: string[]): string[] {
  // Alle Texte einmal zusammenfügen statt je Abkürzung jeden Text einzeln zu durchsuchen (große Exporte
  // haben tausende Zeilen). Der Zeilenumbruch ist kein Buchstabe und trennt die Texte wie Anfang und Ende.
  const alles = texte.join("\n");
  return [...new Set(begriffe)].filter((b) => new RegExp(`(^|[^\\p{L}])${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(alles));
}

/**
 * Prüft die Auswahl mit festen Regeln:
 * - nichts gewählt;
 * - Spaltengruppe ohne Spalte (deren Abschnitte zeigen dann nur Bezeichnungen);
 * - Monatswert ohne zugehörigen Jahreswert (oder umgekehrt), z. B. Miete Monat ohne JNKM.
 */
export function pruefeAuswahl(gruppen: ExportTabelleInfo[], abschnitte: ExportAbschnittInfo[], auswahl: ExportAuswahl, t: AuswahlTexte): AuswahlHinweis[] {
  const hinweise: AuswahlHinweis[] = [];
  const aktiv = abschnitte.filter((a) => auswahl.abschnitte[a.id]);
  if (!auswahl.kacheln && aktiv.length === 0) return [{ art: "warnung", text: t.leer }];
  for (const g of gruppen) {
    // Gruppe eines Abschnitts nur prüfen, wenn der Abschnitt an ist
    if (g.id && !auswahl.abschnitte[g.id]) continue;
    if (!g.id && !aktiv.some((a) => a.gruppe === "")) continue;
    const an = auswahl.spalten[g.id] ?? [];
    if (!an.some(Boolean)) {
      hinweise.push({ art: "hinweis", text: fuelle(t.keineSpalten, { tabelle: g.blatt }), tabelle: g.id });
      continue;
    }
    const monat = ` – ${t.monat}`;
    const jahr = ` – ${t.jahr}`;
    g.spalten.forEach((name, i) => {
      if (!name.endsWith(monat)) return;
      const basis = name.slice(0, -monat.length);
      const j = g.spalten.indexOf(basis + jahr);
      if (j < 0 || an[i] === an[j]) return;
      const fehlt = an[i] ? t.jahr : t.monat;
      hinweise.push({ art: "warnung", text: fuelle(t.monatJahr, { tabelle: g.blatt, spalte: basis, fehlt }), tabelle: g.id });
    });
  }
  return hinweise;
}

/** Beschreibung der Auswahl für die KI-Prüfung: nur Namen, keine Werte. */
export function auswahlBeschreibung(seite: string, gruppen: ExportTabelleInfo[], abschnitte: ExportAbschnittInfo[], kachelTitel: string[], auswahl: ExportAuswahl) {
  return {
    seite,
    kennzahlen: auswahl.kacheln ? kachelTitel : [],
    abschnitte: abschnitte.map((a) => ({ titel: a.titel, exportiert: !!auswahl.abschnitte[a.id] })),
    tabellen: gruppen.map((g) => {
      const an = auswahl.spalten[g.id] ?? [];
      return {
        blatt: g.blatt,
        gewaehlt: g.spalten.filter((_, i) => an[i]),
        weggelassen: g.spalten.filter((_, i) => !an[i]),
      };
    }),
  };
}
export type AuswahlBeschreibung = ReturnType<typeof auswahlBeschreibung>;

/**
 * Wendet die Auswahl auf das Modell an: abgewählte Abschnitte und Spalten fallen weg, ebenso
 * „Auf einen Blick“. Formeln, die auf Weggefallenes verweisen, schreibt der Renderer als festen Wert.
 */
export function wendeAuswahlAn(m: ExportModell, auswahl: ExportAuswahl): ExportModell {
  const spaltenAn = (gruppe: string, spalten: ExportModell["spalten"]) => spalten.filter((_, i) => auswahl.spalten[gruppe]?.[i] !== false);
  return {
    ...m,
    // Werte „Auf einen Blick“ vorher festhalten: der verwiesene Abschnitt kann abgewählt sein
    aufEinenBlick: auswahl.kacheln ? m.aufEinenBlick.map((k) => ({ ...k, wert: blickWert(m, k) })) : [],
    spalten: spaltenAn("", m.spalten),
    abschnitte: m.abschnitte
      .filter((a) => auswahl.abschnitte[a.id] !== false)
      .map((a) => (a.spalten ? { ...a, spalten: spaltenAn(a.id, abschnittSpalten(m, a)) } : a)),
  };
}
