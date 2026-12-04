"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { aktiveEbene, type NavEbene, type NavEbenenReiter, type NavZiel, type Navigationsart } from "@/lib/navigation";
import type { ErlaubteObjektReiter, ObjektArt, ObjektReiterSchluessel } from "@/lib/objekt-drehscheiben";

/** Ebene der Navigation mit Texten (aus `src/lib/navigation.ts`, gefiltert nach Rechten); `frage` nur bei Arbeitsbereichen. */
export type NavEbeneMitText = Omit<NavEbene, "reiter"> & {
  text: string;
  frage?: string;
  reiter: Array<Omit<NavEbenenReiter, "ziele"> & { text: string; ziele: Array<NavZiel & { text: string }> }>;
};

/** Objektreiter der Drehscheiben (nur „Arbeitsbereiche“): erlaubte Reiter je Art und ihre Texte. */
export type ObjektReiterDaten = {
  erlaubt: ErlaubteObjektReiter;
  texte: Record<ObjektReiterSchluessel, string>;
  label: Record<ObjektArt, string>;
};

/** Texte für den Fehlerzustand (error.tsx ist eine Client-Komponente und bekommt sie über diesen Kontext). */
export type FehlerTexte = { fehlerTitel: string; fehlerText: string; fehlerNummer: string; erneut: string; zurStart: string };
type Wert = { art: Navigationsart; ebenen: NavEbeneMitText[]; texte: { brotkrumen: string; fehler: FehlerTexte }; objekte?: ObjektReiterDaten };
const NavigationKontext = createContext<Wert | null>(null);

/** Stellt die Navigation (Darstellung und erlaubte Ebenen) für Brotkrumen und Befehlspalette bereit. */
export function NavigationAnbieter({ children, ...wert }: Wert & { children: ReactNode }) {
  return <NavigationKontext.Provider value={wert}>{children}</NavigationKontext.Provider>;
}

export const useNavigation = () => useContext(NavigationKontext);

export type Krume = { text: ReactNode; href?: string };

/**
 * Brotkrumen zu einem Pfad: Ebene › Reiter › Unterseite und auf Detailseiten zusätzlich der übergeordnete
 * Datensatz (aus „zurück“) und der Seitentitel. Gleiche Texte hintereinander erscheinen nur einmal.
 * `detail` = der Pfad liegt unterhalb der Seite der Navigation (z. B. /haeuser/abc unter /haeuser).
 */
export function brotkrumen(
  ebenen: NavEbeneMitText[],
  pfad: string,
  seite: { titel?: ReactNode; zurueck?: { href: string; text: string } },
): { krumen: Krume[]; detail: boolean } | null {
  const treffer = aktiveEbene(ebenen, pfad);
  if (!treffer) return null;
  const { ebene, reiter, ziel } = treffer;
  const krumen: Krume[] = [];
  const dazu = (k: Krume) => {
    const letzte = krumen.at(-1);
    if (letzte && typeof k.text === "string" && letzte.text === k.text) return;
    krumen.push(k);
  };
  dazu({ text: ebene.text, href: ebene.reiter[0].ziele[0].pfad });
  dazu({ text: reiter.text, href: reiter.ziele[0].pfad });
  dazu({ text: ziel.text, href: ziel.pfad });
  const detail = pfad !== ziel.pfad;
  if (detail) {
    // Zurück zur Liste ist schon als Ebene/Reiter da; nur ein übergeordneter Datensatz kommt dazu
    if (seite.zurueck && seite.zurueck.href !== pfad && !krumen.some((x) => x.href === seite.zurueck!.href)) dazu({ text: seite.zurueck.text, href: seite.zurueck.href });
    if (seite.titel !== undefined) krumen.push({ text: seite.titel });
  }
  return { krumen, detail };
}

/**
 * Brotkrumenzeile über dem Seitentitel. In der Seitenleisten-Navigation auf jeder Seite, in „Reiter“ und
 * „Arbeitsbereiche“ (dort steht oben die Reiterzeile) nur auf Detailseiten. Ohne Brotkrumen erscheint `sonst` (der bisherige Zurück-Link).
 */
export function SeitenBrotkrumen({ titel, zurueck, sonst }: { titel?: ReactNode; zurueck?: { href: string; text: string }; sonst?: ReactNode }) {
  const nav = useNavigation();
  const pfad = usePathname();
  const ergebnis = nav ? brotkrumen(nav.ebenen, pfad, { titel, zurueck }) : null;
  if (!nav || !ergebnis || (nav.art !== "SEITENLEISTE" && !ergebnis.detail)) return <>{sonst}</>;
  const { krumen } = ergebnis;
  return (
    <nav aria-label={nav.texte.brotkrumen} className="mb-2" data-brotkrumen data-nicht-drucken>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-slate-500">
        {krumen.map((k, i) => {
          const letzte = i === krumen.length - 1;
          return (
            <li key={i} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && (
                <span aria-hidden className="text-slate-500">
                  ›
                </span>
              )}
              {k.href && !(letzte && k.href === pfad) ? (
                <Link href={k.href} className="truncate rounded hover:text-slate-900 hover:underline">
                  {k.text}
                </Link>
              ) : (
                <span aria-current={letzte ? "page" : undefined} className={`truncate ${letzte ? "font-medium text-slate-700" : ""}`}>
                  {k.text}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
