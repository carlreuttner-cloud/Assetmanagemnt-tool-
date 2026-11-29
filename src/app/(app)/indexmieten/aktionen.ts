"use server";

import { notFound } from "next/navigation";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { dezimal, zuText } from "@/lib/geld";
import { leseIndexCsv, type GeleseneReihe } from "@/lib/indexmiete";
import { AbrufFehler, VPI_QUELLE, rufeVpiAb, vpiAbrufEingerichtet } from "@/lib/vpi-abruf";

/** Speichert Monatswerte; vorhandene Werte werden nur bei Änderung überschrieben (mit Protokoll). */
async function speichereReihe(kontext: Kontext, reihe: GeleseneReihe, basisjahr: number, quelle: string, t: Texte) {
  const { db } = kontext;
  const vorhanden = await db.indexwert.findMany({ where: { reihe: "VPI", basisjahr }, select: { id: true, monat: true, wert: true } });
  const nachMonat = new Map(vorhanden.map((v) => [v.monat.toISOString().slice(0, 10), v]));
  const jetzt = new Date();
  let neu = 0;
  const anlegen: Array<Record<string, unknown>> = [];
  for (const w of reihe.werte) {
    const alt = nachMonat.get(w.monat);
    if (!alt) {
      anlegen.push({ reihe: "VPI", basisjahr, monat: alsDbDatum(w.monat), wert: w.wert, quelle, abgerufenAm: jetzt });
      neu++;
    } else if (!dezimal(alt.wert).equals(dezimal(w.wert))) {
      await db.indexwert.update({ where: { id: alt.id }, data: { wert: w.wert, quelle, abgerufenAm: jetzt } });
      neu++;
    }
  }
  if (anlegen.length > 0) await db.indexwert.createMany({ data: anlegen as never });
  return { ok: fuelle(t.indexmieten.abrufErfolg, { anzahl: reihe.werte.length, jahr: basisjahr, neu }) };
}

export async function vpiAbrufen(): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("mieter", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const ti = t.indexmieten;
    if (!vpiAbrufEingerichtet()) throw new EingabeFehler(ti.nichtEingerichtet);
    let reihe: GeleseneReihe;
    try {
      reihe = await rufeVpiAb(new Date().getFullYear() - 15);
    } catch (e) {
      if (!(e instanceof AbrufFehler)) throw e;
      const trenner = e.message.indexOf(":");
      const art = trenner < 0 ? e.message : e.message.slice(0, trenner);
      const rest = trenner < 0 ? "" : e.message.slice(trenner + 1);
      if (art === "status") throw new EingabeFehler(fuelle(ti.abrufFehler.status, { status: rest }));
      if (art === "meldung") throw new EingabeFehler(fuelle(ti.abrufFehler.meldung, { meldung: rest }));
      if (art === "nichtEingerichtet") throw new EingabeFehler(ti.nichtEingerichtet);
      throw new EingabeFehler(ti.abrufFehler[art as "verbindung" | "format" | "leer"] ?? ti.abrufFehler.format);
    }
    if (reihe.basisjahr === null) throw new EingabeFehler(ti.abrufFehler.basisjahr);
    return speichereReihe(kontext, reihe, reihe.basisjahr, VPI_QUELLE, t);
  });
}

export async function vpiImportieren(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("mieter", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const ti = t.indexmieten;
    const lies = formularLeser(fd, kontext.mandant.sprache);
    const reihe = leseIndexCsv(lies.pflicht("csv", ti.csv));
    if (reihe.werte.length === 0) throw new EingabeFehler(ti.abrufFehler.leer);
    const angegeben = lies.text("basisjahr");
    const basisjahr = reihe.basisjahr ?? (angegeben && /^(19|20)\d{2}$/.test(angegeben) ? Number(angegeben) : null);
    if (basisjahr === null) throw new EingabeFehler(ti.abrufFehler.basisjahr);
    return speichereReihe(kontext, reihe, basisjahr, (lies.text("quelle") ?? ti.importQuelleStandard).slice(0, 200), t);
  });
}

/** Indexregel eines Mietverhältnisses laut Vertrag speichern; leere Felder bleiben unbekannt. */
export async function indexRegelSpeichern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("mieter", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const ti = t.indexmieten;
    const sicht = await sichtbarkeit(kontext);
    const mv = await kontext.db.mietverhaeltnis.findFirst({ where: { id, einheit: { hausId: erlaubt(sicht.hausIds) } }, select: { id: true } });
    if (!mv) notFound();
    const lies = formularLeser(fd, kontext.mandant.sprache);
    const monatRoh = lies.text("indexBasisMonat");
    if (monatRoh && !/^\d{4}-\d{2}$/.test(monatRoh)) throw new EingabeFehler(fuelle(t.fehler.datum, { feld: ti.basisMonat }));
    const jahrRoh = lies.text("indexBasisjahr");
    if (jahrRoh && !/^(19|20)\d{2}$/.test(jahrRoh)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: ti.basisjahr }));
    const abstandRoh = lies.text("indexMindestabstandMonate");
    if (abstandRoh && !/^\d{1,3}$/.test(abstandRoh)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: ti.mindestabstand }));
    const art = lies.text("indexSchwelleArt");
    await kontext.db.mietverhaeltnis.update({
      where: { id },
      data: {
        indexmiete: fd.get("indexmiete") === "an",
        indexBasisMonat: monatRoh ? alsDbDatum(`${monatRoh}-01`) : null,
        indexBasisjahr: jahrRoh ? Number(jahrRoh) : null,
        indexBasisWert: zuText(lies.zahlOptional("indexBasisWert", ti.basisWert)),
        indexSchwelle: zuText(lies.zahlOptional("indexSchwelle", ti.schwelle)),
        indexSchwelleArt: art === "PROZENT" || art === "PUNKTE" ? art : null,
        indexWeitergabeProzent: zuText(lies.prozentOptional("indexWeitergabeProzent", ti.weitergabe)),
        indexMindestabstandMonate: abstandRoh ? Number(abstandRoh) : null,
      },
    });
    return { ok: t.allgemein.gespeichert };
  });
}
