"use client";

import { useEffect, useState } from "react";
import { PRAESENTATION_COOKIE, PRAESENTATION_RAHMEN } from "@/lib/praesentation";

/**
 * Präsentationsmodus: große Darstellung ohne Seitenleiste, Werkzeugleiste und Bearbeiten-Elemente
 * (Regeln in globals.css unter `[data-praesentation="an"]`). Beenden mit dem Knopf oben rechts oder Esc.
 */
export function PraesentationSchalter({ an: anfangs, texte }: { an: boolean; texte: { schalter: string; starten: string; beenden: string } }) {
  const [an, setAn] = useState(anfangs);
  const setze = (neu: boolean) => {
    setAn(neu);
    document.getElementById(PRAESENTATION_RAHMEN)?.setAttribute("data-praesentation", neu ? "an" : "aus");
    document.cookie = `${PRAESENTATION_COOKIE}=${neu ? "an" : "aus"}; path=/; max-age=86400; samesite=lax`;
  };
  useEffect(() => {
    if (!an) return;
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") setze(false);
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [an]);
  return an ? (
    <button type="button" data-praesentation-beenden onClick={() => setze(false)} className="fixed right-4 top-3 z-50 rounded-full bg-slate-900/80 px-3 py-1 text-xs text-white hover:bg-slate-900">
      {texte.beenden}
    </button>
  ) : (
    <button
      type="button"
      data-praesentation-starten
      title={texte.starten}
      onClick={() => setze(true)}
      className="inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
    >
      <span aria-hidden="true">▶</span>
      {texte.schalter}
    </button>
  );
}
