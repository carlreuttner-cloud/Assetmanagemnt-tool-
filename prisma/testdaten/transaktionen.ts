/**
 * Ein Transaktionsdatenraum für eine Bank (Refinanzierung) mit den bestätigten Dokumenten der
 * Gesellschaft des Darlehensvertrags, einer beantworteten Frage mit Fundstelle und einer offenen Frage.
 * Der Schlüssel ist fest, damit der Raum ohne Anmeldung getestet werden kann (nur Testdaten).
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { demoRaumAntwort, pruefeRaumAntwort } from "../../src/lib/transaktionsraum";
import { hashSchluessel } from "../../src/lib/upload-link";

export const TEST_RAUM_SCHLUESSEL = "TESTDATENRAUM-Refinanzierung-nur-fuer-Testdaten-0001";

export async function baueTransaktionsraum(db: PrismaClient, mandantId: string, adminName: string) {
  const vertrag = await db.dokument.findFirst({ where: { mandantId, kategorie: "Darlehensvertrag", gesellschaftId: { not: null } }, select: { gesellschaftId: true, kredit: { select: { bank: true } } } });
  if (!vertrag?.gesellschaftId) return;
  const gesellschaftId = vertrag.gesellschaftId;
  const dokumente = await db.dokument.findMany({
    where: { mandantId, bestaetigt: true, seiten: { some: {} }, OR: [{ gesellschaftId }, { kredit: { gesellschaftId } }] },
    orderBy: { titel: "asc" },
    take: 6,
    select: { id: true, titel: true, seiten: { orderBy: { nummer: "asc" }, select: { text: true } } },
  });
  const gueltigBis = new Date();
  gueltigBis.setDate(gueltigBis.getDate() + 60);
  const raum = await db.transaktionsraum.create({
    data: {
      mandantId,
      name: "Refinanzierung 2027",
      art: "FINANZIERUNG",
      gegenpartei: vertrag.kredit?.bank ?? "Testbank",
      gesellschaftId,
      gueltigBis,
      schluesselHash: hashSchluessel(TEST_RAUM_SCHLUESSEL),
      schluesselEnde: TEST_RAUM_SCHLUESSEL.slice(-4),
      erstelltVon: adminName,
    },
  });
  const ereignis = (art: string, wer: string, extra: { dokumentId?: string; frageId?: string; detail?: string } = {}) => db.transaktionsereignis.create({ data: { mandantId, raumId: raum.id, art, wer, ...extra } });
  await ereignis("ANGELEGT", adminName, { detail: "Testdaten" });
  for (const d of dokumente) {
    await db.transaktionsraumDokument.create({ data: { mandantId, raumId: raum.id, dokumentId: d.id, freigegebenVon: adminName } });
    await ereignis("DOKUMENT_FREIGEGEBEN", adminName, { dokumentId: d.id });
  }
  const raumDokumente = dokumente.map((d) => ({ id: d.id, titel: d.titel, seiten: d.seiten.map((s) => s.text) }));
  const frage1 = "Wie hoch ist der Sollzins des Darlehens und bis wann ist er gebunden?";
  const entwurf = pruefeRaumAntwort(demoRaumAntwort(frage1, raumDokumente), raumDokumente, false);
  const q1 = await db.transaktionsfrage.create({
    data: {
      mandantId,
      raumId: raum.id,
      frage: frage1,
      gestelltVon: "Kreditanalyse (Testdaten)",
      status: entwurf.fundstellen.length ? "BEANTWORTET" : "OFFEN",
      kiEntwurf: entwurf as never,
      kiModell: "Beispiel (ohne KI)",
      antwort: entwurf.fundstellen.length ? entwurf.antwort : null,
      fundstellen: entwurf.fundstellen as never,
      beantwortetVon: entwurf.fundstellen.length ? adminName : null,
      beantwortetAm: entwurf.fundstellen.length ? new Date() : null,
    },
  });
  await ereignis("FRAGE_GESTELLT", "Gegenpartei (Kreditanalyse)", { frageId: q1.id });
  if (entwurf.fundstellen.length) await ereignis("ANTWORT_FREIGEGEBEN", adminName, { frageId: q1.id, detail: `${entwurf.fundstellen.length} Fundstellen` });
  const q2 = await db.transaktionsfrage.create({ data: { mandantId, raumId: raum.id, frage: "Gibt es Sondertilgungsrechte?", gestelltVon: "Kreditanalyse (Testdaten)" } });
  await ereignis("FRAGE_GESTELLT", "Gegenpartei (Kreditanalyse)", { frageId: q2.id });
  console.log(`Transaktionsdatenraum: ${dokumente.length} Dokumente freigegeben, Testlink /transaktion/${TEST_RAUM_SCHLUESSEL}`);
}
