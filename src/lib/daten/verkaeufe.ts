import "server-only";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { ansichtStichtag, dbMitVerkauften, type Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { verkaufKennzahlen, type VerkaufEingabe, type VerkaufKennzahlen } from "@/lib/verkauf";
import { erlaubt } from "./portfolio";
import { ladeMietverlaufJeHaus } from "./mieterstand";

export interface VerkauftesHaus {
  id: string;
  bezeichnung: string;
  ort: string | null;
  gesellschaftId: string;
  gesellschaft: string;
  kaeufer: string | null;
  verkaufQuelle: string | null;
  /** Übergang Nutzen/Lasten liegt nach dem Stichtag: Verkauf vereinbart, Haus zählt noch zum Bestand */
  vereinbart: boolean;
  eingabe: VerkaufEingabe;
  kennzahlen: VerkaufKennzahlen;
  /** Quelle der Mieterliste und des Verkehrswerts für die Herleitung */
  mieteQuelle: string | null;
  verkehrswertQuelle: string | null;
}

/**
 * Alle Häuser mit Verkaufsdatum im sichtbaren Ausschnitt (mit Portfolio-Auswahl): verkaufte (Übergang bis zum
 * Stichtag der Ansicht) und vereinbarte (Übergang danach). Kennzahlen aus src/lib/verkauf.ts.
 */
export async function ladeVerkaeufe(kontext: Kontext): Promise<{ stichtag: IsoDatum; haeuser: VerkauftesHaus[] }> {
  const stichtag = ansichtStichtag(kontext);
  const sicht = await bereichsSicht(kontext);
  const db = dbMitVerkauften(kontext);
  const haeuser = await db.haus.findMany({
    where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds), // In der Stichtags-Ansicht nur Verkäufe bis zum Stichtag (ob ein späterer damals schon vereinbart war, ist unbekannt).
      verkaufsdatum: kontext.standZum ? { lte: new Date(`${stichtag}T23:59:59.999Z`) } : { not: null },
    },
    orderBy: { verkaufsdatum: "desc" },
    select: {
      id: true,
      bezeichnung: true,
      ort: true,
      gesellschaftId: true,
      gesellschaft: { select: { name: true } },
      kaufdatum: true,
      kaufpreis: true,
      kaufnebenkosten: true,
      verkaufsdatum: true,
      verkaufspreis: true,
      verkaufskosten: true,
      kreditabloese: true,
      vorfaelligkeit: true,
      kaeufer: true,
      verkaufQuelle: true,
      verkehrswerte: { select: { wert: true, stichtag: true, quelle: true }, orderBy: { stichtag: "desc" } },
      investitionen: { select: { betrag: true, datum: true } },
    },
  });
  // Mieterlisten verkaufter Häuser blendet der Bestandsfilter aus; hier werden sie gebraucht
  const verlauf = haeuser.length ? await ladeMietverlaufJeHaus({ ...kontext, db }, { in: haeuser.map((h) => h.id) }) : [];
  const n = (x: unknown) => (x === null || x === undefined ? null : dezimal(String(x)));

  return {
    stichtag,
    haeuser: haeuser.map((h) => {
      const verkaufsdatum = isoDatum(h.verkaufsdatum!);
      const vw = h.verkehrswerte.find((v) => isoDatum(v.stichtag) <= verkaufsdatum) ?? null;
      // letzte Mieterliste bis zum Verkauf (je Stichtag die zuletzt angelegte)
      const staende = verlauf
        .filter((s) => s.hausId === h.id && s.stichtag <= verkaufsdatum)
        .sort((a, b) => (a.stichtag === b.stichtag ? a.erstelltAm.localeCompare(b.erstelltAm) : a.stichtag.localeCompare(b.stichtag)));
      const stand = staende.at(-1) ?? null;
      const eingabe: VerkaufEingabe = {
        kaufdatum: isoDatum(h.kaufdatum),
        kaufpreis: n(h.kaufpreis),
        kaufnebenkosten: n(h.kaufnebenkosten),
        verkaufsdatum,
        verkaufspreis: n(h.verkaufspreis),
        verkaufskosten: n(h.verkaufskosten),
        kreditabloese: n(h.kreditabloese),
        vorfaelligkeit: n(h.vorfaelligkeit),
        investitionen: h.investitionen.filter((i) => isoDatum(i.datum) <= verkaufsdatum).reduce((s, i) => s.plus(dezimal(String(i.betrag))), dezimal(0)),
        verkehrswert: vw ? { wert: dezimal(String(vw.wert)), stichtag: isoDatum(vw.stichtag) } : null,
        miete: stand ? { sollMonat: stand.sollMonat, unvollstaendig: stand.sollUnvollstaendig, stichtag: stand.stichtag } : null,
      };
      return {
        id: h.id,
        bezeichnung: h.bezeichnung,
        ort: h.ort,
        gesellschaftId: h.gesellschaftId,
        gesellschaft: h.gesellschaft.name,
        kaeufer: h.kaeufer,
        verkaufQuelle: h.verkaufQuelle,
        vereinbart: verkaufsdatum > stichtag,
        eingabe,
        kennzahlen: verkaufKennzahlen(eingabe),
        mieteQuelle: stand?.quelle ?? null,
        verkehrswertQuelle: vw?.quelle ?? null,
      };
    }),
  };
}

/** Verkaufsdatum und Käufer eines Hauses, auch wenn es zum Stichtag nicht mehr im Bestand ist (null = nicht verkauft oder nicht sichtbar). */
export async function ladeVerkauf(kontext: Kontext, hausId: string): Promise<{ verkaufsdatum: IsoDatum; kaeufer: string | null } | null> {
  const h = await dbMitVerkauften(kontext).haus.findFirst({ where: { id: hausId }, select: { verkaufsdatum: true, kaeufer: true } });
  return h?.verkaufsdatum ? { verkaufsdatum: isoDatum(h.verkaufsdatum), kaeufer: h.kaeufer } : null;
}

/** Zahl der verkauften Häuser (Übergang bis zum Stichtag) im sichtbaren Ausschnitt, z. B. für den Hinweis in der Häuserliste. */
export async function zaehleVerkaufte(kontext: Kontext, filter: { gesellschaftId?: string } = {}): Promise<number> {
  const sicht = await bereichsSicht(kontext);
  const stichtag = ansichtStichtag(kontext);
  return dbMitVerkauften(kontext).haus.count({
    where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds, filter.gesellschaftId), verkaufsdatum: { lte: new Date(`${stichtag}T23:59:59.999Z`) } },
  });
}
