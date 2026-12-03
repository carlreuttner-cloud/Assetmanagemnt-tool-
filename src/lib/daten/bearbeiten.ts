import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeitFuer } from "@/lib/auth/sichtbarkeit";
import { BEARBEITBAR, BEARBEITEN_BEREICHE, type BearbeitbareTabelle, type UeberschreibBezug } from "@/lib/bearbeiten";
import { dezimal, type Decimal } from "@/lib/geld";

export type WertquelleEintrag = { alterWert: string | null; neuerWert: string | null; benutzerName: string; zeitpunkt: Date; quelleText?: string | null };
/** Schlüssel `${datensatzId}:${feld}` → Einträge, jüngster zuerst */
export type Wertquellen = Map<string, WertquelleEintrag[]>;

/** Quellen und Verlauf der im Bearbeiten-Modus geänderten Felder einer Tabelle. */
export async function ladeWertquellen(kontext: Kontext, tabelle: BearbeitbareTabelle, ids: string[]): Promise<Wertquellen> {
  const karte: Wertquellen = new Map();
  if (ids.length === 0) return karte;
  const liste = await kontext.db.wertquelle.findMany({
    where: { tabelle, datensatzId: { in: ids } },
    orderBy: { zeitpunkt: "desc" },
    select: { datensatzId: true, feld: true, alterWert: true, neuerWert: true, benutzerName: true, zeitpunkt: true, quelleText: true },
  });
  for (const w of liste) {
    const k = `${w.datensatzId}:${w.feld}`;
    karte.set(k, [...(karte.get(k) ?? []), w]);
  }
  return karte;
}

export type Ueberschrieben = { wert: Decimal; benutzerName: string; erstelltAm: Date };
/** Schlüssel `${bezugId}:${kennzahl}` → aktive Überschreibung */
export type Ueberschreibungen = Map<string, Ueberschrieben>;

/** Aktive (nicht aufgehobene) manuelle Überschreibungen berechneter Werte. */
export async function ladeUeberschreibungen(kontext: Kontext, bezug: UeberschreibBezug, ids: string[]): Promise<Ueberschreibungen> {
  const karte: Ueberschreibungen = new Map();
  if (ids.length === 0) return karte;
  const liste = await kontext.db.ueberschreibung.findMany({
    where: { bezug, bezugId: { in: ids }, aufgehobenAm: null },
    orderBy: { erstelltAm: "desc" },
  });
  for (const u of liste) {
    const k = `${u.bezugId}:${u.kennzahl}`;
    if (!karte.has(k)) karte.set(k, { wert: dezimal(u.wert), benutzerName: u.benutzerName, erstelltAm: u.erstelltAm });
  }
  return karte;
}

/** Darf der Benutzer im Bearbeiten-Modus Werte dieser Bereiche ändern? („Ansicht als …“ ist immer nur lesen.) */
export function bearbeitenRechte(kontext: Kontext) {
  return {
    haeuser: darf(kontext.rechte, "haeuser", "schreiben"),
    mieter: darf(kontext.rechte, "mieter", "schreiben"),
    mieterDetails: darf(kontext.rechte, "mieter", "schreiben") && kontext.rechte.hausverwaltungsdetails,
    gesellschaften: darf(kontext.rechte, "gesellschaften", "schreiben"),
    investoren: darf(kontext.rechte, "investoren", "schreiben"),
    bewertung: darf(kontext.rechte, "bewertung", "schreiben"),
  };
}

/**
 * Sieht der Benutzer den globalen Schalter „Bearbeiten“? Ja, sobald er in mindestens einem Bereich mit
 * änderbaren Ausgangswerten schreiben darf. Investoren, Banken und andere Nur-Lesen-Rollen sehen ihn nicht.
 */
export function darfBearbeiten(kontext: Kontext): boolean {
  return BEARBEITEN_BEREICHE.some((b) => darf(kontext.rechte, b, "schreiben"));
}

/** Darf der Benutzer Felder dieser Tabelle im Bearbeiten-Modus ändern (Recht „schreiben“ im Bereich der Tabelle)? */
export function darfTabelle(kontext: Kontext, tabelle: BearbeitbareTabelle): boolean {
  const bereich = BEARBEITBAR[tabelle].bereich;
  if (!darf(kontext.rechte, bereich, "schreiben")) return false;
  if (tabelle === "Mieter") return kontext.rechte.hausverwaltungsdetails;
  // Portfolios und Hausverwaltungen bündeln mehrere Gesellschaften bzw. Häuser: nur mit vollem Ausschnitt änderbar.
  if (tabelle === "Portfolio") return sichtbarkeitFuer(kontext, bereich).gesellschaftIds === "alle";
  if (tabelle === "Hausverwaltung") return sichtbarkeitFuer(kontext, bereich).hausIds === "alle";
  return true;
}

/** Recht und Quellen (Verlauf) für eine Liste von Datensätzen einer Tabelle, wie sie Tabellen-Bausteine erwarten. */
export async function bearbeitenFuer(kontext: Kontext, tabelle: BearbeitbareTabelle, ids: string[]): Promise<{ darf: boolean; quellen: Wertquellen }> {
  return { darf: darfTabelle(kontext, tabelle), quellen: await ladeWertquellen(kontext, tabelle, ids) };
}
