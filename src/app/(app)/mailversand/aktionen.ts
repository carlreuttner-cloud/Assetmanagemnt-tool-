"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { ladeAnfragePosten, ladeInvestorAdressen, sichtbareMietverhaeltnisse } from "@/lib/daten/mailversand";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { mailVersandEingerichtet, sendeMail } from "@/lib/mail-senden";
import { entwuerfeJeHausverwaltung, mailSichtbar, pruefeEmpfaenger, type MailEntwurf } from "@/lib/mailversand";

/** Nur mit Schreibrecht für Mieter und Hausverwaltungsdetails (Mieternamen, Rückstände). */
async function mailKontext() {
  const kontext = await pruefeZugriff("mieter", "schreiben");
  const t = texte(kontext.mandant.sprache);
  if (!kontext.rechte.hausverwaltungsdetails) throw new EingabeFehler(t.rechte.keinZugriff);
  return { kontext, t };
}

async function entwurf(kontext: Kontext, id: string, meldung: string) {
  const m = await kontext.db.mailversand.findFirst({ where: { id } });
  // Datenfreigaben und -sperren gelten auch für gespeicherte Anfragen
  if (!m || !mailSichtbar(m, await sichtbareMietverhaeltnisse(kontext))) throw new EingabeFehler(meldung);
  return m;
}

/** Entwürfe je Hausverwaltung aus der Vorlage speichern (nichts wird verschickt). */
export async function entwuerfeErstellen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel = "/mailversand";
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await mailKontext();
    const tm = t.mailversand;
    const f = formularLeser(fd);
    const anlass = f.auswahl("anlass", tm.anlass, ["MIETERHOEHUNG", "RUECKSTAND"] as const);
    const posten = await ladeAnfragePosten(kontext, anlass, { mv: f.text("mv") ?? undefined, g: f.text("g") ?? undefined });
    if (posten.length === 0) throw new EingabeFehler(tm.keinePosten);
    const v = tm.vorlagen;
    const entwuerfe: MailEntwurf[] = entwuerfeJeHausverwaltung(posten, { ...v[anlass], zeile: v.zeile, anredeMitName: v.anredeMitName, anredeOhneName: v.anredeOhneName }, { name: kontext.benutzer.name, mandant: kontext.mandant.name });
    const mitAufgabe = fd.get("mitAufgabe") === "on";
    const ids: string[] = [];
    for (const e of entwuerfe) {
      const aufgabe = mitAufgabe
        ? await kontext.db.aufgabe.create({
            data: {
              titel: fuelle(tm.aufgabeTitel, { hv: e.hausverwaltung ?? tm.ohneHv, anlass: tm.anlaesse[anlass], anzahl: e.mietverhaeltnisIds.length }).slice(0, 200),
              quelle: "MANUELL",
              grundlage: e.betreff.slice(0, 2000),
              zustaendigId: kontext.benutzer.id,
              erstelltVon: kontext.benutzer.name,
            } as never,
            select: { id: true },
          })
        : null;
      const m = await kontext.db.mailversand.create({
        data: {
          anlass,
          an: e.an,
          betreff: e.betreff,
          text: e.text,
          hausverwaltungId: e.hausverwaltungId,
          aufgabeId: aufgabe?.id ?? null,
          mietverhaeltnisIds: e.mietverhaeltnisIds,
          erstelltVon: kontext.benutzer.name,
        } as never,
        select: { id: true },
      });
      ids.push(m.id);
    }
    ziel = ids.length === 1 ? `/mailversand/${ids[0]}` : "/mailversand";
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(ziel);
}

function felder(fd: FormData, t: ReturnType<typeof texte>) {
  const f = formularLeser(fd);
  return { an: f.text("an") ?? "", cc: f.text("cc"), betreff: f.pflicht("betreff", t.mailversand.betreff).slice(0, 300), text: f.pflicht("text", t.mailversand.text).slice(0, 20_000) };
}

export async function entwurfSpeichern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await mailKontext();
    const m = await entwurf(kontext, id, t.mailversand.nichtGefunden);
    if (m.status === "GESENDET") throw new EingabeFehler(t.mailversand.nichtMehrEntwurf);
    await kontext.db.mailversand.update({ where: { id }, data: felder(fd, t) });
    refresh();
    return { ok: t.mailversand.entwurfGespeichert };
  });
}

/** Senden nur auf ausdrücklichen Klick; Empfänger geprüft (keine Investoren). */
export async function entwurfSenden(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await mailKontext();
    const tm = t.mailversand;
    const m = await entwurf(kontext, id, tm.nichtGefunden);
    if (m.status === "GESENDET") throw new EingabeFehler(tm.nichtMehrEntwurf);
    const daten = felder(fd, t);
    const empfaenger = pruefeEmpfaenger(daten.an, daten.cc, await ladeInvestorAdressen(kontext));
    if ("art" in empfaenger) {
      if (empfaenger.art === "keiner") throw new EingabeFehler(tm.empfaenger.keiner);
      throw new EingabeFehler(fuelle(tm.empfaenger[empfaenger.art], { adressen: empfaenger.adressen.join(", ") }));
    }
    await kontext.db.mailversand.update({ where: { id }, data: daten });
    if (!mailVersandEingerichtet()) throw new EingabeFehler(tm.nichtEingerichtet);
    try {
      const { nachrichtId } = await sendeMail({ an: empfaenger.an, cc: empfaenger.cc, betreff: daten.betreff, text: daten.text, antwortAn: kontext.benutzer.email });
      await kontext.db.mailversand.update({ where: { id }, data: { status: "GESENDET", gesendetAm: new Date(), gesendetVon: kontext.benutzer.name, nachrichtId, fehler: null } });
    } catch (e) {
      const fehler = e instanceof Error ? e.message.slice(0, 500) : String(e);
      await kontext.db.mailversand.update({ where: { id }, data: { status: "FEHLER", fehler } });
      throw new EingabeFehler(fuelle(tm.fehlerSenden, { fehler }));
    }
    refresh();
    return { ok: tm.versendet };
  });
}

export async function entwurfLoeschen(id: string): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await mailKontext();
    const m = await entwurf(kontext, id, t.mailversand.nichtGefunden);
    if (m.status === "GESENDET") throw new EingabeFehler(t.mailversand.nichtMehrEntwurf);
    await kontext.db.mailversand.delete({ where: { id } });
  });
  if (ergebnis.fehler) return ergebnis;
  redirect("/mailversand");
}
