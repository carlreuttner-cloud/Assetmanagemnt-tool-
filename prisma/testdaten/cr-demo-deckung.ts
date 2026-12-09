/**
 * CR Demo: Mindestbestand je HV-Konto für die Monatsübersicht „Deckung Zins & Tilgung“ (Carl, 09.12.2026).
 *
 * - Fast alle HV-Konten: Mindestbestand = 25 % des letzten Stands, auf 1.000 € gerundet (Absprache mit
 *   der Hausverwaltung); jedes neunte Konto bewusst ohne Festlegung (Marke „Mindestbestand HV nicht festgelegt“).
 * - CR Marktplatz: Hausverwaltung behält eine Rücklage für die Dachsanierung 2027 (48.000 €) und führt
 *   seit Oktober 2026 ein zweites Objektkonto für die Gewerbeeinheit. Ergebnis: zum 30.11.2026 reicht auch
 *   der Übertrag nicht (Einzahlung nötig); zum 30.09.2026 fehlt der Stand des neuen Kontos (unbekannt).
 * - CR Hafenquartier: Übertrag nötig (genug verfügbares HV-Guthaben).
 *
 * Nur Ausgangsdaten, keine Zufallszahlen (ändert keine anderen Demo-Werte). Alles frei erfunden, „Demo“.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { dezimal } from "../../src/lib/geld";
import { testIban } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const QUELLE = "Absprache mit der HV, Mail vom 02.11.2026 (Demo)";

export async function ergaenzeCrDeckung(db: PrismaClient, mandantId: string) {
  const konten = await db.hvKonto.findMany({
    where: { mandantId, aufgeloestAm: null },
    orderBy: [{ haus: { bezeichnung: "asc" } }, { erstelltAm: "asc" }],
    select: { id: true, hausId: true, hausverwaltungId: true, haus: { select: { bezeichnung: true, gesellschaft: { select: { name: true } } } }, staende: { orderBy: { stichtag: "desc" }, take: 1, select: { betrag: true } } },
  });
  for (const [i, k] of konten.entries()) {
    const marktplatz = k.haus.gesellschaft.name === "CR Marktplatz GmbH & Co. KG";
    if (!marktplatz && i % 9 === 8) continue; // nicht festgelegt
    const letzter = k.staende[0] ? dezimal(k.staende[0].betrag) : null;
    if (!letzter && !marktplatz) continue;
    const betrag = marktplatz ? dezimal(48000) : letzter!.times("0.25").dividedBy(1000).toDecimalPlaces(0).times(1000);
    await db.hvKonto.update({
      where: { id: k.id },
      data: {
        mindestbestand: betrag.toFixed(2),
        mindestbestandQuelle: marktplatz ? "Rücklage Dachsanierung 2027, Absprache mit der HV vom 20.10.2026 (Demo)" : QUELLE,
      },
    });
    if (marktplatz) {
      // zweites Objektkonto der Hausverwaltung für die Gewerbeeinheit, eröffnet im Oktober 2026
      const neu = await db.hvKonto.create({
        data: { mandantId, hausId: k.hausId, hausverwaltungId: k.hausverwaltungId, bezeichnung: "Objektkonto Gewerbe (seit 10/2026)", bank: "Sparkasse (Demo)", iban: testIban("99990101", "7700013") },
      });
      await db.hvKontostand.createMany({
        data: [
          { mandantId, hvKontoId: neu.id, stichtag: tag("2026-10-31"), betrag: "1850.00", quelle: "HV-Bericht 31.10.2026 (Demo)" },
          { mandantId, hvKontoId: neu.id, stichtag: tag("2026-11-30"), betrag: "2120.00", quelle: "HV-Bericht 30.11.2026 (Demo)" },
        ],
      });
    }
  }
}
