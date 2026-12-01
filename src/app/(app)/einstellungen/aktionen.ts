"use server";

import { refresh } from "next/cache";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { speichereNavigationVoreinstellung } from "@/lib/daten/navigationswahl";
import { fuehreAus, formularLeser, type AktionsErgebnis } from "@/lib/formular";
import { NAVIGATIONSARTEN } from "@/lib/navigation";

/** Voreinstellung der Navigation für den Mandanten speichern (nur mit Schreibrecht der Benutzerverwaltung). */
export async function navigationVoreinstellungSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).navigationsart;
    const art = formularLeser(fd, kontext.mandant.sprache).auswahl("navigation", t.voreinstellung, NAVIGATIONSARTEN);
    await speichereNavigationVoreinstellung(kontext, art);
    refresh();
    return { ok: t.gespeichert };
  });
}
