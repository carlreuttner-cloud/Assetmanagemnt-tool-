"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { Briefcase, Building2, ChartLine, ChevronRight, FileText, Handshake, House, Landmark, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, Scale, Settings, Sun, Users, Wrench, X, type LucideIcon } from "lucide-react";
import { aktiveEbene, LEISTE_SCHMAL_COOKIE, NAVIGATIONSARTEN, type NavEbenenSchluessel, type Navigationsart } from "@/lib/navigation";
import type { NavEbeneMitText } from "./navigation-kontext";

export type { NavEbeneMitText } from "./navigation-kontext";

const LEISTE_AKTIV = "bg-slate-800 font-medium text-white";
const LEISTE_RUHE = "text-slate-300 hover:bg-slate-800 hover:text-white";
const REITER_AKTIV = "border-akzent font-medium text-akzent";
const REITER_RUHE = "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800";
/** Fokusring in der dunklen Seitenleiste */
const FOKUS_LEISTE = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** Symbol je Ebene (Symbolleiste, Baum und breite Ebenenliste) und je Arbeitsbereich. */
export const EBENEN_SYMBOL: Record<NavEbenenSchluessel, LucideIcon> = {
  ueberblick: LayoutDashboard,
  portfolios: Briefcase,
  gesellschaften: Building2,
  haeuser: House,
  mieter: Users,
  finanzierung: Landmark,
  analyse: ChartLine,
  dokumente: FileText,
  verwaltung: Settings,
  // Arbeitsbereiche
  heute: Sun,
  bestand: Building2,
  betrieb: Wrench,
  finanzen: Landmark,
  entscheidungen: Scale,
  investoren: Handshake,
  daten: Settings,
};

/** Seitenleiste (Reiter): eine Zeile je Ebene, Klick öffnet den ersten Reiter der Ebene. */
export function EbenenNavigation({ ebenen }: { ebenen: NavEbeneMitText[] }) {
  const aktiv = aktiveEbene(ebenen, usePathname())?.ebene.schluessel;
  return (
    <nav className="flex flex-col gap-1" data-navigation="NEU">
      {ebenen.map((e) => {
        const Symbol = EBENEN_SYMBOL[e.schluessel];
        return (
          <Link
            key={e.schluessel}
            href={e.reiter[0].ziele[0].pfad}
            aria-current={aktiv === e.schluessel ? "page" : undefined}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${FOKUS_LEISTE} ${aktiv === e.schluessel ? LEISTE_AKTIV : LEISTE_RUHE}`}
          >
            <Symbol aria-hidden className="h-4 w-4 shrink-0" />
            <span className="truncate">{e.text}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Reiterzeile oben (Reiter): wenige Reiter der aktiven Ebene, darunter die Unterseiten des aktiven Reiters.
 * Unter 768 px scrollen Reiter und Unterseiten waagerecht, statt in mehrere Zeilen umzubrechen.
 */
export function EbenenReiterzeile({ ebenen, unterseitenText }: { ebenen: NavEbeneMitText[]; unterseitenText: string }) {
  const treffer = aktiveEbene(ebenen, usePathname());
  if (!treffer) return null;
  const { ebene, reiter, ziel } = treffer;
  return (
    <div className="mb-6 min-w-0">
      <nav
        className="flex flex-nowrap items-end gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:thin] md:flex-wrap md:overflow-visible"
        aria-label={ebene.text}
        data-ebenen-reiter
      >
        {/* Name der Ebene, damit man ohne breite Seitenleiste sieht, wo man ist */}
        <span className="shrink-0 whitespace-nowrap py-2 pr-3 text-xs font-semibold uppercase tracking-wide text-slate-500" data-ebenen-name>
          {ebene.text}
        </span>
        {ebene.reiter.map((r) => {
          const aktiv = r.schluessel === reiter.schluessel;
          return (
            <Link
              key={r.schluessel}
              href={r.ziele[0].pfad}
              aria-current={aktiv ? (r.ziele.length > 1 ? "true" : "page") : undefined}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${aktiv ? REITER_AKTIV : REITER_RUHE}`}
            >
              {r.text}
            </Link>
          );
        })}
      </nav>
      {reiter.ziele.length > 1 && (
        <nav className="mt-2 flex flex-nowrap gap-1 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0" aria-label={`${reiter.text}: ${unterseitenText}`} data-unterseiten>
          {reiter.ziele.map((z) => {
            const aktiv = z.pfad === ziel.pfad;
            return (
              <Link
                key={z.pfad}
                href={z.pfad}
                aria-current={aktiv ? "page" : undefined}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs ${aktiv ? "bg-knopf font-medium text-knopf-text" : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"}`}
              >
                {z.text}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/** Liest einen gemerkten Wert aus localStorage (ohne Fehler, wenn der Speicher gesperrt ist). */
function lies<T>(schluessel: string, standard: T): T {
  try {
    const roh = window.localStorage.getItem(schluessel);
    return roh ? (JSON.parse(roh) as T) : standard;
  } catch {
    return standard;
  }
}
function schreibe(schluessel: string, wert: unknown) {
  try {
    window.localStorage.setItem(schluessel, JSON.stringify(wert));
  } catch {
    // Speicher gesperrt (privates Fenster): Zustand gilt dann nur bis zum Neuladen
  }
}

type BaumEintrag = { schluessel: string; eltern?: string; ebene: 1 | 2 | 3 };

/**
 * Navigation „Seitenleiste“: aufklappbarer Baum Ebene → Reiter → Unterseiten (`role="tree"`).
 * Die Ebene und der Reiter der aktuellen Seite sind aufgeklappt; ob die übrigen auf- oder zugeklappt sind,
 * merkt sich der Browser je Benutzer. Bedienung mit Pfeiltasten, Pos1/Ende und Enter.
 */
export function NavigationsBaum({ ebenen, speicher, label }: { ebenen: NavEbeneMitText[]; speicher: string; label: string }) {
  const pfad = usePathname();
  const treffer = aktiveEbene(ebenen, pfad);
  const aktivEbene = treffer?.ebene.schluessel;
  const aktivReiter = treffer?.reiter.schluessel;
  const aktivZiel = treffer?.ziel.pfad;
  // Gemerkte Auf-/Zu-Zustände; die aktive Ebene und der aktive Reiter sind nach jeder Navigation offen.
  const [offen, setzeOffen] = useState<Record<string, boolean>>({});
  const [aktivZu, setzeAktivZu] = useState<{ pfad: string; zu: Record<string, boolean> }>({ pfad, zu: {} });
  const [fokus, setzeFokus] = useState<string | null>(null);
  const baum = useRef<HTMLUListElement>(null);

  useEffect(() => {
    // Gemerkten Zustand erst im Browser lesen (der Server kennt localStorage nicht)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setzeOffen(lies<Record<string, boolean>>(speicher, {}));
  }, [speicher]);

  const zuJetzt = aktivZu.pfad === pfad ? aktivZu.zu : {};
  const istAktiv = (k: string) => k === `e:${aktivEbene}` || k === `r:${aktivReiter}`;
  const istOffen = (k: string) => (istAktiv(k) ? !zuJetzt[k] : !!offen[k]);
  const umschalten = (k: string, auf = !istOffen(k)) => {
    if (istAktiv(k)) {
      setzeAktivZu({ pfad, zu: { ...zuJetzt, [k]: !auf } });
      return;
    }
    const neu = { ...offen, [k]: auf };
    setzeOffen(neu);
    schreibe(speicher, neu);
  };

  // Sichtbare Einträge in Reihenfolge (für die Pfeiltasten)
  const eintraege: BaumEintrag[] = [];
  for (const e of ebenen) {
    const ek = `e:${e.schluessel}`;
    eintraege.push({ schluessel: ek, ebene: 1 });
    if (!istOffen(ek)) continue;
    for (const r of e.reiter) {
      const rk = r.ziele.length > 1 ? `r:${r.schluessel}` : `z:${r.ziele[0].pfad}`;
      eintraege.push({ schluessel: rk, eltern: ek, ebene: 2 });
      if (r.ziele.length > 1 && istOffen(rk)) for (const z of r.ziele) eintraege.push({ schluessel: `z:${z.pfad}`, eltern: rk, ebene: 3 });
    }
  }
  const standardFokus = aktivZiel && eintraege.some((x) => x.schluessel === `z:${aktivZiel}`) ? `z:${aktivZiel}` : (eintraege.find((x) => istAktiv(x.schluessel))?.schluessel ?? eintraege[0]?.schluessel);
  const fokusKey = fokus && eintraege.some((x) => x.schluessel === fokus) ? fokus : standardFokus;

  const fokussiere = (k: string | undefined) => {
    if (!k) return;
    setzeFokus(k);
    requestAnimationFrame(() => baum.current?.querySelector<HTMLElement>(`[data-baum="${CSS.escape(k)}"]`)?.focus());
  };

  const taste = (ev: KeyboardEvent<HTMLUListElement>) => {
    const ziel = (ev.target as HTMLElement).closest<HTMLElement>("[data-baum]")?.dataset.baum;
    const i = eintraege.findIndex((x) => x.schluessel === ziel);
    if (i < 0) return;
    const e = eintraege[i];
    const hatKinder = e.schluessel.startsWith("e:") || e.schluessel.startsWith("r:");
    switch (ev.key) {
      case "ArrowDown":
        fokussiere(eintraege[i + 1]?.schluessel);
        break;
      case "ArrowUp":
        fokussiere(eintraege[i - 1]?.schluessel);
        break;
      case "Home":
        fokussiere(eintraege[0]?.schluessel);
        break;
      case "End":
        fokussiere(eintraege.at(-1)?.schluessel);
        break;
      case "ArrowRight":
        if (!hatKinder) return;
        if (!istOffen(e.schluessel)) umschalten(e.schluessel, true);
        else fokussiere(eintraege[i + 1]?.schluessel);
        break;
      case "ArrowLeft":
        if (hatKinder && istOffen(e.schluessel)) umschalten(e.schluessel, false);
        else fokussiere(e.eltern);
        break;
      case "Enter":
      case " ":
        // Ebenen klappen auf und zu; Reiter und Unterseiten sind Links (Enter öffnet sie wie gewohnt)
        if (!e.schluessel.startsWith("e:")) {
          if (ev.key === "Enter") return;
          (ev.target as HTMLElement).click();
          break;
        }
        umschalten(e.schluessel);
        break;
      default:
        return;
    }
    ev.preventDefault();
  };

  const zeile = "flex w-full items-center gap-2 rounded-md text-left text-sm";
  const eintrag = (k: string, inhalt: ReactNode, extra: { href?: string; aktuell?: boolean; aktiv?: boolean; offen?: boolean; ebene: 1 | 2 | 3; klasse: string }) => {
    const gemeinsam = {
      role: "treeitem",
      "data-baum": k,
      "aria-level": extra.ebene,
      "aria-expanded": extra.offen,
      "aria-current": extra.aktuell ? ("page" as const) : undefined,
      tabIndex: k === fokusKey ? 0 : -1,
      onFocus: () => setzeFokus(k),
      className: `${zeile} ${FOKUS_LEISTE} ${extra.klasse} ${extra.aktuell ? LEISTE_AKTIV : extra.aktiv ? "text-white" : LEISTE_RUHE}`,
    };
    return extra.href ? (
      <Link href={extra.href} {...gemeinsam}>
        {inhalt}
      </Link>
    ) : (
      <div {...gemeinsam} onClick={() => umschalten(k)}>
        {inhalt}
      </div>
    );
  };
  const pfeil = (k: string, an: boolean) => (
    <ChevronRight
      aria-hidden
      onClick={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        umschalten(k);
      }}
      className={`ml-auto h-4 w-4 shrink-0 text-leiste-neben transition-transform duration-150 motion-reduce:transition-none ${an ? "rotate-90" : ""}`}
    />
  );

  return (
    <ul ref={baum} role="tree" aria-label={label} onKeyDown={taste} className="flex flex-col gap-0.5" data-navigation="SEITENLEISTE">
      {ebenen.map((e) => {
        const ek = `e:${e.schluessel}`;
        const auf = istOffen(ek);
        const Symbol = EBENEN_SYMBOL[e.schluessel];
        return (
          <li key={e.schluessel} role="none">
            {eintrag(
              ek,
              <>
                <Symbol aria-hidden className="h-4 w-4 shrink-0" />
                <span className="truncate">{e.text}</span>
                {pfeil(ek, auf)}
              </>,
              { ebene: 1, offen: auf, aktiv: e.schluessel === aktivEbene, klasse: "cursor-pointer px-3 py-2 font-medium" },
            )}
            {auf && (
              <ul role="group" className="mb-1 mt-0.5 flex flex-col gap-0.5">
                {e.reiter.map((r) => {
                  const mehrere = r.ziele.length > 1;
                  const rk = mehrere ? `r:${r.schluessel}` : `z:${r.ziele[0].pfad}`;
                  const rAuf = mehrere && istOffen(rk);
                  return (
                    <li key={r.schluessel} role="none">
                      {eintrag(
                        rk,
                        <>
                          <span className="truncate">{r.text}</span>
                          {mehrere && pfeil(rk, rAuf)}
                        </>,
                        {
                          ebene: 2,
                          href: r.ziele[0].pfad,
                          offen: mehrere ? rAuf : undefined,
                          aktuell: !mehrere && r.ziele[0].pfad === aktivZiel,
                          aktiv: r.schluessel === aktivReiter,
                          klasse: "py-1.5 pl-9 pr-3",
                        },
                      )}
                      {rAuf && (
                        <ul role="group" className="mt-0.5 flex flex-col gap-0.5">
                          {r.ziele.map((z) => (
                            <li key={z.pfad} role="none">
                              {eintrag(`z:${z.pfad}`, <span className="truncate">{z.text}</span>, {
                                ebene: 3,
                                href: z.pfad,
                                aktuell: z.pfad === aktivZiel,
                                klasse: "py-1 pl-12 pr-3 text-[13px]",
                              })}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Schmale Symbolleiste (eingeklappte Seitenleiste): ein Symbol je Ebene mit Tooltip. */
export function EbenenSymbole({ ebenen }: { ebenen: NavEbeneMitText[] }) {
  const aktiv = aktiveEbene(ebenen, usePathname())?.ebene.schluessel;
  return (
    <nav className="flex flex-col items-center gap-1" data-navigation="SYMBOLE">
      {ebenen.map((e) => {
        const Symbol = EBENEN_SYMBOL[e.schluessel];
        return (
          <Link
            key={e.schluessel}
            href={e.reiter[0].ziele[0].pfad}
            aria-label={e.text}
            aria-current={aktiv === e.schluessel ? "page" : undefined}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-md ${FOKUS_LEISTE} ${aktiv === e.schluessel ? LEISTE_AKTIV : LEISTE_RUHE}`}
          >
            <Symbol aria-hidden className="h-5 w-5" />
            <Tooltip>{e.text}</Tooltip>
          </Link>
        );
      })}
    </nav>
  );
}

/** Tooltip rechts neben einem Symbol (bei Maus und Tastaturfokus). */
export function Tooltip({ children }: { children: ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
    >
      {children}
    </span>
  );
}

/**
 * Rahmen der Seitenleiste: ab 1024 px fest links (auf eine Symbolleiste einklappbar), darunter eine Schublade
 * mit Menü-Knopf in einer schmalen Kopfzeile. Der Schalter sitzt in der Navigation „Seitenleiste“ als runder
 * Knopf am Rand, in „Reiter“ (`schalterUnten`) ganz unten in der Leiste („Leiste ausklappen/einklappen“).
 */
export function Leiste({
  voll,
  schmal,
  einklappbar,
  schmalStart,
  titel,
  texte,
  cookie = LEISTE_SCHMAL_COOKIE,
  schalterUnten = false,
}: {
  voll: ReactNode;
  schmal?: ReactNode;
  einklappbar: boolean;
  schmalStart: boolean;
  /** Cookie, unter dem die Wahl gemerkt wird (Wert „an“ = schmal) */
  cookie?: string;
  schalterUnten?: boolean;
  titel: ReactNode;
  texte: { einklappen: string; ausklappen: string; menue: string; menueSchliessen: string };
}) {
  const pfad = usePathname();
  const [istSchmal, setzeSchmal] = useState(einklappbar && schmalStart);
  const [offen, setzeOffen] = useState<{ pfad: string } | null>(null);
  // Schublade schließt sich bei jedem Seitenwechsel
  const schubladeOffen = offen?.pfad === pfad;
  const menueKnopf = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!schubladeOffen) return;
    const taste = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setzeOffen(null);
        menueKnopf.current?.focus();
      }
    };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [schubladeOffen]);

  const umschalten = () => {
    const neu = !istSchmal;
    setzeSchmal(neu);
    document.cookie = `${cookie}=${neu ? "an" : "aus"}; path=/; max-age=31536000; samesite=lax`;
  };
  const zeigeSchmal = istSchmal && !schubladeOffen && !!schmal;

  return (
    <>
      {/* Kopfzeile unter 1024 px: Menü-Knopf öffnet die Seitenleiste als Schublade */}
      <div className="sticky top-0 z-30 flex items-center gap-3 bg-leiste px-4 py-2 text-white lg:hidden" data-nicht-drucken data-kopfzeile-mobil data-leiste>
        <button
          ref={menueKnopf}
          type="button"
          onClick={() => setzeOffen({ pfad })}
          aria-expanded={schubladeOffen}
          aria-controls="seitenleiste"
          aria-label={texte.menue}
          className={`-ml-1 rounded-md p-2 hover:bg-slate-800 ${FOKUS_LEISTE}`}
        >
          <Menu aria-hidden className="h-5 w-5" />
        </button>
        <div className="min-w-0 truncate text-sm font-semibold">{titel}</div>
      </div>
      {schubladeOffen && <div className="fixed inset-0 z-40 bg-schleier/50 lg:hidden" aria-hidden onClick={() => setzeOffen(null)} />}
      <aside
        id="seitenleiste"
        data-leiste
        data-schmal={zeigeSchmal ? "an" : "aus"}
        data-nicht-drucken
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-72 max-w-[85vw] shrink-0 flex-col bg-leiste text-white transition-transform duration-200 motion-reduce:transition-none lg:sticky lg:top-0 lg:z-auto lg:max-w-none lg:translate-x-0 ${
          schubladeOffen ? "translate-x-0 shadow-2xl" : "-translate-x-full max-lg:invisible"
        } ${zeigeSchmal ? "lg:w-16" : "lg:w-64"}`}
      >
        {schubladeOffen && (
          <button
            type="button"
            onClick={() => {
              setzeOffen(null);
              menueKnopf.current?.focus();
            }}
            aria-label={texte.menueSchliessen}
            className={`absolute right-2 top-2 z-10 rounded-md p-2 text-slate-300 hover:bg-slate-800 hover:text-white lg:hidden ${FOKUS_LEISTE}`}
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        )}
        {zeigeSchmal ? schmal : voll}
        {einklappbar && schalterUnten && (
          <div className={`hidden shrink-0 border-t border-slate-800 lg:flex ${zeigeSchmal ? "justify-center py-2" : "px-4 py-2"}`}>
            <button
              type="button"
              onClick={umschalten}
              aria-label={istSchmal ? texte.ausklappen : texte.einklappen}
              className={`group relative flex items-center gap-2 rounded-md text-sm ${FOKUS_LEISTE} ${LEISTE_RUHE} ${zeigeSchmal ? "h-10 w-10 justify-center" : "w-full px-3 py-2"}`}
              data-leiste-schalter
            >
              {istSchmal ? <PanelLeftOpen aria-hidden className="h-5 w-5 shrink-0" /> : <PanelLeftClose aria-hidden className="h-4 w-4 shrink-0" />}
              {zeigeSchmal ? <Tooltip>{texte.ausklappen}</Tooltip> : <span className="truncate">{texte.einklappen}</span>}
            </button>
          </div>
        )}
        {einklappbar && !schalterUnten && (
          <button
            type="button"
            onClick={umschalten}
            aria-label={istSchmal ? texte.ausklappen : texte.einklappen}
            aria-pressed={istSchmal}
            className={`group absolute -right-3 top-5 z-10 hidden h-6 w-6 items-center justify-center rounded-full bg-slate-700 text-slate-100 shadow ring-2 ring-white hover:bg-slate-600 lg:flex ${FOKUS_LEISTE}`}
            data-leiste-schalter
          >
            {istSchmal ? <PanelLeftOpen aria-hidden className="h-3.5 w-3.5" /> : <PanelLeftClose aria-hidden className="h-3.5 w-3.5" />}
            <Tooltip>{istSchmal ? texte.ausklappen : texte.einklappen}</Tooltip>
          </button>
        )}
      </aside>
    </>
  );
}

/** Schalter „Navigation: Reiter / Seitenleiste“ unten in der Seitenleiste; wirkt sofort und wird je Benutzer gespeichert. */
export function NavigationSchalter({
  art,
  aktion,
  texte,
}: {
  art: Navigationsart;
  aktion: (art: string) => Promise<void>;
  texte: { schalter: string; hinweis: string } & Record<Navigationsart, string>;
}) {
  const [gezeigt, setzeGezeigt] = useOptimistic(art);
  const [laeuft, starte] = useTransition();
  const waehle = (neu: Navigationsart) => {
    if (neu === gezeigt) return;
    starte(async () => {
      setzeGezeigt(neu);
      await aktion(neu);
    });
  };
  return (
    <div role="radiogroup" aria-label={texte.schalter} title={texte.hinweis} data-navigation-schalter aria-busy={laeuft} className="flex flex-wrap items-center gap-2">
      <span>{texte.schalter}</span>
      <span className="inline-flex rounded-full bg-slate-800 p-0.5">
        {NAVIGATIONSARTEN.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={gezeigt === a}
            onClick={() => waehle(a)}
            className={`rounded-full px-2 py-0.5 ${FOKUS_LEISTE} ${gezeigt === a ? "bg-slate-100 font-medium text-slate-900" : "text-slate-300 hover:text-white"}`}
          >
            {texte[a]}
          </button>
        ))}
      </span>
    </div>
  );
}
