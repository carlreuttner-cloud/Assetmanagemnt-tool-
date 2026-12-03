"use client";

import { useEffect } from "react";

/**
 * Design „Modern“: Die Herleitung (ⓘ) öffnet sich als Seitenleiste von rechts (CSS in globals.css).
 * Hier nur die Bedienung dazu: immer nur eine Herleitung offen, Esc und Klick daneben schließen.
 * In den anderen Designs bleibt das Aufklappen wie gehabt (mehrere gleichzeitig möglich).
 */
export function HerleitungSteuerung() {
  useEffect(() => {
    const modern = () => document.querySelector("[data-design]")?.getAttribute("data-design") === "modern" && window.matchMedia("(min-width: 640px)").matches;
    const offene = () => Array.from(document.querySelectorAll<HTMLDetailsElement>("details[data-herleitung][open]"));
    const beimOeffnen = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!modern() || !(d instanceof HTMLDetailsElement) || !d.matches("[data-herleitung]") || !d.open) return;
      for (const x of offene()) if (x !== d && !x.contains(d)) x.open = false;
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !modern()) return;
      const offen = offene();
      if (offen.length === 0) return;
      for (const x of offen) x.open = false;
      offen[0].querySelector("summary")?.focus();
    };
    const klick = (e: MouseEvent) => {
      if (!modern()) return;
      const ziel = e.target as Element | null;
      for (const x of offene()) if (!ziel || !x.contains(ziel)) x.open = false;
    };
    document.addEventListener("toggle", beimOeffnen, true);
    document.addEventListener("keydown", taste);
    document.addEventListener("click", klick);
    return () => {
      document.removeEventListener("toggle", beimOeffnen, true);
      document.removeEventListener("keydown", taste);
      document.removeEventListener("click", klick);
    };
  }, []);
  return null;
}
