"use server";

import { refresh } from "next/cache";
import { notFound } from "next/navigation";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { zuText } from "@/lib/geld";

const ARTEN = ["VERWALTUNG", "PROMOTE"] as const;
const BEMESSUNGEN = ["VERKEHRSWERT", "NAV", "EINGEZAHLTES_KAPITAL", "SOLLMIETE_JAHR", "FESTBETRAG", "WATERFALL_GEWINN"] as const;
const ABRECHNUNGEN = ["MONATLICH", "QUARTALSWEISE", "HALBJAEHRLICH", "JAEHRLICH"] as const;

async function schreibKontext(gesellschaftId: string) {
  const kontext = await pruefeZugriff("gesellschaften", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  const g = await kontext.db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, gesellschaftId) }, select: { id: true } });
  if (!g) notFound();
  return { kontext, t: texte(kontext.mandant.sprache) };
}

/** Gebührenregel laut Vertrag anlegen. Promote immer auf die Gewinnstufe des Waterfalls. */
export async function gebuehrenregelSpeichern(gesellschaftId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await schreibKontext(gesellschaftId);
    const tg = t.gebuehren;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", tg.art, ARTEN);
    const bemessung = art === "PROMOTE" ? "WATERFALL_GEWINN" : f.auswahl("bemessung", tg.bemessung, BEMESSUNGEN);
    if (art === "VERWALTUNG" && bemessung === "WATERFALL_GEWINN") throw new EingabeFehler(tg.fehlerPromoteBemessung);
    const satz = f.prozentOptional("satzProzent", tg.satz);
    const fest = f.betragOptional("festbetragJahr", tg.festbetrag);
    if (bemessung === "FESTBETRAG" ? fest === null : satz === null) throw new EingabeFehler(bemessung === "FESTBETRAG" ? tg.fehlerFestbetrag : tg.fehlerSatz);
    const ab = f.datum("gueltigAb", tg.gueltigAb);
    const bis = f.datumOptional("gueltigBis", tg.gueltigBis);
    if (bis && bis < ab) throw new EingabeFehler(tg.fehlerZeitraum);
    await kontext.db.gebuehrenregel.create({
      data: {
        gesellschaftId,
        bezeichnung: f.pflicht("bezeichnung", tg.bezeichnung).slice(0, 200),
        art,
        bemessung,
        satzProzent: bemessung === "FESTBETRAG" ? null : zuText(satz),
        festbetragJahr: bemessung === "FESTBETRAG" ? zuText(fest) : null,
        gueltigAb: alsDbDatum(ab),
        gueltigBis: bis ? alsDbDatum(bis) : null,
        abrechnung: f.auswahl("abrechnung", tg.abrechnung, ABRECHNUNGEN),
        empfaenger: f.text("empfaenger"),
        quelle: f.pflicht("quelle", tg.quelleFeld).slice(0, 300),
        notiz: f.text("notiz"),
      } as never,
    });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function gebuehrenregelLoeschen(gesellschaftId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext } = await schreibKontext(gesellschaftId);
    const r = await kontext.db.gebuehrenregel.findFirst({ where: { id, gesellschaftId }, select: { id: true } });
    if (!r) notFound();
    await kontext.db.gebuehrenregel.delete({ where: { id } });
    refresh();
  });
}
