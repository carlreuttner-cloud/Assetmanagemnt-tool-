import "server-only";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fuelle, type Texte } from "@/i18n";
import { MAX_DOKUMENT_MB, entferne, importTypAusInhalt, lese, pfadAufDisk, speichere } from "@/lib/dateispeicher";
import type { MandantDb } from "@/lib/db/mandant";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import { leseTabelle, alsCsv, type GeleseneTabelle } from "@/lib/import/tabelle-lesen";
import {
  ZUORDNUNG_ARTEN,
  kopfKandidat,
  kopfSchluessel,
  pruefeZuordnung,
  wendeZuordnungAn,
  type Zuordnung,
  type ZuordnungsImportArt,
} from "@/lib/import/spalten-zuordnung";
import { frueherEingespielt, pruefsummeVon } from "./importvorgang";

/**
 * Dateien für Tabellen- und Kontoauszugsimporte: Bis zur Übernahme liegt die Datei in einer Vorschau-Ablage
 * (`<mandant>/import-vorschau/…`); der Browser bekommt nur deren Namen zurück. „Übernehmen“ liest die Datei
 * wieder aus der Ablage und rechnet alles neu – nichts aus dem Browser wird ungeprüft übernommen.
 * Vorschau-Dateien ohne Übernahme werden nach zwei Tagen gelöscht (docs/datenschutz/loeschkonzept.md).
 */

const ORDNER = "import-vorschau";
const AUFBEWAHREN_MS = 2 * 24 * 60 * 60 * 1000;

export type ImportDatei = {
  /** Name der Vorschau-Ablage (Token für den Browser) */
  ablage: string;
  dateiname: string;
  daten: Uint8Array;
  pruefsumme: string;
  /** Gleiche Datei wurde schon eingespielt */
  doppelt: { importId: string; erstelltAm: string; dateiname: string } | null;
};

const ablagePfad = (mandantId: string, ablage: string) => join(mandantId, ORDNER, ablage);

/** Prüft einen Ablage-Namen aus dem Browser (nur Dateien der eigenen Vorschau-Ablage). */
function pruefeAblage(ablage: string): string | null {
  return /^[0-9a-f-]{36}\.[a-z]{2,4}$/.test(ablage) ? ablage : null;
}

/** Löscht Vorschau-Dateien, die älter als zwei Tage sind (läuft bei jeder neuen Vorschau mit). */
async function raeumeAuf(mandantId: string) {
  try {
    const ordner = pfadAufDisk(join(mandantId, ORDNER));
    const jetzt = Date.now();
    for (const name of await readdir(ordner)) {
      const s = await stat(join(ordner, name)).catch(() => null);
      if (s && jetzt - s.mtimeMs > AUFBEWAHREN_MS) await entferne(join(mandantId, ORDNER, name));
    }
  } catch {
    // Ordner gibt es noch nicht
  }
}

/** Legt eine hochgeladene Datei in der Vorschau-Ablage ab. */
export async function legeVorschauAb(db: MandantDb, mandantId: string, datei: File, t: Texte): Promise<ImportDatei> {
  if (datei.size > MAX_DOKUMENT_MB * 1024 * 1024) throw new EingabeFehler(fuelle(t.importe.dateiZuGross, { mb: MAX_DOKUMENT_MB }));
  const daten = new Uint8Array(await datei.arrayBuffer());
  if (daten.length === 0) throw new EingabeFehler(t.importe.keineDatei);
  const typ = importTypAusInhalt(daten, datei.name);
  if (!typ) throw new EingabeFehler(fuelle(t.importprotokoll.formatAbgelehnt, { datei: datei.name }));
  await raeumeAuf(mandantId);
  const pfad = await speichere(mandantId, ORDNER, typ.endung, daten);
  const ablage = pfad.split(/[\\/]/).pop()!;
  return mitDoppelt(db, { ablage, dateiname: datei.name.slice(0, 200), daten, pruefsumme: pruefsummeVon(daten), doppelt: null });
}

async function mitDoppelt(db: MandantDb, d: ImportDatei): Promise<ImportDatei> {
  const frueher = await frueherEingespielt(db, d.pruefsumme);
  return { ...d, doppelt: frueher ? { importId: frueher.id, erstelltAm: frueher.erstelltAm.toISOString(), dateiname: frueher.dateiname } : null };
}

/** Holt eine Datei aus der Vorschau-Ablage (Name aus dem Browser). */
export async function holeVorschau(db: MandantDb, mandantId: string, ablage: string, dateiname: string, t: Texte): Promise<ImportDatei> {
  const name = pruefeAblage(ablage);
  if (!name) throw new EingabeFehler(t.importe.keineDatei);
  const daten = await lese(ablagePfad(mandantId, name)).catch(() => null);
  if (!daten) throw new EingabeFehler(t.importprotokoll.vorschauAbgelaufen);
  const bytes = new Uint8Array(daten);
  return mitDoppelt(db, { ablage: name, dateiname: dateiname.slice(0, 200) || name, daten: bytes, pruefsumme: pruefsummeVon(bytes), doppelt: null });
}

/** Neue Datei aus dem Formular oder – bei Rückfragen und „Übernehmen“ – die Datei aus der Vorschau-Ablage. */
export async function importDatei(db: MandantDb, mandantId: string, fd: FormData, t: Texte, feld = "datei"): Promise<ImportDatei> {
  const datei = fd.get(feld);
  if (datei instanceof File && datei.size > 0) return legeVorschauAb(db, mandantId, datei, t);
  const ablage = String(fd.get("ablage") ?? "");
  if (!ablage) throw new EingabeFehler(t.importe.keineDatei);
  return holeVorschau(db, mandantId, ablage, String(fd.get("dateiname") ?? ""), t);
}

/** Bei schon eingespielter Datei muss „Trotzdem übernehmen“ ausdrücklich bestätigt sein. */
export function pruefeDoppeltBestaetigt(d: ImportDatei, fd: FormData, t: Texte) {
  if (d.doppelt && fd.get("doppeltBestaetigt") !== "ja") throw new EingabeFehler(t.importprotokoll.doppeltBestaetigen);
}

// ---------------------------------------------------------------------------
// Tabellen mit Blattwahl und Spaltenzuordnung

/** Rückfrage an den Benutzer, wenn die Datei so nicht gelesen werden kann. */
export type TabellenRueckfrage = {
  ablage: string;
  dateiname: string;
  blaetter: string[];
  blatt: string | null;
  /** Spaltenzuordnung nötig: Spalten der Datei, Felder des Imports und bisheriger Vorschlag */
  zuordnung: {
    spalten: Array<{ schluessel: string; name: string }>;
    felder: Array<{ feld: string; label: string; pflicht: boolean }>;
    vorschlag: Zuordnung;
  } | null;
};

export type ImportTabelle = {
  datei: ImportDatei;
  tabelle: GeleseneTabelle;
  /** CSV-Text für den Fachparser (Zuordnung angewandt) */
  csv: string;
  /** angewandte Zuordnung (leer = feste Namen) und unter welchem Absender sie gespeichert wird */
  zuordnung: Zuordnung;
  absenderSchluessel: string;
};

function tabellenFehler(fehler: string, max: number | undefined, dateiname: string, t: Texte): string {
  const tp = t.importprotokoll;
  if (fehler === "xls") return fuelle(tp.xlsAbgelehnt, { datei: dateiname });
  if (fehler === "zuVieleZeilen") return fuelle(tp.zuVieleZeilen, { datei: dateiname, max: String(max ?? "") });
  return fuelle(tp.keineTabelleIn, { datei: dateiname });
}

/**
 * Liest die Tabelle einer Importdatei für eine Importart: Blatt (gewählt oder erstes mit Inhalt), gespeicherte
 * Zuordnung des Absenders bzw. die eben im Formular gewählte. Ob die Pflichtspalten da sind, prüft danach
 * der Fachparser; liest er nichts, liefert `rueckfrage()` die Angaben für die Zuordnung.
 */
export async function leseImportTabelle(
  db: MandantDb,
  datei: ImportDatei,
  art: ZuordnungsImportArt,
  fd: FormData,
  t: Texte,
  absender: { hausverwaltungId?: string | null; schluessel?: string | null } = {},
): Promise<ImportTabelle> {
  const blattWahl = String(fd.get("blatt") ?? "") || null;
  const { synonyme } = ZUORDNUNG_ARTEN[art];
  let gelesen = await leseTabelle(datei.daten, { blatt: blattWahl });
  if (!gelesen.ok) throw new EingabeFehler(tabellenFehler(gelesen.fehler, gelesen.maxZeilen, datei.dateiname, t));
  // Ohne Blattwahl: steht die Tabelle nicht im ersten Blatt (Deckblatt davor), das Blatt mit den meisten erkannten Spalten nehmen.
  const erkannt = (tabelle: GeleseneTabelle) => kopfKandidat(tabelle.zeilen, synonyme)?.spalten.filter((x) => x.feld).length ?? 0;
  if (!blattWahl && gelesen.tabelle.blaetter.length > 1 && erkannt(gelesen.tabelle) === 0) {
    let beste = 0;
    for (const blatt of gelesen.tabelle.blaetter) {
      if (blatt === gelesen.tabelle.blatt) continue;
      const anderes = await leseTabelle(datei.daten, { blatt });
      if (anderes.ok && erkannt(anderes.tabelle) > beste) {
        beste = erkannt(anderes.tabelle);
        gelesen = anderes;
      }
    }
  }
  const kopf = kopfKandidat(gelesen.tabelle.zeilen, synonyme);
  const absenderSchluessel = absender.hausverwaltungId ? `hv:${absender.hausverwaltungId}` : (absender.schluessel ?? kopfSchluessel(kopf?.spalten.map((s) => s.name) ?? []));
  let zuordnung: Zuordnung = {};
  const roh = fd.get("zuordnung");
  if (typeof roh === "string" && roh) {
    try {
      zuordnung = pruefeZuordnung(JSON.parse(roh), synonyme);
    } catch {
      zuordnung = {};
    }
  } else {
    const gemerkt = await db.spaltenzuordnung.findFirst({ where: { importArt: art, absenderSchluessel }, select: { zuordnung: true } });
    if (gemerkt) zuordnung = pruefeZuordnung(gemerkt.zuordnung, synonyme);
  }
  const zeilen = wendeZuordnungAn(gelesen.tabelle.zeilen, zuordnung, synonyme);
  return { datei, tabelle: gelesen.tabelle, csv: alsCsv(zeilen), zuordnung, absenderSchluessel };
}

/** Angaben für die Rückfrage „Spalten zuordnen“, wenn der Parser keine Tabelle erkannt hat. */
export function rueckfrage(it: ImportTabelle, art: ZuordnungsImportArt, labels: Record<string, string>): TabellenRueckfrage {
  const def = ZUORDNUNG_ARTEN[art];
  const kopf = kopfKandidat(it.tabelle.zeilen, def.synonyme);
  const vorschlag: Zuordnung = { ...Object.fromEntries((kopf?.spalten ?? []).filter((s) => s.feld).map((s) => [s.schluessel, s.feld!])), ...it.zuordnung };
  return {
    ablage: it.datei.ablage,
    dateiname: it.datei.dateiname,
    blaetter: it.tabelle.blaetter,
    blatt: it.tabelle.blatt,
    zuordnung: kopf
      ? {
          spalten: kopf.spalten.map((s) => ({ schluessel: s.schluessel, name: s.name })),
          felder: Object.keys(def.synonyme).map((feld) => ({ feld, label: labels[feld] ?? feld, pflicht: (def.pflicht as readonly string[]).includes(feld) })),
          vorschlag,
        }
      : null,
  };
}

/** Merkt sich eine vom Benutzer gewählte Zuordnung für den Absender (nach erfolgreicher Übernahme). */
export async function merkeZuordnung(db: MandantDb, it: ImportTabelle, art: ZuordnungsImportArt, hausverwaltungId: string | null = null) {
  if (Object.keys(it.zuordnung).length === 0) return;
  const vorhanden = await db.spaltenzuordnung.findFirst({ where: { importArt: art, absenderSchluessel: it.absenderSchluessel }, select: { id: true } });
  if (vorhanden) await db.spaltenzuordnung.update({ where: { id: vorhanden.id }, data: { zuordnung: it.zuordnung, zuletztGenutzt: new Date() } });
  else await db.spaltenzuordnung.create({ data: { importArt: art, absenderSchluessel: it.absenderSchluessel, hausverwaltungId, zuordnung: it.zuordnung } as never });
}

/** Angaben zur Datei einer Vorschau für den Browser (die Datei selbst bleibt in der Vorschau-Ablage). */
export type DateiAngaben = {
  ablage: string;
  dateiname: string;
  blatt: string | null;
  blaetter: string[];
  /** angewandte Spaltenzuordnung als JSON ("" = feste Namen) */
  zuordnung: string;
  /** Zuordnung kam aus dem Gedächtnis (nicht eben im Formular gewählt) */
  zuordnungGemerkt: boolean;
  doppelt: ImportDatei["doppelt"];
};

export function dateiAngaben(it: ImportTabelle, fd: FormData): DateiAngaben {
  const leer = Object.keys(it.zuordnung).length === 0;
  return {
    ablage: it.datei.ablage,
    dateiname: it.datei.dateiname,
    blatt: it.tabelle.blatt,
    blaetter: it.tabelle.blaetter,
    zuordnung: leer ? "" : JSON.stringify(it.zuordnung),
    zuordnungGemerkt: !leer && !fd.get("zuordnung"),
    doppelt: it.datei.doppelt,
  };
}

/** Hausverwaltung, die ein Haus zum Stichtag verwaltet (für die gemerkte Spaltenzuordnung je Absender). */
export async function hausverwaltungZum(db: MandantDb, hausId: string, stichtag: string): Promise<string | null> {
  const tag = new Date(`${stichtag}T00:00:00.000Z`);
  const z = await db.hausverwaltungZuordnung.findFirst({
    where: { hausId, von: { lte: tag }, OR: [{ bis: null }, { bis: { gte: tag } }] },
    orderBy: { von: "desc" },
    select: { hausverwaltungId: true },
  });
  return z?.hausverwaltungId ?? null;
}
