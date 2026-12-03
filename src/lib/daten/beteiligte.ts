import "server-only";
import { bereichsSicht } from "@/lib/auth/auswahl";
import type { Kontext } from "@/lib/auth/kontext";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { kontosummen } from "@/lib/kapitalkonto";
import type { Beteiligung } from "@/lib/beteiligte";
import { ladeGebuehrenGrundlagen } from "./gebuehren";

/**
 * Alle Gesellschafter der sichtbaren Gesellschaften mit Investor, Kapitalkonto und dem Ergebnis des
 * Verkaufs-Waterfalls zum Stichtag (Verkauf aller Häuser zu Verkehrswerten, ohne Kosten und Steuern).
 */
export async function ladeBeteiligungen(
  kontext: Kontext,
  stichtag: IsoDatum,
): Promise<{ beteiligungen: Beteiligung[]; ohneVertrag: string[] }> {
  const sicht = await bereichsSicht(kontext);
  const gesellschaften = await kontext.db.gesellschaft.findMany({
    where: {
      id: idFilter(sicht.gesellschaftIds),
      gesellschafter: { some: {} },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      waterfallvertrag: { select: { id: true } },
      gesellschafter: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          beteiligungProzent: true,
          investor: { select: { id: true, name: true, art: true } },
          bewegungen: { select: { art: true, datum: true, betrag: true } },
        },
      },
    },
  });
  // Eine gemeinsame Rechengrundlage für alle Gesellschaften statt rund 20 Abfragen je Gesellschaft
  const grundlagen = await ladeGebuehrenGrundlagen(kontext, gesellschaften.map((g) => g.id));
  const ergebnisse = gesellschaften.map((g) => grundlagen.get(g.id)?.waterfallAm(stichtag, { ohneKosten: true }) ?? null);
  const beteiligungen: Beteiligung[] = gesellschaften.flatMap((g, i) => {
    const wf = ergebnisse[i];
    return g.gesellschafter.map((gs) => ({
      gesellschafterId: gs.id,
      name: gs.name,
      investor: gs.investor,
      gesellschaft: { id: g.id, name: g.name },
      beteiligungProzent:
        gs.beteiligungProzent === null ? null : dezimal(gs.beteiligungProzent),
      konto: kontosummen(
        gs.bewegungen.map((b) => ({
          art: b.art,
          datum: isoDatum(b.datum),
          betrag: dezimal(b.betrag),
        })),
      ),
      exit: wf?.gesellschafter.find((a) => a.id === gs.id) ?? null,
      luecken: wf?.luecken ?? [],
    }));
  });
  return {
    beteiligungen,
    ohneVertrag: gesellschaften
      .filter((g) => !g.waterfallvertrag)
      .map((g) => g.name),
  };
}
