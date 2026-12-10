import "server-only";
import type { Texte } from "@/i18n";
import { Prisma } from "@/generated/prisma/client";
import type { Kontext } from "@/lib/auth/kontext";
import { mandantDb, type MandantDb } from "@/lib/db/mandant";
import { JSON_FELDER } from "@/lib/db/relationen";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import { planeRueckgaengig, waehleSchritte, type Entscheidung, type ProtokollEintrag, type RueckSchritt } from "@/lib/import/rueckgaengig";
import { fuehreImportDurch } from "./importvorgang";

/**
 * „Diesen Import rückgängig machen“ (Datenbankseite). Plan und Ausführung lesen denselben Stand aus dem
 * Änderungsprotokoll des Imports; die Ausführung rechnet in ihrer Transaktion neu, damit zwischen Vorschau und
 * Klick geänderte Werte nicht still überschrieben werden.
 */

type Zugriff = Record<string, { findMany(a: unknown): Promise<Array<Record<string, unknown>>>; deleteMany(a: unknown): Promise<unknown>; updateMany(a: unknown): Promise<unknown>; create(a: unknown): Promise<unknown> }>;
const zugriff = (db: MandantDb, tabelle: string) => (db as unknown as Zugriff)[tabelle.charAt(0).toLowerCase() + tabelle.slice(1)];

/** Tabellen, die nie zurückgerechnet werden (der Vorgang selbst). */
const NIE = new Set(["Importvorgang"]);

/** Wie im Protokoll gespeichert: Decimal und Datum als Text. */
const alsJson = (w: unknown) => (w == null ? null : (JSON.parse(JSON.stringify(w)) as Record<string, unknown>));

/** Vollständiger Lesezugriff (ohne ausgeblendete Mieternamen), damit Vergleiche mit dem Protokoll stimmen. */
const vollDb = (kontext: Pick<Kontext, "mandant" | "benutzer">) => mandantDb({ mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id });

async function ladeEintraege(db: MandantDb, vorgangId: string): Promise<ProtokollEintrag[]> {
  const roh = await db.aenderungsprotokoll.findMany({
    where: { importvorgangId: vorgangId },
    orderBy: [{ importReihenfolge: "asc" }, { zeitpunkt: "asc" }],
    select: { tabelle: true, datensatzId: true, aktion: true, alteWerte: true, neueWerte: true, importReihenfolge: true, fundstelle: true },
  });
  return roh
    .filter((e) => !NIE.has(e.tabelle))
    .map((e, i) => ({
      tabelle: e.tabelle,
      datensatzId: e.datensatzId,
      aktion: e.aktion,
      alteWerte: (e.alteWerte as Record<string, unknown> | null) ?? null,
      neueWerte: (e.neueWerte as Record<string, unknown> | null) ?? null,
      reihenfolge: e.importReihenfolge ?? i,
      fundstelle: e.fundstelle,
    }));
}

async function ladeAktuell(db: MandantDb, eintraege: ProtokollEintrag[]) {
  const jeTabelle = new Map<string, Set<string>>();
  for (const e of eintraege) jeTabelle.set(e.tabelle, (jeTabelle.get(e.tabelle) ?? new Set()).add(e.datensatzId));
  const karte = new Map<string, Record<string, unknown>>();
  for (const [tabelle, ids] of jeTabelle) {
    const z = zugriff(db, tabelle);
    if (!z) continue;
    const liste = [...ids];
    for (let i = 0; i < liste.length; i += 1000) {
      for (const r of await z.findMany({ where: { id: { in: liste.slice(i, i + 1000) } } })) karte.set(`${tabelle}:${r.id}`, alsJson(r)!);
    }
  }
  return (tabelle: string, id: string) => karte.get(`${tabelle}:${id}`) ?? null;
}

export type RueckgaengigVorschau = {
  moeglich: boolean;
  /** Grund, warum es nicht geht */
  grund: "schonRueckgaengig" | "istRueckgaengig" | "keineAenderungen" | "nichtUebernommen" | null;
  schritte: RueckSchritt[];
};

/** Vorschau des Rückgängigmachens mit Konflikten. */
export async function planeImportRueckgaengig(kontext: Kontext, vorgangId: string): Promise<RueckgaengigVorschau | null> {
  const v = await kontext.db.importvorgang.findFirst({ where: { id: vorgangId }, select: { id: true, status: true, rueckgaengigAm: true, rueckgaengigVonId: true } });
  if (!v) return null;
  if (v.rueckgaengigVonId) return { moeglich: false, grund: "istRueckgaengig", schritte: [] };
  if (v.rueckgaengigAm) return { moeglich: false, grund: "schonRueckgaengig", schritte: [] };
  if (v.status !== "UEBERNOMMEN" && v.status !== "TEILWEISE_ABGELEHNT") return { moeglich: false, grund: "nichtUebernommen", schritte: [] };
  const db = vollDb(kontext);
  const eintraege = await ladeEintraege(db, vorgangId);
  const schritte = planeRueckgaengig(eintraege, await ladeAktuell(db, eintraege)).filter((s) => s.art !== "nichts" || s.konflikt);
  if (schritte.length === 0) return { moeglich: false, grund: "keineAenderungen", schritte };
  return { moeglich: true, grund: null, schritte };
}

/** Werte aus dem Protokoll für Prisma: leere Json-Felder als DbNull, Primärschlüssel und Mandant weg. */
function prismaDaten(tabelle: string, daten: Record<string, unknown>): Record<string, unknown> {
  const json = new Set(JSON_FELDER[tabelle] ?? []);
  const aus: Record<string, unknown> = {};
  for (const [k, w] of Object.entries(daten)) {
    if (k === "mandantId" || k === "geaendertAm") continue;
    aus[k] = w === null && json.has(k) ? Prisma.DbNull : w;
  }
  return aus;
}

async function fuehreSchrittAus(db: MandantDb, s: RueckSchritt) {
  const z = zugriff(db, s.tabelle);
  if (!z) throw new Error(`Tabelle ${s.tabelle} unbekannt`);
  if (s.art === "loeschen") await z.deleteMany({ where: { id: s.datensatzId } });
  else if (s.art === "zuruecksetzen" && s.daten) await z.updateMany({ where: { id: s.datensatzId }, data: prismaDaten(s.tabelle, s.daten) });
  else if (s.art === "wiederherstellen" && s.daten) {
    const da = await z.findMany({ where: { id: s.datensatzId }, select: { id: true } } as never);
    const { id: _id, ...ohneId } = s.daten;
    void _id;
    if (da.length) await z.updateMany({ where: { id: s.datensatzId }, data: prismaDaten(s.tabelle, ohneId) });
    else await z.create({ data: prismaDaten(s.tabelle, s.daten) });
  }
}

/**
 * Macht einen Import rückgängig (in einer Transaktion, als eigener Vorgang mit Protokoll). Konflikte brauchen
 * je eine Entscheidung; fehlt eine, passiert nichts.
 */
export async function macheImportRueckgaengig(kontext: Kontext, vorgangId: string, entscheidungen: Record<string, Entscheidung>, t: Texte): Promise<string> {
  const v = await kontext.db.importvorgang.findFirst({ where: { id: vorgangId } });
  if (!v) throw new EingabeFehler(t.importprotokoll.nichtGefunden);
  if (v.rueckgaengigVonId || v.rueckgaengigAm || (v.status !== "UEBERNOMMEN" && v.status !== "TEILWEISE_ABGELEHNT")) throw new EingabeFehler(t.importprotokoll.rueckgaengigNichtMoeglich);
  const db = vollDb(kontext);
  const ergebnis = await fuehreImportDurch(
    { db, mandant: kontext.mandant, benutzer: kontext.benutzer },
    {
      art: v.art,
      quelle: v.quelle,
      dateiname: v.dateiname,
      hausId: v.hausId,
      kreditId: v.kreditId,
      gesellschaftId: v.gesellschaftId,
      original: v.dokumentId ? { dokumentId: v.dokumentId } : null,
      rueckgaengigVonId: v.id,
    },
    t,
    async (tdb) => {
      // In der Transaktion neu planen: was seit der Vorschau geändert wurde, zählt mit.
      const eintraege = await ladeEintraege(tdb, vorgangId);
      const schritte = planeRueckgaengig(eintraege, await ladeAktuell(tdb, eintraege));
      const { ausfuehren, offen } = waehleSchritte(schritte, entscheidungen);
      if (offen.length) throw new EingabeFehler(t.importprotokoll.konflikteEntscheiden);
      const zahlen = { geloescht: 0, zurueckgesetzt: 0, wiederhergestellt: 0, belassen: 0 };
      for (const s of ausfuehren) {
        await fuehreSchrittAus(tdb, s);
        if (s.art === "loeschen") zahlen.geloescht++;
        else if (s.art === "zuruecksetzen") zahlen.zurueckgesetzt++;
        else zahlen.wiederhergestellt++;
      }
      zahlen.belassen = schritte.filter((s) => s.konflikt && s.art !== "nichts" && entscheidungen[s.schluessel] === "lassen").length;
      await tdb.importvorgang.updateMany({ where: { id: v.id }, data: { rueckgaengigAm: new Date() } });
      return { zahlen, status: "RUECKGAENGIG" };
    },
  );
  return ergebnis.vorgangId;
}
