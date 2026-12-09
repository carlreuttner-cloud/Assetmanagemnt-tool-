"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Einklappen großer Abschnitte und Tabellen (Minus oben rechts, Plus zum Aufklappen).
 *
 * - `KarteEinklappbar` ist der Rahmen von `Karte` (ui.tsx) mit Titel: Der Knopf steht rechts in der Kopfzeile.
 * - `TabelleEinklappbar` wird von `Tabelle` genutzt, wenn die Tabelle nicht schon in einer einklappbaren
 *   Karte steht und mehr als `AB_ZEILEN` Zeilen hat (eigene Leiste über der Tabelle).
 * - Der Zustand wird je Ansicht (Pfad) und Abschnitt (Titel bzw. Spaltenüberschriften) im Browser gemerkt.
 *   Standard ist aufgeklappt. Beim Drucken wird immer alles gezeigt.
 * - Reine Anzeige: Eingeklappte Inhalte bleiben im Dokument (nur ausgeblendet), es wird nichts neu gerechnet.
 */

const SPEICHER = "einklappen:";
/** Tabellen außerhalb einer einklappbaren Karte bekommen den Knopf erst ab dieser Zeilenzahl. */
export const AB_ZEILEN = 10;

const InEinklappbar = createContext(false);

export type EinklappTexte = { einklappen: string; aufklappen: string; eingeklappt: string; tabelle: string };

function leseGemerkt(schluessel: string, standardZu: boolean): boolean {
  try {
    const w = window.localStorage.getItem(schluessel);
    return w === "1" ? true : w === "0" ? false : standardZu;
  } catch {
    return standardZu;
  }
}

/** Gemerkt wird nur die Abweichung vom Standard: „1“ = eingeklappt, „0“ = aufgeklappt (bei standardmäßig zugeklappt). */
function merke(schluessel: string, zu: boolean, standardZu: boolean) {
  try {
    if (zu === standardZu) window.localStorage.removeItem(schluessel);
    else window.localStorage.setItem(schluessel, zu ? "1" : "0");
  } catch {
    // Speicher gesperrt: Zustand gilt nur bis zum Neuladen
  }
}

/** Zustand eines Abschnitts; der Schlüssel wird erst im Browser aus Pfad und Kennung gebildet. */
function useEingeklappt(kennung: string | null, standardZu = false) {
  const pfad = usePathname();
  const [zu, setzeZu] = useState(standardZu);
  const schluessel = kennung ? `${SPEICHER}${pfad}|${kennung}` : null;
  useEffect(() => {
    // Gemerkten Zustand nach dem ersten Zeichnen übernehmen (der Server kennt den Browserspeicher nicht)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (schluessel) setzeZu(leseGemerkt(schluessel, standardZu));
  }, [schluessel, standardZu]);
  const umschalten = useCallback(() => {
    setzeZu((alt) => {
      if (schluessel) merke(schluessel, !alt, standardZu);
      return !alt;
    });
  }, [schluessel, standardZu]);
  return { zu, umschalten };
}

export function EinklappKnopf({ zu, umschalten, texte, steuert, titel }: { zu: boolean; umschalten: () => void; texte: EinklappTexte; steuert?: string; titel?: string }) {
  const name = zu ? texte.aufklappen : texte.einklappen;
  return (
    <button
      type="button"
      onClick={umschalten}
      aria-expanded={!zu}
      aria-controls={steuert}
      aria-label={titel ? `${titel}: ${name}` : name}
      title={name}
      data-einklappen-knopf
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-base leading-none text-slate-500 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 hover:text-slate-900 print:hidden"
    >
      <span aria-hidden="true">{zu ? "+" : "−"}</span>
    </button>
  );
}

/** Karte mit Titel: Minus/Plus rechts in der Kopfzeile. */
export function KarteEinklappbar({
  titel,
  aktionen,
  children,
  className,
  texte,
  anfangsZu = false,
}: {
  titel: ReactNode;
  aktionen?: ReactNode;
  children: ReactNode;
  className: string;
  texte: EinklappTexte;
  /** standardmäßig eingeklappt (der Benutzer kann aufklappen; gemerkt je Ansicht) */
  anfangsZu?: boolean;
}) {
  const kopf = useRef<HTMLHeadingElement>(null);
  const [kennung, setzeKennung] = useState<string | null>(null);
  useEffect(() => {
    setzeKennung(kopf.current?.textContent?.trim() || null);
  }, [titel]);
  const { zu, umschalten } = useEingeklappt(kennung, anfangsZu);
  const id = `karte-${useId()}`;
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 ${className}`} data-karte data-eingeklappt={zu ? "" : undefined}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${zu ? "print:mb-4" : "mb-4"}`}>
        <h2 ref={kopf} className="text-base font-semibold" data-kartentitel>
          {titel}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {aktionen && <div className={`flex flex-wrap gap-2 ${zu ? "hidden print:flex" : ""}`}>{aktionen}</div>}
          <EinklappKnopf zu={zu} umschalten={umschalten} texte={texte} steuert={id} titel={kennung ?? undefined} />
        </div>
      </div>
      <div id={id} className={zu ? "hidden print:block" : undefined}>
        <InEinklappbar.Provider value={true}>{children}</InEinklappbar.Provider>
      </div>
    </section>
  );
}

/** Tabelle außerhalb einer einklappbaren Karte: Leiste mit Minus/Plus über der Tabelle (ab `AB_ZEILEN` Zeilen). */
export function TabelleEinklappbar({ children, texte }: { children: ReactNode; texte: EinklappTexte }) {
  const inKarte = useContext(InEinklappbar);
  const rahmen = useRef<HTMLDivElement>(null);
  const [info, setzeInfo] = useState<{ kennung: string; zeilen: number } | null>(null);
  useEffect(() => {
    if (inKarte) return;
    const tabelle = rahmen.current?.querySelector("table");
    if (!tabelle) return;
    const messen = () => {
      const kopf = tabelle.tHead?.rows[tabelle.tHead.rows.length - 1];
      const kennung = kopf ? Array.from(kopf.cells).map((c) => c.textContent?.trim()).join("|") : "tabelle";
      const zeilen = Array.from(tabelle.tBodies).reduce((n, tb) => n + tb.rows.length, 0);
      setzeInfo((alt) => (alt && alt.kennung === kennung && alt.zeilen === zeilen ? alt : { kennung, zeilen }));
    };
    messen();
    const b = new MutationObserver(messen);
    for (const tb of Array.from(tabelle.tBodies)) b.observe(tb, { childList: true });
    return () => b.disconnect();
  }, [inKarte]);
  const aktiv = !inKarte && !!info && info.zeilen > AB_ZEILEN;
  const { zu, umschalten } = useEingeklappt(aktiv ? info.kennung : null);
  const id = `tabelle-${useId()}`;
  const eingeklappt = aktiv && zu;
  return (
    <div ref={rahmen} data-tabelle-einklappbar data-eingeklappt={eingeklappt ? "" : undefined}>
      {aktiv && (
        <div className="flex items-center justify-end gap-2 px-1 py-1 text-xs text-slate-500 print:hidden">
          {eingeklappt && <span>{texte.eingeklappt.replace("{zeilen}", String(info.zeilen))}</span>}
          <EinklappKnopf zu={eingeklappt} umschalten={umschalten} texte={texte} steuert={id} titel={texte.tabelle} />
        </div>
      )}
      <div id={id} className={eingeklappt ? "hidden print:block" : undefined}>
        {children}
      </div>
    </div>
  );
}
