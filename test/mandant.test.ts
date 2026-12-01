/**
 * Prüft die Mandantentrennung gegen eine echte Datenbank.
 * Läuft nur, wenn DATABASE_URL gesetzt ist; legt eigene Testmandanten an und räumt sie wieder ab.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("mandantDb", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb, mitBankimport } = await import("@/lib/db/mandant");
  const kennung = `test-${Date.now()}`;
  let a: { id: string }, b: { id: string };
  let gesellschaftB: { id: string };

  beforeAll(async () => {
    a = await basisDb.mandant.create({ data: { name: "Test A", slug: `${kennung}-a` } });
    b = await basisDb.mandant.create({ data: { name: "Test B", slug: `${kennung}-b` } });
    gesellschaftB = await basisDb.gesellschaft.create({ data: { mandantId: b.id, name: "Gehört B" } });
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: { startsWith: kennung } } });
  });

  it("setzt mandantId beim Anlegen und filtert beim Lesen", async () => {
    const dbA = mandantDb({ mandantId: a.id, benutzerId: null });
    const g = await dbA.gesellschaft.create({ data: { name: "Gehört A" } as never });
    expect(g.mandantId).toBe(a.id);

    const liste = await dbA.gesellschaft.findMany();
    expect(liste.map((x) => x.name)).toEqual(["Gehört A"]);
    expect(await dbA.gesellschaft.findUnique({ where: { id: gesellschaftB.id } })).toBeNull();
  });

  it("ändert und löscht keine fremden Datensätze", async () => {
    const dbA = mandantDb({ mandantId: a.id, benutzerId: null });
    await expect(
      dbA.gesellschaft.update({ where: { id: gesellschaftB.id }, data: { name: "gehackt" } }),
    ).rejects.toThrow();
    const anzahl = await dbA.gesellschaft.deleteMany({ where: { id: gesellschaftB.id } });
    expect(anzahl.count).toBe(0);
    const unveraendert = await basisDb.gesellschaft.findUnique({ where: { id: gesellschaftB.id } });
    expect(unveraendert?.name).toBe("Gehört B");
  });

  it("verhindert Verknüpfungen mit Datensätzen anderer Mandanten", async () => {
    const dbA = mandantDb({ mandantId: a.id, benutzerId: null });
    await expect(
      dbA.haus.create({ data: { gesellschaftId: gesellschaftB.id, bezeichnung: "Trick" } as never }),
    ).rejects.toThrow(/gehört nicht zu diesem Mandanten/);
    await expect(
      dbA.gesellschaft.create({ data: { mandantId: b.id, name: "Trick" } }),
    ).rejects.toThrow(/fremden Mandanten/);
  });

  it("schreibt das Änderungsprotokoll", async () => {
    const dbA = mandantDb({ mandantId: a.id, benutzerId: null });
    const g = await dbA.gesellschaft.create({ data: { name: "Protokolliert" } as never });
    await dbA.gesellschaft.update({ where: { id: g.id }, data: { name: "Umbenannt" } });
    await dbA.gesellschaft.delete({ where: { id: g.id } });
    const eintraege = await basisDb.aenderungsprotokoll.findMany({
      where: { datensatzId: g.id },
      orderBy: { zeitpunkt: "asc" },
    });
    expect(eintraege.map((e) => e.aktion)).toEqual(["ERSTELLT", "GEAENDERT", "GELOESCHT"]);
    expect((eintraege[1].alteWerte as { name: string }).name).toBe("Protokolliert");
    expect((eintraege[1].neueWerte as { name: string }).name).toBe("Umbenannt");
  });

  it("serialisiert Bankimporte und rollt Buchungen, Salden, Importverlauf und Protokoll gemeinsam zurück", async () => {
    const ctx = { mandantId: a.id, benutzerId: null };
    const db = mandantDb(ctx);
    const g = await db.gesellschaft.create({ data: { name: "Bankimport" } as never });
    const kredit = await db.kredit.create({ data: { gesellschaftId: g.id, bezeichnung: "K", ursprungsbetrag: 1000, zinsArt: "FEST" } as never });
    const buchung = { kreditId: kredit.id, datum: new Date("2026-10-31"), art: "TILGUNG", betrag: 100 };
    const importiere = () => mitBankimport(ctx, async (tx) => {
      if (await tx.kreditbuchung.count({ where: { kreditId: kredit.id } })) return 0;
      return (await tx.kreditbuchung.createMany({ data: [buchung] as never })).count;
    });
    expect((await Promise.all([importiere(), importiere()])).sort()).toEqual([0, 1]);
    const vorher = await db.aenderungsprotokoll.count();
    await expect(mitBankimport(ctx, async (tx) => {
      const v = await tx.importvorgang.create({ data: { art: "KONTOAUSZUG", dateiname: "Rollback", kreditId: kredit.id, ergebnis: {} } as never });
      await tx.kreditbuchung.createMany({ data: [buchung] as never });
      // Der Fremdschlüsselcheck muss den im selben Vorgang neu angelegten Import sehen.
      await tx.kreditsaldo.create({ data: { kreditId: kredit.id, importvorgangId: v.id, betrag: 900, quelle: "KONTOAUSZUG" } as never });
      throw new Error("Testabbruch");
    })).rejects.toThrow("Testabbruch");
    expect(await db.kreditbuchung.count({ where: { kreditId: kredit.id } })).toBe(1);
    expect(await db.kreditsaldo.count({ where: { kreditId: kredit.id } })).toBe(0);
    expect(await db.importvorgang.count({ where: { kreditId: kredit.id } })).toBe(0);
    expect(await db.aenderungsprotokoll.count()).toBe(vorher);
  });

  it("speichert Beträge exakt", async () => {
    const dbA = mandantDb({ mandantId: a.id, benutzerId: null });
    const g = await dbA.gesellschaft.create({ data: { name: "Geld" } as never });
    const h = await dbA.haus.create({
      data: { gesellschaftId: g.id, bezeichnung: "Haus", kaufpreis: "123456789012.34" } as never,
    });
    expect(h.kaufpreis?.toFixed(2)).toBe("123456789012.34");
  });
});
