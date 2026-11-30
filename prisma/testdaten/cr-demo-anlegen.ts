/**
 * Schreibt den Demo-Mandanten „CR Demo Immobilien GmbH“ (prisma/testdaten/cr-demo.ts) mit
 * Massen-Inserts und eigenen IDs in die Datenbank. Die übrigen Demo-Mandanten bleiben unberührt.
 * Anmeldung: admin@cr-demo.local oder admin@demo.local (Mandantenwechsel) mit dem SEED_PASSWORT aus der .env.
 */
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { dezimal } from "../../src/lib/geld";
import { CR_STICHTAG_MARKTWERT, erzeugeCrDemo } from "./cr-demo";
import { euribor, monatsanfang, monatsNummer } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const geld = (w: { toFixed(stellen: number): string }) => w.toFixed(2);
const prozent = (w: { toFixed(stellen: number): string }) => w.toFixed(6);

/** `weitereAdmins`: bestehende Benutzer (z. B. admin@demo.local), die per Mandantenwechsel ebenfalls Admin hier sind. */
export async function legeCrDemoAn(db: PrismaClient, passwortHash: string, weitereAdmins: string[] = []) {
  const d = erzeugeCrDemo();
  const mandant = await db.mandant.create({ data: { name: "CR Demo Immobilien GmbH", slug: "cr-demo" } });
  const mandantId = mandant.id;
  const admin = await db.benutzer.create({ data: { email: "admin@cr-demo.local", name: "CR Admin", passwortHash } });
  await db.mitgliedschaft.createMany({ data: [admin.id, ...weitereAdmins].map((benutzerId) => ({ mandantId, benutzerId, rolle: "ADMIN" as const })) });

  const id = <T extends { schluessel: string }>(liste: T[]) => new Map(liste.map((x) => [x.schluessel, randomUUID()]));
  const portfolio = id(d.portfolios);
  const gesellschaft = id(d.gesellschaften);
  const haus = id(d.haeuser);
  const kredit = id(d.kredite);
  const investor = id(d.investoren);

  await db.portfolio.createMany({
    data: d.portfolios.map((p) => ({ id: portfolio.get(p.schluessel)!, mandantId, name: p.name, beschreibung: p.beschreibung })),
  });
  await db.gesellschaft.createMany({
    data: d.gesellschaften.map((g) => ({
      id: gesellschaft.get(g.schluessel)!, mandantId, name: g.name, rechtsform: g.rechtsform, registernummer: g.registernummer,
      portfolioId: portfolio.get(g.portfolio)!,
    })),
  });
  await db.haus.createMany({
    data: d.haeuser.map((h) => ({
      id: haus.get(h.schluessel)!, mandantId, gesellschaftId: gesellschaft.get(h.gesellschaft)!, bezeichnung: h.bezeichnung,
      strasse: h.strasse, plz: h.plz, ort: h.ort, kaufpreis: geld(h.kaufpreis), kaufdatum: tag(h.kaufdatum),
    })),
  });
  // Marktwert = Verkehrswert mit Stichtag und Quelle (Ausgangswert)
  await db.verkehrswert.createMany({
    data: d.haeuser.map((h) => ({
      mandantId, hausId: haus.get(h.schluessel)!, wert: geld(h.marktwert), stichtag: tag(CR_STICHTAG_MARKTWERT),
      quelle: h.marktwertQuelle, notiz: "Demo-Daten",
    })),
  });

  const mieterIds = d.mieter.map(() => randomUUID());
  await db.mieter.createMany({ data: d.mieter.map((m, i) => ({ id: mieterIds[i], mandantId, name: m.name, istFirma: m.istFirma })) });
  const einheiten: Prisma.EinheitCreateManyInput[] = [];
  const vertraege: Prisma.MietverhaeltnisCreateManyInput[] = [];
  for (const h of d.haeuser) {
    for (const e of h.einheiten) {
      const einheitId = randomUUID();
      einheiten.push({
        id: einheitId, mandantId, hausId: haus.get(h.schluessel)!, bezeichnung: e.bezeichnung, art: e.art, flaeche: e.flaeche.toFixed(2),
        lage: e.lage, erwarteteMiete: e.erwarteteMiete ? geld(e.erwarteteMiete) : null,
      });
      for (const v of e.vertraege) {
        vertraege.push({
          mandantId, einheitId, mieterId: mieterIds[v.mieter], beginn: tag(v.beginn), ende: v.ende ? tag(v.ende) : null,
          sollMiete: geld(v.sollMiete), istMiete: geld(v.istMiete), letzteMieterhoehung: v.letzteMieterhoehung ? tag(v.letzteMieterhoehung) : null,
          rueckstand: geld(v.rueckstand), rueckstandStichtag: v.rueckstandStichtag ? tag(v.rueckstandStichtag) : null, notiz: v.notiz,
        });
      }
    }
  }
  await db.einheit.createMany({ data: einheiten });
  await db.mietverhaeltnis.createMany({ data: vertraege });

  await db.kredit.createMany({
    data: d.kredite.map((k) => ({
      id: kredit.get(k.schluessel)!, mandantId, gesellschaftId: gesellschaft.get(k.gesellschaft)!, bezeichnung: k.bezeichnung, bank: k.bank,
      kreditnummer: k.kreditnummer, iban: k.iban, ursprungsbetrag: geld(k.ursprungsbetrag), auszahlungsdatum: tag(k.auszahlungsdatum),
      zinsArt: k.zinsArt, sollzins: k.sollzins ? prozent(k.sollzins) : null, referenzzins: k.referenzzins, marge: k.marge ? prozent(k.marge) : null,
      zinsbindungBis: tag(k.zinsbindungBis), laufzeitBis: tag(k.laufzeitBis), zahlweise: "MONATLICH", tilgungsart: k.tilgungsart,
      anfaenglicheTilgung: prozent(k.anfaenglicheTilgung), ratenbetrag: geld(k.ratenbetrag),
    })),
  });
  await db.kreditHaus.createMany({
    data: d.kredite.flatMap((k) => k.haeuser.map((x) => ({
      mandantId, kreditId: kredit.get(k.schluessel)!, hausId: haus.get(x.haus)!, anteilProzent: prozent(x.anteilProzent),
    }))),
  });
  await db.kreditsaldo.createMany({
    data: d.kredite.flatMap((k) => k.salden.map((s) => ({
      mandantId, kreditId: kredit.get(k.schluessel)!, stichtag: tag(s.stichtag), art: "DARLEHEN" as const, betrag: geld(s.betrag),
      quelle: "BANKBESTAETIGUNG" as const, quelleText: s.quelleText, status: "BELEGT" as const,
    }))),
  });
  // Referenzzinsen für die variablen Kredite (Näherungswerte wie im Testportfolio)
  const referenzzinsen = [];
  for (let monat = monatsNummer("2018-01-01"); monat <= monatsNummer("2026-11-01"); monat++) {
    referenzzinsen.push({ mandantId, referenz: "3M-EURIBOR", stichtag: tag(monatsanfang(monat)), satz: prozent(euribor("3M-EURIBOR", monat)), quelle: "Testwert (Näherung)" });
  }
  await db.referenzzinssatz.createMany({ data: referenzzinsen });

  await db.investor.createMany({
    data: d.investoren.map((i) => ({ id: investor.get(i.schluessel)!, mandantId, name: i.name, art: i.art, ort: i.ort, land: "DE", notiz: "Demo-Daten" })),
  });
  const name = new Map(d.investoren.map((i) => [i.schluessel, i.name]));
  await db.gesellschafter.createMany({
    data: d.beteiligungen.map((b) => ({
      mandantId, gesellschaftId: gesellschaft.get(b.gesellschaft)!, investorId: investor.get(b.investor)!, name: name.get(b.investor)!,
      beteiligungProzent: prozent(b.prozent),
    })),
  });

  for (const hv of d.hausverwaltungen) {
    const hvId = randomUUID();
    await db.hausverwaltung.create({ data: { id: hvId, mandantId, name: hv.name, ansprechpartner: hv.ansprechpartner, notiz: "Demo-Daten" } });
    await db.hausverwaltungZuordnung.createMany({
      data: hv.haeuser.map((x) => ({ mandantId, hausId: haus.get(x.haus)!, hausverwaltungId: hvId, von: tag(x.von) })),
    });
  }

  const summe = (p: "P1" | "P2") => {
    const gs = new Set(d.gesellschaften.filter((g) => g.portfolio === p).map((g) => g.schluessel));
    return d.haeuser.filter((h) => gs.has(h.gesellschaft)).reduce((s, h) => s.plus(h.marktwert), dezimal(0));
  };
  const nachArt = (a: string) => einheiten.filter((e) => e.art === a).length;
  console.log(
    `CR Demo Immobilien GmbH: ${d.gesellschaften.length} Gesellschaften, ${d.haeuser.length} Häuser, ${einheiten.length} Einheiten ` +
      `(${nachArt("WOHNUNG")} Wohnen, ${nachArt("GEWERBE")} Gewerbe, ${nachArt("STELLPLATZ")} Stellplätze), ${vertraege.length} Mietverhältnisse, ` +
      `${d.kredite.length} Kredite, ${d.investoren.length} Investoren. Marktwert P1 ${summe("P1").toFixed(0)} €, P2 ${summe("P2").toFixed(0)} €. ` +
      `Anmeldung: admin@cr-demo.local oder admin@demo.local (Mandantenwechsel)`,
  );
}
