import type { ExportModell } from "@/lib/export/modell";

/**
 * Gibt das Exportmodell einer Seite für die Export-Leiste aus (als JSON im Seitenquelltext). Die Seite
 * baut es aus denselben, schon gerechneten Daten, die sie anzeigt; Rechte, Sichtbarkeit, Filter und
 * „Stand zum“ gelten damit automatisch. Mehrere Modelle je Seite (z. B. „Übersicht“ und „Entwicklung“)
 * erscheinen im Menü Exportieren → Excel als Untermenü; `name` ist dort der Eintrag.
 */
export function ExportDaten({ modell, name }: { modell: ExportModell; name?: string }) {
  // „<“ maskieren, damit kein Text das Skript-Element beenden kann
  const json = JSON.stringify(modell).replace(/</g, "\\u003c");
  return <script type="application/json" data-export-modell="" data-export-name={name ?? ""} dangerouslySetInnerHTML={{ __html: json }} />;
}

/** Liest die Exportmodelle der aktuellen Ansicht (im Browser). */
export function leseExportModelle(wurzel: ParentNode): Array<{ name: string; modell: ExportModell }> {
  return Array.from(wurzel.querySelectorAll<HTMLScriptElement>("script[data-export-modell]")).flatMap((s) => {
    try {
      return [{ name: s.dataset.exportName ?? "", modell: JSON.parse(s.textContent ?? "") as ExportModell }];
    } catch {
      return [];
    }
  });
}
