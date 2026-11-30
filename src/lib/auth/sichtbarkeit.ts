import "server-only";
import type { Kontext } from "./kontext";
import type { Bereich } from "./rechte";
import type { Umfang } from "./umfang";

/**
 * Welchen Ausschnitt des Mandanten der Benutzer sehen darf.
 * `"alle"` heißt: keine Einschränkung innerhalb des Mandanten.
 *
 * Fachseiten müssen diese Listen beim Laden von Gesellschaften, Häusern,
 * Krediten und Mietern als Filter verwenden.
 *
 * Grundlage: „Alle Daten“ der Gruppen, Datenfreigaben und -sperren (Gruppen und Benutzer),
 * die bisherigen Zuweisungen je Benutzer (Hausverwaltung: Häuser, Investor: Gesellschaften)
 * und der Ausschnitt des Bereichs, den `pruefeZugriff(bereich)` geprüft hat (die engere Regel
 * gewinnt). Ohne Bereich (z. B. API-Schlüssel) gilt der engste Ausschnitt aller Bereiche.
 * Aufgelöst wird einmal je Anfrage beim Aufbau des Kontexts (`ladeRechte`).
 */
export type Sichtbarkeit = Umfang;

export async function sichtbarkeit(kontext: Kontext): Promise<Sichtbarkeit> {
  return sichtbarkeitFuer(kontext, kontext.bereich);
}

/** Umfang eines bestimmten Bereichs (z. B. für Mieterangaben auf einer Häuser-Seite). */
export function sichtbarkeitFuer(kontext: Kontext, bereich: Bereich | null): Sichtbarkeit {
  const u = kontext.umfang;
  if (!bereich) return u.engster;
  return u.bereiche[bereich] ?? u.basis;
}

/** Liegt ein Haus bzw. eine Gesellschaft im Ausschnitt eines Bereichs? */
export function imAusschnitt(kontext: Kontext, bereich: Bereich, bezug: { hausId?: string | null; gesellschaftId?: string | null }): boolean {
  const s = sichtbarkeitFuer(kontext, bereich);
  if (bezug.hausId) return s.hausIds === "alle" || s.hausIds.includes(bezug.hausId);
  if (bezug.gesellschaftId) return s.gesellschaftIds === "alle" || s.gesellschaftIds.includes(bezug.gesellschaftId);
  return true;
}

/** Hilfsfunktion für Prisma-Bedingungen: `where: { id: idFilter(s.hausIds) }` */
export function idFilter(ids: string[] | "alle") {
  return ids === "alle" ? undefined : { in: ids };
}
