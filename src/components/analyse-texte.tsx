"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { fuelle } from "@/i18n/fuelle";
import type { AktionsErgebnis } from "@/lib/formular";
import { Formular } from "./formular";
import { knopfKlasse } from "./klassen";

type Stand = "wartet" | "laeuft" | "fertig" | "fehler" | "abgebrochen";

export interface SchreibTexte {
  fortschritt: string;
  schreiben: string;
  wartet: string;
  laeuft: string;
  fertig: string;
  fehler: string;
  abgebrochen: string;
  stoppen: string;
}

/** Gleichzeitige KI-Aufrufe je Bericht */
const PARALLEL = 3;

/**
 * Schreibt die Texte der genannten Abschnitte (je Abschnitt ein Aufruf, drei gleichzeitig) mit
 * sichtbarem Fortschritt; „Abbrechen“ startet keine weiteren Aufrufe. Mit `auto` startet es einmal
 * nach dem Erstellen der Analyse von selbst.
 */
export function TexteSchreiben({
  abschnitte,
  aktion,
  auto,
  knopf,
  texte: tx,
}: {
  abschnitte: Array<{ id: string; titel: string }>;
  aktion: (abschnitt: string, wunsch: string | null) => Promise<AktionsErgebnis>;
  auto: boolean;
  knopf: string;
  texte: SchreibTexte;
}) {
  const router = useRouter();
  const pfad = usePathname();
  const [stand, setStand] = useState<Record<string, { stand: Stand; meldung?: string }>>({});
  const [laeuft, setLaeuft] = useState(false);
  const stopp = useRef(false);
  const gestartet = useRef(false);

  const starte = async () => {
    if (laeuft || abschnitte.length === 0) return;
    stopp.current = false;
    setLaeuft(true);
    setStand(Object.fromEntries(abschnitte.map((a) => [a.id, { stand: "wartet" as Stand }])));
    const offen = [...abschnitte];
    const arbeiter = async () => {
      for (let a = offen.shift(); a; a = offen.shift()) {
        if (stopp.current) {
          setStand((s) => ({ ...s, [a!.id]: { stand: "abgebrochen" } }));
          continue;
        }
        const id = a.id;
        setStand((s) => ({ ...s, [id]: { stand: "laeuft" } }));
        try {
          const e = await aktion(id, null);
          setStand((s) => ({ ...s, [id]: e.fehler ? { stand: "fehler", meldung: e.fehler } : { stand: "fertig" } }));
        } catch (e) {
          setStand((s) => ({ ...s, [id]: { stand: "fehler", meldung: e instanceof Error ? e.message : "" } }));
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, abschnitte.length) }, arbeiter));
    setLaeuft(false);
    // Parameter „texte=neu“ entfernen, damit ein Neuladen nicht erneut startet; lädt die Texte nach
    router.replace(pfad);
    router.refresh();
  };

  useEffect(() => {
    if (auto && !gestartet.current) {
      gestartet.current = true;
      void starte();
    }
    // nur beim ersten Anzeigen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fertig = Object.values(stand).filter((x) => x.stand === "fertig").length;
  const name: Record<Stand, string> = { wartet: tx.wartet, laeuft: tx.laeuft, fertig: tx.fertig, fehler: tx.fehler, abgebrochen: tx.abgebrochen };
  return (
    <div className="space-y-2" data-texte-schreiben>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={knopfKlasse()} disabled={laeuft || abschnitte.length === 0} onClick={() => void starte()}>
          {knopf}
        </button>
        {laeuft && (
          <button type="button" className={knopfKlasse("sekundaer")} onClick={() => (stopp.current = true)}>
            {tx.stoppen}
          </button>
        )}
        {Object.keys(stand).length > 0 && (
          <span className="text-sm text-slate-600" data-fortschritt>
            {fuelle(tx.fortschritt, { fertig, gesamt: abschnitte.length })}
          </span>
        )}
      </div>
      {Object.keys(stand).length > 0 && (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {abschnitte.map((a) => {
            const s = stand[a.id];
            if (!s) return null;
            const farbe = s.stand === "fertig" ? "text-emerald-700" : s.stand === "fehler" ? "text-red-700" : "text-slate-500";
            return (
              <li key={a.id} data-abschnitt-stand={s.stand}>
                <span className="font-medium">{a.titel}:</span> <span className={farbe}>{s.stand === "fehler" ? fuelle(name.fehler, { text: s.meldung ?? "" }) : name[s.stand]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export interface WerkzeugTexte {
  neuSchreiben: string;
  wunsch: string;
  wunschPlatzhalter: string;
  selbst: string;
  speichern: string;
  schliessen: string;
  verweiseHinweis: string;
  verweise: string;
  laeuft: string;
}

/** „Neu schreiben“ (mit Wunsch) und „Selbst bearbeiten“ (Text mit Verweisen) je Abschnitt. */
export function TextWerkzeug({
  text,
  verweise,
  neu,
  speichern,
  kiMoeglich,
  texte: tx,
}: {
  text: string;
  verweise: Array<{ id: string; bezeichnung: string; wert: string }>;
  neu: (v: AktionsErgebnis, fd: FormData) => Promise<AktionsErgebnis>;
  speichern: (v: AktionsErgebnis, fd: FormData) => Promise<AktionsErgebnis>;
  kiMoeglich: boolean;
  texte: WerkzeugTexte;
}) {
  const [offen, setOffen] = useState<"neu" | "selbst" | null>(null);
  const feld = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <div className="space-y-2" data-text-werkzeug>
      <div className="flex flex-wrap gap-2">
        {kiMoeglich && (
          <button type="button" className={knopfKlasse("sekundaer")} onClick={() => setOffen(offen === "neu" ? null : "neu")} data-neu-schreiben>
            {tx.neuSchreiben}
          </button>
        )}
        <button type="button" className={knopfKlasse("sekundaer")} onClick={() => setOffen(offen === "selbst" ? null : "selbst")} data-selbst-bearbeiten>
          {tx.selbst}
        </button>
      </div>
      {offen === "neu" && (
        <Formular aktion={neu} absenden={tx.neuSchreiben} laeuftText={tx.laeuft} className="space-y-2 rounded-md border border-slate-200 p-3">
          <label className="block text-sm text-slate-700">
            {tx.wunsch}
            <input name="wunsch" maxLength={500} placeholder={tx.wunschPlatzhalter} className={feld} />
          </label>
        </Formular>
      )}
      {offen === "selbst" && (
        <Formular aktion={speichern} absenden={tx.speichern} className="space-y-2 rounded-md border border-slate-200 p-3">
          <p className="text-xs text-slate-500">{tx.verweiseHinweis}</p>
          <textarea name="text" rows={10} defaultValue={text} maxLength={8000} className={`${feld} font-mono`} />
          <details className="text-xs text-slate-600">
            <summary className="cursor-pointer">{tx.verweise}</summary>
            <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
              {verweise.map((v) => (
                <li key={v.id}>
                  <code>[[{v.id}]]</code> {v.bezeichnung}: {v.wert}
                </li>
              ))}
            </ul>
          </details>
        </Formular>
      )}
    </div>
  );
}

/** Bestätigt eine fremde Zahl (bewusst so im Text). */
export function ZahlBestaetigen({ aktion, text }: { aktion: () => Promise<AktionsErgebnis>; text: string }) {
  const router = useRouter();
  const [laeuft, starte] = useTransition();
  return (
    <button
      type="button"
      className="ml-2 rounded px-1.5 py-0.5 text-xs text-teal-700 ring-1 ring-inset ring-teal-200 hover:bg-teal-50 disabled:opacity-50"
      disabled={laeuft}
      onClick={() =>
        starte(async () => {
          await aktion();
          router.refresh();
        })
      }
      data-zahl-bestaetigen
    >
      {text}
    </button>
  );
}
