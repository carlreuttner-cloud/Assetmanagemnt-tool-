"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Ausklappmenue, MENUE_EINTRAG } from "@/components/ausklappmenue";
import { SEGMENT_RAHMEN, WERKZEUG_KNOPF } from "@/components/klassen";

/**
 * Auswahl „Stand zum“ oben links in jeder Ansicht: Schnellwahl als Segment-Schalter (Heute, Monats-,
 * Quartals-, Jahresende) und ein Menü mit beliebigem Tag und „Zwei Stichtage vergleichen“.
 * Wechselt sofort; „Heute“ beendet die Stichtags-Ansicht. Ein gewählter Stichtag ist bernsteinfarben
 * markiert (Bedeutung: nicht der heutige Stand).
 */
export function StandAuswahl({
  aktion,
  wert,
  heute,
  aktiv,
  schnell,
  vergleich,
  texte,
}: {
  aktion: (fd: FormData) => Promise<void>;
  /** gewählter Stichtag (heute, wenn keiner gewählt ist) */
  wert: string;
  heute: string;
  aktiv: boolean;
  schnell: Array<{ datum: string; text: string; titel: string }>;
  /** Link zum Stichtagsvergleich (nur mit Recht) */
  vergleich?: string;
  texte: {
    label: string;
    heute: string;
    hinweis: string;
    menue: string;
    datum: string;
    vergleich: string;
    gewaehlt?: string;
  };
}) {
  const pfad = usePathname();
  const suche = useSearchParams().toString();
  const zurueck = suche ? `${pfad}?${suche}` : pfad;
  const schnellAktiv = aktiv && schnell.some((s) => s.datum === wert);
  const segment = (an: boolean, warnung: boolean) =>
    `rounded px-2.5 py-1 text-sm whitespace-nowrap tabular-nums transition-colors duration-150 motion-reduce:transition-none ${
      an ? (warnung ? "bg-amber-100 font-medium text-amber-900" : "bg-knopf font-medium text-knopf-text") : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100"
    }`;
  const gesehen = new Set<string>();
  const eindeutig = schnell.filter((s) => (gesehen.has(s.datum) ? false : (gesehen.add(s.datum), true)));
  return (
    <form action={aktion} className="flex min-w-0 flex-wrap items-center gap-2" data-stand-auswahl>
      <input type="hidden" name="zurueck" value={zurueck} />
      <span className="text-sm text-slate-500" title={texte.hinweis}>
        {texte.label}
      </span>
      <div role="group" aria-label={texte.label} className={SEGMENT_RAHMEN}>
        <button type="submit" name="schnell" value={heute} aria-pressed={!aktiv} className={segment(!aktiv, false)} data-stand="heute">
          {texte.heute}
        </button>
        {eindeutig.map((s) => (
          <button
            key={s.datum}
            type="submit"
            name="schnell"
            value={s.datum}
            aria-pressed={aktiv && wert === s.datum}
            className={`hidden md:block ${segment(aktiv && wert === s.datum, true)}`}
            title={s.titel}
            data-stand={s.datum}
          >
            {s.text}
          </button>
        ))}
      </div>
      <Ausklappmenue
        rolle="dialog"
        titel={texte.menue}
        klasse={`${WERKZEUG_KNOPF} ${aktiv && !schnellAktiv ? "border-amber-300 bg-amber-50 text-amber-900" : ""}`}
        knopf={
          <>
            <CalendarDays aria-hidden className="size-4" />
            <span className={aktiv && !schnellAktiv ? "tabular-nums" : "sr-only"}>{aktiv && !schnellAktiv ? (texte.gewaehlt ?? wert) : texte.menue}</span>
          </>
        }
        data-stand-menue
      >
        <div className="w-64 space-y-1 p-2">
          <label className="block text-sm text-slate-600">
            {texte.datum}
            <input
              type="date"
              name="stand"
              defaultValue={wert}
              key={wert}
              max={heute}
              onChange={(e) => {
                if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
              }}
              className={`mt-1 block w-full rounded-md border px-2 py-1.5 text-base tabular-nums ${aktiv ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-300 bg-white text-slate-800"}`}
            />
          </label>
          {/* Schnellwahl unter 768 px nur hier im Menü */}
          <div className="md:hidden">
            {eindeutig.map((s) => (
              <button key={s.datum} type="submit" name="schnell" value={s.datum} className={`${MENUE_EINTRAG} justify-between`} data-stand={s.datum}>
                <span>{s.titel}</span>
                <span className="tabular-nums text-slate-500">{s.text}</span>
              </button>
            ))}
          </div>
          <p className="px-1 pt-1 text-xs text-slate-500">{texte.hinweis}</p>
          {vergleich && (
            <Link href={vergleich} className={`${MENUE_EINTRAG} border-t border-slate-100 text-teal-700`}>
              {texte.vergleich}
            </Link>
          )}
        </div>
      </Ausklappmenue>
    </form>
  );
}
