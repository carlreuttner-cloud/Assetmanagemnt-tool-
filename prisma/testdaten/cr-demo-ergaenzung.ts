/**
 * Ergänzungen für den Demo-Mandanten „CR Demo Immobilien GmbH“, damit jede Ansicht beim Vorführen
 * plausible Zahlen zeigt (Carl, 30.11.2026): Marktdaten je Stadt („Demo-Marktbericht“), Vergleichsflächen
 * je Haus, Sicherheiten, Bankangebote, Kapitalabrufe, Budgets (Plan/Ist und je Haus), Maßnahmen,
 * Energie, Instandhaltung, Indexmieten, Serienbrief-Vorlagen, Aufgaben, Gebühren und Waterfall,
 * DCF-, Exit- und Szenario-Rechnungen, Investoren-Kontakte und Posteingang.
 *
 * Alles frei erfunden und als „Demo“ gekennzeichnet. Gespeichert werden nur Ausgangsdaten; Kennzahlen
 * rechnet die App. Reproduzierbar: jeder Teil hat seinen eigenen Zufalls-Startwert.
 * Lücken bleiben nur bei den bewusst gewählten Häusern (`CrLuecke`, ca. 7 % der Häuser).
 */
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { GUV_POSTEN } from "../../src/lib/finanzen";
import { aufCent, dezimal, type Decimal } from "../../src/lib/geld";
import { aufteilen } from "../../src/lib/kapitalabruf";
import { zeilenwerte, type PlanWerte } from "../../src/lib/plan-ist";
import { alsJson, basisParameter } from "../../src/lib/szenario";
import { CR_HEUTE, rundeAuf, type CrDemo } from "./cr-demo";
import type { CrHistorie } from "./cr-demo-historie";
import { testreihe } from "./indexmieten";
import { zufall } from "./hilfen";
import { baueSerienbriefe } from "./serienbriefe";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const geld = (w: Decimal) => w.toFixed(2);
const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((s, x) => s.plus(x), NULL);
const DEMO = "Demo-Daten (fiktiv)";

/** Bodenrichtwerte (€/m²) je Stadt, frei erfunden in plausibler Größenordnung */
const BODENRICHTWERT: Record<string, number> = {
  München: 3400, Hamburg: 1950, Berlin: 1650, "Frankfurt am Main": 2150, Köln: 1400, Düsseldorf: 1500, Stuttgart: 1850, Leipzig: 620,
  Hannover: 780, Nürnberg: 980, Dresden: 640, Bremen: 560, Bonn: 900, Münster: 880, Karlsruhe: 940, Mannheim: 820, Augsburg: 1050,
  "Freiburg im Breisgau": 1300, Potsdam: 920, Kiel: 520, Erfurt: 430, Regensburg: 1150, Wiesbaden: 1100, Mainz: 1120, Braunschweig: 560, Darmstadt: 1080,
};
const GROSS = new Set(["Berlin", "Hamburg", "München", "Frankfurt am Main", "Köln", "Düsseldorf", "Stuttgart", "Leipzig"]);
const VERGLEICH_STRASSEN = ["Ahornring", "Birkenstraße", "Dahlienweg", "Erlenhof", "Fliederstraße", "Ginsterweg", "Holunderstraße", "Ilexweg", "Jasminstraße", "Lärchenring", "Magnolienweg", "Nelkenstraße"];

export async function ergaenzeCrDemo(db: PrismaClient, mandantId: string, d: CrDemo, h: CrHistorie, admin: { id: string; name: string }) {
  const haeuser = await db.haus.findMany({
    where: { mandantId },
    orderBy: { bezeichnung: "asc" },
    select: {
      id: true, bezeichnung: true, strasse: true, ort: true, gesellschaftId: true, kaufdatum: true, kaufpreis: true,
      gutachten: { orderBy: { stichtag: "desc" }, take: 1, select: { energieklasse: true, baujahr: true } },
      verkehrswerte: { orderBy: { stichtag: "desc" }, take: 1, select: { wert: true } },
      einheiten: { select: { id: true, art: true, flaeche: true, mietverhaeltnisse: { where: { ende: null }, select: { id: true, sollMiete: true, beginn: true } } } },
    },
  });
  const crHaus = new Map(d.haeuser.map((x) => [x.bezeichnung, x]));
  const gesellschaften = await db.gesellschaft.findMany({
    where: { mandantId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, notiz: true, gesellschafter: { orderBy: { name: "asc" }, select: { id: true, name: true, beteiligungProzent: true } } },
  });
  const crGes = new Map(d.gesellschaften.map((g) => [g.name, g]));
  const kredite = await db.kredit.findMany({
    where: { mandantId },
    orderBy: { bezeichnung: "asc" },
    select: { id: true, bezeichnung: true, bank: true, ursprungsbetrag: true, zinsArt: true, zinsbindungBis: true, auszahlungsdatum: true, gesellschaftId: true, haeuser: { select: { hausId: true } } },
  });

  const jnkm = (x: (typeof haeuser)[number]) => summe(x.einheiten.flatMap((e) => e.mietverhaeltnisse.map((m) => dezimal(m.sollMiete)))).times(12);
  const flaeche = (x: (typeof haeuser)[number], art?: string) => summe(x.einheiten.filter((e) => (art ? e.art === art : e.art !== "STELLPLATZ")).map((e) => dezimal(e.flaeche)));

  // --- Marktdaten je Stadt („Demo-Marktbericht“) ----------------------------------------
  const orte = [...new Set(haeuser.map((x) => x.ort!))].sort();
  const marktWohnen = new Map<string, Decimal>();
  const marktdaten: Prisma.MarktdatumCreateManyInput[] = [];
  for (const ort of orte) {
    const z = zufall(`cr-markt-${ort}`);
    const hs = haeuser.filter((x) => x.ort === ort);
    const proM2 = (art: "WOHNUNG" | "GEWERBE") => {
      const vermietet = hs.flatMap((x) => x.einheiten.filter((e) => e.art === art && e.mietverhaeltnisse.length > 0));
      const fl = summe(vermietet.map((e) => dezimal(e.flaeche)));
      return fl.isZero() ? null : summe(vermietet.flatMap((e) => e.mietverhaeltnisse.map((m) => dezimal(m.sollMiete)))).dividedBy(fl);
    };
    const stellplaetze = hs.flatMap((x) => x.einheiten.filter((e) => e.art === "STELLPLATZ").flatMap((e) => e.mietverhaeltnisse.map((m) => dezimal(m.sollMiete))));
    const quelle = (was: string) => `Demo-Marktbericht ${ort} 2026, ${was} (fiktiv)`;
    const basis = { mandantId, ort, stichtag: tag("2026-06-30"), abgerufenAm: tag("2026-10-15"), erstelltVon: "Demo-Daten" };
    const zehntel = (w: Decimal) => w.toDecimalPlaces(1);
    const wohnenEigen = proM2("WOHNUNG");
    if (wohnenEigen) {
      // Markt liegt 6 bis 16 % über dem Bestand (Mietsteigerungspotenzial), Spanne ± 12 %
      const wert = zehntel(wohnenEigen.times(100 + z.ganz(6, 16)).dividedBy(100));
      marktWohnen.set(ort, wert);
      marktdaten.push({ ...basis, art: "MIETE_WOHNEN", wert: wert.toFixed(4), wertVon: zehntel(wert.times("0.88")).toFixed(4), wertBis: zehntel(wert.times("1.12")).toFixed(4), quelle: quelle("Wohnen Bestand, Nettokaltmiete €/m²") });
    }
    const gewerbeEigen = proM2("GEWERBE");
    const gewerbe = zehntel((gewerbeEigen ?? (wohnenEigen ?? dezimal(12)).times("1.2")).times(100 + z.ganz(3, 12)).dividedBy(100));
    marktdaten.push({ ...basis, art: "MIETE_GEWERBE", wert: gewerbe.toFixed(4), wertVon: zehntel(gewerbe.times("0.85")).toFixed(4), wertBis: zehntel(gewerbe.times("1.2")).toFixed(4), quelle: quelle("Einzelhandel und Büro im Erdgeschoss, Nettokaltmiete €/m²") });
    const spMin = stellplaetze.length ? stellplaetze.reduce((a, b) => (a.lessThan(b) ? a : b)) : dezimal(GROSS.has(ort) ? 90 : 50);
    const spMax = stellplaetze.length ? stellplaetze.reduce((a, b) => (a.greaterThan(b) ? a : b)) : dezimal(GROSS.has(ort) ? 150 : 90);
    const spMitte = rundeAuf(spMin.plus(spMax).dividedBy(2).times("1.05"), 5);
    marktdaten.push({ ...basis, art: "MIETE_STELLPLATZ", wert: spMitte.toFixed(4), wertVon: rundeAuf(spMin, 5).toFixed(4), wertBis: rundeAuf(spMax.times("1.1"), 5).toFixed(4), quelle: quelle("Tiefgaragen- und Außenstellplätze, € je Stellplatz und Monat") });
    // Kaufpreisfaktor nahe am eigenen Bestand (Verkehrswert ÷ Soll-JNKM)
    const wert = summe(hs.flatMap((x) => (x.verkehrswerte[0] ? [dezimal(x.verkehrswerte[0].wert)] : [])));
    const miete = summe(hs.filter((x) => x.verkehrswerte[0]).map(jnkm));
    const faktor = miete.isZero() ? dezimal(GROSS.has(ort) ? 26 : 21) : wert.dividedBy(miete).times(100 + z.ganz(-3, 5)).dividedBy(100).toDecimalPlaces(1);
    marktdaten.push({ ...basis, art: "KAUFPREISFAKTOR", wert: faktor.toFixed(4), wertVon: faktor.minus("2.5").toFixed(4), wertBis: faktor.plus("2.5").toFixed(4), quelle: quelle("Mehrfamilienhäuser, Kaufpreis ÷ Jahresnettokaltmiete") });
    marktdaten.push({ ...basis, art: "RENDITE", wert: dezimal(100).dividedBy(faktor).toDecimalPlaces(2).toFixed(4), quelle: quelle("Bruttoanfangsrendite Mehrfamilienhäuser in %") });
    const brw = dezimal(BODENRICHTWERT[ort] ?? 700);
    marktdaten.push({ ...basis, art: "BODENRICHTWERT", wert: brw.toFixed(4), wertVon: rundeAuf(brw.times("0.8"), 10).toFixed(4), wertBis: rundeAuf(brw.times("1.25"), 10).toFixed(4), stichtag: tag("2026-01-01"), quelle: `Demo-Bodenrichtwertauskunft ${ort}, Mischgebiet Wohnen (fiktiv)` });
    const leer = dezimal(GROSS.has(ort) ? z.ganz(8, 25) : z.ganz(18, 45)).dividedBy(10);
    marktdaten.push({ ...basis, art: "LEERSTAND", wert: leer.toFixed(4), quelle: quelle("marktaktiver Leerstand Geschosswohnungen in %") });
  }
  for (const [jahre, zins] of [[5, "3.35"], [10, "3.55"], [15, "3.80"]] as const) {
    marktdaten.push({ mandantId, art: "ZINS", zinsbindungJahre: jahre, wert: zins, stichtag: tag("2026-11-01"), quelle: `Demo-Konditionsübersicht gewerbliche Immobilienfinanzierung, ${jahre} Jahre Zinsbindung (fiktiv)`, erstelltVon: "Demo-Daten" });
  }
  marktdaten.push({ mandantId, art: "ZINS", wert: "3.90", stichtag: tag("2026-11-01"), quelle: "Demo-Konditionsübersicht: 3M-EURIBOR plus übliche Marge Bestandsfinanzierung (fiktiv)", erstelltVon: "Demo-Daten" });
  await db.marktdatum.createMany({ data: marktdaten });

  // --- Vergleichsflächen: 2 bis 3 je Haus ----------------------------------------------
  const vergleich: Prisma.VergleichsobjektCreateManyInput[] = [];
  for (const x of haeuser) {
    const z = zufall(`cr-vergleich-${x.bezeichnung}`);
    const markt = marktWohnen.get(x.ort!) ?? dezimal(12);
    const neu = (art: "WOHNUNG" | "GEWERBE" | "STELLPLATZ", fl: Decimal | null, miete: Decimal, quelle: string) =>
      vergleich.push({
        mandantId, hausId: x.id, art, bezeichnung: `${z.waehle(VERGLEICH_STRASSEN)} ${z.ganz(1, 90)}, ${x.ort} (fiktiv)`, flaeche: fl ? fl.toFixed(2) : null,
        mieteMonat: geld(aufCent(miete)), entfernungM: z.ganz(150, 1200), baujahr: z.chance(70) ? z.waehle([1905, 1928, 1958, 1964, 1972, 1995, 2004, 2012]) : null,
        datum: tag(`2026-${String(z.ganz(3, 10)).padStart(2, "0")}-${String(z.ganz(1, 28)).padStart(2, "0")}`), quelle, erstelltVon: "Demo-Daten",
        notiz: DEMO,
      });
    for (let i = 0; i < 2; i++) {
      const fl = dezimal(z.ganz(52, 98));
      neu("WOHNUNG", fl, fl.times(markt).times(z.ganz(94, 110)).dividedBy(100), i === 0 ? "Demo-Vermietungsangebot Immobilienportal (fiktiv)" : "Demo-Mietvertrag Vergleichsobjekt laut Gutachter (fiktiv)");
    }
    if (x.einheiten.some((e) => e.art === "GEWERBE")) {
      const fl = dezimal(z.ganz(70, 220));
      neu("GEWERBE", fl, fl.times(markt).times("1.25").times(z.ganz(92, 112)).dividedBy(100), "Demo-Gewerbeangebot Makler (fiktiv)");
    } else if (x.einheiten.some((e) => e.art === "STELLPLATZ")) {
      neu("STELLPLATZ", null, dezimal(GROSS.has(x.ort!) ? z.ganz(100, 170) : z.ganz(50, 95)), "Demo-Stellplatzangebot Kleinanzeigen (fiktiv)");
    }
  }
  await db.vergleichsobjekt.createMany({ data: vergleich });

  // --- Sicherheiten: Grundschulden (Rang, Betrag), Mietabtretungen, Bürgschaften ----------
  const rangJeHaus = new Map<string, number>();
  for (const k of [...kredite].sort((a, b) => (a.auszahlungsdatum?.getTime() ?? 0) - (b.auszahlungsdatum?.getTime() ?? 0))) {
    if (k.haeuser.length === 0) continue;
    const rang = Math.max(...k.haeuser.map((x) => (rangJeHaus.get(x.hausId) ?? 0) + 1));
    for (const x of k.haeuser) rangJeHaus.set(x.hausId, rang);
    const s = await db.sicherheit.create({
      data: {
        mandantId, art: "GRUNDSCHULD", glaeubiger: k.bank ?? "Bank (Demo)", betrag: geld(rundeAuf(dezimal(k.ursprungsbetrag).times("1.1"), 10_000)), rang,
        fundstelle: `Grundbuch Abt. III lfd. Nr. ${rang}${k.haeuser.length > 1 ? " (Gesamtgrundschuld)" : ""} (Demo)`, eingetragenAm: k.auszahlungsdatum,
        quelle: "GRUNDBUCHAUSZUG", stand: tag("2026-03-31"), notiz: "Grundschuld 110 % des Darlehens inkl. Nebenleistungen (Demo)",
      },
    });
    await db.sicherheitHaus.createMany({ data: k.haeuser.map((x) => ({ mandantId, sicherheitId: s.id, hausId: x.hausId })) });
    await db.sicherheitKredit.create({ data: { mandantId, sicherheitId: s.id, kreditId: k.id } });
  }
  const p1 = gesellschaften.filter((g) => crGes.get(g.name)?.portfolio === "P1").map((g) => g.id);
  for (const k of kredite.filter((x) => p1.includes(x.gesellschaftId))) {
    const s = await db.sicherheit.create({ data: { mandantId, art: "ABTRETUNG_MIETEN", glaeubiger: k.bank ?? "Bank (Demo)", quelle: "SICHERUNGSVERTRAG", stand: tag("2026-03-31"), notiz: "Stille Abtretung der Mietforderungen (Demo)" } });
    await db.sicherheitHaus.createMany({ data: k.haeuser.map((x) => ({ mandantId, sicherheitId: s.id, hausId: x.hausId })) });
    await db.sicherheitKredit.create({ data: { mandantId, sicherheitId: s.id, kreditId: k.id } });
  }
  for (const [i, g] of gesellschaften.filter((x) => crGes.get(x.name)?.problem).slice(0, 2).entries()) {
    const k = kredite.find((x) => x.gesellschaftId === g.id);
    if (!k) continue;
    const s = await db.sicherheit.create({
      data: {
        mandantId, art: "BUERGSCHAFT", glaeubiger: k.bank ?? "Bank (Demo)", betrag: i === 0 ? "500000" : "250000", sicherungsgeber: "CR GmbH (Demo)", gesellschaftId: g.id,
        quelle: "SICHERUNGSVERTRAG", stand: tag("2026-03-31"), gueltigBis: tag("2028-12-31"), notiz: "Selbstschuldnerische Bürgschaft der Gesellschafterin (Demo)",
      },
    });
    await db.sicherheitKredit.create({ data: { mandantId, sicherheitId: s.id, kreditId: k.id } });
  }

  // --- Bankangebote: Anschlussfinanzierung (Zinsbindung 2027) und Ablösung des variablen Kredits --
  const angebotFuer = async (gesName: string, angebote: Array<Record<string, unknown>>) => {
    const g = gesellschaften.find((x) => crGes.get(x.name)?.problem === gesName);
    const k = g && kredite.find((x) => x.gesellschaftId === g.id);
    if (!g || !k) return;
    const betrag = rundeAuf(dezimal(k.ursprungsbetrag).times("0.9"), 10_000);
    const gemeinsam = { mandantId, gesellschaftId: g.id, kreditId: k.id, status: "BESTAETIGT" as const, erstelltVonId: admin.id, bestaetigtVonId: admin.id, bestaetigtAm: new Date("2026-11-20T10:00:00Z"), betrag: geld(betrag) };
    for (const a of angebote) await db.bankangebot.create({ data: { ...gemeinsam, ...a, sicherheiten: `Erstrangige Grundschuld ${betrag.toFixed(0)} EUR (Demo)` } as never });
  };
  await angebotFuer("zinsbindung", [
    { bank: "Pfandbriefbank Elbtal AG (Demo)", bezeichnung: "Festzins 10 Jahre", angebotVom: tag("2026-11-04"), gueltigBis: tag("2026-12-31"), zinsArt: "FEST", sollzins: "3.62", zinsbindungMonate: 120, tilgungProzent: "2", auszahlungProzent: "100", bearbeitungsgebuehr: "6500", bereitstellungszins: "0.25", bereitstellungsfreiMonate: 6, sondertilgungProzent: "5", covenants: "LTV höchstens 65 %\nDSCR mindestens 1,20" },
    { bank: "Landesbank Südkreis (Demo)", bezeichnung: "Festzins 15 Jahre mit Disagio", angebotVom: tag("2026-11-08"), gueltigBis: tag("2027-01-15"), zinsArt: "FEST", sollzins: "3.48", zinsbindungMonate: 180, tilgungProzent: "1.5", auszahlungProzent: "98.5", bearbeitungsgebuehr: "0", sondertilgungProzent: "0", covenants: "LTV höchstens 60 %" },
    { bank: "Nordbank Hamburg AG (Demo)", bezeichnung: "Prolongation variabel 3M-EURIBOR", angebotVom: tag("2026-11-10"), zinsArt: "VARIABEL", referenzzins: "3M-EURIBOR", marge: "1.95", laufzeitMonate: 60, tilgungProzent: "2", auszahlungProzent: "100", bearbeitungsgebuehr: "2500", sondertilgungProzent: "10", covenants: "DSCR mindestens 1,25\nICR mindestens 2,0" },
  ]);
  await angebotFuer("zinsrisiko", [
    { bank: "Sparkasse Talgrund (Demo)", bezeichnung: "Umschuldung Festzins 10 Jahre", angebotVom: tag("2026-10-28"), gueltigBis: tag("2026-12-15"), zinsArt: "FEST", sollzins: "3.71", zinsbindungMonate: 120, tilgungProzent: "2", auszahlungProzent: "100", bearbeitungsgebuehr: "3000", sondertilgungProzent: "5", covenants: "DSCR mindestens 1,15" },
    { bank: "Volksbank Mittelfeld eG (Demo)", bezeichnung: "Zins-Swap 5 Jahre auf bestehenden Kredit", angebotVom: tag("2026-11-12"), gueltigBis: tag("2026-11-30"), zinsArt: "FEST", sollzins: "3.58", zinsbindungMonate: 60, tilgungProzent: "1", auszahlungProzent: "100", bearbeitungsgebuehr: "1800", sondertilgungProzent: "0", covenants: "ICR mindestens 1,8" },
  ]);

  // --- Kapitalabrufe: ein vollständig, einer teilweise eingezahlt, einer geplant -------------
  const abrufe: Array<{ problem: string | null; idx: number; bezeichnung: string; abrufAm: string; faelligAm: string; gesamt: string; bezahlt: "alle" | "teil" | "keiner" }> = [
    { problem: null, idx: 3, bezeichnung: "Abruf Modernisierung Bäder 2025 (Demo)", abrufAm: "2025-03-01", faelligAm: "2025-03-31", gesamt: "180000", bezahlt: "alle" },
    { problem: "rueckstand", idx: 0, bezeichnung: "Abruf Liquiditätsreserve 2026 (Demo)", abrufAm: "2026-10-01", faelligAm: "2026-10-31", gesamt: "120000", bezahlt: "teil" },
    { problem: "liquiditaet", idx: 0, bezeichnung: "Abruf Dachsanierung Februar 2027 (geplant, Demo)", abrufAm: "2026-12-15", faelligAm: "2027-01-31", gesamt: "300000", bezahlt: "keiner" },
  ];
  for (const a of abrufe) {
    const kandidaten = gesellschaften.filter((g) => (a.problem ? crGes.get(g.name)?.problem === a.problem : !crGes.get(g.name)?.problem && g.gesellschafter.length >= 3));
    const g = kandidaten[a.idx] ?? kandidaten[0];
    if (!g) continue;
    const teile = aufteilen(dezimal(a.gesamt), g.gesellschafter.map((x) => ({ id: x.id, name: x.name, beteiligungProzent: x.beteiligungProzent === null ? null : dezimal(x.beteiligungProzent) })));
    if (!teile.ok) continue;
    const abruf = await db.kapitalabruf.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: a.bezeichnung, abrufAm: tag(a.abrufAm), faelligAm: tag(a.faelligAm), gesamtbetrag: a.gesamt, erstelltVon: "Demo-Daten", notiz: DEMO } });
    for (const [i, p] of teile.positionen.entries()) {
      const pos = await db.kapitalabrufPosition.create({ data: { mandantId, abrufId: abruf.id, gesellschafterId: p.gesellschafterId, anteilProzent: p.anteilProzent.toFixed(6), betrag: p.betrag.toFixed(2) } });
      const zahlt = a.bezahlt === "alle" || (a.bezahlt === "teil" && i % 2 === 0);
      if (!zahlt) continue;
      // teilweise: der erste Gesellschafter zahlt nur die Hälfte, weitere vollständig
      const betrag = a.bezahlt === "teil" && i === 0 ? aufCent(p.betrag.dividedBy(2)) : p.betrag;
      await db.kapitalbewegung.create({
        data: { mandantId, gesellschafterId: p.gesellschafterId, abrufPositionId: pos.id, art: "EINLAGE", datum: tag(a.bezahlt === "alle" ? "2025-03-25" : "2026-10-29"), betrag: geld(betrag), quelle: `Kapitalabruf „${a.bezeichnung}“, Kontoauszug (Demo)` },
      });
    }
  }

  // --- Plan/Ist: Budget 2025 (beschlossen) und 2026 (beschlossen) je Gesellschaft ---------------
  const jahresergebnis = (w: Record<string, string | null>) => {
    const z = zeilenwerte(Object.fromEntries(GUV_POSTEN.map((k) => [k, w[k] === null ? null : dezimal(w[k]!)])) as PlanWerte);
    return z.ebt === null || z.steuern === null ? null : z.ebt.minus(z.steuern).toFixed(2);
  };
  const ABWEICHUNGEN = [
    { posten: "materialaufwand", faktor: 0.86, text: "Instandhaltung höher als geplant: Strangsanierung nach Wasserschaden (Demo)." },
    { posten: "umsatzerloese", faktor: 1.04, text: "Mietausfall durch zwei Auszüge ohne direkte Neuvermietung (Demo)." },
    { posten: "sonstigeAufwendungen", faktor: 0.9, text: "Rechts- und Beratungskosten wegen Mieterstreit nicht geplant (Demo)." },
  ] as const;
  for (const [n, g] of gesellschaften.entries()) {
    const z = zufall(`cr-plan-${g.name}`);
    const jahre = await db.geschaeftsjahr.findMany({ where: { gesellschaftId: g.id, jahr: { in: [2024, 2025] } }, orderBy: { jahr: "asc" } });
    const basis2025 = jahre.find((j) => j.jahr === 2025) ?? null;
    const basis2024 = jahre.find((j) => j.jahr === 2024) ?? basis2025;
    if (!basis2025 || !basis2024) continue;
    const abweichung = n % 3 === 0 ? ABWEICHUNGEN[(n / 3) % ABWEICHUNGEN.length] : null;
    const plan = (b: typeof basis2025, faktoren: Partial<Record<string, number>>) =>
      Object.fromEntries(GUV_POSTEN.map((k) => [k, b[k] === null ? (k === "personalaufwand" ? "0.00" : null) : dezimal(b[k]!.toString()).times(faktoren[k] ?? 1 + z.ganz(-2, 2) / 100).dividedBy(1000).toDecimalPlaces(0).times(1000).toFixed(2)]));
    const w2025 = plan(basis2025, abweichung ? { [abweichung.posten]: abweichung.faktor } : {});
    const p2025 = await db.planjahr.create({
      data: { mandantId, gesellschaftId: g.id, jahr: 2025, status: "BESCHLOSSEN", beschlossenAm: tag("2024-12-12"), quelle: "Budget 2025, Gesellschafterbeschluss (Demo)", erstelltVon: "Demo-Daten", ...w2025, jahresergebnis: jahresergebnis(w2025) },
    });
    if (abweichung) await db.planerklaerung.create({ data: { mandantId, planjahrId: p2025.id, zeile: abweichung.posten, text: abweichung.text, erstelltVon: "Demo-Daten" } });
    // 2026: Fortschreibung des Ist 2025 (Mieten +2,5 %, Kosten +3 %)
    const w2026 = plan(basis2025, { umsatzerloese: 1.025, materialaufwand: 1.03, sonstigeAufwendungen: 1.03 });
    await db.planjahr.create({
      data: { mandantId, gesellschaftId: g.id, jahr: 2026, status: "BESCHLOSSEN", beschlossenAm: tag("2025-12-10"), quelle: "Budget 2026, Gesellschafterbeschluss (Demo)", erstelltVon: "Demo-Daten", ...w2026, jahresergebnis: jahresergebnis(w2026) },
    });
  }

  // --- Maßnahmen: abgeschlossene aus den Investitionen, geplante 2026/2027 ---------------------
  const investitionen = await db.investition.findMany({ where: { mandantId }, select: { id: true, hausId: true, einheitId: true, datum: true, betrag: true, kategorie: true, beschreibung: true } });
  for (const inv of investitionen) {
    const z = zufall(`cr-massnahme-${inv.id.slice(0, 0)}${inv.hausId}-${inv.datum.toISOString().slice(0, 10)}`);
    // Wohnungen: Mehrmiete aus Neuvermietung; Modernisierung am Haus: Umlage 8 % p. a. (§ 559 BGB);
    // reine Instandhaltung: bewusst keine Mehrmiete (0, nicht unbekannt).
    const umlage = !inv.einheitId && (inv.kategorie === "Energetische Sanierung" || inv.kategorie === "Aufzug" || inv.kategorie === "Heizung");
    const mehr = inv.einheitId ? aufCent(dezimal(inv.betrag).times(z.ganz(35, 55)).dividedBy(10_000)) : umlage ? aufCent(dezimal(inv.betrag).times("0.08").dividedBy(12)) : dezimal(0);
    const mehrQuelle = inv.einheitId ? "Neuvermietung nach Modernisierung, Mietvertrag (Demo)" : umlage ? "Modernisierungsmieterhöhung § 559 BGB, Mieterhöhungsschreiben (Demo)" : "Instandhaltung: keine Mieterhöhung (Demo)";
    const m = await db.massnahme.create({
      data: {
        mandantId, hausId: inv.hausId, einheitId: inv.einheitId, bezeichnung: inv.beschreibung ?? inv.kategorie ?? "Maßnahme (Demo)", kategorie: inv.kategorie, status: "ABGESCHLOSSEN",
        budget: geld(rundeAuf(dezimal(inv.betrag).times(z.ganz(95, 108)).dividedBy(100), 100)), budgetQuelle: "Angebot Handwerker (Demo)",
        beginn: new Date(inv.datum.getTime() - 60 * 86_400_000), ende: inv.datum, mehrmieteMonat: geld(mehr), mehrmieteBelegt: true, mehrmieteQuelle: mehrQuelle,
      },
    });
    await db.investition.update({ where: { id: inv.id }, data: { massnahmeId: m.id } });
  }
  const GEPLANT = [
    { bezeichnung: "Heizungstausch auf Wärmepumpe (Demo)", kategorie: "Energetische Sanierung", min: 120_000, max: 260_000 },
    { bezeichnung: "Fassadendämmung Straßenseite (Demo)", kategorie: "Energetische Sanierung", min: 90_000, max: 220_000 },
    { bezeichnung: "Dachsanierung (Demo)", kategorie: "Instandhaltung", min: 80_000, max: 180_000 },
    { bezeichnung: "Badsanierung bei Mieterwechsel (Demo)", kategorie: "Modernisierung Wohnung", min: 18_000, max: 32_000 },
    { bezeichnung: "Fenstertausch Hofseite (Demo)", kategorie: "Instandhaltung", min: 40_000, max: 95_000 },
  ];
  const geplantJeHausJahr = new Map<string, Decimal>();
  // Geplante Maßnahmen nur so groß, wie die Gesellschaft sie aus ihrem Bestand bezahlen kann: heutiger
  // Kontostand − Mindestliquidität − geplante Ausschüttungen. Sonst entstünden in der Liquiditätsplanung
  // Engpässe bei Gesellschaften, die laut Demo-Szenario gesund sind.
  const freiraum = new Map<string, Decimal>();
  for (const g of await db.gesellschaft.findMany({ where: { mandantId }, select: { id: true, mindestliquiditaet: true } })) {
    const staende = await db.bankkontostand.findMany({ where: { mandantId, gesellschaftId: g.id }, orderBy: { stichtag: "desc" }, select: { konto: true, betrag: true } });
    const jeKonto = new Map<string, Decimal>();
    for (const st of staende) if (!jeKonto.has(st.konto)) jeKonto.set(st.konto, dezimal(st.betrag.toString()));
    const bestand = [...jeKonto.values()].reduce((a, b) => a.plus(b), NULL);
    const plan = await db.planposition.aggregate({ where: { mandantId, gesellschaftId: g.id, art: { in: ["AUSSCHUETTUNG", "AUSGABE"] } }, _sum: { betrag: true } });
    freiraum.set(g.id, bestand.minus(g.mindestliquiditaet?.toString() ?? 0).minus(plan._sum.betrag?.toString() ?? 0).minus(10_000));
  }
  for (const [i, x] of haeuser.entries()) {
    if (i % 3 !== 0) continue;
    const z = zufall(`cr-geplant-${x.bezeichnung}`);
    const a = z.waehle(GEPLANT);
    const jahr = z.chance(50) ? 2026 : 2027;
    const wunsch = rundeAuf(dezimal(z.ganz(a.min, a.max)).times(x.einheiten.length > 25 ? 1.5 : 1), 1000);
    const frei = freiraum.get(x.gesellschaftId) ?? NULL;
    const hoechstens = rundeAuf(frei.times("0.85"), 1000);
    const budget = wunsch.lessThan(hoechstens) ? wunsch : hoechstens;
    // zu wenig Spielraum: keine neue Maßnahme für dieses Haus
    if (budget.lessThan(12_000)) continue;
    freiraum.set(x.gesellschaftId, frei.minus(budget));
    await db.massnahme.create({
      data: {
        mandantId, hausId: x.id, bezeichnung: a.bezeichnung, kategorie: a.kategorie, status: jahr === 2026 ? "LAUFEND" : "GEPLANT", budget: geld(budget), budgetQuelle: "Kostenschätzung Hausverwaltung (Demo)",
        beginn: tag(jahr === 2026 ? "2026-09-01" : "2027-04-01"), ende: tag(jahr === 2026 ? "2026-12-15" : "2027-08-31"),
        mehrmieteMonat: geld(
          a.kategorie === "Energetische Sanierung" ? aufCent(budget.times("0.08").dividedBy(12)) : a.kategorie === "Modernisierung Wohnung" ? aufCent(budget.times("0.045").dividedBy(12)) : dezimal(0),
        ),
        mehrmieteBelegt: false,
        mehrmieteQuelle:
          a.kategorie === "Energetische Sanierung"
            ? "Modernisierungsumlage 8 % p. a. nach § 559 BGB, erwartet (Demo)"
            : a.kategorie === "Modernisierung Wohnung"
              ? "höhere Miete bei Neuvermietung, erwartet (Demo)"
              : "Instandhaltung: keine Mieterhöhung (Demo)",
      },
    });
    geplantJeHausJahr.set(`${x.id}|${jahr}`, budget);
  }

  // --- Budget je Haus 2025 und 2026 (vollständig, mit den geplanten Maßnahmen) ------------------
  for (const x of haeuser) {
    const z = zufall(`cr-budget-${x.bezeichnung}`);
    const miete = jnkm(x);
    const fl = flaeche(x);
    const kaufpreis = x.kaufpreis ? dezimal(x.kaufpreis) : NULL;
    const zinsen = summe(kredite.filter((k) => k.haeuser.some((y) => y.hausId === x.id)).map((k) => dezimal(k.ursprungsbetrag).dividedBy(k.haeuser.length).times("0.028")));
    for (const jahr of [2025, 2026]) {
      const f = jahr === 2025 ? dezimal("0.975") : dezimal(1);
      const werte = {
        umsatzerloese: geld(rundeAuf(miete.times(f).plus(fl.times("2.8").times(12)), 100)),
        sonstigeErtraege: geld(rundeAuf(dezimal(z.ganz(5, 30)).times(100), 100)),
        materialaufwand: geld(rundeAuf(fl.times(z.ganz(30, 38)).times(f), 100)),
        personalaufwand: "0.00",
        sonstigeAufwendungen: geld(rundeAuf(miete.times("0.07").times(f), 100)),
        abschreibungen: geld(rundeAuf(kaufpreis.times("0.75").times("0.02"), 100)),
        zinsaufwendungen: geld(rundeAuf(zinsen.times(jahr === 2025 ? "1.02" : 1), 100)),
        investitionen: geld(rundeAuf((geplantJeHausJahr.get(`${x.id}|${jahr}`) ?? NULL).plus(fl.times(z.ganz(6, 12))), 100)),
      };
      await db.hausbudget.create({
        data: {
          mandantId, hausId: x.id, jahr, status: "BESCHLOSSEN", beschlossenAm: tag(jahr === 2025 ? "2024-12-05" : "2025-12-04"),
          quelle: `Wirtschaftsplan ${jahr} der Hausverwaltung, inkl. geplanter Maßnahmen (Demo)`, erstelltVon: "Demo-Daten", ...werte,
        },
      });
    }
  }

  // --- Energie: Ausweis für alle Häuser (außer Lücke), Verbräuche 2023 bis 2025 -------------------
  const KENNWERT: Record<string, number> = { A: 40, B: 62, C: 87, D: 115, E: 145, F: 180, G: 225 };
  for (const x of haeuser) {
    const cr = crHaus.get(x.bezeichnung);
    if (cr?.luecken.includes("energieausweis")) continue;
    const z = zufall(`cr-energie-${x.bezeichnung}`);
    const klasse = x.gutachten[0]?.energieklasse ?? "D";
    const kennwert = (KENNWERT[klasse] ?? 115) + z.ganz(-6, 6);
    const ausgestellt = `${z.ganz(2017, 2024)}-${String(z.ganz(1, 12)).padStart(2, "0")}-01`;
    const traeger = z.chance(35) ? "Fernwärme" : "Erdgas";
    await db.energieausweis.create({
      data: {
        mandantId, hausId: x.id, art: z.chance(60) ? "VERBRAUCH" : "BEDARF", energieklasse: klasse, endenergie: kennwert.toFixed(2), primaerenergie: (kennwert * (traeger === "Fernwärme" ? 0.7 : 1.1)).toFixed(2),
        energietraeger: traeger, ausgestelltAm: tag(ausgestellt), gueltigBis: tag(`${Number(ausgestellt.slice(0, 4)) + 10}${ausgestellt.slice(4)}`),
        registriernummer: `DEMO-${ausgestellt.slice(0, 4)}-${z.ganz(100000, 999999)}`, quelle: "Energieausweis (Demo)", erstelltVon: "Demo-Daten",
      },
    });
    const fl = flaeche(x).toNumber();
    for (const [k, jahr] of [2023, 2024, 2025].entries()) {
      const waerme = Math.round(fl * (kennwert + 8 - k * 3) * (z.ganz(95, 105) / 100));
      await db.energieverbrauch.create({
        data: {
          mandantId, hausId: x.id, jahr, medium: "WAERME", menge: waerme.toFixed(2), kosten: (waerme * (traeger === "Fernwärme" ? 0.14 : 0.12)).toFixed(2),
          co2Kg: (waerme * (traeger === "Fernwärme" ? 0.18 : 0.201)).toFixed(2), energietraeger: traeger, quelle: `Heizkostenabrechnung ${jahr} (Demo)`,
        },
      });
      const strom = Math.round(fl * 3.1);
      await db.energieverbrauch.create({ data: { mandantId, hausId: x.id, jahr, medium: "STROM", menge: strom.toFixed(2), kosten: (strom * 0.32).toFixed(2), co2Kg: (strom * 0.38).toFixed(2), quelle: `Stromrechnung Allgemeinstrom ${jahr} (Demo)` } });
    }
  }

  // --- Instandhaltung: Bauteile mit Zyklus, letzter Erneuerung und Kosten ---------------------
  const BAUTEILE = [
    { art: "DACH", bezeichnung: "Dacheindeckung", zyklus: 40, kostenM2: 55 },
    { art: "HEIZUNG", bezeichnung: "Heizungsanlage", zyklus: 20, kostenM2: 35 },
    { art: "FASSADE", bezeichnung: "Fassadenanstrich", zyklus: 15, kostenM2: 25 },
    { art: "FENSTER", bezeichnung: "Fenster", zyklus: 30, kostenM2: 60 },
    { art: "LEITUNGEN", bezeichnung: "Steigleitungen", zyklus: 45, kostenM2: 45 },
    { art: "TREPPENHAUS", bezeichnung: "Treppenhaus (Anstrich, Beleuchtung)", zyklus: 12, kostenM2: 8 },
  ] as const;
  for (const x of haeuser) {
    const z = zufall(`cr-bauteile-${x.bezeichnung}`);
    const baujahr = x.gutachten[0]?.baujahr ?? 1965;
    const fl = flaeche(x);
    for (const b of BAUTEILE) {
      if (b.art === "TREPPENHAUS" && z.chance(50)) continue;
      // letzte Erneuerung: im Zyklus versetzt, damit einige Bauteile bald fällig sind
      const letzte = Math.max(baujahr, 2026 - z.ganz(Math.round(b.zyklus * 0.3), Math.round(b.zyklus * 1.02)));
      await db.bauteil.create({
        data: {
          mandantId, hausId: x.id, art: b.art, bezeichnung: b.bezeichnung, zyklusJahre: b.zyklus, letzteErneuerung: letzte,
          geplanteKosten: geld(rundeAuf(fl.times(b.kostenM2).times(z.ganz(85, 120)).dividedBy(100), 1000)), kostenQuelle: "Kostenschätzung Hausverwaltung (Demo)", kostenStand: tag("2026-03-01"), erstelltVon: "Demo-Daten",
        },
      });
    }
    if (x.einheiten.length > 30) {
      await db.bauteil.create({ data: { mandantId, hausId: x.id, art: "AUFZUG", bezeichnung: "Aufzugsanlage", zyklusJahre: 25, letzteErneuerung: 2026 - z.ganz(5, 24), geplanteKosten: geld(dezimal(z.ganz(95, 160)).times(1000)), kostenQuelle: "Angebot Aufzugsfirma (Demo)", kostenStand: tag("2026-03-01"), erstelltVon: "Demo-Daten" } });
    }
  }

  // --- Indexmieten: Testreihe VPI und Indexregel bei den Gewerbemietern und einigen Wohnungen ------
  const reihe = testreihe(2026, 10);
  await db.indexwert.createMany({ data: reihe.map((w) => ({ mandantId, reihe: "VPI", basisjahr: 2020, monat: w.monat, wert: w.wert, quelle: "Demo-Indexreihe (nicht amtlich)" })) });
  const indexVertraege = [
    ...(await db.mietverhaeltnis.findMany({ where: { mandantId, ende: null, einheit: { art: "GEWERBE" } }, orderBy: { beginn: "asc" }, select: { id: true, beginn: true } })).map((m) => ({ ...m, gewerbe: true })),
    ...(await db.mietverhaeltnis.findMany({ where: { mandantId, ende: null, einheit: { art: "WOHNUNG" }, beginn: { gte: tag("2023-01-01") } }, orderBy: { beginn: "asc" }, take: 40, select: { id: true, beginn: true } })).map((m) => ({ ...m, gewerbe: false })),
  ];
  for (const [i, m] of indexVertraege.entries()) {
    const basis = m.beginn < tag("2021-01-01") ? tag(`${2021 + (i % 4)}-01-01`) : tag(`${m.beginn.toISOString().slice(0, 7)}-01`);
    await db.mietverhaeltnis.update({
      where: { id: m.id },
      data: { indexmiete: true, indexBasisMonat: basis, indexBasisjahr: 2020, indexWeitergabeProzent: "100", indexSchwelle: m.gewerbe ? "5" : null, indexSchwelleArt: m.gewerbe ? "PROZENT" : null, indexMindestabstandMonate: 12 },
    });
  }

  // --- Serienbrief-Vorlagen, Aufgaben, Posteingang ----------------------------------------
  await baueSerienbriefe(db, mandantId);
  await db.briefvorlage.updateMany({ where: { mandantId }, data: { erstelltVon: "Demo-Daten" } });
  const problemG = (p: string) => gesellschaften.find((g) => crGes.get(g.name)?.problem === p)?.id ?? null;
  await db.aufgabe.createMany({
    data: [
      { mandantId, titel: "Anschlussfinanzierung: Angebote vergleichen und Bank beauftragen (Demo)", beschreibung: "Drei Angebote liegen vor (Bankangebote).", faelligAm: tag("2026-12-15"), zustaendigId: admin.id, gesellschaftId: problemG("zinsbindung"), quelle: "MANUELL", erstelltVon: admin.name, href: "/kredite/angebote" },
      { mandantId, titel: "Covenant-Nachweis DSCR an die Bank senden (Demo)", faelligAm: tag("2026-12-10"), zustaendigId: admin.id, gesellschaftId: problemG("dscr"), quelle: "MANUELL", erstelltVon: admin.name },
      { mandantId, titel: "Mietrückstände mit der Hausverwaltung klären (Demo)", beschreibung: "Stand der Mahnungen und Vereinbarungen erfragen.", faelligAm: tag("2026-12-05"), zustaendigId: admin.id, gesellschaftId: problemG("rueckstand"), quelle: "MANUELL", erstelltVon: admin.name, href: "/fristen" },
      { mandantId, titel: "Angebot Dachsanierung prüfen und Kapitalabruf vorbereiten (Demo)", faelligAm: tag("2026-12-12"), zustaendigId: admin.id, gesellschaftId: problemG("liquiditaet"), quelle: "MANUELL", erstelltVon: admin.name, href: "/kapitalabrufe" },
      { mandantId, titel: "Leerstand: Vermarktung der sanierten Wohnungen starten (Demo)", faelligAm: tag("2027-01-15"), gesellschaftId: problemG("leerstand"), quelle: "MANUELL", erstelltVon: admin.name },
      { mandantId, titel: "Versicherungsnachweise 2026 einsammeln (Demo)", faelligAm: tag("2026-11-20"), zustaendigId: admin.id, quelle: "MANUELL", erstelltVon: admin.name },
      { mandantId, titel: "Jahresgespräch Nordvelt vorbereiten (Demo)", status: "ERLEDIGT", erledigtAm: new Date("2026-11-18T09:00:00Z"), erledigtVon: admin.name, zustaendigId: admin.id, quelle: "MANUELL", erstelltVon: admin.name },
    ],
  });
  await db.mailPostfach.create({ data: { mandantId, kennung: "cr-demo-eingang" } });
  await db.mailAbsender.createMany({
    data: [
      { mandantId, adresse: "@nordbank-hamburg-demo.example", name: "Nordbank Hamburg AG (Demo)", absenderArt: "BANK", erstelltVonId: admin.id },
      { mandantId, adresse: "@hausverwaltung-nordhaus-gmbh.example", name: "Hausverwaltung Nordhaus GmbH (Demo)", absenderArt: "HAUSVERWALTUNG", erstelltVonId: admin.id },
    ],
  });

  // --- Gebühren, Waterfall (Promote ohne Catch-up), DCF, Exit, Szenarien ------------------------
  // Gesellschaftsverträge ohne hinterlegte Gewinnverteilung (Datenlücke „Waterfall-Vertrag fehlt“): zwei P2-Gesellschaften
  let ohneVertrag = 2;
  for (const g of gesellschaften) {
    const cr = crGes.get(g.name);
    if (!cr) continue;
    const ab = tag(`${cr.gruendung.slice(0, 4)}-01-01`);
    if (cr.portfolio === "P1") {
      await db.gebuehrenregel.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: "Asset-Management-Fee", art: "VERWALTUNG", bemessung: "VERKEHRSWERT", satzProzent: "0.4", gueltigAb: ab, abrechnung: "QUARTALSWEISE", empfaenger: "CR GmbH (Demo)", quelle: "Asset-Management-Vertrag, § 4 (Demo)" } });
      await db.gebuehrenregel.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: "Promote", art: "PROMOTE", bemessung: "WATERFALL_GEWINN", satzProzent: "20", gueltigAb: ab, abrechnung: "JAEHRLICH", empfaenger: "CR GmbH (Demo)", quelle: "Gesellschaftsvertrag, § 9 Gewinnverteilung (Demo)" } });
      await db.waterfallvertrag.create({ data: { mandantId, gesellschaftId: g.id, vorzugsrenditeProzent: "6", verzinsung: "EINFACH", ausschuettungenAnrechnen: true, quelle: "Gesellschaftsvertrag, § 9: Vorzugsrendite 6 % p. a., danach 80/20 ohne Catch-up (Demo)" } });
    } else {
      if (ohneVertrag > 0 && g.name.includes("Hof")) ohneVertrag--;
      else await db.waterfallvertrag.create({ data: { mandantId, gesellschaftId: g.id, vorzugsrenditeProzent: "0", verzinsung: "EINFACH", ausschuettungenAnrechnen: true, quelle: "Gesellschaftsvertrag, § 12: Verteilung nach Kapitalanteilen, keine Vorzugsrendite (Demo)" } });
      await db.gebuehrenregel.create({ data: { mandantId, gesellschaftId: g.id, bezeichnung: "Verwaltungspauschale", art: "VERWALTUNG", bemessung: "SOLLMIETE_JAHR", satzProzent: "3", gueltigAb: ab, abrechnung: "MONATLICH", empfaenger: "CR GmbH (Demo)", quelle: "Geschäftsbesorgungsvertrag, § 3 (Demo)" } });
    }
  }
  for (const x of haeuser.filter((y) => crHaus.get(y.bezeichnung)?.portfolio === "P1").slice(0, 6)) {
    await db.dcfRechnung.create({ data: { mandantId, hausId: x.id, name: "Basisfall 10 Jahre (Demo)", haltedauer: 10, mietsteigerung: "2", mietausfall: "2", bewirtschaftung: "12", instandhaltungQm: "14", kostensteigerung: "2.5", diskontzins: "5.5", exitRendite: "4.5", verkaufskosten: "2.5", leerstandEinrechnen: true, notiz: "Annahmen Demo, nicht aus Marktdaten" } });
    await db.dcfRechnung.create({ data: { mandantId, hausId: x.id, name: "Vorsichtig 10 Jahre (Demo)", haltedauer: 10, mietsteigerung: "1", mietausfall: "4", bewirtschaftung: "14", instandhaltungQm: "18", kostensteigerung: "3", diskontzins: "6.5", exitRendite: "5.25", verkaufskosten: "3", leerstandEinrechnen: true, notiz: "Annahmen Demo, nicht aus Marktdaten" } });
    await db.exitrechnung.create({ data: { mandantId, hausId: x.id, name: "Verkauf Ende 2027 zum Verkehrswert (Demo)", verkaufsdatum: tag("2027-12-31"), preisBasis: "VERKEHRSWERT", maklerProzent: "3.57", sonstigeProzent: "0.5", vfeProzent: "2", notiz: DEMO } });
  }
  const basisP = basisParameter(5, "RATE");
  await db.szenario.createMany({
    data: [
      { mandantId, name: "Zinsanstieg +1,5 Prozentpunkte (Demo)", beschreibung: "Variable Zinsen +1,5 PP, Anschlusszins 4,5 %, Mieten +1,5 % p. a.", parameter: { ...alsJson(basisP), zinsVariabelPP: "1.5", anschlusszins: "4.5", mietsteigerung: "1.5" }, benutzerId: admin.id },
      { mandantId, name: "Basisfall Mietentwicklung (Demo)", beschreibung: "Mieten +2,5 % p. a., Leerstand nach 6 Monaten vermietet, Werte +1,5 % p. a.", parameter: { ...alsJson(basisP), mietsteigerung: "2.5", leerVermietenMonate: 6, wertentwicklung: "1.5" }, benutzerId: admin.id },
    ],
  });

  // --- Investoren-CRM: Ansprechpartner (Berichtsempfänger) und Kontaktverlauf ------------------
  const investoren = await db.investor.findMany({ where: { mandantId }, orderBy: { name: "asc" }, select: { id: true, name: true, art: true } });
  for (const [n, i] of investoren.entries()) {
    const kennung = i.name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    await db.investor.update({ where: { id: i.id }, data: { email: `kontakt@${kennung}.example` } });
    if (i.art !== "PERSON") {
      await db.ansprechpartner.create({ data: { mandantId, investorId: i.id, name: ["Dr. Jana Weiland", "Moritz Achterberg", "Svenja Krohn", "Paul Tiedemann", "Katrin Laubach"][n % 5] + " (Demo)", funktion: "Geschäftsführung", email: `gf@${kennung}.example`, hauptkontakt: true, berichtsempfaenger: true } });
    }
    if (n % 3 === 0) await db.investorkontakt.create({ data: { mandantId, investorId: i.id, datum: tag("2026-10-15"), art: "TERMIN", betreff: "Quartalsgespräch Q3 2026 (Demo)", text: "Leerstand, Refinanzierung und Ausschüttungspolitik besprochen.", benutzerName: admin.name } });
    if (n % 5 === 0) await db.investorkontakt.create({ data: { mandantId, investorId: i.id, datum: tag("2026-11-10"), art: "EMAIL", betreff: "Frage zur Ausschüttung 2027 (Demo)", wiedervorlageAm: tag("2026-12-10"), benutzerName: admin.name } });
  }

  console.log(`CR Demo ergänzt: ${marktdaten.length} Marktdaten, ${vergleich.length} Vergleichsflächen, Sicherheiten, Bankangebote, 3 Kapitalabrufe, Plan/Ist, Budgets, Energie, Instandhaltung, ${indexVertraege.length} Indexmieten. Heute in den Demo-Daten: ${CR_HEUTE}.`);
  void h;
}
