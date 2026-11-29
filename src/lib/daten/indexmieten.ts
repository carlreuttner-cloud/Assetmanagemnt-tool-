import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { heute, isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { indexAnpassung, type IndexErgebnis, type IndexRegel, type Indexpunkt } from "@/lib/indexmiete";
import { erlaubt } from "./portfolio";

export async function ladeIndexwerte(kontext: Kontext, reihe = "VPI"): Promise<Indexpunkt[]> {
  const zeilen = await kontext.db.indexwert.findMany({ where: { reihe }, orderBy: { monat: "asc" }, select: { basisjahr: true, monat: true, wert: true, quelle: true, abgerufenAm: true } });
  return zeilen.map((z) => ({ basisjahr: z.basisjahr, monat: isoDatum(z.monat), wert: dezimal(z.wert), quelle: z.quelle, abgerufenAm: isoDatum(z.abgerufenAm) }));
}

/** Felder eines Mietverhältnisses, die die Indexregel bilden. */
export const INDEX_FELDER = {
  beginn: true,
  sollMiete: true,
  letzteMieterhoehung: true,
  indexmiete: true,
  indexBasisMonat: true,
  indexBasisjahr: true,
  indexBasisWert: true,
  indexSchwelle: true,
  indexSchwelleArt: true,
  indexWeitergabeProzent: true,
  indexMindestabstandMonate: true,
} as const;

type IndexZeile = {
  beginn: Date;
  sollMiete: unknown;
  letzteMieterhoehung: Date | null;
  indexBasisMonat: Date | null;
  indexBasisjahr: number | null;
  indexBasisWert: unknown;
  indexSchwelle: unknown;
  indexSchwelleArt: "PROZENT" | "PUNKTE" | null;
  indexWeitergabeProzent: unknown;
  indexMindestabstandMonate: number | null;
};

const dez = (x: unknown) => (x === null || x === undefined ? null : dezimal(x as string));

export function indexRegelAus(mv: IndexZeile, einheitArt: IndexRegel["einheitArt"]): IndexRegel {
  return {
    einheitArt,
    miete: dezimal(mv.sollMiete as string),
    beginn: isoDatum(mv.beginn),
    letzteMieterhoehung: isoDatum(mv.letzteMieterhoehung),
    basisMonat: isoDatum(mv.indexBasisMonat),
    basisjahr: mv.indexBasisjahr,
    basisWert: dez(mv.indexBasisWert),
    schwelle: dez(mv.indexSchwelle),
    schwelleArt: mv.indexSchwelleArt,
    weitergabeProzent: dez(mv.indexWeitergabeProzent),
    mindestabstandMonate: mv.indexMindestabstandMonate,
  };
}

export type IndexmieteZeile = {
  id: string;
  mieter: string;
  einheit: string;
  einheitArt: IndexRegel["einheitArt"];
  haus: string;
  gesellschaftId: string;
  regel: IndexRegel;
  ergebnis: IndexErgebnis;
};

/** Alle laufenden Mietverhältnisse mit Indexmiete in der gewählten Ansicht, mit Berechnung. */
export async function ladeIndexmieten(kontext: Kontext, stichtag: IsoDatum = heute()): Promise<{ zeilen: IndexmieteZeile[]; werte: Indexpunkt[] }> {
  const sicht = await bereichsSicht(kontext);
  const [mvs, werte] = await Promise.all([
    kontext.db.mietverhaeltnis.findMany({
      where: { indexmiete: true, einheit: { hausId: erlaubt(sicht.hausIds) }, OR: [{ ende: null }, { ende: { gte: new Date(`${stichtag}T00:00:00Z`) } }] },
      orderBy: [{ einheit: { haus: { bezeichnung: "asc" } } }, { einheit: { bezeichnung: "asc" } }],
      select: { id: true, ...INDEX_FELDER, mieter: { select: { name: true } }, einheit: { select: { bezeichnung: true, art: true, haus: { select: { bezeichnung: true, gesellschaftId: true } } } } },
    }),
    ladeIndexwerte(kontext),
  ]);
  const zeilen = mvs.map((mv) => {
    const regel = indexRegelAus(mv, mv.einheit.art);
    return {
      id: mv.id,
      mieter: mv.mieter.name,
      einheit: mv.einheit.bezeichnung,
      einheitArt: mv.einheit.art,
      haus: mv.einheit.haus.bezeichnung,
      gesellschaftId: mv.einheit.haus.gesellschaftId,
      regel,
      ergebnis: indexAnpassung(regel, werte, stichtag),
    };
  });
  return { zeilen, werte };
}
