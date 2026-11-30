"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, heute } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { zuText } from "@/lib/geld";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { MARKT_ARTEN } from "@/lib/marktvergleich";

async function schreibKontext() {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  return { kontext, sicht: await sichtbarkeit(kontext), t: texte(kontext.mandant.sprache) };
}

export async function marktdatumAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, t } = await schreibKontext();
    const tm = t.marktvergleich;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", tm.art, MARKT_ARTEN);
    const wert = f.zahlOptional("wert", tm.wert);
    if (wert === null) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: tm.wert }));
    const stichtag = f.datum("stichtag", tm.datum);
    if (stichtag > heute()) throw new EingabeFehler(tm.datumZukunft);
    const hausId = f.text("hausId");
    const ort = f.text("ort");
    if (hausId && ort) throw new EingabeFehler(tm.nichtBeides);
    const stadtteil = f.text("stadtteil");
    if (stadtteil && !ort) throw new EingabeFehler(tm.stadtteilOhneOrt);
    const wertVon = f.zahlOptional("wertVon", tm.wertVon);
    const wertBis = f.zahlOptional("wertBis", tm.wertBis);
    if ((wertVon && wertVon.greaterThan(wert)) || (wertBis && wertBis.lessThan(wert))) throw new EingabeFehler(tm.spanneFehler);
    const link = f.text("link");
    if (link && !/^https:\/\/[^\s]+$/.test(link)) throw new EingabeFehler(tm.linkFehler);
    const abgerufenAm = f.datumOptional("abgerufenAm", tm.abgerufenAm);
    if (abgerufenAm && abgerufenAm > heute()) throw new EingabeFehler(tm.datumZukunft);
    if (hausId && !(await kontext.db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, hausId) }, select: { id: true } }))) throw new EingabeFehler(tm.hausFehlt);
    const bindungText = art === "ZINS" ? f.text("zinsbindungJahre") : null;
    const zinsbindungJahre = bindungText ? Number(bindungText) : null;
    if (zinsbindungJahre !== null && (!Number.isInteger(zinsbindungJahre) || zinsbindungJahre < 1 || zinsbindungJahre > 40)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: tm.zinsbindung }));
    await kontext.db.marktdatum.create({
      data: { art, wert: zuText(wert)!, stichtag: alsDbDatum(stichtag), quelle: f.pflicht("quelle", tm.quelle).slice(0, 300), hausId, ort, stadtteil, wertVon: zuText(wertVon), wertBis: zuText(wertBis), link: link?.slice(0, 500) ?? null, abgerufenAm: abgerufenAm ? alsDbDatum(abgerufenAm) : null, zinsbindungJahre, notiz: f.text("notiz"), erstelltVon: kontext.benutzer.name } as never,
    });
    refresh();
    return { ok: tm.angelegt };
  });
}

export async function marktdatumLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, t } = await schreibKontext();
    // Werte eines nicht freigegebenen Hauses dürfen nicht gelöscht werden.
    const { count } = await kontext.db.marktdatum.deleteMany({ where: { id, OR: [{ hausId: null }, { hausId: erlaubt(sicht.hausIds) }] } });
    if (count === 0) throw new EingabeFehler(t.marktvergleich.hausFehlt);
    refresh();
  });
}
