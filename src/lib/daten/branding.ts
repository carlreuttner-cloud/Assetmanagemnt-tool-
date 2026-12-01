import "server-only";
import { DESIGN_STANDARD, type Design } from "@/lib/farben";
import { cache } from "react";
import type { Kontext } from "@/lib/auth/kontext";
import { lese } from "@/lib/dateispeicher";
import type { LogoTyp } from "@/lib/branding";

/** Branding für Berichte und Portal; ohne Eintrag neutrale Gestaltung mit dem Mandantennamen. */
export interface Marke {
  name: string;
  farbe: string | null;
  fusszeile: string | null;
  logo: { daten: Uint8Array; mime: LogoTyp } | null;
  /** Für die Anzeige im Browser: Version des Logos (für den Cache) */
  logoVersion: string | null;
  /** Gewähltes Design des Benutzers: PDFs und Exporte übernehmen Akzent, Linien und Titelschrift (fehlt = Standard) */
  design?: Design;
}

export const ladeMarke = cache(async function ladeMarke(kontext: Kontext, mitLogo = false): Promise<Marke> {
  const m = await kontext.db.mandantmarke.findFirst({});
  const name = m?.anzeigename?.trim() || kontext.mandant.name;
  let logo: Marke["logo"] = null;
  if (mitLogo && m?.logoPfad && m.logoMime) {
    const daten = await lese(m.logoPfad).catch(() => null);
    if (daten) logo = { daten: new Uint8Array(daten), mime: m.logoMime as LogoTyp };
  }
  return { name, farbe: m?.farbe ?? null, fusszeile: m?.fusszeile ?? null, logo, logoVersion: m?.logoPfad ? String(m.geaendertAm.getTime()) : null, design: kontext.design?.art ?? DESIGN_STANDARD };
});
