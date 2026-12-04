"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { aktiveEbene } from "@/lib/navigation";
import { objektReiter, objektZuOrt, type ObjektArt } from "@/lib/objekt-drehscheiben";
import type { LesezeichenEintrag } from "@/lib/lesezeichen";
import { useLesezeichen } from "./lesezeichen";
import { useNavigation, type NavEbeneMitText, type ObjektReiterDaten } from "./navigation-kontext";
import { EBENEN_SYMBOL } from "./seitenleiste";

const LEISTE_AKTIV = "bg-slate-800 font-medium text-white";
const LEISTE_RUHE = "text-slate-300 hover:bg-slate-800 hover:text-white";
const FOKUS_LEISTE = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";
const UEBERSCHRIFT = "px-3 text-[11px] font-semibold uppercase tracking-wide text-leiste-neben";

/** Anker der aktuellen Adresse (#einheiten …); Next.js meldet ihn nicht, deshalb hier gemerkt. */
function useAnker(): [string, (href: string) => void] {
  const pfad = usePathname();
  const [anker, setzeAnker] = useState("");
  useEffect(() => {
    const lies = () => setzeAnker(window.location.hash.slice(1));
    lies();
    window.addEventListener("hashchange", lies);
    return () => window.removeEventListener("hashchange", lies);
  }, [pfad]);
  return [anker, (href: string) => setzeAnker(href.split("#")[1] ?? "")];
}

/**
 * Navigation „Arbeitsbereiche“: die Bereiche mit Symbol und Namen; nur der aktive Bereich ist aufgeklappt
 * (Akkordeon) und zeigt seine Reiter, beim aktiven Sammelreiter auch dessen Seiten. Klick auf einen anderen
 * Bereich öffnet dessen erste Seite.
 */
export function ArbeitsbereicheNavigation({ ebenen, label }: { ebenen: NavEbeneMitText[]; label: string }) {
  const pfad = usePathname();
  const treffer = aktiveEbene(ebenen, pfad);
  const aktuell = (href: string) => (treffer?.ziel.pfad === href && pfad === href ? ("page" as const) : undefined);
  const nav = useRef<HTMLElement>(null);
  // Die aktuelle Seite in der Leiste sichtbar halten (die Mitte der Leiste scrollt für sich)
  useEffect(() => {
    nav.current?.querySelector("[aria-current]:not([data-bereich] > a)")?.scrollIntoView({ block: "nearest" });
  }, [pfad]);
  return (
    <nav ref={nav} aria-label={label} data-navigation="ARBEITSBEREICHE">
      <ul className="flex flex-col gap-0.5">
        {ebenen.map((e) => {
          const Symbol = EBENEN_SYMBOL[e.schluessel];
          const offen = treffer?.ebene.schluessel === e.schluessel;
          const ziel = e.reiter[0].ziele[0].pfad;
          return (
            <li key={e.schluessel} data-bereich={e.schluessel}>
              <Link
                href={ziel}
                title={e.frage}
                aria-current={offen ? (aktuell(ziel) ?? "true") : undefined}
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${FOKUS_LEISTE} ${offen ? LEISTE_AKTIV : LEISTE_RUHE}`}
              >
                <Symbol aria-hidden className="h-4 w-4 shrink-0" />
                {/* Namen dürfen umbrechen (z. B. „Finanzierung und Liquidität“), statt abgeschnitten zu werden */}
                <span className="min-w-0 flex-1 leading-snug">{e.text}</span>
                <ChevronRight aria-hidden className={`h-4 w-4 shrink-0 text-leiste-neben transition-transform duration-150 motion-reduce:transition-none ${offen ? "rotate-90" : ""}`} />
              </Link>
              {offen && treffer && (
                <>
                  {e.frage && <p className="px-3 pb-1 pl-9 pt-1 text-[11px] text-leiste-neben" data-bereich-frage>{e.frage}</p>}
                  <ul className="mb-2 mt-0.5 flex flex-col gap-0.5">
                    {e.reiter.map((r) => {
                      const aktiv = treffer.reiter.schluessel === r.schluessel;
                      const mehrere = r.ziele.length > 1;
                      return (
                        <li key={r.schluessel}>
                          <Link
                            href={r.ziele[0].pfad}
                            aria-current={aktiv ? (mehrere ? "true" : (aktuell(r.ziele[0].pfad) ?? "true")) : undefined}
                            className={`block truncate rounded-md py-1.5 pl-9 pr-3 text-sm ${FOKUS_LEISTE} ${aktiv && !mehrere ? LEISTE_AKTIV : aktiv ? "font-medium text-white hover:bg-slate-800" : LEISTE_RUHE}`}
                          >
                            {r.text}
                          </Link>
                          {aktiv && mehrere && (
                            <ul className="mt-0.5 flex flex-col gap-0.5">
                              {r.ziele.map((z) => (
                                <li key={z.pfad}>
                                  <Link
                                    href={z.pfad}
                                    aria-current={treffer.ziel.pfad === z.pfad ? (aktuell(z.pfad) ?? "true") : undefined}
                                    className={`block truncate rounded-md py-1 pl-12 pr-3 text-[13px] ${FOKUS_LEISTE} ${treffer.ziel.pfad === z.pfad ? LEISTE_AKTIV : LEISTE_RUHE}`}
                                  >
                                    {z.text}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const ART_AUS_PFAD = (pfad: string): ObjektArt | null =>
  /^\/gesellschaften\/kredite\/[^/]+$/.test(pfad) ? "kredit" : /^\/gesellschaften\/[^/]+$/.test(pfad) ? "gesellschaft" : /^\/haeuser\/[^/]+$/.test(pfad) ? "haus" : null;

/**
 * „Im Blick“ oben in der Leiste: das zuletzt geöffnete Haus oder die zuletzt geöffnete Gesellschaft mit den
 * Objektreitern als kurze Liste, darunter bis zu fünf Favoriten. Leer mit einem kurzen Hinweis.
 */
export function ImBlick({ texte }: { texte: { imBlick: string; leer: string; favoriten: string } }) {
  const nav = useNavigation();
  const pfad = usePathname();
  const daten = useLesezeichen();
  const [anker, merkeAnker] = useAnker();
  if (!daten || !nav?.objekte) return null;
  const objekte = nav.objekte;
  const zuletzt = daten.zuletzt.find((e) => e.art === "haus" || e.art === "gesellschaft");
  const favoriten = daten.favoriten.filter((f) => f.pfad !== zuletzt?.pfad).slice(0, 5);
  const ort = objektZuOrt(pfad, null, anker);

  const eintrag = (e: LesezeichenEintrag, stern: boolean) => (
    <Link
      href={e.pfad}
      title={e.titel}
      aria-current={e.pfad === pfad ? "page" : undefined}
      className={`block truncate rounded-md px-3 py-1.5 text-sm ${FOKUS_LEISTE} ${e.pfad === pfad ? LEISTE_AKTIV : LEISTE_RUHE}`}
    >
      {stern && (
        <span aria-hidden className="mr-1 text-amber-400">
          ★
        </span>
      )}
      {e.titel}
    </Link>
  );

  let blick: ReactNode = null;
  if (zuletzt) {
    const art = ART_AUS_PFAD(zuletzt.pfad);
    const id = zuletzt.pfad.split("/").at(-1)!;
    const reiter = art ? objektReiter(art, id, objekte.erlaubt[art]) : [];
    const hier = ort && art && ort.art === art && ort.id === id ? ort.aktiv : null;
    blick = (
      <div data-im-blick-objekt>
        <Link
          href={zuletzt.pfad}
          title={zuletzt.titel}
          className={`block truncate rounded-md px-3 py-1.5 text-sm font-medium text-white ${FOKUS_LEISTE} hover:bg-slate-800`}
        >
          {zuletzt.titel}
        </Link>
        {reiter.length > 1 && (
          // kurze Liste: die Objektreiter als kleine, umbrechende Pillen
          <ul aria-label={art ? objekte.label[art] : undefined} className="mt-1 flex flex-wrap gap-1 px-3">
            {reiter.map((r) => (
              <li key={r.schluessel}>
                <Link
                  href={r.href}
                  onClick={() => merkeAnker(r.href)}
                  aria-current={hier === r.schluessel ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ring-slate-700 ${FOKUS_LEISTE} ${hier === r.schluessel ? "bg-slate-100 font-medium text-slate-900 ring-slate-100" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}
                >
                  {objekte.texte[r.schluessel]}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <section aria-label={texte.imBlick} className="mb-5 space-y-1" data-im-blick>
      <h2 className={UEBERSCHRIFT}>{texte.imBlick}</h2>
      {!zuletzt && favoriten.length === 0 && <p className="px-3 text-xs text-leiste-neben">{texte.leer}</p>}
      {blick}
      {favoriten.length > 0 && (
        <>
          <h3 className={`${UEBERSCHRIFT} pt-2`}>{texte.favoriten}</h3>
          <ul className="flex flex-col gap-0.5" data-im-blick-favoriten>
            {favoriten.map((f) => (
              <li key={f.pfad}>{eintrag(f, true)}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ObjektReiterInhalt({ objekte }: { objekte: ObjektReiterDaten }) {
  const pfad = usePathname();
  const such = useSearchParams();
  const [anker, merkeAnker] = useAnker();
  const ort = objektZuOrt(pfad, such, anker);
  if (!ort) return null;
  const reiter = objektReiter(ort.art, ort.id, objekte.erlaubt[ort.art]);
  if (reiter.length < 2) return null;
  return (
    <nav aria-label={objekte.label[ort.art]} className="mt-4 flex flex-nowrap gap-1 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0" data-objekt-reiter={ort.art} data-nicht-drucken>
      {reiter.map((r) => {
        const aktiv = r.schluessel === ort.aktiv;
        return (
          <Link
            key={r.schluessel}
            href={r.href}
            onClick={() => merkeAnker(r.href)}
            aria-current={aktiv ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs ${aktiv ? "bg-knopf font-medium text-knopf-text" : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"}`}
          >
            {objekte.texte[r.schluessel]}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Objektreiterzeile unter dem Seitentitel (nur in „Arbeitsbereiche“): auf Detailseiten von Haus, Gesellschaft
 * und Kredit und auf den Seiten, zu denen ihre Reiter führen. Beschreibung in `src/lib/objekt-drehscheiben.ts`.
 */
export function ObjektReiterzeile() {
  const nav = useNavigation();
  if (nav?.art !== "ARBEITSBEREICHE" || !nav.objekte) return null;
  return <ObjektReiterInhalt objekte={nav.objekte} />;
}
