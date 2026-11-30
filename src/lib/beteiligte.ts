/**
 * Übersicht der Beteiligten (natürliche Personen, Stiftungen, Unternehmen, nicht zugeordnete Gesellschafter):
 * Beteiligungen, Einzahlungen, bisherige Rückflüsse und erwartete Auszahlung bei Exit.
 * Reine Funktionen; die Exit-Werte kommen aus dem Verkaufs-Waterfall, nichts wird geschätzt.
 */
import { dezimal, type Decimal } from "@/lib/geld";
import type { Kontosummen } from "@/lib/kapitalkonto";
import type { GesellschafterAnteil, Luecke } from "@/lib/waterfall";

export type BeteiligtenArt = "PERSON" | "STIFTUNG" | "UNTERNEHMEN" | "OHNE_ZUORDNUNG";

export interface Beteiligung {
  gesellschafterId: string;
  /** Name des Gesellschafters in der Gesellschaft */
  name: string;
  investor: { id: string; name: string; art: "PERSON" | "STIFTUNG" | "UNTERNEHMEN" } | null;
  gesellschaft: { id: string; name: string };
  /** Beteiligung am Kapital laut Stammdaten (Ausgangswert); null = unbekannt */
  beteiligungProzent: Decimal | null;
  konto: Kontosummen;
  /** Ergebnis des Waterfalls für diesen Gesellschafter; null = nicht berechenbar */
  exit: GesellschafterAnteil | null;
  /** Lücken des Waterfalls der Gesellschaft */
  luecken: Luecke[];
}

export interface Beteiligter {
  schluessel: string;
  name: string;
  art: BeteiligtenArt;
  investorId: string | null;
  beteiligungen: Beteiligung[];
  einlagen: Decimal;
  /** bisherige Rückzahlungen + Ausschüttungen */
  bisherErhalten: Decimal;
  /** Summe der bekannten Exit-Werte */
  exitBekannt: Decimal;
  /** Beteiligungen ohne berechenbaren Exit-Wert */
  exitUnbekannt: number;
  /** (Exit + bisher erhalten) ÷ Einlagen; nur wenn alle Exit-Werte bekannt und Einlagen > 0 */
  multiple: Decimal | null;
  /** Bewegungen ohne Datum */
  ohneDatum: number;
}

/** Erwartete Auszahlung bei Exit: Anteil aus dem Verkauf plus Rückzahlung eigener Gesellschafterdarlehen. */
export function exitWert(a: GesellschafterAnteil | null): Decimal | null {
  if (!a || a.summe === null) return null;
  return a.gesamt ?? a.summe;
}

export function bisherErhalten(k: Kontosummen): Decimal {
  return k.rueckzahlungen.plus(k.ausschuettungen);
}

function artVon(b: Beteiligung): BeteiligtenArt {
  return b.investor ? b.investor.art : "OHNE_ZUORDNUNG";
}

/** Fasst Beteiligungen je Investor zusammen; Gesellschafter ohne Investor bleiben einzeln. */
export function beteiligte(liste: Beteiligung[]): Beteiligter[] {
  const gruppen = new Map<string, Beteiligung[]>();
  for (const b of liste) {
    const schluessel = b.investor
      ? `i:${b.investor.id}`
      : `g:${b.gesellschafterId}`;
    gruppen.set(schluessel, [...(gruppen.get(schluessel) ?? []), b]);
  }
  const null0 = dezimal(0);
  return [...gruppen.entries()]
    .map(([schluessel, bs]) => {
      const einlagen = bs.reduce((s, b) => s.plus(b.konto.einlagen), null0);
      const erhalten = bs.reduce(
        (s, b) => s.plus(bisherErhalten(b.konto)),
        null0,
      );
      const exits = bs.map((b) => exitWert(b.exit));
      const exitBekannt = exits.reduce<Decimal>(
        (s, w) => (w ? s.plus(w) : s),
        null0,
      );
      const exitUnbekannt = exits.filter((w) => w === null).length;
      return {
        schluessel,
        name: bs[0].investor?.name ?? bs[0].name,
        art: artVon(bs[0]),
        investorId: bs[0].investor?.id ?? null,
        beteiligungen: bs,
        einlagen,
        bisherErhalten: erhalten,
        exitBekannt,
        exitUnbekannt,
        multiple:
          exitUnbekannt === 0 && !einlagen.isZero()
            ? exitBekannt.plus(erhalten).dividedBy(einlagen)
            : null,
        ohneDatum: bs.reduce((n, b) => n + b.konto.ohneDatum, 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}
