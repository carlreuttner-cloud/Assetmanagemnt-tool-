"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { eingabeQuelle } from "@/lib/bearbeiten";
import { alsDbDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { LEERSTAND_STATUS } from "@/lib/leerstand";

/**
 * Status eines Leerstands melden (in Renovierung, freigegeben, in Vermarktung, Mietvertrag
 * unterschrieben). Jede Meldung ist ein eigener Eintrag mit Datum und Quelle; nichts wird überschrieben.
 */
export async function leerstandsmeldungErfassen(einheitId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    await pruefeSichtbar(kontext, "einheit", einheitId);
    const t = texte(kontext.mandant.sprache);
    const tl = t.leerstaende;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const status = f.auswahl("status", tl.status, LEERSTAND_STATUS);
    const gemeldetAm = f.datum("gemeldetAm", tl.gemeldetAm);
    const freigegebenAb = f.datumOptional("freigegebenAb", tl.freigegebenAb);
    const einzugAb = f.datumOptional("einzugAb", tl.einzug);
    if (status === "MIETVERTRAG_UNTERSCHRIEBEN" && !einzugAb) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: tl.einzug }));
    const einheit = await kontext.db.einheit.findFirst({ where: { id: einheitId }, select: { id: true } });
    if (!einheit) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
    const quelle = f.text("quelle") ?? eingabeQuelle(t, formatierer(kontext.mandant).datumZeit(new Date()), kontext.benutzer.name);
    await kontext.db.leerstandsmeldung.create({
      data: {
        einheitId,
        status,
        gemeldetAm: alsDbDatum(gemeldetAm),
        freigegebenAb: freigegebenAb ? alsDbDatum(freigegebenAb) : status === "FREIGEGEBEN" ? alsDbDatum(gemeldetAm) : null,
        einzugAb: einzugAb ? alsDbDatum(einzugAb) : null,
        quelle: quelle.slice(0, 300),
        erfasstVonName: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: tl.gespeichert };
  });
}
