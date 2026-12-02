import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal, type Decimal } from "@/lib/geld";
import { gesellschaftsKonten, letzterStand, summiereStaende, type KontenSumme, type KontoStand, type KontostandEintrag } from "@/lib/hv-konto";
import { kapitaldienstQuartal, type KapitaldienstQuartal } from "@/lib/kapitaldienst-quartal";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";
import type { PlanpositionDaten } from "@/lib/liquiditaet";
import type { QuartalNr } from "@/lib/quartalszahlungen";
import { reichweite, type Reichweite } from "@/lib/reichweite";

type Grundlage = Awaited<ReturnType<typeof ladeRechengrundlage>>;

export interface GesellschaftKonten {
  id: string;
  name: string;
  mindestliquiditaet: Decimal | null;
  zuflussJeQuartal: Decimal | null;
  /** jüngster Stand je Gesellschaftskonto */
  konten: Array<{ konto: string } & KontoStand<KontostandEintrag & { konto: string }>>;
  kontoSumme: KontenSumme;
  hvKonten: Array<{ hvKontoId: string; hausId: string; haus: string; bank: string | null } & KontoStand>;
  hvSumme: KontenSumme;
  ueberweisungen: Array<{ id: string; datum: IsoDatum; betrag: Decimal; quelle: string; haus: string }>;
  positionen: PlanpositionDaten[];
  kredite: KreditDaten[];
}

/**
 * Konten je sichtbarer Gesellschaft: Gesellschaftskonten (Bankkontostand), HV-Konten der Häuser,
 * Überweisungen der Hausverwaltungen, Planpositionen und Kredite. Grundlage für „Kapitaldienst zum
 * Quartalsende“ und „Reichweite“. Gesellschaften ohne Kredit und ohne Konto entfallen.
 */
export async function ladeGesellschaftKonten(kontext: Kontext, stichtag: IsoDatum, grundlage?: Grundlage): Promise<{ liste: GesellschaftKonten[]; referenzwerte: ReferenzWert[] }> {
  const g = grundlage ?? (await ladeRechengrundlage(kontext, { bereich: true }));
  const gesellschaften = await kontext.db.gesellschaft.findMany({
    where: { id: idFilter(g.sicht.gesellschaftIds) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      mindestliquiditaet: true,
      zuflussJeQuartal: true,
      kontostaende: { orderBy: [{ stichtag: "asc" }, { erstelltAm: "asc" }], select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true } },
      planpositionen: { select: { id: true, art: true, monat: true, betrag: true, bezeichnung: true } },
      hvUeberweisungen: { orderBy: { datum: "asc" }, select: { id: true, datum: true, betrag: true, quelle: true, konto: { select: { haus: { select: { bezeichnung: true } } } } } },
      haeuser: {
        where: { id: idFilter(g.sicht.hausIds) },
        orderBy: { bezeichnung: "asc" },
        select: {
          id: true,
          bezeichnung: true,
          hvKonten: { where: { aufgeloestAm: null }, select: { id: true, bank: true, staende: { orderBy: [{ stichtag: "asc" }, { erstelltAm: "asc" }], select: { id: true, stichtag: true, betrag: true, quelle: true } } } },
        },
      },
    },
  });
  const liste = gesellschaften
    .map((x): GesellschaftKonten => {
      const konten = gesellschaftsKonten(
        x.kontostaende.map((k) => ({ id: k.id, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle ?? "" })),
        stichtag,
      );
      const hvKonten = x.haeuser.flatMap((h) =>
        h.hvKonten.map((k) => ({
          hvKontoId: k.id,
          hausId: h.id,
          haus: h.bezeichnung,
          bank: k.bank,
          ...letzterStand(k.staende.map((s) => ({ id: s.id, stichtag: isoDatum(s.stichtag), betrag: dezimal(s.betrag), quelle: s.quelle })), stichtag),
        })),
      );
      return {
        id: x.id,
        name: x.name,
        mindestliquiditaet: x.mindestliquiditaet === null ? null : dezimal(x.mindestliquiditaet),
        zuflussJeQuartal: x.zuflussJeQuartal === null ? null : dezimal(x.zuflussJeQuartal),
        konten,
        kontoSumme: summiereStaende(konten),
        hvKonten,
        hvSumme: summiereStaende(hvKonten),
        ueberweisungen: x.hvUeberweisungen.map((u) => ({ id: u.id, datum: isoDatum(u.datum), betrag: dezimal(u.betrag), quelle: u.quelle, haus: u.konto.haus.bezeichnung })),
        positionen: x.planpositionen.map((p) => ({ id: p.id, art: p.art, monat: isoDatum(p.monat), betrag: dezimal(p.betrag), bezeichnung: p.bezeichnung })),
        kredite: g.kredite.filter((k) => k.gesellschaftId === x.id),
      };
    })
    .filter((x) => x.kredite.length > 0 || x.konten.length > 0 || x.hvKonten.length > 0);
  return { liste, referenzwerte: g.referenzwerte };
}

/** Kontostand der Gesellschaft für die Rechnung: Summe der Konten mit dem jüngsten Stichtag; null = unbekannt. */
export const kontostandFuerRechnung = (g: GesellschaftKonten) =>
  g.kontoSumme.summe !== null && g.kontoSumme.bisStichtag ? { betrag: g.kontoSumme.summe, stichtag: g.kontoSumme.bisStichtag } : null;

export function rechneKapitaldienst(g: GesellschaftKonten, quartal: QuartalNr, stichtag: IsoDatum, referenzwerte: ReferenzWert[]): KapitaldienstQuartal {
  return kapitaldienstQuartal({
    gesellschaftId: g.id,
    quartal,
    heute: stichtag,
    kredite: g.kredite,
    referenzwerte,
    kontostand: kontostandFuerRechnung(g),
    hvKonten: g.hvKonten.map((k) => ({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, betrag: k.stand?.betrag ?? null, stichtag: k.stand?.stichtag ?? null, veraltet: k.veraltet })),
    mindestpuffer: g.mindestliquiditaet,
  });
}

export function rechneReichweite(g: GesellschaftKonten, stichtag: IsoDatum, referenzwerte: ReferenzWert[]): Reichweite {
  return reichweite({
    heute: stichtag,
    kontostand: kontostandFuerRechnung(g),
    ueberweisungen: g.ueberweisungen,
    zuflussAnnahme: g.zuflussJeQuartal,
    kredite: g.kredite,
    referenzwerte,
    positionen: g.positionen,
    mindestpuffer: g.mindestliquiditaet,
  });
}
