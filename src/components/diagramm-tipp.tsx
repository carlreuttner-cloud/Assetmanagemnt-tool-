"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * Tooltip für Säulen- und Balkendiagramme im gleichen Stil wie beim Liniendiagramm: Elemente mit
 * `data-tip` (Zeilen durch „\n“ getrennt, erste Zeile fett) zeigen ihn bei Maus oder Tastaturfokus.
 */
export function DiagrammTipp({ children }: { children: ReactNode }) {
  const rahmen = useRef<HTMLDivElement>(null);
  const [tipp, setTipp] = useState<{ zeilen: string[]; x: number; y: number; links: boolean } | null>(null);
  const zeigen = (ziel: EventTarget | null) => {
    const el = (ziel as Element | null)?.closest?.("[data-tip]");
    const r = rahmen.current?.getBoundingClientRect();
    if (!el || !r) return setTipp(null);
    const b = el.getBoundingClientRect();
    const x = b.left + b.width / 2 - r.left;
    setTipp({ zeilen: (el.getAttribute("data-tip") ?? "").split("\n"), x, y: Math.max(0, b.top - r.top), links: x > r.width * 0.6 });
  };
  return (
    <div ref={rahmen} className="relative" onPointerOver={(e) => zeigen(e.target)} onPointerLeave={() => setTipp(null)} onFocus={(e) => zeigen(e.target)} onBlur={() => setTipp(null)}>
      {children}
      {tipp && (
        <div
          role="tooltip"
          data-diagramm-tooltip
          className="pointer-events-none absolute z-10 w-max max-w-72 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 shadow-md tabular-nums"
          style={{ left: tipp.x, top: tipp.y, transform: `translate(${tipp.links ? "calc(-100% - 8px)" : "8px"}, -50%)` }}
        >
          {tipp.zeilen.map((z, i) => (
            <div key={i} className={i === 0 ? "font-medium text-slate-900" : undefined}>
              {z}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
