/**
 * Ergänzung des Demo-Mandanten „CR Demo Immobilien GmbH“ für Gesellschaftskonten und die
 * Monatsende-Übersicht (Carl, 03.12.2026):
 *
 * - Bewegungen auf dem Gesellschaftskonto über 24 Monate, die nicht schon anderswo stehen:
 *   Steuer-Vorauszahlungen quartalsweise, Steuerberater (laufend je Quartal, Jahresabschluss im
 *   September), Asset-Management-Fee und Verwaltungspauschale laut Gebührenregel, Bankgebühren,
 *   Kaufpreiszahlungen bei Ankäufen, vereinzelt Gutachten/Rechtsberatung und Erstattungen.
 *   HV-Ausschüttungen (cr-demo-hvkonten.ts), Zins/Tilgung (Kreditbuchungen) und Einlagen/
 *   Ausschüttungen der Gesellschafter (Kapitalkonten) bleiben, wo sie sind, und zählen mit.
 * - Kontostände laut Kontoauszug zu jedem Monatsende (30.11.2024 bis 30.11.2026): Anfangsbestand
 *   plus alle Bewegungen, damit Rechnung und Kontoauszug übereinstimmen. Ausnahme ist die Datenlücke
 *   „Kontoauszüge Darlehen fehlen“ (Kreditbuchungen ab 09/2026 fehlen): Die Bank hat die Raten
 *   abgebucht, der Abgleich zeigt deshalb eine Abweichung in Höhe der fehlenden Buchungen.
 * - Szenarien (Ausblick bis 31.03.2027 und Reichweite): die meisten mit ausreichendem Puffer; bei
 *   einigen zehren Zins und Tilgung die HV-Ausschüttungen fast auf (ergibt sich aus Miete und
 *   Kapitaldienst); Übertrag nötig bei CR Mondhaus (Dachsanierung 02/2027), CR Marktplatz
 *   (variabler Kredit) und CR Hafenquartier (DSCR unter Covenant); CR Torhaus (sinkende Ist-Miete)
 *   reicht noch etwa drei Quartale. Schuldenstand, Kapitaldienst und DSCR ändern sich dadurch nicht.
 *
 * Nur Ausgangsdaten; Kontostände je Monat, Abgleich, Ausblick und Reichweite rechnet die App.
 * Alles frei erfunden, „Demo“. Läuft nach cr-demo-hvkonten.ts.
 */
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { dezimal, type Decimal } from "../../src/lib/geld";
import { CR_HEUTE } from "./cr-demo";
import { monatsende, monatsNummer, zufall } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const geld = (w: Decimal) => w.toDecimalPlaces(2).toFixed(2);
const runde = (w: Decimal, auf: number) => w.dividedBy(auf).toDecimalPlaces(0).times(auf);
const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((s, x) => s.plus(x), NULL);

const HEUTE_NR = monatsNummer(CR_HEUTE);
const MONATE = 24;
const AB = HEUTE_NR - MONATE + 1;
/** Monatsnummer im Jahr (0 = Januar) */
const imJahr = (m: number) => ((m % 12) + 12) % 12;
const tagIm = (m: number, t: number) => `${monatsende(m).slice(0, 8)}${String(t).padStart(2, "0")}`;

type Szenario = { art: "uebertrag" | "reichweite"; /** Anteil der Soll-Miete, den die HV ausschüttet */ hvAnteil?: string; /** fester Stand am 30.11.2026 */ stand?: number; /** Stand = Faktor × monatlicher Fehlbetrag */ faktor?: number };

/** Szenarien der Monatsende-Übersicht (alle anderen: HV schüttet rund 80 % der Soll-Miete aus). */
export const KONTO_SZENARIEN: Record<string, Szenario> = {
  // Dachsanierung 02/2027 (Planposition), Kontostand niedrig
  "CR Mondhaus GmbH & Co. KG": { art: "uebertrag", stand: 46_380 },
  // variabler Kredit ohne Zinssicherung: Zinsen über den Ausschüttungen
  "CR Marktplatz GmbH & Co. KG": { art: "uebertrag", faktor: 2 },
  // DSCR unter Covenant: Kapitaldienst über den Ausschüttungen
  "CR Hafenquartier GmbH & Co. KG": { art: "uebertrag", faktor: 1.6 },
  // sinkende Ist-Miete (Minderungen): Guthaben reicht noch etwa drei Quartale
  "CR Torhaus GmbH & Co. KG": { art: "reichweite", hvAnteil: "0.72", faktor: 11 },
};

/** Anteil der Soll-Miete, den die Hausverwaltung je Monat ausschüttet (Miete − Bewirtschaftung). */
export const hvAnteil = (gesellschaft: string) => KONTO_SZENARIEN[gesellschaft]?.hvAnteil ?? "0.80";

const SONSTIGES = [
  { text: "Wertgutachten für die Bank (Demo)", min: 1800, max: 4800 },
  { text: "Rechtsberatung Mietrecht (Demo)", min: 900, max: 2600 },
  { text: "Notar: Grundschuldbestellung (Demo)", min: 1200, max: 3400 },
  { text: "Prüfung Nebenkostenabrechnung (Demo)", min: 700, max: 1900 },
] as const;

export async function ergaenzeCrKonten(db: PrismaClient, mandantId: string, admin: { name: string }) {
  const gesellschaften = await db.gesellschaft.findMany({
    where: { mandantId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      kontostaende: { orderBy: { stichtag: "desc" }, select: { konto: true, stichtag: true, betrag: true } },
      gebuehrenregeln: { select: { bezeichnung: true, bemessung: true, satzProzent: true, abrechnung: true } },
      kredite: { select: { id: true, bezeichnung: true, auszahlungsdatum: true, laufzeitBis: true, buchungen: { select: { datum: true, art: true, betrag: true } } } },
      gesellschafter: { select: { bewegungen: { where: { datum: { not: null } }, select: { datum: true, art: true, betrag: true } } } },
      hvUeberweisungen: { select: { datum: true, betrag: true } },
      haeuser: {
        select: {
          bezeichnung: true,
          kaufpreis: true,
          kaufdatum: true,
          verkehrswerte: { select: { stichtag: true, wert: true } },
          einheiten: { select: { mietverhaeltnisse: { select: { beginn: true, ende: true, sollMiete: true } } } },
        },
      },
    },
  });

  const bewegungen: Prisma.KontobewegungCreateManyInput[] = [];
  const staende: Prisma.BankkontostandCreateManyInput[] = [];
  const plan: Prisma.PlanpositionCreateManyInput[] = [];
  const quelle = (m: number) => `Kontoauszug ${monatsende(m).slice(5, 7)}/${monatsende(m).slice(0, 4)} (Demo)`;

  for (const g of gesellschaften) {
    if (g.haeuser.length === 0 && g.kredite.length === 0) continue;
    const z = zufall(`cr-konten-${g.name}`);
    const szenario = KONTO_SZENARIEN[g.name];
    const imBestand = (m: number) => g.haeuser.filter((h) => !h.kaufdatum || monatsNummer(iso(h.kaufdatum)) < m);
    const mieteAm = (datum: string, haeuser = g.haeuser) =>
      summe(haeuser.flatMap((h) => h.einheiten.flatMap((e) => e.mietverhaeltnisse.filter((v) => iso(v.beginn) <= datum && (!v.ende || iso(v.ende) >= datum)).map((v) => dezimal(v.sollMiete.toString())))));
    const wertAm = (m: number) =>
      summe(
        imBestand(m).map((h) => {
          const w = h.verkehrswerte.filter((v) => iso(v.stichtag) <= monatsende(m)).sort((a, b) => b.stichtag.getTime() - a.stichtag.getTime())[0];
          return dezimal((w?.wert ?? h.kaufpreis ?? 0).toString());
        }),
      );
    // Steuern: Kapitaldienst nahe an den Ausschüttungen → kaum Gewinn, kaum Vorauszahlung
    const mieteHeute = mieteAm(CR_HEUTE);
    const kdHeute = summe(g.kredite.flatMap((k) => k.buchungen.filter((b) => (b.art === "ZINS" || b.art === "TILGUNG") && monatsNummer(iso(b.datum)) > HEUTE_NR - 3).map((b) => dezimal(b.betrag.toString())))).dividedBy(3);
    const steuerSatz = szenario || mieteHeute.times("0.8").lessThan(kdHeute.times("1.1")) ? "0.008" : "0.03";
    const gmbh = g.name.endsWith("GmbH");
    const neu = (datum: string, art: Prisma.KontobewegungCreateManyInput["art"], betrag: Decimal, bezeichnung: string, q?: string) => {
      if (betrag.lessThanOrEqualTo(0) || datum > CR_HEUTE || monatsNummer(datum) < AB) return;
      bewegungen.push({ mandantId, gesellschaftId: g.id, datum: tag(datum), art, betrag: geld(betrag), bezeichnung, quelle: q ?? quelle(monatsNummer(datum)), erfasstVonName: admin.name });
    };

    const jahrFaktor = new Map<number, Decimal>();
    for (let m = AB; m <= HEUTE_NR; m++) {
      const jahr = Number(monatsende(m).slice(0, 4));
      if (!jahrFaktor.has(jahr)) jahrFaktor.set(jahr, dezimal(z.ganz(90, 115)).dividedBy(100));
      const bestand = imBestand(m);
      const nH = Math.max(1, bestand.length);
      const mj = imJahr(m);
      const q = Math.floor(mj / 3) + 1;
      // Steuer-Vorauszahlungen am 10.03., 10.06., 10.09., 10.12.
      if (mj % 3 === 2 && bestand.length)
        neu(tagIm(m, 10), "STEUER", runde(mieteAm(monatsende(m), bestand).times(3).times(steuerSatz).times(jahrFaktor.get(jahr)!), 10), `${gmbh ? "Körperschaft- und Gewerbesteuer" : "Gewerbesteuer"}-Vorauszahlung Q${q}/${jahr}`);
      // Steuerberater: laufende Buchhaltung für das Vorquartal, Jahresabschluss im September
      if (mj % 3 === 0) neu(tagIm(m, 20), "STEUERBERATER", dezimal(380 + 140 * nH).times(z.ganz(96, 104)).dividedBy(100).toDecimalPlaces(2), `Steuerberater: Finanzbuchhaltung Q${q === 1 ? 4 : q - 1}/${q === 1 ? jahr - 1 : jahr}`);
      if (mj === 8) neu(tagIm(m, 25), "STEUERBERATER", dezimal(2200 + 650 * nH).times(z.ganz(95, 110)).dividedBy(100).toDecimalPlaces(2), `Steuerberater: Jahresabschluss und Steuererklärungen ${jahr - 1}`);
      // Gebühren laut Gebührenregel (Asset-Management-Fee quartalsweise, Verwaltungspauschale monatlich)
      for (const r of g.gebuehrenregeln) {
        const satz = dezimal(r.satzProzent?.toString() ?? 0).dividedBy(100);
        if (r.bemessung === "VERKEHRSWERT" && r.abrechnung === "QUARTALSWEISE" && mj % 3 === 0) neu(tagIm(m, 5), "AM_FEE", wertAm(m).times(satz).dividedBy(4).toDecimalPlaces(2), `${r.bezeichnung} Q${q}/${jahr}`);
        if (r.bemessung === "SOLLMIETE_JAHR" && r.abrechnung === "MONATLICH") neu(tagIm(m, 5), "AM_FEE", mieteAm(monatsende(m), bestand).times(satz).toDecimalPlaces(2), `${r.bezeichnung} ${monatsende(m).slice(5, 7)}/${jahr}`);
      }
      // Kontoführung und Buchungsposten
      neu(monatsende(m), "BANKGEBUEHR", dezimal(1990 + 450 * g.kredite.length + z.ganz(0, 300)).dividedBy(100), "Kontoführung und Buchungsposten");
    }
    // Ankäufe: Kaufpreis und Erwerbsnebenkosten (8 %) zum Kaufdatum
    for (const h of g.haeuser)
      if (h.kaufdatum && h.kaufpreis && monatsNummer(iso(h.kaufdatum)) >= AB) neu(iso(h.kaufdatum), "INVESTITION", dezimal(h.kaufpreis.toString()).times("1.08"), `Kaufpreis und Erwerbsnebenkosten ${h.bezeichnung}`, "Notaranderkonto, Abrechnung des Notars (Demo)");
    // vereinzelt sonstige Rechnungen und Erstattungen
    for (const jahr of [2025, 2026]) {
      if (z.chance(40)) {
        const s = z.waehle(SONSTIGES);
        neu(`${jahr}-${String(z.ganz(2, 10)).padStart(2, "0")}-${String(z.ganz(3, 27)).padStart(2, "0")}`, "SONSTIGE_AUSGABE", dezimal(z.ganz(s.min, s.max)), s.text);
      }
      if (z.chance(12)) neu(`${jahr}-${String(z.ganz(4, 9)).padStart(2, "0")}-${String(z.ganz(3, 27)).padStart(2, "0")}`, "SONSTIGE_EINNAHME", dezimal(z.ganz(400, 2500)), `Erstattung Gewerbesteuer ${jahr - 1} laut Bescheid (Demo)`);
    }

    // Alle Zahlungen über das Gesellschaftskonto je Datum (Vorzeichen: + Zufluss, − Abfluss)
    const flüsse: Array<{ datum: string; betrag: Decimal }> = [];
    for (const b of bewegungen.filter((x) => x.gesellschaftId === g.id))
      flüsse.push({ datum: iso(b.datum as Date), betrag: b.art === "SONSTIGE_EINNAHME" ? dezimal(b.betrag as string) : dezimal(b.betrag as string).negated() });
    for (const u of g.hvUeberweisungen) flüsse.push({ datum: iso(u.datum), betrag: dezimal(u.betrag.toString()) });
    for (const gs of g.gesellschafter) for (const b of gs.bewegungen) flüsse.push({ datum: iso(b.datum!), betrag: b.art === "EINLAGE" ? dezimal(b.betrag.toString()) : dezimal(b.betrag.toString()).negated() });
    for (const k of g.kredite) {
      for (const b of k.buchungen) {
        const w = dezimal(b.betrag.toString());
        if (b.art === "AUSZAHLUNG") flüsse.push({ datum: iso(b.datum), betrag: w });
        else if (b.art !== "SONSTIGES") flüsse.push({ datum: iso(b.datum), betrag: w.negated() });
      }
      // Datenlücke „Kontoauszüge Darlehen fehlen“: Rate von der Bank abgebucht, Kreditbuchung fehlt
      const raten = k.buchungen.filter((b) => b.art === "ZINS" || b.art === "TILGUNG");
      const letzterMonat = Math.max(...raten.map((b) => monatsNummer(iso(b.datum))));
      if (raten.length && letzterMonat < HEUTE_NR && (!k.laufzeitBis || iso(k.laufzeitBis) > CR_HEUTE)) {
        const rate = summe(raten.filter((b) => monatsNummer(iso(b.datum)) > letzterMonat - 3).map((b) => dezimal(b.betrag.toString()))).dividedBy(3).toDecimalPlaces(2);
        for (let m = letzterMonat + 1; m <= HEUTE_NR; m++) flüsse.push({ datum: monatsende(m), betrag: rate.negated() });
      }
    }
    const saldoBis = (m: number) => summe(flüsse.filter((f) => f.datum > monatsende(AB - 1) && f.datum <= monatsende(m)).map((f) => f.betrag));

    // Stand am 30.11.2026: bisheriger Kontostand bzw. laut Szenario
    const bisher = g.kontostaende.find((k) => iso(k.stichtag) === CR_HEUTE);
    const konto = bisher?.konto ?? g.kontostaende[0]?.konto ?? "Geschäftskonto (Demo)";
    let ziel = dezimal(bisher?.betrag.toString() ?? 50_000);
    if (szenario?.stand !== undefined) ziel = dezimal(szenario.stand);
    else if (szenario?.faktor !== undefined) {
      // monatlicher Fehlbetrag wie im Ausblick: Kapitaldienst + laufende Ausgaben − Ø HV-Ausschüttung
      const letzte12 = (datum: string) => monatsNummer(datum) > HEUTE_NR - 12;
      const hvMonat = summe(g.hvUeberweisungen.filter((u) => letzte12(iso(u.datum))).map((u) => dezimal(u.betrag.toString()))).dividedBy(12);
      const kosten = summe(bewegungen.filter((b) => b.gesellschaftId === g.id && b.art !== "SONSTIGE_EINNAHME" && letzte12(iso(b.datum as Date))).map((b) => dezimal(b.betrag as string))).dividedBy(12);
      const fehl = kdHeute.plus(kosten).minus(hvMonat);
      ziel = runde(fehl.greaterThan(0) ? fehl.times(szenario.faktor) : dezimal(5000), 10);
    }
    // Anfangsbestand 30.11.2024; nie unter einer Untergrenze (sonst wird alles angehoben)
    let anfang = ziel.minus(saldoBis(HEUTE_NR));
    const verlauf = (a: Decimal) => Array.from({ length: MONATE }, (_, i) => a.plus(saldoBis(AB + i)));
    const untergrenze = dezimal(szenario ? 3000 : 15_000);
    const tiefster = verlauf(anfang).reduce((t, x) => (x.lessThan(t) ? x : t), anfang);
    if (tiefster.lessThan(untergrenze)) anfang = anfang.plus(untergrenze.minus(tiefster));
    staende.push({ mandantId, gesellschaftId: g.id, konto, stichtag: tag(monatsende(AB - 1)), betrag: geld(anfang), quelle: quelle(AB - 1) });
    verlauf(anfang).forEach((b, i) => staende.push({ mandantId, gesellschaftId: g.id, konto, stichtag: tag(monatsende(AB + i)), betrag: geld(b), quelle: quelle(AB + i) }));

    // Geplante Steuer-Vorauszahlung laut Bescheid (ersetzt im Ausblick den Durchschnitt)
    if (!szenario && z.chance(15)) {
      const letzte = bewegungen.filter((b) => b.gesellschaftId === g.id && b.art === "STEUER").at(-1);
      if (letzte)
        plan.push({ mandantId, gesellschaftId: g.id, art: "AUSGABE", kontoArt: "STEUER", monat: tag("2027-03-01"), betrag: geld(runde(dezimal(letzte.betrag as string).times("1.35"), 10)), bezeichnung: "Steuer-Vorauszahlung Q1/2027 laut neuem Bescheid (Demo)", quelle: "Vorauszahlungsbescheid vom 14.11.2026 (Demo)" });
    }
  }

  await db.bankkontostand.deleteMany({ where: { mandantId } });
  for (let i = 0; i < staende.length; i += 2000) await db.bankkontostand.createMany({ data: staende.slice(i, i + 2000) });
  for (let i = 0; i < bewegungen.length; i += 2000) await db.kontobewegung.createMany({ data: bewegungen.slice(i, i + 2000) });
  if (plan.length) await db.planposition.createMany({ data: plan });
}
