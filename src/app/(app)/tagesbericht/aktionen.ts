"use server";

import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { berichtVersandText, sendeTagesbericht } from "@/lib/daten/tagesbericht";
import { heute, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

/** „Bericht jetzt per Mail senden“: ausdrücklich ausgelöst, nur an die eingestellten Admins und Mitarbeiter. */
export async function berichtSenden(tag: string, _v: AktionsErgebnis, _fd: FormData): Promise<AktionsErgebnis> {
  void _fd;
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("einspielen", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const r = await sendeTagesbericht(kontext.mandant.id, istIsoDatum(tag) && tag <= heute() ? (tag as IsoDatum) : heute());
    if (!r.ok) throw new EingabeFehler(berichtVersandText(r, t));
    return { ok: berichtVersandText(r, t) };
  });
}
