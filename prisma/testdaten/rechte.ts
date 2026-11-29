/**
 * Testdaten Rechteverwaltung: Gruppen aus den Vorlagen, eine Investorengruppe nur mit Kennzahlen
 * und Krediten, eine Bank und ein Einzelbenutzer mit Sonderfreigabe.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { VORLAGE_RECHTE, type GruppenRechte, type Vorlage } from "../../src/lib/auth/rechte";

type Gruppe = { name: string; beschreibung: string; vorlage: Vorlage; rechte?: Partial<GruppenRechte>; mitglieder: string[]; gesellschaften?: string[] };

export async function baueRechte(
  db: PrismaClient,
  mandantId: string,
  m: { admin: string; mitarbeiter: string; verwaltung: string; investor: string; bank: string; partner: string },
  gesellschaft: (schluessel: string) => string,
) {
  const gruppen: Gruppe[] = [
    { name: "Admin", beschreibung: "Volle Rechte", vorlage: "ADMIN", mitglieder: [m.admin] },
    { name: "Mitarbeiter", beschreibung: "Alle Daten, alle Bereiche außer Benutzer und Rechte", vorlage: "MITARBEITER", mitglieder: [m.mitarbeiter] },
    { name: "Hausverwaltung Schmidt", beschreibung: "Nur Mieterlisten hochladen, nur zugewiesene Häuser", vorlage: "HAUSVERWALTUNG", mitglieder: [m.verwaltung] },
    { name: "Investoren", beschreibung: "Alles lesen, auch Einheiten und Mieter, nur Lindenhof Wohnen", vorlage: "INVESTOR", mitglieder: [m.investor], gesellschaften: ["G1"] },
    {
      name: "Investoren Lindenhof (eingeschränkt)",
      beschreibung: "Nur Kennzahlen und Kredite der Lindenhof Wohnen, keine Einheiten und Mieter",
      vorlage: "INVESTOR",
      rechte: {
        bereiche: { uebersicht: "lesen", gesellschaften: "lesen", haeuser: "lesen", berichte: "lesen", suche: "lesen", investorenportal: "lesen" },
        reiterAus: ["/kapitalabrufe", "/plan-ist", "/sicherheiten", "/beleihungsreserve", "/ausschuettungen", "/liquiditaet", "/investitionen", "/energie", "/instandhaltung", "/hausverwaltungen"],
        hausverwaltungsdetails: false,
      },
      mitglieder: [m.partner],
      gesellschaften: ["G1"],
    },
    { name: "Bank Testbank Nord", beschreibung: "Finanzierende Bank der Elbufer Grundbesitz", vorlage: "BANK", mitglieder: [m.bank], gesellschaften: ["G3"] },
  ];
  for (const g of gruppen) {
    const r = { ...VORLAGE_RECHTE[g.vorlage], ...g.rechte };
    const gruppe = await db.benutzergruppe.create({
      data: {
        mandantId,
        name: g.name,
        beschreibung: g.beschreibung,
        vorlage: g.vorlage,
        alleDaten: r.alleDaten,
        bereiche: r.bereiche,
        reiterAus: r.reiterAus,
        hausverwaltungsdetails: r.hausverwaltungsdetails,
        dokumenttypen: r.dokumenttypen ?? undefined,
      },
    });
    await db.gruppenmitglied.createMany({ data: g.mitglieder.map((mitgliedschaftId) => ({ mandantId, gruppeId: gruppe.id, mitgliedschaftId })) });
    for (const s of g.gesellschaften ?? []) await db.datenfreigabe.create({ data: { mandantId, gruppeId: gruppe.id, gesellschaftId: gesellschaft(s) } });
  }

  // Sonderfreigabe für einen Einzelbenutzer: zusätzlich Jahresabschlüsse lesen und die Rheinblick sehen.
  await db.einzelrecht.create({ data: { mandantId, mitgliedschaftId: m.partner, bereiche: { dokumente: "lesen" }, dokumenttypen: ["Jahresabschluss"] } });
  await db.datenfreigabe.create({ data: { mandantId, mitgliedschaftId: m.partner, gesellschaftId: gesellschaft("G2") } });
}
