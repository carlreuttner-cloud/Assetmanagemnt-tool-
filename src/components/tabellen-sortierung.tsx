"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { leseGemerkt, leseZellwert, naechsterZustand, sortiere, sortSchluessel, spaltenArt, type SortZustand, type Zellwert } from "@/lib/sortierung";

/**
 * Rahmen der gemeinsamen Tabelle (`Tabelle` in ui.tsx) mit Sortierung per Klick auf die Spaltenüberschrift.
 * Die Zeilen werden im Browser umgestellt, die Seite selbst bleibt eine Server-Komponente.
 *
 * - Sortierwert einer Zelle: `data-sortwert` (falls gesetzt), sonst der sichtbare Text ohne Herleitung (ⓘ),
 *   Quellenzeile und Hinweismarken. Zahlen und Daten in deutscher Schreibweise werden erkannt.
 * - Nicht sortierbar: Überschriften ohne Text, mit `data-nicht-sortieren` oder über mehrere Spalten;
 *   ganze Tabellen mit `data-nicht-sortieren` oder Zellen über mehrere Zeilen.
 * - Zeilen aus nur einer Zelle über mehrere Spalten (aufgeklappte Details) bleiben bei ihrer Zeile davor.
 * - Die Sortierung wird je Ansicht (Pfad) und Tabelle im Browser gemerkt und bleibt beim Filtern erhalten.
 * - Seitenweise Listen (`server`): Der Klick setzt den URL-Parameter `sortierung`, der Server sortiert über
 *   alle Seiten (src/lib/seiten.ts); gemerkt wird ebenso, beim nächsten Aufruf ohne Parameter wird er gesetzt.
 */
export function TabellenRahmen({ children, hinweis, server }: { children: ReactNode; hinweis: string; server?: { zustand: SortZustand; parameter?: { seite: string; sortierung: string } } }) {
  const rahmen = useRef<HTMLDivElement>(null);
  const pfad = usePathname();
  const router = useRouter();
  const serverModus = !!server;
  const serverZustand = server?.zustand ? `${server.zustand.spalte}-${server.zustand.richtung}` : "";
  const paramSeite = server?.parameter?.seite ?? "seite";
  const paramSortierung = server?.parameter?.sortierung ?? "sortierung";

  useEffect(() => {
    const el = rahmen.current;
    const tabelle = el?.querySelector(":scope > table");
    if (!el || !(tabelle instanceof HTMLTableElement) || tabelle.hasAttribute("data-nicht-sortieren")) return;
    if (tabelle.querySelector(":scope > tbody > tr > td[rowspan]:not([rowspan='1'])")) return;
    const kopf = tabelle.tHead?.rows[tabelle.tHead.rows.length - 1];
    if (!kopf) return;

    // Überschrift → Spaltenindex (über colSpan der vorherigen Überschriften)
    const spalten: Array<{ th: HTMLTableCellElement; index: number }> = [];
    let index = 0;
    for (const th of Array.from(kopf.cells)) {
      const text = th.textContent?.trim() ?? "";
      if (th.colSpan === 1 && text && !th.hasAttribute("data-nicht-sortieren") && !th.querySelector("input,select,button")) spalten.push({ th, index });
      index += th.colSpan;
    }
    if (spalten.length === 0) return;
    const schluessel = sortSchluessel(pfad, Array.from(kopf.cells).map((c) => c.textContent?.trim()).join("|"));

    if (serverModus) return serverSortierung(tabelle, spalten, schluessel, { zustandText: serverZustand, pfad, hinweis, router, paramSeite, paramSortierung });
    let zustand: SortZustand = null;
    try {
      zustand = leseGemerkt(window.localStorage.getItem(schluessel));
    } catch {
      zustand = null;
    }
    let laufend = false;
    let beobachter: MutationObserver | null = null;
    let zaehler = 0;

    const koerper = () => Array.from(tabelle.tBodies);
    /** Zeilengruppen: Hauptzeile mit angehängten Detailzeilen. */
    const gruppen = (tbody: HTMLTableSectionElement) => {
      const liste: HTMLTableRowElement[][] = [];
      for (const tr of Array.from(tbody.rows)) {
        const anhang = tr.hasAttribute("data-sortierung-anhang") || (tr.cells.length === 1 && tr.cells[0].colSpan > 1);
        if (anhang && liste.length > 0) liste[liste.length - 1].push(tr);
        else liste.push([tr]);
      }
      return liste;
    };
    /**
     * Ursprüngliche Reihenfolge: jede Zeile bekommt beim ersten Sehen eine Nummer. React fügt neue Zeilen
     * direkt vor ihrem Nachfolger in der ursprünglichen Reihenfolge ein; sie reihen sich deshalb knapp davor ein.
     */
    const nummeriere = (tbody: HTMLTableSectionElement) => {
      const zeilen = Array.from(tbody.rows);
      const bekannt = zeilen.filter((z) => z.dataset.ursprung).map((z) => Number(z.dataset.ursprung));
      let hoechste = bekannt.length ? Math.max(...bekannt) : -1;
      for (let i = zeilen.length - 1; i >= 0; i--) {
        const tr = zeilen[i];
        if (tr.dataset.ursprung) continue;
        const nach = zeilen.slice(i + 1).find((z) => z.dataset.ursprung);
        if (!nach || bekannt.length === 0) tr.dataset.ursprung = String(bekannt.length === 0 ? i : ++hoechste);
        else tr.dataset.ursprung = String(Number(nach.dataset.ursprung) - 1 / (1000 + ++zaehler));
      }
    };
    const zelle = (tr: HTMLTableRowElement, spalte: number): HTMLTableCellElement | null => {
      let i = 0;
      for (const td of Array.from(tr.cells)) {
        if (i === spalte) return td;
        i += td.colSpan;
        if (i > spalte) return null;
      }
      return null;
    };

    const anwenden = () => {
      laufend = true;
      for (const s of spalten) {
        const aktiv = zustand?.spalte === s.index;
        s.th.setAttribute("aria-sort", aktiv ? (zustand!.richtung === "ab" ? "descending" : "ascending") : "none");
      }
      for (const tbody of koerper()) {
        nummeriere(tbody);
        const g = gruppen(tbody);
        let reihenfolge: number[];
        if (!zustand) {
          reihenfolge = g.map((_, i) => i).sort((a, b) => Number(g[a][0].dataset.ursprung) - Number(g[b][0].dataset.ursprung));
        } else {
          const werte: Zellwert[] = g.map((zeilen) => wertVon(zelle(zeilen[0], zustand!.spalte)));
          // Ausgangsreihenfolge für die stabile Sortierung: ursprüngliche Reihenfolge
          const ursprung = g.map((_, i) => i).sort((a, b) => Number(g[a][0].dataset.ursprung) - Number(g[b][0].dataset.ursprung));
          const art = spaltenArt(werte);
          reihenfolge = sortiere(
            ursprung.map((i) => werte[i]),
            zustand,
            art,
          ).map((i) => ursprung[i]);
        }
        const ist = Array.from(tbody.rows);
        const soll = reihenfolge.flatMap((i) => g[i]);
        if (soll.some((tr, i) => ist[i] !== tr)) for (const tr of soll) tbody.appendChild(tr);
      }
      beobachter?.takeRecords();
      laufend = false;
    };

    const klick = (th: HTMLTableCellElement, spalte: number) => {
      const werte = koerper().flatMap((tb) => gruppen(tb).map((z) => wertVon(zelle(z[0], spalte))));
      zustand = naechsterZustand(zustand, spalte, spaltenArt(werte));
      try {
        if (zustand) window.localStorage.setItem(schluessel, JSON.stringify(zustand));
        else window.localStorage.removeItem(schluessel);
      } catch {
        // Speicher gesperrt: Sortierung gilt nur bis zum Neuladen
      }
      anwenden();
      th.focus();
    };

    const aufraeumen: Array<() => void> = [];
    for (const { th, index: spalte } of spalten) {
      th.setAttribute("data-sortierbar", "");
      th.tabIndex = 0;
      th.title = hinweis;
      const beiKlick = () => klick(th, spalte);
      const beiTaste = (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          klick(th, spalte);
        }
      };
      th.addEventListener("click", beiKlick);
      th.addEventListener("keydown", beiTaste);
      aufraeumen.push(() => {
        th.removeEventListener("click", beiKlick);
        th.removeEventListener("keydown", beiTaste);
        th.removeAttribute("data-sortierbar");
        th.removeAttribute("aria-sort");
      });
    }

    // Neue oder geänderte Zeilen (Filter, Speichern, Neuladen der Server-Komponente): Sortierung erneut anwenden.
    const b = new MutationObserver(() => {
      if (!laufend) anwenden();
    });
    beobachter = b;
    for (const tbody of koerper()) b.observe(tbody, { childList: true });
    anwenden();
    return () => {
      b.disconnect();
      for (const a of aufraeumen) a();
    };
  }, [pfad, hinweis, serverModus, serverZustand, router, paramSeite, paramSortierung]);

  return (
    <div ref={rahmen} className="relative overflow-x-auto" data-tabelle-rahmen>
      {children}
    </div>
  );
}

/** Seitenweise Liste: Spaltenklick setzt `sortierung` in der URL, der Server sortiert. */
function serverSortierung(
  tabelle: HTMLTableElement,
  spalten: Array<{ th: HTMLTableCellElement; index: number }>,
  schluessel: string,
  {
    zustandText,
    pfad,
    hinweis,
    router,
    paramSeite,
    paramSortierung,
  }: { zustandText: string; pfad: string; hinweis: string; router: ReturnType<typeof useRouter>; paramSeite: string; paramSortierung: string },
) {
  const zustand = leseSortierungText(zustandText);
  const url = (z: SortZustand) => {
    const p = new URLSearchParams(window.location.search);
    p.delete(paramSeite);
    if (z) p.set(paramSortierung, `${z.spalte}-${z.richtung}`);
    else p.delete(paramSortierung);
    const text = p.toString();
    return text ? `${pfad}?${text}` : pfad;
  };
  // Gemerkte Sortierung beim Aufruf ohne Parameter übernehmen
  if (!new URLSearchParams(window.location.search).has(paramSortierung)) {
    let gemerkt: SortZustand = null;
    try {
      gemerkt = leseGemerkt(window.localStorage.getItem(schluessel));
    } catch {
      gemerkt = null;
    }
    if (gemerkt && spalten.some((s) => s.index === gemerkt.spalte)) {
      router.replace(url(gemerkt), { scroll: false });
      return;
    }
  }
  const aufraeumen: Array<() => void> = [];
  for (const { th, index: spalte } of spalten) {
    th.setAttribute("data-sortierbar", "");
    th.setAttribute("aria-sort", zustand?.spalte === spalte ? (zustand.richtung === "ab" ? "descending" : "ascending") : "none");
    th.tabIndex = 0;
    th.title = hinweis;
    const klick = () => {
      const werte = Array.from(tabelle.tBodies).flatMap((tb) => Array.from(tb.rows).map((tr) => wertVon(zelleVon(tr, spalte))));
      const neu = naechsterZustand(zustand, spalte, spaltenArt(werte));
      try {
        if (neu) window.localStorage.setItem(schluessel, JSON.stringify(neu));
        else window.localStorage.removeItem(schluessel);
      } catch {
        // Speicher gesperrt: Sortierung gilt nur über die URL
      }
      router.push(url(neu), { scroll: false });
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        klick();
      }
    };
    th.addEventListener("click", klick);
    th.addEventListener("keydown", taste);
    aufraeumen.push(() => {
      th.removeEventListener("click", klick);
      th.removeEventListener("keydown", taste);
      th.removeAttribute("data-sortierbar");
      th.removeAttribute("aria-sort");
    });
  }
  return () => {
    for (const a of aufraeumen) a();
  };
}

/** Zelle einer Zeile in der Spalte (über colSpan gezählt). */
function zelleVon(tr: HTMLTableRowElement, spalte: number): HTMLTableCellElement | null {
  let i = 0;
  for (const td of Array.from(tr.cells)) {
    if (i === spalte) return td;
    i += td.colSpan;
    if (i > spalte) return null;
  }
  return null;
}

function leseSortierungText(text: string): SortZustand {
  const m = /^(\d{1,2})-(ab|auf)$/.exec(text);
  return m ? { spalte: Number(m[1]), richtung: m[2] as "ab" | "auf" } : null;
}

/** Sichtbarer Text einer Zelle ohne Herleitung, Quellenzeile, Hinweise und Bildschirmleser-Texte. */
function sichtbarerText(knoten: Node): string {
  if (knoten.nodeType === Node.TEXT_NODE) return knoten.textContent ?? "";
  if (!(knoten instanceof Element)) return "";
  if (knoten.matches(".sr-only, .info-symbol, .quellen-info, [data-sortierung-ignorieren], button, input, select, script, style")) return "";
  if (knoten.tagName === "DETAILS") {
    const s = knoten.querySelector(":scope > summary");
    return s ? sichtbarerText(s) : "";
  }
  if (knoten.hasAttribute("data-teile")) {
    const erster = knoten.querySelector("[data-teil]");
    return erster ? sichtbarerText(erster) : "";
  }
  let text = "";
  for (const kind of Array.from(knoten.childNodes)) {
    const teil = sichtbarerText(kind);
    if (teil) text += (text && kind instanceof Element && getComputedStyle(kind).display === "block" ? " " : "") + teil;
  }
  return text;
}

function wertVon(td: HTMLTableCellElement | null): Zellwert {
  if (!td) return { art: "unbekannt" };
  const mitWert = td.hasAttribute("data-sortwert") ? td : td.querySelector<HTMLElement>("[data-sortwert]");
  if (mitWert) return leseZellwert("", { sortwert: mitWert.getAttribute("data-sortwert") });
  const text = sichtbarerText(td);
  const unbekannt = !!td.querySelector("[data-unbekannt]") && !text.replace(/unbekannt/i, "").trim();
  return leseZellwert(text, { unbekannt });
}
