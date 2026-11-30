/** Frei erfundene Test-Aufgaben (von Hand angelegt), relativ zum Seed-Datum. */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { alsDbDatum, heute, plusMonate } from "../../src/lib/datum";

export async function legeAufgabenAn(db: PrismaClient, mandantId: string, p: { admin: { id: string; name: string }; mitarbeiter: { id: string; name: string } }, gesellschaftId: string) {
  const h = heute();
  const tage = (n: number) => alsDbDatum(new Date(Date.parse(h) + n * 86_400_000).toISOString().slice(0, 10));
  await db.aufgabe.createMany({
    data: [
      { mandantId, titel: "Versicherungsnachweis Gebäudeversicherung anfordern (Test)", faelligAm: tage(-3), zustaendigId: p.mitarbeiter.id, gesellschaftId, quelle: "MANUELL", erstelltVon: p.admin.name },
      { mandantId, titel: "Unterlagen für Jahresgespräch mit der Bank zusammenstellen (Test)", beschreibung: "BWA, Mieterliste, Leerstandsübersicht", faelligAm: tage(10), zustaendigId: p.admin.id, quelle: "MANUELL", erstelltVon: p.admin.name },
      { mandantId, titel: "Hausverwaltervertrag prüfen (Test)", faelligAm: alsDbDatum(plusMonate(h, 2)), quelle: "MANUELL", erstelltVon: p.admin.name },
      { mandantId, titel: "Grundsteuerbescheide ablegen (Test)", status: "ERLEDIGT", erledigtAm: new Date(), erledigtVon: p.mitarbeiter.name, zustaendigId: p.mitarbeiter.id, quelle: "MANUELL", erstelltVon: p.admin.name },
    ],
  });
}
