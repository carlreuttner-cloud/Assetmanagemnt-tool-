/**
 * Hinweis „So bekommst du diese Zahl“ an unbekannten Werten (Server-Komponente ohne Zustand).
 * Inhalte kommen ausschließlich aus der zentralen Tabelle `DATENHILFE` (src/lib/datenhilfe.ts).
 */
import type { Texte } from "@/i18n";
import { hilfeEintrag, hilfePfad, type HilfeVerweis } from "@/lib/datenhilfe";

/** Dokumente, Inhaber und Knöpfe für einen fehlenden Wert. `kompakt` lässt die blockierten Kennzahlen weg. */
export function HilfeBlock({ verweis, t, kompakt = false }: { verweis: HilfeVerweis; t: Texte; kompakt?: boolean }) {
  const th = t.datenhilfe;
  const e = hilfeEintrag(verweis.feld);
  return (
    <div className="space-y-1" data-datenhilfe={verweis.feld}>
      <div className="font-medium text-slate-700">
        {th.titel}: {th.felder[verweis.feld]}
      </div>
      <div>
        <span className="text-slate-500">{th.ausDokumenten}: </span>
        {e.dokumente.map((d) => th.dokumente[d]).join(", ")}
      </div>
      <div>
        <span className="text-slate-500">{th.inhaber}: </span>
        {e.inhaber.map((i) => th.inhaberArten[i]).join(", ")}
      </div>
      {!kompakt && e.blockiert.length > 0 && (
        <div>
          <span className="text-slate-500">{th.blockiert}: </span>
          {e.blockiert.map((k) => th.kennzahlen[k]).join(", ")}
        </div>
      )}
      {verweis.id && (
        <div className="flex flex-wrap gap-2 pt-1" data-nicht-drucken>
          <a href={hilfePfad({ feld: verweis.feld, id: verweis.id }, "hochladen")} className="rounded bg-knopf px-2 py-0.5 text-knopf-text hover:bg-knopf-hover">
            {th.hochladen}
          </a>
          <a href={hilfePfad({ feld: verweis.feld, id: verweis.id }, "eingeben")} className="rounded px-2 py-0.5 text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
            {th.selbst}
          </a>
        </div>
      )}
    </div>
  );
}
