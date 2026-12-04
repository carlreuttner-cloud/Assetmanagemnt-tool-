"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Clock, Star, UserRound, type LucideIcon } from "lucide-react";
import { flyoutEintraege, flyoutIndex, flyoutSchritt, offenesFlyout, type FlyoutEreignis, type FlyoutZustand } from "@/lib/flyout";
import { aktiveEbene } from "@/lib/navigation";
import { PRAESENTATION_RAHMEN } from "@/lib/praesentation";
import { useLesezeichen } from "./lesezeichen";
import { EBENEN_SYMBOL, Tooltip, type NavEbeneMitText } from "./seitenleiste";

/** Fokusring in der dunklen Leiste und im Menü (gleiche Fläche) */
const FOKUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";
const AKTIV = "bg-slate-800 font-medium text-white";
const RUHE = "text-slate-300 hover:bg-slate-800 hover:text-white";
/** Was im Konto-Menü den Fokus nehmen kann (versteckte Formularfelder nicht) */
const FOKUSSIERBAR = 'a[href], button, select, input:not([type="hidden"])';

export type SymbolleisteTexte = {
  /** Name der Navigation (aria-label) */
  symbolleiste: string;
  favoriten: string;
  zuletzt: string;
  keineFavoriten: string;
  keineZuletzt: string;
  konto: string;
};

/**
 * Navigation „Reiter“ ab 1024 px: schmale Symbolleiste mit einem Symbol je Ebene. Ein Klick klappt rechts
 * daneben ein Menü mit den Reitern der Ebene und ihren Unterseiten auf; nach der Auswahl, mit Esc, bei Klick
 * daneben, beim erneuten Klick auf das Symbol oder beim Öffnen eines anderen schließt es sich. Unten: Suche,
 * Favoriten, „zuletzt angesehen“ und das Konto-Menü (Name, Navigation, Abmelden).
 */
export function EbenenSymbolleiste({
  ebenen,
  marke,
  suche,
  konto,
  merkliste,
  texte,
}: {
  ebenen: NavEbeneMitText[];
  /** Logo (Adresse) oder Monogramm des Mandanten; `titel` für Tooltip und Screenreader */
  marke: { logo?: string; monogramm: string; titel: string };
  suche: ReactNode;
  konto: ReactNode;
  merkliste: boolean;
  texte: SymbolleisteTexte;
}) {
  const pfad = usePathname();
  const [zustand, setzeZustand] = useState<FlyoutZustand>(null);
  const offen = offenesFlyout(zustand, pfad);
  const knoepfe = useRef(new Map<string, HTMLButtonElement>());
  const leiste = useRef<HTMLDivElement>(null);
  const basisId = useId();
  const menueId = (id: string) => `${basisId}-${id.replace(/[^a-z0-9-]/gi, "")}`;
  const aktiv = aktiveEbene(ebenen, pfad)?.ebene.schluessel;
  const lesezeichen = useLesezeichen();

  const schritt = (e: FlyoutEreignis) => setzeZustand((z) => flyoutSchritt(z, e));
  const schliessen = (fokusZurueck: boolean) => {
    const id = offen;
    schritt({ art: "esc" });
    if (fokusZurueck && id) knoepfe.current.get(id)?.focus();
  };

  // Klick außerhalb von Menü und Symbolen schließt (Symbole schalten selbst um)
  useEffect(() => {
    if (!offen) return;
    const weg = (e: PointerEvent) => {
      const ziel = e.target as Element | null;
      if (ziel?.closest?.("[data-flyout], [data-symbol-knopf]")) return;
      schritt({ art: "aussen" });
    };
    document.addEventListener("pointerdown", weg);
    return () => document.removeEventListener("pointerdown", weg);
  }, [offen]);

  const knopf = (id: string, Symbol: LucideIcon, text: string, extra: { aktuell?: boolean; rolle?: "menu" | "dialog" } = {}) => (
    <button
      key={id}
      ref={(el) => {
        if (el) knoepfe.current.set(id, el);
        else knoepfe.current.delete(id);
      }}
      type="button"
      data-symbol-knopf={id}
      aria-label={text}
      aria-haspopup={extra.rolle ?? "menu"}
      aria-expanded={offen === id}
      aria-controls={offen === id ? menueId(id) : undefined}
      aria-current={extra.aktuell ? "true" : undefined}
      onClick={() => schritt({ art: "umschalten", id, pfad })}
      className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${FOKUS} ${extra.aktuell || offen === id ? AKTIV : RUHE}`}
    >
      {extra.aktuell && <span aria-hidden className="absolute inset-y-1.5 -left-3 w-1 rounded-r bg-teal-200" data-akzentstrich />}
      <Symbol aria-hidden className="h-5 w-5" />
      {offen !== id && <Tooltip>{text}</Tooltip>}
    </button>
  );

  const ebeneOffen = offen?.startsWith("e:") ? ebenen.find((e) => `e:${e.schluessel}` === offen) : undefined;
  const auswahl = () => schritt({ art: "auswahl" });

  let inhalt: ReactNode = null;
  let titel = "";
  if (ebeneOffen) {
    titel = ebeneOffen.text;
    const texteJe = new Map<string, string>();
    for (const r of ebeneOffen.reiter) {
      texteJe.set(`r:${r.schluessel}`, r.text);
      for (const z of r.ziele) texteJe.set(`z:${z.pfad}`, z.text);
    }
    inhalt = flyoutEintraege(ebenen, ebeneOffen.schluessel, pfad).map((e) => (
      <Link
        key={e.schluessel}
        href={e.pfad}
        role="menuitem"
        data-flyout-eintrag={e.art}
        aria-current={e.aktuell ? "page" : undefined}
        onClick={auswahl}
        className={
          e.art === "ebene"
            ? `mb-1 block rounded-md px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide ${FOKUS} ${e.aufDemWeg ? "text-white" : "text-leiste-neben hover:text-white"}`
            : e.art === "reiter"
              ? `block truncate rounded-md px-3 py-1.5 text-sm ${FOKUS} ${e.aktuell ? AKTIV : e.aufDemWeg ? "font-medium text-white hover:bg-slate-800" : RUHE}`
              : `block truncate rounded-md py-1 pl-7 pr-3 text-[13px] ${FOKUS} ${e.aktuell ? AKTIV : RUHE}`
        }
      >
        {e.art === "ebene" ? ebeneOffen.text : texteJe.get(e.schluessel)}
      </Link>
    ));
  } else if (offen === "favoriten" || offen === "zuletzt") {
    titel = offen === "favoriten" ? texte.favoriten : texte.zuletzt;
    const liste = (offen === "favoriten" ? lesezeichen?.favoriten : lesezeichen?.zuletzt) ?? [];
    inhalt =
      liste.length === 0 ? (
        <p className="px-3 py-1 text-xs text-leiste-neben">{offen === "favoriten" ? texte.keineFavoriten : texte.keineZuletzt}</p>
      ) : (
        liste.map((e) => (
          <Link
            key={e.pfad}
            href={e.pfad}
            role="menuitem"
            title={e.titel}
            aria-current={e.pfad === pfad ? "page" : undefined}
            onClick={auswahl}
            className={`block truncate rounded-md px-3 py-1.5 text-sm ${FOKUS} ${e.pfad === pfad ? AKTIV : RUHE}`}
          >
            {offen === "favoriten" && (
              <span aria-hidden className="mr-1.5 text-amber-400">
                ★
              </span>
            )}
            {e.titel}
          </Link>
        ))
      );
  } else if (offen === "konto") {
    titel = texte.konto;
    inhalt = konto;
  }

  return (
    <div ref={leiste} className="flex min-h-0 flex-1 flex-col items-center gap-3 pb-2 pt-4" data-navigation="SYMBOLLEISTE">
      <div role="img" aria-label={marke.titel} className="group relative flex h-10 w-10 shrink-0 items-center justify-center" data-leiste-marke>
        {marke.logo ? (
          <span className="flex h-10 w-10 items-center justify-center rounded bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={marke.logo} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-800 text-xs font-semibold tracking-wide text-white">
            {marke.monogramm}
          </span>
        )}
        <Tooltip>{marke.titel}</Tooltip>
      </div>
      {/* ohne overflow, damit die Tooltips rechts neben den Symbolen nicht abgeschnitten werden */}
      <nav aria-label={texte.symbolleiste} className="flex flex-col items-center gap-1 px-3">
        {ebenen.map((e) => knopf(`e:${e.schluessel}`, EBENEN_SYMBOL[e.schluessel], e.text, { aktuell: aktiv === e.schluessel }))}
      </nav>
      <div className="mt-auto flex flex-col items-center gap-1 px-3">
        {suche}
        {merkliste && knopf("favoriten", Star, texte.favoriten)}
        {merkliste && knopf("zuletzt", Clock, texte.zuletzt)}
        {knopf("konto", UserRound, texte.konto, { rolle: "dialog" })}
      </div>
      {offen && (
        <Flyout
          key={offen}
          id={menueId(offen)}
          rolle={offen === "konto" ? "dialog" : "menu"}
          titel={titel}
          knopfId={offen}
          leiste={leiste}
          schliessen={schliessen}
        >
          {inhalt}
        </Flyout>
      )}
    </div>
  );
}

/**
 * Aufklapp-Menü rechts neben einem Symbol; liegt über dem Inhalt (Portal in den Rahmen mit `data-design`,
 * damit Farben und Schrift des Designs gelten). `menu`: Pfeiltasten, Pos1/Ende; `dialog`: freie Inhalte.
 */
function Flyout({
  id,
  rolle,
  titel,
  knopfId,
  leiste,
  schliessen,
  children,
}: {
  id: string;
  rolle: "menu" | "dialog";
  titel: string;
  knopfId: string;
  leiste: RefObject<HTMLDivElement | null>;
  schliessen: (fokusZurueck: boolean) => void;
  children: ReactNode;
}) {
  const tafel = useRef<HTMLDivElement>(null);
  const [lage, setzeLage] = useState<{ top: number; left: number } | null>(null);
  // Das Menü erscheint nur nach einem Klick, also nie beim Rendern auf dem Server
  const ziel = typeof document === "undefined" ? null : (document.getElementById(PRAESENTATION_RAHMEN) ?? document.body);

  // Lage neben dem Symbol, so weit nach oben verschoben, dass das Menü ganz ins Fenster passt
  useLayoutEffect(() => {
    const rechnen = () => {
      const knopf = document.querySelector(`[data-symbol-knopf="${CSS.escape(knopfId)}"]`);
      if (!knopf || !tafel.current) return;
      const k = knopf.getBoundingClientRect();
      const rechts = (leiste.current?.getBoundingClientRect().right ?? k.right) + 6;
      const hoehe = tafel.current.offsetHeight;
      setzeLage({ top: Math.max(8, Math.min(k.top - 4, window.innerHeight - hoehe - 8)), left: rechts });
    };
    rechnen();
    window.addEventListener("resize", rechnen);
    return () => window.removeEventListener("resize", rechnen);
  }, [knopfId, leiste]);

  // Sobald das Menü sichtbar liegt, den aktuellen (sonst den ersten) Eintrag fokussieren (unsichtbare Elemente nehmen keinen Fokus)
  const liegt = lage !== null;
  useEffect(() => {
    const t = tafel.current;
    if (!t || !liegt) return;
    const erster =
      rolle === "menu"
        ? (t.querySelector<HTMLElement>('[role="menuitem"][aria-current="page"]') ?? t.querySelector<HTMLElement>('[role="menuitem"]'))
        : t.querySelector<HTMLElement>(FOKUSSIERBAR);
    erster?.focus({ preventScroll: true });
  }, [rolle, liegt]);

  const taste = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      schliessen(true);
      return;
    }
    if (e.key === "Tab") {
      // Tab verlässt das Menü: zurück auf das Symbol, von dort geht es mit Tab normal weiter
      const fokussierbar = [...(tafel.current?.querySelectorAll<HTMLElement>(FOKUSSIERBAR) ?? [])].filter((x) => !x.hasAttribute("disabled"));
      const i = fokussierbar.indexOf(document.activeElement as HTMLElement);
      if (rolle === "menu" || (e.shiftKey ? i <= 0 : i === fokussierbar.length - 1)) schliessen(true);
      return;
    }
    if (rolle !== "menu" || !tafel.current) return;
    const eintraege = [...tafel.current.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const neu = flyoutIndex(eintraege.indexOf(document.activeElement as HTMLElement), eintraege.length, e.key);
    if (neu === null) return;
    e.preventDefault();
    eintraege[neu].focus();
  };

  if (!ziel) return null;
  return createPortal(
    <div
      ref={tafel}
      id={id}
      role={rolle}
      aria-label={titel}
      data-flyout={rolle}
      data-nicht-drucken
      data-leiste
      onKeyDown={taste}
      style={lage ?? { top: 0, left: 0, visibility: "hidden" }}
      className="fixed z-[55] max-h-[calc(100vh-16px)] w-72 overflow-y-auto rounded-lg bg-leiste p-2 text-white shadow-2xl ring-1 ring-white/15 transition-[opacity,translate] duration-150 starting:-translate-x-1 starting:opacity-0 motion-reduce:transition-none"
    >
      {rolle === "dialog" && <div className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-leiste-neben">{titel}</div>}
      {children}
    </div>,
    ziel,
  );
}
