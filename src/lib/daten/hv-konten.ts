import "server-only";
import { createHash } from "node:crypto";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { DOKUMENT_TYPEN, MAX_DOKUMENT_MB, dokumentTypAusInhalt, pfadAufDisk, speichere } from "@/lib/dateispeicher";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import { erkenneText } from "@/lib/dokument-text";
import { leseExcelVorlage } from "@/lib/excel/vorlage";
import type { Formatierer } from "@/lib/format";
import type { ImportQuelle } from "@/generated/prisma/enums";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import { dezimal, zuText, type Decimal, type DezimalEingabe } from "@/lib/geld";
import { HV_BERICHT_KATEGORIE, demoHvBericht, istVermutlichHvBericht, ordneEinheitZu, ordneHausZu, pruefeHvBericht, type GeprufterHvBericht } from "@/lib/hv-bericht";
import { ibanKompakt } from "@/lib/hv-konto";
import { fuehreImportDurch, protokolliereAblehnung } from "./importvorgang";
import { KI_MODELL, KiFehler, fuehreHvBerichtAusleseDurch, kiModus } from "@/lib/ki-claude";
import type { LeerstandStatus } from "@/lib/leerstand";

export const XLSX_TYP = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface HvKontoDaten {
  id: string;
  hausId: string;
  bezeichnung: string | null;
  bank: string | null;
  iban: string | null;
  hausverwaltung: { id: string; name: string } | null;
  aufgeloestAm: IsoDatum | null;
  /** Mindestbestand laut Absprache mit der HV; null = nicht festgelegt */
  mindestbestand: Decimal | null;
  mindestbestandQuelle: string | null;
  staende: Array<{
    id: string;
    stichtag: IsoDatum;
    betrag: Decimal;
    mietrueckstaende: Decimal | null;
    kautionen: Decimal | null;
    quelle: string;
    dokumentId: string | null;
    seite: number | null;
    erfasstVonName: string | null;
  }>;
  ueberweisungen: Array<{ id: string; gesellschaftId: string; datum: IsoDatum; betrag: Decimal; verwendungszweck: string | null; quelle: string; dokumentId: string | null; seite: number | null }>;
}

const zahl = (w: DezimalEingabe | null) => (w === null ? null : dezimal(w));

/** HV-Konten der Häuser mit allen Ständen und Überweisungen (bis zum Stichtag der Ansicht, siehe Stand-Regeln). */
export async function ladeHvKonten(kontext: Kontext, hausIds: string[]): Promise<HvKontoDaten[]> {
  if (hausIds.length === 0) return [];
  const konten = await kontext.db.hvKonto.findMany({
    where: { hausId: { in: hausIds } },
    orderBy: [{ hausId: "asc" }, { erstelltAm: "asc" }],
    select: {
      id: true,
      hausId: true,
      bezeichnung: true,
      bank: true,
      iban: true,
      aufgeloestAm: true,
      mindestbestand: true,
      mindestbestandQuelle: true,
      hausverwaltung: { select: { id: true, name: true } },
      staende: { orderBy: [{ stichtag: "asc" }, { erstelltAm: "asc" }] },
      ueberweisungen: { orderBy: [{ datum: "asc" }, { erstelltAm: "asc" }] },
    },
  });
  return konten.map((k) => ({
    id: k.id,
    hausId: k.hausId,
    bezeichnung: k.bezeichnung,
    bank: k.bank,
    iban: k.iban,
    hausverwaltung: k.hausverwaltung,
    aufgeloestAm: isoDatum(k.aufgeloestAm),
    mindestbestand: zahl(k.mindestbestand),
    mindestbestandQuelle: k.mindestbestandQuelle,
    staende: k.staende.map((s) => ({
      id: s.id,
      stichtag: isoDatum(s.stichtag),
      betrag: dezimal(s.betrag),
      mietrueckstaende: zahl(s.mietrueckstaende),
      kautionen: zahl(s.kautionen),
      quelle: s.quelle,
      dokumentId: s.dokumentId,
      seite: s.seite,
      erfasstVonName: s.erfasstVonName,
    })),
    ueberweisungen: k.ueberweisungen.map((u) => ({
      id: u.id,
      gesellschaftId: u.gesellschaftId,
      datum: isoDatum(u.datum),
      betrag: dezimal(u.betrag),
      verwendungszweck: u.verwendungszweck,
      quelle: u.quelle,
      dokumentId: u.dokumentId,
      seite: u.seite,
    })),
  }));
}

// ---------------------------------------------------------------------------
// HV-Bericht: Text, Auslese, Übernahme

/** Textseiten einer Excel-Datei: je Blatt eine Seite, Zellen einer Zeile mit Tabulator getrennt. */
export async function excelAlsSeiten(daten: Uint8Array): Promise<string[]> {
  const blaetter = await leseExcelVorlage(daten);
  return blaetter.map((b) => [`Blatt ${b.name}`, ...b.zeilen.map((z) => z.map((c) => c.wert).filter(Boolean).join("\t"))].join("\n"));
}

/** Legt eine hochgeladene Datei (PDF, Bild oder Excel) als bestätigtes Dokument „HV-Bericht“ am Haus ab. */
export async function legeHvBerichtAn(kontext: Kontext, hausId: string, datei: File, t: Texte): Promise<string> {
  const daten = new Uint8Array(await datei.arrayBuffer());
  if (daten.length > MAX_DOKUMENT_MB * 1024 * 1024) throw new EingabeFehler(t.dateien.zuGross.replace("{mb}", String(MAX_DOKUMENT_MB)));
  const istExcel = new TextDecoder("latin1").decode(daten.slice(0, 4)) === "PK\u0003\u0004" && /\.xlsx$/i.test(datei.name);
  const mimeType = istExcel ? XLSX_TYP : dokumentTypAusInhalt(daten);
  if (!mimeType) throw new EingabeFehler(t.hvKonten.falscherTyp);
  const pruefsumme = createHash("sha256").update(daten).digest("hex");
  const gleich = await kontext.db.dokument.findFirst({ where: { pruefsumme, hausId }, select: { id: true } });
  if (gleich) return gleich.id;
  let seiten: string[] = [];
  let quelle: "PDF_TEXT" | "OCR" | "KEINE" = "KEINE";
  let hinweis: string | null = null;
  let seitenAnzahl: number | null = null;
  const speicherPfad = await speichere(kontext.mandant.id, "dokumente", istExcel ? "xlsx" : DOKUMENT_TYPEN[mimeType], daten);
  try {
    if (istExcel) {
      seiten = await excelAlsSeiten(daten);
      quelle = "PDF_TEXT";
      seitenAnzahl = seiten.length;
    } else {
      const text = await erkenneText(pfadAufDisk(speicherPfad), mimeType);
      ({ seiten, quelle, hinweis, seitenAnzahl } = text);
    }
  } catch (fehler) {
    console.error("Texterkennung HV-Bericht fehlgeschlagen", fehler);
  }
  const haus = await kontext.db.haus.findFirst({ where: { id: hausId }, select: { bezeichnung: true, gesellschaftId: true } });
  const dok = await kontext.db.dokument.create({
    data: {
      titel: fuelle(t.hvKonten.dokumentTitel, { haus: haus?.bezeichnung ?? "" }).slice(0, 300),
      kategorie: HV_BERICHT_KATEGORIE,
      speicherPfad,
      dateiname: (datei.name || "HV-Bericht").slice(0, 255),
      mimeType,
      groesseBytes: daten.length,
      pruefsumme,
      bestaetigt: true,
      textQuelle: quelle,
      textHinweis: hinweis,
      seitenAnzahl,
      hochgeladenVonId: kontext.benutzer.id,
      absenderArt: "HAUSVERWALTUNG",
      hausId,
    } as never,
    select: { id: true },
  });
  if (seiten.length) await kontext.db.dokumentSeite.createMany({ data: seiten.map((s, i) => ({ dokumentId: dok.id, nummer: i + 1, text: s.replace(/\u0000/g, "") })) as never });
  return dok.id;
}

async function seitenVon(kontext: Kontext, quelle: { dokumentId?: string; eingangId?: string }): Promise<{ seiten: string[]; dateiname: string }> {
  if (quelle.dokumentId) {
    const d = await kontext.db.dokument.findFirst({ where: { id: quelle.dokumentId }, select: { dateiname: true, seiten: { orderBy: { nummer: "asc" }, select: { nummer: true, text: true } } } });
    if (!d) return { seiten: [], dateiname: "" };
    const seiten: string[] = [];
    for (const s of d.seiten) seiten[s.nummer - 1] = s.text;
    return { seiten: Array.from(seiten, (s) => s ?? ""), dateiname: d.dateiname };
  }
  const e = await kontext.db.eingang.findFirst({ where: { id: quelle.eingangId }, select: { dateiname: true, seiten: true } });
  return { seiten: Array.isArray(e?.seiten) ? (e.seiten as unknown[]).map((s) => String(s ?? "")) : [], dateiname: e?.dateiname ?? "" };
}

/**
 * Liest einen HV-Bericht aus (KI, ohne Schlüssel Musterauslese) und speichert den geprüften
 * Vorschlag. Übernommen wird nichts. Das Haus kommt aus der Vorgabe oder aus IBAN bzw. Anschrift.
 * Quelle ist ein Dokument oder ein Eintrag im Posteingang (später: Anhang einer Mail).
 */
export async function leseHvBerichtAus(kontext: Kontext, quelle: { dokumentId?: string; eingangId?: string; hausId?: string }, t: Texte): Promise<string> {
  const modus = kiModus();
  if (modus === "aus") throw new EingabeFehler(t.datenhilfe.nichtKonfiguriert);
  const { seiten, dateiname } = await seitenVon(kontext, quelle);
  if (seiten.length === 0 || seiten.every((s) => !s.trim())) throw new EingabeFehler(t.datenhilfe.ohneText);
  const basis = { dokumentId: quelle.dokumentId ?? null, eingangId: quelle.eingangId ?? null, benutzerId: kontext.benutzer.id };
  let ergebnis: GeprufterHvBericht | null = null;
  let daten: Record<string, unknown>;
  if (modus === "demo") {
    ergebnis = pruefeHvBericht(demoHvBericht(seiten, dateiname), seiten, false);
    daten = { modell: t.datenhilfe.demoModell, status: "ERFOLGREICH", ergebnis };
  } else {
    try {
      const a = await fuehreHvBerichtAusleseDurch(seiten, t);
      ergebnis = a.ergebnis;
      daten = { modell: a.modell, status: "ERFOLGREICH", ergebnis: a.ergebnis, tokensEingabe: a.tokensEingabe, tokensAusgabe: a.tokensAusgabe };
    } catch (fehler) {
      if (!(fehler instanceof KiFehler)) console.error(fehler);
      daten = { modell: KI_MODELL, status: "FEHLER", fehler: fehler instanceof KiFehler ? fehler.message : fuelle(t.ki.fehlerVerbindung, { status: "–" }) };
    }
  }
  let hausId = quelle.hausId ?? null;
  if (!hausId && ergebnis?.istHvBericht) {
    const haeuser = await kontext.db.haus.findMany({ select: { id: true, bezeichnung: true, strasse: true, ort: true, hvKonten: { select: { iban: true } } } });
    hausId = ordneHausZu(ergebnis, seiten.join("\n"), haeuser.map((h) => ({ ...h, ibans: h.hvKonten.flatMap((k) => (k.iban ? [k.iban] : [])) })))?.hausId ?? null;
  }
  const a = await kontext.db.hvBerichtAuslese.create({ data: { ...basis, ...daten, hausId } as never, select: { id: true } });
  return a.id;
}

/**
 * Vorbereitung E-Mail-Postfach: prüft einen Eintrag im Posteingang (z. B. PDF-Anhang einer Mail)
 * ohne KI auf typische Angaben eines HV-Berichts und liest ihn nur dann aus. Das Ergebnis liegt
 * als Vorschlag zur Bestätigung beim Eintrag. Wird heute über den Knopf im Posteingang aufgerufen;
 * für den automatischen Abruf genügt ein Aufruf nach dem Anlegen des Eingangs (siehe docs).
 */
export async function pruefeEingangAufHvBericht(kontext: Kontext, eingangId: string, t: Texte): Promise<{ erkannt: boolean; ausleseId: string | null }> {
  const { seiten, dateiname } = await seitenVon(kontext, { eingangId });
  if (!istVermutlichHvBericht(seiten.join("\n"), dateiname)) return { erkannt: false, ausleseId: null };
  return { erkannt: true, ausleseId: await leseHvBerichtAus(kontext, { eingangId }, t) };
}

export type HvUebernahme = { kontostand: boolean; ueberweisungen: string[]; leerstaende: string[] };

/**
 * Übernimmt die bestätigten Teile eines ausgelesenen HV-Berichts an der Quelle: Kontostand (mit
 * Rückständen und Kautionen) am HV-Konto des Hauses (per IBAN, sonst das einzige aktive Konto;
 * ohne Konto wird eins mit der IBAN angelegt), Überweisungen an die Gesellschaft (gleiche
 * Überweisung wird nicht doppelt angelegt) und Leerstandsmeldungen für erkannte Einheiten.
 * Werte kommen nur aus dem gespeicherten, geprüften Ergebnis, nie aus dem Formular.
 */
export async function uebernehmeHvBericht(
  kontext: Kontext,
  ausleseId: string,
  hausId: string,
  wahl: HvUebernahme,
  t: Texte,
  f: Formatierer,
  /** Für das Fenster „Daten einspielen“: Quelle des Vorgangs */
  quelleVorgang: ImportQuelle = "HOCHLADEN",
): Promise<{ angelegt: number; importId: string }> {
  const a = await kontext.db.hvBerichtAuslese.findFirst({
    where: { id: ausleseId },
    select: { id: true, status: true, ergebnis: true, uebernommenAm: true, dokumentId: true, eingangId: true, dokument: { select: { titel: true } }, eingang: { select: { dateiname: true } } },
  });
  if (!a) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
  if (a.uebernommenAm) throw new EingabeFehler(t.hvKonten.schonUebernommen);
  const e = a.ergebnis as GeprufterHvBericht | null;
  if (a.status !== "ERFOLGREICH" || !e?.istHvBericht) throw new EingabeFehler(t.hvKonten.keinBericht);
  if (!e.stichtag) throw new EingabeFehler(t.hvKonten.ohneStichtag);
  const haus = await kontext.db.haus.findFirst({ where: { id: hausId }, select: { id: true, gesellschaftId: true, einheiten: { select: { id: true, bezeichnung: true } }, hvKonten: { select: { id: true, iban: true, aufgeloestAm: true } } } });
  if (!haus) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
  const titel = a.dokument?.titel ?? a.eingang?.dateiname ?? HV_BERICHT_KATEGORIE;
  const quelle = (seite: number) => fuelle(t.hvKonten.quelleBericht, { titel, datum: f.datum(e.stichtag!.wert), seite });
  const wer = kontext.benutzer.name;
  const gemeinsam = { dokumentId: a.dokumentId, hvAusleseId: a.id, erfasstVonName: wer };

  const seiteText = (seite: number) => fuelle(t.importprotokoll.fundstelleSeite, { seite });
  // Ein Vorgang, alles oder nichts: Konto, Kontostand, Überweisungen und Leerstandsmeldungen samt Protokoll.
  const vorgang = await fuehreImportDurch(
    kontext,
    { art: "HV_BERICHT", quelle: quelleVorgang, dateiname: titel, hausId, gesellschaftId: haus.gesellschaftId, stand: e.stichtag.wert, eingangId: a.eingangId, original: a.dokumentId ? { dokumentId: a.dokumentId } : null },
    t,
    async (db, h) => {
      const stichtag = e.stichtag!;
      // Konto: IBAN, sonst das einzige aktive Konto, sonst neu
      const aktiv = haus.hvKonten.filter((k) => !k.aufgeloestAm);
      let kontoId = (e.iban && haus.hvKonten.find((k) => k.iban && ibanKompakt(k.iban) === e.iban)?.id) || (aktiv.length === 1 ? aktiv[0].id : null);
      const brauchtKonto = (wahl.kontostand && e.werte.kontostand) || wahl.ueberweisungen.length > 0;
      if (!kontoId && brauchtKonto) {
        if (aktiv.length > 1 && !e.iban) throw new EingabeFehler(t.hvKonten.kontoUnklar);
        const neu = await db.hvKonto.create({ data: { hausId, iban: e.iban, bezeichnung: t.hvKonten.kontoAusBericht } as never, select: { id: true } });
        kontoId = neu.id;
      }
      let angelegt = 0;
      if (wahl.kontostand && e.werte.kontostand && kontoId) {
        const w = e.werte;
        h.fundstelle(seiteText(w.kontostand!.seite));
        await db.hvKontostand.create({
          data: {
            hvKontoId: kontoId,
            stichtag: alsDbDatum(stichtag.wert),
            betrag: w.kontostand!.wert,
            mietrueckstaende: w.mietrueckstaende?.wert ?? null,
            kautionen: w.kautionen?.wert ?? null,
            quelle: quelle(w.kontostand!.seite),
            seite: w.kontostand!.seite,
            ...gemeinsam,
          } as never,
        });
        angelegt++;
      }
      if (kontoId) {
        const vorhanden = await db.hvUeberweisung.findMany({ where: { hvKontoId: kontoId }, select: { datum: true, betrag: true } });
        const schon = new Set(vorhanden.map((v) => `${isoDatum(v.datum)}|${dezimal(v.betrag).toFixed(2)}`));
        for (const u of e.ueberweisungen) {
          const schluessel = `${u.datum}|${dezimal(u.betrag).toFixed(2)}`;
          if (!wahl.ueberweisungen.includes(`${u.datum}|${u.betrag}`) || schon.has(schluessel)) continue;
          schon.add(schluessel);
          h.fundstelle(seiteText(u.seite));
          await db.hvUeberweisung.create({
            data: { hvKontoId: kontoId, gesellschaftId: haus.gesellschaftId, datum: alsDbDatum(u.datum), betrag: zuText(dezimal(u.betrag)), quelle: quelle(u.seite), seite: u.seite, ...gemeinsam } as never,
          });
          angelegt++;
        }
      }
      for (const l of e.leerstaende) {
        if (!wahl.leerstaende.includes(l.einheit) || !l.status) continue;
        const einheit = ordneEinheitZu(l.einheit, haus.einheiten);
        if (!einheit) continue;
        h.fundstelle(seiteText(l.seite));
        await db.leerstandsmeldung.create({
          data: {
            einheitId: einheit.id,
            gemeldetAm: alsDbDatum(stichtag.wert),
            status: l.status as LeerstandStatus,
            freigegebenAb: l.freigegebenAb ? alsDbDatum(l.freigegebenAb) : null,
            einzugAb: l.einzugAb ? alsDbDatum(l.einzugAb) : null,
            quelle: quelle(l.seite),
            ...gemeinsam,
          } as never,
        });
        angelegt++;
      }
      h.fundstelle(null);
      await db.hvBerichtAuslese.update({ where: { id: a.id }, data: { uebernommenAm: new Date(), uebernommenVon: wer, hausId } });
      return { zahlen: { werte: angelegt }, wert: angelegt };
    },
  );
  return { angelegt: vorgang.wert ?? 0, importId: vorgang.vorgangId };
}

/** Verwirft einen Vorschlag; die Ablehnung steht im Importprotokoll (es werden keine Daten geändert). */
export async function verwerfeHvBericht(kontext: Kontext, ausleseId: string, t: Texte): Promise<void> {
  const a = await kontext.db.hvBerichtAuslese.findFirst({
    where: { id: ausleseId },
    select: { id: true, hausId: true, dokumentId: true, eingangId: true, verworfenAm: true, uebernommenAm: true, dokument: { select: { titel: true } }, eingang: { select: { dateiname: true } } },
  });
  if (!a) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
  if (a.verworfenAm || a.uebernommenAm) return;
  await kontext.db.hvBerichtAuslese.update({ where: { id: a.id }, data: { verworfenAm: new Date() } });
  await protokolliereAblehnung(
    kontext,
    { art: "HV_BERICHT", dateiname: a.dokument?.titel ?? a.eingang?.dateiname ?? HV_BERICHT_KATEGORIE, hausId: a.hausId, eingangId: a.eingangId, original: a.dokumentId ? { dokumentId: a.dokumentId } : null },
    t.importprotokoll.verworfenVonHand,
  );
}

/** Offene (nicht übernommene, nicht verworfene) Auslesen eines Hauses bzw. eines Posteingangs-Eintrags. */
export async function ladeOffeneAuslesen(kontext: Kontext, wo: { hausId?: string; eingangId?: string }) {
  const liste = await kontext.db.hvBerichtAuslese.findMany({
    where: { ...wo, uebernommenAm: null, verworfenAm: null },
    orderBy: { erstelltAm: "desc" },
    select: { id: true, hausId: true, modell: true, status: true, ergebnis: true, fehler: true, erstelltAm: true, dokumentId: true, dokument: { select: { titel: true } }, eingang: { select: { dateiname: true } } },
  });
  return liste.map((x) => ({ ...x, ergebnis: x.ergebnis as GeprufterHvBericht | null }));
}
