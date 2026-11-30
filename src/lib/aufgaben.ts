/**
 * Aufgaben (Phase 70): reine Funktionen ohne Datenbank.
 * Eine Aufgabe entsteht aus einer Frist, einer Warnung oder von Hand. Je Frist bzw. Warnung gibt es
 * höchstens eine offene Aufgabe (fester Schlüssel); ist sie erledigt, kann eine neue angelegt werden.
 */
import type { IsoDatum } from "./datum";
import type { Frist } from "./fristen";

export const AUFGABEN_FILTER = ["offen", "meine", "ueberfaellig", "erledigt", "alle"] as const;
export type AufgabenFilter = (typeof AUFGABEN_FILTER)[number];

/** Fester Schlüssel einer Frist: Art, Objekt und Datum. */
export function fristSchluessel(f: Pick<Frist, "art" | "href" | "datum">): string {
  return `frist|${f.art}|${f.href}|${f.datum}`;
}

export type Faelligkeit = "ohne" | "ueberfaellig" | "heute" | "bald" | "spaeter";

/** Fälligkeit einer offenen Aufgabe; „bald“ = innerhalb von 14 Tagen. */
export function faelligkeit(faelligAm: IsoDatum | null, stichtag: IsoDatum): Faelligkeit {
  if (!faelligAm) return "ohne";
  if (faelligAm < stichtag) return "ueberfaellig";
  if (faelligAm === stichtag) return "heute";
  const tage = (Date.parse(faelligAm) - Date.parse(stichtag)) / 86_400_000;
  return tage <= 14 ? "bald" : "spaeter";
}

/** Sortierung: offene vor erledigten, dann nach Fälligkeit (ohne Datum zuletzt), dann nach Anlage. */
export function sortiereAufgaben<T extends { status: "OFFEN" | "ERLEDIGT"; faelligAm: IsoDatum | null; erstelltAm: Date }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => {
    if (a.status !== b.status) return a.status === "OFFEN" ? -1 : 1;
    if (a.faelligAm !== b.faelligAm) {
      if (!a.faelligAm) return 1;
      if (!b.faelligAm) return -1;
      return a.faelligAm < b.faelligAm ? -1 : 1;
    }
    return a.erstelltAm.getTime() - b.erstelltAm.getTime();
  });
}

/** Passt eine Aufgabe zum Filter? */
export function passtFilter(
  a: { status: "OFFEN" | "ERLEDIGT"; faelligAm: IsoDatum | null; zustaendigId: string | null },
  filter: AufgabenFilter,
  benutzerId: string,
  stichtag: IsoDatum,
): boolean {
  switch (filter) {
    case "offen":
      return a.status === "OFFEN";
    case "meine":
      return a.status === "OFFEN" && a.zustaendigId === benutzerId;
    case "ueberfaellig":
      return a.status === "OFFEN" && faelligkeit(a.faelligAm, stichtag) === "ueberfaellig";
    case "erledigt":
      return a.status === "ERLEDIGT";
    case "alle":
      return true;
  }
}
