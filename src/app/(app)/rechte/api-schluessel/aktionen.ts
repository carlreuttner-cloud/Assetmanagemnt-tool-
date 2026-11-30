"use server";

import { refresh } from "next/cache";
import { notFound } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { erzeugeSchluessel } from "@/lib/auth/api-schluessel";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { alsDbDatum } from "@/lib/datum";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

/** Neuer API-Schlüssel für eine Mitgliedschaft; der Schlüssel wird nur in dieser Antwort gezeigt. */
export async function apiSchluesselAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).apiSchluessel;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const mitgliedschaftId = f.pflicht("mitgliedschaftId", t.benutzer);
    const m = await kontext.db.mitgliedschaft.findFirst({ where: { id: mitgliedschaftId }, select: { id: true } });
    if (!m) throw new EingabeFehler(fuelle(texte(kontext.mandant.sprache).fehler.pflichtfeld, { feld: t.benutzer }));
    const ablauf = f.datumOptional("ablaufAm", t.ablauf);
    const neu = erzeugeSchluessel();
    await kontext.db.apiSchluessel.create({
      data: {
        mitgliedschaftId,
        name: f.pflicht("name", t.name).slice(0, 100),
        praefix: neu.praefix,
        hash: neu.hash,
        erstelltVonId: kontext.benutzer.id,
        ablaufAm: ablauf ? alsDbDatum(ablauf) : null,
      } as never,
    });
    refresh();
    return { ok: fuelle(t.angelegt, { schluessel: neu.schluessel }) };
  });
}

export async function apiSchluesselWiderrufen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const s = await kontext.db.apiSchluessel.findFirst({ where: { id, widerrufenAm: null }, select: { id: true } });
    if (!s) notFound();
    await kontext.db.apiSchluessel.update({ where: { id }, data: { widerrufenAm: new Date() } });
    refresh();
  });
}
