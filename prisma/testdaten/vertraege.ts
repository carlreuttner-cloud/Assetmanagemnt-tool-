/**
 * Zwei erfundene Vertragsdokumente (als TESTDOKUMENT gekennzeichnet) für die Vertragsauslese:
 * ein Gewerbemietvertrag zum ersten Gewerbe-Mietverhältnis und ein Darlehensvertrag zum ersten
 * Bankkredit. Die PDFs werden beim Seed erzeugt; der Text wird wie beim Hochladen erkannt.
 */
import { createHash } from "node:crypto";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { pfadAufDisk, speichere } from "../../src/lib/dateispeicher";
import { erkenneText } from "../../src/lib/dokument-text";
import { neuesPdf } from "../../src/lib/pdf/schreiber";

async function vertragsPdf(titel: string, seiten: string[][]): Promise<Uint8Array> {
  const { doc, s } = await neuesPdf(titel, new Date("2026-01-15T10:00:00Z"));
  s.text("TESTDOKUMENT – erfundene Angaben", { groesse: 8 });
  s.ueberschrift(titel);
  seiten.forEach((absaetze, i) => {
    if (i > 0) s.neueSeite();
    for (const a of absaetze) s.text(a, { groesse: 10, abstand: 6 });
  });
  return doc.save();
}

const MIETVERTRAG = (mieter: string, einheit: string, haus: string) => [
  [
    `Zwischen der Vermieterin und ${mieter} (Mieter) wird folgender Mietvertrag über die Gewerbeeinheit ${einheit} im Objekt ${haus} geschlossen.`,
    "§ 1 Mietbeginn und Laufzeit",
    "Das Mietverhältnis beginnt am 01.04.2022 und ist fest abgeschlossen bis zum 31.03.2032.",
    "Das Mietverhältnis verlängert sich jeweils um ein Jahr, wenn es nicht mit einer Frist von sechs Monaten zum Ablauf gekündigt wird.",
    "§ 2 Miete",
    "Die monatliche Nettokaltmiete beträgt 2.450,00 EUR zuzüglich Nebenkostenvorauszahlung und gesetzlicher Umsatzsteuer.",
  ],
  [
    "§ 3 Wertsicherung",
    "Die Miete ist an den Verbraucherpreisindex für Deutschland (Basis 2020 = 100) gebunden; ändert sich der Index um mehr als 5 Prozent, ändert sich die Miete im gleichen Verhältnis.",
    "§ 4 Option",
    "Dem Mieter wird eine Option eingeräumt, das Mietverhältnis einmalig um fünf Jahre zu verlängern; die Option ist spätestens zwölf Monate vor Ablauf schriftlich auszuüben.",
    "§ 5 Kündigung",
    "Während der Festlaufzeit ist die ordentliche Kündigung ausgeschlossen. Danach beträgt die Kündigungsfrist sechs Monate zum Quartalsende.",
  ],
];

const DARLEHENSVERTRAG = (bank: string, gesellschaft: string) => [
  [
    `Darlehensvertrag zwischen ${bank} (Bank) und der ${gesellschaft} (Darlehensnehmerin).`,
    "1. Darlehensbetrag: Die Bank gewährt ein Darlehen im Nennbetrag von 4.800.000,00 EUR.",
    "2. Zinsen: Der gebundene Sollzins beträgt 3,15 % p. a. Die Zinsbindung endet am 30.06.2033.",
    "3. Laufzeit bis 30.06.2038; nach Ablauf der Zinsbindung wird ein neuer Zinssatz vereinbart.",
    "4. Sondertilgung: Die Darlehensnehmerin ist berechtigt, jährlich bis zu 5 % des Darlehensbetrags ohne Entgelt zu tilgen.",
  ],
  [
    "5. Sicherheiten: Buchgrundschuld über 5.000.000,00 EUR auf dem Beleihungsobjekt nebst Abtretung der Mietforderungen.",
    "6. Finanzkennzahlen: Der LTV darf während der Laufzeit 65,00 % nicht überschreiten.",
    "Der DSCR muss jeweils zum 31.12. mindestens 1,20 betragen.",
  ],
];

export async function legeVertragsdokumenteAn(db: PrismaClient, mandantId: string, benutzerId: string) {
  const mv = await db.mietverhaeltnis.findFirst({
    where: { mandantId, einheit: { art: "GEWERBE" }, ende: null },
    orderBy: { beginn: "asc" },
    select: { id: true, mieter: { select: { name: true } }, einheit: { select: { id: true, bezeichnung: true, hausId: true, haus: { select: { bezeichnung: true } } } } },
  });
  const kredit = await db.kredit.findFirst({
    where: { mandantId, kreditart: "BANK", bank: { not: null } },
    orderBy: { bezeichnung: "asc" },
    select: { id: true, bank: true, gesellschaftId: true, gesellschaft: { select: { name: true } } },
  });
  const anlegen = async (datei: string, titel: string, kategorie: string, seiten: string[][], bezug: Record<string, string | null>) => {
    const daten = new Uint8Array(await vertragsPdf(titel, seiten));
    const speicherPfad = await speichere(mandantId, "dokumente", "pdf", daten);
    const text = await erkenneText(pfadAufDisk(speicherPfad), "application/pdf");
    await db.dokument.create({
      data: {
        mandantId,
        titel,
        kategorie,
        speicherPfad,
        dateiname: datei,
        mimeType: "application/pdf",
        groesseBytes: daten.length,
        pruefsumme: createHash("sha256").update(daten).digest("hex"),
        bestaetigt: true,
        textQuelle: text.quelle,
        textHinweis: text.hinweis,
        seitenAnzahl: text.seitenAnzahl,
        hochgeladenVonId: benutzerId,
        ...bezug,
        seiten: { create: text.seiten.map((t, i) => ({ mandantId, nummer: i + 1, text: t })) },
      },
    });
  };
  if (mv) {
    await anlegen("Mietvertrag_Gewerbe.pdf", `Mietvertrag ${mv.einheit.haus.bezeichnung} ${mv.einheit.bezeichnung}`, "Mietvertrag", MIETVERTRAG(mv.mieter.name, mv.einheit.bezeichnung, mv.einheit.haus.bezeichnung), {
      hausId: mv.einheit.hausId,
      einheitId: mv.einheit.id,
      mietverhaeltnisId: mv.id,
    });
  }
  if (kredit) {
    await anlegen("Darlehensvertrag.pdf", `Darlehensvertrag ${kredit.bank}`, "Darlehensvertrag", DARLEHENSVERTRAG(kredit.bank!, kredit.gesellschaft.name), {
      gesellschaftId: kredit.gesellschaftId,
      kreditId: kredit.id,
    });
  }
  console.log(`Vertragsdokumente: ${[mv, kredit].filter(Boolean).length} (für die Vertragsauslese).`);
}
