import "server-only";
import { createHash } from "node:crypto";
import { fuelle, type Texte } from "@/i18n";
import type { ImportArt, ImportQuelle } from "@/generated/prisma/client";
import { entferne, importTypAusInhalt, speichere } from "@/lib/dateispeicher";
import { alsDbDatum, type IsoDatum } from "@/lib/datum";
import type { MandantDb } from "@/lib/db/mandant";
import { aktiveTransaktion, inTransaktion } from "@/lib/db/transaktion";

/**
 * Rahmen für jeden Import (Mieterliste, Kreditbuchungen, Kontoauszug, Leerstandsliste, DATEV, Versicherungen,
 * HV-Bericht, Vertragsauslese, Einzelwert, Bankangebot, Posteingang, später Fenster/Import-Adresse/Postfach):
 *
 * 1. Die Originaldatei wird als Dokument aufbewahrt (auch CSV und Excel; gleiche Datei = gleiches Dokument).
 * 2. Alles läuft in einer Transaktion: bricht der Import ab, ist nichts gespeichert (auch kein Protokoll).
 * 3. Jede Änderung im Änderungsprotokoll ist mit dem Importvorgang verknüpft (mit Fundstelle in der Datei),
 *    damit das Importprotokoll sie zeigen und „Rückgängig“ sie zurückrechnen kann.
 */

/** Minimaler Kontext für einen Import (Oberfläche, später auch Import-Adresse und Team-Postfach). */
export type ImportKontext = {
  db: MandantDb;
  mandant: { id: string; sprache: string };
  benutzer: { id: string } | null;
};

export type ImportOriginal =
  | {
      daten: Uint8Array;
      dateiname: string;
      titel: string;
      /** Datum bzw. Stand des Dokuments, falls bekannt */
      datum?: IsoDatum | null;
      bezug?: { gesellschaftId?: string | null; hausId?: string | null; kreditId?: string | null };
    }
  /** Das Original liegt schon als Dokument vor (z. B. Vertragsauslese, HV-Bericht aus dem Posteingang) */
  | { dokumentId: string };

export type ImportKopf = {
  art: ImportArt;
  quelle?: ImportQuelle;
  dateiname: string;
  hausId?: string | null;
  kreditId?: string | null;
  gesellschaftId?: string | null;
  /** Stand der Daten (z. B. Stand der Mieterliste) */
  stand?: IsoDatum | null;
  eingangId?: string | null;
  automatisch?: boolean;
  original?: ImportOriginal | null;
  /** Nur für „Rückgängig“: der Import, der rückgängig gemacht wird */
  rueckgaengigVonId?: string | null;
};

export type ImportHelfer = {
  vorgangId: string;
  dokumentId: string | null;
  /** Setzt die Stelle in der Datei, aus der die folgenden Änderungen stammen (z. B. „Zeile 12“); null = keine */
  fundstelle: (text: string | null) => void;
};

/** Ergebnis eines Imports: Anzahl je Ergebnisart, z. B. { neu: 3, aendern: 2, unveraendert: 40 } */
export type ImportZahlen = Record<string, number>;

/** Kategorie, unter der Originaldateien von Tabellenimporten abgelegt werden (zählt nicht für Dokument-Checklisten). */
export const IMPORT_KATEGORIE = "Importdatei";

export const pruefsummeVon = (daten: Uint8Array) => createHash("sha256").update(daten).digest("hex");

/** Kurztext für Menschen, z. B. „3 neu, 2 geändert, 40 unverändert“. */
export function zusammenfassungText(zahlen: ImportZahlen, t: Texte): string {
  const namen: Record<string, string> = { ...t.importprotokoll.ergebnisse, ...t.leerstandImport.ergebnis, ...t.datev.ergebnis };
  return Object.entries(zahlen)
    .filter(([, n]) => typeof n === "number" && n > 0)
    .map(([k, n]) => `${n} ${namen[k] ?? k}`)
    .join(", ");
}

/**
 * Wurde dieselbe Datei (gleiche Prüfsumme) schon eingespielt? Liefert den jüngsten gültigen Import
 * (übernommen, nicht rückgängig gemacht), sonst null.
 */
export async function frueherEingespielt(db: MandantDb, pruefsumme: string): Promise<{ id: string; erstelltAm: Date; dateiname: string } | null> {
  return db.importvorgang.findFirst({
    where: { dokument: { pruefsumme }, rueckgaengigAm: null, rueckgaengigVonId: null, status: { in: ["UEBERNOMMEN", "TEILWEISE_ABGELEHNT"] } },
    orderBy: { erstelltAm: "desc" },
    select: { id: true, erstelltAm: true, dateiname: true },
  });
}

/** Legt das Dokument der Originaldatei an bzw. findet ein vorhandenes mit gleicher Prüfsumme. */
async function originalAblegen(
  k: ImportKontext,
  o: Extract<ImportOriginal, { daten: Uint8Array }>,
  pfad: { speicherPfad: string; mimeType: string; pruefsumme: string },
): Promise<string> {
  const vorhanden = await k.db.dokument.findFirst({ where: { pruefsumme: pfad.pruefsumme }, select: { id: true } });
  if (vorhanden) return vorhanden.id;
  const d = await k.db.dokument.create({
    data: {
      titel: o.titel.slice(0, 300),
      kategorie: IMPORT_KATEGORIE,
      jahr: o.datum ? Number(o.datum.slice(0, 4)) : null,
      dokumentDatum: o.datum ? alsDbDatum(o.datum) : null,
      speicherPfad: pfad.speicherPfad,
      dateiname: o.dateiname.slice(0, 255),
      mimeType: pfad.mimeType,
      groesseBytes: o.daten.length,
      pruefsumme: pfad.pruefsumme,
      bestaetigt: true,
      hochgeladenVonId: k.benutzer?.id ?? null,
      gesellschaftId: o.bezug?.gesellschaftId ?? null,
      hausId: o.bezug?.hausId ?? null,
      kreditId: o.bezug?.kreditId ?? null,
    } as never,
    select: { id: true },
  });
  return d.id;
}

/**
 * Führt einen Import als einen Vorgang aus („alles oder nichts“). `arbeit` schreibt über `db` (wie gewohnt den
 * Mandantenzugriff) und gibt die Anzahlen zurück. Wirft `arbeit` einen Fehler, wird alles zurückgerollt und
 * die gespeicherte Originaldatei wieder entfernt; der Fehler wird weitergereicht.
 */
export async function fuehreImportDurch<T = undefined>(
  k: ImportKontext,
  kopf: ImportKopf,
  t: Texte,
  arbeit: (db: MandantDb, h: ImportHelfer) => Promise<{
    zahlen: ImportZahlen;
    wert?: T;
    status?: "UEBERNOMMEN" | "TEILWEISE_ABGELEHNT" | "RUECKGAENGIG";
    /** Dokument, das erst im Import entsteht (Posteingang): wird als Original des Vorgangs eingetragen */
    dokumentId?: string;
  }>,
): Promise<{ vorgangId: string; dokumentId: string | null; zahlen: ImportZahlen; zusammenfassung: string; wert: T | undefined }> {
  if (aktiveTransaktion(k.mandant.id)?.importvorgangId) throw new Error("Import innerhalb eines Imports");
  // Datei vor der Transaktion speichern (Dateisystem ist nicht transaktional); bei Abbruch wieder entfernen.
  const o = kopf.original;
  let gespeichert: { speicherPfad: string; mimeType: string; pruefsumme: string } | null = null;
  if (o && "daten" in o) {
    const pruefsumme = pruefsummeVon(o.daten);
    const typ = importTypAusInhalt(o.daten, o.dateiname) ?? { mimeType: "application/octet-stream", endung: "bin" };
    const vorhanden = await k.db.dokument.findFirst({ where: { pruefsumme }, select: { id: true } });
    gespeichert = { speicherPfad: vorhanden ? "" : await speichere(k.mandant.id, "import", typ.endung, o.daten), mimeType: typ.mimeType, pruefsumme };
  }
  try {
    return await inTransaktion(k.mandant.id, async (tx) => {
      const dokumentId = o ? ("dokumentId" in o ? o.dokumentId : await originalAblegen(k, o, gespeichert!)) : null;
      const vorgang = await k.db.importvorgang.create({
        data: {
          art: kopf.art,
          quelle: kopf.quelle ?? "HOCHLADEN",
          status: "UEBERNOMMEN",
          dateiname: kopf.dateiname.slice(0, 200),
          benutzerId: k.benutzer?.id ?? null,
          hausId: kopf.hausId ?? null,
          kreditId: kopf.kreditId ?? null,
          gesellschaftId: kopf.gesellschaftId ?? null,
          stand: kopf.stand ? alsDbDatum(kopf.stand) : null,
          eingangId: kopf.eingangId ?? null,
          automatisch: kopf.automatisch ?? false,
          dokumentId,
          ergebnis: {},
        } as never,
        select: { id: true },
      });
      tx.importvorgangId = vorgang.id;
      tx.reihenfolge = 0;
      let ergebnis;
      try {
        ergebnis = await arbeit(k.db, { vorgangId: vorgang.id, dokumentId, fundstelle: (text) => (tx.fundstelle = text) });
      } finally {
        tx.importvorgangId = null;
        tx.fundstelle = null;
      }
      const zusammenfassung = zusammenfassungText(ergebnis.zahlen, t) || t.importprotokoll.nichtsGeaendert;
      // Direkt über die Transaktion: das Ergebnis des Vorgangs selbst gehört nicht in sein Änderungsprotokoll.
      await tx.client.importvorgang.update({
        where: { id: vorgang.id },
        data: {
          ergebnis: ergebnis.zahlen,
          zusammenfassung: zusammenfassung.slice(0, 500),
          status: ergebnis.status ?? "UEBERNOMMEN",
          rueckgaengigVonId: kopf.rueckgaengigVonId ?? null,
          ...(ergebnis.dokumentId ? { dokumentId: ergebnis.dokumentId } : {}),
        },
      });
      return { vorgangId: vorgang.id, dokumentId: ergebnis.dokumentId ?? dokumentId, zahlen: ergebnis.zahlen, zusammenfassung, wert: ergebnis.wert };
    });
  } catch (fehler) {
    if (gespeichert?.speicherPfad) await entferne(gespeichert.speicherPfad);
    throw fehler;
  }
}

/**
 * Hält einen abgelehnten Vorschlag fest (z. B. „Verwerfen“ einer HV-Bericht-Auslese), damit das Importprotokoll
 * auch Ablehnungen zeigt. Ändert keine Daten.
 */
export async function protokolliereAblehnung(k: ImportKontext, kopf: ImportKopf, grund: string): Promise<string> {
  const o = kopf.original;
  const v = await k.db.importvorgang.create({
    data: {
      art: kopf.art,
      quelle: kopf.quelle ?? "HOCHLADEN",
      status: "ABGELEHNT",
      dateiname: kopf.dateiname.slice(0, 200),
      benutzerId: k.benutzer?.id ?? null,
      hausId: kopf.hausId ?? null,
      kreditId: kopf.kreditId ?? null,
      gesellschaftId: kopf.gesellschaftId ?? null,
      eingangId: kopf.eingangId ?? null,
      dokumentId: o && "dokumentId" in o ? o.dokumentId : null,
      ergebnis: {},
      zusammenfassung: grund.slice(0, 500),
    } as never,
    select: { id: true },
  });
  return v.id;
}

/** Fundstelle in einer Tabellendatei: „Blatt Mieter, Zeile 12“ bzw. „Zeile 12“ (CSV). */
export function fundstelleZeile(t: Texte, blatt: string | null, zeile: number): string {
  const tp = t.importprotokoll;
  return blatt ? fuelle(tp.fundstelleBlattZeile, { blatt, zeile: String(zeile) }) : fuelle(tp.fundstelleZeile, { zeile: String(zeile) });
}
