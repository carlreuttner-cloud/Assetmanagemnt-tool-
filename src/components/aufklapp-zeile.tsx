"use client";

/**
 * Tabellenzeile mit aufklappbarer Detailzeile darunter (z. B. Monatsverlauf je Kredit im Kreditspiegel).
 * Die Detailzeile ist immer im DOM (nur ausgeblendet) und hängt per `data-sortierung-anhang` an der
 * Zeile davor, damit die Sortierung (`Tabelle`) sie mitnimmt. Steht in der Adresse `#<id>`, ist sie offen.
 */
import { useEffect, useState, type ReactNode } from "react";

export function AufklappZeilen({
  id,
  erste,
  zellen,
  detail,
  spalten,
  texte,
  markiert = false,
}: {
  id: string;
  /** Inhalt der ersten Zelle (neben dem Knopf) */
  erste: ReactNode;
  /** übrige Zellen (<td>) der Hauptzeile */
  zellen: ReactNode;
  detail: ReactNode;
  spalten: number;
  texte: { auf: string; zu: string };
  markiert?: boolean;
}) {
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    const pruefe = () => {
      if (window.location.hash === `#${id}`) setOffen(true);
    };
    pruefe();
    window.addEventListener("hashchange", pruefe);
    return () => window.removeEventListener("hashchange", pruefe);
  }, [id]);
  return (
    <>
      <tr id={id} data-aufklapp-zeile={offen ? "offen" : "zu"} className={markiert ? "bg-amber-50/40" : undefined}>
        <td>
          <div className="flex items-start gap-1.5">
            <button
              type="button"
              onClick={() => setOffen((o) => !o)}
              aria-expanded={offen}
              aria-controls={`${id}-detail`}
              title={offen ? texte.zu : texte.auf}
              className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 print:hidden"
              data-aufklappen
            >
              <span aria-hidden>{offen ? "−" : "+"}</span>
              <span className="sr-only">{offen ? texte.zu : texte.auf}</span>
            </button>
            <div className="min-w-0">{erste}</div>
          </div>
        </td>
        {zellen}
      </tr>
      <tr id={`${id}-detail`} data-sortierung-anhang hidden={!offen} data-aufklapp-detail>
        <td colSpan={spalten} className="bg-slate-50/60">
          {detail}
        </td>
      </tr>
    </>
  );
}
