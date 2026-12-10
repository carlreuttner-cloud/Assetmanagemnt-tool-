"use server";

import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, formatDatum, type IsoDatum } from "@/lib/datum";
import { holeVorschau, legeVorschauAb, type ImportDatei } from "@/lib/daten/import-datei";
import { fuehreImportDurch } from "@/lib/daten/importvorgang";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { dezimal } from "@/lib/geld";
import { dekodiere } from "@/lib/import/csv";
import { leseKontoauszuege, ordneZu, saldoArt, type AuszugFehler, type KreditKennung, type Richtung, type Zuordnung } from "@/lib/import/kontoauszug";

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
  /** Name der Vorschau-Ablage (die Datei bleibt auf dem Server) */
  ablage: string;
  dateiname: string;
  format: string | null;
  fehler: AuszugFehler | null;
  pruefsumme: string;
  /** Gleiche Datei schon eingespielt */
  doppelt: ImportDatei["doppelt"];
  auszuege: AuszugVorschau[];
}

export type AuszugVorschauErgebnis = { fehler?: string; dateien?: AuszugDatei[] };
type Eingang = { ablage: string; dateiname: string; auswahl: Record<string, string>; doppeltBestaetigt?: boolean };

async function auszugKontext() {
  const kontext = await pruefeZugriff("import", "schreiben");
  const t = texte(kontext.mandant.sprache);
  // Salden gehören zu den Krediten: Schreibrecht für Gesellschaften nötig.
  if (!darf(kontext.rechte, "gesellschaften", "schreiben")) throw new EingabeFehler(t.fehler.unbekannt);
  const sicht = await sichtbarkeit(kontext);
  const kredite: KreditKennung[] = await kontext.db.kredit.findMany({
    where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
    select: { id: true, iban: true, kreditnummer: true },
  });
  return { kontext, t, kredite };
}

const FORMAT_NAME: Record<string, string> = { CAMT053: "CAMT.053", MT940: "MT940" };

type GepruefteDatei = AuszugDatei & { datei: ImportDatei };

async function pruefe(kontext: Kontext, t: Texte, eingaenge: Eingang[], kredite: KreditKennung[]): Promise<GepruefteDatei[]> {
  const erlaubteIds = new Set(kredite.map((k) => k.id));
  const dateien: GepruefteDatei[] = [];
  for (const e of eingaenge) {
    const datei = await holeVorschau(kontext.db, kontext.mandant.id, e.ablage, e.dateiname, t);
    const gelesen = leseKontoauszuege(dekodiere(datei.daten));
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
        const gleicherTag = await kontext.db.kreditsaldo.findMany({
          where: { kreditId, stichtag: alsDbDatum(s.datum), art: art! },
          select: { betrag: true },
        });
        if (gleicherTag.some((g) => dezimal(g.betrag).equals(s.betrag))) status = "vorhanden";
        else if (gleicherTag.length > 0) {
          status = "abweichend";
          vorhandenBetrag = dezimal(gleicherTag[0].betrag).toFixed(2);
        }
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
      ablage: datei.ablage,
      dateiname: datei.dateiname,
      format: gelesen.format ? FORMAT_NAME[gelesen.format] : null,
      fehler: gelesen.fehler,
      pruefsumme: datei.pruefsumme,
      doppelt: datei.doppelt,
      auszuege,
      datei,
    });
  }
  return dateien;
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
        doppeltBestaetigt: x.doppeltBestaetigt === true,
        auswahl: Object.fromEntries(Object.entries(typeof x.auswahl === "object" && x.auswahl ? x.auswahl : {}).filter(([, v]) => typeof v === "string")) as Record<string, string>,
      }));
  } catch {
    return [];
  }
}

export async function kontoauszugVorschau(_v: AuszugVorschauErgebnis, fd: FormData): Promise<AuszugVorschauErgebnis> {
  let dateien: AuszugDatei[] | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t, kredite } = await auszugKontext();
    let eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) {
      const hochgeladen = fd.getAll("dateien").filter((d): d is File => d instanceof File && d.size > 0);
      if (hochgeladen.length === 0) throw new EingabeFehler(t.importe.keineDatei);
      eingaenge = [];
      for (const d of hochgeladen) {
        const abgelegt = await legeVorschauAb(kontext.db, kontext.mandant.id, d, t);
        eingaenge.push({ ablage: abgelegt.ablage, dateiname: abgelegt.dateiname, auswahl: {} });
      }
    }
    dateien = (await pruefe(kontext, t, eingaenge, kredite)).map((d): AuszugDatei => ({ ablage: d.ablage, dateiname: d.dateiname, format: d.format, fehler: d.fehler, pruefsumme: d.pruefsumme, doppelt: d.doppelt, auszuege: d.auszuege }));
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

/**
 * Übernimmt die Schlusssalden als belegte Salden; alles wird aus der Datei der Vorschau-Ablage neu gelesen, nie aus
 * Formularwerten. Je Datei ein Importvorgang (alles oder nichts je Datei, Original als Dokument).
 */
export async function kontoauszugUebernehmen(_v: { fehler?: string; ok?: string; importIds?: string[] }, fd: FormData) {
  const importIds: string[] = [];
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t, kredite } = await auszugKontext();
    const eingaenge = leseEingaenge(fd);
    if (eingaenge.length === 0) throw new EingabeFehler(t.importe.keineDatei);
    const dateien = await pruefe(kontext, t, eingaenge, kredite);
    for (const [i, d] of dateien.entries()) {
      if (d.doppelt && !eingaenge[i].doppeltBestaetigt) throw new EingabeFehler(t.importprotokoll.doppeltBestaetigen);
    }
    let neu = 0;
    let vorhanden = 0;
    {
      for (const d of dateien) {
        const uebernehmen = d.auszuege.filter((a) => (a.status === "neu" || a.status === "abweichend") && a.kreditId);
        const dubletten = d.auszuege.filter((a) => a.status === "vorhanden").length;
        vorhanden += dubletten;
        if (uebernehmen.length === 0) continue;
        const krediteDerDatei = [...new Set(uebernehmen.map((a) => a.kreditId!))];
        const stichtage = uebernehmen.map((a) => a.stichtag!).sort();
        const v = await fuehreImportDurch(
          kontext,
          {
            art: "KONTOAUSZUG",
            dateiname: d.dateiname,
            kreditId: krediteDerDatei.length === 1 ? krediteDerDatei[0] : null,
            stand: stichtage[stichtage.length - 1],
            original: {
              daten: d.datei.daten,
              dateiname: d.dateiname,
              titel: `${t.importprotokoll.arten.KONTOAUSZUG} ${d.dateiname}`,
              datum: stichtage[stichtage.length - 1],
              bezug: { kreditId: krediteDerDatei.length === 1 ? krediteDerDatei[0] : null },
            },
          },
          t,
          async (db, h) => {
            for (const a of uebernehmen) {
              h.fundstelle(fuelle(t.importprotokoll.fundstelleAuszug, { nummer: a.auszugNummer ?? String(a.nr) }));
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
                  importvorgangId: h.vorgangId,
                } as never,
              });
            }
            return { zahlen: { salden: uebernehmen.length, dublette: dubletten } };
          },
        );
        importIds.push(v.vorgangId);
        neu += uebernehmen.length;
      }
    }
    refresh();
    return { ok: fuelle(t.kontoauszuege.uebernommen, { neu, vorhanden }) };
  });
  return { ...ergebnis, importIds };
}
