"use client";

import { useEffect, useOptimistic, useTransition, type KeyboardEvent } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { Ausklappmenue } from "@/components/ausklappmenue";
import { WERKZEUG_KNOPF, segmentKlasse } from "@/components/klassen";
import { DESIGNS, FARBSCHEMA_COOKIE, FARBSCHEMATA, designAttribut, farbschemaAttribut, type Design, type Farbschema } from "@/lib/farben";

const SYMBOL = { HELL: Sun, DUNKEL: Moon, AUTOMATISCH: Monitor } as const;

/** Attribut am App-Rahmen und an <html> setzen und im Cookie spiegeln (für <html> und die Anmeldeseite). */
function setzeFarbschema(f: Farbschema) {
  const wert = farbschemaAttribut(f);
  document.documentElement.setAttribute("data-farbschema", wert);
  document.querySelector("[data-design][data-farbschema]")?.setAttribute("data-farbschema", wert);
  document.cookie = `${FARBSCHEMA_COOKIE}=${wert}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`;
}

/** Pfeiltasten in einer `radiogroup`: nächste bzw. vorige Option fokussieren und wählen. */
function pfeiltaste(e: KeyboardEvent<HTMLElement>) {
  const schritt = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!schritt) return;
  e.preventDefault();
  const knoepfe = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const ziel = knoepfe[(knoepfe.indexOf(document.activeElement as HTMLButtonElement) + schritt + knoepfe.length) % knoepfe.length];
  ziel?.focus();
  ziel?.click();
}

/**
 * Ein kleiner Knopf „Theme“ oben rechts; das Menü daran enthält das Design (Klassisch, Modern, Warm) und das
 * Farbschema (hell, dunkel, automatisch wie das Betriebssystem). Beides wirkt sofort (Attribute am App-Rahmen),
 * wird je Benutzer gespeichert und ändert nur das Aussehen, keine Zahlen. Das Menü bleibt nach einer Wahl offen,
 * damit man vergleichen kann.
 */
export function ThemeSchalter({
  design,
  farbschema,
  designAktion,
  farbschemaAktion,
  texte,
}: {
  design: Design;
  farbschema: Farbschema;
  designAktion: (design: string) => Promise<void>;
  farbschemaAktion: (farbschema: string) => Promise<void>;
  texte: {
    knopf: string;
    hinweis: string;
    design: string;
    designs: Record<Design, { name: string; untertitel: string }>;
    farbschema: string;
    farbschemata: Record<Farbschema, { name: string; tipp: string }>;
  };
}) {
  const [gezeigtesDesign, zeigeDesign] = useOptimistic(design);
  const [gezeigtesSchema, zeigeSchema] = useOptimistic(farbschema);
  const [laeuft, starte] = useTransition();

  // <html> und Cookie an die gespeicherte Wahl angleichen (z. B. nach der Anmeldung auf einem neuen Gerät)
  useEffect(() => {
    const wert = farbschemaAttribut(farbschema);
    if (document.documentElement.getAttribute("data-farbschema") !== wert || !document.cookie.includes(`${FARBSCHEMA_COOKIE}=${wert}`)) setzeFarbschema(farbschema);
  }, [farbschema]);

  const waehleDesign = (neu: Design) => {
    if (neu === gezeigtesDesign) return;
    document.querySelector("[data-design]")?.setAttribute("data-design", designAttribut(neu));
    starte(async () => {
      zeigeDesign(neu);
      await designAktion(neu);
    });
  };
  const waehleSchema = (neu: Farbschema) => {
    if (neu === gezeigtesSchema) return;
    setzeFarbschema(neu);
    starte(async () => {
      zeigeSchema(neu);
      await farbschemaAktion(neu);
    });
  };

  return (
    <Ausklappmenue
      rolle="dialog"
      rechts
      titel={texte.hinweis}
      klasse={WERKZEUG_KNOPF}
      data-theme-schalter
      knopf={
        <>
          <Palette aria-hidden className="size-4 shrink-0" />
          {texte.knopf}
        </>
      }
    >
      <div className="w-60 space-y-2 p-1" aria-busy={laeuft}>
        <div role="radiogroup" aria-label={texte.design} onKeyDown={pfeiltaste}>
          <div aria-hidden className="px-2 pb-1 text-xs text-slate-500">{texte.design}</div>
          {DESIGNS.map((d) => {
            const an = gezeigtesDesign === d;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={an}
                tabIndex={an ? 0 : -1}
                data-design-wert={d}
                onClick={() => waehleDesign(d)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left transition-colors duration-150 hover:bg-slate-100 active:bg-slate-200 motion-reduce:transition-none ${an ? "font-medium text-slate-900" : "text-slate-700"}`}
              >
                {/* Farbprobe in den echten Farben des Designs: Seitenleiste und Akzent */}
                <span aria-hidden data-design={designAttribut(d)} data-farbschema={farbschemaAttribut(gezeigtesSchema)} className="flex size-4 shrink-0 overflow-hidden rounded-full border border-slate-300">
                  <span className="w-1/2 bg-leiste" />
                  <span className="w-1/2 bg-knopf" />
                </span>
                <span>{texte.designs[d].name}</span>
                <span className="text-xs font-normal text-slate-500">{texte.designs[d].untertitel}</span>
                {an && <Check aria-hidden className="ml-auto size-4 shrink-0" />}
              </button>
            );
          })}
        </div>
        <div role="radiogroup" aria-label={texte.farbschema} onKeyDown={pfeiltaste} className="border-t border-slate-200 pt-2">
          <div aria-hidden className="px-2 pb-1 text-xs text-slate-500">{texte.farbschema}</div>
          <div className="grid grid-cols-3 gap-0.5">
            {FARBSCHEMATA.map((f) => {
              const Symbol = SYMBOL[f];
              const an = gezeigtesSchema === f;
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={an}
                  aria-label={texte.farbschemata[f].tipp}
                  title={texte.farbschemata[f].tipp}
                  tabIndex={an ? 0 : -1}
                  data-farbschema-wert={f}
                  onClick={() => waehleSchema(f)}
                  className={segmentKlasse(an)}
                >
                  <span className="flex flex-col items-center gap-0.5 text-xs">
                    <Symbol aria-hidden className="size-4" />
                    {texte.farbschemata[f].name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Ausklappmenue>
  );
}
