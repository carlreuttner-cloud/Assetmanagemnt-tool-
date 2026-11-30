"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug, pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { speichere } from "@/lib/dateispeicher";
import { VORLAGEN_ARTEN, katalogBericht, leseVorlagenZeilen } from "@/lib/daten/vorlagen";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { fuehreVorlagenAnalyseDurch, KiFehler, kiModus } from "@/lib/ki-claude";
import { MAX_VORLAGE_MB, datenkatalog, demoAnalyse, pruefeAnalyse, uebernehmeZuordnungen, vorlagenFormat, type VorlagenStruktur, type Zuordnung } from "@/lib/vorlagen";
import { entpackeZip } from "@/lib/zip";

async function schreibKontext() {
  const kontext = await pruefeZugriff("berichte", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  return { kontext, sicht, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

async function vorlage(id: string) {
  const k = await schreibKontext();
  const v = await k.db.berichtsvorlage.findFirst({ where: { id } });
  if (!v) throw new EingabeFehler(k.t.vorlagen.fehler.nichtGefunden);
  await pruefeSichtbar(k.kontext, "berichtsvorlage", id);
  return { ...k, v };
}

/** Neue Vorlage oder neue Version einer vorhandenen Vorlage (Feld „vorgaengerId“). */
export async function vorlageHochladen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tv = t.vorlagen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const vorgaengerId = f.text("vorgaengerId");
    const vorgaenger = vorgaengerId ? await db.berichtsvorlage.findFirst({ where: { id: vorgaengerId }, select: { id: true, name: true, berichtArt: true, gesellschaftId: true, version: true } }) : null;
    if (vorgaengerId && !vorgaenger) throw new EingabeFehler(tv.fehler.nichtGefunden);
    if (vorgaenger) await pruefeSichtbar(kontext, "berichtsvorlage", vorgaenger.id);
    const name = vorgaenger?.name ?? f.pflicht("name", tv.name).slice(0, 120);
    const berichtArt = vorgaenger?.berichtArt ?? f.auswahl("berichtArt", tv.berichtArt, VORLAGEN_ARTEN);
    const gesellschaftId = vorgaenger ? vorgaenger.gesellschaftId : f.text("gesellschaftId");
    if (gesellschaftId) await pruefeBezug(kontext, { gesellschaftId });

    const datei = fd.get("datei");
    if (!(datei instanceof File) || datei.size === 0) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: tv.datei }));
    if (datei.size > MAX_VORLAGE_MB * 1024 * 1024) throw new EingabeFehler(fuelle(tv.fehler.zuGross, { mb: MAX_VORLAGE_MB }));
    const daten = new Uint8Array(await datei.arrayBuffer());
    let dateien: Map<string, Uint8Array> | null = null;
    try {
      if (daten[0] === 0x50 && daten[1] === 0x4b) dateien = entpackeZip(daten);
    } catch {
      dateien = null;
    }
    const format = vorlagenFormat(daten, dateien);
    if (!format) throw new EingabeFehler(tv.fehler.falscherTyp);
    const speicherPfad = await speichere(kontext.mandant.id, "vorlagen", format.toLowerCase(), daten);
    // Version fortlaufend je Name und Berichtsart (auch wenn ohne Vorgänger derselbe Name erneut hochgeladen wird)
    const letzte = await db.berichtsvorlage.findFirst({ where: { name, berichtArt, gesellschaftId: gesellschaftId ?? null }, orderBy: { version: "desc" }, select: { id: true, version: true } });
    const v = await db.berichtsvorlage.create({
      data: {
        name,
        berichtArt,
        gesellschaftId: gesellschaftId ?? null,
        version: (letzte?.version ?? 0) + 1,
        vorgaengerId: vorgaenger?.id ?? letzte?.id ?? null,
        format,
        dateiname: datei.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").slice(0, 200) || `vorlage.${format.toLowerCase()}`,
        speicherPfad,
        groesse: daten.length,
        erstelltVonId: kontext.benutzer.id,
        erstelltVonName: kontext.benutzer.name,
      } as never,
      select: { id: true },
    });
    neu = v.id;
  });
  if (neu) redirect(`/berichte/vorlagen/${neu}`);
  return ergebnis;
}

/** Strukturanalyse auf Knopfdruck: Positionen und Zuordnungsvorschläge; gilt erst nach Bestätigung. */
export async function vorlageAnalysieren(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t, v } = await vorlage(id);
    const tv = t.vorlagen;
    if (v.status === "ARCHIVIERT") throw new EingabeFehler(tv.fehler.nichtAktiv);
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(tv.fehler.kiAus);
    const zeilen = await leseVorlagenZeilen(v.format, v.speicherPfad);
    if (zeilen.length === 0) throw new EingabeFehler(tv.fehler.keinText);
    const bericht = await katalogBericht(kontext, sicht, v.berichtArt, v.gesellschaftId);
    if (!bericht) throw new EingabeFehler(tv.fehler.keineGesellschaft);
    const katalog = datenkatalog(bericht.inhalt);
    let ergebnis: { struktur: VorlagenStruktur; zuordnungen: Zuordnung[] };
    let modell = tv.demoModell;
    try {
      if (modus === "claude") {
        const r = await fuehreVorlagenAnalyseDurch(v.format, zeilen, katalog, t);
        ergebnis = r.ergebnis;
        modell = r.modell;
      } else ergebnis = pruefeAnalyse(demoAnalyse(zeilen, katalog), zeilen, katalog);
    } catch (e) {
      throw new EingabeFehler(e instanceof KiFehler ? e.message : t.ki.fehlerFormat);
    }
    if (ergebnis.struktur.positionen.length === 0) throw new EingabeFehler(tv.fehler.keinePositionen);
    const alt = v.vorgaengerId ? await db.berichtsvorlage.findFirst({ where: { id: v.vorgaengerId, bestaetigtAm: { not: null } }, select: { struktur: true, zuordnungen: true } }) : null;
    const zuordnungen = uebernehmeZuordnungen(ergebnis, alt?.struktur && alt.zuordnungen ? { struktur: alt.struktur as unknown as VorlagenStruktur, zuordnungen: alt.zuordnungen as unknown as Zuordnung[] } : null);
    // Vorschläge sind noch nicht bestätigt: datenpunkt bleibt leer, bis der Mitarbeiter bestätigt.
    await db.berichtsvorlage.update({
      where: { id },
      data: { struktur: ergebnis.struktur as never, zuordnungen: zuordnungen.map((z) => ({ nr: z.nr, vorschlag: z.vorschlag ?? z.datenpunkt, datenpunkt: null })) as never, analyseModell: modell, analysiertAm: new Date(), status: "ZUORDNUNG_OFFEN", bestaetigtVonName: null, bestaetigtAm: null },
    });
    refresh();
  });
}

/** Bestätigt die Zuordnung aller Positionen (Auswahl je Position) und aktiviert die Vorlage; der Vorgänger wird archiviert. */
export async function zuordnungBestaetigen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t, v } = await vorlage(id);
    const tv = t.vorlagen;
    const struktur = v.struktur as unknown as VorlagenStruktur | null;
    if (!struktur || v.status === "ARCHIVIERT" || v.status === "NEU") throw new EingabeFehler(tv.fehler.nichtAktiv);
    const bericht = await katalogBericht(kontext, sicht, v.berichtArt, v.gesellschaftId);
    if (!bericht) throw new EingabeFehler(tv.fehler.keineGesellschaft);
    const schluessel = new Set(datenkatalog(bericht.inhalt).map((k) => k.schluessel));
    const bisher = (v.zuordnungen as unknown as Zuordnung[] | null) ?? [];
    const zuordnungen: Zuordnung[] = struktur.positionen.map((p) => {
      const wahl = String(fd.get(`z-${p.nr}`) ?? "");
      if (wahl && !schluessel.has(wahl)) throw new EingabeFehler(t.fehler.unbekannt);
      return { nr: p.nr, datenpunkt: wahl || null, vorschlag: bisher.find((z) => z.nr === p.nr)?.vorschlag ?? null };
    });
    await db.berichtsvorlage.update({ where: { id }, data: { zuordnungen: zuordnungen as never, status: "AKTIV", bestaetigtVonName: kontext.benutzer.name, bestaetigtAm: new Date() } });
    if (v.vorgaengerId) await db.berichtsvorlage.updateMany({ where: { id: v.vorgaengerId, status: { not: "ARCHIVIERT" } }, data: { status: "ARCHIVIERT" } });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function vorlageArchivieren(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await vorlage(id);
    await db.berichtsvorlage.update({ where: { id }, data: { status: "ARCHIVIERT" } });
    refresh();
  });
}
