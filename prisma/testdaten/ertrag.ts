/**
 * Demo-Daten für NOI, NIY, WALT und Mietauslauf (beide Demo-Mandanten), alles frei erfunden:
 *
 * - Bewirtschaftungskosten (nicht umlagefähig) für alle Häuser mit Miete: je Kalenderjahr seit dem
 *   Kauf (höchstens sieben Jahre zurück) bis zum Vorjahr von „heute“, alle vier Kostenarten, Quelle
 *   „HV-Jahresabrechnung …“; ältere Jahre mit etwa 2,5 % Preissteigerung zurückgerechnet, Instandhaltung
 *   mit einzelnen größeren Jahren. Im Vorjahr gekaufte Häuser haben nur dieses Jahr, im laufenden Jahr
 *   gekaufte nur den Wirtschaftsplan des laufenden Jahres (kurze Historie, aber aktueller Wert).
 *   Lücken bei etwa 5 % der Häuser: Bei jedem 23. Haus fehlt die letzte Jahresabrechnung ganz, bei
 *   einem Haus im letzten Jahr eine Art; dort zählt das Vorjahr (NOI mit älterem Stichtag). Kein Haus
 *   bleibt ganz ohne Kosten, damit Gesellschaft, Portfolio und Übersicht immer einen NOI zeigen.
 * - Kaufnebenkosten für alle Häuser bis auf jedes 23. (Grunderwerbsteuer, Notar, Grundbuch, teils Makler).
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
 * Kaufnebenkosten für alle Häuser bis auf jedes 23. (nach Bezeichnung sortiert, Lücke ca. 5 %), 8–11 % des Kaufpreises.
 * Wird beim Anlegen der Häuser gesetzt (kein späteres Update, damit die Reihenfolge der Zeilen bleibt).
 */
export function demoKaufnebenkosten(haeuser: { bezeichnung: string; kaufpreis: unknown }[]): Map<string, { kaufnebenkosten: string; kaufnebenkostenQuelle: string }> {
  const sortiert = [...haeuser].sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung, "de"));
  const ergebnis = new Map<string, { kaufnebenkosten: string; kaufnebenkostenQuelle: string }>();
  for (const [i, h] of sortiert.entries()) {
    const kaufpreis = Number(String(h.kaufpreis ?? 0));
    if (!kaufpreis || i % 23 === 7) continue;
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

export interface DemoKostenZeile {
  jahr: number;
  art: (typeof ARTEN)[number];
  betrag: string;
  quelle: string;
  stichtag: Date;
}

/**
 * Bewirtschaftungskosten eines Hauses (Index i in der nach Bezeichnung sortierten Liste). Die beiden
 * letzten Vorjahre rechnen wie bisher (gleiche Beträge), ältere Jahre davon mit 2,5 % Preissteigerung
 * zurück. Leer, wenn das Haus keine Soll-Miete hat.
 */
export function demoBewirtschaftung(i: number, sollJahr: number, kaufdatum: string | null, heute: string): DemoKostenZeile[] {
  if (sollJahr <= 0) return [];
  const jahr = Number(heute.slice(0, 4));
  const kaufjahr = kaufdatum ? Number(kaufdatum.slice(0, 4)) : null;
  const kaufmonat = kaufdatum ? Number(kaufdatum.slice(5, 7)) : 1;
  // erstes Bewirtschaftungsjahr: Kaufjahr, bei Kauf ab Juli das Folgejahr (aber spätestens das Vorjahr,
  // damit auch die Ansicht „Stand zum 31.12. des Vorjahres“ Kosten hat); Kauf im laufenden Jahr: nur Plan
  const ab = kaufjahr === null ? jahr - 7 : kaufmonat >= 7 ? kaufjahr + 1 : kaufjahr;
  const erstes = kaufjahr !== null && kaufjahr >= jahr ? jahr : Math.min(Math.max(ab, jahr - 7), jahr - 1);
  const betrag = (j: number, art: (typeof ARTEN)[number]) => {
    const schwankung = 1 + (((i * 7 + j + art.length) % 9) - 4) / 50;
    const preis = j >= jahr - 2 ? 1 : Math.pow(1 / 1.025, jahr - 2 - j);
    // Instandhaltung: alle paar Jahre eine größere Maßnahme (Dach, Fassade, Leitungen)
    const gross = art === "INSTANDHALTUNG" && j < jahr - 2 && (i + j) % 4 === 0 ? 1.6 : 1;
    return rund((sollJahr * ANTEIL[art] * schwankung * preis * gross) / 1000, 10).toFixed(2);
  };
  if (erstes > jahr - 1) {
    // kürzlich gekauft: Wirtschaftsplan des laufenden Jahres
    const stichtag = kaufdatum && kaufdatum.slice(0, 4) === String(jahr) ? kaufdatum : `${jahr}-01-15`;
    return ARTEN.map((art) => ({ jahr, art, betrag: betrag(jahr - 1, art), quelle: `Wirtschaftsplan ${jahr} der Hausverwaltung (Demo)`, stichtag: tag(stichtag) }));
  }
  const zeilen: DemoKostenZeile[] = [];
  for (let j = erstes; j <= jahr - 1; j++) {
    // Lücke: bei jedem 23. Haus fehlt die letzte Jahresabrechnung (nur wenn es ein Vorjahr gibt)
    if (i % 23 === 5 && j === jahr - 1 && erstes < jahr - 1) continue;
    for (const art of ARTEN) {
      // ein Haus: im letzten Jahr fehlt „Sonstiges“ (Abrechnung noch offen)
      if (i === 3 && j === jahr - 1 && erstes < jahr - 1 && art === "SONSTIGES") continue;
      zeilen.push({ jahr: j, art, betrag: betrag(j, art), quelle: `HV-Jahresabrechnung ${j} (Demo)`, stichtag: tag(`${j + 1}-04-30`) });
    }
  }
  return zeilen;
}

/** Bewirtschaftungskosten je Haus seit dem Kauf (nur neue Zeilen) und Gewerbe-Mietenden. */
export async function ergaenzeErtrag(db: PrismaClient, mandantId: string, heute: string) {
  const haeuser = await db.haus.findMany({
    where: { mandantId },
    orderBy: { bezeichnung: "asc" },
    select: {
      id: true,
      kaufdatum: true,
      einheiten: { select: { art: true, mietverhaeltnisse: { select: { id: true, beginn: true, ende: true, sollMiete: true } } } },
    },
  });
  let kosten = 0;
  for (const [i, h] of haeuser.entries()) {
    const sollJahr = h.einheiten
      .flatMap((e) => e.mietverhaeltnisse)
      .filter((m) => iso(m.beginn) <= heute && (!m.ende || iso(m.ende) >= heute))
      .reduce((s, m) => s + Number(m.sollMiete) * 12, 0);
    const zeilen = demoBewirtschaftung(i, sollJahr, h.kaufdatum ? iso(h.kaufdatum) : null, heute);
    if (zeilen.length === 0) continue;
    await db.bewirtschaftungskosten.createMany({ data: zeilen.map((z) => ({ mandantId, hausId: h.id, ...z })) });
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
