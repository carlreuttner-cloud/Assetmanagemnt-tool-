"use client";
/**
 * Gemeinsames Liniendiagramm für die ganze App (Grundlage von `Liniendiagramm` in diagramme.tsx und
 * eigenen Diagrammen wie der Mietentwicklung je Hausverwaltung).
 *
 * - Dünne Linien (1,5 px); Punkte erscheinen nur beim Drüberfahren. Die Linie unter der Maus wird
 *   hervorgehoben, die übrigen leicht ausgegraut; der Tooltip zeigt die vom Server formatierten Zeilen.
 * - Legende: Klick blendet eine Linie (bzw. Gruppe) aus und wieder ein, Doppelklick zeigt nur diese,
 *   dazu „alle anzeigen“ / „alle ausblenden“. Mit `auswahl` gilt die Auswahl für alle Diagramme mit demselben
 *   Schlüssel und bleibt im Browser gespeichert (auch beim Seitenwechsel).
 * - Die y-Achse passt sich an die sichtbaren Linien an (mit `achse`; sonst bleibt sie auf allen Linien).
 *   Bei allen sichtbaren Linien gelten genau die vom Server berechneten Achsenwerte.
 * - Werte kommen als Text (Decimal); in Zahlen umgewandelt wird nur für die Zeichenposition.
 * - y = null ist unbekannt: die Linie wird dort unterbrochen, nie auf 0 gezogen.
 */
import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { ACHSE_FARBE, BEDEUTUNG_FARBE } from "@/lib/farben";
import { dezimal } from "@/lib/geld";
import type { IsoDatum } from "@/lib/datum";
import { formatiereAchse, skala, xBeschriftungen, type AchsenFormat } from "@/lib/diagramm-skala";

export type { AchsenFormat };

export type DiagrammPunkt = {
  x: IsoDatum;
  /** Wert als Text (Decimal); null = unbekannt */
  y: string | null;
  /** Tooltip-Zeilen, erste Zeile fett */
  titel: string[];
  /** Wert ist unvollständig: hohler Punkt */
  unvollstaendig?: boolean;
  /** vor diesem Punkt fehlen Daten: Linie unterbrechen */
  luecke?: boolean;
};

export type DiagrammReihe = {
  schluessel: string;
  /** Legenden-Eintrag (mehrere Reihen können zu einer Gruppe gehören, z. B. Teilabschnitte) */
  gruppe: string;
  name: string;
  farbe: string;
  strich?: string;
  /** gestrichelt (z. B. Vergleichs- oder Teilwerte) */
  gestrichelt?: boolean;
  punkte: DiagrammPunkt[];
};

export type LegendenEintrag = { gruppe: string; name: string; farbe: string; strich?: string; gestrichelt?: boolean };

export type DiagrammTexte = { alleAnzeigen: string; alleAusblenden: string; legendeHinweis: string; keineSichtbar: string; ausgeblendet: string };

export type FesteAchse = { min: string; max: string; ticks: Array<{ wert: string; text: string }> };

const B = 600;
const H = 240;
const RAND = { l: 72, r: 28, o: 12, u: 28 };

// ---------------------------------------------------------------------------
// Auswahl (ausgeblendete Gruppen), optional gemeinsam und gespeichert

const EREIGNIS = "diagramm-auswahl";
const speicherSchluessel = (s: string) => `diagramm-ausgeblendet:${s}`;
const LEER: string[] = [];
const zwischenspeicher = new Map<string, { roh: string | null; wert: string[] }>();

function liesAuswahl(schluessel: string): string[] {
  let roh: string | null = null;
  try {
    roh = window.localStorage.getItem(speicherSchluessel(schluessel));
  } catch {
    roh = null;
  }
  const alt = zwischenspeicher.get(schluessel);
  if (alt && alt.roh === roh) return alt.wert;
  let wert: string[] = LEER;
  try {
    const daten: unknown = roh ? JSON.parse(roh) : [];
    if (Array.isArray(daten)) wert = daten.filter((x): x is string => typeof x === "string");
  } catch {
    wert = LEER;
  }
  zwischenspeicher.set(schluessel, { roh, wert });
  return wert;
}

function schreibeAuswahl(schluessel: string, wert: string[]) {
  try {
    window.localStorage.setItem(speicherSchluessel(schluessel), JSON.stringify(wert));
  } catch {
    // Speicher gesperrt: Auswahl gilt dann nur bis zum Neuladen
    zwischenspeicher.set(schluessel, { roh: JSON.stringify(wert), wert });
  }
  window.dispatchEvent(new CustomEvent(EREIGNIS, { detail: schluessel }));
}

function abonniere(rueckruf: () => void) {
  window.addEventListener(EREIGNIS, rueckruf);
  window.addEventListener("storage", rueckruf);
  return () => {
    window.removeEventListener(EREIGNIS, rueckruf);
    window.removeEventListener("storage", rueckruf);
  };
}

/** Ausgeblendete Gruppen; mit Schlüssel geteilt und im Browser gespeichert, sonst nur in diesem Diagramm. */
export function useAusgeblendet(schluessel?: string): [string[], (neu: string[]) => void] {
  const [lokal, setLokal] = useState<string[]>(LEER);
  const geteilt = useSyncExternalStore(
    abonniere,
    () => (schluessel ? liesAuswahl(schluessel) : LEER),
    () => LEER,
  );
  const setzen = useCallback((neu: string[]) => (schluessel ? schreibeAuswahl(schluessel, neu) : setLokal(neu)), [schluessel]);
  return [schluessel ? geteilt : lokal, setzen];
}

// ---------------------------------------------------------------------------

function abstandZurStrecke(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

export function LinienDiagramm({
  reihen,
  legende,
  xTexte,
  achse,
  festeAchse,
  sprache = "de-DE",
  waehrung = "EUR",
  ab0 = false,
  nullLinie = false,
  grenzen = [],
  auswahl,
  texte: tx,
  ariaLabel,
}: {
  reihen: DiagrammReihe[];
  /** Legende mit Ein-/Ausblenden; leer = keine Legende */
  legende: LegendenEintrag[];
  /** Beschriftung je x-Wert */
  xTexte: Record<string, string>;
  /** Format der Achsenwerte, damit sie sich an die sichtbaren Linien anpassen kann */
  achse: AchsenFormat | null;
  /** Achse für alle sichtbaren Linien (vom Server beschriftet) */
  festeAchse?: FesteAchse | null;
  sprache?: string;
  waehrung?: string;
  ab0?: boolean;
  nullLinie?: boolean;
  grenzen?: Array<{ name: string; wert: string; text: string; farbe?: string }>;
  /** Schlüssel für gemeinsame, gespeicherte Auswahl der Legende (z. B. "hausverwaltungen") */
  auswahl?: string;
  texte: DiagrammTexte;
  ariaLabel?: string;
}) {
  const [ausgeblendet, setAusgeblendet] = useAusgeblendet(auswahl);
  const [aktivRoh, setAktiv] = useState<{ gruppe: string; schluessel: string; x: IsoDatum } | null>(null);
  const [hervorGruppe, setHervorGruppe] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gruppen = useMemo(() => [...new Set(reihen.map((r) => r.gruppe))], [reihen]);
  const versteckt = useMemo(() => new Set(ausgeblendet.filter((g) => gruppen.includes(g))), [ausgeblendet, gruppen]);
  const sichtbar = reihen.filter((r) => !versteckt.has(r.gruppe));
  const aktiv = aktivRoh && !versteckt.has(aktivRoh.gruppe) ? aktivRoh : null;

  // Werte als Decimal (Rechnung), Zahlen nur für Positionen
  const alle = reihen.flatMap((r) => r.punkte).filter((p) => p.y !== null);
  const xs = alle.map((p) => Date.parse(p.x));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const grenzWerte = grenzen.map((g) => dezimal(g.wert));
  const alleSichtbar = versteckt.size === 0;
  const sichtbareWerte = sichtbar.flatMap((r) => r.punkte.flatMap((p) => (p.y === null ? [] : [dezimal(p.y)])));
  let achsenMin: number;
  let achsenMax: number;
  let ticks: Array<{ wert: number; text: string }>;
  if (festeAchse && (alleSichtbar || !achse)) {
    achsenMin = Number(festeAchse.min);
    achsenMax = Number(festeAchse.max);
    ticks = festeAchse.ticks.map((t) => ({ wert: Number(t.wert), text: t.text }));
  } else {
    const s = skala(sichtbareWerte.length ? sichtbareWerte : alle.map((p) => dezimal(p.y!)), { ab0, grenzen: grenzWerte });
    achsenMin = s ? s.min.toNumber() : 0;
    achsenMax = s ? s.max.toNumber() : 1;
    ticks = (s?.ticks ?? []).map((w) => ({ wert: w.toNumber(), text: achse ? formatiereAchse(achse, w, sprache, waehrung) : "" }));
  }
  const px = (d: IsoDatum) => RAND.l + (xMax === xMin ? 0.5 : (Date.parse(d) - xMin) / (xMax - xMin)) * (B - RAND.l - RAND.r);
  const py = (w: number) => {
    const anteil = achsenMax === achsenMin ? 0.5 : (w - achsenMin) / (achsenMax - achsenMin);
    return RAND.o + (1 - anteil) * (H - RAND.o - RAND.u);
  };
  const xTicks = xBeschriftungen(alle.map((p) => p.x));

  // Abschnitte ohne unbekannte Werte je Reihe (in Bildschirmkoordinaten)
  const abschnitte = (r: DiagrammReihe) => {
    const teile: Array<Array<{ x: number; y: number; p: DiagrammPunkt }>> = [[]];
    for (const p of [...r.punkte].sort((a, b) => (a.x < b.x ? -1 : 1))) {
      if (p.y === null || p.luecke) teile.push([]);
      if (p.y !== null) teile[teile.length - 1].push({ x: px(p.x), y: py(Number(p.y)), p });
    }
    return teile.filter((t) => t.length > 0);
  };
  const gezeichnet = sichtbar.map((r) => ({ r, teile: abschnitte(r) }));

  const bewegen = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * B;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    let bester: { d: number; r: DiagrammReihe; teile: ReturnType<typeof abschnitte> } | null = null;
    for (const g of gezeichnet) {
      for (const t of g.teile) {
        const d = t.length === 1 ? Math.hypot(mx - t[0].x, my - t[0].y) : Math.min(...t.slice(1).map((q, i) => abstandZurStrecke(mx, my, t[i], q)));
        if (!bester || d < bester.d) bester = { d, r: g.r, teile: g.teile };
      }
    }
    if (!bester || bester.d > 14) {
      setAktiv(null);
      return;
    }
    const naechster = bester.teile.flat().reduce((m, q) => (Math.abs(q.x - mx) < Math.abs(m.x - mx) ? q : m));
    setAktiv({ gruppe: bester.r.gruppe, schluessel: bester.r.schluessel, x: naechster.p.x });
  };

  const hervor = aktiv?.gruppe ?? hervorGruppe;
  const umschalten = (g: string) => setAusgeblendet(versteckt.has(g) ? [...versteckt].filter((x) => x !== g) : [...versteckt, g]);
  const nurDiese = (g: string) => setAusgeblendet(gruppen.filter((x) => x !== g));
  const aktivReihe = aktiv ? reihen.find((r) => r.schluessel === aktiv.schluessel) : null;
  const aktivPunkt = aktivReihe?.punkte.find((p) => p.x === aktiv?.x && p.y !== null) ?? null;

  if (alle.length === 0) return null;
  return (
    <div data-liniendiagramm={auswahl ?? ""}>
      <div className="relative">
        {sichtbar.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-500" data-keine-sichtbar>
            {tx.keineSichtbar}
          </p>
        )}
        <svg ref={svgRef} viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img" aria-label={ariaLabel} onMouseMove={bewegen} onMouseLeave={() => setAktiv(null)}>
          {ticks.map((w, i) => (
            <g key={i}>
              <line x1={RAND.l} x2={B - RAND.r} y1={py(w.wert)} y2={py(w.wert)} stroke={ACHSE_FARBE.raster} />
              {sichtbar.length > 0 && (
                <text x={RAND.l - 6} y={py(w.wert) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
                  {w.text}
                </text>
              )}
            </g>
          ))}
          {nullLinie && achsenMin < 0 && achsenMax > 0 && <line x1={RAND.l} x2={B - RAND.r} y1={py(0)} y2={py(0)} stroke={ACHSE_FARBE.null} />}
          {xTicks.map((d) => (
            <text key={d} x={px(d)} y={H - 8} textAnchor="middle" fontSize="11" fill={ACHSE_FARBE.text}>
              {xTexte[d] ?? d}
            </text>
          ))}
          {grenzen.map((g) => (
            <g key={g.name} data-grenzlinie>
              <line x1={RAND.l} x2={B - RAND.r} y1={py(Number(g.wert))} y2={py(Number(g.wert))} stroke={g.farbe ?? BEDEUTUNG_FARBE.negativ} strokeWidth="1.5" strokeDasharray="6 4" />
              <text x={B - RAND.r} y={py(Number(g.wert)) - 4} textAnchor="end" fontSize="10" fill={g.farbe ?? BEDEUTUNG_FARBE.negativ}>
                {g.text}
              </text>
            </g>
          ))}
          {gezeichnet.map(({ r, teile }) => {
            const istHervor = hervor === r.gruppe;
            const gedimmt = hervor !== null && !istHervor;
            return (
              <g key={r.schluessel} data-reihe={r.gruppe} opacity={gedimmt ? 0.25 : 1} style={{ transition: "opacity 120ms" }}>
                {teile.map((a, j) => (
                  <polyline
                    key={j}
                    fill="none"
                    stroke={r.farbe}
                    strokeWidth={istHervor ? 2.5 : 1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={r.gestrichelt ? "5 4" : r.strich}
                    points={a.map((q) => `${q.x},${q.y}`).join(" ")}
                  />
                ))}
                {/* einzelne Punkte ohne Nachbarn wären ohne Kreis unsichtbar */}
                {teile
                  .filter((a) => a.length === 1)
                  .map((a) => (
                    <circle key={`e${a[0].p.x}`} cx={a[0].x} cy={a[0].y} r="2" fill={r.farbe} />
                  ))}
                {istHervor &&
                  teile.flat().map((q) => (
                    <circle
                      key={q.p.x}
                      cx={q.x}
                      cy={q.y}
                      r={aktiv?.schluessel === r.schluessel && aktiv.x === q.p.x ? 4.5 : 2.5}
                      fill={q.p.unvollstaendig ? "white" : r.farbe}
                      stroke={r.farbe}
                      strokeWidth="1.5"
                    />
                  ))}
              </g>
            );
          })}
        </svg>
        {aktivReihe && aktivPunkt && (
          <div
            role="tooltip"
            data-diagramm-tooltip
            className="pointer-events-none absolute z-10 w-max max-w-72 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 shadow-md"
            style={{
              left: `${(px(aktivPunkt.x) / B) * 100}%`,
              top: `${(py(Number(aktivPunkt.y)) / H) * 100}%`,
              transform: `translate(${px(aktivPunkt.x) > B * 0.6 ? "calc(-100% - 10px)" : "10px"}, -50%)`,
            }}
          >
            {aktivPunkt.titel.map((z, i) => (
              <div key={i} className={i === 0 ? "font-medium text-slate-900" : undefined}>
                {z}
              </div>
            ))}
          </div>
        )}
      </div>
      {legende.length > 1 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-slate-600 print:hidden" data-legende>
          {legende.map((e) => {
            const aus = versteckt.has(e.gruppe);
            return (
              <button
                key={e.gruppe}
                type="button"
                onClick={() => umschalten(e.gruppe)}
                onDoubleClick={() => nurDiese(e.gruppe)}
                onMouseEnter={() => !aus && setHervorGruppe(e.gruppe)}
                onMouseLeave={() => setHervorGruppe(null)}
                onFocus={() => !aus && setHervorGruppe(e.gruppe)}
                onBlur={() => setHervorGruppe(null)}
                aria-pressed={!aus}
                title={tx.legendeHinweis}
                data-legende-eintrag={e.gruppe}
                className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-slate-100 ${aus ? "text-slate-400 line-through" : ""}`}
              >
                <svg width="18" height="8" aria-hidden className="shrink-0">
                  <line x1="1" x2="17" y1="4" y2="4" stroke={e.farbe} strokeWidth="2" strokeLinecap="round" strokeDasharray={e.gestrichelt ? "5 4" : e.strich} opacity={aus ? 0.35 : 1} />
                </svg>
                {e.name}
                {aus && <span className="sr-only">{` (${tx.ausgeblendet})`}</span>}
              </button>
            );
          })}
          <span className="ml-1 inline-flex gap-1">
            <button type="button" onClick={() => setAusgeblendet([])} disabled={versteckt.size === 0} className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-50 disabled:opacity-40" data-alle-anzeigen>
              {tx.alleAnzeigen}
            </button>
            <button type="button" onClick={() => setAusgeblendet(gruppen)} disabled={versteckt.size === gruppen.length} className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-50 disabled:opacity-40" data-alle-ausblenden>
              {tx.alleAusblenden}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
