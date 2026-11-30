/**
 * Berichte, Rechtegruppen und Archiv im Demo-Mandanten „CR Demo Immobilien GmbH“ (Carl, 30.11.2026):
 * Quartalsberichte werden mit derselben Rechnung wie in der App erstellt (eingefroren), einer davon
 * ist nach dem 4-Augen-Prinzip freigegeben. Rechtegruppen aus den Vorlagen, zwei Dokumente im Archiv.
 * Läuft im Seed (Bedingung „react-server“), nur für den CR-Mandanten.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import type { Kontext } from "../../src/lib/auth/kontext";
import { ladeRechte } from "../../src/lib/auth/lade-rechte";
import { VORLAGE_RECHTE } from "../../src/lib/auth/rechte";
import { ausblendenAus, mandantDb } from "../../src/lib/db/mandant";
import { baueQuartalsbericht } from "../../src/lib/daten/quartalsbericht";
import { texte } from "../../src/i18n";
import { baueArchiv } from "./archiv";

export async function baueCrBerichte(db: PrismaClient, mandantId: string, admin: { id: string; name: string; email: string }) {
  const mitgliedschaft = await db.mitgliedschaft.findFirstOrThrow({ where: { mandantId, benutzerId: admin.id }, select: { id: true } });

  // Rechtegruppen aus den Vorlagen (ohne weitere Benutzer; zum Zeigen der Rechteverwaltung)
  const gruppen = [
    { name: "Geschäftsführung", beschreibung: "Volle Rechte (Demo)", vorlage: "ADMIN" as const, mitglieder: [mitgliedschaft.id] },
    { name: "Asset-Management-Team", beschreibung: "Alle Daten, alle Bereiche außer Benutzer und Rechte (Demo)", vorlage: "MITARBEITER" as const, mitglieder: [] },
    { name: "Hausverwaltungen", beschreibung: "Nur Mieterlisten hochladen, nur zugewiesene Häuser (Demo)", vorlage: "HAUSVERWALTUNG" as const, mitglieder: [] },
    { name: "Investoren", beschreibung: "Alles lesen für die zugewiesenen Gesellschaften (Demo)", vorlage: "INVESTOR" as const, mitglieder: [] },
    { name: "Finanzierende Banken", beschreibung: "Kennzahlen und Kredite der finanzierten Gesellschaften (Demo)", vorlage: "BANK" as const, mitglieder: [] },
  ];
  for (const g of gruppen) {
    const r = VORLAGE_RECHTE[g.vorlage];
    const gruppe = await db.benutzergruppe.create({
      data: { mandantId, name: g.name, beschreibung: g.beschreibung, vorlage: g.vorlage, alleDaten: r.alleDaten, bereiche: r.bereiche, reiterAus: r.reiterAus, hausverwaltungsdetails: r.hausverwaltungsdetails, dokumenttypen: r.dokumenttypen ?? undefined },
    });
    if (g.mitglieder.length) await db.gruppenmitglied.createMany({ data: g.mitglieder.map((m) => ({ mandantId, gruppeId: gruppe.id, mitgliedschaftId: m })) });
  }

  await baueAusschnittGruppen(db, mandantId);

  await baueArchiv(db, mandantId, admin.name);

  // Quartalsberichte mit der Rechnung der App (Kontext wie bei einer Anmeldung als CR Admin)
  const mandant = await db.mandant.findUniqueOrThrow({ where: { id: mandantId }, select: { id: true, name: true, waehrung: true, sprache: true } });
  const { rechte, freigaben, umfang } = await ladeRechte(mandantId, mitgliedschaft.id, "ADMIN");
  const kontext: Kontext = {
    benutzer: admin,
    mandant,
    rolle: "ADMIN",
    mitgliedschaftId: mitgliedschaft.id,
    rechte,
    umfang: { freigaben, ...umfang },
      bereich: null,
    ansichtAls: null,
    mandanten: [{ id: mandantId, name: mandant.name, rolle: "ADMIN" }],
    db: mandantDb({ mandantId, benutzerId: admin.id, ausblenden: ausblendenAus(rechte) }),
  };
  const tq = texte(mandant.sprache).quartalsbericht;
  const erste = await db.gesellschaft.findFirst({ where: { mandantId }, orderBy: { name: "asc" }, select: { id: true } });
  const berichte: Array<{ gesellschaftId: string | null; jahr: number; quartal: 1 | 2 | 3 | 4; freigegeben: boolean; kommentar: string }> = [
    { gesellschaftId: null, jahr: 2026, quartal: 2, freigegeben: true, kommentar: "Vermietung stabil, Anschlussfinanzierungen 2027 in Vorbereitung (Demo)." },
    { gesellschaftId: null, jahr: 2026, quartal: 3, freigegeben: false, kommentar: "Entwurf: Kommentar zur Zinsbindung ergänzen (Demo)." },
    ...(erste ? [{ gesellschaftId: erste.id, jahr: 2026, quartal: 3 as const, freigegeben: false, kommentar: "Entwurf für den Investorenbrief (Demo)." }] : []),
  ];
  let n = 0;
  for (const b of berichte) {
    const inhalt = await baueQuartalsbericht(kontext, b.gesellschaftId, b.jahr, b.quartal, { portfolio: tq.portfolio });
    if (!inhalt) continue;
    await db.quartalsbericht.create({
      data: {
        mandantId,
        gesellschaftId: b.gesellschaftId,
        jahr: b.jahr,
        quartal: b.quartal,
        stichtag: new Date(`${inhalt.stichtag}T00:00:00Z`),
        inhalt: inhalt as never,
        kommentar: b.kommentar,
        erstelltVonId: admin.id,
        erstelltVonName: admin.name,
        ...(b.freigegeben ? { status: "FREIGEGEBEN" as const, freigegebenVonId: "demo-zweite-pruefung", freigegebenVonName: "Zweite Prüfung (Demo)", freigegebenAm: new Date("2026-07-20T10:00:00Z") } : {}),
      },
    });
    n++;
  }
  console.log(`CR Demo Berichte: ${n} Quartalsberichte, ${gruppen.length} Rechtegruppen.`);
}

/**
 * Zwei Gruppen zum Zeigen des Ausschnitts je Bereich, mit je einem Demo-Nutzer (falls angelegt):
 * - „Gutachter Nord“: sieht alle Häuser, Bewertungen aber nur für die Häuser der Hausverwaltung Nordhaus.
 * - „Süd Hausverwaltung“: Grundeinstellung „alle Häuser der Süd Hausverwaltung“ (folgt einem Wechsel).
 */
async function baueAusschnittGruppen(db: PrismaClient, mandantId: string) {
  const hv = async (anfang: string) => db.hausverwaltung.findFirst({ where: { mandantId, name: { startsWith: anfang } }, select: { id: true } });
  const mitglied = async (email: string) => db.mitgliedschaft.findFirst({ where: { mandantId, benutzer: { email } }, select: { id: true } });
  const [nord, sued] = [await hv("Hausverwaltung Nordhaus"), await hv("Süd Hausverwaltung")];
  if (!nord || !sued) return;

  const gutachter = await db.benutzergruppe.create({
    data: {
      mandantId,
      name: "Gutachter Nord",
      beschreibung: "Sieht alle Häuser, Bewertungen nur für die Häuser der Hausverwaltung Nordhaus (Demo)",
      alleDaten: true,
      bereiche: { uebersicht: "lesen", haeuser: "lesen", bewertung: "lesen", dokumente: "lesen", suche: "lesen" },
      reiterAus: [],
      hausverwaltungsdetails: false,
    },
  });
  await db.datenfreigabe.create({ data: { mandantId, gruppeId: gutachter.id, bereich: "bewertung", hausverwaltungId: nord.id } });

  const region = await db.benutzergruppe.create({
    data: {
      mandantId,
      name: "Süd Hausverwaltung (alle ihre Häuser)",
      beschreibung: "Häuser und Mieter lesen, Mieterlisten hochladen: für alle Häuser, die die Süd Hausverwaltung betreut (Demo)",
      vorlage: "HAUSVERWALTUNG",
      alleDaten: false,
      bereiche: { haeuser: "lesen", mieter: "lesen", import: "schreiben", suche: "lesen" },
      reiterAus: [],
      hausverwaltungsdetails: true,
    },
  });
  await db.datenfreigabe.create({ data: { mandantId, gruppeId: region.id, hausverwaltungId: sued.id } });

  for (const [email, gruppeId] of [["gutachter@cr-demo.local", gutachter.id], ["sued@cr-demo.local", region.id]] as const) {
    const m = await mitglied(email);
    if (m) await db.gruppenmitglied.create({ data: { mandantId, gruppeId, mitgliedschaftId: m.id } });
  }
}
