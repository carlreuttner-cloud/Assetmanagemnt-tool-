/**
 * Ergänzung des Demo-Mandanten „CR Demo Immobilien GmbH“ für die Ansicht „Versicherungen“
 * (Carl, 02.12.2026):
 *
 * - jedes Haus hat eine Gebäudepolice (Wohngebäude bzw. Gewerbe/Inhalt bei reinen Gewerbehäusern),
 *   jede Gesellschaft eine Haus- und Grundbesitzerhaftpflicht für alle ihre Häuser, einzelne Häuser
 *   zusätzlich Glas;
 * - einige Policen laufen in den nächsten 3 Monaten ab (ohne Verlängerung) bzw. die Kündigungsfrist
 *   endet bald; eine Glaspolice ist abgelaufen ohne Nachfolger; eine Police hat einen Versichererwechsel
 *   (alte Police abgelaufen, Nachfolger vorhanden); bei einer Police ist der Kündigungstermin verpasst;
 * - Banken als Sicherungsgläubiger je Kredit (Sicherungsschein), außer bei zwei Häusern;
 * - Versicherungsauflagen in Kreditverträgen (Wohngebäude mit Sicherungsschein und jährlichem Nachweis,
 *   Mietausfall, Elementar); bei einem Haus fehlt Elementar, obwohl der Kreditvertrag es verlangt;
 * - Lücken wie im echten Bestand: zwei Policen ohne Prämie, eine ohne Kündigungsfrist;
 * - zwei Policen-PDFs im Datenraum, verknüpft mit ihrer Police (eine schon ausgelesen und bestätigt).
 *
 * Nur Ausgangsdaten (Summe laut Police oder Wert 1914 × Faktor, Prämie, Termine); Status, letzter
 * Kündigungstermin, Pflichtdeckung und Summen rechnet die App. Alles frei erfunden, „Demo“.
 */
import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { speichere } from "../../src/lib/dateispeicher";
import { dezimal, type Decimal } from "../../src/lib/geld";
import { CR_HEUTE } from "./cr-demo";
import { demoPdf } from "./demo-pdf";
import { monatsNummer, zufall } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const geld = (w: Decimal) => w.toDecimalPlaces(2).toFixed(2);
const runde = (w: Decimal, auf: number) => w.dividedBy(auf).toDecimalPlaces(0).times(auf);
const deDatum = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const deBetrag = (w: Decimal) => {
  const [ganz, nach] = w.toFixed(2).split(".");
  return `${ganz.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${nach} €`;
};
/** Datum aus Monatsnummer und Tag (1 = Monatsanfang) */
const datumAus = (nr: number, t = 1) => `${Math.floor(nr / 12)}-${String((nr % 12) + 1).padStart(2, "0")}-${String(t).padStart(2, "0")}`;

const HEUTE_NR = monatsNummer(CR_HEUTE);
const VERSICHERER = ["Nordlicht Versicherung AG (Demo)", "Rheinland Sach AG (Demo)", "Alpen Assekuranz (Demo)", "Hanse Gebäude VVaG (Demo)"] as const;
const MAKLER = ["Maklerkontor Süd (Demo)", "Immobilien-Assekuranzmakler Nord (Demo)", null] as const;
/** Anpassungsfaktor (gleitender Neuwert) 2026 laut Versicherer, Demo-Wert */
const FAKTOR_2026 = dezimal("24.1000");

type Haus = Awaited<ReturnType<typeof ladeHaeuser>>[number];

async function ladeHaeuser(db: PrismaClient, mandantId: string) {
  return db.haus.findMany({
    where: { mandantId },
    orderBy: { bezeichnung: "asc" },
    select: {
      id: true,
      bezeichnung: true,
      gesellschaftId: true,
      gesellschaft: { select: { name: true } },
      einheiten: { select: { art: true, flaeche: true } },
      gutachten: { orderBy: { stichtag: "desc" }, take: 1, select: { gebaeudewert: true, verkehrswert: true, bodenwert: true } },
      kredite: { select: { kreditId: true, kredit: { select: { kreditart: true, bank: true, _count: { select: { haeuser: true } } } } } },
    },
  });
}

export async function ergaenzeCrVersicherungen(db: PrismaClient, mandantId: string, admin: { id: string; name: string }) {
  const haeuser = await ladeHaeuser(db, mandantId);
  if (haeuser.length < 6) return;
  const bankKredite = (h: Haus) => h.kredite.filter((k) => k.kredit.kreditart === "BANK");

  // Häuser für die Sonderfälle (fest über die Reihenfolge, damit der Seed reproduzierbar ist)
  const mitBank = haeuser.filter((h) => bankKredite(h).length > 0);
  // Elementar-Lücke: Haus mit einem Bankkredit, der nur dieses Haus belastet
  const elementarLuecke = mitBank.find((h) => bankKredite(h).some((k) => k.kredit._count.haeuser === 1)) ?? mitBank[0];
  const elementarKredit = bankKredite(elementarLuecke).find((k) => k.kredit._count.haeuser === 1) ?? bankKredite(elementarLuecke)[0];
  const rest = mitBank.filter((h) => h.id !== elementarLuecke.id);
  const ohneSchein = new Set([rest[2]?.id, rest[9]?.id].filter(Boolean) as string[]);
  const laeuftBald = new Set([rest[4]?.id, rest[13]?.id, haeuser[haeuser.length - 2]?.id].filter(Boolean) as string[]);
  const kuendigungBald = new Set([rest[6]?.id, rest[15]?.id].filter(Boolean) as string[]);
  const verpasst = rest[8]?.id;
  const wechsel = rest[11]?.id;
  const glasAbgelaufen = haeuser[3]?.id;
  const ohnePraemie = new Set([haeuser[7]?.id, haeuser[haeuser.length - 4]?.id].filter(Boolean) as string[]);
  const ohneFrist = rest[17]?.id;
  const unterversichert = rest[5]?.id;
  const mitWiederaufbauwert = rest[1]?.id;
  const nachweisAlt = rest[10]?.id;

  const policen: Array<Record<string, unknown> & { id: string }> = [];
  const kreditBezuege: Array<Record<string, unknown>> = [];
  const pdfPolicen: Array<{ id: string; haus: Haus; zeilen: string[]; titel: string; auslesen: boolean }> = [];

  for (const [i, h] of haeuser.entries()) {
    const z = zufall(`versicherung-${h.bezeichnung}`);
    const flaechen = h.einheiten.filter((e) => e.art !== "STELLPLATZ");
    const nurGewerbe = flaechen.length > 0 && flaechen.every((e) => e.art === "GEWERBE");
    const flaeche = flaechen.reduce((s, e) => s.plus(dezimal(e.flaeche)), dezimal(0));
    const g = h.gutachten[0];
    const gebaeude = g?.gebaeudewert ? dezimal(g.gebaeudewert) : g ? dezimal(g.verkehrswert).minus(dezimal(g.bodenwert ?? 0)) : flaeche.times(2200);
    // Wiederaufbau meist über dem Gebäudewert des Gutachtens; ein Haus deutlich darunter (Unterversicherung)
    const summe = runde(gebaeude.times(h.id === unterversichert ? z.faktor(7000, 7800) : z.faktor(10500, 13500)), 10000);
    const versicherer = VERSICHERER[i % VERSICHERER.length];
    const makler = z.waehle(MAKLER);
    const hauptMonat = z.ganz(0, 11);
    // Beginn: Jahre zurück, Hauptfälligkeit jeweils zum Monatsersten
    const b0 = HEUTE_NR - z.ganz(14, 70);
    const beginnNr = b0 - (b0 % 12) + hauptMonat;
    let beginn = datumAus(beginnNr);
    let ablauf = datumAus(beginnNr + 12);
    let auto: boolean = true;
    let kuendigenZum: string | null = null;
    let frist: number | null = 3;
    if (laeuftBald.has(h.id)) {
      // vorläufige bzw. befristete Deckung, endet in den nächsten 3 Monaten ohne Verlängerung
      const ende = HEUTE_NR + z.ganz(2, 3);
      beginn = datumAus(ende - 12);
      ablauf = datumAus(ende);
      auto = false;
    } else if (kuendigungBald.has(h.id)) {
      // Kündigungsfrist 3 Monate, Hauptfälligkeit am 1. des fünften Monats: Frist endet in rund 4 Wochen
      ablauf = datumAus(HEUTE_NR + 5);
      beginn = datumAus(HEUTE_NR + 5 - 36);
    } else if (h.id === verpasst) {
      // Kündigung zum 01.01.2027 geplant (Wechsel), Frist 3 Monate → letzter Termin 01.10.2026 verstrichen
      ablauf = datumAus(HEUTE_NR + 2);
      beginn = datumAus(HEUTE_NR + 2 - 24);
      kuendigenZum = ablauf;
    }
    if (h.id === ohneFrist) frist = null;
    const mitWert1914 = z.chance(55);
    const wert1914 = mitWert1914 ? summe.dividedBy(FAKTOR_2026).toDecimalPlaces(0) : null;
    const praemie = ohnePraemie.has(h.id) ? null : runde(flaeche.times(z.faktor(26000, 42000)), 10);
    const stand = datumAus(HEUTE_NR - z.ganz(1, 10), z.ganz(2, 27));
    const elementar = h.id === elementarLuecke.id ? false : z.chance(85) || bankKredite(h).length > 0;
    const mietausfallMonate = z.chance(80) ? z.waehle([12, 24, 36]) : null;
    const art = nurGewerbe ? "GEWERBE_INHALT" : "WOHNGEBAEUDE";
    const policennummer = `GB-${String(400000 + i * 137).padStart(7, "0")}`;

    // Versichererwechsel: alte Police endete am 31.12.2025 (gekündigt), neue läuft seit 01.01.2026
    if (h.id === wechsel) {
      const altId = randomUUID();
      policen.push({
        id: altId, mandantId, gesellschaftId: h.gesellschaftId, hausId: h.id, art, versicherer: VERSICHERER[(i + 1) % VERSICHERER.length], makler,
        policennummer: `GB-${String(300000 + i).padStart(7, "0")}`, versicherungsnehmer: h.gesellschaft.name,
        beginn: tag("2019-01-01"), ablauf: tag("2020-01-01"), kuendigungsfristMonate: 3, automatischeVerlaengerung: true, verlaengerungMonate: 12,
        gekuendigtZum: tag("2026-01-01"), versicherungssumme: geld(summe.times(0.9)), jahrespraemie: praemie ? geld(praemie.times(1.15)) : null,
        zahlweise: "JAEHRLICH", feuer: true, leitungswasser: true, sturmHagel: true, elementar: false, mietausfall: true, mietausfallMonate: 12,
        quelle: "Police vom 12.12.2018 und Kündigungsbestätigung (Demo)", stand: tag("2025-10-15"),
      });
      beginn = "2026-01-01";
      ablauf = "2027-01-01";
    }

    const id = randomUUID();
    policen.push({
      id, mandantId, gesellschaftId: h.gesellschaftId, hausId: h.id, art, versicherer, makler, policennummer, versicherungsnehmer: h.gesellschaft.name,
      beginn: tag(beginn), ablauf: tag(ablauf), kuendigungsfristMonate: frist, automatischeVerlaengerung: auto, verlaengerungMonate: 12, kuendigenZum: kuendigenZum ? tag(kuendigenZum) : null,
      versicherungssumme: mitWert1914 ? null : geld(summe), wert1914: wert1914 ? geld(wert1914) : null, anpassungsfaktor: mitWert1914 ? FAKTOR_2026.toFixed(4) : null,
      selbstbehalt: geld(dezimal(z.waehle([500, 1000, 2500, 5000]))), jahrespraemie: praemie ? geld(praemie) : null, zahlweise: z.waehle(["JAEHRLICH", "JAEHRLICH", "HALBJAEHRLICH", "VIERTELJAEHRLICH"]),
      feuer: true, leitungswasser: true, sturmHagel: true, elementar, mietausfall: mietausfallMonate !== null, mietausfallMonate,
      quelle: `Police vom ${deDatum(beginn)}${z.chance(40) ? ", Nachtrag 1" : ""} (Demo)`, stand: tag(stand),
    });

    // Banken als Sicherungsgläubiger; zwei Häuser ohne Sicherungsschein; Nachweis an die Bank jährlich im Januar
    for (const k of bankKredite(h)) {
      const schein = !ohneSchein.has(h.id);
      kreditBezuege.push({
        id: randomUUID(), mandantId, versicherungId: id, kreditId: k.kreditId, sicherungsschein: schein,
        sicherungsscheinDatum: schein ? tag(datumAus(monatsNummer(beginn), 15)) : null,
        nachweisAnBankAm: schein ? tag(h.id === nachweisAlt ? "2024-01-22" : `2026-01-${String(z.ganz(10, 28)).padStart(2, "0")}`) : null,
      });
    }

    // Glasversicherung bei einigen Häusern; eine ist abgelaufen ohne Nachfolger
    if (h.id === glasAbgelaufen || (!nurGewerbe && z.chance(25))) {
      const abgelaufen = h.id === glasAbgelaufen;
      const gBeginn = abgelaufen ? datumAus(HEUTE_NR - 14) : beginn;
      policen.push({
        id: randomUUID(), mandantId, gesellschaftId: h.gesellschaftId, hausId: h.id, art: "GLAS", versicherer: VERSICHERER[(i + 2) % VERSICHERER.length], makler,
        policennummer: `GL-${String(500000 + i * 71).padStart(7, "0")}`, versicherungsnehmer: h.gesellschaft.name,
        beginn: tag(gBeginn), ablauf: tag(abgelaufen ? datumAus(HEUTE_NR - 2) : datumAus(monatsNummer(gBeginn) + 12)), kuendigungsfristMonate: 3,
        automatischeVerlaengerung: !abgelaufen, verlaengerungMonate: 12, versicherungssumme: null, selbstbehalt: geld(dezimal(150)),
        jahrespraemie: geld(runde(flaeche.times(z.faktor(1500, 2500)), 10)), zahlweise: "JAEHRLICH",
        quelle: `Police vom ${deDatum(gBeginn)} (Demo)`, stand: tag(gBeginn),
      });
    }

    if (i === 0 || i === 5) {
      pdfPolicen.push({
        id, haus: h, auslesen: i === 0, titel: `Versicherungsschein ${art === "WOHNGEBAEUDE" ? "Wohngebäude" : "Gewerbe/Inhalt"} – ${h.bezeichnung}`,
        zeilen: [
          `Versicherer: ${versicherer}`,
          `Versicherungsnehmer: ${h.gesellschaft.name}`,
          `Versicherungsschein-Nr.: ${policennummer}`,
          `Risikoort: ${h.bezeichnung}`,
          `Versicherungsbeginn: ${deDatum(beginn)}`,
          `Ablauf: ${deDatum(ablauf)}`,
          `Der Vertrag verlängert sich um jeweils ein Jahr, wenn er nicht gekündigt wird.`,
          `Kündigungsfrist: ${frist ?? 3} Monate zum Ablauf`,
          wert1914 ? `Versicherungswert 1914: ${deBetrag(wert1914)}` : `Versicherungssumme: ${deBetrag(summe)}`,
          wert1914 ? `Anpassungsfaktor 2026: ${FAKTOR_2026.toFixed(2).replace(".", ",")}` : "",
          `Versicherte Gefahren: Feuer, Leitungswasser, Sturm/Hagel${elementar ? ", weitere Elementargefahren" : ""}`,
          mietausfallMonate ? `Mietausfall: ${mietausfallMonate} Monate` : "",
          `Selbstbehalt: 1.000,00 €`,
          praemie ? `Jahresbeitrag: ${deBetrag(praemie)} inkl. Versicherungsteuer` : "",
          "",
          "Sicherungsschein: Die finanzierende Bank ist als Sicherungsgläubigerin eingetragen.",
        ].filter((x) => x !== ""),
      });
    }
  }

  // Haftpflicht je Gesellschaft (gilt für alle Häuser der Gesellschaft)
  const gesellschaften = [...new Map(haeuser.map((h) => [h.gesellschaftId, h.gesellschaft.name])).entries()];
  for (const [j, [gesellschaftId, name]] of gesellschaften.entries()) {
    const z = zufall(`haftpflicht-${name}`);
    const beginn = datumAus(HEUTE_NR - z.ganz(10, 60) - (HEUTE_NR % 12), 1);
    policen.push({
      id: randomUUID(), mandantId, gesellschaftId, hausId: null, art: "HAFTPFLICHT", bezeichnung: "alle Objekte der Gesellschaft",
      versicherer: VERSICHERER[(j + 3) % VERSICHERER.length], makler: z.waehle(MAKLER), policennummer: `HG-${String(700000 + j * 53).padStart(7, "0")}`,
      versicherungsnehmer: name, beginn: tag(beginn), ablauf: tag(datumAus(monatsNummer(beginn) + 12)), kuendigungsfristMonate: 3, automatischeVerlaengerung: true,
      verlaengerungMonate: 12, versicherungssumme: geld(dezimal(z.waehle([5_000_000, 10_000_000]))), selbstbehalt: geld(dezimal(250)),
      jahrespraemie: geld(dezimal(z.ganz(18, 95) * 10)), zahlweise: "JAEHRLICH", quelle: `Police vom ${deDatum(beginn)} (Demo)`, stand: tag(beginn),
    });
  }

  await db.versicherung.createMany({ data: policen as never });
  await db.versicherungKredit.createMany({ data: kreditBezuege as never });

  // Versicherungsauflagen der Kreditverträge: Wohngebäude mit Sicherungsschein und jährlichem Nachweis
  // bei etwa der Hälfte der Bankkredite, Mietausfall bei einigen, Elementar beim Kredit des Lückenhauses.
  const kredite = [...new Map(mitBank.flatMap((h) => bankKredite(h).map((k) => [k.kreditId, k] as const))).values()];
  const auflagen: Array<Record<string, unknown>> = [];
  for (const [i, k] of kredite.entries()) {
    const quelle = `Kreditvertrag, Abschnitt Sicherheiten/Versicherungen (Demo)`;
    if (i % 2 === 0 || k.kreditId === elementarKredit.kreditId)
      auflagen.push({ id: randomUUID(), mandantId, kreditId: k.kreditId, art: "WOHNGEBAEUDE", sicherungsscheinErforderlich: true, nachweisErsterTermin: tag("2023-01-31"), nachweisIntervallMonate: 12, quelle });
    if (i % 5 === 1) auflagen.push({ id: randomUUID(), mandantId, kreditId: k.kreditId, art: "MIETAUSFALL", sicherungsscheinErforderlich: false, quelle });
  }
  auflagen.push({ id: randomUUID(), mandantId, kreditId: elementarKredit.kreditId, art: "ELEMENTAR", sicherungsscheinErforderlich: false, quelle: "Kreditvertrag § 7 Abs. 2: Elementarschadenversicherung (Demo)" });
  // Mietausfall-Auflage nur dort, wo die Gebäudepolice Mietausfall enthält (sonst zweite Lücke)
  const mitMietausfall = new Set(policen.filter((p) => p.mietausfall === true && p.hausId).map((p) => p.hausId as string));
  const erlaubt = auflagen.filter(
    (a) => a.art !== "MIETAUSFALL" || mitBank.filter((h) => bankKredite(h).some((k) => k.kreditId === a.kreditId)).every((h) => mitMietausfall.has(h.id)),
  );
  await db.versicherungsauflage.createMany({ data: erlaubt as never });

  // Wiederaufbauwert für ein Haus aus der Wertermittlung des Versicherers (Eingabe am Haus)
  if (mitWiederaufbauwert) {
    const h = haeuser.find((x) => x.id === mitWiederaufbauwert)!;
    const p = policen.find((x) => x.hausId === h.id && (x.art === "WOHNGEBAEUDE" || x.art === "GEWERBE_INHALT") && !x.gekuendigtZum)!;
    const summe = p.versicherungssumme ? dezimal(p.versicherungssumme as string) : dezimal(p.wert1914 as string).times(FAKTOR_2026);
    await db.haus.update({ where: { id: h.id }, data: { wiederaufbauwert: geld(runde(summe.times(1.04), 10000)) } });
  }

  // Policen-PDFs im Datenraum, mit der Police verknüpft; eine davon schon ausgelesen und bestätigt
  for (const p of pdfPolicen) {
    const pdf = await demoPdf(p.titel, p.zeilen);
    const speicherPfad = await speichere(mandantId, "dokumente", "pdf", pdf.bytes);
    const dokumentId = randomUUID();
    const datum = (policen.find((x) => x.id === p.id)!.beginn as Date).toISOString().slice(0, 10);
    await db.dokument.create({
      data: {
        id: dokumentId, mandantId, titel: p.titel, kategorie: "Versicherungspolice", jahr: Number(datum.slice(0, 4)), dokumentDatum: tag(datum), speicherPfad,
        dateiname: `Versicherungsschein_${p.haus.bezeichnung.replace(/\W+/g, "_")}.pdf`, mimeType: "application/pdf", groesseBytes: pdf.bytes.length,
        pruefsumme: createHash("sha256").update(pdf.bytes).digest("hex"), bestaetigt: true, textQuelle: "PDF_TEXT", seitenAnzahl: pdf.seiten.length,
        hochgeladenVonId: admin.id, hausId: p.haus.id, versicherungId: p.id, absenderArt: "VERSICHERUNG",
        absenderName: (policen.find((x) => x.id === p.id)!.versicherer as string) ?? null,
        seiten: { createMany: { data: pdf.seiten.map((text, n) => ({ mandantId, nummer: n + 1, text })) } },
      },
    });
    if (p.auslesen) {
      const police = policen.find((x) => x.id === p.id)!;
      const angaben: Array<[string, string]> = [
        ["versicherer", police.versicherer as string],
        ["policennummer", police.policennummer as string],
        ["versicherungsbeginn", (police.beginn as Date).toISOString().slice(0, 10)],
        ["versicherungsablauf", (police.ablauf as Date).toISOString().slice(0, 10)],
      ];
      await db.vertragsangabe.createMany({
        data: angaben.map(([feld, wert]) => ({
          id: randomUUID(), mandantId, versicherungId: p.id, feld, wert, dokumentId, seite: 1, bestaetigtVonId: admin.id, bestaetigtAm: tag(CR_HEUTE),
          zitat: p.zeilen.find((z) => z.toLowerCase().startsWith(feld === "versicherer" ? "versicherer:" : feld === "policennummer" ? "versicherungsschein" : feld === "versicherungsbeginn" ? "versicherungsbeginn" : "ablauf")) ?? null,
        })) as never,
      });
    }
  }

  console.log(`CR Demo Versicherungen: ${policen.length} Policen, ${kreditBezuege.length} Kreditbezüge, ${erlaubt.length} Auflagen, Elementar-Lücke bei ${elementarLuecke.bezeichnung}.`);
}
