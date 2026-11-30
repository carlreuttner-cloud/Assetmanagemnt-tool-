/**
 * Testdaten Investoren-CRM: je Kapitalkonto ein Investor (Main Invest KG bleibt ohne Zuordnung,
 * damit die Lücke sichtbar ist), Ansprechpartner mit Berichtsempfängern und ein Kontaktverlauf
 * mit Wiedervorlagen. Namen und Adressen erfunden (.example).
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

/** Natürliche Personen unter den Testgesellschaftern (außer „Familie …“) */
const PERSONEN = ["Dr. Clara Linde", "Martin Elbers"];

const tag = (d: string) => new Date(`${d}T00:00:00Z`);

export async function baueInvestoren(db: PrismaClient, mandantId: string) {
  const konten = await db.gesellschafter.findMany({ where: { mandantId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  // Wer an mehreren Gesellschaften beteiligt ist (gleicher Name), wird ein Investor mit mehreren Beteiligungen.
  const angelegt = new Map<string, string>();
  for (const [n, k] of konten.entries()) {
    if (k.name.startsWith("Main Invest")) continue;
    const vorhanden = angelegt.get(k.name);
    if (vorhanden) {
      await db.gesellschafter.update({ where: { id: k.id }, data: { investorId: vorhanden } });
      continue;
    }
    const name = k.name.replace(" (Testdaten)", "");
    const person = name.startsWith("Familie") || PERSONEN.includes(name);
    const slug = name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    const i = await db.investor.create({
      data: { mandantId, name: `${name} (Testdaten)`, art: person ? "PERSON" : "UNTERNEHMEN", email: `kontakt@${slug}.example`, ort: ["Hamburg", "München", "Köln", "Frankfurt am Main"][n % 4], land: "DE", notiz: "Testdaten" },
    });
    angelegt.set(k.name, i.id);
    await db.gesellschafter.update({ where: { id: k.id }, data: { investorId: i.id } });
    await db.ansprechpartner.create({ data: { mandantId, investorId: i.id, name: ["Dr. Anna Berg", "Jonas Weber", "Miriam Schulz", "Paul Neumann", "Katrin Vogel"][n % 5], funktion: person ? null : "Geschäftsführung", email: `gf@${slug}.example`, hauptkontakt: true, berichtsempfaenger: true } });
    if (n % 2 === 0) await db.ansprechpartner.create({ data: { mandantId, investorId: i.id, name: ["Lea Hoffmann", "Tim Krüger", "Sara Lange"][n % 3], funktion: "Controlling", email: `controlling@${slug}.example`, berichtsempfaenger: n % 4 === 0 } });
    await db.investorkontakt.create({ data: { mandantId, investorId: i.id, datum: tag("2026-10-15"), art: "TERMIN", betreff: "Quartalsgespräch Q3 2026", text: "Entwicklung Leerstand und Refinanzierung besprochen (Testdaten).", benutzerName: "Anna Admin" } });
    if (n % 3 === 0) await db.investorkontakt.create({ data: { mandantId, investorId: i.id, datum: tag("2026-11-10"), art: "EMAIL", betreff: "Frage zur Ausschüttung 2026", wiedervorlageAm: tag(n === 0 ? "2026-11-20" : "2026-12-15"), benutzerName: "Anna Admin" } });
  }
}
