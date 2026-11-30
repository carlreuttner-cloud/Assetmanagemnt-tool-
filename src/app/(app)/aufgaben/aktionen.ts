"use server";

import { refresh } from "next/cache";
import { texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { fristSchluessel } from "@/lib/aufgaben";
import { alsDbDatum, heute } from "@/lib/datum";
import { aufgabenFilter, ladeZustaendige } from "@/lib/daten/aufgaben";
import { ladeFristEingabe } from "@/lib/daten/fristen";
import { ladeWarnungen, warnungSchluessel, warnungText } from "@/lib/daten/warnungen";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { sammleFristen } from "@/lib/fristen";

async function schreibKontext() {
  const kontext = await pruefeZugriff("uebersicht", "schreiben");
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

/** Zuständige Person prüfen: nur Admins und Mitarbeiter des Mandanten; leer = niemand. */
async function pruefeZustaendig(kontext: Kontext, id: string | null, meldung: string) {
  if (!id) return null;
  const erlaubt = await ladeZustaendige(kontext);
  if (!erlaubt.some((p) => p.id === id)) throw new EingabeFehler(meldung);
  return id;
}

/** Eine für den Benutzer sichtbare Aufgabe, sonst Fehler. */
async function sichtbareAufgabe(kontext: Kontext, id: string, meldung: string) {
  const sicht = await sichtbarkeit(kontext);
  const a = await kontext.db.aufgabe.findFirst({ where: { id, ...aufgabenFilter(sicht) }, select: { id: true, status: true } });
  if (!a) throw new EingabeFehler(meldung);
  return a;
}

async function pruefeDoppelt(kontext: Kontext, schluessel: string, meldung: string) {
  const offen = await kontext.db.aufgabe.findFirst({ where: { schluessel, status: "OFFEN" }, select: { id: true } });
  if (offen) throw new EingabeFehler(meldung);
}

export async function aufgabeAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const ta = t.aufgaben;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const titel = f.pflicht("titel", ta.titelFeld).slice(0, 200);
    const beschreibung = f.text("beschreibung")?.slice(0, 2000) ?? null;
    const faellig = f.datumOptional("faelligAm", ta.faelligAm);
    const zustaendigId = await pruefeZustaendig(kontext, f.text("zustaendigId"), ta.zustaendigUngueltig);
    await db.aufgabe.create({
      data: { titel, beschreibung, faelligAm: faellig ? alsDbDatum(faellig) : null, zustaendigId, quelle: "MANUELL", erstelltVon: kontext.benutzer.name } as never,
    });
    refresh();
    return { ok: ta.angelegt };
  });
}

/** Aufgabe aus einer Frist: die Frist wird auf dem Server neu ermittelt (nur sichtbare Daten). */
export async function aufgabeAusFrist(schluessel: string, zustaendig?: string | null): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const ta = t.aufgaben;
    const f = formatierer(kontext.mandant);
    const eingabe = await ladeFristEingabe(kontext);
    const { fristen } = sammleFristen(eingabe, heute(), null, t.fristen, (d) => f.datum(d));
    const frist = fristen.find((x) => fristSchluessel(x) === schluessel);
    if (!frist) throw new EingabeFehler(ta.nichtMehrDa);
    await pruefeDoppelt(kontext, schluessel, ta.gibtEsSchon);
    const zustaendigId = zustaendig ? await pruefeZustaendig(kontext, zustaendig, ta.zustaendigUngueltig) : kontext.benutzer.id;
    await db.aufgabe.create({
      data: {
        titel: `${t.fristen.arten[frist.art]}: ${frist.titel}`.slice(0, 200),
        faelligAm: alsDbDatum(frist.datum),
        quelle: "FRIST",
        schluessel,
        href: frist.href,
        grundlage: [frist.unter, frist.grundlage].filter(Boolean).join(" · ").slice(0, 2000),
        gesellschaftId: frist.gesellschaftId,
        zustaendigId,
        erstelltVon: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: ta.angelegt };
  });
}

/** Aufgabe aus einer Warnung der Übersicht (auf dem Server neu ermittelt). */
export async function aufgabeAusWarnung(schluessel: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const ta = t.aufgaben;
    const f = formatierer(kontext.mandant);
    const stichtag = heute();
    const { warnungen, link, zuordnung } = await ladeWarnungen(kontext, stichtag);
    const w = warnungen.find((x) => warnungSchluessel(x) === schluessel);
    if (!w) throw new EingabeFehler(ta.nichtMehrDa);
    await pruefeDoppelt(kontext, schluessel, ta.gibtEsSchon);
    const ziel = link(w);
    const faellig = w.art === "zinsbindung" ? w.bis : w.art === "liquiditaet" ? w.monat : null;
    await db.aufgabe.create({
      data: {
        titel: `${t.uebersicht.arten[w.art]}: ${ziel.name}`.slice(0, 200),
        faelligAm: faellig ? alsDbDatum(faellig) : null,
        quelle: "WARNUNG",
        schluessel,
        href: ziel.href,
        grundlage: `${t.uebersicht.stufen[w.stufe]} · ${warnungText(w, t, f, stichtag)}`.slice(0, 2000),
        ...zuordnung(w),
        zustaendigId: kontext.benutzer.id,
        erstelltVon: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: ta.angelegt };
  });
}

export async function aufgabeErledigen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    await sichtbareAufgabe(kontext, id, t.aufgaben.nichtMehrDa);
    await db.aufgabe.update({ where: { id }, data: { status: "ERLEDIGT", erledigtAm: new Date(), erledigtVon: kontext.benutzer.name } });
    refresh();
  });
}

export async function aufgabeWiederOeffnen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    await sichtbareAufgabe(kontext, id, t.aufgaben.nichtMehrDa);
    const a = await db.aufgabe.findFirst({ where: { id }, select: { schluessel: true } });
    if (a?.schluessel) await pruefeDoppelt(kontext, a.schluessel, t.aufgaben.gibtEsSchon);
    await db.aufgabe.update({ where: { id }, data: { status: "OFFEN", erledigtAm: null, erledigtVon: null } });
    refresh();
  });
}

export async function aufgabeZuweisen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    await sichtbareAufgabe(kontext, id, t.aufgaben.nichtMehrDa);
    const zustaendigId = await pruefeZustaendig(kontext, formularLeser(fd).text("zustaendigId"), t.aufgaben.zustaendigUngueltig);
    await db.aufgabe.update({ where: { id }, data: { zustaendigId } });
    refresh();
  });
}

export async function aufgabeLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    await sichtbareAufgabe(kontext, id, t.aufgaben.nichtMehrDa);
    await db.aufgabe.delete({ where: { id } });
    refresh();
  });
}

/**
 * Einfache Formular-Aktionen für die Knöpfe an Fristen und Warnungen (ohne Client-Komponente je Zeile,
 * weil die Listen mehrere hundert Einträge haben können). Nach dem Anlegen zeigt die Zeile „Aufgabe offen“.
 */
export async function aufgabeAusFristKnopf(fd: FormData): Promise<void> {
  const zustaendig = fd.get("zustaendigId");
  await aufgabeAusFrist(String(fd.get("schluessel") ?? ""), typeof zustaendig === "string" && zustaendig ? zustaendig : null);
}

export async function aufgabeAusWarnungKnopf(fd: FormData): Promise<void> {
  await aufgabeAusWarnung(String(fd.get("schluessel") ?? ""));
}
