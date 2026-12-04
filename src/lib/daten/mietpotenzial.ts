import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import { maerkte } from "@/lib/maerkte";
import type { Marktdatum } from "@/lib/marktvergleich";

/**
 * Mietpotenzial pro Jahr über die sichtbaren Häuser (wie unter Analyse → Märkte): je Haus mit
 * passender Marktmiete (Marktmiete − eigene Miete je m²) × vermietete Wohnfläche × 12, nur positive
 * Werte. Ohne Marktdaten für irgendein Haus null (die Kachel entfällt dann).
 */
export async function ladeMietpotenzial(kontext: Kontext, haeuser: HausDaten[], stichtag: IsoDatum): Promise<{ summe: Decimal; mitMarkt: number; gesamt: number } | null> {
  if (haeuser.length === 0) return null;
  const [stamm, roh] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, select: { id: true, bezeichnung: true, ort: true, stadtteil: true } }),
    kontext.db.marktdatum.findMany({ where: { hausId: null }, orderBy: [{ stichtag: "desc" }] }),
  ]);
  if (roh.length === 0) return null;
  const daten: Marktdatum[] = roh.map((d) => ({
    id: d.id,
    art: d.art,
    hausId: d.hausId,
    ort: d.ort,
    stadtteil: d.stadtteil,
    wert: dezimal(d.wert),
    wertVon: d.wertVon === null ? null : dezimal(d.wertVon),
    wertBis: d.wertBis === null ? null : dezimal(d.wertBis),
    link: d.link,
    abgerufenAm: isoDatum(d.abgerufenAm),
    stichtag: isoDatum(d.stichtag),
    quelle: d.quelle,
    zinsbindungJahre: d.zinsbindungJahre,
  }));
  const staedte = maerkte(
    stamm.map((h) => ({ id: h.id, name: h.bezeichnung, ort: h.ort, stadtteil: h.stadtteil, breitengrad: null, laengengrad: null, daten: haeuser.find((x) => x.id === h.id)! })),
    daten,
    stichtag,
  );
  const mitMarkt = staedte.reduce((n, s) => n + s.potenzialHaeuser, 0);
  if (mitMarkt === 0) return null;
  return { summe: staedte.reduce((x, s) => (s.potenzial ? x.plus(s.potenzial) : x), dezimal(0)), mitMarkt, gesamt: haeuser.length };
}
