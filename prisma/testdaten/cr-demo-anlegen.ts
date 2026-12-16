/**
 * Schreibt den Demo-Mandanten „CR Demo Immobilien GmbH“ (Kern: cr-demo.ts, Historien: cr-demo-historie.ts)
 * mit Massen-Inserts und eigenen IDs in die Datenbank, dazu die Demo-PDFs des Datenraums im Dateispeicher.
 * Die übrigen Demo-Mandanten bleiben unberührt.
 * Anmeldung: admin@cr-demo.local oder admin@demo.local (Mandantenwechsel) mit dem SEED_PASSWORT aus der .env.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { speichere } from "../../src/lib/dateispeicher";
import { dezimal, type Decimal } from "../../src/lib/geld";
import { CR_HEUTE, erzeugeCrDemo, rundeAuf } from "./cr-demo";
import { erzeugeCrHistorie } from "./cr-demo-historie";
import { ergaenzeCrDemo } from "./cr-demo-ergaenzung";
import { ergaenzeCrKreditspiegel } from "./cr-demo-kreditspiegel";
import { baueCrBerichte } from "./cr-demo-berichte";
import { ergaenzeCrMinderungen } from "./cr-demo-minderungen";
import { ergaenzeCrLuecken } from "./cr-demo-luecken";
import { ergaenzeCrAuswertung } from "./cr-demo-auswertung";
import { ergaenzeCrHvKonten } from "./cr-demo-hvkonten";
import { ergaenzeCrDeckung } from "./cr-demo-deckung";
import { ergaenzeCrKonten } from "./cr-demo-konten";
import { ergaenzeCrVersicherungen } from "./cr-demo-versicherungen";
import { demoKaufnebenkosten, ergaenzeErtrag } from "./ertrag";
import { ergaenzeCrVerkaeufe } from "./cr-demo-verkaeufe";
import { demoPdf } from "./demo-pdf";
import { TEST_VORGABEN } from "./dokumente";
import { euribor, monatsanfang, monatsNummer } from "./hilfen";

export const CR_SLUG = "cr-demo";
export const CR_ADMIN_EMAIL = "admin@cr-demo.local";
export const CR_NAME = "CR Demo Immobilien GmbH";
/** Demo-Nutzer zum Zeigen der Rechteverwaltung: Rechte nur über ihre Gruppe (Grundrolle „Extern“). */
export const CR_DEMO_NUTZER = [
  { email: "gutachter@cr-demo.local", name: "Gabi Gutachterin" },
  { email: "sued@cr-demo.local", name: "Rita Obermaier (Süd Hausverwaltung)" },
] as const;

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const geld = (w: { toFixed(stellen: number): string }) => w.toFixed(2);
const prozent = (w: { toFixed(stellen: number): string }) => w.toFixed(6);
const geldOder = (w: Decimal | null) => (w === null ? null : geld(w));

/** createMany in Blöcken (große Tabellen wie Mieterlisten-Zeilen und Buchungen) */
async function inBloecken<T>(liste: T[], schreibe: (teil: T[]) => Promise<unknown>, groesse = 5000) {
  for (let i = 0; i < liste.length; i += groesse) await schreibe(liste.slice(i, i + groesse));
}

/** `weitereAdmins`: bestehende Benutzer (z. B. admin@demo.local), die per Mandantenwechsel ebenfalls Admin hier sind. */
export async function legeCrDemoAn(db: PrismaClient, passwortHash: string, weitereAdmins: string[] = []) {
  const mandant = await db.mandant.create({ data: { name: CR_NAME, slug: CR_SLUG, istDemo: true } });
  const mandantId = mandant.id;
  const admin = await db.benutzer.create({ data: { email: CR_ADMIN_EMAIL, name: "CR Admin", passwortHash } });
  await db.mitgliedschaft.createMany({ data: [admin.id, ...weitereAdmins].map((benutzerId) => ({ mandantId, benutzerId, rolle: "ADMIN" as const })) });
  // Zwei Demo-Nutzer mit eingeschränktem Ausschnitt (Gruppen dazu legt cr-demo-berichte.ts an)
  for (const n of CR_DEMO_NUTZER) {
    const b = await db.benutzer.create({ data: { email: n.email, name: n.name, passwortHash } });
    await db.mitgliedschaft.create({ data: { mandantId, benutzerId: b.id, rolle: "EXTERN" } });
  }
  await fuelleCrDemo(db, mandantId, { id: admin.id, name: "CR Admin", email: CR_ADMIN_EMAIL });
}

/**
 * Füllt einen bestehenden, leeren Mandanten mit den CR-Demo-Daten (Seed und „Demo zurücksetzen“).
 * `admin` muss Mitglied des Mandanten sein; er steht als Bearbeiter an den Demo-Dokumenten und -Berichten.
 */
export async function fuelleCrDemo(db: PrismaClient, mandantId: string, admin: { id: string; name: string; email: string }) {
  const start = Date.now();
  const d = erzeugeCrDemo();
  const h = erzeugeCrHistorie(d);

  const id = <T extends { schluessel: string }>(liste: T[]) => new Map(liste.map((x) => [x.schluessel, randomUUID()]));
  const portfolio = id(d.portfolios);
  const gesellschaft = id(d.gesellschaften);
  const haus = id(d.haeuser);
  const kredit = id(d.kredite);
  const investor = id(d.investoren);
  const einheit = id(d.haeuser.flatMap((x) => x.einheiten));
  const vertrag = id(d.haeuser.flatMap((x) => x.einheiten.flatMap((e) => e.vertraege)));

  await db.portfolio.createMany({
    data: d.portfolios.map((p) => ({ id: portfolio.get(p.schluessel)!, mandantId, name: p.name, beschreibung: p.beschreibung })),
  });
  await db.gesellschaft.createMany({
    data: d.gesellschaften.map((g) => ({
      id: gesellschaft.get(g.schluessel)!, mandantId, name: g.name, rechtsform: g.rechtsform, registernummer: g.registernummer,
      // Absender im Brief der Geschäftsführung (Jahresbericht Kompakt)
      vertretung: g.rechtsform.includes("KG") ? `${g.name.replace(/ GmbH & Co\. KG$/, "")} Verwaltungs-GmbH, Komplementärin` : `Geschäftsführung der ${g.name}`,
      portfolioId: portfolio.get(g.portfolio)!, notiz: g.notiz, mindestliquiditaet: geldOder(h.mindestliquiditaet.get(g.schluessel) ?? null),
    })),
  });
  const nebenkosten = demoKaufnebenkosten(d.haeuser);
  await db.haus.createMany({
    data: d.haeuser.map((x) => ({
      ...nebenkosten.get(x.bezeichnung),
      id: haus.get(x.schluessel)!, mandantId, gesellschaftId: gesellschaft.get(x.gesellschaft)!, bezeichnung: x.bezeichnung,
      strasse: x.strasse, plz: x.plz, ort: x.ort, kaufpreis: geld(x.kaufpreis), kaufdatum: tag(x.kaufdatum),
      notiz: x.neu ? "Demo: in den letzten 2 Jahren gekauft (kürzere Historie)" : null,
    })),
  });

  // Verkehrswerte mit Stichtag und Quelle; Gutachten verweisen auf ihren Verkehrswert
  const verkehrswerte: Prisma.VerkehrswertCreateManyInput[] = [];
  const gutachten: Prisma.GutachtenCreateManyInput[] = [];
  for (const b of h.bewertungen) {
    const vwId = randomUUID();
    verkehrswerte.push({ id: vwId, mandantId, hausId: haus.get(b.haus)!, wert: geld(b.wert), stichtag: tag(b.stichtag), quelle: b.quelle, notiz: "Demo-Daten" });
    const g = b.gutachten;
    if (!g) continue;
    gutachten.push({
      mandantId, hausId: haus.get(b.haus)!, stichtag: tag(b.stichtag), erstelltAm: tag(g.erstelltAm), gutachter: g.gutachter, anlass: g.anlass,
      verfahren: "ERTRAGSWERT", verkehrswert: geld(b.wert), verkehrswertId: vwId, rohertragJahr: geld(g.rohertragJahr),
      bewirtschaftungskosten: geld(g.bewirtschaftungskosten), reinertragJahr: geld(g.reinertragJahr), liegenschaftszins: prozent(g.liegenschaftszins),
      restnutzungsdauer: g.restnutzungsdauer, gesamtnutzungsdauer: g.gesamtnutzungsdauer, barwertfaktor: prozent(g.barwertfaktor),
      bodenwert: geld(g.bodenwert), gebaeudewert: geld(g.gebaeudewert), ertragswert: geld(g.ertragswert), baujahr: g.baujahr,
      wohnflaeche: geldOder(g.wohnflaeche), gewerbeflaeche: geldOder(g.gewerbeflaeche), grundstuecksflaeche: geld(g.grundstuecksflaeche),
      einheiten: g.einheiten, zustand: g.zustand, energieklasse: g.energieklasse, lage: g.lage, staerken: g.staerken, schwaechen: g.schwaechen,
      chancen: g.chancen, risiken: g.risiken, notiz: "Demo-Gutachten",
    });
  }
  await db.verkehrswert.createMany({ data: verkehrswerte });
  await db.gutachten.createMany({ data: gutachten });

  // Mieter, Einheiten, Mietverhältnisse
  const mieterIds = d.mieter.map(() => randomUUID());
  await inBloecken(d.mieter.map((m, i) => ({ id: mieterIds[i], mandantId, name: m.name, istFirma: m.istFirma })), (teil) => db.mieter.createMany({ data: teil }));
  const einheiten: Prisma.EinheitCreateManyInput[] = [];
  const vertraege: Prisma.MietverhaeltnisCreateManyInput[] = [];
  for (const x of d.haeuser) {
    for (const e of x.einheiten) {
      einheiten.push({
        id: einheit.get(e.schluessel)!, mandantId, hausId: haus.get(x.schluessel)!, bezeichnung: e.bezeichnung, art: e.art, flaeche: e.flaeche.toFixed(2),
        lage: e.lage, erwarteteMiete: geldOder(e.erwarteteMiete),
      });
      for (const v of e.vertraege) {
        vertraege.push({
          id: vertrag.get(v.schluessel)!, mandantId, einheitId: einheit.get(e.schluessel)!, mieterId: mieterIds[v.mieter], beginn: tag(v.beginn), ende: v.ende ? tag(v.ende) : null,
          sollMiete: geld(v.sollMiete), istMiete: geld(v.istMiete), letzteMieterhoehung: v.letzteMieterhoehung ? tag(v.letzteMieterhoehung) : null,
          rueckstand: geld(v.rueckstand), rueckstandStichtag: v.rueckstandStichtag ? tag(v.rueckstandStichtag) : null, notiz: v.notiz,
          // Kaution laut Mietvertrag: drei Nettokaltmieten (Wohnen, Gewerbe), Stellplätze ohne Kaution
          kaution: e.art === "STELLPLATZ" ? "0.00" : geld(rundeAuf(v.sollMiete.times(3), 10)),
        });
      }
    }
  }
  await db.einheit.createMany({ data: einheiten });
  await inBloecken(vertraege, (teil) => db.mietverhaeltnis.createMany({ data: teil }));

  // Kredite mit Häusern, Salden, Buchungen, Tilgungsplänen, Zinssicherungen und Covenants
  await db.kredit.createMany({
    data: d.kredite.map((k) => ({
      id: kredit.get(k.schluessel)!, mandantId, gesellschaftId: gesellschaft.get(k.gesellschaft)!, bezeichnung: k.bezeichnung, bank: k.bank,
      kreditnummer: k.kreditnummer, iban: k.iban, ursprungsbetrag: geld(k.ursprungsbetrag), auszahlungsdatum: tag(k.auszahlungsdatum),
      zinsArt: k.zinsArt, sollzins: k.sollzins ? prozent(k.sollzins) : null, referenzzins: k.referenzzins, marge: k.marge ? prozent(k.marge) : null,
      zinsbindungBis: k.zinsbindungBis ? tag(k.zinsbindungBis) : null, laufzeitBis: tag(k.laufzeitBis), zahlweise: "MONATLICH", tilgungsart: k.tilgungsart,
      anfaenglicheTilgung: prozent(k.anfaenglicheTilgung), ratenbetrag: geld(k.ratenbetrag), notiz: k.notiz,
      sondertilgungRecht: k.sondertilgung.recht, sondertilgungWert: k.sondertilgung.recht === "PROZENT" ? prozent(k.sondertilgung.prozent) : null,
    })),
  });
  await db.kreditHaus.createMany({
    data: d.kredite.flatMap((k) => k.haeuser.map((x) => ({ mandantId, kreditId: kredit.get(k.schluessel)!, hausId: haus.get(x.haus)!, anteilProzent: prozent(x.anteilProzent) }))),
  });
  await db.kreditsaldo.createMany({
    data: d.kredite.flatMap((k) => k.salden.map((s) => ({
      mandantId, kreditId: kredit.get(k.schluessel)!, stichtag: tag(s.stichtag), art: "DARLEHEN" as const, betrag: geld(s.betrag),
      quelle: "BANKBESTAETIGUNG" as const, quelleText: s.quelleText, status: "BELEGT" as const,
    }))),
  });
  const buchungen = d.kredite.flatMap((k) => k.buchungen.map((b) => ({
    mandantId, kreditId: kredit.get(k.schluessel)!, datum: tag(b.datum), art: b.art, betrag: geld(b.betrag), saldoNach: geld(b.saldoNach), notiz: "Kontoauszug (Demo)",
  })));
  await inBloecken(buchungen, (teil) => db.kreditbuchung.createMany({ data: teil }));
  const plaene: Prisma.TilgungsplanCreateManyInput[] = [];
  const planZeilen: Prisma.TilgungsplanZeileCreateManyInput[] = [];
  for (const k of d.kredite) {
    if (!k.tilgungsplan) continue;
    const planId = randomUUID();
    plaene.push({ id: planId, mandantId, kreditId: kredit.get(k.schluessel)!, version: 1, gueltigAb: tag(k.auszahlungsdatum), bezeichnung: "Tilgungsplan laut Darlehensvertrag (Demo)" });
    for (const z of k.tilgungsplan) {
      planZeilen.push({ mandantId, tilgungsplanId: planId, faelligAm: tag(z.faelligAm), zins: geld(z.zins), tilgung: geld(z.tilgung), rate: geld(z.rate), restschuld: geld(z.restschuld) });
    }
  }
  await db.tilgungsplan.createMany({ data: plaene });
  await inBloecken(planZeilen, (teil) => db.tilgungsplanZeile.createMany({ data: teil }));
  await db.zinssicherung.createMany({
    data: d.kredite.filter((k) => k.zinssicherung).map((k) => ({
      mandantId, kreditId: kredit.get(k.schluessel)!, art: "CAP" as const, satz: prozent(k.zinssicherung!.satz), nominal: geld(k.zinssicherung!.nominal),
      beginn: tag(k.zinssicherung!.beginn), ende: tag(k.zinssicherung!.ende), bank: k.bank, praemie: geld(k.zinssicherung!.praemie), quelle: "Cap-Vertrag (Demo)",
    })),
  });
  await db.covenant.createMany({
    data: d.kredite.flatMap((k) => k.covenants.map((c) => ({
      mandantId, kreditId: kredit.get(k.schluessel)!, kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: prozent(c.schwellenwert), folge: c.folge,
      pruefrhythmus: "jährlich zum 31.12.", ersterTest: tag(`${Number(k.auszahlungsdatum.slice(0, 4))}-12-31`), testIntervallMonate: 12, beschreibung: c.beschreibung,
    }))),
  });
  // Referenzzinsen für die variablen Kredite (Näherungswerte wie im Testportfolio)
  const referenzzinsen = [];
  for (let monat = monatsNummer("2015-01-01"); monat <= monatsNummer(CR_HEUTE); monat++) {
    referenzzinsen.push({ mandantId, referenz: "3M-EURIBOR", stichtag: tag(monatsanfang(monat)), satz: prozent(euribor("3M-EURIBOR", monat)), quelle: "Testwert (Näherung)" });
  }
  await db.referenzzinssatz.createMany({ data: referenzzinsen });

  // Investoren, Gesellschafter, Kapitalbewegungen
  await db.investor.createMany({
    data: d.investoren.map((i) => ({ id: investor.get(i.schluessel)!, mandantId, name: i.name, art: i.art, ort: i.ort, land: "DE", notiz: "Demo-Daten (frei erfunden)" })),
  });
  const name = new Map(d.investoren.map((i) => [i.schluessel, i.name]));
  const gesellschafterIds = d.beteiligungen.map(() => randomUUID());
  await db.gesellschafter.createMany({
    data: d.beteiligungen.map((b, i) => ({
      id: gesellschafterIds[i], mandantId, gesellschaftId: gesellschaft.get(b.gesellschaft)!, investorId: investor.get(b.investor)!, name: name.get(b.investor)!,
      beteiligungProzent: prozent(b.prozent),
      // Gewinnverteilung laut Gesellschaftsvertrag nach Kapitalanteilen (Demo)
      gewinnanteilProzent: prozent(b.prozent),
    })),
  });
  await db.kapitalbewegung.createMany({
    data: h.kapitalbewegungen.map((k) => ({ mandantId, gesellschafterId: gesellschafterIds[k.beteiligung], art: k.art, datum: tag(k.datum), betrag: geld(k.betrag), quelle: k.quelle })),
  });

  for (const hv of d.hausverwaltungen) {
    const hvId = randomUUID();
    // fiktive Adresse unter .example (nicht zustellbar); lokal landen Mails ohnehin im Test-Postfach (Mailpit)
    const kennung = hv.name.replace(" (Demo)", "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    await db.hausverwaltung.create({ data: { id: hvId, mandantId, name: hv.name, ansprechpartner: hv.ansprechpartner, email: `verwaltung@${kennung}.example`, telefon: "040 000000-0 (Demo)", notiz: "Demo-Daten" } });
    await db.hausverwaltungZuordnung.createMany({
      data: hv.haeuser.map((x) => ({ mandantId, hausId: haus.get(x.haus)!, hausverwaltungId: hvId, von: tag(x.von) })),
    });
  }

  // Monatliche Mieterlisten
  const staende: Prisma.MieterstandCreateManyInput[] = [];
  const standZeilen: Prisma.MieterstandZeileCreateManyInput[] = [];
  for (const s of h.mieterstaende) {
    const standId = randomUUID();
    staende.push({ id: standId, mandantId, hausId: haus.get(s.haus)!, stichtag: tag(s.stichtag), art: "VOLLSTAENDIG", quelle: `Mieterliste ${s.stichtag.slice(5, 7)}/${s.stichtag.slice(0, 4)} der Hausverwaltung (Demo)` });
    for (const z of s.zeilen) {
      standZeilen.push({
        mandantId, standId, einheitId: einheit.get(z.einheit)!, einheit: z.bezeichnung, art: z.art, flaeche: geldOder(z.flaeche), leer: z.leer, mieter: z.mieter,
        beginn: z.beginn ? tag(z.beginn) : null, ende: z.ende ? tag(z.ende) : null, sollMiete: geldOder(z.sollMiete), istMiete: geldOder(z.istMiete),
        nebenkosten: geldOder(z.nebenkosten), erwarteteMiete: geldOder(z.erwarteteMiete), rueckstand: geldOder(z.rueckstand),
      });
    }
  }
  await inBloecken(staende, (teil) => db.mieterstand.createMany({ data: teil }));
  await inBloecken(standZeilen, (teil) => db.mieterstandZeile.createMany({ data: teil }));

  await db.investition.createMany({
    data: h.investitionen.map((i) => ({
      mandantId, hausId: haus.get(i.haus)!, einheitId: i.einheit ? einheit.get(i.einheit)! : null, datum: tag(i.datum), betrag: geld(i.betrag), kategorie: i.kategorie, beschreibung: i.beschreibung,
    })),
  });
  await db.bankkontostand.createMany({
    data: h.kontostaende.map((k) => ({ mandantId, gesellschaftId: gesellschaft.get(k.gesellschaft)!, konto: k.konto, stichtag: tag(k.stichtag), betrag: geld(k.betrag), quelle: k.quelle })),
  });
  await db.planposition.createMany({
    data: h.planpositionen.map((p) => ({ mandantId, gesellschaftId: gesellschaft.get(p.gesellschaft)!, art: p.art, monat: tag(p.monat), betrag: geld(p.betrag), bezeichnung: p.bezeichnung, quelle: p.quelle })),
  });
  await db.geschaeftsjahr.createMany({
    data: h.geschaeftsjahre.map((j) => ({
      mandantId, gesellschaftId: gesellschaft.get(j.gesellschaft)!, jahr: j.jahr, beginn: tag(j.beginn), ende: tag(`${j.jahr}-12-31`),
      quelle: "JAHRESABSCHLUSS" as const, quelleText: j.quelleText, status: j.status,
      ...Object.fromEntries(Object.entries(j.werte).map(([k, w]) => [k, geldOder(w)])),
    })),
  });

  // Datenraum: Demo-PDFs mit Textebene, Checkliste mit Nachweisen
  const vorgabe = new Map(TEST_VORGABEN.map((v) => [v.schluessel, randomUUID()]));
  await db.dokumentvorgabe.createMany({
    data: TEST_VORGABEN.map((v) => ({
      id: vorgabe.get(v.schluessel)!, mandantId, name: v.name, beschreibung: v.beschreibung, bezug: v.bezug, gueltigMonate: v.gueltigMonate, automatik: v.automatik, reihenfolge: v.reihenfolge,
    })),
  });
  const dokumente: Prisma.DokumentCreateManyInput[] = [];
  const seiten: Prisma.DokumentSeiteCreateManyInput[] = [];
  // Absender je Dokument, damit Listen und Filter „Absender“ in der Demo gefüllt sind
  const bankVon = new Map(d.kredite.map((k) => [k.schluessel, k.bank]));
  const absender = (x: (typeof h.dokumente)[number]): { absenderArt: Prisma.DokumentCreateManyInput["absenderArt"]; absenderName: string | null } => {
    const k = x.kategorie;
    if (x.kredit) return { absenderArt: "BANK", absenderName: bankVon.get(x.kredit) ?? null };
    if (k === "Verkehrswertgutachten") return { absenderArt: "GUTACHTER", absenderName: "Sachverständigenbüro Demo" };
    if (k === "Jahresabschluss") return { absenderArt: "STEUERBERATER", absenderName: "Steuerberatung Demo" };
    if (["Gesellschaftsvertrag", "Kaufvertrag", "Grundschuldbestellung"].includes(k)) return { absenderArt: "NOTAR", absenderName: "Notariat Demo" };
    if (["Handelsregisterauszug", "Grundbuchauszug", "Baulastenauskunft"].includes(k)) return { absenderArt: "BEHOERDE", absenderName: k === "Handelsregisterauszug" ? "Amtsgericht (Demo)" : k === "Grundbuchauszug" ? "Grundbuchamt (Demo)" : "Bauaufsichtsamt (Demo)" };
    if (k === "Nachweis Gebäudeversicherung") return { absenderArt: "VERSICHERUNG", absenderName: "Gebäudeversicherung Demo" };
    if (k === "Gesellschafterliste") return { absenderArt: "GESELLSCHAFTER", absenderName: null };
    if (k === "Mieterliste" || k === "Mietvertrag") return { absenderArt: "HAUSVERWALTUNG", absenderName: null };
    return { absenderArt: "SONSTIGE", absenderName: k === "Energieausweis" ? "Energieberatung Demo" : "Handwerksbetrieb Demo" };
  };
  for (const x of h.dokumente) {
    const pdf = await demoPdf(x.titel, x.zeilen);
    const speicherPfad = await speichere(mandantId, "dokumente", "pdf", pdf.bytes);
    const dokumentId = randomUUID();
    dokumente.push({
      id: dokumentId, mandantId, titel: x.titel, kategorie: x.kategorie, jahr: x.jahr, dokumentDatum: tag(x.dokumentDatum), speicherPfad, dateiname: x.dateiname,
      mimeType: "application/pdf", groesseBytes: pdf.bytes.length, pruefsumme: createHash("sha256").update(pdf.bytes).digest("hex"), bestaetigt: true,
      textQuelle: "PDF_TEXT", seitenAnzahl: pdf.seiten.length, hochgeladenVonId: admin.id,
      gesellschaftId: x.gesellschaft ? gesellschaft.get(x.gesellschaft)! : null, hausId: x.haus ? haus.get(x.haus)! : null,
      kreditId: x.kredit ? kredit.get(x.kredit)! : null, mietverhaeltnisId: x.vertrag ? vertrag.get(x.vertrag)! : null,
      ...absender(x),
    });
    pdf.seiten.forEach((text, i) => seiten.push({ mandantId, dokumentId, nummer: i + 1, text }));
  }
  await inBloecken(dokumente, (teil) => db.dokument.createMany({ data: teil }), 1000);
  await inBloecken(seiten, (teil) => db.dokumentSeite.createMany({ data: teil }), 2000);
  await db.dokumentnachweis.createMany({
    data: h.nachweise.map((n) => ({
      mandantId, vorgabeId: vorgabe.get(n.vorgabe)!, gesellschaftId: n.gesellschaft ? gesellschaft.get(n.gesellschaft)! : null,
      hausId: n.haus ? haus.get(n.haus)! : null, kreditId: n.kredit ? kredit.get(n.kredit)! : null, vorhanden: n.vorhanden, nichtErforderlich: n.nichtErforderlich,
      dokumentDatum: n.dokumentDatum ? tag(n.dokumentDatum) : null, ablageort: n.vorhanden ? "Datenraum (Demo)" : null, notiz: n.notiz,
    })),
  });

  // Kreditspiegel und Zinsanpassungen: Abweichungen, fehlende Buchung, Sondertilgung, variable Konditionen
  await ergaenzeCrKreditspiegel(db, mandantId);
  await ergaenzeCrDemo(db, mandantId, d, h, { id: admin.id, name: admin.name });
  await baueCrBerichte(db, mandantId, admin);
  await ergaenzeCrAuswertung(db, mandantId, { id: admin.id, email: admin.email });
  await ergaenzeCrMinderungen(db, mandantId, { id: admin.id, name: admin.name });
  // Mietänderungs-Entscheidungen, HV-Berichte der letzten zwölf Monate, Budgets 2023/2024
  await ergaenzeCrLuecken(db, mandantId, d, vertrag, { id: admin.id, name: admin.name });
  // HV-Konten, Überweisungen der Hausverwaltungen, Leerstandsmeldungen, HV-Berichte
  await ergaenzeCrHvKonten(db, mandantId, { id: admin.id, name: admin.name });
  // Mindestbestand je HV-Konto (Deckung Zins & Tilgung)
  await ergaenzeCrDeckung(db, mandantId);
  // Gesellschaftskonten: Bewegungen und Kontostände je Monatsende über 24 Monate
  await ergaenzeCrKonten(db, mandantId, { name: admin.name });
  // Versicherungen: Policen je Haus, Haftpflicht je Gesellschaft, Sicherungsscheine, Auflagen der Kredite
  await ergaenzeCrVersicherungen(db, mandantId, { id: admin.id, name: admin.name });
  // NOI, NIY, WALT: Bewirtschaftungskosten, Kaufnebenkosten, gestaffelte Gewerbe-Mietenden
  const ertrag = await ergaenzeErtrag(db, mandantId, CR_HEUTE);
  console.log(`CR Demo Ertrag: Bewirtschaftungskosten für ${ertrag.kosten} Häuser, Kaufnebenkosten für ${nebenkosten.size}, ${ertrag.befristet} befristete Gewerbemietverträge.`);
  // Verkaufte Häuser (zuletzt, damit frühere Schritte dieselben Häuser wählen wie bisher)
  const verkauft = await ergaenzeCrVerkaeufe(db, mandantId);
  console.log(`CR Demo Verkäufe: ${verkauft} verkaufte Häuser.`);

  const summe = (p: "P1" | "P2") => d.haeuser.filter((x) => x.portfolio === p).reduce((s, x) => s.plus(x.marktwert), dezimal(0));
  const nachArt = (a: string) => einheiten.filter((e) => e.art === a).length;
  console.log(
    `CR Demo Immobilien GmbH: ${d.gesellschaften.length} Gesellschaften, ${d.haeuser.length} Häuser, ${einheiten.length} Einheiten ` +
      `(${nachArt("WOHNUNG")} Wohnen, ${nachArt("GEWERBE")} Gewerbe, ${nachArt("STELLPLATZ")} Stellplätze), ${vertraege.length} Mietverhältnisse, ` +
      `${d.kredite.length} Kredite (${buchungen.length} Buchungen), ${d.investoren.length} Investoren, ${staende.length} Mieterlisten (${standZeilen.length} Zeilen), ` +
      `${dokumente.length} Dokumente. Marktwert P1 ${summe("P1").toFixed(0)} €, P2 ${summe("P2").toFixed(0)} €. ` +
      `Dauer ${Math.round((Date.now() - start) / 1000)} s. Anmeldung: ${CR_ADMIN_EMAIL} oder admin@demo.local (Mandantenwechsel)`,
  );
}
