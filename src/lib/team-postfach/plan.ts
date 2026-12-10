import type { IsoDatum } from "@/lib/datum";
import { berlinZeit, istUhrzeit } from "@/lib/tagesbericht";

/** Erster Lauf: so viele Tage zurück. Danach immer seit dem letzten erfolgreichen Lauf (mit etwas Überlappung). */
export const ERSTER_LAUF_TAGE = 7;
export const UEBERLAPPUNG_STUNDEN = 24;
/** Eine Sperre, die älter ist, gilt als hängen geblieben (Absturz) und darf übernommen werden. */
export const SPERRE_STUNDEN = 3;

/** Tag (Europe/Berlin), für den jetzt ein geplanter Lauf fällig ist, sonst null. Je Tag höchstens einer. */
export function abgleichFaellig(e: { jetzt: Date; uhrzeit: string; geplantAm: string | null; aktiv: boolean }): IsoDatum | null {
  if (!e.aktiv) return null;
  const z = berlinZeit(e.jetzt);
  const uhrzeit = istUhrzeit(e.uhrzeit) ? e.uhrzeit : "06:00";
  if (z.uhrzeit < uhrzeit) return null;
  return e.geplantAm === z.tag ? null : z.tag;
}

/** Ab wann Mails gelesen werden: seit dem letzten erfolgreichen Lauf (mit Überlappung), beim ersten Lauf einige Tage zurück. */
export function leseAb(e: { jetzt: Date; letzterErfolg: Date | null }): Date {
  const stunden = e.letzterErfolg ? UEBERLAPPUNG_STUNDEN : ERSTER_LAUF_TAGE * 24;
  return new Date((e.letzterErfolg ?? e.jetzt).getTime() - stunden * 60 * 60 * 1000);
}
