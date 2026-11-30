import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import type { IsoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { ladeWarnungen } from "@/lib/daten/warnungen";
import { STADT_LAGE } from "@/lib/maerkte";

export type AuswertungFilter = { portfolioId?: string; gesellschaftId?: string; hausId?: string };

/**
 * Daten für die Ansicht „Auswertungen“ und die One-Pager: Rechengrundlage des sichtbaren Ausschnitts
 * (Rechte und Portfolio-Auswahl), Stammdaten zu Häusern, Gesellschaften und Krediten, Covenants,
 * Warnungen und Liquiditätspläne. Der Filter (Portfolio, Gesellschaft, Haus) wirkt nur innerhalb
 * des Sichtbaren; unbekannte oder nicht sichtbare IDs ergeben einen leeren Ausschnitt.
 */
export async function ladeAuswertung(kontext: Kontext, stichtag: IsoDatum, filter: AuswertungFilter = {}, mitPortfolioAuswahl = true) {
  // One-Pager (Detail) gelten auch außerhalb der Portfolio-Auswahl: dann nur nach Rechten filtern.
  const basis = await ladeRechengrundlage(kontext, { bereich: mitPortfolioAuswahl });
  const w = await ladeWarnungen(kontext, stichtag, basis);
  const [gesellschaftenAlle, hausInfos, kreditInfos, portfolios] = await Promise.all([
    kontext.db.gesellschaft.findMany({
      where: { id: { in: w.gesellschaften.map((g) => g.id) } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, portfolioId: true },
    }),
    kontext.db.haus.findMany({
      where: { id: { in: basis.haeuser.map((h) => h.id) } },
      orderBy: { bezeichnung: "asc" },
      select: { id: true, bezeichnung: true, strasse: true, plz: true, ort: true, breitengrad: true, laengengrad: true, gesellschaftId: true },
    }),
    kontext.db.kredit.findMany({ where: { id: { in: basis.kredite.map((k) => k.id) } }, select: { id: true, bank: true, bezeichnung: true } }),
    kontext.db.portfolio.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const haus = filter.hausId ? hausInfos.find((h) => h.id === filter.hausId) : undefined;
  const gesellschaften = gesellschaftenAlle.filter(
    (g) =>
      (!filter.portfolioId || g.portfolioId === filter.portfolioId) &&
      (!filter.gesellschaftId || g.id === filter.gesellschaftId) &&
      (!filter.hausId || g.id === haus?.gesellschaftId),
  );
  const gIds = new Set(gesellschaften.map((g) => g.id));
  const haeuser = basis.haeuser.filter((h) => gIds.has(h.gesellschaftId) && (!filter.hausId || h.id === filter.hausId));
  const kredite = basis.kredite.filter((k) => gIds.has(k.gesellschaftId) && (!filter.hausId || k.haeuser.some((x) => x.hausId === filter.hausId)));
  const kreditIds = new Set(kredite.map((k) => k.id));
  const hausIds = new Set(haeuser.map((h) => h.id));

  const lage = (h: (typeof hausInfos)[number]): { breite: number; laenge: number; genau: boolean } | null => {
    if (h.breitengrad && h.laengengrad) return { breite: Number(h.breitengrad), laenge: Number(h.laengengrad), genau: true };
    const stadt = h.ort ? STADT_LAGE[h.ort.trim().toLowerCase()] : undefined;
    return stadt ? { breite: stadt[0], laenge: stadt[1], genau: false } : null;
  };

  return {
    stichtag,
    filter,
    alleGesellschaften: gesellschaftenAlle,
    alleHaeuser: hausInfos,
    portfolios: portfolios.filter((p) => gesellschaftenAlle.some((g) => g.portfolioId === p.id)),
    gesellschaften,
    haus,
    haeuser,
    kredite,
    referenzwerte: basis.referenzwerte,
    hausInfo: new Map(hausInfos.filter((h) => hausIds.has(h.id)).map((h) => [h.id, { ...h, lage: lage(h) }])),
    kreditInfo: new Map(kreditInfos.map((k) => [k.id, k])),
    covenants: w.covenants.filter((c) => kreditIds.has(c.kreditId)),
    warnungen: w.warnungen,
    zuordnung: w.zuordnung,
    liquiditaet: w.liquiditaet.filter((l) => gIds.has(l.id)),
    /** Rückstände nur mit Hausverwaltungsdetails */
    details: w.details,
    darfMieter: darf(kontext.rechte, "mieter"),
    darfHaeuser: darf(kontext.rechte, "haeuser"),
  };
}

export type Auswertung = Awaited<ReturnType<typeof ladeAuswertung>>;

/** Soll-Monatsmieten je Mieter der laufenden Mietverhältnisse (für das Klumpenrisiko je Mieter). */
export async function ladeMieterMieten(kontext: Kontext, hausIds: string[], stichtag: IsoDatum) {
  const mv = await kontext.db.mietverhaeltnis.findMany({
    where: { einheit: { hausId: { in: hausIds } }, beginn: { lte: new Date(`${stichtag}T00:00:00Z`) }, OR: [{ ende: null }, { ende: { gte: new Date(`${stichtag}T00:00:00Z`) } }] },
    select: { sollMiete: true, mieter: { select: { id: true, name: true } } },
  });
  return mv;
}
