import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import type { Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import type { BerichtArt, BerichtInhalt } from "@/lib/bericht";
import { lese, pfadAufDisk } from "@/lib/dateispeicher";
import { heute } from "@/lib/datum";
import { erkenneText } from "@/lib/dokument-text";
import { leseExcelVorlage } from "@/lib/excel/vorlage";
import { docxZeilen, xlsxZeilen, type VorlagenFormat } from "@/lib/vorlagen";
import { entpackeZip } from "@/lib/zip";
import { baueBankbericht } from "./bankbericht";
import { baueJahresabschluss } from "./jahresabschluss";
import { erlaubt } from "./portfolio";
import { bauePruefungsunterlagen } from "./pruefungsunterlagen";

/** Berichtsarten, für die es einen Bericht auf Knopfdruck und damit Vorlagen gibt. */
export const VORLAGEN_ARTEN = ["BANKBERICHT", "PRUEFUNGSUNTERLAGEN", "JAHRESABSCHLUSS"] as const satisfies readonly BerichtArt[];

/** Sichtbare Vorlagen: mandantenweite und solche sichtbarer Gesellschaften. */
export const vorlagenFilter = (s: Sichtbarkeit) => (s.gesellschaftIds === "alle" ? {} : { OR: [{ gesellschaftId: null }, { gesellschaftId: { in: s.gesellschaftIds } }] });

/** Text der Vorlage Zeile für Zeile (Word: Absätze und Tabellen, Excel: Zellen mit Adresse, PDF: Textebene bzw. Texterkennung). */
export async function leseVorlagenZeilen(format: VorlagenFormat, speicherPfad: string): Promise<string[]> {
  if (format === "PDF") return (await erkenneText(pfadAufDisk(speicherPfad), "application/pdf")).seiten.flatMap((s) => s.split("\n")).filter((z) => z.trim());
  const daten = new Uint8Array(await lese(speicherPfad));
  if (format === "DOCX") return docxZeilen(entpackeZip(daten));
  return xlsxZeilen(await leseExcelVorlage(daten));
}

/**
 * Bericht der gewünschten Art für den Datenkatalog (nur die Bezeichnungen werden gebraucht):
 * für die Gesellschaft der Vorlage, sonst die erste sichtbare; Stichtag heute bzw. Vorjahr.
 */
export async function katalogBericht(kontext: Kontext, sicht: Sichtbarkeit, art: BerichtArt, gesellschaftId: string | null): Promise<{ inhalt: BerichtInhalt; gesellschaft: string } | null> {
  const g = await kontext.db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, gesellschaftId ?? undefined) }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (!g) return null;
  const jahr = Number(heute().slice(0, 4)) - 1;
  const inhalt = art === "BANKBERICHT" ? await baueBankbericht(kontext, { gesellschaftId: g.id }, heute()) : art === "JAHRESABSCHLUSS" ? await baueJahresabschluss(kontext, g.id, jahr, "SKR03") : art === "PRUEFUNGSUNTERLAGEN" ? await bauePruefungsunterlagen(kontext, g.id, jahr) : null;
  return inhalt ? { inhalt, gesellschaft: g.name } : null;
}
