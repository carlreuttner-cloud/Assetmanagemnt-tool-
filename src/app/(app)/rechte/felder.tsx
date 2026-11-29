"use client";

import { useRef, type ReactNode } from "react";

/** Ankreuzfeld mit eigenem Wert (für Listen gleichnamiger Felder). */
export function Haken({ name, wert, an, text, hinweis }: { name: string; wert: string; an: boolean; text: ReactNode; hinweis?: ReactNode }) {
  return (
    <label className="flex items-start gap-2 py-0.5 text-sm">
      <input type="checkbox" name={name} value={wert} defaultChecked={an} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300" />
      <span>
        <span className="text-slate-700">{text}</span>
        {hinweis && <span className="block text-xs text-slate-500">{hinweis}</span>}
      </span>
    </label>
  );
}

type ReiterGruppe = { schluessel: string; text: string; reiter: Array<{ pfad: string; text: string; an: boolean; detail: boolean }> };

/** Reiter je Gruppe der Seitenleiste ein- und ausschalten; „Gruppe an/aus“ schaltet alle Reiter der Gruppe. */
export function ReiterAuswahl({ gruppen, texte: tr }: { gruppen: ReiterGruppe[]; texte: { gruppeAn: string; gruppeAus: string; detailsHinweis: string; detailsKurz: string } }) {
  const bereich = useRef<HTMLDivElement>(null);
  const alle = (schluessel: string, an: boolean) => {
    bereich.current?.querySelectorAll<HTMLInputElement>(`input[data-gruppe="${schluessel}"]`).forEach((x) => (x.checked = an));
  };
  return (
    <div ref={bereich} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {gruppen.map((g) => (
        <fieldset key={g.schluessel} className="rounded-lg border border-slate-200 p-3" data-reiter-gruppe={g.schluessel}>
          <legend className="px-1 text-sm font-semibold text-slate-800">{g.text}</legend>
          <div className="mb-2 flex gap-2 text-xs">
            <button type="button" className="text-teal-700 hover:underline" onClick={() => alle(g.schluessel, true)}>
              {tr.gruppeAn}
            </button>
            <button type="button" className="text-slate-600 hover:underline" onClick={() => alle(g.schluessel, false)}>
              {tr.gruppeAus}
            </button>
          </div>
          {g.reiter.map((r) => (
            <label key={r.pfad} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" name="reiter" value={r.pfad} defaultChecked={r.an} data-gruppe={g.schluessel} className="h-4 w-4 rounded border-slate-300" />
              <span className="text-slate-700">{r.text}</span>
              {r.detail && (
                <span className="text-xs text-slate-400" title={tr.detailsHinweis}>
                  ({tr.detailsKurz})
                </span>
              )}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
