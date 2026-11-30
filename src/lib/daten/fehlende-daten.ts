import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { ermittleFehlendeDaten, type FehlenderWert, type LueckenHaus, type LueckenKredit } from "@/lib/fehlende-daten";
import { hilfeEintrag } from "@/lib/datenhilfe";
import { ladeRechengrundlage } from "./portfolio";

export interface FehlendeDaten {
  liste: FehlenderWert[];
  gesellschaften: Map<string, string>;
  haeuser: Map<string, string>;
}

/**
 * Fehlende Ausgangswerte im sichtbaren Ausschnitt (Rechte und Portfolio-Auswahl), optional nur
 * einer Gesellschaft oder eines Hauses. Felder aus Bereichen ohne Leserecht fallen weg.
 */
export async function ladeFehlendeDaten(kontext: Kontext, stichtag: IsoDatum, filter: { gesellschaftId?: string; hausId?: string } = {}): Promise<FehlendeDaten> {
  const grundlage = await ladeRechengrundlage(kontext, { ...filter, bereich: true });
  const hausIds = grundlage.haeuser.map((h) => h.id);
  const [hausZusatz, kreditNamen, gesellschaften] = await Promise.all([
    kontext.db.haus.findMany({
      where: { id: { in: hausIds } },
      select: { id: true, bezeichnung: true, kaufdatum: true, gutachten: { where: { bodenwert: { not: null } }, select: { id: true }, take: 1 }, einheiten: { select: { id: true, bezeichnung: true } } },
    }),
    kontext.db.kredit.findMany({ where: { id: { in: grundlage.kredite.map((k) => k.id) } }, select: { id: true, bezeichnung: true, kreditnummer: true } }),
    kontext.db.gesellschaft.findMany({ select: { id: true, name: true } }),
  ]);
  const zusatz = new Map(hausZusatz.map((h) => [h.id, h]));
  const haeuser: LueckenHaus[] = grundlage.haeuser.map((h) => {
    const z = zusatz.get(h.id)!;
    return { ...h, name: z.bezeichnung, kaufdatum: isoDatum(z.kaufdatum), bodenwertBekannt: z.gutachten.length > 0, einheitNamen: Object.fromEntries(z.einheiten.map((e) => [e.id, e.bezeichnung])) };
  });
  const namen = new Map(kreditNamen.map((k) => [k.id, [k.bezeichnung, k.kreditnummer].filter(Boolean).join(" · ")]));
  const kredite: LueckenKredit[] = grundlage.kredite
    // Beim Filter auf ein Haus nur Kredite, die dieses Haus belasten
    .filter((k) => !filter.hausId || k.haeuser.some((x) => x.hausId === filter.hausId))
    .map((k) => ({ daten: k, name: namen.get(k.id) ?? k.bezeichnung }));
  const liste = ermittleFehlendeDaten(haeuser, kredite, stichtag).filter((w) => darf(kontext.rechte, hilfeEintrag(w.feld).bereich));
  return {
    liste,
    gesellschaften: new Map(gesellschaften.map((g) => [g.id, g.name])),
    haeuser: new Map(hausZusatz.map((h) => [h.id, h.bezeichnung])),
  };
}
