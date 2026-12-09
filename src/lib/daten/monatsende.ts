import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { isoDatum, monatsende, monatsNummer, type IsoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal, type Decimal } from "@/lib/geld";
import {
  kontoverlauf,
  monatsendeAusblick,
  type Bankstand,
  type Bewegung,
  type BewegungsArt,
  type EigeneArt,
  type HvAusschuettung,
  type KontoMonat,
  type Monatsende,
  type PlanDaten,
} from "@/lib/gesellschaftskonto";
import { rechneDeckung, type Deckung, type ZeitraumWahl } from "@/lib/deckung";
import { ALT_GRENZE_TAGE, letzterStand, summiereStaende } from "@/lib/hv-konto";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";

type Grundlage = Awaited<ReturnType<typeof ladeRechengrundlage>>;

const KREDIT_ART: Partial<Record<KreditDaten["buchungen"][number]["art"], BewegungsArt>> = {
  ZINS: "ZINS",
  TILGUNG: "TILGUNG",
  SONDERTILGUNG: "SONDERTILGUNG",
  GEBUEHR: "KREDITGEBUEHR",
  AUSZAHLUNG: "KREDIT_AUSZAHLUNG",
};

export interface HvKontoStand {
  hvKontoId: string;
  hausId: string;
  haus: string;
  staende: Array<{ id: string; stichtag: IsoDatum; betrag: Decimal; quelle: string; kautionen: Decimal | null }>;
  /** Mindestbestand laut Absprache mit der HV; null = nicht festgelegt */
  mindestbestand: Decimal | null;
  mindestbestandQuelle: string | null;
}

export interface GesellschaftKonto {
  id: string;
  name: string;
  zuflussJeQuartal: Decimal | null;
  mindestliquiditaet: Decimal | null;
  staende: Bankstand[];
  bewegungen: Bewegung[];
  ausschuettungen: HvAusschuettung[];
  positionen: PlanDaten[];
  hvKonten: HvKontoStand[];
  kredite: KreditDaten[];
  /** Einlagen und Ausschüttungen ohne Datum (nicht im Kontoverlauf) */
  ohneDatum: number;
}

/**
 * Gesellschaftskonten je sichtbarer Gesellschaft: belegte Kontostände, alle Bewegungen (HV-Ausschüttungen,
 * Kreditbuchungen, Einlagen/Ausschüttungen der Gesellschafter, eigene Bewegungen), Planpositionen,
 * HV-Konten der Häuser und Kredite. Grundlage für Monatsende-Übersicht und Gesellschaftskonto.
 * Gesellschaften ohne Kredit, ohne Konto und ohne HV-Konto entfallen.
 */
export async function ladeGesellschaftsKonten(kontext: Kontext, filter: { gesellschaftId?: string } = {}, grundlage?: Grundlage): Promise<{ liste: GesellschaftKonto[]; referenzwerte: ReferenzWert[] }> {
  const g = grundlage ?? (await ladeRechengrundlage(kontext, { bereich: true }));
  const ids = filter.gesellschaftId ? g.sicht.gesellschaftIds === "alle" || g.sicht.gesellschaftIds.includes(filter.gesellschaftId) ? [filter.gesellschaftId] : [] : g.sicht.gesellschaftIds;
  const gesellschaften = await kontext.db.gesellschaft.findMany({
    where: { id: idFilter(ids) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      zuflussJeQuartal: true,
      mindestliquiditaet: true,
      kontostaende: { orderBy: [{ stichtag: "asc" }, { erstelltAm: "asc" }], select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true } },
      kontobewegungen: { orderBy: { datum: "asc" }, select: { id: true, datum: true, art: true, betrag: true, bezeichnung: true, quelle: true } },
      planpositionen: { select: { id: true, art: true, monat: true, betrag: true, bezeichnung: true, kontoArt: true } },
      gesellschafter: { select: { id: true, name: true, bewegungen: { select: { id: true, art: true, datum: true, betrag: true, quelle: true } } } },
      hvUeberweisungen: { orderBy: { datum: "asc" }, select: { id: true, datum: true, betrag: true, quelle: true, hvKontoId: true, verwendungszweck: true, konto: { select: { haus: { select: { id: true, bezeichnung: true } } } } } },
      haeuser: {
        where: { id: idFilter(g.sicht.hausIds) },
        orderBy: { bezeichnung: "asc" },
        select: {
          id: true,
          bezeichnung: true,
          hvKonten: { where: { aufgeloestAm: null }, select: { id: true, mindestbestand: true, mindestbestandQuelle: true, staende: { orderBy: [{ stichtag: "asc" }, { erstelltAm: "asc" }], select: { id: true, stichtag: true, betrag: true, quelle: true, kautionen: true } } } },
        },
      },
    },
  });
  const liste = gesellschaften
    .map((x): GesellschaftKonto => {
      const kredite = g.kredite.filter((k) => k.gesellschaftId === x.id);
      const bewegungen: Bewegung[] = [];
      for (const u of x.hvUeberweisungen)
        bewegungen.push({ id: u.id, datum: isoDatum(u.datum), art: "HV_AUSSCHUETTUNG", betrag: dezimal(u.betrag), text: u.konto.haus.bezeichnung + (u.verwendungszweck ? ` · ${u.verwendungszweck}` : ""), quelle: u.quelle, herkunft: "hv", bezugId: u.konto.haus.id });
      for (const k of kredite)
        k.buchungen.forEach((b, i) => {
          const art = KREDIT_ART[b.art];
          if (art) bewegungen.push({ id: `${k.id}-${i}`, datum: b.datum, art, betrag: b.betrag, text: k.bezeichnung, quelle: "Kreditbuchung", herkunft: "kredit", bezugId: k.id });
        });
      let ohneDatum = 0;
      for (const gs of x.gesellschafter)
        for (const b of gs.bewegungen) {
          if (!b.datum) {
            ohneDatum++;
            continue;
          }
          bewegungen.push({ id: b.id, datum: isoDatum(b.datum), art: b.art === "EINLAGE" ? "EINLAGE" : "AUSSCHUETTUNG", betrag: dezimal(b.betrag), text: gs.name, quelle: b.quelle ?? "", herkunft: "kapital", bezugId: gs.id });
        }
      for (const b of x.kontobewegungen) bewegungen.push({ id: b.id, datum: isoDatum(b.datum), art: b.art, betrag: dezimal(b.betrag), text: b.bezeichnung ?? "", quelle: b.quelle, herkunft: "konto" });
      bewegungen.sort((a, b) => a.datum.localeCompare(b.datum));
      return {
        id: x.id,
        name: x.name,
        zuflussJeQuartal: x.zuflussJeQuartal === null ? null : dezimal(x.zuflussJeQuartal),
        mindestliquiditaet: x.mindestliquiditaet === null ? null : dezimal(x.mindestliquiditaet),
        staende: x.kontostaende.map((k) => ({ id: k.id, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle ?? "" })),
        bewegungen,
        ausschuettungen: x.hvUeberweisungen.map((u) => ({ id: u.id, datum: isoDatum(u.datum), betrag: dezimal(u.betrag), hvKontoId: u.hvKontoId, haus: u.konto.haus.bezeichnung, quelle: u.quelle })),
        positionen: x.planpositionen.map((p) => ({ id: p.id, art: p.art, monat: isoDatum(p.monat), betrag: dezimal(p.betrag), bezeichnung: p.bezeichnung, kontoArt: p.kontoArt as EigeneArt | null })),
        hvKonten: x.haeuser.flatMap((h) =>
          h.hvKonten.map((k) => ({
            hvKontoId: k.id,
            hausId: h.id,
            haus: h.bezeichnung,
            mindestbestand: k.mindestbestand === null ? null : dezimal(k.mindestbestand),
            mindestbestandQuelle: k.mindestbestandQuelle,
            staende: k.staende.map((s) => ({ id: s.id, stichtag: isoDatum(s.stichtag), betrag: dezimal(s.betrag), quelle: s.quelle, kautionen: s.kautionen === null ? null : dezimal(s.kautionen) })),
          })),
        ),
        kredite,
        ohneDatum,
      };
    })
    .filter((x) => x.kredite.length > 0 || x.staende.length > 0 || x.hvKonten.length > 0);
  return { liste, referenzwerte: g.referenzwerte };
}

/** HV-Konten mit jüngstem Stand bis zum Monatsende; „veraltet“ = älter als 45 Tage vor dem Monatsende. */
export function hvKontenAm(g: GesellschaftKonto, ende: IsoDatum) {
  const konten = g.hvKonten.map((k) => ({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, ...letzterStand(k.staende, ende) }));
  return { konten, summe: summiereStaende(konten) };
}

export interface MonatsZeile {
  g: GesellschaftKonto;
  monat: number;
  verlauf: KontoMonat[];
  /** Kontomonat des gewählten Monats; null = keine Kontohistorie bis dahin */
  aktuell: KontoMonat | null;
  vormonat: KontoMonat | null;
  /** Stand Monatsende − Stand Vormonatsende */
  veraenderung: Decimal | null;
  hv: ReturnType<typeof hvKontenAm>;
  me: Monatsende;
}

/** Alles für eine Zeile der Monatsende-Übersicht zum Ende des Monats `monat`. */
export function rechneMonatsende(g: GesellschaftKonto, monat: number, referenzwerte: ReferenzWert[]): MonatsZeile {
  const ende = monatsende(monat);
  const verlauf = kontoverlauf(g.staende, g.bewegungen, monat);
  const aktuell = verlauf.find((m) => m.monat === monat) ?? null;
  const vormonat = verlauf.find((m) => m.monat === monat - 1) ?? null;
  const hv = hvKontenAm(g, ende);
  const me = monatsendeAusblick({
    monat,
    start: aktuell?.stand ?? null,
    ausschuettungen: g.ausschuettungen,
    zuflussAnnahme: g.zuflussJeQuartal,
    bewegungen: g.bewegungen,
    kontoAbMonat: verlauf[0]?.monat ?? null,
    kredite: g.kredite,
    referenzwerte,
    positionen: g.positionen,
    hvKonten: hv.konten.map((k) => ({ hvKontoId: k.hvKontoId, hausId: k.hausId, haus: k.haus, betrag: k.stand?.betrag ?? null, stichtag: k.stand?.stichtag ?? null, veraltet: k.veraltet })),
  });
  const veraenderung = aktuell?.stand && vormonat?.stand ? aktuell.stand.betrag.minus(vormonat.stand.betrag) : null;
  return { g, monat, verlauf, aktuell, vormonat, veraenderung, hv, me };
}

/**
 * Deckung Zins & Tilgung zur Zeile der Monatsende-Übersicht: Stand Gesellschaftskonto (belegt, sonst berechnet),
 * HV-Konten mit jüngstem Stand bis zum Monatsende (`hvKontenAm`), Mindestbestand und Überweisungen je Konto.
 */
export function deckungAus(x: MonatsZeile, referenzwerte: ReferenzWert[], wahl: ZeitraumWahl = "periode"): Deckung {
  const mindest = new Map(x.g.hvKonten.map((k) => [k.hvKontoId, k.mindestbestand]));
  return rechneDeckung({
    monat: x.monat,
    wahl,
    kredite: x.g.kredite,
    referenzwerte,
    konto: x.aktuell?.stand ?? null,
    mindestliquiditaet: x.g.mindestliquiditaet,
    hvKonten: x.hv.konten.map((k) => ({
      hvKontoId: k.hvKontoId,
      hausId: k.hausId,
      haus: k.haus,
      stand: k.stand ? { betrag: k.stand.betrag, stichtag: k.stand.stichtag, quelle: k.stand.quelle, kautionen: k.stand.kautionen } : null,
      veraltet: k.veraltet,
      mindestbestand: mindest.get(k.hvKontoId) ?? null,
      ueberweisungen: x.g.ausschuettungen.filter((u) => u.hvKontoId === k.hvKontoId).map((u) => ({ datum: u.datum, betrag: u.betrag })),
    })),
  });
}

/** Letzter abgeschlossener Monat vor dem Stichtag (am Monatsende selbst: dieser Monat). */
export function letzterMonat(stichtag: IsoDatum): number {
  const m = monatsNummer(stichtag);
  return monatsende(m) === stichtag ? m : m - 1;
}

export { ALT_GRENZE_TAGE };
