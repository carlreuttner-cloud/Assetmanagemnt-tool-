"use server";

import { createHash } from "node:crypto";
import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { mitBankimport, type BankimportDb } from "@/lib/db/mandant";
import { alsDbDatum, formatDatum, type IsoDatum } from "@/lib/datum";
import { importKredite } from "@/lib/daten/import";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { dezimal } from "@/lib/geld";
import { dekodiere } from "@/lib/import/csv";
import { leseKontoauszuege, ordneZu, saldoArt, type AuszugFehler, type KreditKennung, type Richtung, type Zuordnung } from "@/lib/import/kontoauszug";

const MAX_MB = 5;

/** neu: wird übernommen; vorhanden: gleicher Saldo schon erfasst; abweichend: anderer Saldo zum selben Stichtag vorhanden. */
export type AuszugStatus = "neu" | "vorhanden" | "abweichend" | "ohneSaldo" | "waehrung" | "ohneKredit";

export interface AuszugVorschau {
  schluessel: string;
  nr: number;
  konto: string;
  auszugNummer: string | null;
  erstelltAm: IsoDatum | null;
  waehrung: string | null;
  stichtag: IsoDatum | null;
  betrag: string | null;
  richtung: Richtung | null;
  art: "DARLEHEN" | "GUTHABEN" | null;
  umsaetze: number;
  kreditId: string | null;
  erkanntUeber: NonNullable<Zuordnung>["ueber"] | "auswahl" | null;
  vorhandenBetrag: string | null;
  status: AuszugStatus;
}

export interface AuszugDatei {
  dateiname: string;
  text: string;
  format: string | null;
  fehler: AuszugFehler | null;
  pruefsumme: string;
  auszuege: AuszugVorschau[];
}

export type AuszugVorschauErgebnis = { fehler?: string; dateien?: AuszugDatei[] };
type Eingang = { dateiname: string; text: string; auswahl: Record<string, string> };

async function auszugKontext() {
  const kontext = await pruefeZugriff("import", "schreiben");
  const t = texte(kontext.mandant.sprache);
  // Salden gehören zu den Krediten: Schreibrecht für Gesellschaften nötig.
  if (!darf(kontext.rechte, "gesellschaften", "schreiben")) throw new EingabeFehler(t.fehler.unbekannt);
  return { kontext, t };
}

const FORMAT_NAME: Record<string, string> = { CAMT053: "CAMT.053", MT940: "MT940" };

async function pruefe(kontext: Kontext, db: BankimportDb, eingaenge: Eingang[], kredite: KreditKennung[]): Promise<AuszugDatei[]> {
  const erlaubteIds = new Set(kredite.map((k) => k.id));
  const dateien: AuszugDatei[] = [];
  const salden = new Map<string, Set<string>>();
  for (const e of eingaenge) {
    const gelesen = leseKontoauszuege(e.text);
    const auszuege: AuszugVorschau[] = [];
    for (const a of gelesen.auszuege) {
      const schluessel = String(a.nr);
      const gewaehlt = e.auswahl[schluessel];
      const auto = ordneZu(a, kredite);
      const kreditId = gewaehlt !== undefined ? (gewaehlt && erlaubteIds.has(gewaehlt) ? gewaehlt : null) : (auto?.kreditId ?? null);
      const erkanntUeber = gewaehlt !== undefined ? (kreditId && kreditId === auto?.kreditId ? auto.ueber : kreditId ? "auswahl" : null) : (auto?.ueber ?? null);
      const s = a.schlusssaldo;
      const art = s ? saldoArt(s.richtung) : null;
      let status: AuszugStatus = "neu";
      let vorhandenBetrag: string | null = null;
      if (!s) status = "ohneSaldo";
      else if (a.waehrung && a.waehrung !== kontext.mandant.waehrung) status = "waehrung";
      else if (!kreditId) status = "ohneKredit";
      else {
        const key = `${kreditId}|${s.datum}|${art}`;
        let betraege = salden.get(key);
        if (!betraege) {
          const belegt = await db.kreditsaldo.findMany({
            where: { kreditId, stichtag: alsDbDatum(s.datum), art: art!, status: "BELEGT" },
            select: { betrag: true }, orderBy: { id: "asc" },
          });
          betraege = new Set(belegt.map((g) => dezimal(g.betrag).toFixed(2)));
          salden.set(key, betraege);
        }
        const betrag = s.betrag.toFixed(2);
        if (betraege.has(betrag)) status = "vorhanden";
        else if (betraege.size) {
          status = "abweichend";
          vorhandenBetrag = betraege.values().next().value!;
        }
        betraege.add(betrag);
      }
      auszuege.push({
        schluessel,
        nr: a.nr,
        konto: a.iban ?? [a.blz, a.kontonummer].filter(Boolean).join(" / "),
        auszugNummer: a.auszugNummer,
        erstelltAm: a.erstelltAm,
        waehrung: a.waehrung,
        stichtag: s?.datum ?? null,
        betrag: s ? s.betrag.toFixed(2) : null,
        richtung: s?.richtung ?? null,
        art,
        umsaetze: a.umsaetze,
        kreditId,
        erkanntUeber,
        vorhandenBetrag,
        status,
      });
    }
    dateien.push({
      dateiname: e.dateiname,
      text: e.text,
      format: gelesen.format ? FORMAT_NAME[gelesen.format] : null,
      fehler: gelesen.fehler,
      pruefsumme: createHash("sha256").update(e.text).digest("hex"),
      auszuege,
    });
  }
  return dateien;
}

function leseEingaenge(fd: FormData): Eingang[] {
  try {
    const liste = JSON.parse(String(fd.get("dateienJson") ?? "[]")) as unknown;
    if (!Array.isArray(liste)) return [];
    return liste
      .filter((x): x is Eingang => typeof x?.dateiname === "string" && typeof x?.text === "string")
      .map((x) => ({
        dateiname: x.dateiname.slice(0, 200),
        text: x.text,
        auswahl: Object.fromEntries(Object.entries(typeof x.auswahl === "object" && x.auswahl ? x.auswahl : {}).filter(([, v]) => typeof v === "string")) as Record<string, string>,
      }));
  } catch {
    return [];
  }
}

export async function kontoauszugVorschau(_v: AuszugVorschauErgebnis, fd: FormData): Promise<AuszugVorschauErgebnis> {
  let dateien: AuszugDatei[] | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await auszugKontext();
    let eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) {
      const hochgeladen = fd.getAll("dateien").filter((d): d is File => d instanceof File && d.size > 0);
      if (hochgeladen.length === 0) throw new EingabeFehler(t.importe.keineDatei);
      if (hochgeladen.some((d) => d.size > MAX_MB * 1024 * 1024)) throw new EingabeFehler(fuelle(t.importe.dateiZuGross, { mb: MAX_MB }));
      eingaenge = await Promise.all(hochgeladen.map(async (d) => ({ dateiname: d.name, text: dekodiere(new Uint8Array(await d.arrayBuffer())), auswahl: {} })));
    }
    dateien = await pruefe(kontext, kontext.db, eingaenge, await importKredite(kontext, kontext.db));
  });
  return ergebnis.fehler ? { fehler: ergebnis.fehler } : { dateien };
}

function quelleText(d: AuszugDatei, a: AuszugVorschau, t: Texte, sprache: string) {
  return fuelle(t.kontoauszuege.quelleText, {
    format: d.format ?? "",
    nummer: a.auszugNummer ?? t.allgemein.unbekannt,
    erstellt: a.erstelltAm ? formatDatum(a.erstelltAm, sprache) : t.allgemein.unbekannt,
    datei: d.dateiname,
  }).slice(0, 500);
}

/** Übernimmt die Schlusssalden als belegte Salden; alles wird aus dem Dateitext neu gelesen, nie aus Formularwerten. */
export async function kontoauszugUebernehmen(_v: { fehler?: string; ok?: string }, fd: FormData) {
  return fuehreAus(async () => {
    const { kontext, t } = await auszugKontext();
    const eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) throw new EingabeFehler(t.importe.keineDatei);
    const { neu, vorhanden } = await mitBankimport({ mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id }, async (db) => {
      const dateien = await pruefe(kontext, db, eingaenge, await importKredite(kontext, db));
      let neu = 0;
      let vorhanden = 0;
      for (const d of dateien) {
        const uebernehmen = d.auszuege.filter((a) => (a.status === "neu" || a.status === "abweichend") && a.kreditId);
        vorhanden += d.auszuege.filter((a) => a.status === "vorhanden").length;
        if (uebernehmen.length === 0) continue;
        const krediteDerDatei = [...new Set(uebernehmen.map((a) => a.kreditId))];
        const vorgang = await db.importvorgang.create({
          data: {
            art: "KONTOAUSZUG",
            dateiname: d.dateiname,
            benutzerId: kontext.benutzer.id,
            kreditId: krediteDerDatei.length === 1 ? krediteDerDatei[0] : null,
            ergebnis: { neu: uebernehmen.length, dublette: d.auszuege.filter((a) => a.status === "vorhanden").length, format: d.format, sha256: d.pruefsumme },
          } as never,
          select: { id: true },
        });
        for (const a of uebernehmen) {
          await db.kreditsaldo.create({
            data: {
              kreditId: a.kreditId,
              stichtag: alsDbDatum(a.stichtag!),
              art: a.art,
              betrag: a.betrag,
              quelle: "KONTOAUSZUG",
              quelleText: quelleText(d, a, t, kontext.mandant.sprache),
              status: "BELEGT",
              notiz: fuelle(t.kontoauszuege.notiz, { konto: a.konto, umsaetze: a.umsaetze, sha: d.pruefsumme.slice(0, 16) }),
              importvorgangId: vorgang.id,
            } as never,
          });
          neu++;
        }
      }
      return { neu, vorhanden };
    });
    refresh();
    return { ok: fuelle(t.kontoauszuege.uebernommen, { neu, vorhanden }) };
  });
}
