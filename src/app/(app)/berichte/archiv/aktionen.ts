"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug, pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { freigabeMoeglich } from "@/lib/bericht";
import { baueBankbericht } from "@/lib/daten/bankbericht";
import { bauePruefungsunterlagen } from "@/lib/daten/pruefungsunterlagen";
import { alsDbDatum, heute } from "@/lib/datum";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

async function schreibKontext() {
  const kontext = await pruefeZugriff("berichte", "schreiben");
  await sichtbarkeit(kontext);
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

async function entwurf(id: string) {
  const { kontext, db, t } = await schreibKontext();
  const bericht = await db.bericht.findFirst({ where: { id }, select: { id: true, status: true, erstelltVonId: true } });
  if (!bericht) throw new EingabeFehler(t.berichtswesen.nichtGefunden);
  await pruefeSichtbar(kontext, "bericht", id);
  if (bericht.status !== "ENTWURF") throw new EingabeFehler(t.berichtswesen.nurEntwurf);
  return { kontext, db, t, bericht };
}

/**
 * Rechnet einen Bericht zum gewählten Stichtag, friert ihn als Entwurf ein und öffnet ihn.
 * Umfang: „g:<id>“ (Gesellschaft) oder „k:<id>“ (Kredit).
 */
export async function berichtArchivieren(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tw = t.berichtswesen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", tw.art, ["BANKBERICHT", "PRUEFUNGSUNTERLAGEN"] as const);
    const umfang = f.pflicht("umfang", tw.umfang);
    const [typ, id] = [umfang.slice(0, 2), umfang.slice(2)];
    if ((typ !== "g:" && typ !== "k:") || !id) throw new EingabeFehler(t.fehler.unbekannt);
    if (art !== "BANKBERICHT" && typ !== "g:") throw new EingabeFehler(t.pruefungsunterlagen.nurGesellschaft);
    const jahr = art === "BANKBERICHT" ? null : Number(f.pflicht("geschaeftsjahr", t.pruefungsunterlagen.geschaeftsjahr));
    if (jahr !== null && (!Number.isInteger(jahr) || jahr < 1990 || jahr > Number(heute().slice(0, 4)))) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: t.pruefungsunterlagen.geschaeftsjahr }));
    const stichtag = art === "BANKBERICHT" ? f.datum("stichtag", tw.stichtag) : null;
    if (stichtag && stichtag > heute()) throw new EingabeFehler(tw.stichtagZukunft);

    let gesellschaftId: string;
    let kreditId: string | null = null;
    if (typ === "k:") {
      const kredit = await db.kredit.findFirst({ where: { id }, select: { id: true, gesellschaftId: true } });
      if (!kredit) throw new EingabeFehler(t.fehler.unbekannt);
      gesellschaftId = kredit.gesellschaftId;
      kreditId = kredit.id;
    } else gesellschaftId = id;
    await pruefeBezug(kontext, { gesellschaftId, kreditId });

    const inhalt = stichtag ? await baueBankbericht(kontext, kreditId ? { kreditId } : { gesellschaftId }, stichtag) : await bauePruefungsunterlagen(kontext, gesellschaftId, jahr!);
    if (!inhalt) throw new EingabeFehler(t.fehler.unbekannt);
    const b = await db.bericht.create({
      data: {
        art,
        gesellschaftId,
        kreditId,
        geschaeftsjahr: inhalt.geschaeftsjahr,
        stichtag: alsDbDatum(inhalt.stichtag),
        titel: `${inhalt.titel} ${inhalt.umfang}`,
        inhalt: inhalt as never,
        erstelltVonId: kontext.benutzer.id,
        erstelltVonName: kontext.benutzer.name,
      } as never,
      select: { id: true },
    });
    neu = b.id;
  });
  if (neu) redirect(`/berichte/archiv/${neu}`);
  return ergebnis;
}

/** Vier-Augen-Freigabe: nur eine andere Person als der Ersteller; danach unveränderlich und exportierbar. */
export async function archivFreigeben(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, bericht } = await entwurf(id);
    if (freigabeMoeglich(bericht, kontext.benutzer.id) === "selbst") throw new EingabeFehler(t.berichtswesen.selbstFreigabe);
    const { count } = await db.bericht.updateMany({
      where: { id, status: "ENTWURF", erstelltVonId: { not: kontext.benutzer.id } },
      data: { status: "FREIGEGEBEN", freigegebenVonId: kontext.benutzer.id, freigegebenVonName: kontext.benutzer.name, freigegebenAm: new Date() },
    });
    if (count === 0) throw new EingabeFehler(t.berichtswesen.nurEntwurf);
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function archivVerwerfen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await entwurf(id);
    const grund = formularLeser(fd, kontext.mandant.sprache).text("grund");
    if (!grund) throw new EingabeFehler(t.berichtswesen.verwerfenGrundPflicht);
    await db.bericht.updateMany({ where: { id, status: "ENTWURF" }, data: { status: "VERWORFEN", verworfenGrund: grund } });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}
