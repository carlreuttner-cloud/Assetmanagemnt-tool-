"use client";

/**
 * „← Zurück zu …“ und Pfad der letzten Stationen, oben auf jeder Seite (unter der Reiterzeile).
 * Ein Verlauf je Browser-Tab (sessionStorage), getrennt je Benutzer und Mandant; nichts davon geht an den Server.
 * Logik in `src/lib/herkunft.ts`.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { fuelle } from "@/i18n/fuelle";
import {
  HERKUNFT_SPEICHER,
  HERKUNFT_SPRUNG,
  istDirektaufruf,
  leseBezug,
  leseVerlauf,
  mitVorauswahl,
  navigiere,
  objektAusPfad,
  sichtbareStationen,
  type ObjektArt,
  type Station,
  type StationZustand,
  type Verlauf,
} from "@/lib/herkunft";

export type HerkunftTexte = {
  /** „Zurück {ziel}“ */
  zurueck: string;
  /** Beschriftung des Pfads für Screenreader */
  pfad: string;
  /** Ziel bei Objekten, z. B. „zu Haus {name}“ */
  zielObjekt: Record<ObjektArt, string>;
  /** Ziel bei Seiten ohne eigenen Eintrag: „zu „{titel}““ */
  zielSeite: string;
  /** feste Ziele für häufige Seiten, z. B. „/mieter“: „zur Mieterliste“ */
  seiten: Record<string, string>;
  /** Objektart im Pfad, z. B. „Haus“ */
  arten: Record<ObjektArt, string>;
};

const INHALT = "#inhalt";
/** Aufklappbare Bereiche des Inhalts (ohne Werkzeugleiste und ohne diese Leiste). */
const DETAILS = "#inhalt details:not([data-werkzeugleiste] *):not([data-herkunft] *)";
const AUFKLAPP = "#inhalt [data-aufklappen][aria-expanded]";

function lesen(schluessel: string): Verlauf | null {
  try {
    return leseVerlauf(window.sessionStorage.getItem(schluessel));
  } catch {
    return null;
  }
}
function schreiben(schluessel: string, v: Verlauf) {
  try {
    window.sessionStorage.setItem(schluessel, JSON.stringify(v));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Herkunft
  }
}

/** Offene Bereiche und Scroll-Position der sichtbaren Seite. */
function aufnehmen(): StationZustand {
  const details = Array.from(document.querySelectorAll<HTMLDetailsElement>(DETAILS)).map((d) => d.open);
  const aufklapp = Array.from(document.querySelectorAll<HTMLElement>(AUFKLAPP)).map((b) => b.getAttribute("aria-expanded") === "true");
  return { scroll: Math.round(window.scrollY), details, aufklapp };
}

/** Zustand wiederherstellen, sobald die Seite so weit aufgebaut ist (mehrere Versuche, höchstens ~2 s). */
function wiederherstellen(z: StationZustand | undefined, fertig: () => void) {
  if (!z) return fertig();
  let bereicheFertig = false;
  let versuche = 0;
  const schritt = () => {
    versuche++;
    if (!bereicheFertig) {
      const details = Array.from(document.querySelectorAll<HTMLDetailsElement>(DETAILS));
      const knoepfe = Array.from(document.querySelectorAll<HTMLElement>(AUFKLAPP));
      const passt = (!z.details || details.length === z.details.length) && (!z.aufklapp || knoepfe.length === z.aufklapp.length);
      if (passt) {
        z.details?.forEach((offen, i) => {
          if (details[i].open !== offen) details[i].open = offen;
        });
        z.aufklapp?.forEach((offen, i) => {
          if ((knoepfe[i].getAttribute("aria-expanded") === "true") !== offen) knoepfe[i].click();
        });
        bereicheFertig = true;
      }
    }
    const ziel = z.scroll ?? 0;
    const erreichbar = document.documentElement.scrollHeight - window.innerHeight >= ziel - 2;
    if (erreichbar) window.scrollTo({ top: ziel });
    if ((bereicheFertig && erreichbar) || versuche >= 12) return fertig();
    setTimeout(schritt, versuche < 4 ? 60 : 200);
  };
  requestAnimationFrame(schritt);
}

function seitentitel(): string | null {
  const h1 = document.querySelector<HTMLElement>(`${INHALT} [data-seitentitel]`) ?? document.querySelector<HTMLElement>(`${INHALT} h1`);
  const text = (h1?.innerText ?? h1?.textContent ?? "").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 90) : null;
}

export function Herkunft({ texte, schluessel: schluesselTeil }: { texte: HerkunftTexte; schluessel: string }) {
  const pfad = usePathname();
  const suche = useSearchParams().toString();
  const router = useRouter();
  const schluessel = `${HERKUNFT_SPEICHER}:${schluesselTeil}`;
  const [verlauf, setVerlauf] = useState<Verlauf | null>(null);
  // Während einer Navigation keine Scroll-Position mehr für die alte Station merken
  const unterwegs = useRef(false);
  const gestartet = useRef(false);

  const merkeZustand = useCallback(() => {
    const v = lesen(schluessel);
    if (!v) return;
    const e = v.eintraege[v.index];
    if (!e || e.pfad !== document.documentElement.dataset.herkunftPfad) return;
    e.zustand = aufnehmen();
    schreiben(schluessel, v);
  }, [schluessel]);

  // Navigation verarbeiten: Station anlegen, aktualisieren oder zurückspringen.
  useEffect(() => {
    if (!gestartet.current) {
      gestartet.current = true;
      const art = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
      let vonLogin = false;
      try {
        vonLogin = !!document.referrer && new URL(document.referrer).pathname.startsWith("/login");
      } catch {}
      if (istDirektaufruf(art, document.referrer, window.location.origin) || vonLogin) {
        try {
          window.sessionStorage.removeItem(schluessel);
        } catch {}
      }
    }
    const url = suche ? `${pfad}?${suche}` : pfad;
    let sprung: number | null = null;
    try {
      const s = window.sessionStorage.getItem(HERKUNFT_SPRUNG);
      window.sessionStorage.removeItem(HERKUNFT_SPRUNG);
      if (s !== null && /^\d+$/.test(s)) sprung = Number(s);
    } catch {}
    const schritt = navigiere(lesen(schluessel), url, sprung);
    const v = schritt.verlauf;
    const aktuell = v.eintraege[v.index];
    document.documentElement.dataset.herkunftPfad = aktuell.pfad;
    // Bezug (z. B. Gesellschaft eines Hauses) für die Vorauswahl auf Folgeseiten
    const bezugText = document.querySelector(`${INHALT} [data-herkunft-bezug]`)?.getAttribute("data-herkunft-bezug");
    if (bezugText) aktuell.bezug = leseBezug(bezugText);
    schreiben(schluessel, v);
    // Der Verlauf liegt im sessionStorage (außerhalb von React) und wird erst nach der Navigation fortgeschrieben.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVerlauf(v);
    // Beim Rücksprung erst nach dem Wiederherstellen wieder Scroll-Positionen merken
    if (schritt.art === "zurueck" || schritt.art === "vor" || schritt.art === "sprung") wiederherstellen(aktuell.zustand, () => (unterwegs.current = false));
    else unterwegs.current = false;

    // Titel und Bezug lesen, sobald die Seite steht (Seiten mit Ladeanzeige brauchen etwas länger)
    let fertig = false;
    const lies = () => {
      const titel = seitentitel();
      if (!titel) return false;
      const neu = lesen(schluessel);
      const e = neu?.eintraege[neu.index];
      if (!neu || !e || e.pfad !== pfad) return true;
      e.titel = titel;
      const b = document.querySelector(`${INHALT} [data-herkunft-bezug]`)?.getAttribute("data-herkunft-bezug");
      if (b) e.bezug = leseBezug(b);
      schreiben(schluessel, neu);
      setVerlauf(neu);
      return true;
    };
    if (lies()) return;
    const inhalt = document.querySelector(INHALT);
    if (!inhalt) return;
    const beobachter = new MutationObserver(() => {
      if (!fertig && lies()) {
        fertig = true;
        beobachter.disconnect();
      }
    });
    beobachter.observe(inhalt, { childList: true, subtree: true, characterData: true });
    const ende = setTimeout(() => beobachter.disconnect(), 5000);
    return () => {
      beobachter.disconnect();
      clearTimeout(ende);
    };
  }, [pfad, suche, schluessel]);

  // Zustand vor dem Verlassen merken; Vorauswahl des Herkunftsobjekts in Links.
  useEffect(() => {
    let zeit: ReturnType<typeof setTimeout> | null = null;
    const beimScrollen = () => {
      if (unterwegs.current || zeit) return;
      zeit = setTimeout(() => {
        zeit = null;
        if (!unterwegs.current && window.location.pathname === document.documentElement.dataset.herkunftPfad) merkeZustand();
      }, 150);
    };
    const beimUmschalten = () => {
      if (!unterwegs.current) merkeZustand();
    };
    const beimKlick = (e: MouseEvent) => {
      // Aufklapp-Knöpfe ändern ihren Zustand erst nach dem Klick
      if (e.target instanceof Element && e.target.closest("[data-aufklappen]")) setTimeout(beimUmschalten, 0);
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const ziel = new URL(a.href, window.location.href);
      if (ziel.origin !== window.location.origin) return;
      if (ziel.pathname === window.location.pathname && ziel.search === window.location.search) return;
      merkeZustand();
      unterwegs.current = true;
      setTimeout(() => (unterwegs.current = false), 3000);
      if (a.closest("[data-herkunft]")) return;
      const bezug = leseBezug(document.querySelector(`${INHALT} [data-herkunft-bezug]`)?.getAttribute("data-herkunft-bezug"));
      const neu = mitVorauswahl(ziel.pathname + ziel.search + ziel.hash, objektAusPfad(window.location.pathname), bezug);
      if (neu) {
        e.preventDefault();
        e.stopPropagation();
        router.push(neu);
      }
    };
    const beimAbschicken = () => {
      merkeZustand();
      unterwegs.current = true;
      setTimeout(() => (unterwegs.current = false), 3000);
    };
    // popstate (Browser-Zurück/Vor): Der Browser setzt die Scroll-Position schon um; der Zustand der alten
    // Station ist durch Scrollen/Aufklappen bereits gemerkt, ab jetzt nichts mehr für sie merken.
    const beimZurueck = () => {
      unterwegs.current = true;
      setTimeout(() => (unterwegs.current = false), 3000);
    };
    window.addEventListener("scroll", beimScrollen, { passive: true });
    document.addEventListener("toggle", beimUmschalten, true);
    window.addEventListener("click", beimKlick, true);
    window.addEventListener("submit", beimAbschicken, true);
    window.addEventListener("popstate", beimZurueck);
    return () => {
      window.removeEventListener("scroll", beimScrollen);
      document.removeEventListener("toggle", beimUmschalten, true);
      window.removeEventListener("click", beimKlick, true);
      window.removeEventListener("submit", beimAbschicken, true);
      window.removeEventListener("popstate", beimZurueck);
      if (zeit) clearTimeout(zeit);
    };
  }, [merkeZustand, router]);

  const stationen = sichtbareStationen(verlauf);
  if (stationen.length < 2) return null;
  const vorige = stationen[stationen.length - 2];

  const name = (s: Station) => {
    const titel = s.titel ?? s.pfad;
    return s.objekt ? `${texte.arten[s.objekt.art]} ${titel}` : titel;
  };
  const ziel = (s: Station) => {
    const titel = s.titel ?? s.pfad;
    if (s.objekt) return fuelle(texte.zielObjekt[s.objekt.art], { name: titel });
    return texte.seiten[s.pfad] ?? fuelle(texte.zielSeite, { titel });
  };
  const springe = (e: ReactMouseEvent<HTMLAnchorElement>, index: number, url: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    try {
      window.sessionStorage.setItem(HERKUNFT_SPRUNG, String(index));
    } catch {}
    router.push(url, { scroll: false });
  };

  return (
    <nav data-herkunft data-nicht-drucken data-design-zusatz aria-label={texte.pfad} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <a
        href={vorige.station.url}
        onClick={(e) => springe(e, vorige.index, vorige.station.url)}
        data-herkunft-zurueck
        className="inline-flex items-center rounded-md bg-white px-3 py-1 font-medium text-slate-700 ring-1 ring-slate-300 ring-inset hover:bg-slate-50"
      >
        ← {fuelle(texte.zurueck, { ziel: ziel(vorige.station) })}
      </a>
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500" data-herkunft-pfad>
        {stationen.map(({ station, index }, k) => {
          const letzte = k === stationen.length - 1;
          return (
            <li key={`${index}-${station.pfad}`} className="flex min-w-0 items-center gap-1.5">
              {k > 0 && <span aria-hidden>›</span>}
              {letzte ? (
                <span aria-current="page" className="max-w-[16rem] truncate font-medium text-slate-700" title={name(station)}>
                  {name(station)}
                </span>
              ) : (
                <a href={station.url} onClick={(e) => springe(e, index, station.url)} className="max-w-[16rem] truncate hover:text-slate-800 hover:underline" title={name(station)}>
                  {name(station)}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
