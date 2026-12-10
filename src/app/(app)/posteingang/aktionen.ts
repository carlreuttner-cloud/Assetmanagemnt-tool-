"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { gibAusQuarantaeneFrei } from "@/lib/daten/einspielen";
import { formatierer } from "@/lib/format";
import { ladeEingangKandidaten, nimmAuf, uebernimmAlsImport, lehneEingangAb, type Uebernahme } from "@/lib/daten/eingang";
import { ABSENDER_ARTEN, DOKUMENT_KATEGORIEN, type AbsenderArt } from "@/lib/dokument-vorschlag";
import type { EingangVorschlag } from "@/lib/eingang";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { istAbsenderMuster, neueKennung, normalisiereAdresse } from "@/lib/mail-eingang";
import { MAX_GUELTIG_TAGE, neuerSchluessel } from "@/lib/upload-link";

const MAX_DATEIEN = 20;

async function schreibKontext() {
  const kontext = await pruefeZugriff("dokumente", "schreiben");
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

/** Mehrere Dateien in den Posteingang aufnehmen (Prüfung, Texterkennung, Vorschlag). */
export async function eingangHochladen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const te = t.eingang;
    const dateien = fd.getAll("dateien").filter((d): d is File => d instanceof File && d.size > 0).slice(0, MAX_DATEIEN);
    if (dateien.length === 0) throw new EingabeFehler(t.dateien.keineDatei);
    let ok = 0;
    const fehler: string[] = [];
    for (const datei of dateien) {
      const r = await nimmAuf(db, kontext.mandant, { daten: new Uint8Array(await datei.arrayBuffer()), dateiname: datei.name, quelle: "HOCHLADEN", hochgeladenVonId: kontext.benutzer.id });
      if (r.ok) ok++;
      else fehler.push(r.fehler);
    }
    refresh();
    if (ok === 0) throw new EingabeFehler(`${te.nichtAufgenommen} ${fehler.join("; ")}`);
    return { ok: [fuelle(te.aufgenommen, { anzahl: ok }), fehler.length ? `${te.nichtAufgenommen} ${fehler.join("; ")}` : ""].filter(Boolean).join(" ") };
  });
}

/** Liest die geprüften Felder; die Zuordnung muss ein Objekt des Mandanten sein. */
async function leseUebernahme(fd: FormData, db: Awaited<ReturnType<typeof schreibKontext>>["db"], t: ReturnType<typeof texte>, sprache: string): Promise<Uebernahme> {
  const td = t.dateien;
  const f = formularLeser(fd, sprache);
  const kategorie = f.text("kategorie");
  if (kategorie && !DOKUMENT_KATEGORIEN.some((k) => k.name === kategorie)) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.kategorie }));
  const jahrText = f.text("jahr");
  const jahr = jahrText ? Number(jahrText) : null;
  if (jahrText && (!/^\d{4}$/.test(jahrText) || jahr! < 1900 || jahr! > 2100)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: td.jahr }));
  const datum = f.datumOptional("dokumentDatum", td.datum);
  const absenderArt = f.text("absenderArt") as AbsenderArt | null;
  if (absenderArt && !ABSENDER_ARTEN.includes(absenderArt)) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.absender }));
  const zuordnung = f.text("zuordnung");
  let objekt: Uebernahme["objekt"] = null;
  if (zuordnung) {
    const [art, id] = zuordnung.split(":");
    const k = (await ladeEingangKandidaten(db)).find((x) => x.art === art && x.id === id);
    if (!k) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.zuordnung }));
    objekt = { art: k.art, id: k.id, name: k.name };
  }
  return { titel: f.pflicht("titel", td.name), kategorie, jahr, datum, absenderArt, absenderName: f.text("absenderName")?.slice(0, 200) ?? null, objekt };
}

/** Zuordnung nur zu Objekten im Datenumfang des Benutzers. */
async function pruefeObjekt(kontext: Awaited<ReturnType<typeof schreibKontext>>["kontext"], objekt: Uebernahme["objekt"]) {
  if (!objekt) return;
  await pruefeBezug(kontext, objekt.art === "gesellschaft" ? { gesellschaftId: objekt.id } : objekt.art === "haus" ? { hausId: objekt.id } : { kreditId: objekt.id });
}

export async function eingangUebernehmen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const u = await leseUebernahme(fd, db, t, kontext.mandant.sprache);
    const e = await db.eingang.findFirst({ where: { id }, select: { status: true } });
    if (!e || !["ZU_PRUEFEN", "UNSICHER"].includes(e.status)) throw new EingabeFehler(t.fehler.unbekannt);
    await pruefeObjekt(kontext, u.objekt);
    await uebernimmAlsImport(kontext, t, id, u);
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(`/posteingang/${id}`);
}

/** Übernimmt einen sicheren Vorschlag unverändert (nur Status „zu prüfen“ mit Sicherheit „sicher“). */
export async function schnellUebernehmen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const e = await db.eingang.findFirst({ where: { id }, select: { status: true, vorschlag: true } });
    const v = e?.vorschlag as unknown as EingangVorschlag | null;
    if (!e || e.status !== "ZU_PRUEFEN" || !v || v.sicherheit !== "hoch") throw new EingabeFehler(t.fehler.unbekannt);
    await pruefeObjekt(kontext, v.objekt);
    await uebernimmAlsImport(kontext, t, id, { titel: v.titel, kategorie: v.kategorie, jahr: v.jahr, datum: v.datum, absenderArt: v.absenderArt, absenderName: v.absenderName, objekt: v.objekt });
    refresh();
  });
}

export async function eingangAblehnen(id: string): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const e = await db.eingang.findFirst({ where: { id }, select: { status: true } });
    if (!e || e.status === "UEBERNOMMEN") throw new EingabeFehler(t.fehler.unbekannt);
    await lehneEingangAb(kontext, t, id);
  });
  if (ergebnis.fehler) return ergebnis;
  redirect("/posteingang");
}

/** Gibt eine Mail aus der Quarantäne zur Prüfung frei. */
/** Gibt einen Eintrag aus der Quarantäne frei; auf Wunsch wird der Absender künftig erlaubt. */
export async function eingangFreigeben(id: string, erlauben = false): Promise<AktionsErgebnis> {
  let ziel: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const e = await db.eingang.findFirst({ where: { id }, select: { status: true, quelle: true, vorschlag: true, absenderAdresse: true, absenderHinweis: true } });
    if (!e || e.status !== "QUARANTAENE") throw new EingabeFehler(t.fehler.unbekannt);
    const v = e.vorschlag as unknown as EingangVorschlag | null;
    // Anhänge der Import-Adresse laufen nach der Freigabe durch die Einspiel-Pipeline und warten dort als Vorschlag.
    if (e.quelle === "IMPORT_ADRESSE" || e.quelle === "TEAM_POSTFACH") ziel = (await gibAusQuarantaeneFrei(kontext, t, formatierer(kontext.mandant), id))?.sitzungId ?? null;
    else await db.eingang.update({ where: { id }, data: { status: v && v.sicherheit !== "niedrig" ? "ZU_PRUEFEN" : "UNSICHER" } });
    if (erlauben && e.absenderAdresse && istAbsenderMuster(e.absenderAdresse)) {
      const adresse = normalisiereAdresse(e.absenderAdresse);
      if (!(await db.mailAbsender.findFirst({ where: { adresse }, select: { id: true } })))
        await db.mailAbsender.create({ data: { adresse, name: e.absenderHinweis, absenderArt: v?.absenderArt ?? null, erstelltVonId: kontext.benutzer.id } as never });
    }
    refresh();
  });
  if (!ergebnis.fehler && ziel) redirect(`/einspielen?sitzung=${ziel}`);
  return ergebnis;
}

/** Legt die Import-Adresse an oder erneuert sie (die alte Adresse nimmt danach nichts mehr an). */
export async function postfachErneuern(): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db } = await schreibKontext();
    const kennung = neueKennung(kontext.mandant.name);
    const vorhanden = await db.mailPostfach.findFirst({ select: { id: true } });
    if (vorhanden) await db.mailPostfach.update({ where: { id: vorhanden.id }, data: { kennung, aktiv: true } });
    else await db.mailPostfach.create({ data: { kennung } as never });
    refresh();
  });
}

export async function postfachSchalten(aktiv: boolean): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await schreibKontext();
    await db.mailPostfach.updateMany({ data: { aktiv } });
    refresh();
  });
}

export async function mailAbsenderAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tm = t.mailEingang;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const adresse = normalisiereAdresse(f.pflicht("adresse", tm.adresse));
    if (!istAbsenderMuster(adresse)) throw new EingabeFehler(tm.adresseFehler);
    const absenderArt = f.text("absenderArt") as AbsenderArt | null;
    if (absenderArt && !ABSENDER_ARTEN.includes(absenderArt)) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: t.dateien.absender }));
    if (await db.mailAbsender.findFirst({ where: { adresse }, select: { id: true } })) throw new EingabeFehler(tm.schonBekannt);
    await db.mailAbsender.create({ data: { adresse, name: f.text("name")?.slice(0, 200) ?? null, absenderArt, weiterleiter: fd.get("weiterleiter") === "on", erstelltVonId: kontext.benutzer.id } as never });
    refresh();
    return { ok: tm.angelegt };
  });
}

export async function mailAbsenderLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await schreibKontext();
    await db.mailAbsender.deleteMany({ where: { id } });
    refresh();
  });
}

export async function regelLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await schreibKontext();
    await db.zuordnungsregel.deleteMany({ where: { id } });
    refresh();
  });
}

/** Legt einen Upload-Link an. Der Link wird nur in dieser Antwort angezeigt, gespeichert wird der Hash. */
export async function uploadLinkAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tu = t.uploadLink;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const name = f.pflicht("name", tu.name).slice(0, 120);
    const absenderArt = f.text("absenderArt") as AbsenderArt | null;
    if (absenderArt && !ABSENDER_ARTEN.includes(absenderArt)) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: t.dateien.absender }));
    const tageText = f.text("tage") ?? "30";
    const tage = Number(tageText);
    if (!/^\d{1,3}$/.test(tageText) || tage < 1 || tage > MAX_GUELTIG_TAGE) throw new EingabeFehler(fuelle(tu.tageFehler, { max: MAX_GUELTIG_TAGE }));
    const gueltigBis = new Date();
    gueltigBis.setDate(gueltigBis.getDate() + tage);
    gueltigBis.setHours(23, 59, 59, 0);
    const s = neuerSchluessel();
    await db.uploadLink.create({ data: { name, absenderArt, schluesselHash: s.hash, schluesselEnde: s.ende, gueltigBis, erstelltVonId: kontext.benutzer.id } as never });
    // Öffentliche Adresse aus APP_URL (Produktion), sonst aus der Anfrage (lokal)
    let basis = process.env.APP_URL?.replace(/\/+$/, "");
    if (!basis) {
      const h = await headers();
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
      basis = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
    }
    refresh();
    return { ok: fuelle(tu.angelegt, { url: `${basis}/hochladen/${s.schluessel}` }) };
  });
}

export async function uploadLinkWiderrufen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await schreibKontext();
    const link = await db.uploadLink.findFirst({ where: { id, widerrufenAm: null }, select: { id: true } });
    if (link) await db.uploadLink.update({ where: { id }, data: { widerrufenAm: new Date() } });
    refresh();
  });
}
