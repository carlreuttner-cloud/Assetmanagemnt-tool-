"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { investorFilter } from "@/lib/daten/investoren";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

const ARTEN = ["PERSON", "STIFTUNG", "UNTERNEHMEN"] as const;
const KONTAKT_ARTEN = ["GESPRAECH", "TELEFON", "EMAIL", "TERMIN", "SONSTIGES"] as const;

async function schreibKontext() {
  const kontext = await pruefeZugriff("investoren", "schreiben");
  return { kontext, sicht: await sichtbarkeit(kontext), db: kontext.db, t: texte(kontext.mandant.sprache) };
}

async function investorPruefen(id: string) {
  const k = await schreibKontext();
  const i = await k.db.investor.findFirst({ where: { id, ...investorFilter(k.sicht.gesellschaftIds) }, select: { id: true } });
  if (!i) throw new EingabeFehler(k.t.investoren.investorFehlt);
  return k;
}

function stammdaten(f: ReturnType<typeof formularLeser>, t: ReturnType<typeof texte>) {
  const ti = t.investoren;
  return {
    name: f.pflicht("name", ti.name).slice(0, 200),
    art: f.auswahl("art", ti.art, ARTEN),
    strasse: f.text("strasse"),
    plz: f.text("plz"),
    ort: f.text("ort"),
    land: f.text("land"),
    email: f.text("email"),
    telefon: f.text("telefon"),
    notiz: f.text("notiz"),
  };
}

export async function investorAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel = "";
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const i = await db.investor.create({ data: stammdaten(formularLeser(fd, kontext.mandant.sprache), t) as never, select: { id: true } });
    ziel = `/investoren/${i.id}`;
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(ziel);
}

export async function investorSpeichern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await investorPruefen(id);
    await db.investor.update({ where: { id }, data: stammdaten(formularLeser(fd, kontext.mandant.sprache), t) as never });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function investorLoeschen(id: string): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const { db } = await investorPruefen(id);
    await db.investor.delete({ where: { id } });
  });
  if (ergebnis.fehler) return ergebnis;
  redirect("/investoren");
}

/** Kapitalkonto (Gesellschafter) einer sichtbaren Gesellschaft dem Investor zuordnen. */
export async function kontoZuordnen(investorId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await investorPruefen(investorId);
    const kontoId = formularLeser(fd, kontext.mandant.sprache).pflicht("gesellschafterId", t.investoren.konto);
    const { count } = await db.gesellschafter.updateMany({ where: { id: kontoId, investorId: null, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, data: { investorId } });
    if (count === 0) throw new EingabeFehler(t.investoren.kontoFehlt);
    refresh();
  });
}

export async function kontoLoesen(investorId: string, gesellschafterId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { sicht, db, t } = await investorPruefen(investorId);
    const { count } = await db.gesellschafter.updateMany({ where: { id: gesellschafterId, investorId, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, data: { investorId: null } });
    if (count === 0) throw new EingabeFehler(t.investoren.kontoFehlt);
    refresh();
  });
}

export async function ansprechpartnerAnlegen(investorId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await investorPruefen(investorId);
    const ti = t.investoren;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const hauptkontakt = fd.get("hauptkontakt") === "1";
    if (hauptkontakt) await db.ansprechpartner.updateMany({ where: { investorId }, data: { hauptkontakt: false } });
    await db.ansprechpartner.create({
      data: { investorId, name: f.pflicht("name", ti.name).slice(0, 200), funktion: f.text("funktion"), email: f.text("email"), telefon: f.text("telefon"), hauptkontakt, berichtsempfaenger: fd.get("berichtsempfaenger") === "1", notiz: f.text("notiz") } as never,
    });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

/** Schalter Hauptkontakt bzw. Berichtsempfänger umstellen. */
export async function ansprechpartnerUmschalten(investorId: string, id: string, feld: "hauptkontakt" | "berichtsempfaenger"): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await investorPruefen(investorId);
    const ap = await db.ansprechpartner.findFirst({ where: { id, investorId } });
    if (!ap) throw new EingabeFehler(t.investoren.apFehlt);
    if (feld === "hauptkontakt" && !ap.hauptkontakt) await db.ansprechpartner.updateMany({ where: { investorId }, data: { hauptkontakt: false } });
    await db.ansprechpartner.update({ where: { id }, data: { [feld]: !ap[feld] } });
    refresh();
  });
}

export async function ansprechpartnerLoeschen(investorId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await investorPruefen(investorId);
    const { count } = await db.ansprechpartner.deleteMany({ where: { id, investorId } });
    if (count === 0) throw new EingabeFehler(t.investoren.apFehlt);
    refresh();
  });
}

export async function kontaktAnlegen(investorId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await investorPruefen(investorId);
    const ti = t.investoren;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const wv = f.datumOptional("wiedervorlageAm", ti.wiedervorlage);
    await db.investorkontakt.create({
      data: {
        investorId,
        datum: alsDbDatum(f.datum("datum", ti.datum)),
        art: f.auswahl("art", ti.kontaktArt, KONTAKT_ARTEN),
        betreff: f.pflicht("betreff", ti.betreff).slice(0, 300),
        text: f.text("text"),
        wiedervorlageAm: wv ? alsDbDatum(wv) : null,
        benutzerName: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function kontaktErledigen(investorId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await investorPruefen(investorId);
    const { count } = await db.investorkontakt.updateMany({ where: { id, investorId }, data: { erledigtAm: new Date() } });
    if (count === 0) throw new EingabeFehler(t.investoren.kontaktFehlt);
    refresh();
  });
}

export async function kontaktLoeschen(investorId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await investorPruefen(investorId);
    const { count } = await db.investorkontakt.deleteMany({ where: { id, investorId } });
    if (count === 0) throw new EingabeFehler(t.investoren.kontaktFehlt);
    refresh();
  });
}
