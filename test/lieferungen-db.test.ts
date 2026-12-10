/**
 * Lieferungen gegen eine echte Datenbank: Was je Hausverwaltung, Haus und Monat geliefert ist, fehlt oder nicht
 * nötig ist; Erwartungen lassen sich abwählen und wieder einschalten. Läuft nur mit DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Lieferungen (Datenbank)", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { automatikKontext } = await import("@/lib/auth/automatik-kontext");
  const { ladeLieferungen, speichereErwartungen } = await import("@/lib/daten/lieferungen");
  const { heute } = await import("@/lib/datum");
  const { letzteMonate, monatsEnde } = await import("@/lib/lieferungen");

  const kennung = `test-lieferungen-${Date.now()}`;
  const ids = {} as Record<"mandant" | "hv" | "alt" | "neu" | "import", string>;
  const monate = letzteMonate(heute());
  const tag = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const lade = async () => (await ladeLieferungen(await automatikKontext(ids.mandant))).hausverwaltungen;
  const reihe = (hv: Awaited<ReturnType<typeof lade>>[number], haus: string, art: string) => hv.zeilen.find((z) => z.haus === haus && z.art === art)!.zellen.map((c) => c.status);

  beforeAll(async () => {
    const mandantId = (ids.mandant = (await basisDb.mandant.create({ data: { name: "Test Lieferungen", slug: kennung } })).id);
    const g = await basisDb.gesellschaft.create({ data: { mandantId, name: "Liefer GmbH" } });
    ids.alt = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: "Altbau 1" } })).id;
    ids.neu = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: "Neubau 2" } })).id;
    ids.hv = (await basisDb.hausverwaltung.create({ data: { mandantId, name: "HV Test", email: "hv@test.example" } })).id;
    await basisDb.hausverwaltung.create({ data: { mandantId, name: "HV ohne Haus" } });
    await basisDb.hausverwaltungZuordnung.create({ data: { mandantId, hausId: ids.alt, hausverwaltungId: ids.hv, von: tag("2020-01-01") } });
    // Neubau erst seit dem vorletzten Monat bei dieser Hausverwaltung
    await basisDb.hausverwaltungZuordnung.create({ data: { mandantId, hausId: ids.neu, hausverwaltungId: ids.hv, von: tag(`${monate[4]}-01`) } });
    // Altbau: Mieterliste im drittletzten Monat (Monat 3), HV-Bericht im Monat 4, Kontostand von Hand im Monat 4
    ids.import = (await basisDb.importvorgang.create({ data: { mandantId, art: "HV_BERICHT", dateiname: "bericht.pdf", hausId: ids.alt, stand: tag(monatsEnde(monate[4])), ergebnis: {} } })).id;
    await basisDb.importvorgang.create({ data: { mandantId, art: "HV_BERICHT", dateiname: "zurueck.pdf", hausId: ids.alt, stand: tag(monatsEnde(monate[2])), status: "RUECKGAENGIG", ergebnis: {} } });
    await basisDb.mieterstand.create({ data: { mandantId, hausId: ids.alt, stichtag: tag(monatsEnde(monate[3])), quelle: "liste.csv" } });
    await basisDb.mieterstand.create({ data: { mandantId, hausId: ids.alt, stichtag: tag(monatsEnde(monate[1])), art: "NUR_LEERSTAND", quelle: "leerstand.csv" } });
    const konto = await basisDb.hvKonto.create({ data: { mandantId, hausId: ids.alt } });
    await basisDb.hvKontostand.create({ data: { mandantId, hvKontoId: konto.id, stichtag: tag(monatsEnde(monate[4])), betrag: "1200.50", quelle: "Kontoauszug" } });
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
  });

  it("zeigt nur Hausverwaltungen mit Häusern und je Haus drei Lieferarten über sechs Monate", async () => {
    const hvs = await lade();
    expect(hvs.map((h) => h.name)).toEqual(["HV Test"]);
    expect(hvs[0].haeuser.map((h) => h.name)).toEqual(["Altbau 1", "Neubau 2"]);
    expect(hvs[0].zeilen).toHaveLength(6);
    expect(hvs[0].zeilen.every((z) => z.zellen.length === 6)).toBe(true);
  });

  it("Mieterliste: nur vollständige Listen zählen, für den Monat ihres Stichtags; sonst fehlt, laufender Monat offen", async () => {
    const [hv] = await lade();
    expect(reihe(hv, "Altbau 1", "MIETERLISTE")).toEqual(["fehlt", "fehlt", "fehlt", "geliefert", "fehlt", "offen"]);
  });

  it("HV-Bericht: zählt mit seinem Stand und verlinkt den Import; rückgängig gemachte Importe zählen nicht", async () => {
    const [hv] = await lade();
    const zeile = hv.zeilen.find((z) => z.haus === "Altbau 1" && z.art === "HV_BERICHT")!;
    expect(zeile.zellen.map((c) => c.status)).toEqual(["fehlt", "fehlt", "fehlt", "fehlt", "geliefert", "offen"]);
    expect(zeile.zellen[4]).toMatchObject({ datum: monatsEnde(monate[4]), href: `/importe/${ids.import}` });
  });

  it("Kontoauszug HV-Konto: erfasster Kontostand zählt; ohne HV-Konto ist nichts zu liefern (nicht nötig, kein Konto)", async () => {
    const [hv] = await lade();
    expect(reihe(hv, "Altbau 1", "KONTOAUSZUG_HV")).toEqual(["fehlt", "fehlt", "fehlt", "fehlt", "geliefert", "offen"]);
    const neu = hv.zeilen.find((z) => z.haus === "Neubau 2" && z.art === "KONTOAUSZUG_HV")!;
    expect(neu.zellen[4]).toMatchObject({ status: "nichtNoetig", grund: "keinKonto" });
  });

  it("Monate vor der Zuordnung zur Hausverwaltung sind nicht nötig", async () => {
    const [hv] = await lade();
    expect(reihe(hv, "Neubau 2", "MIETERLISTE")).toEqual(["nichtNoetig", "nichtNoetig", "nichtNoetig", "nichtNoetig", "fehlt", "offen"]);
    expect(hv.fehlend.find((f) => f.haus === "Neubau 2" && f.art === "MIETERLISTE")!.monate).toEqual([monate[4]]);
  });

  it("Erwartung abwählen macht die Lieferung „nicht nötig“ (Geliefertes bleibt sichtbar); wieder einschalten stellt die Regel her", async () => {
    const kontext = await automatikKontext(ids.mandant);
    await speichereErwartungen(kontext, ids.hv, [{ hausId: ids.alt, art: "MIETERLISTE", noetig: false }]);
    let [hv] = await lade();
    expect(reihe(hv, "Altbau 1", "MIETERLISTE")).toEqual(["nichtNoetig", "nichtNoetig", "nichtNoetig", "geliefert", "nichtNoetig", "nichtNoetig"]);
    expect(hv.erwartung[`${ids.alt}:MIETERLISTE`]).toBe(false);
    expect(hv.fehlend.some((f) => f.haus === "Altbau 1" && f.art === "MIETERLISTE")).toBe(false);
    await speichereErwartungen(kontext, ids.hv, [{ hausId: ids.alt, art: "MIETERLISTE", noetig: false }]);
    expect(await basisDb.liefererwartung.count({ where: { mandantId: ids.mandant } })).toBe(1);
    await speichereErwartungen(kontext, ids.hv, [{ hausId: ids.alt, art: "MIETERLISTE", noetig: true }]);
    [hv] = await lade();
    expect(reihe(hv, "Altbau 1", "MIETERLISTE")[0]).toBe("fehlt");
    expect(await basisDb.liefererwartung.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });

  it("zählt fehlende Zellen für den Hinweis in „Heute“", async () => {
    const l = await ladeLieferungen(await automatikKontext(ids.mandant));
    expect(l.fehlt).toBe(l.hausverwaltungen.flatMap((h) => h.zeilen).flatMap((z) => z.zellen).filter((c) => c.status === "fehlt").length);
    expect(l.fehlt).toBe(4 + 4 + 4 + 1 + 1);
    expect(l.wartet).toBe(0);
  });
});
