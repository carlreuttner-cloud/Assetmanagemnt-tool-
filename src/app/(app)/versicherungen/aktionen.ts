"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { pruefeBezug, pruefeSichtbar } from "@/lib/auth/datensatz";
import { alsDbDatum } from "@/lib/datum";
import { speichereVorlauf } from "@/lib/daten/versicherungen";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { RISIKEN, VERSICHERUNG_ARTEN, VERSICHERUNG_ZAHLWEISEN } from "@/lib/versicherung";
import { VERSICHERUNG_DOKUMENTARTEN } from "@/lib/versicherung-dokumente";

/** Ja/Nein/unbekannt aus einer Auswahl („ja“, „nein“, leer). */
const jaNein = (w: string | null): boolean | null => (w === "ja" ? true : w === "nein" ? false : null);

function ganzzahl(w: string | null, feld: string, min: number, max: number, meldung: string): number | null {
  if (!w) return null;
  if (!/^\d{1,3}$/.test(w) || Number(w) < min || Number(w) > max) throw new EingabeFehler(fuelle(meldung, { feld }));
  return Number(w);
}

/** Legt eine Police an (id null) oder ändert sie. */
export async function versicherungSpeichern(id: string | null, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tv = t.versicherungen;
    const tf = tv.felder;
    const db = kontext.db;
    if (id) await pruefeSichtbar(kontext, "versicherung", id);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const datum = (name: string, feld: string) => {
      const w = f.datumOptional(name, feld);
      return w ? alsDbDatum(w) : null;
    };
    // Haus oder Gesellschaft: Bei einem Haus gilt dessen Gesellschaft.
    const hausId = f.text("hausId");
    let gesellschaftId = f.text("gesellschaftId");
    if (hausId) {
      const h = await db.haus.findFirst({ where: { id: hausId }, select: { gesellschaftId: true } });
      if (!h) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: tf.haus }));
      gesellschaftId = h.gesellschaftId;
    }
    if (!gesellschaftId) throw new EingabeFehler(tv.fehlerBezug);
    await pruefeBezug(kontext, { gesellschaftId, hausId });
    const daten = {
      gesellschaftId,
      hausId: hausId ?? null,
      art: f.auswahl("art", tf.art, VERSICHERUNG_ARTEN),
      bezeichnung: f.text("bezeichnung")?.slice(0, 200) ?? null,
      versicherer: f.pflicht("versicherer", tf.versicherer).slice(0, 200),
      makler: f.text("makler")?.slice(0, 200) ?? null,
      policennummer: f.text("policennummer")?.slice(0, 100) ?? null,
      versicherungsnehmer: f.text("versicherungsnehmer")?.slice(0, 200) ?? null,
      beginn: datum("beginn", tf.beginn),
      ablauf: datum("ablauf", tf.ablauf),
      kuendigungsfristMonate: ganzzahl(f.text("kuendigungsfristMonate"), tf.kuendigungsfristMonate, 0, 36, tv.fehlerMonate),
      automatischeVerlaengerung: jaNein(f.text("automatischeVerlaengerung")),
      verlaengerungMonate: ganzzahl(f.text("verlaengerungMonate"), tf.verlaengerungMonate, 1, 120, tv.fehlerMonate) ?? 12,
      kuendigenZum: datum("kuendigenZum", tf.kuendigenZum),
      gekuendigtZum: datum("gekuendigtZum", tf.gekuendigtZum),
      versicherungssumme: f.betragOptional("versicherungssumme", tf.versicherungssumme),
      wert1914: f.betragOptional("wert1914", tf.wert1914),
      anpassungsfaktor: f.zahlOptional("anpassungsfaktor", tf.anpassungsfaktor),
      selbstbehalt: f.betragOptional("selbstbehalt", tf.selbstbehalt),
      jahrespraemie: f.betragOptional("jahrespraemie", tf.jahrespraemie),
      zahlweise: f.text("zahlweise") ? f.auswahl("zahlweise", tf.zahlweise, VERSICHERUNG_ZAHLWEISEN) : null,
      ...Object.fromEntries(RISIKEN.map((r) => [r, jaNein(f.text(r))])),
      mietausfallMonate: ganzzahl(f.text("mietausfallMonate"), tf.mietausfallMonate, 1, 60, tv.fehlerMonate),
      quelle: f.text("quelle")?.slice(0, 300) ?? null,
      stand: datum("stand", tf.stand),
      notiz: f.text("notiz")?.slice(0, 2000) ?? null,
    };
    for (const [feld, wert] of Object.entries({ versicherungssumme: daten.versicherungssumme, wert1914: daten.wert1914, selbstbehalt: daten.selbstbehalt, jahrespraemie: daten.jahrespraemie, anpassungsfaktor: daten.anpassungsfaktor })) {
      if (wert && wert.isNegative()) throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: tf[feld as keyof typeof tf] }));
    }
    if (daten.ablauf && daten.beginn && daten.ablauf < daten.beginn) throw new EingabeFehler(tv.fehlerAblauf);
    const werte = { ...daten, versicherungssumme: daten.versicherungssumme?.toFixed() ?? null, wert1914: daten.wert1914?.toFixed() ?? null, anpassungsfaktor: daten.anpassungsfaktor?.toFixed() ?? null, selbstbehalt: daten.selbstbehalt?.toFixed() ?? null, jahrespraemie: daten.jahrespraemie?.toFixed() ?? null };
    const v = id ? await db.versicherung.update({ where: { id }, data: werte as never, select: { id: true } }) : await db.versicherung.create({ data: werte as never, select: { id: true } });
    ziel = `/versicherungen/${v.id}`;
  });
  if (ergebnis.fehler || !ziel) return ergebnis;
  redirect(ziel);
}

export async function versicherungLoeschen(id: string): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    await pruefeSichtbar(kontext, "versicherung", id);
    // Dokumente bleiben erhalten (Verknüpfung wird gelöst).
    await kontext.db.versicherung.delete({ where: { id } });
  });
  if (ergebnis.fehler) return ergebnis;
  redirect("/versicherungen");
}

/** Bank eines Kredits als Sicherungsgläubiger und Nachweis an die Bank je Police. */
export async function kreditBezugSpeichern(versicherungId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tv = t.versicherungen;
    await pruefeSichtbar(kontext, "versicherung", versicherungId);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const kreditId = f.pflicht("kreditId", tv.kredit.kredit);
    await pruefeBezug(kontext, { kreditId });
    const datum = (name: string, feld: string) => {
      const w = f.datumOptional(name, feld);
      return w ? alsDbDatum(w) : null;
    };
    const daten = {
      sicherungsschein: f.text("sicherungsschein") === "ja",
      sicherungsscheinDatum: datum("sicherungsscheinDatum", tv.kredit.sicherungsscheinDatum),
      nachweisAnBankAm: datum("nachweisAnBankAm", tv.kredit.nachweisAnBankAm),
    };
    const db = kontext.db;
    if (f.text("entfernen") === "ja") {
      await db.versicherungKredit.deleteMany({ where: { versicherungId, kreditId } });
      refresh();
      return { ok: tv.kredit.entfernt };
    }
    const vorhanden = await db.versicherungKredit.findFirst({ where: { versicherungId, kreditId }, select: { id: true } });
    if (vorhanden) await db.versicherungKredit.update({ where: { id: vorhanden.id }, data: daten });
    else await db.versicherungKredit.create({ data: { versicherungId, kreditId, ...daten } as never });
    refresh();
    return { ok: tv.kredit.gespeichert };
  });
}

/** Verknüpft ein vorhandenes Dokument mit der Police (Art als Kategorie) bzw. löst die Verknüpfung. */
export async function dokumentVerknuepfen(versicherungId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tv = t.versicherungen;
    await pruefeSichtbar(kontext, "versicherung", versicherungId);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const db = kontext.db;
    const dokumentId = f.pflicht("dokumentId", tv.dokumente.dokument);
    // Dokument über die gefilterte Tabelle laden: Dokumenttyp-Rechte und Ausschnitt gelten.
    const dok = await db.dokument.findFirst({ where: { id: dokumentId }, select: { id: true, versicherungId: true } });
    if (!dok) notFound();
    if (f.text("loesen") === "ja") {
      if (dok.versicherungId !== versicherungId) notFound();
      await db.dokument.update({ where: { id: dokumentId }, data: { versicherungId: null } });
      refresh();
      return { ok: tv.dokumente.geloest };
    }
    const v = await db.versicherung.findFirst({ where: { id: versicherungId }, select: { hausId: true, gesellschaftId: true } });
    if (!v) notFound();
    const kategorie = f.auswahl("kategorie", tv.dokumente.art, VERSICHERUNG_DOKUMENTARTEN);
    await db.dokument.update({
      where: { id: dokumentId },
      // Haus bzw. Gesellschaft mitsetzen, damit das Dokument in Datenraum und Dokumentenliste am richtigen Objekt hängt.
      data: { versicherungId, kategorie, ...(v.hausId ? { hausId: v.hausId } : { gesellschaftId: v.gesellschaftId }) },
    });
    refresh();
    return { ok: tv.dokumente.verknuepft };
  });
}

/** Versicherungsauflage im Kreditvertrag anlegen bzw. ändern (je Kredit und Art eine). */
export async function auflageSpeichern(kreditId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("gesellschaften", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const ta = t.versicherungen.auflage;
    await pruefeSichtbar(kontext, "kredit", kreditId);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", ta.art, VERSICHERUNG_ARTEN);
    const erster = f.datumOptional("nachweisErsterTermin", ta.erster);
    const daten = {
      sicherungsscheinErforderlich: f.text("sicherungsscheinErforderlich") === "ja",
      nachweisErsterTermin: erster ? alsDbDatum(erster) : null,
      nachweisIntervallMonate: ganzzahl(f.text("nachweisIntervallMonate"), ta.intervall, 1, 60, t.versicherungen.fehlerMonate),
      quelle: f.text("quelle")?.slice(0, 300) ?? null,
      notiz: f.text("notiz")?.slice(0, 1000) ?? null,
    };
    const db = kontext.db;
    const vorhanden = await db.versicherungsauflage.findFirst({ where: { kreditId, art }, select: { id: true } });
    if (vorhanden) await db.versicherungsauflage.update({ where: { id: vorhanden.id }, data: daten });
    else await db.versicherungsauflage.create({ data: { kreditId, art, ...daten } as never });
    refresh();
    return { ok: ta.gespeichert };
  });
}

export async function auflageLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("gesellschaften", "schreiben");
    await pruefeSichtbar(kontext, "versicherungsauflage", id);
    await kontext.db.versicherungsauflage.delete({ where: { id } });
    refresh();
    return { ok: texte(kontext.mandant.sprache).versicherungen.auflage.geloescht };
  });
}

/** Vorlaufzeiten für Hinweise (Einstellungen des Mandanten). */
export async function vorlaufSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tv = t.versicherungen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const tage = (name: string, feld: string) => {
      const w = f.pflicht(name, feld);
      if (!/^\d{1,3}$/.test(w) || Number(w) < 1 || Number(w) > 365) throw new EingabeFehler(fuelle(tv.fehlerTage, { feld }));
      return Number(w);
    };
    await speichereVorlauf(kontext, { ablaufTage: tage("ablaufTage", tv.vorlauf.ablauf), kuendigungTage: tage("kuendigungTage", tv.vorlauf.kuendigung) });
    refresh();
    return { ok: tv.vorlauf.gespeichert };
  });
}
