/**
 * Ergänzung des Demo-Mandanten „CR Demo Immobilien GmbH“ für Kreditspiegel und Zinsanpassungen
 * (Carl, 01.12.2026): Im letzten vollständigen Monat (11/2026) gibt es eine Abweichung vom
 * Tilgungsplan, eine fehlende Tilgungsbuchung und eine Sondertilgung, im 09/2026 eine einmalige
 * Zinsabweichung (Monatsverlauf). Variable Kredite bekommen Zinsanpassungstermine, Floor und einen
 * Tilgungsplan der Bank; einer bleibt bewusst ohne Tilgungsplan, einer ohne erfassten Floor und
 * Abstand (dann aus dem Referenzzins abgeleitet).
 *
 * Läuft nach dem Schreiben der Kredite und vor den übrigen Ergänzungen. Alles frei erfunden, „Demo“.
 * Nur Ausgangsdaten (Buchungen, Konditionen, Tilgungspläne); Abweichungen rechnet die App.
 */
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { aufCent, dezimal, type Decimal } from "../../src/lib/geld";
import { CR_HEUTE, rundeAuf, variablerSatz } from "./cr-demo";
import { monatsende, monatsNummer } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const geld = (w: Decimal) => w.toFixed(2);
const d = (w: { toFixed(): string }) => dezimal(w.toFixed());

/** Monat des Kreditspiegels in der Demo (letzter vollständiger Monat) */
export const CR_SPIEGEL_MONAT = CR_HEUTE.slice(0, 7);
const ENDE = CR_HEUTE; // 30.11.2026
const SEPTEMBER = "2026-09-30";

export async function ergaenzeCrKreditspiegel(db: PrismaClient, mandantId: string) {
  const kredite = await db.kredit.findMany({
    where: { mandantId },
    orderBy: { kreditnummer: "asc" },
    select: {
      id: true, bezeichnung: true, kreditnummer: true, zinsArt: true, marge: true, ursprungsbetrag: true, auszahlungsdatum: true, laufzeitBis: true,
      ratenbetrag: true, sondertilgungRecht: true, sondertilgungWert: true,
      gesellschaft: { select: { notiz: true } },
      tilgungsplaene: { select: { id: true } },
      buchungen: { where: { art: { in: ["ZINS", "TILGUNG", "SONDERTILGUNG"] } }, orderBy: [{ datum: "asc" }], select: { id: true, datum: true, art: true, betrag: true, saldoNach: true } },
    },
  });
  const gesund = (k: (typeof kredite)[number]) => !k.gesellschaft.notiz?.startsWith("Demo-Szenario");
  const buchungIm = (k: (typeof kredite)[number], datum: string, art: "ZINS" | "TILGUNG") => k.buchungen.find((b) => iso(b.datum) === datum && b.art === art);
  const festMitPlan = kredite.filter((k) => k.zinsArt === "FEST" && k.tilgungsplaene.length > 0 && gesund(k) && buchungIm(k, ENDE, "ZINS") && buchungIm(k, ENDE, "TILGUNG"));

  // --- 1) Abweichung vom Plan im 11/2026: Bank berechnet 73,18 € mehr Zins, die Rate bleibt gleich (Tilgung entsprechend kleiner)
  const kA = festMitPlan[3];
  const plusZins = dezimal("73.18");
  {
    const z = buchungIm(kA, ENDE, "ZINS")!;
    const tl = buchungIm(kA, ENDE, "TILGUNG")!;
    await db.kreditbuchung.update({ where: { id: z.id }, data: { betrag: geld(d(z.betrag).plus(plusZins)), notiz: "Kontoauszug (Demo): Zins mit 31 statt 30 Zinstagen berechnet" } });
    await db.kreditbuchung.update({ where: { id: tl.id }, data: { betrag: geld(d(tl.betrag).minus(plusZins)), saldoNach: geld(d(tl.saldoNach!).plus(plusZins)), notiz: "Kontoauszug (Demo)" } });
  }

  // --- 2) Buchung fehlt im 11/2026: Tilgungsbuchung fehlt im Kontoauszug (nur der Zins ist gebucht)
  const kB = festMitPlan[11];
  await db.kreditbuchung.delete({ where: { id: buchungIm(kB, ENDE, "TILGUNG")!.id } });

  // --- 3) Sondertilgung im 11/2026 im Rahmen des vertraglichen Rechts (2 % des Ursprungsbetrags)
  const kC = festMitPlan.find((k, i) => i > 11 && k.sondertilgungRecht === "PROZENT" && k.sondertilgungWert && d(k.sondertilgungWert).greaterThanOrEqualTo(5))!;
  {
    const tl = buchungIm(kC, ENDE, "TILGUNG")!;
    const sonder = rundeAuf(d(kC.ursprungsbetrag).times(2).dividedBy(100), 1000);
    await db.kreditbuchung.create({
      data: { mandantId, kreditId: kC.id, datum: tag(ENDE), art: "SONDERTILGUNG", betrag: geld(sonder), saldoNach: geld(d(tl.saldoNach!).minus(sonder)), notiz: "Sondertilgung laut Kontoauszug (Demo)" },
    });
  }

  // --- 4) Einmalige Zinsabweichung im 09/2026 (Gebühr als Zins belastet, Tilgung korrekt): im Monatsverlauf sichtbar
  const kD = festMitPlan[20];
  {
    const z = buchungIm(kD, SEPTEMBER, "ZINS");
    if (z) await db.kreditbuchung.update({ where: { id: z.id }, data: { betrag: geld(d(z.betrag).plus("112.50")), notiz: "Kontoauszug (Demo): Kontoführungsentgelt mit dem Zins belastet" } });
  }

  // --- 5) Variable Kredite: Zinsanpassung, Floor, Tilgungsplan der Bank
  const variable = kredite.filter((k) => k.zinsArt === "VARIABEL");
  const heuteNr = monatsNummer(CR_HEUTE);
  const plaene: Prisma.TilgungsplanCreateManyInput[] = [];
  const zeilen: Prisma.TilgungsplanZeileCreateManyInput[] = [];
  const updates: Array<Promise<unknown>> = [];
  variable.forEach((k, i) => {
    const ohneAngaben = i === 1; // Floor und Abstand nicht erfasst: Abstand aus „3M-EURIBOR“ abgeleitet, Termine ab Auszahlung
    const ohnePlan = i === 2; // Tilgungsplan der Bank liegt nicht vor
    const auszahlung = iso(k.auszahlungsdatum!);
    // erster Anpassungstermin: ein bis drei Monate nach der Auszahlung am Monatsersten (verteilt die
    // Termine über Dezember, Januar und Februar), danach alle 3 Monate
    const ab = `${monatsende(monatsNummer(auszahlung) + 1 + (i % 3)).slice(0, 7)}-01`;
    updates.push(
      db.kredit.update({
        where: { id: k.id },
        data: ohneAngaben ? {} : { zinsanpassungMonate: 3, zinsanpassungAb: tag(ab), zinsFloor: "0.000000" },
      }),
    );
    if (ohnePlan || !k.marge || !k.ratenbetrag) return;
    // Plan der Bank: vergangene Monate wie gebucht (Zins mit dem jeweiligen Satz, Tilgung = Rate),
    // ab 12/2026 mit dem zuletzt festgestellten Satz bis zum Laufzeitende
    const planId = randomUUID();
    plaene.push({ id: planId, mandantId, kreditId: k.id, version: 1, gueltigAb: tag(auszahlung), bezeichnung: "Tilgungsplan der Bank (variabel, Stand letzte Zinsanpassung, Demo)" });
    const marge = d(k.marge);
    const rate = d(k.ratenbetrag);
    let rest = d(k.ursprungsbetrag);
    const ende = monatsNummer(iso(k.laufzeitBis!));
    for (let m = monatsNummer(auszahlung) + 1; m <= ende && rest.greaterThan(0); m++) {
      const satz = variablerSatz(marge, Math.min(m, heuteNr));
      const zins = aufCent(rest.times(satz).dividedBy(1200));
      const tilg = rate.greaterThan(rest) ? rest : rate;
      rest = rest.minus(tilg);
      zeilen.push({ mandantId, tilgungsplanId: planId, faelligAm: tag(monatsende(m)), zins: geld(zins), tilgung: geld(tilg), rate: geld(zins.plus(tilg)), restschuld: geld(rest) });
    }
  });
  await Promise.all(updates);
  await db.tilgungsplan.createMany({ data: plaene });
  for (let i = 0; i < zeilen.length; i += 5000) await db.tilgungsplanZeile.createMany({ data: zeilen.slice(i, i + 5000) });

  return { abweichung: kA.bezeichnung, buchungFehlt: kB.bezeichnung, sondertilgung: kC.bezeichnung, verlauf: kD.bezeichnung, variable: variable.length };
}
