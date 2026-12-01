import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import type { MieteLautListe } from "@/lib/kappungsgrenze";
import { erkenneMietaenderungen, type Entscheidung, type ListenPunkt, type Mietaenderung } from "@/lib/mietaenderung";
import { historieFuer, ladeMiethistorie } from "./miethistorie";

/** Was je Mietverhältnis für die Erkennung gebraucht wird. */
export type MvBasis = { id: string; einheitId: string; beginn: IsoDatum; ende: IsoDatum | null; indexmiete: boolean };
export type Historie = Map<string, Array<MieteLautListe & { beginn: IsoDatum | null }>>;

/** Gespeicherte Entscheidungen je Mietverhältnis. */
async function ladeEntscheidungen(kontext: Kontext, mvIds: string[]): Promise<Map<string, Entscheidung[]>> {
  const karte = new Map<string, Entscheidung[]>();
  if (mvIds.length === 0) return karte;
  const zeilen = await kontext.db.mietaenderung.findMany({ where: { mietverhaeltnisId: { in: mvIds } } });
  for (const z of zeilen) {
    const liste = karte.get(z.mietverhaeltnisId) ?? [];
    liste.push({ datum: isoDatum(z.datum), art: z.art, grund: z.minderungGrund, von: isoDatum(z.minderungVon), bis: isoDatum(z.minderungBis), notiz: z.notiz, am: z.entschiedenAm, durch: z.entschiedenVon });
    karte.set(z.mietverhaeltnisId, liste);
  }
  return karte;
}

/** Ids der Mietverhältnisse mit gespeicherter Entscheidung (z. B. bestätigte Minderung); günstig für große Listen. */
export async function mvIdsMitEntscheidung(kontext: Kontext, mvIds?: string[]): Promise<Set<string>> {
  const zeilen = await kontext.db.mietaenderung.findMany({ where: mvIds ? { mietverhaeltnisId: { in: mvIds } } : {}, select: { mietverhaeltnisId: true }, distinct: ["mietverhaeltnisId"] });
  return new Set(zeilen.map((z) => z.mietverhaeltnisId));
}

/** Soll-Mieten laut Mieterlisten für ein Mietverhältnis und die letzte Miete des Vormieters. */
export function punkteFuer(liste: Array<MieteLautListe & { beginn: IsoDatum | null }> | undefined, mv: Pick<MvBasis, "beginn" | "ende">): { punkte: ListenPunkt[]; vormiete: ListenPunkt | null } {
  const punkte = historieFuer(liste, mv.beginn).filter((h) => !mv.ende || h.stichtag <= mv.ende);
  const vorher = (liste ?? []).filter((h) => h.stichtag < mv.beginn && h.beginn !== mv.beginn).sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
  return { punkte, vormiete: vorher.at(-1) ?? null };
}

/**
 * Mietänderungen je Mietverhältnis (src/lib/mietaenderung.ts) aus den gespeicherten Mieterlisten und den
 * gespeicherten Entscheidungen. `historie` kann eine schon geladene Mieterlisten-Historie sein.
 */
export async function ladeMietaenderungen(kontext: Kontext, mvs: MvBasis[], historie?: Historie): Promise<Map<string, Mietaenderung[]>> {
  const karte = new Map<string, Mietaenderung[]>();
  if (mvs.length === 0) return karte;
  const [entscheidungen, hist] = await Promise.all([ladeEntscheidungen(kontext, mvs.map((m) => m.id)), historie ?? ladeMiethistorie(kontext, [...new Set(mvs.map((m) => m.einheitId))])]);
  for (const mv of mvs) {
    const { punkte, vormiete } = punkteFuer(hist.get(mv.einheitId), mv);
    karte.set(mv.id, erkenneMietaenderungen({ punkte, beginn: mv.beginn, indexmiete: mv.indexmiete, vormiete, entscheidungen: entscheidungen.get(mv.id) ?? [] }));
  }
  return karte;
}
