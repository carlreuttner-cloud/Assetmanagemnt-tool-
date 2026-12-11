import { headers } from "next/headers";
import { EXPORT_KOPFZEILE } from "@/lib/export/modelle-lesen";
import type { ExportModell } from "@/lib/export/modell";

/**
 * Exportmodell einer Seite für die Export-Leiste (als JSON im Seitenquelltext). Die Seite baut es aus
 * denselben, schon gerechneten Daten, die sie anzeigt; Rechte, Sichtbarkeit, Filter und „Stand zum“
 * gelten damit automatisch. Mehrere Modelle je Seite (z. B. „Übersicht“ und „Entwicklung“) erscheinen
 * im Menü Exportieren → Excel als Untermenü; `name` ist dort der Eintrag.
 *
 * Erzeugt wird das Modell erst, wenn jemand exportieren will: Beim normalen Seitenaufruf steht nur ein
 * leerer Platzhalter in der Seite. Öffnet man „Exportieren“, holt die Leiste dieselbe Adresse noch
 * einmal mit der Kopfzeile `x-export-modell`; nur dann wird `modell()` aufgerufen und ausgegeben.
 * Deshalb das Modell als Funktion übergeben (`modell={() => exportXyz(…)}`), damit die Seite es nicht
 * bei jedem Aufruf rechnet.
 */
export async function ExportDaten({ modell, name }: { modell: ExportModell | (() => ExportModell); name?: string }) {
  if ((await headers()).get(EXPORT_KOPFZEILE) !== "1") return <script type="application/json" data-export-modell="" data-export-spaeter="" data-export-name={name ?? ""} />;
  // „<“ maskieren, damit kein Text das Skript-Element beenden kann
  const json = JSON.stringify(typeof modell === "function" ? modell() : modell).replace(/</g, "\\u003c");
  return <script type="application/json" data-export-modell="" data-export-name={name ?? ""} dangerouslySetInnerHTML={{ __html: json }} />;
}
