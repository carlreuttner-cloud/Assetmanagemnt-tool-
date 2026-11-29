import "server-only";
import { cache } from "react";
import type { Kontext } from "./kontext";
import { berechneUmfang, type Umfang } from "./umfang";

/**
 * Welchen Ausschnitt des Mandanten der Benutzer sehen darf.
 * `"alle"` heißt: keine Einschränkung innerhalb des Mandanten.
 *
 * Fachseiten müssen diese Listen beim Laden von Gesellschaften, Häusern,
 * Krediten und Mietern als Filter verwenden.
 *
 * Grundlage: „Alle Daten“ der Gruppen, Datenfreigaben und -sperren (Gruppen und Benutzer)
 * sowie die bisherigen Zuweisungen je Benutzer (Hausverwaltung: Häuser, Investor: Gesellschaften).
 */
export type Sichtbarkeit = Umfang;

/** Einmal je Anfrage berechnet (der Kontext ist je Anfrage dasselbe Objekt). */
export const sichtbarkeit = cache(async function sichtbarkeit(kontext: Kontext): Promise<Sichtbarkeit> {
  const { db, rechte, umfang } = kontext;
  if (rechte.admin) return { gesellschaftIds: "alle", hausIds: "alle" };
  const sperren = umfang.freigaben.some((f) => !f.freigabe);
  if (rechte.alleDaten && !sperren) return { gesellschaftIds: "alle", hausIds: "alle" };
  const [gesellschaften, haeuser] = await Promise.all([
    db.gesellschaft.findMany({ select: { id: true, portfolioId: true } }),
    db.haus.findMany({ select: { id: true, gesellschaftId: true } }),
  ]);
  return berechneUmfang({ alleDaten: rechte.alleDaten, freigaben: umfang.freigaben }, { gesellschaften, haeuser });
});

/** Hilfsfunktion für Prisma-Bedingungen: `where: { id: idFilter(s.hausIds) }` */
export function idFilter(ids: string[] | "alle") {
  return ids === "alle" ? undefined : { in: ids };
}
