"use client";

import { useOptimistic, useState, useTransition } from "react";
import { SEGMENT_RAHMEN, segmentKlasse } from "@/components/klassen";
import { DESIGNS, designAttribut, type Design } from "@/lib/farben";
import { DesignVorschau, type DesignVorschauTexte } from "@/components/design-vorschau";

/**
 * Schalter „Design: Klassisch / Modern / Warm“ oben rechts. Wirkt sofort (Attribut `data-design` am
 * App-Rahmen) und speichert die Wahl je Benutzer; danach rendert der Server die Seite neu (z. B. die
 * Verlaufslinien im Design „Modern“). Beim Darüberfahren bzw. Fokus zeigt er eine kleine Vorschau
 * mit Untertitel und Zielgruppe. Ändert nur das Aussehen, keine Zahlen und keine Inhalte.
 */
export function DesignSchalter({
  design,
  aktion,
  texte,
  farbschema,
}: {
  design: Design;
  /** aktuelles Farbschema (Attribut), damit die Vorschau hell bzw. dunkel zeigt */
  farbschema?: string;
  aktion: (design: string) => Promise<void>;
  texte: { schalter: string; hinweis: string; vorschau: Record<Design, DesignVorschauTexte> } & Record<Design, string>;
}) {
  const [gezeigt, setzeGezeigt] = useOptimistic(design);
  const [laeuft, starte] = useTransition();
  const [vorschau, setzeVorschau] = useState<Design | null>(null);
  const waehle = (neu: Design) => {
    if (neu === gezeigt) return;
    document.querySelector("[data-design]")?.setAttribute("data-design", designAttribut(neu));
    starte(async () => {
      setzeGezeigt(neu);
      await aktion(neu);
    });
  };
  return (
    <div
      role="radiogroup"
      aria-label={texte.schalter}
      title={texte.hinweis}
      data-design-schalter
      aria-busy={laeuft}
      className="relative flex items-center gap-2"
      onMouseLeave={() => setzeVorschau(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setzeVorschau(null);
      }}
    >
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
            onMouseEnter={() => setzeVorschau(d)}
            onFocus={() => setzeVorschau(d)}
            className={segmentKlasse(gezeigt === d)}
          >
            {texte[d]}
            <span className="sr-only">, {texte.vorschau[d].untertitel}</span>
          </button>
        ))}
      </span>
      {vorschau && (
        <div className="absolute right-0 top-full z-50 w-72 pt-2" data-design-schalter-vorschau data-nicht-drucken>
          <div className="rounded-lg bg-white p-1.5 shadow-lg ring-1 ring-slate-200">
            <DesignVorschau design={vorschau} texte={texte.vorschau[vorschau]} aktiv={vorschau === gezeigt} kompakt farbschema={farbschema} />
          </div>
        </div>
      )}
    </div>
  );
}
