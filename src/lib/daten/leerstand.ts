import "server-only";
import { bereichsSicht } from "@/lib/auth/auswahl";
import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal, type DezimalEingabe } from "@/lib/geld";
import type { LeerEinheit, LeerStandZeile, Leerstandsmeldung } from "@/lib/leerstand";
import type { Nutzungsart } from "@/lib/nutzungsart";
import { erlaubt } from "./portfolio";

export interface LeerstandDaten {
  einheiten: Array<LeerEinheit & { haus: string; gesellschaftId: string; gesellschaft: string; lage: string | null; meldungen: Leerstandsmeldung[] }>;
  /** Kostenpositionen je Einheit (Investitionen mit Einheit oder in einer Maßnahme der Einheit) */
  investitionen: Map<string, Array<{ id: string; datum: IsoDatum; betrag: Decimal; beschreibung: string; kategorie: string | null; massnahme: { id: string; bezeichnung: string } | null }>>;
  haeuser: Array<{ id: string; bezeichnung: string; gesellschaftId: string; gesellschaft: string }>;
}

/** Einheiten der sichtbaren Häuser mit Mietverhältnissen, Mieterlisten-Zeilen und Investitionen. */
const zahl = (w: DezimalEingabe | null) => (w === null ? null : dezimal(w));

export async function ladeLeerstandDaten(kontext: Kontext, filter: { g?: string; h?: string; art?: Nutzungsart }): Promise<LeerstandDaten> {
  const sicht = await bereichsSicht(kontext);
  const hausWhere = { id: erlaubt(sicht.hausIds, filter.h), ...(filter.g ? { gesellschaftId: filter.g } : {}) };
  const [haeuser, einheiten] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, gesellschaft: { select: { id: true, name: true } } } }),
    kontext.db.einheit.findMany({
      where: { haus: hausWhere, ...(filter.art ? { art: filter.art } : {}) },
      orderBy: [{ haus: { bezeichnung: "asc" } }, { bezeichnung: "asc" }],
      select: {
        id: true,
        hausId: true,
        bezeichnung: true,
        lage: true,
        art: true,
        flaeche: true,
        erwarteteMiete: true,
        haus: { select: { bezeichnung: true, gesellschaftId: true, gesellschaft: { select: { name: true } } } },
        mietverhaeltnisse: {
          select: { id: true, beginn: true, ende: true, sollMiete: true, mieter: { select: { name: true } }, vertragsangaben: { where: { feld: "anfangsmiete" }, select: { wert: true } } },
        },
        leerstandsmeldungen: {
          orderBy: [{ gemeldetAm: "asc" }, { erstelltAm: "asc" }],
          select: { id: true, gemeldetAm: true, status: true, freigegebenAb: true, einzugAb: true, quelle: true },
        },
      },
    }),
  ]);
  const ids = einheiten.map((e) => e.id);
  // Mieterlisten-Zeilen flach laden und den Stand (Stichtag, Quelle) je Liste nur einmal umwandeln: bei vielen
  // Mieterlisten sind das zehntausende Zeilen, aber nur wenige tausend Listen. Die Listen kommen wie bisher
  // ohne Stichtags-Filter (die Zeilen hängen fest an ihrer Liste).
  const zeilen = ids.length
    ? await kontext.db.mieterstandZeile.findMany({ where: { einheitId: { in: ids } }, select: { einheitId: true, standId: true, leer: true, art: true, flaeche: true, sollMiete: true, beginn: true } })
    : [];
  const standIds = [...new Set(zeilen.map((z) => z.standId))];
  const listen = standIds.length ? await (kontext.dbZum?.(null) ?? kontext.db).mieterstand.findMany({ where: { id: { in: standIds } }, select: { id: true, stichtag: true, quelle: true } }) : [];
  const liste = new Map(listen.map((l) => [l.id, { stichtag: isoDatum(l.stichtag), quelle: l.quelle }]));
  const staende = new Map<string, LeerStandZeile[]>();
  for (const z of zeilen) {
    const l = liste.get(z.standId);
    if (!l || !z.einheitId) continue;
    const eintrag: LeerStandZeile = { stichtag: l.stichtag, quelle: l.quelle, leer: z.leer, art: z.art, flaeche: zahl(z.flaeche), sollMiete: zahl(z.sollMiete), beginn: isoDatum(z.beginn) };
    const bisher = staende.get(z.einheitId);
    if (bisher) bisher.push(eintrag);
    else staende.set(z.einheitId, [eintrag]);
  }
  const kosten = ids.length
    ? await kontext.db.investition.findMany({
        where: { OR: [{ einheitId: { in: ids } }, { einheitId: null, massnahme: { einheitId: { in: ids } } }] },
        orderBy: { datum: "desc" },
        select: { id: true, datum: true, betrag: true, beschreibung: true, kategorie: true, einheitId: true, massnahme: { select: { id: true, bezeichnung: true, einheitId: true } } },
      })
    : [];
  const investitionen: LeerstandDaten["investitionen"] = new Map();
  for (const k of kosten) {
    const einheitId = k.einheitId ?? k.massnahme?.einheitId;
    if (!einheitId) continue;
    const liste = investitionen.get(einheitId) ?? [];
    liste.push({ id: k.id, datum: isoDatum(k.datum), betrag: dezimal(k.betrag), beschreibung: k.beschreibung, kategorie: k.kategorie, massnahme: k.massnahme ? { id: k.massnahme.id, bezeichnung: k.massnahme.bezeichnung } : null });
    investitionen.set(einheitId, liste);
  }
  return {
    haeuser: haeuser.map((h) => ({ id: h.id, bezeichnung: h.bezeichnung, gesellschaftId: h.gesellschaft.id, gesellschaft: h.gesellschaft.name })),
    investitionen,
    einheiten: einheiten.map((e) => ({
      id: e.id,
      hausId: e.hausId,
      haus: e.haus.bezeichnung,
      gesellschaftId: e.haus.gesellschaftId,
      gesellschaft: e.haus.gesellschaft.name,
      bezeichnung: e.bezeichnung,
      lage: e.lage,
      art: e.art,
      flaeche: dezimal(e.flaeche),
      erwarteteMiete: zahl(e.erwarteteMiete),
      mietverhaeltnisse: e.mietverhaeltnisse.map((m) => {
        let anfangsmiete: Decimal | null = null;
        try {
          anfangsmiete = m.vertragsangaben[0] ? dezimal(m.vertragsangaben[0].wert) : null;
        } catch {
          anfangsmiete = null;
        }
        return { id: m.id, mieter: m.mieter.name, beginn: isoDatum(m.beginn), ende: isoDatum(m.ende), sollMiete: dezimal(m.sollMiete), anfangsmiete };
      }),
      meldungen: e.leerstandsmeldungen.map((m) => ({ id: m.id, gemeldetAm: isoDatum(m.gemeldetAm), status: m.status, freigegebenAb: isoDatum(m.freigegebenAb), einzugAb: isoDatum(m.einzugAb), quelle: m.quelle })),
      staende: staende.get(e.id) ?? [],
    })),
  };
}
