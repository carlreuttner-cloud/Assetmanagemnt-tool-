import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import { Decimal, dezimal, zuText, type DezimalEingabe } from "@/lib/geld";
import type { ListenZeile } from "@/lib/import/mieterliste";
import {
  addiereSummen,
  istGeaendert,
  standAm,
  standSummen,
  summenAusGruppen,
  vergleicheStaende,
  vorherigerStichtag,
  zusammenfassung,
  type Stand,
  type StandArt,
  type StandSummen,
  type StandZeile,
  type ZeilenVergleich,
} from "@/lib/mieterstand";
import type { StandMieten } from "@/lib/mietverlauf";
import type { HausStandMieten } from "@/lib/hv-mietentwicklung";
import type { Nutzungsart } from "@/lib/nutzungsart";

type Db = Kontext["db"];
// Prisma.Decimal direkt übernehmen (exakt, ohne Umweg über Text): je Seite zehntausende Mieterlisten-Zeilen.
const zahl = (w: { toString(): string } | null) => (w === null ? null : Decimal.isDecimal(w) ? dezimal(w as DezimalEingabe) : dezimal(w.toString()));

export interface GespeicherterStand extends Stand {
  erstelltAm: string;
  haus: string;
}

type Zeile = { einheitId: string | null; einheit: string; art: string; flaeche: unknown; leer: boolean | null; mieter: string | null; beginn: Date | null; ende: Date | null; sollMiete: unknown; istMiete: unknown; nebenkosten: unknown; erwarteteMiete: unknown };
const alsZeile = (z: Zeile): StandZeile => ({
  schluessel: z.einheitId ?? z.einheit.toLowerCase(),
  einheit: z.einheit,
  art: z.art as Nutzungsart,
  flaeche: zahl(z.flaeche as { toString(): string } | null),
  leer: z.leer,
  mieter: z.mieter,
  beginn: isoDatum(z.beginn),
  ende: isoDatum(z.ende),
  sollMiete: zahl(z.sollMiete as { toString(): string } | null),
  istMiete: zahl(z.istMiete as { toString(): string } | null),
  nebenkosten: zahl(z.nebenkosten as { toString(): string } | null),
  erwarteteMiete: zahl(z.erwarteteMiete as { toString(): string } | null),
});

/** Gewählter Stichtag und Vergleichsstichtag (ohne Auswahl der neueste und der davor), wie in `standAnsicht`. */
export function gewaehlteStichtage(stichtage: IsoDatum[], wahl: { stand?: string; vergleich?: string }): { stichtag: IsoDatum | null; vergleich: IsoDatum | null } {
  const absteigend = [...stichtage].sort().reverse();
  const stichtag = wahl.stand && absteigend.includes(wahl.stand) ? wahl.stand : (absteigend[0] ?? null);
  const vergleich =
    wahl.vergleich === "" || wahl.vergleich === "keiner" ? null : wahl.vergleich && absteigend.includes(wahl.vergleich) ? wahl.vergleich : stichtag ? vorherigerStichtag(absteigend, stichtag) : null;
  return { stichtag, vergleich };
}

/**
 * Alle Stände der sichtbaren (bzw. gewählten) Häuser, neueste zuerst. Mit `nurFuer` (Auswahl der Ansicht)
 * werden die Zeilen nur für die Stände geladen, die `standAnsicht` braucht (je Haus der Stand zum
 * Stichtag und zum Vergleichsstichtag); die übrigen Stände kommen ohne Zeilen (für die Stichtagsauswahl).
 * Das hält große Bestände mit monatlichen Mieterlisten schnell.
 */
export async function ladeStaende(
  kontext: Kontext,
  hausFilter: string | { in: string[] } | undefined,
  gesellschaftId?: string,
  nurFuer?: { stand?: string; vergleich?: string },
): Promise<GespeicherterStand[]> {
  const where = { hausId: hausFilter, ...(gesellschaftId ? { haus: { gesellschaftId } } : {}) };
  const orderBy = [{ stichtag: "desc" as const }, { erstelltAm: "desc" as const }];
  const sortiert = (zeilen: StandZeile[]) => zeilen.sort((a, b) => a.einheit.localeCompare(b.einheit, "de", { numeric: true }));
  if (!nurFuer) {
    const liste = await kontext.db.mieterstand.findMany({ where, orderBy, include: { haus: { select: { bezeichnung: true } }, zeilen: true } });
    return liste.map((s) => ({
      id: s.id, hausId: s.hausId, haus: s.haus.bezeichnung, stichtag: isoDatum(s.stichtag), art: s.art as StandArt, quelle: s.quelle,
      erstelltAm: s.erstelltAm.toISOString(), zeilen: sortiert(s.zeilen.map(alsZeile)),
    }));
  }
  const koepfe = (await kontext.db.mieterstand.findMany({ where, orderBy, include: { haus: { select: { bezeichnung: true } } } })).map((s) => ({
    id: s.id, hausId: s.hausId, haus: s.haus.bezeichnung, stichtag: isoDatum(s.stichtag), art: s.art as StandArt, quelle: s.quelle,
    erstelltAm: s.erstelltAm.toISOString(), zeilen: [] as StandZeile[],
  }));
  const { stichtag, vergleich } = gewaehlteStichtage([...new Set(koepfe.map((s) => s.stichtag))], nurFuer);
  const nachHaus = new Map<string, GespeicherterStand[]>();
  for (const s of koepfe) {
    const liste = nachHaus.get(s.hausId);
    if (liste) liste.push(s);
    else nachHaus.set(s.hausId, [s]);
  }
  const noetig = new Set<string>();
  for (const liste of nachHaus.values()) {
    for (const tag of [stichtag, vergleich]) {
      const s = tag ? standAm(liste, tag) : null;
      if (s) noetig.add(s.id);
    }
  }
  if (noetig.size > 0) {
    const zeilen = await kontext.db.mieterstandZeile.findMany({ where: { standId: { in: [...noetig] } } });
    const jeStand = new Map<string, StandZeile[]>();
    for (const z of zeilen) {
      const liste = jeStand.get(z.standId);
      if (liste) liste.push(alsZeile(z));
      else jeStand.set(z.standId, [alsZeile(z)]);
    }
    for (const s of koepfe) if (jeStand.has(s.id)) s.zeilen = sortiert(jeStand.get(s.id)!);
  }
  return koepfe;
}

/**
 * Stände mit in der Datenbank zusammengefassten Summen (Fläche, Leerstand, Mieten) für Verläufe wie die
 * Leerstandsentwicklung, ohne alle Zeilen zu laden. Gleiche Regeln wie `standSummen`: fehlende Werte machen
 * eine Summe unvollständig, eine Summe nur aus fehlenden Werten ist unbekannt.
 */
export async function ladeStandSummen(kontext: Kontext, hausFilter: string | { in: string[] } | undefined) {
  const [koepfe, gruppen] = await Promise.all([
    kontext.db.mieterstand.findMany({ where: { hausId: hausFilter }, orderBy: [{ stichtag: "desc" }, { erstelltAm: "desc" }], select: { id: true, hausId: true, stichtag: true, erstelltAm: true, art: true } }),
    kontext.db.mieterstandZeile.groupBy({
      by: ["standId", "art", "leer"],
      where: { stand: { hausId: hausFilter } },
      _sum: { flaeche: true, sollMiete: true, istMiete: true, erwarteteMiete: true },
      _count: { _all: true, flaeche: true, sollMiete: true, istMiete: true, erwarteteMiete: true },
    }),
  ]);
  const jeStand = new Map<string, typeof gruppen>();
  for (const g of gruppen) jeStand.set(g.standId, [...(jeStand.get(g.standId) ?? []), g]);
  return koepfe.map((s) => ({
    id: s.id,
    hausId: s.hausId,
    stichtag: isoDatum(s.stichtag),
    erstelltAm: s.erstelltAm.toISOString(),
    art: s.art as StandArt,
    zeilen: [] as StandZeile[],
    summen: summenAusGruppen(jeStand.get(s.id) ?? []),
  }));
}

/**
 * Mieten je Mieterlisten-Stand eines Hauses für das Diagramm „Jahresnettokaltmiete im Zeitverlauf“
 * (src/lib/mietverlauf.ts): Soll und Ist der vermieteten Einheiten, ohne erwartete Mieten leerer Einheiten.
 * Fehlt bei einer vermieteten Zeile die Miete oder ist der Status einer Zeile unbekannt, ist die Summe unvollständig;
 * reine Leerstandslisten haben keine Mieten (unbekannt).
 */
export async function ladeMietverlauf(kontext: Kontext, hausId: string): Promise<StandMieten[]> {
  return ladeMietverlaufJeHaus(kontext, hausId);
}

/** Wie `ladeMietverlauf`, für mehrere Häuser auf einmal (z. B. Entwicklung je Hausverwaltung). */
export async function ladeMietverlaufJeHaus(kontext: Kontext, hausFilter: string | { in: string[] } | undefined): Promise<HausStandMieten[]> {
  const [koepfe, gruppen] = await Promise.all([
    kontext.db.mieterstand.findMany({ where: { hausId: hausFilter }, select: { id: true, hausId: true, stichtag: true, erstelltAm: true, art: true, quelle: true } }),
    kontext.db.mieterstandZeile.groupBy({
      by: ["standId", "leer"],
      where: { stand: { hausId: hausFilter } },
      _sum: { sollMiete: true, istMiete: true },
      _count: { _all: true, sollMiete: true, istMiete: true },
    }),
  ]);
  const jeStand = new Map<string, typeof gruppen>();
  for (const g of gruppen) jeStand.set(g.standId, [...(jeStand.get(g.standId) ?? []), g]);
  return koepfe.map((s) => {
    const g = jeStand.get(s.id) ?? [];
    const vermietet = g.filter((x) => x.leer === false);
    const unklar = g.some((x) => x.leer === null);
    const wert = (feld: "sollMiete" | "istMiete") => {
      const anzahl = vermietet.reduce((n, x) => n + x._count._all, 0);
      const bekannt = vermietet.reduce((n, x) => n + x._count[feld], 0);
      const summe = vermietet.reduce((d, x) => (x._sum[feld] === null ? d : d.plus(dezimal(String(x._sum[feld])))), dezimal(0));
      if (s.art === "NUR_LEERSTAND" || bekannt === 0) return { wert: null, unvollstaendig: true };
      return { wert: summe, unvollstaendig: bekannt < anzahl || unklar };
    };
    const soll = wert("sollMiete");
    const ist = wert("istMiete");
    return {
      id: s.id,
      hausId: s.hausId,
      stichtag: isoDatum(s.stichtag),
      erstelltAm: s.erstelltAm.toISOString(),
      quelle: s.quelle,
      sollMonat: soll.wert,
      sollUnvollstaendig: soll.unvollstaendig,
      istMonat: ist.wert,
      istUnvollstaendig: ist.unvollstaendig,
    };
  });
}

export interface HausVergleich {
  hausId: string;
  haus: string;
  stand: GespeicherterStand;
  /** null: kein Stand zum Vergleichsdatum */
  vergleich: GespeicherterStand | null;
  zeilen: ZeilenVergleich[];
  summen: StandSummen;
  summenVergleich: StandSummen | null;
}

export interface StandAnsicht {
  stichtage: IsoDatum[];
  stichtag: IsoDatum | null;
  vergleichStichtag: IsoDatum | null;
  haeuser: HausVergleich[];
  summen: StandSummen | null;
  summenVergleich: StandSummen | null;
  zusammenfassung: ReturnType<typeof zusammenfassung>;
  /** Häuser, deren Stand nicht genau am gewählten Stichtag liegt */
  abweichendeStichtage: boolean;
}

/**
 * Stellt je Haus den neuesten Stand zum gewählten Stichtag dem Stand zum Vergleichsstichtag gegenüber.
 * Ohne Auswahl gilt der neueste Stichtag, verglichen mit dem davor.
 */
export function standAnsicht(staende: GespeicherterStand[], wahl: { stand?: string; vergleich?: string; filter?: (h: string) => boolean; art?: Nutzungsart }): StandAnsicht {
  const stichtage = [...new Set(staende.map((s) => s.stichtag))].sort().reverse();
  const { stichtag, vergleich: vergleichStichtag } = gewaehlteStichtage(stichtage, wahl);
  const nachHaus = new Map<string, GespeicherterStand[]>();
  // Nutzungsart-Filter der Seite gilt auch für Zeilen und Summen der Stände
  if (wahl.art) staende = staende.map((s) => ({ ...s, zeilen: s.zeilen.filter((z) => z.art === wahl.art) }));
  for (const s of staende) nachHaus.set(s.hausId, [...(nachHaus.get(s.hausId) ?? []), s]);
  const haeuser: HausVergleich[] = [];
  if (stichtag) {
    for (const [hausId, liste] of nachHaus) {
      if (wahl.filter && !wahl.filter(hausId)) continue;
      const stand = standAm(liste, stichtag);
      if (!stand) continue;
      const vergleich = vergleichStichtag ? standAm(liste, vergleichStichtag) : null;
      // derselbe Stand auf beiden Seiten: keine Änderungen
      const alt = vergleich && vergleich.id !== stand.id ? vergleich : vergleich ? stand : null;
      haeuser.push({
        hausId,
        haus: stand.haus,
        stand,
        vergleich,
        zeilen: vergleicheStaende(alt ? alt.zeilen : null, stand.zeilen),
        summen: standSummen(stand.zeilen),
        summenVergleich: vergleich ? standSummen(vergleich.zeilen) : null,
      });
    }
  }
  haeuser.sort((a, b) => a.haus.localeCompare(b.haus, "de"));
  const mitVergleich = haeuser.filter((h) => h.summenVergleich);
  return {
    stichtage,
    stichtag,
    vergleichStichtag,
    haeuser,
    summen: haeuser.length ? addiereSummen(haeuser.map((h) => h.summen)) : null,
    // Summen nur über Häuser mit Stand auf beiden Seiten vergleichen
    summenVergleich: vergleichStichtag && mitVergleich.length ? addiereSummen(mitVergleich.map((h) => h.summenVergleich!)) : null,
    zusammenfassung: zusammenfassung(haeuser.flatMap((h) => h.zeilen)),
    abweichendeStichtage: haeuser.some((h) => h.stand.stichtag !== stichtag || (vergleichStichtag && h.vergleich && h.vergleich.stichtag !== vergleichStichtag)),
  };
}

export { istGeaendert };

// ---------------------------------------------------------------------------
// Anlegen

export interface NeueStandZeile {
  einheitId: string | null;
  einheit: string;
  art: Nutzungsart;
  flaeche: Decimal | null;
  leer: boolean | null;
  mieter: string | null;
  beginn: IsoDatum | null;
  ende: IsoDatum | null;
  sollMiete: Decimal | null;
  istMiete: Decimal | null;
  nebenkosten: Decimal | null;
  erwarteteMiete: Decimal | null;
  /** Rückstand laut Liste; fehlt bzw. null = unbekannt (Liste ohne Rückstandsspalte) */
  rueckstand?: Decimal | null;
}

/** Legt einen neuen Stand an. Vorhandene Stände werden nie geändert. */
export async function legeStandAn(
  db: Db,
  stand: { hausId: string; stichtag: IsoDatum; art: StandArt; quelle: string; importvorgangId?: string | null; erstelltVon: string | null },
  zeilen: NeueStandZeile[],
) {
  const s = await db.mieterstand.create({
    data: { hausId: stand.hausId, stichtag: alsDbDatum(stand.stichtag), art: stand.art, quelle: stand.quelle, importvorgangId: stand.importvorgangId ?? null, erstelltVon: stand.erstelltVon } as never,
  });
  if (zeilen.length) {
    await db.mieterstandZeile.createMany({
      data: zeilen.map((z) => ({
        standId: s.id,
        einheitId: z.einheitId,
        einheit: z.einheit,
        art: z.art,
        flaeche: zuText(z.flaeche),
        leer: z.leer,
        mieter: z.mieter,
        beginn: z.beginn ? alsDbDatum(z.beginn) : null,
        ende: z.ende ? alsDbDatum(z.ende) : null,
        sollMiete: zuText(z.sollMiete),
        istMiete: zuText(z.istMiete),
        nebenkosten: zuText(z.nebenkosten),
        erwarteteMiete: zuText(z.erwarteteMiete),
        rueckstand: zuText(z.rueckstand ?? null),
      })) as never,
    });
  }
  return s.id;
}

/**
 * Zeilen eines Stands aus einer importierten Mieterliste. Werte stammen aus der Liste; Art und
 * Fläche fehlen dort oft und werden dann aus den Stammdaten der Einheit genommen.
 */
export async function standZeilenAusListe(db: Db, hausId: string, zeilen: ListenZeile[], stichtag: IsoDatum, mitRueckstand = false): Promise<NeueStandZeile[]> {
  const einheiten = await db.einheit.findMany({ where: { hausId }, select: { id: true, bezeichnung: true, art: true, flaeche: true, erwarteteMiete: true } });
  const nachName = new Map(einheiten.map((e) => [e.bezeichnung.toLowerCase().replace(/\s+/g, " ").trim(), e]));
  const ergebnis: NeueStandZeile[] = [];
  for (const z of zeilen) {
    const e = nachName.get(z.einheit.toLowerCase().replace(/\s+/g, " ").trim());
    const art = (z.art ?? e?.art) as Nutzungsart | undefined;
    if (!art) continue;
    // bereits ausgezogen: Einheit gilt zum Stichtag als leer
    const leer = z.mieter === null || (z.ende !== null && z.ende < stichtag);
    ergebnis.push({
      einheitId: e?.id ?? null,
      einheit: z.einheit,
      art,
      flaeche: z.flaeche ?? zahl(e?.flaeche ?? null),
      leer,
      mieter: leer ? null : z.mieter,
      beginn: leer ? null : z.beginn,
      ende: leer ? null : z.ende,
      sollMiete: leer ? null : z.sollMiete,
      istMiete: leer ? null : z.istMiete,
      nebenkosten: leer ? null : z.nebenkosten,
      erwarteteMiete: leer ? (z.erwarteteMiete ?? zahl(e?.erwarteteMiete ?? null)) : null,
      // Mit Rückstandsspalte gilt eine leere Zelle als 0 (wie beim Übernehmen ins Mietverhältnis), ohne Spalte unbekannt.
      rueckstand: leer || !mitRueckstand ? null : (z.rueckstand ?? dezimal(0)),
    });
  }
  return ergebnis;
}
