"use server";

import { refresh } from "next/cache";
import { notFound } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { eingabeQuelle } from "@/lib/bearbeiten";
import { alsDbDatum, heute } from "@/lib/datum";
import { ladeZuordnungen } from "@/lib/daten/hausverwaltung";
import { legeHvBerichtAn, leseHvBerichtAus, uebernehmeHvBericht } from "@/lib/daten/hv-konten";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { zuText } from "@/lib/geld";
import { zuordnungAm } from "@/lib/hausverwaltung";
import { ibanGueltig, ibanKompakt } from "@/lib/hv-konto";

/** Recht „Häuser schreiben“ und Haus im Datenumfang. */
async function hausKontext(hausId: string) {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  await pruefeSichtbar(kontext, "haus", hausId);
  const t = texte(kontext.mandant.sprache);
  return { kontext, t, f: formatierer(kontext.mandant) };
}

/** HV-Konto im Datenumfang (über das Haus). */
async function kontoKontext(kontoId: string) {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  await pruefeSichtbar(kontext, "hvKonto", kontoId);
  const t = texte(kontext.mandant.sprache);
  const konto = await kontext.db.hvKonto.findFirst({ where: { id: kontoId }, select: { id: true, hausId: true, haus: { select: { gesellschaftId: true } } } });
  if (!konto) throw new EingabeFehler(t.hvKonten.kontoFehlt);
  return { kontext, t, f: formatierer(kontext.mandant), konto };
}

const quelleOder = (kontext: Kontext, eingabe: string | null, t: ReturnType<typeof texte>) =>
  (eingabe ?? eingabeQuelle(t, formatierer(kontext.mandant).datumZeit(new Date()), kontext.benutzer.name)).slice(0, 300);

export async function hvKontoAnlegen(hausId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await hausKontext(hausId);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const ibanRoh = f.text("iban");
    if (ibanRoh && !ibanGueltig(ibanRoh)) throw new EingabeFehler(t.hvKonten.ibanUngueltig);
    // Hausverwaltung: die heute zugeordnete (änderbar über die Zuordnung je Haus)
    const zuordnung = zuordnungAm(await ladeZuordnungen(kontext), hausId, heute());
    await kontext.db.hvKonto.create({
      data: {
        hausId,
        bezeichnung: f.text("bezeichnung"),
        bank: f.text("bank"),
        iban: ibanRoh ? ibanKompakt(ibanRoh) : null,
        hausverwaltungId: zuordnung?.hausverwaltungId ?? null,
      } as never,
    });
    refresh();
    return { ok: t.hvKonten.gespeichert };
  });
}

export async function hvKontostandErfassen(kontoId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await kontoKontext(kontoId);
    const th = t.hvKonten;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const stichtag = f.datum("stichtag", th.stichtag);
    if (stichtag > heute()) throw new EingabeFehler(fuelle(t.fehler.datum, { feld: th.stichtag }));
    const rueck = f.betragOptional("mietrueckstaende", th.rueckstaende);
    const kaution = f.betragOptional("kautionen", th.kautionen);
    if (rueck?.isNegative() || kaution?.isNegative()) throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: rueck?.isNegative() ? th.rueckstaende : th.kautionen }));
    await kontext.db.hvKontostand.create({
      data: {
        hvKontoId: kontoId,
        stichtag: alsDbDatum(stichtag),
        betrag: zuText(f.betrag("betrag", th.stand)),
        mietrueckstaende: zuText(rueck),
        kautionen: zuText(kaution),
        quelle: quelleOder(kontext, f.text("quelle"), t),
        erfasstVonName: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: th.gespeichert };
  });
}

export async function hvUeberweisungErfassen(kontoId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t, konto } = await kontoKontext(kontoId);
    const th = t.hvKonten;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const betrag = f.betrag("betrag", th.betrag);
    if (!betrag.isPositive()) throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: th.betrag }));
    await kontext.db.hvUeberweisung.create({
      data: {
        hvKontoId: kontoId,
        gesellschaftId: konto.haus.gesellschaftId,
        datum: alsDbDatum(f.datum("datum", th.datum)),
        betrag: zuText(betrag),
        verwendungszweck: f.text("verwendungszweck"),
        quelle: quelleOder(kontext, f.text("quelle"), t),
        erfasstVonName: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: th.gespeichert };
  });
}

/** Löscht einen Kontostand oder eine Überweisung (nur am sichtbaren HV-Konto). */
export async function hvEintragLoeschen(art: "stand" | "ueberweisung", kontoId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await kontoKontext(kontoId);
    const { count } =
      art === "stand"
        ? await kontext.db.hvKontostand.deleteMany({ where: { id, hvKontoId: kontoId } })
        : await kontext.db.hvUeberweisung.deleteMany({ where: { id, hvKontoId: kontoId } });
    if (count === 0) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
    refresh();
    return { ok: t.hvKonten.geloescht };
  });
}

/**
 * HV-Bericht hochladen (oder ein vorhandenes Dokument wählen) und auslesen. Gespeichert wird nur
 * der geprüfte Vorschlag; übernommen wird erst nach Bestätigung.
 */
export async function hvBerichtAuslesen(hausId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await hausKontext(hausId);
    if (!darf(kontext.rechte, "dokumente", "schreiben")) notFound();
    const datei = fd.get("datei");
    const vorhandenId = formularLeser(fd).text("dokumentId");
    let dokumentId: string;
    if (datei instanceof File && datei.size > 0) dokumentId = await legeHvBerichtAn(kontext, hausId, datei, t);
    else if (vorhandenId) {
      const d = await kontext.db.dokument.findFirst({ where: { id: vorhandenId, hausId }, select: { id: true } });
      if (!d) notFound();
      dokumentId = d.id;
    } else throw new EingabeFehler(t.dateien.keineDatei);
    if (!darf(kontext.rechte, "kiAssistent", "schreiben")) return { ok: t.datenhilfe.gespeichert };
    await leseHvBerichtAus(kontext, { dokumentId, hausId }, t);
    refresh();
  });
}

/** Posteingang: einen Eintrag als HV-Bericht prüfen und auslesen (Vorbereitung für den Mail-Abruf). */
export async function eingangAlsHvBericht(eingangId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("dokumente", "schreiben");
    const t = texte(kontext.mandant.sprache);
    if (!darf(kontext.rechte, "kiAssistent", "schreiben")) notFound();
    const e = await kontext.db.eingang.findFirst({ where: { id: eingangId }, select: { id: true } });
    if (!e) notFound();
    await leseHvBerichtAus(kontext, { eingangId }, t);
    refresh();
  });
}

/** Übernimmt die angekreuzten Werte eines Vorschlags an der Quelle (HV-Konto, Überweisungen, Leerstände). */
export async function hvBerichtUebernehmen(ausleseId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const l = formularLeser(fd);
    const a = await kontext.db.hvBerichtAuslese.findFirst({ where: { id: ausleseId }, select: { hausId: true } });
    if (!a) notFound();
    const hausId = l.text("hausId") ?? a.hausId;
    if (!hausId) throw new EingabeFehler(t.hvKonten.hausUnbekannt);
    await pruefeSichtbar(kontext, "haus", hausId);
    const { angelegt } = await uebernehmeHvBericht(
      kontext,
      ausleseId,
      hausId,
      { kontostand: l.text("kontostand") === "ja", ueberweisungen: l.alle("ueberweisung"), leerstaende: l.alle("leerstand") },
      t,
      formatierer(kontext.mandant),
    );
    refresh();
    return { ok: fuelle(t.hvKonten.uebernommen, { anzahl: angelegt }) };
  });
}

export async function hvBerichtVerwerfen(ausleseId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const a = await kontext.db.hvBerichtAuslese.findFirst({ where: { id: ausleseId }, select: { hausId: true } });
    if (!a) notFound();
    if (a.hausId) await pruefeSichtbar(kontext, "haus", a.hausId);
    await kontext.db.hvBerichtAuslese.update({ where: { id: ausleseId }, data: { verworfenAm: new Date() } });
    refresh();
    return { ok: t.hvKonten.verworfen };
  });
}
