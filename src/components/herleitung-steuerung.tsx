"use client";

import { useEffect } from "react";
import { findeHerleitung, ladeHerleitungen, type HerleitungsInhalte } from "@/lib/herleitung-laden";
import { HERLEITUNG_COOKIE, herleitungInhaltKlasse, type HerleitungLage } from "@/lib/herleitung-modus";

/**
 * Design „Modern“: Die Herleitung (ⓘ) öffnet sich als Seitenleiste von rechts (CSS in globals.css).
 * Hier nur die Bedienung dazu: immer nur eine Herleitung offen, Esc und Klick daneben schließen.
 * In den anderen Designs bleibt das Aufklappen wie gehabt (mehrere gleichzeitig möglich).
 */
export function HerleitungSteuerung({ laedt }: { laedt: string }) {
  // Herleitungen, die erst beim Aufklappen geladen werden (alle Designs): einmal je Seitenaufbau holen,
  // danach kommt jede weitere sofort. Die Marke am Platzhalter wechselt mit jedem Aufbau der Seite durch
  // den Server; so wird nach Änderungen neu geladen statt ein alter Stand gezeigt.
  useEffect(() => {
    const geladen = new Map<string, Promise<HerleitungsInhalte>>();
    let laedtNeu = false;
    const fuelle = async (d: HTMLDetailsElement) => {
      const marke = d.getAttribute("data-herleitung-spaeter");
      const inhalt = d.querySelector<HTMLElement>(":scope > [data-herleitung-inhalt]");
      if (!marke || !inhalt || d.dataset.herleitungGefuellt === marke) return;
      // Platzhalter sofort als Kasten zeigen, bis der Inhalt da ist
      inhalt.className = herleitungInhaltKlasse((inhalt.dataset.herleitungLage as HerleitungLage | undefined) ?? "links");
      inhalt.textContent = laedt;
      const adresse = window.location.href;
      const schluessel = `${marke}|${adresse}`;
      let anfrage = geladen.get(schluessel);
      if (!anfrage) {
        geladen.clear();
        geladen.set(schluessel, (anfrage = ladeHerleitungen(adresse)));
      }
      let html: string | null = null;
      try {
        html = findeHerleitung(d, document, await anfrage);
      } catch {
        geladen.delete(schluessel);
      }
      // inzwischen andere Seite oder neuer Stand: nichts einsetzen
      if (!d.isConnected || d.getAttribute("data-herleitung-spaeter") !== marke || window.location.href !== adresse) return;
      if (html === null) {
        if (laedtNeu) return;
        laedtNeu = true;
        // Rückfall: Seite einmal mit allen Herleitungen laden (Cookie gilt nur kurz)
        document.cookie = `${HERLEITUNG_COOKIE}=1; path=/; max-age=20; samesite=lax`;
        window.location.reload();
        return;
      }
      inhalt.innerHTML = html;
      d.dataset.herleitungGefuellt = marke;
    };
    const beimOeffnen = (e: Event) => {
      const d = e.target;
      if (d instanceof HTMLDetailsElement && d.open && d.matches("[data-herleitung-spaeter]")) void fuelle(d);
    };
    document.addEventListener("toggle", beimOeffnen, true);
    return () => document.removeEventListener("toggle", beimOeffnen, true);
  }, [laedt]);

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
