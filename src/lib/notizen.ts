/**
 * Notizen und Kommentare: reine Regeln (ohne Datenbank), getestet in test/notizen.test.ts.
 *
 * Sichtbarkeit je Notiz:
 * - INTERN (Standard): nur interne Benutzer (Grundrolle Admin oder Mitarbeiter).
 * - GRUPPEN: intern und zusätzlich die Mitglieder der gewählten Gruppen.
 * Investoren, Hausverwaltungen und Externe sehen interne Notizen nie; `mandantDb` setzt die
 * Bedingung schon beim Lesen (`notizBedingung`), sie gilt damit auch in Suche, Exporten und KI.
 * Zusätzlich gilt der Daten-Umfang (Freigaben, Ausschnitt) und das Recht auf den Bereich des Objekts.
 */
import type { Bereich } from "@/lib/auth/rechte";

export const NOTIZ_ARTEN = ["gesellschaft", "haus", "kredit", "mieter", "einheit", "dokument"] as const;
export type NotizArt = (typeof NOTIZ_ARTEN)[number];

/** Bereich, dessen Recht für Notizen an diesem Objekt nötig ist. */
export const NOTIZ_BEREICH: Record<NotizArt, Bereich> = { gesellschaft: "gesellschaften", haus: "haeuser", kredit: "gesellschaften", mieter: "mieter", einheit: "haeuser", dokument: "dokumente" };

/** Zahlen, auf die sich eine Notiz beziehen kann (Schlüssel wie die Kennzahlen der Ansichten). */
export const NOTIZ_ZAHLEN = [
  "verkehrswert",
  "kaufpreis",
  "restschuld",
  "eigenkapital",
  "ltv",
  "dscr",
  "icr",
  "sollMonat",
  "istMonat",
  "leerstand",
  "kapitaldienst",
  "bruttoanfangsrendite",
  "kaufpreisfaktor",
  "zinssatz",
  "liquiditaet",
  "rueckstand",
] as const;
export type NotizZahl = (typeof NOTIZ_ZAHLEN)[number];

export const istNotizArt = (x: string): x is NotizArt => (NOTIZ_ARTEN as readonly string[]).includes(x);
export const istNotizZahl = (x: string): x is NotizZahl => (NOTIZ_ZAHLEN as readonly string[]).includes(x);

/** Interne Benutzer: nur sie sehen interne Notizen und dürfen Notizen schreiben. */
export const istIntern = (rolle: string) => rolle === "ADMIN" || rolle === "MITARBEITER";

export type NotizLeser = { intern: boolean; gruppenIds: string[] };

/** Darf dieser Leser die Notiz sehen? (ohne Daten-Umfang; den prüft die Abfrage) */
export function notizSichtbar(notiz: { sichtbarkeit: "INTERN" | "GRUPPEN"; gruppenIds: string[] }, leser: NotizLeser): boolean {
  if (leser.intern) return true;
  return notiz.sichtbarkeit === "GRUPPEN" && notiz.gruppenIds.some((g) => leser.gruppenIds.includes(g));
}

/** Prisma-Bedingung für nicht interne Leser (undefined = keine Einschränkung). */
export function notizBedingung(leser: NotizLeser | undefined): Record<string, unknown> | undefined {
  if (!leser || leser.intern) return undefined;
  return { sichtbarkeit: "GRUPPEN", gruppen: { some: { gruppeId: { in: leser.gruppenIds } } } };
}

type Bezug = { gesellschaftId: string | null; hausId: string | null; kreditId: string | null; mieterId: string | null; einheitId?: string | null; dokumentId: string | null };

/** Engstes Objekt einer Notiz mit Link zur Ansicht. */
export function notizBezug(n: Bezug): { art: NotizArt; id: string; href: string } | null {
  if (n.dokumentId) return { art: "dokument", id: n.dokumentId, href: `/import/dokumente/${n.dokumentId}` };
  if (n.mieterId) return { art: "mieter", id: n.mieterId, href: `/mieter/personen/${n.mieterId}` };
  if (n.einheitId) return { art: "einheit", id: n.einheitId, href: n.hausId ? `/haeuser/${n.hausId}#einheit-${n.einheitId}` : `/haeuser/einheiten/${n.einheitId}` };
  if (n.kreditId) return { art: "kredit", id: n.kreditId, href: `/gesellschaften/kredite/${n.kreditId}` };
  if (n.hausId) return { art: "haus", id: n.hausId, href: `/haeuser/${n.hausId}` };
  if (n.gesellschaftId) return { art: "gesellschaft", id: n.gesellschaftId, href: `/gesellschaften/${n.gesellschaftId}` };
  return null;
}

/** Bedingung für den Daten-Umfang: Haus geht vor Gesellschaft; ohne beides (Mandantenebene) immer sichtbar. */
export function notizUmfang(u: { gesellschaftIds: string[] | "alle"; hausIds: string[] | "alle" }): Record<string, unknown> | undefined {
  if (u.gesellschaftIds === "alle" && u.hausIds === "alle") return undefined;
  const h = u.hausIds === "alle" ? { not: null } : { in: u.hausIds };
  const g = u.gesellschaftIds === "alle" ? { not: null } : { in: u.gesellschaftIds };
  return { OR: [{ hausId: h }, { hausId: null, gesellschaftId: g }, { hausId: null, gesellschaftId: null }] };
}

/** Titel einer Aufgabe aus dem Notiztext (erste Zeile, gekürzt). */
export function aufgabenTitel(text: string, max = 120): string {
  const zeile = text.trim().split(/\r?\n/)[0].trim();
  return zeile.length <= max ? zeile : `${zeile.slice(0, max - 1).trimEnd()}…`;
}
