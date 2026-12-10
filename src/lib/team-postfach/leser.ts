import { oeffneGoogle } from "./google";
import { oeffneImap } from "./imap";
import { oeffneMicrosoft } from "./microsoft";
import type { PostfachLeser, Zugang } from "./typen";

/** Öffnet das Postfach nur lesend. */
export function oeffneLeser(zugang: Zugang, adresse: string): Promise<PostfachLeser> {
  if (zugang.anbieter === "IMAP") return oeffneImap(zugang.daten);
  if (zugang.anbieter === "MICROSOFT") return oeffneMicrosoft(zugang.daten, adresse);
  return oeffneGoogle(zugang.daten);
}
