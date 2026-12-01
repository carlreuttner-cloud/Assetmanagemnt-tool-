"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { aktiveEbene, aktiverReiter, type NavEbene, type NavEbenenReiter, type NavGruppe, type NavZiel, type Navigationsart } from "@/lib/navigation";

/** Gruppe mit Texten, wie sie die Seitenleiste und die Reiterzeile brauchen. */
export type NavGruppeMitText = NavGruppe & { text: string; reiterTexte: Record<string, string> };
/** Ebene der neuen Navigation mit Texten. */
export type NavEbeneMitText = Omit<NavEbene, "reiter"> & { text: string; reiter: Array<Omit<NavEbenenReiter, "ziele"> & { text: string; ziele: Array<NavZiel & { text: string }> }> };

const LEISTE_AKTIV = "bg-slate-800 font-medium text-white";
const LEISTE_RUHE = "text-slate-300 hover:bg-slate-800 hover:text-white";
const REITER_AKTIV = "border-slate-900 font-medium text-slate-900";
const REITER_RUHE = "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800";

/** Seitenleiste (klassisch): eine Zeile je Gruppe, Klick öffnet den ersten Reiter der Gruppe. */
export function SeitenleistenNavigation({ gruppen }: { gruppen: NavGruppeMitText[] }) {
  const aktiv = aktiverReiter(gruppen, usePathname())?.gruppe.schluessel;
  return (
    <nav className="flex flex-col gap-1" data-navigation="KLASSISCH">
      {gruppen.map((g) => (
        <Link
          key={g.schluessel}
          href={g.reiter[0].pfad}
          aria-current={aktiv === g.schluessel ? "page" : undefined}
          className={`rounded-md px-3 py-2 text-sm ${aktiv === g.schluessel ? LEISTE_AKTIV : LEISTE_RUHE}`}
        >
          {g.text}
        </Link>
      ))}
    </nav>
  );
}

/** Reiterzeile oben (klassisch): die Reiter der aktiven Gruppe. */
export function Reiterzeile({ gruppen }: { gruppen: NavGruppeMitText[] }) {
  const treffer = aktiverReiter(gruppen, usePathname());
  if (!treffer) return null;
  const gruppe = gruppen.find((g) => g.schluessel === treffer.gruppe.schluessel)!;
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-slate-200" aria-label={gruppe.text}>
      {gruppe.reiter.map((r) => {
        const aktiv = r.pfad === treffer.reiter.pfad;
        return (
          <Link
            key={r.pfad}
            href={r.pfad}
            aria-current={aktiv ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${aktiv ? REITER_AKTIV : REITER_RUHE}`}
          >
            {gruppe.reiterTexte[r.pfad]}
          </Link>
        );
      })}
    </nav>
  );
}

/** Seitenleiste (neu): eine Zeile je Ebene, Klick öffnet den ersten Reiter der Ebene. */
export function EbenenNavigation({ ebenen }: { ebenen: NavEbeneMitText[] }) {
  const aktiv = aktiveEbene(ebenen, usePathname())?.ebene.schluessel;
  return (
    <nav className="flex flex-col gap-1" data-navigation="NEU">
      {ebenen.map((e) => (
        <Link
          key={e.schluessel}
          href={e.reiter[0].ziele[0].pfad}
          aria-current={aktiv === e.schluessel ? "page" : undefined}
          className={`rounded-md px-3 py-2 text-sm ${aktiv === e.schluessel ? LEISTE_AKTIV : LEISTE_RUHE}`}
        >
          {e.text}
        </Link>
      ))}
    </nav>
  );
}

/** Reiterzeile oben (neu): wenige Reiter der aktiven Ebene, darunter die Unterseiten des aktiven Reiters. */
export function EbenenReiterzeile({ ebenen, unterseitenText }: { ebenen: NavEbeneMitText[]; unterseitenText: string }) {
  const treffer = aktiveEbene(ebenen, usePathname());
  if (!treffer) return null;
  const { ebene, reiter, ziel } = treffer;
  return (
    <div className="mb-6">
      <nav className="flex flex-wrap gap-1 border-b border-slate-200" aria-label={ebene.text} data-ebenen-reiter>
        {ebene.reiter.map((r) => {
          const aktiv = r.schluessel === reiter.schluessel;
          return (
            <Link
              key={r.schluessel}
              href={r.ziele[0].pfad}
              aria-current={aktiv ? (r.ziele.length > 1 ? "true" : "page") : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${aktiv ? REITER_AKTIV : REITER_RUHE}`}
            >
              {r.text}
            </Link>
          );
        })}
      </nav>
      {reiter.ziele.length > 1 && (
        <nav className="mt-2 flex flex-wrap gap-1" aria-label={`${reiter.text}: ${unterseitenText}`} data-unterseiten>
          {reiter.ziele.map((z) => {
            const aktiv = z.pfad === ziel.pfad;
            return (
              <Link
                key={z.pfad}
                href={z.pfad}
                aria-current={aktiv ? "page" : undefined}
                className={`rounded-full px-3 py-1 text-xs ${aktiv ? "bg-slate-900 font-medium text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"}`}
              >
                {z.text}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/** Schalter „Navigation: neu / klassisch“ unten in der Seitenleiste; wirkt sofort und wird je Benutzer gespeichert. */
export function NavigationSchalter({
  art,
  aktion,
  texte,
}: {
  art: Navigationsart;
  aktion: (art: string) => Promise<void>;
  texte: { schalter: string; hinweis: string } & Record<Navigationsart, string>;
}) {
  const [gezeigt, setzeGezeigt] = useOptimistic(art);
  const [laeuft, starte] = useTransition();
  const waehle = (neu: Navigationsart) => {
    if (neu === gezeigt) return;
    starte(async () => {
      setzeGezeigt(neu);
      await aktion(neu);
    });
  };
  return (
    <div role="radiogroup" aria-label={texte.schalter} title={texte.hinweis} data-navigation-schalter aria-busy={laeuft} className="flex items-center gap-2">
      <span>{texte.schalter}</span>
      <span className="inline-flex rounded-full bg-slate-800 p-0.5">
        {(["NEU", "KLASSISCH"] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={gezeigt === a}
            onClick={() => waehle(a)}
            className={`rounded-full px-2 py-0.5 ${gezeigt === a ? "bg-slate-100 font-medium text-slate-900" : "text-slate-300 hover:text-white"}`}
          >
            {texte[a]}
          </button>
        ))}
      </span>
    </div>
  );
}
