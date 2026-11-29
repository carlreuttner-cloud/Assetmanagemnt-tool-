/**
 * Testdaten Budget je Haus: Lindenhof-Häuser mit Budget 2026 (eines ohne Abschreibungen, damit die
 * Summe unvollständig ist), ein Haus zusätzlich mit Budget 2027. Werte erfunden.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

export async function baueBudgets(db: PrismaClient, mandantId: string) {
  const g = await db.gesellschaft.findFirst({ where: { mandantId, name: { startsWith: "Lindenhof" } }, select: { id: true } });
  if (!g) return;
  const haeuser = await db.haus.findMany({
    where: { gesellschaftId: g.id },
    orderBy: { bezeichnung: "asc" },
    select: { id: true, einheiten: { select: { flaeche: true, mietverhaeltnisse: { where: { ende: null }, select: { sollMiete: true } } } } },
  });
  for (const [i, h] of haeuser.entries()) {
    const jnkm = h.einheiten.flatMap((e) => e.mietverhaeltnisse).reduce((s, m) => s + Number(m.sollMiete) * 12, 0);
    const flaeche = h.einheiten.reduce((s, e) => s + Number(e.flaeche), 0);
    const werte = (faktor: number) => ({
      umsatzerloese: (jnkm * faktor).toFixed(2),
      sonstigeErtraege: (2400 * (i + 1)).toFixed(2),
      materialaufwand: (flaeche * 16 * faktor).toFixed(2),
      personalaufwand: (6000).toFixed(2),
      sonstigeAufwendungen: (jnkm * 0.04).toFixed(2),
      abschreibungen: i === 1 ? null : (jnkm * 0.18).toFixed(2),
      zinsaufwendungen: (jnkm * 0.22).toFixed(2),
      investitionen: (flaeche * 25).toFixed(2),
    });
    await db.hausbudget.create({
      data: { mandantId, hausId: h.id, jahr: 2026, status: "BESCHLOSSEN", beschlossenAm: new Date("2025-12-10T00:00:00Z"), quelle: "Wirtschaftsplan der Hausverwaltung (Testdaten)", erstelltVon: "Testdaten", ...werte(1) },
    });
    if (i === 0) await db.hausbudget.create({ data: { mandantId, hausId: h.id, jahr: 2027, status: "ENTWURF", quelle: "Entwurf (Testdaten)", erstelltVon: "Testdaten", ...werte(1.02) } });
  }
}
