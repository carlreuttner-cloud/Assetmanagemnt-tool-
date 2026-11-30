import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { ladeRechengrundlage } from "./portfolio";

const norm = (s: string | null) => (s ?? "").trim().toLocaleLowerCase("de-DE");

/** Städte der für den Benutzer sichtbaren Häuser mit ihren Stadtteilen (Schreibweise des ersten Hauses). */
export async function sichtbareOrte(kontext: Kontext): Promise<Array<{ ort: string; stadtteile: string[] }>> {
  const { haeuser } = await ladeRechengrundlage(kontext, { bereich: true });
  const stamm = await kontext.db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, orderBy: { bezeichnung: "asc" }, select: { ort: true, stadtteil: true } });
  const orte = new Map<string, { ort: string; stadtteile: Map<string, string> }>();
  for (const h of stamm) {
    if (!h.ort?.trim()) continue;
    const e = orte.get(norm(h.ort)) ?? { ort: h.ort.trim(), stadtteile: new Map<string, string>() };
    if (h.stadtteil?.trim()) e.stadtteile.set(norm(h.stadtteil), h.stadtteil.trim());
    orte.set(norm(h.ort), e);
  }
  return [...orte.values()].map((e) => ({ ort: e.ort, stadtteile: [...e.stadtteile.values()].sort((a, b) => a.localeCompare(b, "de")) })).sort((a, b) => a.ort.localeCompare(b.ort, "de"));
}

export const gleicherOrt = (a: string | null, b: string | null) => norm(a) !== "" && norm(a) === norm(b);
