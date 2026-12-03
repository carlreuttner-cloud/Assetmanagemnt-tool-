"use client";

import { useEffect, useOptimistic, useRef, useTransition, type KeyboardEvent } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { SEGMENT_RAHMEN, segmentKlasse } from "@/components/klassen";
import { FARBSCHEMA_COOKIE, FARBSCHEMATA, farbschemaAttribut, type Farbschema } from "@/lib/farben";

const SYMBOL = { HELL: Sun, DUNKEL: Moon, AUTOMATISCH: Monitor } as const;

/** Attribut am App-Rahmen und an <html> setzen und im Cookie spiegeln (für <html> und die Anmeldeseite). */
function setzeFarbschema(f: Farbschema) {
  const wert = farbschemaAttribut(f);
  document.documentElement.setAttribute("data-farbschema", wert);
  document.querySelector("[data-design][data-farbschema]")?.setAttribute("data-farbschema", wert);
  document.cookie = `${FARBSCHEMA_COOKIE}=${wert}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`;
}

/**
 * Schalter „Farbschema“ oben rechts neben dem Design-Schalter: Hell (Sonne), Dunkel (Mond), Automatisch
 * (Bildschirm, folgt dem Betriebssystem). Segment-Schalter als `radiogroup` mit Pfeiltasten; jedes Symbol hat
 * Tooltip und `aria-label`. Wirkt sofort (nur CSS) und speichert die Wahl je Benutzer. Ändert keine Zahlen.
 */
export function FarbschemaSchalter({
  farbschema,
  aktion,
  texte,
}: {
  farbschema: Farbschema;
  aktion: (farbschema: string) => Promise<void>;
  texte: { schalter: string; hinweis: string; tipp: Record<Farbschema, string> };
}) {
  const [gezeigt, setzeGezeigt] = useOptimistic(farbschema);
  const [laeuft, starte] = useTransition();
  const knoepfe = useRef<Array<HTMLButtonElement | null>>([]);

  // <html> und Cookie an die gespeicherte Wahl angleichen (z. B. nach der Anmeldung auf einem neuen Gerät)
  useEffect(() => {
    const wert = farbschemaAttribut(farbschema);
    if (document.documentElement.getAttribute("data-farbschema") !== wert || !document.cookie.includes(`${FARBSCHEMA_COOKIE}=${wert}`)) setzeFarbschema(farbschema);
  }, [farbschema]);

  const waehle = (neu: Farbschema) => {
    if (neu === gezeigt) return;
    setzeFarbschema(neu);
    starte(async () => {
      setzeGezeigt(neu);
      await aktion(neu);
    });
  };
  const taste = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const schritt = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!schritt) return;
    e.preventDefault();
    const j = (i + schritt + FARBSCHEMATA.length) % FARBSCHEMATA.length;
    knoepfe.current[j]?.focus();
    waehle(FARBSCHEMATA[j]);
  };
  return (
    <div role="radiogroup" aria-label={texte.schalter} title={texte.hinweis} data-farbschema-schalter aria-busy={laeuft} className="flex items-center">
      <span className={SEGMENT_RAHMEN}>
        {FARBSCHEMATA.map((f, i) => {
          const Symbol = SYMBOL[f];
          const an = gezeigt === f;
          return (
            <button
              key={f}
              ref={(el) => {
                knoepfe.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={an}
              aria-label={texte.tipp[f]}
              title={texte.tipp[f]}
              tabIndex={an ? 0 : -1}
              data-farbschema-wert={f}
              onClick={() => waehle(f)}
              onKeyDown={(e) => taste(e, i)}
              className={segmentKlasse(an)}
            >
              <span className="flex h-5 items-center">
                <Symbol aria-hidden className="h-4 w-4" strokeWidth={2} />
              </span>
            </button>
          );
        })}
      </span>
    </div>
  );
}
