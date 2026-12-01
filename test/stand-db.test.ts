/**
 * Stichtags-Ansicht gegen eine echte Datenbank: Ein Zugriff „Stand zum“ liest nur Werte bis zu
 * diesem Tag, direkt und als mitgeladene Liste. Später gekaufte Häuser fehlen, heutige Werte
 * rutschen nicht in die Vergangenheit.
 * Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Stand zum: nur Werte bis zum Stichtag", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");

  const kennung = `stand-${Date.now()}`;
  const ids = {} as Record<"mandant" | "g" | "alt" | "neu" | "ohne", string>;
  const tag = (d: string) => new Date(`${d}T00:00:00Z`);
  const db = (stand?: string) => mandantDb({ mandantId: ids.mandant, benutzerId: "test", stand });

  beforeAll(async () => {
    const mandantId = (ids.mandant = (await basisDb.mandant.create({ data: { name: "Standtest", slug: kennung } })).id);
    ids.g = (await basisDb.gesellschaft.create({ data: { mandantId, name: "Stand GmbH" } })).id;
    ids.alt = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g, bezeichnung: "Altbau 1", kaufdatum: tag("2020-03-01") } })).id;
    ids.neu = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g, bezeichnung: "Neukauf 2", kaufdatum: tag("2026-06-01") } })).id;
    ids.ohne = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g, bezeichnung: "Ohne Kaufdatum 3" } })).id;
    for (const [stichtag, wert] of [["2024-12-31", 1000000], ["2025-12-31", 1100000], ["2026-06-30", 1200000]] as const) {
      await basisDb.verkehrswert.create({ data: { mandantId, hausId: ids.alt, stichtag: tag(stichtag), wert } });
    }
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
  });

  it("ohne Stand kommt alles", async () => {
    expect(await db().haus.count()).toBe(3);
    expect(await db().verkehrswert.count()).toBe(3);
  });

  it("zum 31.12.2025: zwei Werte, das später gekaufte Haus fehlt, Haus ohne Kaufdatum bleibt", async () => {
    const d = db("2025-12-31");
    const werte = await d.verkehrswert.findMany({ orderBy: { stichtag: "asc" }, select: { wert: true } });
    expect(werte.map((w) => w.wert.toFixed(0))).toEqual(["1000000", "1100000"]);
    expect((await d.haus.findMany({ select: { bezeichnung: true }, orderBy: { bezeichnung: "asc" } })).map((h) => h.bezeichnung)).toEqual(["Altbau 1", "Ohne Kaufdatum 3"]);
    expect(await d.haus.findFirst({ where: { id: ids.neu } })).toBeNull();
    expect(await d.verkehrswert.aggregate({ _max: { stichtag: true } })).toEqual({ _max: { stichtag: tag("2025-12-31") } });
  });

  it("mitgeladene Listen sind ebenfalls begrenzt", async () => {
    const g = await db("2025-06-30").gesellschaft.findFirst({ where: { id: ids.g }, select: { haeuser: { orderBy: { bezeichnung: "asc" }, select: { bezeichnung: true, verkehrswerte: { select: { wert: true } }, _count: { select: { verkehrswerte: true } } } } } });
    expect(g?.haeuser.map((h) => h.bezeichnung)).toEqual(["Altbau 1", "Ohne Kaufdatum 3"]);
    expect(g?.haeuser[0].verkehrswerte.map((w) => w.wert.toFixed(0))).toEqual(["1000000"]);
    expect(g?.haeuser[0]._count.verkehrswerte).toBe(1);
  });

  it("vor dem ersten Wert gibt es keinen Wert, nicht den heutigen", async () => {
    expect(await db("2023-12-31").verkehrswert.findMany()).toEqual([]);
  });
});
