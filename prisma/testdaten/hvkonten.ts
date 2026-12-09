/**
 * Testdaten HV-Konten (Demo Immobilien GmbH) für die Monatsübersicht „Deckung Zins & Tilgung“:
 * nur die Häuser der Elbufer Grundbesitz haben HV-Konten (übrige Häuser bewusst ohne).
 *
 * - Alsterblick 27: Stände 30.09.–30.11.2026, Kautionen laut HV, Mindestbestand 12.000 €.
 * - Hafenkante 9: Stände 31.10. und 30.11.2026, Mindestbestand nicht festgelegt.
 * - Elbwiesenweg 5: Konto erst seit November 2026 (Verwalterwechsel), Stand nur zum 30.11.2026.
 *
 * Ergebnis (Rechnung in der App): zum 31.10.2026 Übertrag nötig (der Stand von Elbwiesenweg fehlt noch,
 * die anderen Konten reichen), zum 30.11.2026 Einzahlung nötig (Jahreszinsen der Nachrangdarlehen im
 * Dezember). Nur Stände, keine Überweisungen: Gesellschaftskonten und Liquidität bleiben unverändert.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { testIban } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);

const KONTEN = [
  {
    haus: "Alsterblick 27",
    iban: testIban("99990001", "1234561"),
    mindestbestand: "12000.00",
    mindestbestandQuelle: "Absprache mit der HV, Mail vom 14.10.2026 (Test)",
    staende: [
      ["2026-09-30", "41800.00", "18400.00"],
      ["2026-10-31", "44600.00", "18400.00"],
      ["2026-11-30", "47300.00", "18900.00"],
    ],
  },
  { haus: "Hafenkante 9", iban: null, mindestbestand: null, mindestbestandQuelle: null, staende: [["2026-10-31", "31200.00", null], ["2026-11-30", "33900.00", null]] },
  { haus: "Elbwiesenweg 5", iban: null, mindestbestand: "5000.00", mindestbestandQuelle: "Verwaltervertrag § 4 (Test)", staende: [["2026-11-30", "22500.00", null]] },
] as const;

export async function baueHvKonten(db: PrismaClient, mandantId: string) {
  for (const k of KONTEN) {
    const haus = await db.haus.findFirst({ where: { mandantId, bezeichnung: k.haus }, select: { id: true } });
    if (!haus) continue;
    const konto = await db.hvKonto.create({
      data: { mandantId, hausId: haus.id, bezeichnung: "Mietenkonto", bank: "Testbank Nord AG", iban: k.iban, mindestbestand: k.mindestbestand, mindestbestandQuelle: k.mindestbestandQuelle },
    });
    await db.hvKontostand.createMany({
      data: k.staende.map(([stichtag, betrag, kautionen]) => ({ mandantId, hvKontoId: konto.id, stichtag: tag(stichtag), betrag, kautionen, quelle: `HV-Bericht ${stichtag.split("-").reverse().join(".")} (Test)` })),
    });
  }
}
