import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import type { MieteLautListe } from "@/lib/kappungsgrenze";

/**
 * Mieten je Einheit laut gespeicherten Mieterlisten (Mieterstände), für die Kappungsgrenze.
 * Je Zeile zählt die vertragliche Soll-Miete; Zeilen ohne Miete oder als „leer“ markiert fehlen.
 * Der Aufrufer ordnet über den Mietbeginn dem Mietverhältnis zu.
 */
export async function ladeMiethistorie(kontext: Kontext, einheitIds: string[]): Promise<Map<string, Array<MieteLautListe & { beginn: IsoDatum | null }>>> {
  const karte = new Map<string, Array<MieteLautListe & { beginn: IsoDatum | null }>>();
  if (einheitIds.length === 0) return karte;
  const zeilen = await kontext.db.mieterstandZeile.findMany({
    where: { einheitId: { in: einheitIds }, sollMiete: { not: null }, NOT: { leer: true } },
    select: { einheitId: true, sollMiete: true, beginn: true, stand: { select: { stichtag: true, quelle: true } } },
    // bei mehreren Ständen zum selben Stichtag gilt der zuletzt angelegte (er steht dann zuletzt)
    orderBy: { stand: { erstelltAm: "asc" } },
  });
  for (const z of zeilen) {
    if (!z.einheitId || z.sollMiete === null) continue;
    const liste = karte.get(z.einheitId) ?? [];
    liste.push({ stichtag: isoDatum(z.stand.stichtag)!, miete: dezimal(z.sollMiete.toString()), quelle: z.stand.quelle, beginn: isoDatum(z.beginn) });
    karte.set(z.einheitId, liste);
  }
  return karte;
}

/** Einträge, die zu einem Mietverhältnis passen: gleicher Mietbeginn oder Beginn unbekannt, Stichtag ab Mietbeginn. */
export function historieFuer(liste: Array<MieteLautListe & { beginn: IsoDatum | null }> | undefined, beginn: IsoDatum): MieteLautListe[] {
  return (liste ?? []).filter((h) => (h.beginn === null || h.beginn === beginn) && h.stichtag >= beginn);
}
