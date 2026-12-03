"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FileText, Search } from "lucide-react";
import { seitenTreffer, type SeitenTreffer, type SuchArt, type Treffer } from "@/lib/suche";
import type { NavEbeneMitText } from "./navigation-kontext";
import { Tooltip } from "./seitenleiste";

type Gruppe = { art: SuchArt; treffer: Treffer[]; mehr: boolean };
type Texte = {
  platzhalter: string;
  kuerzel: string;
  label: string;
  alleAnzeigen: string;
  laeuft: string;
  keineTreffer: string;
  arten: Record<SuchArt, string>;
  oeffnen: string;
  palette: string;
  paletteHinweis: string;
  seiten: string;
  schliessen: string;
};

const OEFFNEN = "befehlspalette-oeffnen";
const oeffnePalette = () => window.dispatchEvent(new Event(OEFFNEN));

/** Knopf in der Seitenleiste, der die Befehlspalette öffnet (sieht aus wie ein Suchfeld; schmal nur als Symbol). */
export function SucheKnopf({ texte, schmal = false }: { texte: Pick<Texte, "platzhalter" | "kuerzel" | "oeffnen">; schmal?: boolean }) {
  const fokus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";
  if (schmal)
    return (
      <button type="button" onClick={oeffnePalette} aria-label={texte.oeffnen} aria-keyshortcuts="Control+K" className={`group relative flex h-10 w-10 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white ${fokus}`}>
        <Search aria-hidden className="h-5 w-5" />
        <Tooltip>
          {texte.oeffnen} ({texte.kuerzel})
        </Tooltip>
      </button>
    );
  return (
    <button
      type="button"
      onClick={oeffnePalette}
      aria-label={texte.oeffnen}
      aria-keyshortcuts="Control+K"
      data-suche-knopf
      className={`flex w-full items-center gap-2 rounded bg-slate-800 py-1.5 pl-2.5 pr-2 text-left text-sm text-leiste-neben hover:text-slate-200 ${fokus}`}
    >
      <Search aria-hidden className="h-4 w-4 shrink-0" />
      <span className="flex-1 truncate">{texte.platzhalter}</span>
      <kbd className="rounded border border-slate-600 px-1 font-sans text-[10px] text-leiste-neben">{texte.kuerzel}</kbd>
    </button>
  );
}

type Eintrag = { schluessel: string; href: string };

/**
 * Befehlspalette (Strg K / ⌘K): findet Seiten nach Namen (eigene Gruppe „Seiten“, nur erlaubte Seiten)
 * und wie bisher Datensätze (Gesellschaften, Häuser, Einheiten, Mieter, Kredite).
 * ↑ ↓ wählen, Enter öffnet; Enter ohne Auswahl zeigt alle Treffer auf der Suchseite.
 */
export function Befehlspalette({ texte, ebenen, datensaetze }: { texte: Texte; ebenen: NavEbeneMitText[]; datensaetze: boolean }) {
  const router = useRouter();
  const pfad = usePathname();
  const [offen, setzeOffen] = useState(false);
  const [q, setQ] = useState("");
  // Ergebnis mit dem Begriff, zu dem es gehört; veraltete Ergebnisse werden nicht gezeigt.
  const [ergebnis, setErgebnis] = useState<{ fuer: string; gruppen: Gruppe[] } | null>(null);
  const [auswahl, setzeAuswahl] = useState(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  const feld = useRef<HTMLInputElement>(null);
  const liste = useId();
  const zuletztFokus = useRef<HTMLElement | null>(null);

  const oeffnen = () => {
    zuletztFokus.current = document.activeElement as HTMLElement | null;
    setzeOffen(true);
  };
  const schliessen = () => setzeOffen(false);

  // Strg+K (Mac: ⌘K) öffnet von überall; Knöpfe in der Seitenleiste schicken ein Ereignis
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        oeffnen();
      }
    };
    document.addEventListener("keydown", taste);
    window.addEventListener(OEFFNEN, oeffnen);
    return () => {
      document.removeEventListener("keydown", taste);
      window.removeEventListener(OEFFNEN, oeffnen);
    };
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (offen && !d.open) {
      d.showModal();
      feld.current?.focus();
      feld.current?.select();
    } else if (!offen && d.open) {
      d.close();
      zuletztFokus.current?.focus?.();
    }
  }, [offen]);

  // Seitenwechsel schließt die Palette
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setzeOffen(false);
  }, [pfad]);

  useEffect(() => {
    const begriff = q.trim();
    if (!datensaetze || begriff.length < 2) return;
    const abbruch = new AbortController();
    const zeit = setTimeout(async () => {
      try {
        const antwort = await fetch(`/api/suche?q=${encodeURIComponent(begriff)}`, { signal: abbruch.signal });
        if (antwort.ok) setErgebnis({ fuer: begriff, gruppen: ((await antwort.json()) as { gruppen: Gruppe[] }).gruppen });
      } catch {
        // abgebrochen oder offline: Vorschläge einfach weglassen
      }
    }, 250);
    return () => {
      clearTimeout(zeit);
      abbruch.abort();
    };
  }, [q, datensaetze]);

  const begriff = q.trim();
  const seiten: SeitenTreffer[] = useMemo(() => (begriff ? seitenTreffer(ebenen, begriff) : []), [ebenen, begriff]);
  const gruppen = datensaetze && begriff.length >= 2 && ergebnis?.fuer === begriff ? ergebnis.gruppen : null;
  const eintraege: Eintrag[] = [
    ...seiten.map((s) => ({ schluessel: `s:${s.pfad}`, href: s.pfad })),
    ...(gruppen ?? []).flatMap((g) => g.treffer.map((x) => ({ schluessel: `d:${x.art}:${x.id}`, href: x.href }))),
  ];
  const gewaehlt = auswahl >= 0 && auswahl < eintraege.length ? auswahl : -1;
  const optionId = (k: string) => `${liste}-${k.replace(/[^A-Za-z0-9_-]/g, "_")}`;

  const gehe = (href: string) => {
    schliessen();
    router.push(href);
  };
  const taste = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (eintraege.length === 0) return;
      const neu = e.key === "ArrowDown" ? (gewaehlt + 1) % eintraege.length : gewaehlt <= 0 ? eintraege.length - 1 : gewaehlt - 1;
      setzeAuswahl(neu);
      document.getElementById(optionId(eintraege[neu].schluessel))?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (gewaehlt >= 0) gehe(eintraege[gewaehlt].href);
      else if (datensaetze && begriff.length >= 2) gehe(`/suche?q=${encodeURIComponent(begriff)}`);
      else if (seiten.length > 0) gehe(seiten[0].pfad);
    }
  };

  const option = (k: string, href: string, inhalt: React.ReactNode) => {
    const i = eintraege.findIndex((x) => x.schluessel === k);
    const aktiv = i === gewaehlt;
    return (
      <li key={k} role="none">
        <Link
          id={optionId(k)}
          role="option"
          aria-selected={aktiv}
          tabIndex={-1}
          href={href}
          onClick={schliessen}
          onMouseMove={() => setzeAuswahl(i)}
          className={`block rounded px-2 py-1.5 ${aktiv ? "bg-slate-100" : "hover:bg-slate-50"}`}
        >
          {inhalt}
        </Link>
      </li>
    );
  };
  const kopf = (text: string) => <div className="px-2 pb-1 pt-2 text-xs font-medium text-slate-500">{text}</div>;

  return (
    <dialog
      ref={dialog}
      aria-label={texte.palette}
      onClose={() => setzeOffen(false)}
      onClick={(e) => e.target === dialog.current && schliessen()}
      className="m-0 mx-auto mt-[10vh] w-[min(40rem,calc(100vw-2rem))] max-w-none rounded-xl bg-white p-0 text-slate-800 shadow-2xl ring-1 ring-slate-900/10 backdrop:bg-slate-900/40"
      data-befehlspalette
    >
      <div className="flex items-center gap-2 border-b border-slate-200 px-4">
        <Search aria-hidden className="h-4 w-4 shrink-0 text-slate-500" />
        <input
          ref={feld}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setzeAuswahl(-1);
          }}
          onKeyDown={taste}
          placeholder={texte.platzhalter}
          aria-label={texte.label}
          role="combobox"
          aria-expanded={begriff.length > 0}
          aria-controls={liste}
          aria-activedescendant={gewaehlt >= 0 ? optionId(eintraege[gewaehlt].schluessel) : undefined}
          aria-autocomplete="list"
          className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-slate-500"
        />
        <button type="button" onClick={schliessen} className="rounded px-1.5 py-0.5 text-xs text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-knopf">
          Esc<span className="sr-only"> {texte.schliessen}</span>
        </button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-2 text-sm">
        {begriff.length === 0 ? (
          <p className="px-2 py-2 text-xs text-slate-500">{texte.paletteHinweis}</p>
        ) : (
          <ul id={liste} role="listbox" aria-label={texte.palette}>
            {seiten.length > 0 && (
              <li role="presentation">
                {kopf(texte.seiten)}
                <ul role="group" aria-label={texte.seiten} data-seiten-treffer>
                  {seiten.map((s) =>
                    option(
                      `s:${s.pfad}`,
                      s.pfad,
                      <span className="flex items-center gap-2">
                        <FileText aria-hidden className="h-4 w-4 shrink-0 text-slate-500" />
                        <span className="font-medium">{s.text}</span>
                        <span className="truncate text-xs text-slate-500">{s.unter}</span>
                      </span>,
                    ),
                  )}
                </ul>
              </li>
            )}
            {datensaetze &&
              begriff.length >= 2 &&
              (gruppen === null ? (
                <li role="presentation" className="px-2 py-1 text-xs text-slate-500">
                  {texte.laeuft}
                </li>
              ) : (
                gruppen.map((g) => (
                  <li key={g.art} role="presentation">
                    {kopf(texte.arten[g.art])}
                    <ul role="group" aria-label={texte.arten[g.art]}>
                      {g.treffer.map((x) =>
                        option(
                          `d:${x.art}:${x.id}`,
                          x.href,
                          <>
                            <div className="font-medium">{x.titel}</div>
                            {(x.feld && x.fundstelle ? `${x.feld}: ${x.fundstelle}` : x.unter) && (
                              <div className="text-xs text-slate-500">{x.feld && x.fundstelle ? `${x.feld}: ${x.fundstelle}` : x.unter}</div>
                            )}
                          </>,
                        ),
                      )}
                    </ul>
                  </li>
                ))
              ))}
            {seiten.length === 0 && (!datensaetze || (gruppen !== null && gruppen.length === 0)) && (
              <li role="presentation" className="px-2 py-1 text-xs text-slate-500">
                {texte.keineTreffer.replace("{begriff}", begriff)}
              </li>
            )}
          </ul>
        )}
        {datensaetze && begriff.length >= 2 && (
          <Link
            href={`/suche?q=${encodeURIComponent(begriff)}`}
            onClick={schliessen}
            className="mt-1 block border-t border-slate-100 px-2 pt-2 text-xs font-medium text-teal-700 hover:underline"
          >
            {texte.alleAnzeigen}
          </Link>
        )}
      </div>
    </dialog>
  );
}
