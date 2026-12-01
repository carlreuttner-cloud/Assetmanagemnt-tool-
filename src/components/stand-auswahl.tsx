"use client";

import { usePathname, useSearchParams } from "next/navigation";

/**
 * Auswahl „Stand zum“ oben in jeder Ansicht: Datum oder Schnellwahl (Monats-, Quartals-, Jahresende).
 * Wechselt sofort; „Heute“ beendet die Stichtags-Ansicht.
 */
export function StandAuswahl({
  aktion,
  wert,
  heute,
  aktiv,
  schnell,
  texte,
}: {
  aktion: (fd: FormData) => Promise<void>;
  /** gewählter Stichtag (heute, wenn keiner gewählt ist) */
  wert: string;
  heute: string;
  aktiv: boolean;
  schnell: Array<{ datum: string; text: string; titel: string }>;
  texte: { label: string; heute: string; hinweis: string };
}) {
  const pfad = usePathname();
  const suche = useSearchParams().toString();
  const knopf = (an: boolean) =>
    `rounded-full border px-2.5 py-0.5 text-xs ${an ? "border-amber-300 bg-amber-50 font-medium text-amber-900" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  return (
    <form action={aktion} className="flex flex-wrap items-center gap-2 text-xs text-slate-600" data-stand-auswahl title={texte.hinweis}>
      <input type="hidden" name="zurueck" value={suche ? `${pfad}?${suche}` : pfad} />
      <label className="flex items-center gap-2">
        <span className="font-medium text-slate-700">{texte.label}</span>
        <input
          type="date"
          name="stand"
          defaultValue={wert}
          key={wert}
          max={heute}
          onChange={(e) => {
            if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
          }}
          className={`rounded border px-2 py-0.5 text-xs tabular-nums ${aktiv ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-800"}`}
        />
      </label>
      <button type="submit" name="schnell" value={heute} className={knopf(!aktiv)} data-stand="heute">
        {texte.heute}
      </button>
      {schnell.map((s) => (
        <button key={s.datum} type="submit" name="schnell" value={s.datum} className={knopf(aktiv && wert === s.datum)} title={s.titel} data-stand={s.datum}>
          {s.text}
        </button>
      ))}
    </form>
  );
}
