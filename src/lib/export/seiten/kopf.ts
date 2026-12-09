import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { heute } from "@/lib/datum";
import { ansichtStichtag } from "@/lib/stand";
import type { ExportKopf } from "./rahmen";

/** Kopfangaben eines Seiten-Exports aus dem Kontext: Mandant, Benutzer, Stichtag der Ansicht, „Stand zum“. */
export function exportKopf(kontext: Pick<Kontext, "mandant" | "benutzer" | "standZum">): ExportKopf {
  return { mandant: kontext.mandant.name, benutzer: kontext.benutzer.name, stichtag: ansichtStichtag(kontext), standZum: kontext.standZum ?? null, heute: heute() };
}
