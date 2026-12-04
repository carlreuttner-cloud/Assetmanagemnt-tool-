import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { idFilter, sichtbarkeit, type Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import type { HausDaten, MietverhaeltnisDaten } from "@/lib/kennzahlen";
import type { KreditDaten, ReferenzWert, SaldoArt, SaldoQuelle, SaldoStatus } from "@/lib/kredit";

/**
 * Lädt die Rechengrundlage (Häuser mit Einheiten und Mietverhältnissen, Kredite mit
 * Buchungen und Tilgungsplänen, Referenzzinsen) für den sichtbaren Ausschnitt des Mandanten.
 * Für Hausverwaltung und Investoren wird automatisch nach `sichtbarkeit()` gefiltert;
 * mit `bereich: true` zusätzlich nach der Portfolio-Auswahl (für Übersichten und Listen).
 */
export async function ladeRechengrundlage(
  kontext: Kontext,
  filter: { gesellschaftId?: string; hausId?: string; kreditId?: string; bereich?: boolean } = {},
): Promise<{ haeuser: HausDaten[]; kredite: KreditDaten[]; referenzwerte: ReferenzWert[]; sicht: Sichtbarkeit }> {
  const { db } = kontext;
  const sicht = filter.bereich ? await bereichsSicht(kontext) : await sichtbarkeit(kontext);

  const [haeuser, kredite, referenz] = await Promise.all([
    db.haus.findMany({
      where: { id: erlaubt(sicht.hausIds, filter.hausId), gesellschaftId: filter.gesellschaftId },
      select: {
        id: true,
        gesellschaftId: true,
        kaufpreis: true,
        kaufdatum: true,
        kaufnebenkosten: true,
        bewirtschaftungskosten: { select: { jahr: true, art: true, betrag: true, quelle: true, stichtag: true } },
        verkehrswerte: { select: { stichtag: true, wert: true } },
        einheiten: {
          select: {
            id: true,
            art: true,
            flaeche: true,
            erwarteteMiete: true,
            mietverhaeltnisse: { select: { beginn: true, ende: true, optionEnde: true, istMiete: true, sollMiete: true, rueckstand: true } },
          },
        },
      },
    }),
    db.kredit.findMany({
      where: {
        id: filter.kreditId,
        gesellschaftId: erlaubt(sicht.gesellschaftIds, filter.gesellschaftId),
        ...(filter.hausId ? { haeuser: { some: { hausId: filter.hausId } } } : {}),
      },
      include: {
        haeuser: { select: { hausId: true, anteilProzent: true } },
        buchungen: { select: { datum: true, art: true, betrag: true, saldoNach: true } },
        salden: { select: { id: true, stichtag: true, stichtagHinweis: true, art: true, betrag: true, quelle: true, quelleText: true, status: true } },
        tilgungsplaene: { select: { version: true, gueltigAb: true, zeilen: { select: { faelligAm: true, zins: true, tilgung: true, rate: true, restschuld: true } } } },
        zinssicherungen: { select: { id: true, art: true, satz: true, nominal: true, beginn: true, ende: true, bank: true, quelle: true }, orderBy: { beginn: "asc" } },
      },
    }),
    db.referenzzinssatz.findMany({ select: { referenz: true, stichtag: true, satz: true } }),
  ]);

  // Stichtags-Ansicht: Mieten aus der letzten vollständigen Mieterliste bis zum Stichtag, nie die heutigen.
  const stand = kontext.standZum ?? null;
  const mietenZum = stand ? await ladeMietenZum(kontext, haeuser.map((h) => h.id)) : null;
  const zumStand = (hausId: string, einheitId: string, m: MietverhaeltnisDaten, erwartet: Decimal | null): { m: MietverhaeltnisDaten; erwartet: Decimal | null } => {
    if (!stand || !mietenZum) return { m, erwartet };
    const liste = mietenZum.get(hausId);
    const zeile = liste?.zeilen.get(einheitId);
    // Rückstände kennt die App nur mit ihrem letzten Stand; zum früheren Stichtag zählen sie nicht mit.
    const basis = { ...m, rueckstand: dezimal(0) };
    if (!liste || !zeile || zeile.sollMiete === null || zeile.istMiete === null) return { m: { ...basis, mieteUnbekannt: true }, erwartet: zeile?.erwarteteMiete ?? null };
    return { m: { ...basis, sollMiete: zeile.sollMiete, istMiete: zeile.istMiete, mieteStand: liste.stichtag }, erwartet: zeile.erwarteteMiete };
  };

  return {
    sicht,
    haeuser: haeuser.map(
      (h): HausDaten => ({
        id: h.id,
        gesellschaftId: h.gesellschaftId,
        kaufpreis: h.kaufpreis ? dezimal(h.kaufpreis) : null,
        kaufdatum: h.kaufdatum ? isoDatum(h.kaufdatum) : null,
        kaufnebenkosten: h.kaufnebenkosten ? dezimal(h.kaufnebenkosten) : null,
        bewirtschaftung: h.bewirtschaftungskosten.map((b) => ({ jahr: b.jahr, art: b.art, betrag: dezimal(b.betrag), quelle: b.quelle, stichtag: isoDatum(b.stichtag) })),
        verkehrswerte: h.verkehrswerte.map((v) => ({ stichtag: isoDatum(v.stichtag), wert: dezimal(v.wert) })),
        einheiten: h.einheiten.map((e) => ({
          id: e.id,
          art: e.art,
          flaeche: dezimal(e.flaeche),
          erwarteteMiete: stand ? (mietenZum?.get(h.id)?.zeilen.get(e.id)?.erwarteteMiete ?? null) : e.erwarteteMiete ? dezimal(e.erwarteteMiete) : null,
          mietverhaeltnisse: e.mietverhaeltnisse.map(
            (m) =>
              zumStand(
                h.id,
                e.id,
                { beginn: isoDatum(m.beginn), ende: isoDatum(m.ende), optionEnde: isoDatum(m.optionEnde), istMiete: dezimal(m.istMiete), sollMiete: dezimal(m.sollMiete), rueckstand: dezimal(m.rueckstand) },
                null,
              ).m,
          ),
        })),
      }),
    ),
    kredite: kredite.map(alsKreditDaten),
    referenzwerte: referenz.map((r) => ({ referenz: r.referenz, stichtag: isoDatum(r.stichtag), satz: dezimal(r.satz) })),
  };
}

/** Prisma-Bedingung: gewünschte ID, aber nur innerhalb der sichtbaren IDs. */
export function erlaubt(ids: string[] | "alle", gewuenscht?: string) {
  if (!gewuenscht) return idFilter(ids);
  if (ids !== "alle" && !ids.includes(gewuenscht)) return { in: [] as string[] };
  return gewuenscht;
}

type KreditZeile = {
  id: string;
  gesellschaftId: string;
  bezeichnung: string;
  kreditart?: NonNullable<KreditDaten["kreditart"]>;
  rang?: number | null;
  gesellschafterId?: string | null;
  zinsArt: "FEST" | "VARIABEL";
  sollzins: { toFixed(): string } | null;
  referenzzins: string | null;
  marge: { toFixed(): string } | null;
  zinsFloor?: { toFixed(): string } | null;
  zinsanpassungMonate?: number | null;
  zinsanpassungAb?: Date | null;
  ursprungsbetrag: { toFixed(): string };
  auszahlungsdatum: Date | null;
  zinsbindungBis: Date | null;
  laufzeitBis: Date | null;
  zahlweise: KreditDaten["zahlweise"];
  tilgungsart: KreditDaten["tilgungsart"];
  anfaenglicheTilgung: { toFixed(): string } | null;
  ratenbetrag: { toFixed(): string } | null;
  haeuser: { hausId: string; anteilProzent: { toFixed(): string } }[];
  buchungen: { datum: Date; art: KreditDaten["buchungen"][number]["art"]; betrag: { toFixed(): string }; saldoNach: { toFixed(): string } | null }[];
  salden?: {
    id: string;
    stichtag: Date | null;
    stichtagHinweis: string | null;
    art: SaldoArt;
    betrag: { toFixed(): string };
    quelle: SaldoQuelle;
    quelleText: string | null;
    status: SaldoStatus;
  }[];
  tilgungsplaene: {
    version: number;
    gueltigAb: Date;
    zeilen: { faelligAm: Date; zins: { toFixed(): string }; tilgung: { toFixed(): string }; rate: { toFixed(): string }; restschuld: { toFixed(): string } }[];
  }[];
  zinssicherungen?: {
    id: string;
    art: "CAP" | "SWAP";
    satz: { toFixed(): string };
    nominal: { toFixed(): string } | null;
    beginn: Date;
    ende: Date;
    bank: string | null;
    quelle: string | null;
  }[];
};

export function alsKreditDaten(k: KreditZeile): KreditDaten {
  const d = (w: { toFixed(): string } | null) => (w ? dezimal(w) : null);
  return {
    id: k.id,
    gesellschaftId: k.gesellschaftId,
    bezeichnung: k.bezeichnung,
    kreditart: k.kreditart ?? "BANK",
    rang: k.rang ?? null,
    gesellschafterId: k.gesellschafterId ?? null,
    zinsArt: k.zinsArt,
    sollzins: d(k.sollzins),
    referenzzins: k.referenzzins,
    marge: d(k.marge),
    zinsFloor: d(k.zinsFloor ?? null),
    zinsanpassungMonate: k.zinsanpassungMonate ?? null,
    zinsanpassungAb: isoDatum(k.zinsanpassungAb ?? null),
    ursprungsbetrag: dezimal(k.ursprungsbetrag),
    auszahlungsdatum: isoDatum(k.auszahlungsdatum),
    zinsbindungBis: isoDatum(k.zinsbindungBis),
    laufzeitBis: isoDatum(k.laufzeitBis),
    zahlweise: k.zahlweise,
    tilgungsart: k.tilgungsart,
    anfaenglicheTilgung: d(k.anfaenglicheTilgung),
    ratenbetrag: d(k.ratenbetrag),
    haeuser: k.haeuser.map((x) => ({ hausId: x.hausId, anteilProzent: dezimal(x.anteilProzent) })),
    buchungen: k.buchungen.map((b) => ({ datum: isoDatum(b.datum), art: b.art, betrag: dezimal(b.betrag), saldoNach: d(b.saldoNach) })),
    salden: (k.salden ?? []).map((x) => ({
      id: x.id,
      stichtag: isoDatum(x.stichtag),
      stichtagHinweis: x.stichtagHinweis,
      art: x.art,
      betrag: dezimal(x.betrag),
      quelle: x.quelle,
      quelleText: x.quelleText,
      status: x.status,
    })),
    tilgungsplaene: k.tilgungsplaene.map((t) => ({
      version: t.version,
      gueltigAb: isoDatum(t.gueltigAb),
      zeilen: t.zeilen.map((z) => ({
        faelligAm: isoDatum(z.faelligAm),
        zins: dezimal(z.zins),
        tilgung: dezimal(z.tilgung),
        rate: dezimal(z.rate),
        restschuld: dezimal(z.restschuld),
      })),
    })),
    sicherungen: (k.zinssicherungen ?? []).map((x) => ({
      id: x.id,
      art: x.art,
      satz: dezimal(x.satz),
      nominal: d(x.nominal),
      beginn: isoDatum(x.beginn),
      ende: isoDatum(x.ende),
      bank: x.bank,
      quelle: x.quelle,
    })),
  };
}

export type MietenZum = Map<string, { stichtag: IsoDatum; zeilen: Map<string, { sollMiete: Decimal | null; istMiete: Decimal | null; erwarteteMiete: Decimal | null; leer: boolean | null }> }>;

/**
 * Stichtags-Ansicht: je Haus die letzte vollständige Mieterliste bis zum Stichtag (`kontext.db` liest
 * in dieser Ansicht nur Stände bis dahin) mit Soll-, Ist- und erwarteter Miete je Einheit.
 * Häuser ohne Liste fehlen in der Karte: ihre Mieten sind zum Stichtag unbekannt.
 */
export async function ladeMietenZum(kontext: Kontext, hausIds: string[]): Promise<MietenZum> {
  const karte: MietenZum = new Map();
  if (hausIds.length === 0) return karte;
  const staende = await kontext.db.mieterstand.findMany({
    where: { hausId: { in: hausIds }, art: "VOLLSTAENDIG" },
    orderBy: [{ stichtag: "desc" }, { erstelltAm: "desc" }],
    distinct: ["hausId"],
    select: { hausId: true, stichtag: true, zeilen: { select: { einheitId: true, leer: true, sollMiete: true, istMiete: true, erwarteteMiete: true } } },
  });
  const d = (w: { toFixed(): string } | null) => (w === null ? null : dezimal(w));
  for (const s of staende) {
    const zeilen = new Map<string, { sollMiete: Decimal | null; istMiete: Decimal | null; erwarteteMiete: Decimal | null; leer: boolean | null }>();
    for (const z of s.zeilen) if (z.einheitId) zeilen.set(z.einheitId, { sollMiete: d(z.sollMiete), istMiete: d(z.istMiete), erwarteteMiete: d(z.erwarteteMiete), leer: z.leer });
    karte.set(s.hausId, { stichtag: isoDatum(s.stichtag), zeilen });
  }
  return karte;
}
