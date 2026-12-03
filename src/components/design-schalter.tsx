"use client";

import { useOptimistic, useTransition } from "react";
import { SEGMENT_RAHMEN, segmentKlasse } from "@/components/klassen";
import { DESIGNS, designAttribut, type Design } from "@/lib/farben";

/**
 * Schalter „Design: Klassisch / Warm / Modern“ oben rechts. Wirkt sofort (Attribut `data-design` am
 * App-Rahmen) und speichert die Wahl je Benutzer; danach rendert der Server die Seite neu (z. B. die
 * Verlaufslinien im Design „Modern“). Ändert nur das Aussehen, keine Zahlen und keine Inhalte.
 */
export function DesignSchalter({
  design,
  aktion,
  texte,
}: {
  design: Design;
  aktion: (design: string) => Promise<void>;
  texte: { schalter: string; hinweis: string } & Record<Design, string>;
}) {
  const [gezeigt, setzeGezeigt] = useOptimistic(design);
  const [laeuft, starte] = useTransition();
  const waehle = (neu: Design) => {
    if (neu === gezeigt) return;
    document.querySelector("[data-design]")?.setAttribute("data-design", designAttribut(neu));
    starte(async () => {
      setzeGezeigt(neu);
      await aktion(neu);
    });
  };
  return (
    <div role="radiogroup" aria-label={texte.schalter} title={texte.hinweis} data-design-schalter aria-busy={laeuft} className="flex items-center gap-2">
      <span className="hidden text-sm text-slate-500 sm:inline">{texte.schalter}</span>
      <span className={SEGMENT_RAHMEN}>
        {DESIGNS.map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={gezeigt === d}
            data-design-wert={d}
            onClick={() => waehle(d)}
            className={segmentKlasse(gezeigt === d)}
          >
            {texte[d]}
          </button>
        ))}
      </span>
    </div>
  );
}
