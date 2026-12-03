import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { erlaubt } from "@/lib/daten/portfolio";

/** Auswahllisten für das Formular (nur sichtbare Häuser und Gesellschaften). */
export async function formularOptionen(kontext: Kontext) {
  const sicht = await sichtbarkeit(kontext);
  const [haeuser, gesellschaften] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, gesellschaft: { select: { name: true } } } }),
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { haeuser: haeuser.map((h) => ({ id: h.id, name: `${h.bezeichnung} (${h.gesellschaft.name})` })), gesellschaften };
}
