import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import { ermittleFehlendeDaten, ermittleWeitereLuecken, type FehlenderWert, type LueckenHaus, type LueckenKredit, type WeitereLuecke } from "@/lib/fehlende-daten";
import { gleicherOrt } from "@/lib/daten/maerkte";
import { ladeCheckliste } from "./dokumente";
import { BEZUG_PFAD_DOKUMENTE } from "@/lib/dokumente";
import { hilfeEintrag } from "@/lib/datenhilfe";
import { ladeRechengrundlage } from "./portfolio";

export interface FehlendeDaten {
  liste: FehlenderWert[];
  /** Unterlagen und Vergleichswerte außerhalb von DATENHILFE */
  weitere: WeitereLuecke[];
  gesellschaften: Map<string, string>;
  haeuser: Map<string, string>;
}

/**
 * Fehlende Ausgangswerte im sichtbaren Ausschnitt (Rechte und Portfolio-Auswahl), optional nur
 * einer Gesellschaft oder eines Hauses. Felder aus Bereichen ohne Leserecht fallen weg.
 */
export async function ladeFehlendeDaten(kontext: Kontext, stichtag: IsoDatum, filter: { gesellschaftId?: string; hausId?: string } = {}, optionen: { weitere?: boolean } = {}): Promise<FehlendeDaten> {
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
  const liste = ermittleFehlendeDaten(haeuser, kredite, stichtag, grundlage.referenzwerte).filter((w) => darf(kontext.rechte, hilfeEintrag(w.feld).bereich));
  const weitere = !optionen.weitere ? [] : await ladeWeitereLuecken(kontext, stichtag, grundlage.haeuser.map((h) => ({ id: h.id, gesellschaftId: h.gesellschaftId, name: zusatz.get(h.id)!.bezeichnung, hatWohnungen: h.einheiten.some((e) => e.art === "WOHNUNG") })), kredite, filter);
  return {
    liste,
    weitere,
    gesellschaften: new Map(gesellschaften.map((g) => [g.id, g.name])),
    haeuser: new Map(hausZusatz.map((h) => [h.id, h.bezeichnung])),
  };
}

/** Fehlende Unterlagen (Dokument-Checkliste) und Vergleichswerte (Marktmiete, Energieausweis, Tilgungsplan, Sondertilgungsrecht, Hausbudget). */
async function ladeWeitereLuecken(
  kontext: Kontext,
  stichtag: IsoDatum,
  haeuser: Array<{ id: string; gesellschaftId: string; name: string; hatWohnungen: boolean }>,
  kredite: LueckenKredit[],
  filter: { gesellschaftId?: string; hausId?: string },
): Promise<WeitereLuecke[]> {
  const hausIds = haeuser.map((h) => h.id);
  const kreditIds = kredite.map((k) => k.daten.id);
  const jahr = Number(stichtag.slice(0, 4));
  const [orte, markt, ausweise, budgets, kreditZusatz, checkliste] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: { in: hausIds } }, select: { id: true, ort: true } }),
    darf(kontext.rechte, "haeuser") ? kontext.db.marktdatum.findMany({ where: { art: "MIETE_WOHNEN", stichtag: { lte: alsDbDatum(stichtag) } }, select: { ort: true, hausId: true } }) : null,
    darf(kontext.rechte, "haeuser") ? kontext.db.energieausweis.findMany({ where: { hausId: { in: hausIds } }, select: { hausId: true, gueltigBis: true } }) : null,
    darf(kontext.rechte, "gesellschaften") ? kontext.db.hausbudget.findMany({ where: { hausId: { in: hausIds }, jahr }, select: { hausId: true } }) : null,
    darf(kontext.rechte, "gesellschaften") ? kontext.db.kredit.findMany({ where: { id: { in: kreditIds } }, select: { id: true, sondertilgungRecht: true, kreditart: true } }) : [],
    darf(kontext.rechte, "dokumente") ? ladeCheckliste(kontext, filter.hausId ? { bezug: "HAUS", id: filter.hausId } : filter.gesellschaftId ? { bezug: "GESELLSCHAFT", id: filter.gesellschaftId } : undefined, { bereich: true }) : null,
  ]);
  const ortVon = new Map(orte.map((o) => [o.id, o.ort]));
  const gesellschaftVonHaus = new Map(haeuser.map((h) => [h.id, h.gesellschaftId]));
  const zusatz = new Map(kreditZusatz.map((k) => [k.id, k]));
  const kreditVon = new Map(kredite.map((k) => [k.daten.id, k]));
  const dokumente =
    checkliste?.zeilen.flatMap((z) =>
      z.zellen
        .filter((c) => c.bewertung.status === "fehlt" || c.bewertung.status === "veraltet")
        .flatMap((c) => {
          const o = z.objekt;
          const gesellschaftId = o.bezug === "GESELLSCHAFT" ? o.id : o.bezug === "HAUS" ? gesellschaftVonHaus.get(o.id) : kreditVon.get(o.id)?.daten.gesellschaftId;
          if (!gesellschaftId) return [];
          const hausId = o.bezug === "HAUS" ? o.id : o.bezug === "KREDIT" ? (kreditVon.get(o.id)?.daten.haeuser[0]?.hausId ?? null) : null;
          return [{ art: c.bewertung.status === "fehlt" ? ("dokument" as const) : ("dokumentVeraltet" as const), was: c.vorgabe.name, objektId: o.id, objektName: o.name, gesellschaftId, hausId, href: `/dokumente/${BEZUG_PFAD_DOKUMENTE[o.bezug]}/${o.id}#v-${c.vorgabe.id}` }];
        }),
    ) ?? [];
  return ermittleWeitereLuecken({
    haeuser: haeuser.map((h) => ({
      ...h,
      marktmiete: markt === null || markt.some((m) => m.hausId === h.id || (!m.hausId && gleicherOrt(m.ort, ortVon.get(h.id) ?? null))),
      energieausweisGueltig: ausweise === null || ausweise.some((a) => a.hausId === h.id && (!a.gueltigBis || isoDatum(a.gueltigBis)! >= stichtag)),
      hausbudget: budgets === null || budgets.some((b) => b.hausId === h.id),
    })),
    kredite: kredite.flatMap(({ daten: k, name }) => {
      const z = zusatz.get(k.id);
      if (!z) return [];
      const bank = !z.kreditart || z.kreditart === "BANK";
      return [{ id: k.id, name, gesellschaftId: k.gesellschaftId, hausId: k.haeuser[0]?.hausId ?? null, tilgungsplanNoetig: bank && k.zinsArt === "FEST" && k.tilgungsart === "ANNUITAET", tilgungsplan: k.tilgungsplaene.length > 0, sondertilgungUnbekannt: bank && z.sondertilgungRecht === "UNBEKANNT" }];
    }),
    dokumente,
  });
}
