"use client";
/**
 * Gemeinsames Liniendiagramm für die ganze App (Grundlage von `Liniendiagramm` in diagramme.tsx und
 * eigenen Diagrammen wie der Mietentwicklung je Hausverwaltung). Gebaut für viele Linien:
 *
 * - Höchstens etwa sechs Linien stehen vorne (Farbe, Symbol, Beschriftung am Linienende). Bei mehr Linien
 *   sind die fünf mit dem höchsten letzten Wert vorausgewählt, der Rest liegt dünn grau im Hintergrund.
 *   „Reihen wählen“ ändert die Auswahl; mit `auswahl` gilt sie für alle Diagramme mit demselben Schlüssel
 *   und bleibt im Browser gespeichert.
 * - Hervorheben: Maus oder Tastatur auf Legende oder Linie → diese Linie 3 px, die übrigen auf 20 %;
 *   Klick in der Legende hält die Hervorhebung fest.
 * - Fadenkreuz: Der Tooltip zeigt zum nächsten Zeitpunkt alle vorderen Linien, nach Wert absteigend,
 *   „unbekannt“ zuletzt; Pfeiltasten im Diagramm wechseln den Zeitpunkt.
 * - „Einzeln“: jede vordere Linie als kleines Diagramm mit gleicher Achse (die anderen grau dahinter).
 * - Werte kommen als Text (Decimal); in Zahlen umgewandelt wird nur für die Zeichenposition.
 *   y = null ist unbekannt: die Linie wird dort unterbrochen, nie auf 0 gezogen.
 * - Gestrichelt bleibt für Vergleichs- und Teilwerte reserviert; Linien unterscheiden sich über Farbe und Symbol.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ACHSE_FARBE, BEDEUTUNG_FARBE, LINIEN_SYMBOLE, type LinienSymbol } from "@/lib/farben";
import { dezimal } from "@/lib/geld";
import type { IsoDatum } from "@/lib/datum";
import { formatiereAchse, skala, xBeschriftungen, type AchsenFormat } from "@/lib/diagramm-skala";
import { beschriftungenVerteilen, nachWertAbsteigend, naechsterX, symbolPfad, vorauswahl } from "@/lib/diagramm-linien";
import { Ausklappmenue } from "./ausklappmenue";
import { fuelle } from "@/i18n/fuelle";

export type { AchsenFormat };

export type DiagrammPunkt = {
  x: IsoDatum;
  /** Wert als Text (Decimal); null = unbekannt */
  y: string | null;
  /** formatierter Wert für den Tooltip (sonst die zweite Zeile von `titel`) */
  text?: string;
  /** Tooltip-Zeilen der Linie (erste Zeile = Name); ab der dritten Zeile Zusatzangaben zur hervorgehobenen Linie */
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
  symbol?: LinienSymbol;
  /** gestrichelt (z. B. Vergleichs- oder Teilwerte) */
  gestrichelt?: boolean;
  punkte: DiagrammPunkt[];
};

export type LegendenEintrag = { gruppe: string; name: string; farbe: string; symbol?: LinienSymbol; gestrichelt?: boolean };

export type DiagrammTexte = {
  alleAnzeigen: string;
  alleAusblenden: string;
  legendeHinweis: string;
  keineSichtbar: string;
  ausgeblendet: string;
  reihenWaehlen: string;
  reihenHinweis: string;
  vorauswahl: string;
  einzeln: string;
  einzelnHinweis: string;
  fixiert: string;
  unbekannt: string;
  weitere: string;
  tastatur: string;
};

export type FesteAchse = { min: string; max: string; ticks: Array<{ wert: string; text: string }> };

/** Zeichenfläche vor dem ersten Messen (Server); danach so breit wie der Rahmen, damit Schrift 1:1 erscheint. */
const B_START = 600;
const H_START = 240;
const RAND = { l: 72, r: 24, o: 12, u: 28 };
/** Platz rechts für die Beschriftungen am Linienende (wächst mit der Breite, höchstens 190 px) */
const beschriftungsPlatz = (b: number) => Math.round(Math.min(190, Math.max(96, b * 0.16)));
const HINTERGRUND = "var(--achse-null)";

// ---------------------------------------------------------------------------
// Auswahl (vordere Gruppen), optional gemeinsam und gespeichert; null = Vorauswahl

const EREIGNIS = "diagramm-auswahl";
const speicherSchluessel = (s: string) => `diagramm-vorne:${s}`;
const zwischenspeicher = new Map<string, { roh: string | null; wert: string[] | null }>();

function liesAuswahl(schluessel: string): string[] | null {
  let roh: string | null = null;
  try {
    roh = window.localStorage.getItem(speicherSchluessel(schluessel));
  } catch {
    roh = zwischenspeicher.get(schluessel)?.roh ?? null;
  }
  const alt = zwischenspeicher.get(schluessel);
  if (alt && alt.roh === roh) return alt.wert;
  let wert: string[] | null = null;
  try {
    const daten: unknown = roh ? JSON.parse(roh) : null;
    if (Array.isArray(daten)) wert = daten.filter((x): x is string => typeof x === "string");
  } catch {
    wert = null;
  }
  zwischenspeicher.set(schluessel, { roh, wert });
  return wert;
}

function schreibeAuswahl(schluessel: string, wert: string[] | null) {
  const roh = wert === null ? null : JSON.stringify(wert);
  try {
    if (roh === null) window.localStorage.removeItem(speicherSchluessel(schluessel));
    else window.localStorage.setItem(speicherSchluessel(schluessel), roh);
  } catch {
    // Speicher gesperrt: Auswahl gilt dann nur bis zum Neuladen
    zwischenspeicher.set(schluessel, { roh, wert });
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

/** Vordere Gruppen (null = Vorauswahl); mit Schlüssel geteilt und im Browser gespeichert, sonst nur hier. */
export function useVorne(schluessel?: string): [string[] | null, (neu: string[] | null) => void] {
  const [lokal, setLokal] = useState<string[] | null>(null);
  const geteilt = useSyncExternalStore(
    abonniere,
    () => (schluessel ? liesAuswahl(schluessel) : null),
    () => null,
  );
  const setzen = useCallback((neu: string[] | null) => (schluessel ? schreibeAuswahl(schluessel, neu) : setLokal(neu)), [schluessel]);
  return [schluessel ? geteilt : lokal, setzen];
}

/** Breite des Rahmens (für Beschriftungen am Linienende erst ab genug Platz). */
function useBreite() {
  const ref = useRef<HTMLDivElement>(null);
  const [breite, setBreite] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const beob = new ResizeObserver(([e]) => setBreite(e.contentRect.width));
    beob.observe(el);
    return () => beob.disconnect();
  }, []);
  return [ref, breite] as const;
}

// ---------------------------------------------------------------------------

function abstandZurStrecke(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

/** Symbol (und kurzer Linienausschnitt) als kleines Bild für Legende und Tooltip. */
export function LinienZeichen({ farbe, symbol, gestrichelt, blass }: { farbe: string; symbol?: LinienSymbol; gestrichelt?: boolean; blass?: boolean }) {
  return (
    <svg width="22" height="10" aria-hidden className="shrink-0" opacity={blass ? 0.4 : 1}>
      <line x1="1" x2="21" y1="5" y2="5" stroke={farbe} strokeWidth="2" strokeLinecap="round" strokeDasharray={gestrichelt ? "5 4" : undefined} />
      {symbol && <path d={symbolPfad(symbol, 11, 5, 3.5)} fill={farbe} stroke="var(--color-white)" strokeWidth="0.8" />}
    </svg>
  );
}

const kuerzen = (s: string, n = 17) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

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
  /** Legende; leer = keine Legende (eine Linie) */
  legende: LegendenEintrag[];
  /** Beschriftung je x-Wert */
  xTexte: Record<string, string>;
  /** Format der Achsenwerte, damit sie sich an die vorderen Linien anpassen kann */
  achse: AchsenFormat | null;
  /** Achse für alle Linien (vom Server beschriftet) */
  festeAchse?: FesteAchse | null;
  sprache?: string;
  waehrung?: string;
  ab0?: boolean;
  nullLinie?: boolean;
  grenzen?: Array<{ name: string; wert: string; text: string; farbe?: string }>;
  /** Schlüssel für gemeinsame, gespeicherte Auswahl (z. B. "hausverwaltungen") */
  auswahl?: string;
  texte: DiagrammTexte;
  ariaLabel?: string;
}) {
  const [vorneRoh, setVorne] = useVorne(auswahl);
  const [fixiert, setFixiert] = useState<string | null>(null);
  const [schwebend, setSchwebend] = useState<string | null>(null);
  const [xAktiv, setXAktiv] = useState<IsoDatum | null>(null);
  const [einzeln, setEinzeln] = useState(false);
  const [rahmen, breite] = useBreite();
  const B_GANZ = breite ? Math.max(300, Math.round(breite)) : B_START;
  const H = breite ? Math.round(Math.min(380, Math.max(H_START, B_GANZ * 0.34))) : H_START;
  const svgRefs = useRef(new Map<string, SVGSVGElement>());

  const gruppen = useMemo(() => [...new Set(reihen.map((r) => r.gruppe))], [reihen]);
  const eintrag = (g: string): LegendenEintrag => {
    const e = legende.find((x) => x.gruppe === g);
    if (e) return e;
    const r = reihen.find((x) => x.gruppe === g)!;
    return { gruppe: g, name: r.name, farbe: r.farbe, symbol: r.symbol, gestrichelt: r.gestrichelt };
  };
  // Letzter bekannter Wert je Gruppe (für die Vorauswahl)
  const standard = useMemo(
    () =>
      vorauswahl(
        gruppen.map((g) => {
          const punkte = reihen
            .filter((r) => r.gruppe === g && !r.gestrichelt)
            .flatMap((r) => r.punkte)
            .filter((p) => p.y !== null)
            .sort((a, b) => (a.x < b.x ? -1 : 1));
          return { gruppe: g, letzter: punkte.length ? Number(punkte.at(-1)!.y) : null };
        }),
      ),
    [gruppen, reihen],
  );
  const vorneListe = (vorneRoh ?? standard).filter((g) => gruppen.includes(g));
  const vorne = new Set(vorneListe);
  const istVorne = (g: string) => vorne.has(g);
  const vordere = reihen.filter((r) => istVorne(r.gruppe));
  const hintere = reihen.filter((r) => !istVorne(r.gruppe));
  const hervor = schwebend ?? fixiert;

  // Werte als Decimal (Rechnung), Zahlen nur für Positionen
  const alle = reihen.flatMap((r) => r.punkte).filter((p) => p.y !== null);
  const xs = alle.map((p) => Date.parse(p.x));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const grenzWerte = grenzen.map((g) => dezimal(g.wert));
  const alleVorne = vordere.length === reihen.length;
  const vordereWerte = vordere.flatMap((r) => r.punkte.flatMap((p) => (p.y === null ? [] : [dezimal(p.y)])));
  let achsenMin: number;
  let achsenMax: number;
  let ticks: Array<{ wert: number; text: string }>;
  if (festeAchse && (alleVorne || !achse || vordereWerte.length === 0)) {
    achsenMin = Number(festeAchse.min);
    achsenMax = Number(festeAchse.max);
    ticks = festeAchse.ticks.map((t) => ({ wert: Number(t.wert), text: t.text }));
  } else {
    const s = skala(vordereWerte.length ? vordereWerte : alle.map((p) => dezimal(p.y!)), { ab0, grenzen: grenzWerte });
    achsenMin = s ? s.min.toNumber() : 0;
    achsenMax = s ? s.max.toNumber() : 1;
    ticks = (s?.ticks ?? []).map((w) => ({ wert: w.toNumber(), text: achse ? formatiereAchse(achse, w, sprache, waehrung) : "" }));
  }
  const xWerte = useMemo(() => [...new Set(reihen.flatMap((r) => r.punkte.map((p) => p.x)))].sort(), [reihen]);
  // höchstens etwa eine Beschriftung je 80 px Breite (bis 6)
  const xTicksFuer = (b: number) => xBeschriftungen(alle.map((p) => p.x), Math.min(6, Math.floor((b - RAND.l - RAND.r) / 80)));

  const umschaltenFix = (g: string) => {
    if (!istVorne(g)) {
      setVorne([...vorneListe, g]);
      setFixiert(g);
      return;
    }
    setFixiert((f) => (f === g ? null : g));
  };

  /** Tooltip-Zeilen je vorderer Gruppe zum Zeitpunkt x. */
  const zeilenBei = (x: IsoDatum) => {
    const zeilen = vorneListe.flatMap((g) => {
      const teile = reihen.filter((r) => r.gruppe === g);
      const punkte = teile.map((r) => r.punkte.find((p) => p.x === x)).filter((p): p is DiagrammPunkt => !!p);
      if (punkte.length === 0) return [];
      const bekannt = punkte.find((p) => p.y !== null) ?? null;
      return [{ gruppe: g, e: eintrag(g), wert: bekannt ? Number(bekannt.y) : null, text: bekannt ? (bekannt.text ?? bekannt.titel[1] ?? bekannt.y!) : tx.unbekannt, punkt: bekannt }];
    });
    return nachWertAbsteigend(zeilen);
  };

  const tastatur = (e: KeyboardEvent<SVGSVGElement>) => {
    if (xWerte.length === 0) return;
    const i = xAktiv ? xWerte.indexOf(xAktiv) : -1;
    const ziel =
      e.key === "ArrowRight" ? xWerte[Math.min(xWerte.length - 1, i < 0 ? xWerte.length - 1 : i + 1)] : e.key === "ArrowLeft" ? xWerte[Math.max(0, i < 0 ? xWerte.length - 1 : i - 1)] : e.key === "Home" ? xWerte[0] : e.key === "End" ? xWerte.at(-1)! : null;
    if (ziel) {
      e.preventDefault();
      setXAktiv(ziel);
    } else if (e.key === "Escape") {
      setXAktiv(null);
      setFixiert(null);
    }
  };

  /** Zeichnet ein Diagramm: `fokus` = Gruppen in Farbe (sonst grau im Hintergrund). */
  const zeichnung = (id: string, fokus: Set<string>, opt: { hoehe: number; beschriften: boolean; einzelGruppe?: string; breite?: number }) => {
    const h = opt.hoehe;
    const B = opt.breite ?? B_GANZ;
    const platz = beschriftungsPlatz(B);
    const rechtsRand = RAND.r + (opt.beschriften ? platz : 0);
    const px = (d: IsoDatum) => RAND.l + (xMax === xMin ? 0.5 : (Date.parse(d) - xMin) / (xMax - xMin)) * (B - RAND.l - rechtsRand);
    const py = (w: number) => {
      const anteil = achsenMax === achsenMin ? 0.5 : (w - achsenMin) / (achsenMax - achsenMin);
      return RAND.o + (1 - anteil) * (h - RAND.o - RAND.u);
    };
    const abschnitte = (r: DiagrammReihe) => {
      const teile: Array<Array<{ x: number; y: number; p: DiagrammPunkt }>> = [[]];
      for (const p of [...r.punkte].sort((a, b) => (a.x < b.x ? -1 : 1))) {
        if (p.y === null || p.luecke) teile.push([]);
        if (p.y !== null) teile[teile.length - 1].push({ x: px(p.x), y: py(Number(p.y)), p });
      }
      return teile.filter((t) => t.length > 0);
    };
    const vorn = reihen.filter((r) => fokus.has(r.gruppe));
    const hinten = reihen.filter((r) => !fokus.has(r.gruppe));
    const gezeichnet = vorn.map((r) => ({ r, teile: abschnitte(r) }));
    const hervorHier = opt.einzelGruppe ?? hervor;

    const bewegen = (e: MouseEvent<SVGSVGElement>) => {
      const svg = svgRefs.current.get(id);
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * B;
      const my = ((e.clientY - rect.top) / rect.height) * h;
      setXAktiv(naechsterX(xWerte.map((x) => ({ x, px: px(x) })), mx) as IsoDatum | null);
      if (opt.einzelGruppe) return;
      let bester: { d: number; g: string } | null = null;
      for (const g of gezeichnet)
        for (const t of g.teile) {
          const d = t.length === 1 ? Math.hypot(mx - t[0].x, my - t[0].y) : Math.min(...t.slice(1).map((q, i) => abstandZurStrecke(mx, my, t[i], q)));
          if (!bester || d < bester.d) bester = { d, g: g.r.gruppe };
        }
      setSchwebend(bester && bester.d <= 12 ? bester.g : null);
    };

    // Beschriftungen am Linienende (je Gruppe der letzte bekannte Punkt der durchgezogenen Reihe)
    const enden = opt.beschriften
      ? beschriftungenVerteilen(
          [...new Set(vorn.map((r) => r.gruppe))].flatMap((g) => {
            const letzte = gezeichnet
              .filter((x) => x.r.gruppe === g)
              .flatMap((x) => x.teile.flat())
              .sort((a, b) => a.p.x.localeCompare(b.p.x))
              .at(-1);
            return letzte ? [{ gruppe: g, x: letzte.x, y: letzte.y }] : [];
          }),
          RAND.o + 4,
          h - RAND.u - 2,
          15,
        )
      : [];
    const xLinie = xAktiv && xWerte.includes(xAktiv) ? px(xAktiv) : null;

    return (
      <svg
        ref={(el) => {
          if (el) svgRefs.current.set(id, el);
          else svgRefs.current.delete(id);
        }}
        viewBox={`0 0 ${B} ${h}`}
        className="h-auto w-full touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-akzent/40"
        role="img"
        aria-label={ariaLabel ? `${ariaLabel}. ${tx.tastatur}` : tx.tastatur}
        data-diagramm-titel={ariaLabel || undefined}
        tabIndex={0}
        onKeyDown={tastatur}
        onMouseMove={bewegen}
        onMouseLeave={() => {
          setXAktiv(null);
          setSchwebend(null);
        }}
        onBlur={() => setXAktiv(null)}
      >
        <defs>
          <clipPath id={`flaeche-${id}`}>
            <rect x={RAND.l} y={0} width={B - RAND.l - rechtsRand + 6} height={h - RAND.u + 4} />
          </clipPath>
        </defs>
        {ticks.map((w, i) => (
          <g key={i}>
            <line x1={RAND.l} x2={B - rechtsRand} y1={py(w.wert)} y2={py(w.wert)} stroke={ACHSE_FARBE.raster} />
            <text x={RAND.l - 6} y={py(w.wert) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
              {w.text}
            </text>
          </g>
        ))}
        {nullLinie && achsenMin < 0 && achsenMax > 0 && <line x1={RAND.l} x2={B - rechtsRand} y1={py(0)} y2={py(0)} stroke={ACHSE_FARBE.null} />}
        {xTicksFuer(B - (opt.beschriften ? platz : 0)).map((d) => (
          <text key={d} x={px(d)} y={h - 8} textAnchor="middle" fontSize="11" fill={ACHSE_FARBE.text}>
            {xTexte[d] ?? d}
          </text>
        ))}
        {grenzen.map((g) => (
          <g key={g.name} data-grenzlinie>
            <line x1={RAND.l} x2={B - rechtsRand} y1={py(Number(g.wert))} y2={py(Number(g.wert))} stroke={g.farbe ?? BEDEUTUNG_FARBE.negativ} strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={B - rechtsRand} y={py(Number(g.wert)) - 4} textAnchor="end" fontSize="10" fill={g.farbe ?? BEDEUTUNG_FARBE.negativ}>
              {g.text}
            </text>
          </g>
        ))}
        <g clipPath={`url(#flaeche-${id})`}>
          {/* Hintergrund: dünn grau, ohne Beschriftung */}
          {hinten.map((r) =>
            abschnitte(r).map((a, j) => (
              <polyline key={`${r.schluessel}-${j}`} data-hintergrund={r.gruppe} fill="none" stroke={HINTERGRUND} strokeWidth="1" opacity="0.55" strokeDasharray={r.gestrichelt ? "5 4" : undefined} points={a.map((q) => `${q.x},${q.y}`).join(" ")} />
            )),
          )}
          {xLinie !== null && <line x1={xLinie} x2={xLinie} y1={RAND.o} y2={h - RAND.u} stroke={ACHSE_FARBE.text} strokeWidth="1" strokeDasharray="2 3" data-fadenkreuz />}
          {gezeichnet.map(({ r, teile }) => {
            const istHervor = hervorHier === r.gruppe;
            const gedimmt = hervorHier !== null && !istHervor;
            const symbol = r.symbol ?? LINIEN_SYMBOLE[0];
            const n = teile.reduce((s, t) => s + t.length, 0);
            const jeder = Math.max(1, Math.ceil(n / 6));
            let k = 0;
            return (
              <g key={r.schluessel} data-reihe={r.gruppe} opacity={gedimmt ? 0.2 : 1} className="transition-opacity duration-150 motion-reduce:transition-none">
                {teile.map((a, j) => (
                  <polyline
                    key={j}
                    fill="none"
                    stroke={r.farbe}
                    strokeWidth={istHervor ? 3 : 1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={r.gestrichelt ? "5 4" : undefined}
                    points={a.map((q) => `${q.x},${q.y}`).join(" ")}
                  />
                ))}
                {!r.gestrichelt &&
                  teile.flat().map((q) => {
                    const i = k++;
                    const amEnde = i === n - 1;
                    const aktiv = xAktiv === q.p.x;
                    if (!(amEnde || aktiv || i % jeder === 0 || n === 1)) return null;
                    const radius = aktiv ? 5 : amEnde || (istHervor && !opt.einzelGruppe) ? 4 : 3;
                    return <path key={q.p.x} d={symbolPfad(symbol, q.x, q.y, radius)} fill={q.p.unvollstaendig ? "var(--color-white)" : r.farbe} stroke={q.p.unvollstaendig ? r.farbe : "var(--color-white)"} strokeWidth="1" />;
                  })}
              </g>
            );
          })}
        </g>
        {enden.map((e) => {
          const ein = eintrag(e.gruppe);
          const gedimmt = hervorHier !== null && hervorHier !== e.gruppe;
          return (
            <g key={e.gruppe} opacity={gedimmt ? 0.35 : 1} data-endbeschriftung={e.gruppe}>
              {Math.abs(e.yText - e.y) > 2 && <line x1={e.x + 4} x2={B - rechtsRand + 10} y1={e.y} y2={e.yText} stroke={ein.farbe} strokeWidth="0.75" opacity="0.6" />}
              <path d={symbolPfad(ein.symbol ?? LINIEN_SYMBOLE[0], B - rechtsRand + 16, e.yText, 3.5)} fill={ein.farbe} />
              <text x={B - rechtsRand + 24} y={e.yText + 4} fontSize="12" fill="var(--color-slate-700)" fontWeight={hervorHier === e.gruppe ? 600 : 400}>
                <title>{ein.name}</title>
                {kuerzen(ein.name, Math.max(8, Math.floor((platz - 30) / 6.6)))}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  // Tooltip mit allen vorderen Linien zum Zeitpunkt (Fadenkreuz)
  const tooltip = (id: string, hoehe: number, beschriften: boolean, nur?: string, bEinzeln?: number): ReactNode => {
    const B = bEinzeln ?? B_GANZ;
    if (!xAktiv) return null;
    const zeilen = zeilenBei(xAktiv).filter((z) => !nur || z.gruppe === nur);
    if (zeilen.length === 0) return null;
    const rechtsRand = RAND.r + (beschriften ? beschriftungsPlatz(B) : 0);
    const x = RAND.l + (xMax === xMin ? 0.5 : (Date.parse(xAktiv) - xMin) / (xMax - xMin)) * (B - RAND.l - rechtsRand);
    const detail = hervor ? zeilen.find((z) => z.gruppe === hervor)?.punkt?.titel.slice(2) : undefined;
    return (
      <div
        role="tooltip"
        data-diagramm-tooltip
        key={id}
        className="pointer-events-none absolute top-1 z-10 w-max max-w-96 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 shadow-md"
        style={{ left: `${(x / B) * 100}%`, transform: `translateX(${x > B * 0.55 ? "calc(-100% - 12px)" : "12px"})`, maxHeight: `${hoehe}px` }}
      >
        <div className="mb-1 font-medium text-slate-900">{xTexte[xAktiv] ?? xAktiv}</div>
        <table className="tabular-nums">
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.gruppe} className={hervor === z.gruppe ? "font-semibold text-slate-900" : ""}>
                <td className="pr-1.5 align-middle">
                  <LinienZeichen farbe={z.e.farbe} symbol={z.e.symbol} gestrichelt={z.e.gestrichelt} />
                </td>
                <td className="max-w-60 truncate pr-3">{z.e.name}</td>
                <td className={`text-right ${z.wert === null ? "text-slate-500" : ""}`}>{z.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {detail && detail.length > 0 && (
          <div className="mt-1 border-t border-slate-100 pt-1 text-slate-500">
            {detail.map((d, i) => (
              <div key={i}>{d}</div>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (alle.length === 0) return null;
  const mitLegende = legende.length > 1 || gruppen.length > 1;
  const genugPlatz = breite === null || breite >= 360;
  const beschriften = mitLegende && genugPlatz && vorneListe.length > 0;
  const kleinBeschriften = false;
  // Einzeln: Raster mit 1–3 Spalten (wie die Klassen sm:grid-cols-2 xl:grid-cols-3)
  const spalten = breite === null ? 2 : breite >= 1100 ? 3 : breite >= 560 ? 2 : 1;
  const einzelBreite = breite === null ? B_START : Math.max(260, Math.round((breite - (spalten - 1) * 16) / spalten));
  const einzelnAn = einzeln && vorneListe.length > 2;

  return (
    <div ref={rahmen} data-liniendiagramm={auswahl ?? ""}>
      {gruppen.length > 2 && (
        <div className="mb-2 flex flex-wrap items-center justify-end gap-2 text-xs print:hidden" data-diagramm-werkzeuge>
          {vorneListe.length > 2 && (
            <button
              type="button"
              aria-pressed={einzelnAn}
              title={tx.einzelnHinweis}
              onClick={() => setEinzeln((x) => !x)}
              className={`rounded-md border px-2 py-1 ${einzelnAn ? "border-knopf bg-knopf text-knopf-text" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
              data-einzeln
            >
              {tx.einzeln}
            </button>
          )}
          <Ausklappmenue rolle="dialog" rechts titel={tx.reihenWaehlen} klasse="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50" knopf={tx.reihenWaehlen} data-reihen-waehlen>
            <div className="w-72 p-2 text-sm">
              <p className="mb-2 text-xs text-slate-500">{tx.reihenHinweis}</p>
              <div className="mb-2 flex flex-wrap gap-1 text-xs">
                <button type="button" className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-50" onClick={() => setVorne(null)} data-vorauswahl>
                  {tx.vorauswahl}
                </button>
                <button type="button" className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-50" onClick={() => setVorne(gruppen)} data-alle-anzeigen>
                  {tx.alleAnzeigen}
                </button>
                <button type="button" className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-50" onClick={() => setVorne([])} data-alle-ausblenden>
                  {tx.alleAusblenden}
                </button>
              </div>
              <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                {gruppen.map((g) => {
                  const e = eintrag(g);
                  return (
                    <li key={g}>
                      <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-slate-50">
                        <input type="checkbox" checked={istVorne(g)} onChange={(ev) => setVorne(ev.target.checked ? [...vorneListe, g] : vorneListe.filter((x) => x !== g))} data-reihe-wahl={g} />
                        <LinienZeichen farbe={e.farbe} symbol={e.symbol} gestrichelt={e.gestrichelt} blass={!istVorne(g)} />
                        <span className="min-w-0 truncate">{e.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Ausklappmenue>
        </div>
      )}

      {einzelnAn ? (
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${spalten}, minmax(0, 1fr))` }} data-einzeln-raster>
          {vorneListe.map((g) => {
            const e = eintrag(g);
            return (
              <div key={g} className="min-w-0" data-einzeln-diagramm={g}>
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <LinienZeichen farbe={e.farbe} symbol={e.symbol} gestrichelt={e.gestrichelt} />
                  <span className="truncate">{e.name}</span>
                </div>
                <div className="relative">
                  {zeichnung(`e-${g}`, new Set([g]), { hoehe: 200, beschriften: kleinBeschriften, einzelGruppe: g, breite: einzelBreite })}
                  {tooltip(`t-${g}`, 200, false, g, einzelBreite)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="relative">
          {vordere.length === 0 && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-500" data-keine-sichtbar>
              {tx.keineSichtbar}
            </p>
          )}
          {zeichnung("haupt", vorne, { hoehe: H, beschriften })}
          {tooltip("t-haupt", H, beschriften)}
        </div>
      )}

      {mitLegende && (
        <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-slate-600 print:hidden" data-legende title={tx.legendeHinweis}>
          {gruppen
            .filter(istVorne)
            .map((g) => {
              const e = eintrag(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => umschaltenFix(g)}
                  onMouseEnter={() => setSchwebend(g)}
                  onMouseLeave={() => setSchwebend(null)}
                  onFocus={() => setSchwebend(g)}
                  onBlur={() => setSchwebend(null)}
                  aria-pressed={fixiert === g}
                  data-legende-eintrag={g}
                  className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-slate-100 ${fixiert === g ? "bg-slate-100 font-semibold text-slate-900 ring-1 ring-slate-300" : ""}`}
                >
                  <LinienZeichen farbe={e.farbe} symbol={e.symbol} gestrichelt={e.gestrichelt} />
                  {e.name}
                  {fixiert === g && <span className="sr-only">{` (${tx.fixiert})`}</span>}
                </button>
              );
            })}
          {hintere.length > 0 && (
            <span className="ml-1 inline-flex flex-wrap items-center gap-x-1 gap-y-1 text-slate-500" data-hintergrund-legende>
              <span>{fuelle(tx.weitere, { anzahl: gruppen.length - vorneListe.length })}:</span>
              {gruppen
                .filter((g) => !istVorne(g))
                .map((g) => (
                  <button key={g} type="button" onClick={() => umschaltenFix(g)} data-legende-eintrag={g} aria-pressed={false} className="rounded px-1 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                    {eintrag(g).name}
                    <span className="sr-only">{` (${tx.ausgeblendet})`}</span>
                  </button>
                ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
