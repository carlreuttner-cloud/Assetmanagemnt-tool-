/**
 * Demo-Daten für NOI, NIY, WALT und Mietauslauf (beide Demo-Mandanten), alles frei erfunden:
 *
 * - Bewirtschaftungskosten (nicht umlagefähig) für die meisten Häuser: die zwei letzten
 *   Kalenderjahre vor „heute“, alle vier Kostenarten, Quelle „HV-Jahresabrechnung …“. Bei etwa
 *   jedem 16. Haus fehlen sie ganz (NOI bleibt unbekannt), bei einem Haus fehlt im letzten Jahr
 *   eine Art (dann zählt das Vorjahr).
 * - Kaufnebenkosten für etwa die Hälfte der Häuser (Grunderwerbsteuer, Notar, Grundbuch, teils Makler).
 * - Gewerbemieter mit gestaffeltem Mietende (einer läuft in 8 Monaten aus, einige bleiben
 *   unbefristet), zwei davon mit Verlängerungsoption.
 *
 * Kaufnebenkosten werden schon beim Anlegen der Häuser gesetzt (kein Update danach, damit die
 * Reihenfolge der Häuser in der Datenbank und damit aller Listen gleich bleibt). Bestehende Mieten,
 * Flächen und Werte ändern sich nicht.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

const ARTEN = ["VERWALTUNG", "INSTANDHALTUNG", "BETRIEBSKOSTEN", "SONSTIGES"] as const;
/** Anteil an der Soll-Jahresnettokaltmiete in Promille je Kostenart */
const ANTEIL: Record<(typeof ARTEN)[number], number> = { VERWALTUNG: 45, INSTANDHALTUNG: 85, BETRIEBSKOSTEN: 18, SONSTIGES: 9 };
/** Mietende der Gewerbemieter in Monaten ab heute (null = bleibt unbefristet) */
const GEWERBE_ENDE: (number | null)[] = [8, 22, null, 34, 47, 60, null, 75, 16, 90, null, 41];

const tag = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const rund = (x: number, auf: number) => Math.round(x / auf) * auf;
function plusMonate(isoDatum: string, monate: number): string {
  const d = tag(isoDatum);
  const ziel = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + monate + 1, 0));
  return iso(ziel);
}

/**
 * Kaufnebenkosten für jedes zweite Haus (nach Bezeichnung sortiert), 8–11 % des Kaufpreises.
 * Wird beim Anlegen der Häuser gesetzt (kein späteres Update, damit die Reihenfolge der Zeilen bleibt).
 */
export function demoKaufnebenkosten(haeuser: { bezeichnung: string; kaufpreis: unknown }[]): Map<string, { kaufnebenkosten: string; kaufnebenkostenQuelle: string }> {
  const sortiert = [...haeuser].sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung, "de"));
  const ergebnis = new Map<string, { kaufnebenkosten: string; kaufnebenkostenQuelle: string }>();
  for (const [i, h] of sortiert.entries()) {
    const kaufpreis = Number(String(h.kaufpreis ?? 0));
    if (!kaufpreis || i % 2 !== 0) continue;
    ergebnis.set(h.bezeichnung, { kaufnebenkosten: rund((kaufpreis * (8 + (i % 4))) / 100, 100).toFixed(2), kaufnebenkostenQuelle: "Notarabrechnung und Grunderwerbsteuerbescheid (Demo)" });
  }
  return ergebnis;
}

/**
 * Gestaffelte Mietenden für laufende unbefristete Gewerbemietverträge (einer läuft in 8 Monaten aus,
 * einige bleiben unbefristet, zwei mit Verlängerungsoption). Schlüssel: frei wählbare Kennung je Vertrag;
 * sortiert wird nach Haus und Einheit.
 */
export function demoGewerbeEnden(vertraege: { schluessel: string; name: string }[], heute: string): Map<string, { ende: Date; optionEnde: Date | null }> {
  const sortiert = [...vertraege].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const ergebnis = new Map<string, { ende: Date; optionEnde: Date | null }>();
  for (const [i, v] of sortiert.entries()) {
    const monate = GEWERBE_ENDE[i % GEWERBE_ENDE.length];
    if (monate === null) continue;
    const ende = plusMonate(heute, monate + Math.floor(i / GEWERBE_ENDE.length) * 3);
    ergebnis.set(v.schluessel, { ende: tag(ende), optionEnde: i === 1 || i === 4 ? tag(plusMonate(ende, 60)) : null });
  }
  return ergebnis;
}

/** Bewirtschaftungskosten der zwei letzten Kalenderjahre vor „heute“ (nur neue Zeilen) und Gewerbe-Mietenden. */
export async function ergaenzeErtrag(db: PrismaClient, mandantId: string, heute: string) {
  const jahr = Number(heute.slice(0, 4));
  const haeuser = await db.haus.findMany({
    where: { mandantId },
    orderBy: { bezeichnung: "asc" },
    select: {
      id: true,
      einheiten: { select: { art: true, mietverhaeltnisse: { select: { id: true, beginn: true, ende: true, sollMiete: true } } } },
    },
  });
  let kosten = 0;
  for (const [i, h] of haeuser.entries()) {
    const sollJahr = h.einheiten
      .flatMap((e) => e.mietverhaeltnisse)
      .filter((m) => iso(m.beginn) <= heute && (!m.ende || iso(m.ende) >= heute))
      .reduce((s, m) => s + Number(m.sollMiete) * 12, 0);
    if (i % 16 === 5 || sollJahr === 0) continue;
    const daten = [];
    for (const j of [jahr - 2, jahr - 1]) {
      for (const art of ARTEN) {
        // ein Haus: im letzten Jahr fehlt „Sonstiges“ (Abrechnung noch offen)
        if (i === 3 && j === jahr - 1 && art === "SONSTIGES") continue;
        const schwankung = 1 + (((i * 7 + j + art.length) % 9) - 4) / 50;
        daten.push({
          mandantId,
          hausId: h.id,
          jahr: j,
          art,
          betrag: rund((sollJahr * ANTEIL[art] * schwankung) / 1000, 10).toFixed(2),
          quelle: `HV-Jahresabrechnung ${j} (Demo)`,
          stichtag: tag(`${j + 1}-04-30`),
        });
      }
    }
    await db.bewirtschaftungskosten.createMany({ data: daten });
    kosten++;
  }

  // Gewerbemieter: gestaffelte Mietenden für laufende unbefristete Verträge. Erst hier gesetzt, damit
  // vorher laufende Ergänzungen (z. B. Indexmieten) dieselben Verträge wählen wie bisher.
  const gewerbe = await db.mietverhaeltnis.findMany({
    where: { mandantId, ende: null, beginn: { lte: tag(heute) }, einheit: { art: "GEWERBE" } },
    select: { id: true, einheit: { select: { bezeichnung: true, haus: { select: { bezeichnung: true } } } } },
  });
  const enden = demoGewerbeEnden(
    gewerbe.map((m) => ({ schluessel: m.id, name: m.einheit.haus.bezeichnung + m.einheit.bezeichnung })),
    heute,
  );
  for (const [id, daten] of enden) await db.mietverhaeltnis.update({ where: { id }, data: daten });
  return { kosten, befristet: enden.size };
}
