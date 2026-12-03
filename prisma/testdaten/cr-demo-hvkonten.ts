/**
 * Ergänzung des Demo-Mandanten „CR Demo Immobilien GmbH“ für HV-Konten, Kapitaldienst zum
 * Quartalsende, Reichweite und Leerstands-Status (Carl, 02.12.2026):
 *
 * - je Haus ein HV-Konto (Bank, IBAN, Hausverwaltung) mit Kontoständen zum Monatsende laut HV-Bericht
 *   (24 Monate bis 30.11.2026; einzelne Häuser nur bis 30.09.2026 = älter als 45 Tage; zwei Konten
 *   ohne Stand als Datenlücke), dazu Mietrückstände und Kautionen. Der Stand wächst über das Quartal
 *   (Miete − Bewirtschaftung) und sinkt nach der Ausschüttung wieder auf die Rücklage;
 * - Ausschüttungen der Hausverwaltungen an die Gesellschaften quartalsweise (um den 15. im Monat nach
 *   Quartalsende) über 24 Monate: Miete − Bewirtschaftung (rund 80 % der Soll-Miete) mit leichten
 *   Schwankungen und zwei Ausreißern (Nebenkostenguthaben, Dachreparatur); siehe auch
 *   cr-demo-konten.ts (Szenarien der Monatsende-Übersicht, Carl 03.12.2026);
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
import { hvAnteil } from "./cr-demo-konten";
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
/** letzter HV-Bericht (Stichtag 30.11.2026) */
const LETZTER_BERICHT = HEUTE_NR;
const MONATE = 24;
const BANKEN = [
  { name: "Sparkasse (Demo)", blz: "99990101" },
  { name: "Volksbank (Demo)", blz: "99990202" },
  { name: "Commerzbank (Demo)", blz: "99990303" },
  { name: "Deutsche Bank (Demo)", blz: "99990404" },
] as const;

/** Gesellschaften mit Ausreißer-Ausschüttung: Faktor auf die Ausschüttung des ersten Hauses im Monat */
const AUSREISSER: Record<string, { monat: string; faktor: string; zweck: string }> = {
  "CR Lindenpark GmbH & Co. KG": { monat: "2026-07", faktor: "2.4", zweck: "Mietüberschuss Q2/2026 + Nebenkostenguthaben 2025" },
  "CR Elbblick GmbH & Co. KG": { monat: "2026-04", faktor: "0.35", zweck: "Mietüberschuss Q1/2026 abzgl. Dachreparatur (Sturmschaden)" },
};

export async function ergaenzeCrHvKonten(db: PrismaClient, mandantId: string, admin: { id: string; name: string }) {
  const z = zufall("cr-hv-konten");
  const ab = HEUTE_NR - MONATE + 1;
  const gesellschaften = await db.gesellschaft.findMany({
    where: { mandantId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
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
      // Ausschüttung je Monat Miete − Bewirtschaftung (Anteil laut Szenario, sonst rund 80 %)
      const anteil = dezimal(hvAnteil(g.name)).plus(dezimal(z.ganz(-2, 2)).dividedBy(100));
      const ueberschussMonat = (m: number) => mieteAm(h, monatsende(m)).times(anteil);
      const ruecklage = runde(mieteAm(h, CR_HEUTE).times(z.ganz(90, 140)).dividedBy(100).plus(1500), 10);
      const tagImMonat = String(12 + (hausNr % 6)).padStart(2, "0");

      // Ausschüttungen an die Gesellschaft quartalsweise im Monat nach Quartalsende (für das Vorquartal)
      for (let m = start; m <= HEUTE_NR; m++) {
        if (m % 3 !== 0) continue;
        const monate = [m - 3, m - 2, m - 1].filter((x) => x >= kaufNr);
        if (monate.length === 0) continue;
        const datum = `${monatsende(m).slice(0, 8)}${tagImMonat}`;
        let betrag = runde(monate.reduce((s, x) => s.plus(ueberschussMonat(x)), dezimal(0)).times(z.ganz(95, 105)).dividedBy(100), 10);
        const aus = AUSREISSER[g.name];
        const ausreisser = aus && i === 0 && monatsende(m).startsWith(aus.monat);
        if (ausreisser) betrag = runde(betrag.times(aus.faktor), 10);
        if (betrag.lessThanOrEqualTo(0)) continue;
        const q = Math.floor(((m - 1) % 12) / 3) + 1;
        ueberweisungen.push({
          mandantId, hvKontoId: kontoId, gesellschaftId: g.id, datum: tag(datum), betrag: geld(betrag),
          verwendungszweck: ausreisser ? aus.zweck : `Mietüberschuss Q${q}/${monatsende(m - 1).slice(0, 4)}`,
          quelle: `HV-Bericht ${deDatum(monatsende(m))} (Demo), Seite 2`, erfasstVonName: admin.name,
        });
      }

      // Kontostände laut HV-Bericht (Monatsende): Rücklage + Überschuss seit der letzten Ausschüttung;
      // Lücken: zwei Konten ohne Stand, jedes 13. Haus mit älterem Stand
      if (hausNr % 31 === 7) return;
      const bis = hausNr % 13 === 5 ? LETZTER_BERICHT - 2 : LETZTER_BERICHT;
      let letzter: { betrag: Decimal; rueck: Decimal; kaution: Decimal } | null = null;
      for (let m = start; m <= bis; m++) {
        const stichtag = monatsende(m);
        const seitAusschuettung = (m % 3) + 1;
        const angespart = [...Array(seitAusschuettung).keys()].map((k) => m - k).filter((x) => x >= kaufNr).reduce((s, x) => s.plus(ueberschussMonat(x)), dezimal(0));
        const betrag = runde(ruecklage.plus(angespart).times(z.ganz(92, 108)).dividedBy(100), 10);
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
        // Der zweite Bericht ist noch nicht ausgelesen: sein Stand fehlt noch in den Daten.
        if (berichtHaeuser.length === 1) for (let k = staende.length - 1; k >= 0; k--) if (staende[k].hvKontoId === kontoId && iso(staende[k].stichtag as Date) === monatsende(HEUTE_NR)) staende.splice(k, 1);
        const letzteUeb = ueberweisungen.filter((u) => u.hvKontoId === kontoId).at(-1);
        berichtHaeuser.push({
          kontoId, haus: h, iban, hv: hv.hausverwaltung.name, einheitLeer: leer, standMonat: LETZTER_BERICHT, werte: letzter,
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

