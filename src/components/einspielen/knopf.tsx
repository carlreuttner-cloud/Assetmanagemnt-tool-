"use client";

import { Upload, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WERKZEUG_KNOPF } from "@/components/klassen";

/** Objekt der aktuellen Seite (Haus, Gesellschaft, Kredit), mit dem das Fenster vorbelegt wird. */
export function objektAusPfad(pfad: string): { art: "haus" | "gesellschaft" | "kredit"; id: string } | null {
  const kredit = /^\/gesellschaften\/kredite\/([a-z0-9-]{10,40})(\/|$)/.exec(pfad);
  if (kredit) return { art: "kredit", id: kredit[1] };
  const haus = /^\/haeuser\/([a-z0-9-]{10,40})(\/|$)/.exec(pfad);
  if (haus) return { art: "haus", id: haus[1] };
  const gesellschaft = /^\/gesellschaften\/([a-z0-9-]{10,40})(\/|$)/.exec(pfad);
  if (gesellschaft) return { art: "gesellschaft", id: gesellschaft[1] };
  return null;
}

/**
 * Knopf „Daten einspielen“ in der Werkzeugleiste: öffnet dasselbe Fenster wie die Seite Daten → Daten einspielen
 * als Seitenleiste rechts. Auf Haus-, Gesellschafts- und Kreditseiten ist es mit diesem Objekt vorbelegt.
 */
export function EinspielenKnopf({ texte: tx }: { texte: { knopf: string; titel: string; schliessen: string; vollbild: string } }) {
  const pfad = usePathname();
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    if (!offen) return;
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOffen(false);
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [offen]);
  if (pfad === "/einspielen") return null;
  const objekt = objektAusPfad(pfad);
  const parameter = objekt ? `?objektArt=${objekt.art}&objektId=${objekt.id}` : "";
  return (
    <>
      <button type="button" onClick={() => setOffen(true)} className={WERKZEUG_KNOPF} aria-haspopup="dialog" aria-expanded={offen} data-einspielen-knopf>
        <Upload className="h-4 w-4" aria-hidden />
        {tx.knopf}
      </button>
      {offen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={tx.titel} data-einspielen-leiste data-nicht-drucken>
          <button type="button" className="flex-1 cursor-default bg-slate-900/30" aria-label={tx.schliessen} onClick={() => setOffen(false)} />
          <div className="flex h-full w-full max-w-3xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-semibold">{tx.titel}</h2>
              <div className="flex items-center gap-3">
                <Link href={`/einspielen${parameter}`} className="text-sm text-slate-600 underline hover:text-slate-900" onClick={() => setOffen(false)}>
                  {tx.vollbild}
                </Link>
                <button type="button" onClick={() => setOffen(false)} aria-label={tx.schliessen} className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
            <iframe src={`/einspielen-fenster${parameter}`} title={tx.titel} className="min-h-0 flex-1 border-0" />
          </div>
        </div>
      )}
    </>
  );
}
