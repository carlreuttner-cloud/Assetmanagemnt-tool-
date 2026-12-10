"use client";

import { useActionState } from "react";
import { knopfKlasse } from "@/components/klassen";
import { fuelle } from "@/i18n/fuelle";
import { importRueckgaengig } from "./aktionen";

type Schritt = {
  schluessel: string;
  art: "loeschen" | "zuruecksetzen" | "wiederherstellen" | "nichts";
  konflikt: boolean;
  tabelle: string;
  fundstelle: string | null;
  felder: Array<{ feld: string; nachImport: string; jetzt: string }>;
};

type Texte = {
  hinweis: string;
  knopf: string;
  konflikte: string;
  konfliktHinweis: string;
  zuruecksetzen: string;
  lassen: string;
  nachImport: string;
  jetzt: string;
  anzahl: string;
  arten: Record<Schritt["art"], string>;
  laeuft: string;
};

/** „Diesen Import rückgängig machen“: Zusammenfassung der Schritte, Entscheidung je Konflikt, ein Knopf. */
export function RueckgaengigFormular({ vorgangId, schritte, texte: tx }: { vorgangId: string; schritte: Schritt[]; texte: Texte }) {
  const [ergebnis, ausfuehren, laeuft] = useActionState(importRueckgaengig.bind(null, vorgangId), {});
  const konflikte = schritte.filter((s) => s.konflikt && s.art !== "nichts");
  const anzahl = (art: Schritt["art"]) => schritte.filter((s) => s.art === art).length;
  return (
    <form action={ausfuehren} className="space-y-4" data-rueckgaengig>
      <p className="text-sm text-slate-700">{tx.hinweis}</p>
      <p className="text-sm">
        {fuelle(tx.anzahl, { loeschen: String(anzahl("loeschen")), zuruecksetzen: String(anzahl("zuruecksetzen")), wiederherstellen: String(anzahl("wiederherstellen")) })}
      </p>
      {konflikte.length > 0 && (
        <fieldset className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3">
          <legend className="px-1 text-sm font-medium text-amber-900">
            {tx.konflikte} ({konflikte.length})
          </legend>
          <p className="text-xs text-amber-900">{tx.konfliktHinweis}</p>
          {konflikte.map((s) => (
            <div key={s.schluessel} className="rounded bg-white p-2 text-sm ring-1 ring-amber-200" data-konflikt={s.schluessel}>
              <div className="font-medium">
                {s.tabelle} · {tx.arten[s.art]}
                {s.fundstelle ? ` · ${s.fundstelle}` : ""}
              </div>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-700">
                {s.felder.map((x) => (
                  <li key={x.feld}>
                    {x.feld}: {tx.nachImport} {x.nachImport}, {tx.jetzt} {x.jetzt}
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name={`entscheidung:${s.schluessel}`} value="zuruecksetzen" required />
                  {tx.zuruecksetzen}
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name={`entscheidung:${s.schluessel}`} value="lassen" required />
                  {tx.lassen}
                </label>
              </div>
            </div>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={laeuft} className={knopfKlasse("gefahr")}>
          {laeuft ? tx.laeuft : tx.knopf}
        </button>
        {ergebnis.fehler && (
          <span role="alert" className="text-sm text-red-700">
            {ergebnis.fehler}
          </span>
        )}
      </div>
    </form>
  );
}
