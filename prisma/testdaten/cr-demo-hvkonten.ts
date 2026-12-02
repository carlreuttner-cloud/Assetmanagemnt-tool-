/**
 * Ergänzung des Demo-Mandanten „CR Demo Immobilien GmbH“ für HV-Konten, Kapitaldienst zum
 * Quartalsende, Reichweite und Leerstands-Status (Carl, 02.12.2026):
 *
 * - je Haus ein HV-Konto (Bank, IBAN, Hausverwaltung) mit monatlichen Kontoständen laut HV-Bericht
 *   (24 Monate, meist bis 31.10.2026; einzelne Häuser nur bis 31.08.2026 = älter als 45 Tage;
 *   zwei Konten ohne Stand als Datenlücke), dazu Mietrückstände und Kautionen;
 * - monatliche Überweisungen der Hausverwaltungen an die Gesellschaften der letzten 24 Monate;
 *   bei vier Gesellschaften decken die Zuflüsse den Kapitaldienst nicht, bei „CR Mondhaus“ ist zum
 *   31.12.2026 ein Übertrag vom HV-Konto nötig; ein Quartal mit Ausreißer (Nebenkostenguthaben);
 * - Leerstandsmeldungen mit Status und Freigabedatum für die meisten aktuellen Leerstände;
 * - zwei HV-Berichte als PDF: einer übernommen (Kontostand 31.10.2026 verweist darauf), einer
 *   hochgeladen, aber noch nicht ausgelesen (zum Ausprobieren der Auslese).
 *
 * Nur Ausgangsdaten; Summen, Reichweite und Fehlbeträge rechnet die App. Alles frei erfunden, „Demo“.
 * Läuft nach allen anderen Ergänzungen (liest Kredite, Buchungen und Planpositionen aus der Datenbank).
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { speichere } from "../../src/lib/dateispeicher";
import { dezimal, type Decimal } from "../../src/lib/geld";
import { CR_HEUTE } from "./cr-demo";
import { demoPdf } from "./demo-pdf";
import { monatsende, monatsNummer, testIban, zufall } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const geld = (w: Decimal) => w.toDecimalPlaces(2).toFixed(2);
const runde = (w: Decimal, auf: number) => w.dividedBy(auf).toDecimalPlaces(0).times(auf);
const deDatum = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const deBetrag = (w: Decimal) => {
  const [ganz, nach] = w.toFixed(2).split(".");
  return `${ganz.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${nach} €`;
};
const plusTage = (d: string, tage: number) => iso(new Date(tag(d).getTime() + tage * 86_400_000));

const HEUTE_NR = monatsNummer(CR_HEUTE);
/** letzter HV-Bericht (Stichtag 31.10.2026; der November-Bericht kommt erst im Dezember) */
const LETZTER_BERICHT = HEUTE_NR - 1;
const MONATE = 24;
const BANKEN = [
  { name: "Sparkasse (Demo)", blz: "99990101" },
  { name: "Volksbank (Demo)", blz: "99990202" },
  { name: "Commerzbank (Demo)", blz: "99990303" },
  { name: "Deutsche Bank (Demo)", blz: "99990404" },
] as const;

/** Gesellschaften, deren Zuflüsse den Kapitaldienst nicht decken (Anteil am Kapitaldienst je Quartal). */
const KNAPP: Record<string, number> = {
  "CR Mondhaus GmbH & Co. KG": 0.8,
  "CR Waldhof GmbH & Co. KG": 0.55,
  "CR Torhaus GmbH & Co. KG": 0.85,
  "CR Marktplatz GmbH & Co. KG": 0.9,
};
/** Gesellschaft, die zum 31.12.2026 einen Übertrag vom HV-Konto braucht (Kontostand 30.11.2026 laut Bank). */
const UEBERTRAG = { gesellschaft: "CR Mondhaus GmbH & Co. KG", kontostand: dezimal("2380.00") };
/** Gesellschaft mit einem Ausreißer-Quartal (Nebenkostenguthaben im 06/2026) */
const AUSREISSER = "CR Lindenpark GmbH & Co. KG";

export async function ergaenzeCrHvKonten(db: PrismaClient, mandantId: string, admin: { id: string; name: string }) {
  const z = zufall("cr-hv-konten");
  const ab = HEUTE_NR - MONATE + 1;
  const gesellschaften = await db.gesellschaft.findMany({
    where: { mandantId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      planpositionen: { select: { art: true, monat: true, betrag: true } },
      kredite: { select: { buchungen: { where: { art: { in: ["ZINS", "TILGUNG"] }, datum: { gt: tag(monatsende(HEUTE_NR - 12)), lte: tag(CR_HEUTE) } }, select: { betrag: true } } } },
      haeuser: {
        orderBy: { bezeichnung: "asc" },
        select: {
          id: true,
          bezeichnung: true,
          strasse: true,
          plz: true,
          ort: true,
          kaufdatum: true,
          verwaltungen: { where: { bis: null }, select: { hausverwaltungId: true, hausverwaltung: { select: { name: true } } } },
          einheiten: {
            orderBy: { bezeichnung: "asc" },
            select: { id: true, bezeichnung: true, art: true, mietverhaeltnisse: { select: { beginn: true, ende: true, sollMiete: true, rueckstand: true, kaution: true } } },
          },
        },
      },
    },
  });

  const konten: Prisma.HvKontoCreateManyInput[] = [];
  const staende: Prisma.HvKontostandCreateManyInput[] = [];
  const ueberweisungen: Prisma.HvUeberweisungCreateManyInput[] = [];
  const meldungen: Prisma.LeerstandsmeldungCreateManyInput[] = [];
  const berichtHaeuser: Array<{ kontoId: string; haus: (typeof gesellschaften)[number]["haeuser"][number]; iban: string; hv: string; einheitLeer: { bezeichnung: string } | null; standMonat: number; ueberweisung: { datum: string; betrag: Decimal } | null; werte: { betrag: Decimal; rueck: Decimal; kaution: Decimal } }> = [];
  let hausNr = 0;

  const aktivAm = (v: { beginn: Date; ende: Date | null }, datum: string) => iso(v.beginn) <= datum && (!v.ende || iso(v.ende) >= datum);
  const mieteAm = (h: (typeof gesellschaften)[number]["haeuser"][number], datum: string) =>
    h.einheiten.reduce((s, e) => e.mietverhaeltnisse.filter((v) => aktivAm(v, datum)).reduce((x, v) => x.plus(dezimal(v.sollMiete)), s), dezimal(0));

  for (const g of gesellschaften) {
    if (g.haeuser.length === 0) continue;
    const kdJahr = g.kredite.flatMap((k) => k.buchungen).reduce((s, b) => s.plus(dezimal(b.betrag)), dezimal(0));
    const kdQuartal = kdJahr.dividedBy(4);
    const abfluesse = g.planpositionen
      .filter((p) => p.art !== "EINNAHME" && monatsNummer(iso(p.monat)) > HEUTE_NR && monatsNummer(iso(p.monat)) <= HEUTE_NR + 12)
      .reduce((s, p) => s.plus(dezimal(p.betrag)), dezimal(0));
    const mieteMonat = g.haeuser.reduce((s, h) => s.plus(mieteAm(h, CR_HEUTE)), dezimal(0));
    // Zufluss je Quartal: Mieten abzüglich Bewirtschaftung (rund 82 %), mindestens so viel, dass Kapitaldienst
    // und geplante Ausschüttungen gedeckt sind; bei den knappen Gesellschaften bewusst darunter.
    const anteil = KNAPP[g.name];
    const zuflussQuartal = anteil !== undefined ? kdQuartal.times(anteil) : maxBetrag(mieteMonat.times(3).times("0.82"), kdQuartal.times("1.3").plus(abfluesse.dividedBy(2)));
    const gewichte = g.haeuser.map((h) => maxBetrag(mieteAm(h, CR_HEUTE), dezimal(1)));
    const summeGewichte = gewichte.reduce((a, b) => a.plus(b), dezimal(0));

    g.haeuser.forEach((h, i) => {
      hausNr++;
      const bank = BANKEN[hausNr % BANKEN.length];
      const iban = testIban(bank.blz, String(7_100_000_000 + hausNr * 1_731));
      const hv = h.verwaltungen[0];
      const kontoId = randomUUID();
      konten.push({
        id: kontoId, mandantId, hausId: h.id, bezeichnung: `Objektkonto ${h.bezeichnung}`, bank: bank.name, iban,
        hausverwaltungId: hv?.hausverwaltungId ?? null, notiz: "Demo-Daten",
      });
      const kaufNr = h.kaufdatum ? monatsNummer(iso(h.kaufdatum)) + 1 : ab;
      const start = Math.max(ab, kaufNr);
      const anteilHaus = gewichte[i].dividedBy(summeGewichte);
      const monatlich = runde(zuflussQuartal.dividedBy(3).times(anteilHaus), 10);

      // Überweisungen an die Gesellschaft (jeweils um den 15.), ab Kauf bzw. 24 Monate zurück
      for (let m = start; m <= HEUTE_NR; m++) {
        const datum = `${monatsende(m).slice(0, 8)}${String(12 + (hausNr % 6)).padStart(2, "0")}`;
        let betrag = runde(monatlich.times(z.ganz(94, 106)).dividedBy(100), 10);
        if (g.name === AUSREISSER && i === 0 && monatsende(m).startsWith("2026-06")) betrag = betrag.plus(runde(monatlich.times(4), 10));
        if (betrag.lessThanOrEqualTo(0)) continue;
        ueberweisungen.push({
          mandantId, hvKontoId: kontoId, gesellschaftId: g.id, datum: tag(datum), betrag: geld(betrag),
          verwendungszweck: g.name === AUSREISSER && i === 0 && monatsende(m).startsWith("2026-06") ? "Mietüberschuss + Nebenkostenguthaben 2025" : `Mietüberschuss ${monatsende(m).slice(5, 7)}/${monatsende(m).slice(0, 4)}`,
          quelle: `HV-Bericht ${deDatum(monatsende(m))} (Demo), Seite 2`, erfasstVonName: admin.name,
        });
      }

      // Kontostände laut HV-Bericht (Monatsende); Lücken: zwei Konten ohne Stand, jedes 13. Haus mit älterem Stand
      if (hausNr % 31 === 7) return;
      const bis = hausNr % 13 === 5 ? LETZTER_BERICHT - 2 : LETZTER_BERICHT;
      let letzter: { betrag: Decimal; rueck: Decimal; kaution: Decimal } | null = null;
      for (let m = start; m <= bis; m++) {
        const stichtag = monatsende(m);
        const miete = mieteAm(h, stichtag);
        const betrag = runde(miete.times(z.ganz(55, 125)).dividedBy(100).plus(1500), 10);
        const kaution = h.einheiten.reduce((s, e) => e.mietverhaeltnisse.filter((v) => aktivAm(v, stichtag) && v.kaution).reduce((x, v) => x.plus(dezimal(v.kaution!)), s), dezimal(0));
        const rueckAktuell = h.einheiten.reduce((s, e) => e.mietverhaeltnisse.filter((v) => aktivAm(v, CR_HEUTE)).reduce((x, v) => x.plus(dezimal(v.rueckstand)), s), dezimal(0));
        const rueck = m === bis ? rueckAktuell : runde(rueckAktuell.times(z.ganz(60, 130)).dividedBy(100), 10);
        staende.push({
          mandantId, hvKontoId: kontoId, stichtag: tag(stichtag), betrag: geld(betrag), mietrueckstaende: geld(rueck), kautionen: geld(kaution),
          quelle: `HV-Bericht ${deDatum(stichtag)} (Demo), Seite 1`, seite: 1, erfasstVonName: admin.name,
        });
        letzter = { betrag, rueck, kaution };
      }
      // HV-Berichte als PDF für zwei Häuser (der erste übernommen, der zweite noch auszulesen)
      if (letzter && berichtHaeuser.length < 2 && hv && bis === LETZTER_BERICHT && (berichtHaeuser.length === 0 ? hausNr >= 3 : hausNr >= 20)) {
        const leer = h.einheiten.find((e) => e.art !== "STELLPLATZ" && !e.mietverhaeltnisse.some((v) => aktivAm(v, CR_HEUTE))) ?? null;
        if (berichtHaeuser.length === 1 && !leer) return;
        const letzteUeb = ueberweisungen.filter((u) => u.hvKontoId === kontoId).at(-1);
        berichtHaeuser.push({
          kontoId, haus: h, iban, hv: hv.hausverwaltung.name, einheitLeer: leer, standMonat: berichtHaeuser.length === 0 ? LETZTER_BERICHT : HEUTE_NR, werte: letzter,
          ueberweisung: letzteUeb ? { datum: iso(letzteUeb.datum as Date), betrag: dezimal(letzteUeb.betrag as string) } : null,
        });
      }
    });

    // Leerstandsmeldungen für aktuelle Leerstände (Status und Freigabe laut HV); jede 9. ohne Meldung
    for (const h of g.haeuser) {
      for (const e of h.einheiten) {
        if (e.mietverhaeltnisse.some((v) => aktivAm(v, CR_HEUTE))) continue;
        const nr = meldungen.length + z.ganz(0, 1);
        if (nr % 9 === 4) continue;
        const ende = e.mietverhaeltnisse.map((v) => (v.ende ? iso(v.ende) : null)).filter((x): x is string => !!x && x < CR_HEUTE).sort().at(-1);
        const leerAb = ende ? plusTage(ende, 1) : plusTage(CR_HEUTE, -z.ganz(40, 200));
        const melde = (gemeldetAm: string, status: "IN_RENOVIERUNG" | "FREIGEGEBEN" | "IN_VERMARKTUNG" | "MIETVERTRAG_UNTERSCHRIEBEN", extra: { freigegebenAb?: string; einzugAb?: string } = {}) => {
          if (gemeldetAm > CR_HEUTE) return;
          meldungen.push({
            mandantId, einheitId: e.id, gemeldetAm: tag(gemeldetAm), status, freigegebenAb: extra.freigegebenAb ? tag(extra.freigegebenAb) : null,
            einzugAb: extra.einzugAb ? tag(extra.einzugAb) : null, quelle: `HV-Bericht ${deDatum(gemeldetAm)} (Demo)`, erfasstVonName: admin.name,
          });
        };
        const tageLeer = Math.round((tag(CR_HEUTE).getTime() - tag(leerAb).getTime()) / 86_400_000);
        const renovierung = Math.min(Math.max(14, Math.round(tageLeer * 0.4)), 90);
        const frei = plusTage(leerAb, renovierung);
        melde(plusTage(leerAb, 5), "IN_RENOVIERUNG");
        switch (nr % 5) {
          case 0: // noch in Renovierung, Freigabe geplant
            if (frei > CR_HEUTE) break;
            melde(plusTage(CR_HEUTE, -10), "IN_RENOVIERUNG", { freigegebenAb: plusTage(CR_HEUTE, 21) });
            break;
          case 1:
          case 2:
            melde(frei, "FREIGEGEBEN", { freigegebenAb: frei });
            break;
          case 3:
            melde(frei, "FREIGEGEBEN", { freigegebenAb: frei });
            melde(plusTage(frei, 10), "IN_VERMARKTUNG");
            break;
          case 4:
            melde(frei, "FREIGEGEBEN", { freigegebenAb: frei });
            melde(plusTage(CR_HEUTE, -6), "MIETVERTRAG_UNTERSCHRIEBEN", { einzugAb: "2027-01-01" });
            break;
        }
      }
    }
  }

  await db.hvKonto.createMany({ data: konten });
  for (let i = 0; i < staende.length; i += 2000) await db.hvKontostand.createMany({ data: staende.slice(i, i + 2000) });
  for (let i = 0; i < ueberweisungen.length; i += 2000) await db.hvUeberweisung.createMany({ data: ueberweisungen.slice(i, i + 2000) });
  await db.leerstandsmeldung.createMany({ data: meldungen });

  // Kontostand der Gesellschaft mit Übertragsbedarf: Bank meldet am 30.11.2026 nur noch wenig Guthaben
  const knapp = gesellschaften.find((g) => g.name === UEBERTRAG.gesellschaft);
  if (knapp) {
    const letzter = await db.bankkontostand.findFirst({ where: { mandantId, gesellschaftId: knapp.id, stichtag: tag(CR_HEUTE) }, orderBy: { betrag: "desc" } });
    if (letzter) await db.bankkontostand.update({ where: { id: letzter.id }, data: { betrag: geld(UEBERTRAG.kontostand), quelle: `${letzter.quelle ?? "Kontoauszug"} – nach Abbuchung Abschlag Dachsanierung (Demo)` } });
  }

  // HV-Berichte als PDF
  for (const [i, b] of berichtHaeuser.entries()) {
    const stichtag = monatsende(b.standMonat);
    const zeilen = [
      `Hausverwaltungsbericht (Demo) – ${b.hv}`,
      `Objekt: ${b.haus.bezeichnung}, ${b.haus.strasse ?? ""}, ${b.haus.plz ?? ""} ${b.haus.ort ?? ""}`,
      `Stichtag ${deDatum(stichtag)}`,
      `Objektkonto IBAN ${b.iban.replace(/(.{4})(?=.)/g, "$1 ")}`,
      "",
      `Kontostand Objektkonto: ${deBetrag(i === 0 ? b.werte.betrag : runde(b.werte.betrag.times("1.04"), 10))}`,
      `Mietrückstände gesamt: ${deBetrag(b.werte.rueck)}`,
      `Kautionen (Treuhandkonto): ${deBetrag(b.werte.kaution)}`,
      "",
      ...(b.ueberweisung ? [`Überweisung an Eigentümer am ${deDatum(b.ueberweisung.datum)}: ${deBetrag(b.ueberweisung.betrag)}`] : []),
      ...(b.einheitLeer ? [`Leerstand: ${b.einheitLeer.bezeichnung} – freigegeben ab ${deDatum(plusTage(CR_HEUTE, -20))}, in Vermarktung`] : []),
      "",
      "Alle Angaben frei erfunden (Demo).",
    ];
    const pdf = await demoPdf(`HV-Bericht ${deDatum(stichtag)} – ${b.haus.bezeichnung}`, zeilen);
    const speicherPfad = await speichere(mandantId, "dokumente", "pdf", pdf.bytes);
    const dokumentId = randomUUID();
    await db.dokument.create({
      data: {
        id: dokumentId, mandantId, titel: `HV-Bericht ${deDatum(stichtag)} – ${b.haus.bezeichnung}`, kategorie: "HV-Bericht", jahr: Number(stichtag.slice(0, 4)),
        dokumentDatum: tag(stichtag), speicherPfad, dateiname: `HV-Bericht_${stichtag}_${b.haus.bezeichnung.replace(/\W+/g, "_")}.pdf`, mimeType: "application/pdf",
        groesseBytes: pdf.bytes.length, pruefsumme: createHash("sha256").update(pdf.bytes).digest("hex"), bestaetigt: true, textQuelle: "PDF_TEXT",
        seitenAnzahl: pdf.seiten.length, hochgeladenVonId: admin.id, hausId: b.haus.id, absenderArt: "HAUSVERWALTUNG", absenderName: b.hv,
        seiten: { createMany: { data: pdf.seiten.map((text, n) => ({ mandantId, nummer: n + 1, text })) } },
      },
    });
    // Der erste Bericht ist übernommen: der Kontostand zum Stichtag verweist auf das Dokument
    if (i === 0) {
      await db.hvKontostand.updateMany({
        where: { hvKontoId: b.kontoId, stichtag: tag(stichtag) },
        data: { dokumentId, quelle: `HV-Bericht ${deDatum(stichtag)} – ${b.haus.bezeichnung}, Seite 1` },
      });
    }
  }
}

function maxBetrag(a: Decimal, b: Decimal): Decimal {
  return a.greaterThan(b) ? a : b;
}
