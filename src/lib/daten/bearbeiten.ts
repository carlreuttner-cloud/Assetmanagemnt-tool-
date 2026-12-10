import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeitFuer } from "@/lib/auth/sichtbarkeit";
import { BEARBEITBAR, BEARBEITEN_BEREICHE, type BearbeitbareTabelle, type UeberschreibBezug } from "@/lib/bearbeiten";
import { dezimal, type Decimal } from "@/lib/geld";
import { ladeFassungen } from "./wertfassung";

/** Herkunft eines Werts aus einem Import: Vorgang, Originaldatei und Stelle in der Datei. */
export type ImportHerkunft = { id: string; dateiname: string; dokumentId: string | null; fundstelle: string | null };
/** Fassung eines Werts aus dem Fenster „Daten einspielen“ (Modell Wertfassung): Stichtag, Fundstelle und Zitat der Quelle. */
export type FassungKurz = { wert: string | null; stichtag: string | null; status: "AKTUELL" | "ABGELOEST" | "VERWORFEN"; abgeloestAm: Date | null; fundstelle: string | null; zitat: string | null; dokumentId: string | null; dokumentTitel: string | null; erfasstAm: Date };
export type WertquelleEintrag = {
  alterWert: string | null;
  neuerWert: string | null;
  benutzerName: string;
  zeitpunkt: Date;
  quelleText?: string | null;
  import?: ImportHerkunft;
  /** Alle Fassungen des Werts (nur am jüngsten Eintrag), für „Frühere Stände“ im ⓘ */
  fassungen?: FassungKurz[];
  /** Es gibt nur abgelegte Fassungen, der Wert selbst wurde nie über die App geändert */
  nurFassungen?: boolean;
};
/** Schlüssel `${datensatzId}:${feld}` → Einträge, jüngster zuerst */
export type Wertquellen = Map<string, WertquelleEintrag[]>;

/** Wert aus dem Änderungsprotokoll in Rohform (Dezimalzahl mit Punkt, Datum JJJJ-MM-TT, Text; null = leer). */
function rohAusProtokoll(wert: unknown): string | null {
  if (wert === null || wert === undefined || wert === "") return null;
  if (typeof wert === "string") return /^\d{4}-\d{2}-\d{2}T/.test(wert) ? wert.slice(0, 10) : wert;
  if (typeof wert === "number" || typeof wert === "boolean") return String(wert);
  return null;
}

/**
 * Quellen und Verlauf der Felder einer Tabelle: im Bearbeiten-Modus geänderte Werte („Eingabe am … durch …“)
 * und Werte aus Importen (Datei, Stelle in der Datei, Importvorgang).
 */
export async function ladeWertquellen(kontext: Kontext, tabelle: BearbeitbareTabelle, ids: string[]): Promise<Wertquellen> {
  const karte: Wertquellen = new Map();
  if (ids.length === 0) return karte;
  const [liste, importiert] = await Promise.all([
    kontext.db.wertquelle.findMany({
      where: { tabelle, datensatzId: { in: ids } },
      orderBy: { zeitpunkt: "desc" },
      select: { datensatzId: true, feld: true, alterWert: true, neuerWert: true, benutzerName: true, zeitpunkt: true, quelleText: true },
    }),
    kontext.db.aenderungsprotokoll.findMany({
      where: { tabelle, datensatzId: { in: ids }, importvorgangId: { not: null }, aktion: { in: ["ERSTELLT", "GEAENDERT"] } },
      orderBy: { zeitpunkt: "desc" },
      select: {
        datensatzId: true,
        aktion: true,
        alteWerte: true,
        neueWerte: true,
        zeitpunkt: true,
        fundstelle: true,
        benutzer: { select: { name: true } },
        importvorgang: { select: { id: true, dateiname: true, dokumentId: true } },
      },
    }),
  ]);
  const eintraege: Array<{ schluessel: string; eintrag: WertquelleEintrag }> = liste.map(({ datensatzId, feld, ...w }) => ({ schluessel: `${datensatzId}:${feld}`, eintrag: w }));
  const felder = Object.keys(BEARBEITBAR[tabelle].felder);
  for (const p of importiert) {
    if (!p.importvorgang) continue;
    const alt = (p.alteWerte ?? {}) as Record<string, unknown>;
    const neu = (p.neueWerte ?? {}) as Record<string, unknown>;
    for (const feld of felder) {
      const vorher = p.aktion === "ERSTELLT" ? null : rohAusProtokoll(alt[feld]);
      const nachher = rohAusProtokoll(neu[feld]);
      // Neu angelegt: nur Felder mit Wert; geändert: nur Felder, die sich geändert haben.
      if (nachher === vorher || (p.aktion === "GEAENDERT" && !(feld in neu))) continue;
      eintraege.push({
        schluessel: `${p.datensatzId}:${feld}`,
        eintrag: {
          alterWert: vorher,
          neuerWert: nachher,
          benutzerName: p.benutzer?.name ?? "–",
          zeitpunkt: p.zeitpunkt,
          import: { id: p.importvorgang.id, dateiname: p.importvorgang.dateiname, dokumentId: p.importvorgang.dokumentId, fundstelle: p.fundstelle },
        },
      });
    }
  }
  if (importiert.length > 0) eintraege.sort((a, b) => b.eintrag.zeitpunkt.getTime() - a.eintrag.zeitpunkt.getTime());
  for (const { schluessel, eintrag } of eintraege) karte.set(schluessel, [...(karte.get(schluessel) ?? []), eintrag]);
  // Fassungen (auch ältere, nur abgelegte Stände) hängen am jüngsten Eintrag des Werts; gibt es keinen, steht ein Eintrag nur für sie.
  const fassungen = await ladeFassungen(kontext.db, tabelle, ids);
  const jeWert = new Map<string, FassungKurz[]>();
  for (const { datensatzId, feld, wert, stichtag, status, abgeloestAm, fundstelle, zitat, dokumentId, dokumentTitel, erfasstAm } of fassungen) {
    const schluessel = `${datensatzId}:${feld}`;
    jeWert.set(schluessel, [...(jeWert.get(schluessel) ?? []), { wert, stichtag, status, abgeloestAm, fundstelle, zitat, dokumentId, dokumentTitel, erfasstAm }]);
  }
  for (const [schluessel, liste] of jeWert) {
    const vorhanden = karte.get(schluessel);
    if (vorhanden?.length) vorhanden[0] = { ...vorhanden[0], fassungen: liste };
    else karte.set(schluessel, [{ alterWert: null, neuerWert: null, benutzerName: "–", zeitpunkt: liste[0].erfasstAm, fassungen: liste, nurFassungen: true }]);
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
