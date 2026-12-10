import "server-only";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import type { MandantDb } from "@/lib/db/mandant";
import type { FassungStatus } from "@/lib/einspielen/aktualitaet";

/**
 * Fassungen eines Einzelwerts (Modell `Wertfassung`): alle bekannten Stände mit Stichtag, Quelle, Fundstelle und
 * Zitat. Geschrieben wird nur innerhalb eines Imports (`fuehreImportDurch`), damit „Rückgängig“ auch die
 * Fassungen zurücknimmt. Welcher Stand gilt, entscheidet `src/lib/einspielen/aktualitaet.ts`.
 */

export type FassungSchluessel = { tabelle: string; datensatzId: string; feld: string };

export type Fassung = {
  id: string;
  feld: string;
  datensatzId: string;
  wert: string | null;
  stichtag: IsoDatum | null;
  status: FassungStatus;
  fundstelle: string | null;
  zitat: string | null;
  dokumentId: string | null;
  dokumentTitel: string | null;
  importvorgangId: string | null;
  erfasstAm: Date;
  abgeloestAm: Date | null;
};

const AUSWAHL = {
  id: true,
  feld: true,
  datensatzId: true,
  wert: true,
  stichtag: true,
  status: true,
  fundstelle: true,
  zitat: true,
  dokumentId: true,
  importvorgangId: true,
  erfasstAm: true,
  abgeloestAm: true,
  dokument: { select: { titel: true } },
} as const;

type Zeile = { stichtag: Date | null; dokument: { titel: string } | null } & Omit<Fassung, "stichtag" | "dokumentTitel">;

const alsFassung = ({ dokument, stichtag, ...f }: Zeile): Fassung => ({ ...f, stichtag: stichtag ? isoDatum(stichtag) : null, dokumentTitel: dokument?.titel ?? null });

/** Alle Fassungen der Felder eines oder mehrerer Datensätze einer Tabelle, neueste zuerst. */
export async function ladeFassungen(db: MandantDb, tabelle: string, ids: string[]): Promise<Fassung[]> {
  if (ids.length === 0) return [];
  const liste = await db.wertfassung.findMany({ where: { tabelle, datensatzId: { in: ids } }, orderBy: [{ erfasstAm: "desc" }], select: AUSWAHL });
  return (liste as unknown as Zeile[]).map(alsFassung);
}

/** Stichtag der geltenden Fassung je Feld (für die Aktualitätsregel); Felder ohne Fassung fehlen. */
export async function aktuelleStichtage(db: MandantDb, tabelle: string, datensatzId: string): Promise<Map<string, IsoDatum | null>> {
  const liste = await db.wertfassung.findMany({ where: { tabelle, datensatzId, status: "AKTUELL" }, orderBy: { erfasstAm: "desc" }, select: { feld: true, stichtag: true } });
  const karte = new Map<string, IsoDatum | null>();
  for (const f of liste) if (!karte.has(f.feld)) karte.set(f.feld, f.stichtag ? isoDatum(f.stichtag) : null);
  return karte;
}

export type NeueFassung = FassungSchluessel & {
  wert: string | null;
  stichtag: IsoDatum | null;
  status: FassungStatus;
  dokumentId: string | null;
  fundstelle: string | null;
  zitat: string | null;
  importvorgangId: string;
  benutzerId: string | null;
  /** Bisheriger Wert des Datensatzes; wird als abgelöste Fassung festgehalten, wenn es dafür noch keine gibt */
  bisher?: { wert: string | null; hinweis: string };
};

/**
 * Speichert eine Fassung. Wird sie AKTUELL, werden die bisher geltenden Fassungen desselben Werts abgelöst; gab
 * es für den bisherigen Wert noch keine Fassung (z. B. von Hand eingegeben), wird er als abgelöste Fassung ohne
 * Stichtag festgehalten, damit er auffindbar bleibt. Den Wert im Datensatz selbst schreibt der Aufrufer.
 */
export async function speichereFassung(db: MandantDb, n: NeueFassung): Promise<void> {
  const { bisher, ...neu } = n;
  const wo = { tabelle: n.tabelle, datensatzId: n.datensatzId, feld: n.feld };
  if (n.status === "AKTUELL") {
    const jetzt = new Date();
    const geltend = await db.wertfassung.findMany({ where: { ...wo, status: "AKTUELL" }, select: { id: true } });
    for (const g of geltend) await db.wertfassung.update({ where: { id: g.id }, data: { status: "ABGELOEST", abgeloestAm: jetzt } });
    if (geltend.length === 0 && bisher && bisher.wert !== null && bisher.wert.trim() !== "") {
      await db.wertfassung.create({
        data: { ...wo, wert: bisher.wert, stichtag: null, status: "ABGELOEST", abgeloestAm: jetzt, fundstelle: bisher.hinweis.slice(0, 300), importvorgangId: n.importvorgangId, benutzerId: n.benutzerId } as never,
      });
    }
  }
  await db.wertfassung.create({
    data: {
      ...neu,
      stichtag: n.stichtag ? alsDbDatum(n.stichtag) : null,
      fundstelle: n.fundstelle?.slice(0, 300) ?? null,
      zitat: n.zitat?.slice(0, 1000) ?? null,
      abgeloestAm: n.status === "ABGELOEST" ? new Date() : null,
    } as never,
  });
}

/** Abgelöste Fassungen sichtbarer Objekte für Suche und KI-Assistent (neueste zuerst). */
export async function ladeAbgeloeste(db: MandantDb, wo: { tabelle?: string; datensatzIds?: string[]; suche?: string }, limit = 50): Promise<Fassung[]> {
  const liste = await db.wertfassung.findMany({
    where: {
      status: "ABGELOEST",
      ...(wo.tabelle ? { tabelle: wo.tabelle } : {}),
      ...(wo.datensatzIds ? { datensatzId: { in: wo.datensatzIds } } : {}),
      ...(wo.suche ? { OR: [{ wert: { contains: wo.suche, mode: "insensitive" as const } }, { zitat: { contains: wo.suche, mode: "insensitive" as const } }] } : {}),
    },
    orderBy: { erfasstAm: "desc" },
    take: limit,
    select: { ...AUSWAHL, tabelle: true },
  });
  return (liste as unknown as Array<Zeile & { tabelle: string }>).map((z) => ({ ...alsFassung(z), tabelle: z.tabelle }) as Fassung & { tabelle: string });
}
