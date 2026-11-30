"use server";

import { refresh } from "next/cache";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { pruefeDemoReset } from "@/lib/demo/pruefung";
import { eigeneGrundrolle, ladeDemoMandant, setzeDemoZurueck } from "@/lib/demo/zuruecksetzen";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

/**
 * „Demo zurücksetzen“: nur Admins, nur als Demo gekennzeichnete Mandanten, nur mit eingetipptem
 * Mandantennamen. Betrifft ausschließlich den aktiven Mandanten; die Anmeldung bleibt bestehen.
 */
export async function demoZuruecksetzen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).demoReset;
    const mandant = await ladeDemoMandant(kontext.mandant.id);
    const rolle = await eigeneGrundrolle(mandant.id, kontext.benutzer.id);
    const ablehnung = pruefeDemoReset(mandant, { rolle: rolle ?? "", ansichtAls: kontext.ansichtAls !== null }, String(fd.get("mandantName") ?? ""));
    if (ablehnung) throw new EingabeFehler(t.ablehnung[ablehnung]);
    await setzeDemoZurueck(mandant.id, kontext.benutzer);
    refresh();
    return { ok: t.fertig };
  });
}
