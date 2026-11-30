/**
 * GoBD-Archiv in den Testdaten: zwei Dokumente archiviert (Fristen frei gewählt, nur Testdaten),
 * die übrigen bleiben zum Ausprobieren unarchiviert.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

export async function baueArchiv(db: PrismaClient, mandantId: string, adminName: string) {
  const beispiele: Array<{ kategorie: string; bis: string }> = [
    { kategorie: "Jahresabschluss", bis: "2036-12-31" },
    { kategorie: "Kreditvertrag", bis: "2035-12-31" },
  ];
  let n = 0;
  for (const b of beispiele) {
    const d = await db.dokument.findFirst({ where: { mandantId, kategorie: b.kategorie, bestaetigt: true, pruefsumme: { not: null } }, select: { id: true } });
    if (!d) continue;
    await db.dokument.update({ where: { id: d.id }, data: { archiviertAm: new Date(), archiviertVon: adminName, aufbewahrenBis: new Date(`${b.bis}T00:00:00Z`) } });
    n++;
  }
  console.log(`GoBD-Archiv: ${n} Dokumente archiviert.`);
}
