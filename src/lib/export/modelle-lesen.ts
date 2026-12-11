import { setzeTeilstueckeEin } from "@/lib/dom-teilstuecke";
import type { ExportModell } from "@/lib/export/modell";

/** Kopfzeile, mit der die Export-Leiste die Seite samt Exportmodellen anfordert (siehe `ExportDaten`). */
export const EXPORT_KOPFZEILE = "x-export-modell";

/** Liest die Exportmodelle einer Ansicht (im Browser): aus der Seite oder aus einem nachgeladenen Dokument. */
export function leseExportModelle(wurzel: ParentNode): Array<{ name: string; modell: ExportModell }> {
  return Array.from(wurzel.querySelectorAll<HTMLScriptElement>("script[data-export-modell]:not([data-export-spaeter])")).flatMap((s) => {
    try {
      return [{ name: s.dataset.exportName ?? "", modell: JSON.parse(s.textContent ?? "") as ExportModell }];
    } catch {
      return [];
    }
  });
}

/** Stehen in der Ansicht Exportmodelle, die erst auf Anforderung erzeugt werden? */
export const hatSpaetereModelle = (wurzel: ParentNode) => wurzel.querySelector("script[data-export-spaeter]") !== null;

/**
 * Holt dieselbe Ansicht (gleiche Adresse, also gleiche Filter, Rechte und „Stand zum“) noch einmal mit
 * Exportmodellen und liest sie aus. Schlägt das fehl, kommt eine leere Liste zurück; die Export-Leiste
 * fällt dann auf den Export aus der sichtbaren Ansicht zurück.
 */
export async function ladeExportModelle(adresse: string): Promise<Array<{ name: string; modell: ExportModell }>> {
  try {
    const antwort = await fetch(adresse, { headers: { [EXPORT_KOPFZEILE]: "1" }, credentials: "same-origin", cache: "no-store" });
    if (!antwort.ok) return [];
    const dokument = new DOMParser().parseFromString(await antwort.text(), "text/html");
    setzeTeilstueckeEin(dokument);
    return leseExportModelle(dokument);
  } catch {
    return [];
  }
}
