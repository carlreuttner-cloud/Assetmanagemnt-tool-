"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Kleines Ausklappmenü für die Werkzeugleiste (z. B. „Exportieren“, Stichtag). Öffnet unter dem Knopf,
 * schließt mit Esc, Klick daneben, Verlassen per Tab oder nach Wahl eines Eintrags.
 * `rolle="menu"`: Einträge mit `role="menuitem"`, Pfeiltasten wechseln zwischen ihnen.
 * `rolle="dialog"`: freie Inhalte (z. B. Datumsfeld und Links), Tab wie gewohnt.
 */
export function Ausklappmenue({
  knopf,
  titel,
  klasse,
  rolle = "menu",
  rechts = false,
  beimOeffnen,
  children,
  ...rest
}: {
  knopf: ReactNode;
  titel?: string;
  klasse: string;
  rolle?: "menu" | "dialog";
  /** Menü am rechten Rand des Knopfs ausrichten (für Knöpfe am rechten Rand) */
  rechts?: boolean;
  /** Wird beim Öffnen aufgerufen (z. B. um Einträge aus der aktuellen Ansicht zu lesen) */
  beimOeffnen?: () => void;
  children: ReactNode;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const [offen, setOffen] = useState(false);
  const id = useId();
  const rahmen = useRef<HTMLDivElement>(null);
  const knopfRef = useRef<HTMLButtonElement>(null);
  const tafel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!offen) return;
    // Auf schmalen Bildschirmen ins Fenster schieben, wenn der Knopf nicht am Rand steht
    const lage = tafel.current?.getBoundingClientRect();
    if (tafel.current && lage) {
      const breite = document.documentElement.clientWidth;
      const versatz = lage.left < 8 ? 8 - lage.left : lage.right > breite - 8 ? Math.max(breite - 8 - lage.right, 8 - lage.left) : 0;
      if (versatz) tafel.current.style.transform = `translateX(${versatz}px)`;
    }
    // Fokus auf die gewählte Option (radiogroup), sonst auf das erste Element
    const erste =
      tafel.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
      tafel.current?.querySelector<HTMLElement>(rolle === "menu" ? '[role="menuitem"]' : "input, a, button, select");
    erste?.focus();
    const weg = (e: PointerEvent) => {
      if (!rahmen.current?.contains(e.target as Node)) setOffen(false);
    };
    document.addEventListener("pointerdown", weg);
    return () => document.removeEventListener("pointerdown", weg);
  }, [offen, rolle]);

  const taste = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setOffen(false);
      knopfRef.current?.focus();
      return;
    }
    if (rolle !== "menu" || !tafel.current) return;
    const eintraege = [...tafel.current.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const i = eintraege.indexOf(document.activeElement as HTMLElement);
    const ziel =
      e.key === "ArrowDown"
        ? eintraege[(i + 1) % eintraege.length]
        : e.key === "ArrowUp"
          ? eintraege[(i - 1 + eintraege.length) % eintraege.length]
          : e.key === "Home"
            ? eintraege[0]
            : e.key === "End"
              ? eintraege.at(-1)
              : null;
    if (ziel) {
      e.preventDefault();
      ziel.focus();
    }
  };

  return (
    <div
      ref={rahmen}
      className="relative"
      onKeyDown={taste}
      onBlur={(e) => {
        if (offen && !rahmen.current?.contains(e.relatedTarget as Node)) setOffen(false);
      }}
      {...rest}
    >
      <button
        ref={knopfRef}
        type="button"
        className={klasse}
        title={titel}
        aria-haspopup={rolle === "menu" ? "menu" : "dialog"}
        aria-expanded={offen}
        aria-controls={offen ? id : undefined}
        onClick={() => {
          if (!offen) beimOeffnen?.();
          setOffen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (rolle === "menu" && e.key === "ArrowDown" && !offen) {
            e.preventDefault();
            beimOeffnen?.();
            setOffen(true);
          }
        }}
      >
        {knopf}
        <ChevronDown aria-hidden className={`size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${offen ? "rotate-180" : ""}`} />
      </button>
      {offen && (
        <div
          ref={tafel}
          id={id}
          role={rolle}
          aria-label={titel}
          // fokussierbar, damit ein Klick auf freie Fläche im Menü es nicht schließt
          tabIndex={-1}
          className={`outline-none absolute top-full z-40 mt-1 min-w-48 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white p-1 text-sm shadow-lg ${rechts ? "right-0" : "left-0"}`}
          onClick={(e) => {
            // Nach Wahl eines Eintrags schließen (Links, Menüeinträge, Absende-Knöpfe); erst nach dem Klick,
            // damit ein Absende-Knopf beim Abschicken noch im Formular steht
            if ((e.target as HTMLElement).closest('[role="menuitem"], a, button[type="submit"]')) setTimeout(() => setOffen(false), 0);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Klassen für einen Eintrag im Ausklappmenü. */
export const MENUE_EINTRAG =
  "flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none active:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50";
