"use server";

import { refresh } from "next/cache";
import { texte } from "@/i18n";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { eingabeQuelle } from "@/lib/bearbeiten";
import { alsDbDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { EIGENE_ARTEN } from "@/lib/gesellschaftskonto";
import { zuText } from "@/lib/geld";

/** Recht „Gesellschaften schreiben“ und Gesellschaft im Datenumfang. */
async function schreibKontext(gesellschaftId: string) {
  const kontext = await pruefeZugriff("gesellschaften", "schreiben");
  await pruefeSichtbar(kontext, "gesellschaft", gesellschaftId);
  return { kontext, t: texte(kontext.mandant.sprache) };
}

/** Eigene Bewegung auf dem Gesellschaftskonto (Steuern, Steuerberater, Fee, Bankgebühren, Sonstiges). */
export async function bewegungErfassen(gesellschaftId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await schreibKontext(gesellschaftId);
    const tg = t.gesellschaftskonto;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const betrag = f.betrag("betrag", tg.betrag);
    if (!betrag.greaterThan(0)) throw new EingabeFehler(tg.betragPositiv);
    await kontext.db.kontobewegung.create({
      data: {
        gesellschaftId,
        konto: f.text("konto"),
        datum: alsDbDatum(f.datum("datum", tg.datum)),
        art: f.auswahl("art", tg.art, EIGENE_ARTEN),
        betrag: zuText(betrag),
        bezeichnung: f.text("bezeichnung"),
        quelle: (f.text("quelle") ?? eingabeQuelle(t, formatierer(kontext.mandant).datumZeit(new Date()), kontext.benutzer.name)).slice(0, 300),
        erfasstVonName: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: tg.gespeichert };
  });
}

export async function bewegungLoeschen(gesellschaftId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await schreibKontext(gesellschaftId);
    await pruefeSichtbar(kontext, "kontobewegung", id);
    const { count } = await kontext.db.kontobewegung.deleteMany({ where: { id, gesellschaftId } });
    if (count === 0) throw new EingabeFehler(t.gesellschaftskonto.bewegungFehlt);
    refresh();
  });
}
