/**
 * Testdaten Marktvergleich: Marktmieten und Renditen je Ort sowie Darlehenszinsen je Zinsbindung.
 * Alle Werte erfunden (grobe Größenordnung), als Testdaten gekennzeichnet; Leipzig und Dresden
 * bleiben ohne Marktmiete, damit die Lücke sichtbar ist. Ein Wert ist älter als 12 Monate.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const ORTE: Array<[ort: string, wohnen: string, gewerbe: string | null, rendite: string]> = [
  ["Hamburg", "13.40", "17.50", "3.60"],
  ["Berlin", "12.10", "16.00", "3.40"],
  ["München", "19.20", "22.00", "2.90"],
  ["Köln", "12.30", null, "3.80"],
  ["Düsseldorf", "12.60", "15.50", "3.70"],
  ["Frankfurt am Main", "14.80", "19.00", "3.30"],
  ["Augsburg", "11.90", null, "4.10"],
];

export async function baueMarktdaten(db: PrismaClient, mandantId: string) {
  const q = (s: string) => `${s} (Testdaten)`;
  for (const [ort, wohnen, gewerbe, rendite] of ORTE) {
    await db.marktdatum.create({ data: { mandantId, art: "MIETE_WOHNEN", ort, wert: wohnen, stichtag: tag(ort === "Augsburg" ? "2025-03-31" : "2026-06-30"), quelle: q(`Mietspiegel ${ort}, Mittelwert`), erstelltVon: "Testdaten" } });
    if (gewerbe) await db.marktdatum.create({ data: { mandantId, art: "MIETE_GEWERBE", ort, wert: gewerbe, stichtag: tag("2026-06-30"), quelle: q(`Gewerbemarktbericht ${ort} 1. Halbjahr 2026`), erstelltVon: "Testdaten" } });
    await db.marktdatum.create({ data: { mandantId, art: "RENDITE", ort, wert: rendite, stichtag: tag("2026-06-30"), quelle: q(`Marktbericht Wohn- und Geschäftshäuser ${ort} 2026`), erstelltVon: "Testdaten" } });
  }
  for (const [jahre, zins] of [[5, "3.35"], [10, "3.60"], [15, "3.85"]] as const) {
    await db.marktdatum.create({ data: { mandantId, art: "ZINS", zinsbindungJahre: jahre, wert: zins, stichtag: tag("2026-11-01"), quelle: q(`Konditionsübersicht Baufinanzierung, ${jahre} Jahre Zinsbindung`), erstelltVon: "Testdaten" } });
  }
  await db.marktdatum.create({ data: { mandantId, art: "ZINS", wert: "3.95", stichtag: tag("2026-11-01"), quelle: q("3M-Euribor plus übliche Marge Bestandsfinanzierung"), erstelltVon: "Testdaten" } });
}
