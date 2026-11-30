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
  await baueNotizen(db, mandantId, admin);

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

/**
 * Notizen zum Vorführen: an Gesellschaft, Haus, Kredit, Mieter, Dokument und an einzelnen Zahlen;
 * die meisten intern, drei für Gruppen freigegeben (Investoren, Gutachter Nord, Süd Hausverwaltung).
 */
async function baueNotizen(db: PrismaClient, mandantId: string, admin: { id: string; name: string }) {
  const gruppe = async (name: string) => (await db.benutzergruppe.findFirst({ where: { mandantId, name }, select: { id: true } }))?.id;
  const hausVon = async (hv: string) =>
    db.haus.findFirst({ where: { mandantId, verwaltungen: { some: { bis: null, hausverwaltung: { name: { startsWith: hv } } } } }, orderBy: { bezeichnung: "asc" }, select: { id: true, gesellschaftId: true } });
  const [nord, sued] = [await hausVon("Hausverwaltung Nordhaus"), await hausVon("Süd Hausverwaltung")];
  const kredit = await db.kredit.findFirst({ where: { mandantId, zinsbindungBis: { not: null } }, orderBy: { zinsbindungBis: "asc" }, select: { id: true, gesellschaftId: true } });
  const mv = await db.mietverhaeltnis.findFirst({ where: { mandantId, ende: null, rueckstand: { gt: 0 } }, orderBy: { rueckstand: "desc" }, select: { mieterId: true, einheit: { select: { hausId: true, haus: { select: { gesellschaftId: true } } } } } });
  const dok = await db.dokument.findFirst({ where: { mandantId, gesellschaftId: { not: null } }, orderBy: [{ bestaetigt: "asc" }, { erstelltAm: "desc" }], select: { id: true, gesellschaftId: true, hausId: true, kreditId: true } });
  const basis = { mandantId, erstelltVonId: admin.id, erstelltVonName: admin.name };
  const am = (t: string) => new Date(`${t}T09:30:00Z`);
  const datum = (t: string) => new Date(`${t}T00:00:00Z`);
  type Eintrag = { text: string; erstelltAm: Date; zahl?: string; faelligAm?: Date; erwaehntId?: string; gesellschaftId?: string | null; hausId?: string | null; kreditId?: string | null; mieterId?: string | null; dokumentId?: string | null; gruppe?: string };
  const liste: Eintrag[] = [];
  if (nord) {
    liste.push(
      { text: "Verkehrswert laut Gutachten liegt unter unserer Erwartung. Vor der nächsten Bankrunde Nachbewertung anfragen.", zahl: "verkehrswert", hausId: nord.id, gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-12"), faelligAm: datum("2026-12-18"), erwaehntId: admin.id },
      { text: "Für die Bewertung: Dach 2024 erneuert, Rechnungen liegen im Dokumentenordner.", zahl: "verkehrswert", hausId: nord.id, gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-20"), gruppe: "Gutachter Nord" },
      { text: "Leerstand im Erdgeschoss ist gewollt: Umbau zur Arztpraxis, Vermietung ab Frühjahr geplant.", zahl: "leerstand", hausId: nord.id, gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-10-28") },
      { text: "Begehung mit der Hausverwaltung am 14.11.: Treppenhaus in Ordnung, Kellerfenster undicht.", hausId: nord.id, gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-14") },
    );
    liste.push(
      { text: "Gesellschafterversammlung vorbereiten: Tagesordnung und Jahresabschluss versenden.", gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-05"), faelligAm: datum("2027-01-20") },
      { text: "Für Investoren: Die Ausschüttung für 2026 ist für das erste Quartal 2027 vorgesehen, abhängig vom Jahresabschluss.", gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-22"), gruppe: "Investoren" },
      { text: "LTV steigt wegen der neuen Bewertung. Mit der Bank vorab sprechen, bevor der Covenant-Test ansteht.", zahl: "ltv", gesellschaftId: nord.gesellschaftId, erstelltAm: am("2026-11-25") },
    );
  }
  if (sued) {
    liste.push(
      { text: "Bitte bis Mitte Dezember die aktuelle Mieterliste hochladen, die Oktober-Liste hatte zwei Lücken.", hausId: sued.id, gesellschaftId: sued.gesellschaftId, erstelltAm: am("2026-11-18"), faelligAm: datum("2026-12-15"), gruppe: "Süd Hausverwaltung (alle ihre Häuser)" },
      { text: "Intern: Verwaltervertrag läuft Ende 2027 aus, Konditionen rechtzeitig neu verhandeln.", hausId: sued.id, gesellschaftId: sued.gesellschaftId, erstelltAm: am("2026-11-08") },
    );
  }
  if (kredit) {
    liste.push(
      { text: "Bank hat mündlich eine Verlängerung zu 3,6 % in Aussicht gestellt. Schriftliches Angebot abwarten.", zahl: "zinssatz", kreditId: kredit.id, gesellschaftId: kredit.gesellschaftId, erstelltAm: am("2026-11-19"), faelligAm: datum("2026-12-08") },
      { text: "Restschuld stimmt mit der Bankbestätigung überein, geprüft.", zahl: "restschuld", kreditId: kredit.id, gesellschaftId: kredit.gesellschaftId, erstelltAm: am("2026-10-15") },
    );
  }
  if (mv) liste.push({ text: "Ratenzahlung vereinbart: 3 Raten ab Dezember, Hausverwaltung überwacht den Eingang.", zahl: "rueckstand", mieterId: mv.mieterId, hausId: mv.einheit.hausId, gesellschaftId: mv.einheit.haus.gesellschaftId, erstelltAm: am("2026-11-21") });
  if (dok) liste.push({ text: "Seite 3: Die Fläche weicht vom Mietvertrag ab, bitte bei der nächsten Prüfung klären.", dokumentId: dok.id, hausId: dok.hausId, kreditId: dok.kreditId, gesellschaftId: dok.gesellschaftId, erstelltAm: am("2026-11-10") });

  for (const { gruppe: name, ...n } of liste) {
    const gruppeId = name ? await gruppe(name) : undefined;
    const notiz = await db.notiz.create({ data: { ...basis, ...n, sichtbarkeit: gruppeId ? "GRUPPEN" : "INTERN" } });
    if (gruppeId) await db.notizGruppe.create({ data: { mandantId, notizId: notiz.id, gruppeId } });
  }
}
