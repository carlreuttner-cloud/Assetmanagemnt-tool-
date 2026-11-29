/**
 * Testdaten DCF: je eine gespeicherte Rechnung für die ersten zwei Häuser (Annahmen erfunden,
 * als Testdaten gekennzeichnet). Gerechnet wird in der App mit den aktuellen Mieten.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

const RECHNUNGEN = [
  { name: "Basisfall 10 Jahre", haltedauer: 10, mietsteigerung: "2", mietausfall: "2", bewirtschaftung: "12", instandhaltungQm: "14", kostensteigerung: "2.5", diskontzins: "5.5", exitRendite: "4.75", verkaufskosten: "2.5" },
  { name: "Vorsichtig 10 Jahre", haltedauer: 10, mietsteigerung: "1", mietausfall: "4", bewirtschaftung: "14", instandhaltungQm: "18", kostensteigerung: "3", diskontzins: "6.5", exitRendite: "5.5", verkaufskosten: "3" },
];

export async function baueDcf(db: PrismaClient, mandantId: string) {
  const haeuser = await db.haus.findMany({ where: { mandantId }, orderBy: { bezeichnung: "asc" }, take: 2, select: { id: true } });
  for (const h of haeuser) {
    for (const r of RECHNUNGEN) {
      await db.dcfRechnung.create({ data: { mandantId, hausId: h.id, ...r, leerstandEinrechnen: true, notiz: "Testdaten: Annahmen erfunden, nicht aus Marktdaten" } });
    }
  }
}
