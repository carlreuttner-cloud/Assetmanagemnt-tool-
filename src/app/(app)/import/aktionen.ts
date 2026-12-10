"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, isoDatum, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { ladeMieterBestand } from "@/lib/daten/import";
import {
  dateiAngaben,
  hausverwaltungZum,
  holeVorschau,
  importDatei,
  legeVorschauAb,
  leseImportTabelle,
  merkeZuordnung,
  pruefeDoppeltBestaetigt,
  rueckfrage,
  type DateiAngaben,
  type ImportTabelle,
  type TabellenRueckfrage,
} from "@/lib/daten/import-datei";
import { fuehreImportDurch, fundstelleZeile } from "@/lib/daten/importvorgang";
import { uebernehmeMieterliste, zaehlePlan } from "@/lib/daten/mieterliste-import";
import { dezimal, zuText } from "@/lib/geld";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { buchungsSchluessel, leseKreditbuchungen } from "@/lib/import/kreditbuchungen";
import { leseMieterliste, planeMieterImport, type ListenFeld, type PlanAktion, type PlanZeile } from "@/lib/import/mieterliste";
import type { BuchungsArt } from "@/lib/kredit";

export interface MieterVorschau {
  hausId: string;
  hausName: string;
  stand: IsoDatum;
  datei: DateiAngaben;
  spalten: ListenFeld[];
  zeilen: PlanZeile[];
  fehlendeEinheiten: string[];
  anzahl: Record<PlanAktion, number>;
}

export type MieterVorschauErgebnis = { fehler?: string; vorschau?: MieterVorschau; rueckfrage?: TabellenRueckfrage };

async function importKontext() {
  const kontext = await pruefeZugriff("import", "schreiben");
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

function leseStand(fd: FormData, t: ReturnType<typeof texte>): IsoDatum {
  const stand = String(fd.get("stand") ?? "").trim();
  if (!istIsoDatum(stand)) throw new EingabeFehler(fuelle(t.fehler.datum, { feld: t.importe.stand }));
  return stand;
}

/** Plant den Import einer Mieterliste für ein sichtbares Haus (wird beim Übernehmen neu berechnet). */
async function planeMieterliste(kontext: Awaited<ReturnType<typeof importKontext>>["kontext"], hausId: string, text: string, stand: IsoDatum) {
  const t = texte(kontext.mandant.sprache);
  const sicht = await sichtbarkeit(kontext);
  const haus = await kontext.db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, hausId) }, select: { id: true, bezeichnung: true } });
  if (!haus || haus.id !== hausId) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: t.importe.haus }));
  const liste = leseMieterliste(text);
  if (liste.fehler) throw new EingabeFehler(t.importe.keineTabelle);
  const bestand = await ladeMieterBestand(kontext.db, haus.id);
  const plan = planeMieterImport(bestand, liste, { stand, darfEinheitenPflegen: darf(kontext.rechte, "haeuser", "schreiben") });
  return { haus, liste, plan };
}

/** Liest die Datei (CSV oder Excel, mit Blatt und Spaltenzuordnung) und plant den Import. */
async function mieterlisteLesen(kontext: Awaited<ReturnType<typeof importKontext>>["kontext"], fd: FormData) {
  const t = texte(kontext.mandant.sprache);
  const hausId = String(fd.get("hausId") ?? "");
  const stand = leseStand(fd, t);
  const datei = await importDatei(kontext.db, kontext.mandant.id, fd, t);
  const it = await leseImportTabelle(kontext.db, datei, "MIETERLISTE", fd, t, { hausverwaltungId: await hausverwaltungZum(kontext.db, hausId, stand) });
  const liste = leseMieterliste(it.csv);
  if (liste.fehler) return { it, stand, plan: null };
  return { it, stand, hausId, ...(await planeMieterliste(kontext, hausId, it.csv, stand)) };
}

export async function mieterlisteVorschau(_v: MieterVorschauErgebnis, fd: FormData): Promise<MieterVorschauErgebnis> {
  let vorschau: MieterVorschau | undefined;
  let frage: TabellenRueckfrage | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await importKontext();
    const gelesen = await mieterlisteLesen(kontext, fd);
    if (!gelesen.plan) {
      frage = rueckfrage(gelesen.it, "MIETERLISTE", t.importe.spalten);
      return;
    }
    const { haus, liste, plan, it, stand } = gelesen;
    vorschau = {
      hausId: haus!.id,
      hausName: haus!.bezeichnung,
      stand,
      datei: dateiAngaben(it, fd),
      spalten: liste!.spalten,
      zeilen: plan.zeilen,
      fehlendeEinheiten: plan.fehlendeEinheiten,
      anzahl: zaehlePlan(plan.zeilen),
    };
  });
  return ergebnis.fehler ? { fehler: ergebnis.fehler } : frage ? { rueckfrage: frage } : { vorschau };
}

/**
 * Übernimmt eine Mieterliste als ein Importvorgang (alles oder nichts, Originaldatei als Dokument, jede Änderung mit
 * Zeile im Protokoll). Der Plan wird aus der Datei neu berechnet, nicht aus dem Browser übernommen.
 */
export async function mieterlisteUebernehmen(_v: { fehler?: string; ok?: string; importId?: string }, fd: FormData) {
  let importId: string | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await importKontext();
    const gelesen = await mieterlisteLesen(kontext, fd);
    if (!gelesen.plan) throw new EingabeFehler(t.importe.keineTabelle);
    const { haus, liste, plan, it, stand } = gelesen;
    pruefeDoppeltBestaetigt(it.datei, fd, t);
    const vorgang = await uebernehmeMieterliste({ ...kontext, benutzerName: kontext.benutzer.name }, t, { haus: haus!, stand, liste: liste!, plan, datei: it.datei, blatt: it.tabelle.blatt });
    await merkeZuordnung(kontext.db, it, "MIETERLISTE", await hausverwaltungZum(kontext.db, haus!.id, stand));
    importId = vorgang.vorgangId;
    refresh();
    return { ok: fuelle(t.importe.uebernommen, { zusammenfassung: vorgang.zusammenfassung }) };
  });
  return { ...ergebnis, importId };
}

function zusammenfassung(anzahl: Partial<Record<string, number>>, t: ReturnType<typeof texte>) {
  const namen: Record<string, string> = { ...t.importe.aktionen, dublette: t.importe.dublette };
  return Object.entries(anzahl)
    .filter(([, n]) => n && n > 0)
    .map(([k, n]) => `${n} ${namen[k] ?? k}`)
    .join(", ");
}

// ---------------------------------------------------------------------------
// Kreditbuchungen

export interface BuchungVorschau {
  zeile: number;
  datum: IsoDatum;
  art: BuchungsArt;
  betrag: string;
  saldoNach: string | null;
  text: string;
  neu: boolean;
}

export interface DateiVorschau {
  dateiname: string;
  datei: DateiAngaben;
  aufbau: string;
  iban: string | null;
  kreditnummer: string | null;
  kreditId: string | null;
  erkanntUeber: "iban" | "kreditnummer" | "auswahl" | null;
  buchungen: BuchungVorschau[];
  unlesbar: number[];
  neu: number;
  doppelt: number;
  /** Datei ohne erkennbare Tabelle: Angaben für „Spalten zuordnen“ */
  ohneTabelle: boolean;
  rueckfrage: TabellenRueckfrage | null;
}

export type KreditVorschauErgebnis = { fehler?: string; dateien?: DateiVorschau[] };

/** Eine Datei der Vorschau, wie der Browser sie zurückschickt (die Datei selbst liegt in der Vorschau-Ablage). */
type Eingang = { ablage: string; dateiname: string; kreditId: string | null; blatt: string; zuordnung: string; doppeltBestaetigt: boolean };

async function kreditKontext() {
  const { kontext, db, t } = await importKontext();
  if (!darf(kontext.rechte, "gesellschaften", "schreiben")) throw new EingabeFehler(t.fehler.unbekannt);
  const sicht = await sichtbarkeit(kontext);
  const kredite = await db.kredit.findMany({
    where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
    select: { id: true, iban: true, kreditnummer: true },
  });
  return { kontext, db, t, kredite };
}

const ibanKey = (iban: string | null) => (iban ? iban.replace(/\s/g, "").toUpperCase() : null);

/** FormData je Datei (Blatt und Zuordnung), damit der gemeinsame Tabellenleser sie wie ein Formular liest. */
function dateiFormular(e: Eingang) {
  const fd = new FormData();
  if (e.blatt) fd.set("blatt", e.blatt);
  if (e.zuordnung) fd.set("zuordnung", e.zuordnung);
  return fd;
}

type KreditDatei = { e: Eingang; it: ImportTabelle; gelesen: ReturnType<typeof leseKreditbuchungen>; vorschau: DateiVorschau };

/** Liest Dateien, ordnet Kredite zu und vergleicht mit vorhandenen Buchungen. */
async function pruefeDateien(
  kontext: Awaited<ReturnType<typeof kreditKontext>>["kontext"],
  eingaenge: Eingang[],
  kredite: Array<{ id: string; iban: string | null; kreditnummer: string | null }>,
  t: ReturnType<typeof texte>,
): Promise<KreditDatei[]> {
  const db = kontext.db;
  const ergebnis: KreditDatei[] = [];
  for (const e of eingaenge) {
    const datei = await holeVorschau(db, kontext.mandant.id, e.ablage, e.dateiname, t);
    const fd = dateiFormular(e);
    const it = await leseImportTabelle(db, datei, "KREDITBUCHUNGEN", fd, t);
    const gelesen = leseKreditbuchungen(it.csv);
    let kreditId: string | null = null;
    let erkanntUeber: DateiVorschau["erkanntUeber"] = null;
    if (e.kreditId && kredite.some((k) => k.id === e.kreditId)) {
      kreditId = e.kreditId;
      erkanntUeber = "auswahl";
    } else {
      const perIban = gelesen.iban ? kredite.find((k) => ibanKey(k.iban) === gelesen.iban) : undefined;
      const perNummer = gelesen.kreditnummer
        ? kredite.find((k) => k.kreditnummer?.trim().toLowerCase() === gelesen.kreditnummer!.trim().toLowerCase())
        : undefined;
      kreditId = perIban?.id ?? perNummer?.id ?? null;
      erkanntUeber = perIban ? "iban" : perNummer ? "kreditnummer" : null;
    }

    // Dubletten als Mehrfachmenge: zwei gleiche Gebühren am selben Tag sind zwei Buchungen
    const vorhanden = new Map<string, number>();
    if (kreditId) {
      const alt = await db.kreditbuchung.findMany({ where: { kreditId }, select: { datum: true, art: true, betrag: true } });
      for (const b of alt) {
        const key = buchungsSchluessel({ datum: isoDatum(b.datum), art: b.art, betrag: dezimal(b.betrag) });
        vorhanden.set(key, (vorhanden.get(key) ?? 0) + 1);
      }
    }
    const buchungen = gelesen.buchungen.map((b): BuchungVorschau => {
      const key = buchungsSchluessel(b);
      const rest = vorhanden.get(key) ?? 0;
      if (rest > 0) vorhanden.set(key, rest - 1);
      return {
        zeile: b.zeile,
        datum: b.datum,
        art: b.art,
        betrag: b.betrag.toFixed(2),
        saldoNach: b.saldoNach ? b.saldoNach.toFixed(2) : null,
        text: b.text,
        neu: rest === 0,
      };
    });
    const ohneTabelle = gelesen.fehler.some((f) => f.grund === "kopfzeile");
    ergebnis.push({
      e,
      it,
      gelesen,
      vorschau: {
        dateiname: datei.dateiname,
        datei: dateiAngaben(it, fd),
        aufbau: gelesen.aufbau,
        iban: gelesen.iban,
        kreditnummer: gelesen.kreditnummer,
        kreditId,
        erkanntUeber,
        buchungen,
        unlesbar: gelesen.fehler.filter((f) => f.zeile > 0).map((f) => f.zeile),
        neu: buchungen.filter((b) => b.neu).length,
        doppelt: buchungen.filter((b) => !b.neu).length,
        ohneTabelle,
        rueckfrage: ohneTabelle ? rueckfrage(it, "KREDITBUCHUNGEN", t.importe.kreditSpalten) : null,
      },
    });
  }
  return ergebnis;
}

function leseEingaenge(fd: FormData): Eingang[] {
  try {
    const liste = JSON.parse(String(fd.get("dateienJson") ?? "[]")) as unknown;
    if (!Array.isArray(liste)) return [];
    return liste
      .filter((x): x is Eingang => typeof x?.dateiname === "string" && typeof x?.ablage === "string")
      .map((x) => ({
        ablage: x.ablage,
        dateiname: x.dateiname.slice(0, 200),
        kreditId: typeof x.kreditId === "string" ? x.kreditId : null,
        blatt: typeof x.blatt === "string" ? x.blatt : "",
        zuordnung: typeof x.zuordnung === "string" ? x.zuordnung : "",
        doppeltBestaetigt: x.doppeltBestaetigt === true,
      }));
  } catch {
    return [];
  }
}

export async function kreditbuchungenVorschau(_v: KreditVorschauErgebnis, fd: FormData): Promise<KreditVorschauErgebnis> {
  let dateien: DateiVorschau[] | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t, kredite } = await kreditKontext();
    let eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) {
      const hochgeladen = fd.getAll("dateien").filter((d): d is File => d instanceof File && d.size > 0);
      if (hochgeladen.length === 0) throw new EingabeFehler(t.importe.keineDatei);
      eingaenge = [];
      for (const d of hochgeladen) {
        const abgelegt = await legeVorschauAb(db, kontext.mandant.id, d, t);
        eingaenge.push({ ablage: abgelegt.ablage, dateiname: abgelegt.dateiname, kreditId: null, blatt: "", zuordnung: "", doppeltBestaetigt: false });
      }
    }
    dateien = (await pruefeDateien(kontext, eingaenge, kredite, t)).map((d) => d.vorschau);
  });
  return ergebnis.fehler ? { fehler: ergebnis.fehler } : { dateien };
}

/** Übernimmt die neuen Buchungen: je Datei ein Importvorgang (alles oder nichts je Datei, Original als Dokument). */
export async function kreditbuchungenUebernehmen(_v: { fehler?: string; ok?: string; importIds?: string[] }, fd: FormData) {
  const importIds: string[] = [];
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t, kredite } = await kreditKontext();
    const eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) throw new EingabeFehler(t.importe.keineDatei);
    const dateien = await pruefeDateien(kontext, eingaenge, kredite, t);
    const ohneKredit = dateien.find((d) => !d.vorschau.kreditId && d.vorschau.neu > 0);
    if (ohneKredit) throw new EingabeFehler(fuelle(t.importe.kreditFehlt, { datei: ohneKredit.vorschau.dateiname }));
    const doppelt = dateien.find((d) => d.vorschau.neu > 0 && d.it.datei.doppelt && !d.e.doppeltBestaetigt);
    if (doppelt) throw new EingabeFehler(`${doppelt.vorschau.dateiname}: ${t.importprotokoll.doppeltBestaetigen}`);

    let neu = 0;
    let schonDa = 0;
    for (const d of dateien) {
      const v = d.vorschau;
      const zeilen = v.buchungen.filter((b) => b.neu);
      schonDa += v.doppelt;
      if (zeilen.length === 0 || !v.kreditId) continue;
      const vorgang = await fuehreImportDurch(
        kontext,
        {
          art: "KREDITBUCHUNGEN",
          dateiname: v.dateiname,
          kreditId: v.kreditId,
          original: { daten: d.it.datei.daten, dateiname: v.dateiname, titel: `${t.importprotokoll.arten.KREDITBUCHUNGEN} ${v.dateiname}`, bezug: { kreditId: v.kreditId } },
        },
        t,
        async (db, h) => {
          for (const b of zeilen) {
            h.fundstelle(fundstelleZeile(t, d.it.tabelle.blatt, b.zeile));
            await db.kreditbuchung.create({
              data: {
                kreditId: v.kreditId,
                datum: alsDbDatum(b.datum),
                art: b.art,
                betrag: zuText(b.betrag),
                saldoNach: b.saldoNach,
                notiz: b.text ? b.text.slice(0, 500) : null,
              } as never,
            });
          }
          return { zahlen: { neu: zeilen.length, dublette: v.doppelt } };
        },
      );
      await merkeZuordnung(kontext.db, d.it, "KREDITBUCHUNGEN");
      importIds.push(vorgang.vorgangId);
      neu += zeilen.length;
    }
    refresh();
    return { ok: fuelle(t.importe.uebernommen, { zusammenfassung: zusammenfassung({ neu, dublette: schonDa }, t) || t.importe.nichtsZuTun }) };
  });
  return { ...ergebnis, importIds };
}
