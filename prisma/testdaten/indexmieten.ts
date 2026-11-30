/**
 * Testdaten Indexmieten: eine erfundene VPI-Reihe (Basis 2020 = 100, Quelle ausdrücklich
 * „Testdaten, nicht amtlich“) und drei Mietverhältnisse mit Indexregel (zwei Gewerbe mit
 * 5-%-Schwelle, eine Wohnung ohne Schwelle). Echte Werte kommen per Abruf oder CSV-Import.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

const QUELLE = "Testdaten (nicht amtlich)";

/** Gleichmäßig steigende Testreihe: 2020 ≈ 100, danach Jahresraten wie unten. */
export function testreihe(bisJahr: number, bisMonat: number) {
  const raten: Record<number, number> = { 2020: 0.5, 2021: 3.1, 2022: 6.9, 2023: 5.9, 2024: 2.2, 2025: 2.1, 2026: 2.0 };
  const werte: Array<{ monat: Date; wert: string }> = [];
  let wert = 99.5;
  for (let j = 2020; j <= bisJahr; j++) {
    for (let m = 1; m <= 12; m++) {
      if (j === bisJahr && m > bisMonat) break;
      wert *= 1 + (raten[j] ?? 2) / 1200;
      werte.push({ monat: new Date(Date.UTC(j, m - 1, 1)), wert: wert.toFixed(1) });
    }
  }
  return werte;
}

export async function baueIndexmieten(db: PrismaClient, mandantId: string) {
  const jetzt = new Date();
  // Destatis veröffentlicht mit etwa einem Monat Verzug: Testreihe bis zum Vormonat.
  const bis = new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth() - 1, 1));
  const reihe = testreihe(bis.getUTCFullYear(), bis.getUTCMonth() + 1);
  await db.indexwert.createMany({ data: reihe.map((w) => ({ mandantId, reihe: "VPI", basisjahr: 2020, monat: w.monat, wert: w.wert, quelle: QUELLE })) });

  const ziele = [
    ...(await db.mietverhaeltnis.findMany({ where: { mandantId, ende: null, einheit: { art: "GEWERBE" } }, orderBy: { beginn: "asc" }, take: 2, select: { id: true, beginn: true } })).map((m) => ({ ...m, gewerbe: true })),
    ...(await db.mietverhaeltnis.findMany({ where: { mandantId, ende: null, einheit: { art: "WOHNUNG" } }, orderBy: { beginn: "desc" }, take: 1, select: { id: true, beginn: true } })).map((m) => ({ ...m, gewerbe: false })),
  ];
  for (const [i, m] of ziele.entries()) {
    // Ausgangsmonat: Mietbeginn, frühestens Januar 2021 (Beginn der Testreihe)
    const basis = m.beginn < new Date("2021-01-01") ? new Date(Date.UTC(2021 + i, 0, 1)) : new Date(Date.UTC(m.beginn.getUTCFullYear(), m.beginn.getUTCMonth(), 1));
    await db.mietverhaeltnis.update({
      where: { id: m.id },
      data: {
        indexmiete: true,
        indexBasisMonat: basis,
        indexBasisjahr: 2020,
        indexWeitergabeProzent: "100",
        indexSchwelle: m.gewerbe ? "5" : null,
        indexSchwelleArt: m.gewerbe ? "PROZENT" : null,
        // zweites Gewerbe ohne Mindestabstand im Vertrag: zeigt die Datenlücke
        indexMindestabstandMonate: m.gewerbe && i === 1 ? null : 12,
      },
    });
  }
  console.log(`Indexmieten: ${reihe.length} Test-Indexwerte, ${ziele.length} Mietverhältnisse mit Indexregel.`);
}
