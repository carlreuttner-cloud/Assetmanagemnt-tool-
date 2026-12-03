"use client";
/**
 * Diagramm „Jahresnettokaltmiete (Soll) im Zeitverlauf“ auf der Hausseite. Die Werte rechnet der Server
 * (src/lib/mietverlauf.ts) und schickt sie als Text; hier werden sie nur für die Zeichenposition in Zahlen
 * umgewandelt. Zeitraum (12 Monate, 3 Jahre, seit Ankauf) und die zweite Linie (Ist) sind umschaltbar.
 * Unbekannte Werte und fehlende Stände unterbrechen die Linie (nie 0).
 */
import { useState } from "react";
import { ACHSE_FARBE, DIAGRAMM_FARBEN } from "@/lib/farben";
import { formatMonat, type IsoDatum } from "@/lib/datum";
import { zahlFormat } from "@/lib/intl";
import type { MietverlaufZeitraum } from "@/lib/mietverlauf";

export type DiagrammPunkt = {
  x: IsoDatum;
  /** Jahreswerte als Text (Decimal), null = unbekannt */
  soll: string | null;
  ist: string | null;
  sollText: string;
  istText: string;
  sollUnvollstaendig: boolean;
  istUnvollstaendig: boolean;
  stichtagText: string;
  quelle: string;
  luecke: boolean;
};

export type DiagrammTexte = {
  zeitraeume: Record<MietverlaufZeitraum, string>;
  zeitraum: string;
  istZeigen: string;
  soll: string;
  ist: string;
  stichtag: string;
  quelle: string;
  unvollstaendig: string;
  unbekannt: string;
  keineDaten: string;
  einheit: string;
  luecke: string;
};

const B = 640;
const H = 250;
const RAND = { l: 78, r: 20, o: 14, u: 30 };
const FARBE_SOLL = DIAGRAMM_FARBEN[0];
const FARBE_IST = DIAGRAMM_FARBEN[1];

export function MietverlaufDiagramm({ punkte, ab, sprache, texte: tx }: { punkte: DiagrammPunkt[]; ab: Record<MietverlaufZeitraum, IsoDatum | null>; sprache: string; texte: DiagrammTexte }) {
  const [zeitraum, setZeitraum] = useState<MietverlaufZeitraum>("alle");
  const [mitIst, setMitIst] = useState(false);
  const [aktiv, setAktiv] = useState<number | null>(null);
  const von = ab[zeitraum];
  const sichtbar = punkte.filter((p) => !von || p.x >= von);
  const werte = sichtbar.flatMap((p) => [p.soll, mitIst ? p.ist : null]).filter((w): w is string => w !== null).map(Number);
  const kurz = (w: number) => zahlFormat(sprache, { style: "currency", currency: "EUR", notation: "compact", maximumSignificantDigits: 3 }).format(w);

  const knoepfe = (
    <div className="mb-3 flex flex-wrap items-center gap-3 text-sm print:hidden">
      <div role="group" aria-label={tx.zeitraum} className="inline-flex overflow-hidden rounded-md border border-slate-300">
        {(Object.keys(tx.zeitraeume) as MietverlaufZeitraum[]).map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => setZeitraum(z)}
            aria-pressed={zeitraum === z}
            data-zeitraum={z}
            className={`px-2.5 py-1 ${zeitraum === z ? "bg-slate-800 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {tx.zeitraeume[z]}
          </button>
        ))}
      </div>
      <label className="inline-flex items-center gap-1.5 text-slate-700">
        <input type="checkbox" checked={mitIst} onChange={(e) => setMitIst(e.target.checked)} data-ist-zeigen className="h-4 w-4 rounded border-slate-300" />
        {tx.istZeigen}
      </label>
    </div>
  );
  if (werte.length === 0) {
    return (
      <div data-mietverlauf>
        {knoepfe}
        <p className="py-6 text-sm text-slate-500">{tx.keineDaten}</p>
      </div>
    );
  }

  const xs = sichtbar.map((p) => Date.parse(p.x));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  let yMin = Math.min(...werte);
  let yMax = Math.max(...werte);
  const spanne = yMax - yMin;
  if (spanne === 0) {
    yMin = yMin * 0.9;
    yMax = yMax * 1.1 + 1;
  } else {
    yMin -= spanne * 0.08;
    yMax += spanne * 0.08;
  }
  const px = (d: IsoDatum) => RAND.l + (xMax === xMin ? 0.5 : (Date.parse(d) - xMin) / (xMax - xMin)) * (B - RAND.l - RAND.r);
  const py = (w: number) => RAND.o + (1 - (w - yMin) / (yMax - yMin)) * (H - RAND.o - RAND.u);
  const linien = [0, 1, 2, 3, 4].map((i) => yMin + ((yMax - yMin) * i) / 4);
  const ticksRoh = sichtbar.filter((_, i, l) => l.length <= 7 || i % Math.ceil(l.length / 7) === 0 || i === l.length - 1);
  // Beschriftungen, die zu nah an der letzten stehen, entfallen (sonst überlappen „05/2026“ und „11/2026“)
  const letzterTick = ticksRoh[ticksRoh.length - 1];
  const ticks = ticksRoh.filter((t) => t === letzterTick || px(letzterTick.x) - px(t.x) >= 70);

  // Abschnitte ohne Lücke je Reihe
  const abschnitte = (feld: "soll" | "ist") => {
    const teile: Array<Array<{ x: IsoDatum; y: number }>> = [[]];
    for (const p of sichtbar) {
      const w = p[feld];
      if (w === null || p.luecke) teile.push([]);
      if (w !== null) teile[teile.length - 1].push({ x: p.x, y: Number(w) });
    }
    return teile.filter((t) => t.length > 0);
  };
  const reihen = [{ feld: "soll" as const, farbe: FARBE_SOLL, name: tx.soll }, ...(mitIst ? [{ feld: "ist" as const, farbe: FARBE_IST, name: tx.ist }] : [])];
  const p = aktiv !== null ? sichtbar[aktiv] : null;

  return (
    <div data-mietverlauf className="relative">
      {knoepfe}
      <svg viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img" aria-label={tx.einheit} onMouseLeave={() => setAktiv(null)}>
        {linien.map((w, i) => (
          <g key={i}>
            <line x1={RAND.l} x2={B - RAND.r} y1={py(w)} y2={py(w)} stroke={ACHSE_FARBE.raster} />
            <text x={RAND.l - 6} y={py(w) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
              {kurz(w)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t.x} x={px(t.x)} y={H - 9} textAnchor="middle" fontSize="11" fill={ACHSE_FARBE.text}>
            {formatMonat(t.x, sprache)}
          </text>
        ))}
        {reihen.map((r) => (
          <g key={r.feld} data-reihe={r.feld}>
            {abschnitte(r.feld).map((a, j) => (
              <polyline key={j} fill="none" stroke={r.farbe} strokeWidth="2" strokeDasharray={r.feld === "ist" ? "5 4" : undefined} points={a.map((q) => `${px(q.x)},${py(q.y)}`).join(" ")} />
            ))}
            {sichtbar.map((q, i) => {
              const w = q[r.feld];
              if (w === null) return null;
              const unvollst = r.feld === "soll" ? q.sollUnvollstaendig : q.istUnvollstaendig;
              return (
                <circle
                  key={q.x}
                  cx={px(q.x)}
                  cy={py(Number(w))}
                  r={aktiv === i ? 4.5 : sichtbar.length > 60 ? 1.8 : 3}
                  fill={unvollst ? "var(--color-white)" : r.farbe}
                  stroke={r.farbe}
                  strokeWidth={unvollst ? 1.5 : 0}
                />
              );
            })}
          </g>
        ))}
        {/* unsichtbare Flächen je Punkt für den Tooltip */}
        {sichtbar.map((q, i) => {
          const links = i === 0 ? RAND.l : (px(sichtbar[i - 1].x) + px(q.x)) / 2;
          const rechtsX = i === sichtbar.length - 1 ? B - RAND.r : (px(q.x) + px(sichtbar[i + 1].x)) / 2;
          return (
            <rect key={q.x} x={links} y={RAND.o} width={Math.max(1, rechtsX - links)} height={H - RAND.o - RAND.u} fill="transparent" onMouseEnter={() => setAktiv(i)} data-punkt={q.x}>
              <title>{`${q.stichtagText}: ${tx.soll} ${q.soll === null ? tx.unbekannt : q.sollText}${mitIst ? ` · ${tx.ist} ${q.ist === null ? tx.unbekannt : q.istText}` : ""} · ${tx.quelle}: ${q.quelle}`}</title>
            </rect>
          );
        })}
        {p && <line x1={px(p.x)} x2={px(p.x)} y1={RAND.o} y2={H - RAND.u} stroke={ACHSE_FARBE.null} strokeDasharray="3 3" pointerEvents="none" />}
      </svg>
      {p && (
        <div
          className="pointer-events-none absolute z-10 w-64 rounded-md border border-slate-200 bg-white p-2 text-xs shadow-lg"
          style={{ left: `min(calc(${(px(p.x) / B) * 100}% + 8px), calc(100% - 16rem))`, top: "3rem" }}
          data-tooltip
        >
          <div className="font-medium text-slate-800">
            {tx.stichtag}: {p.stichtagText}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: FARBE_SOLL }} />
            {tx.soll}: {p.soll === null ? tx.unbekannt : p.sollText}
            {p.soll !== null && p.sollUnvollstaendig && <span className="text-amber-700"> ({tx.unvollstaendig})</span>}
          </div>
          {mitIst && (
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: FARBE_IST }} />
              {tx.ist}: {p.ist === null ? tx.unbekannt : p.istText}
              {p.ist !== null && p.istUnvollstaendig && <span className="text-amber-700"> ({tx.unvollstaendig})</span>}
            </div>
          )}
          <div className="mt-1 text-slate-500">
            {tx.quelle}: {p.quelle}
          </div>
          {p.luecke && <div className="mt-1 text-amber-700">{tx.luecke}</div>}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
        {reihen.map((r) => (
          <span key={r.feld} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: r.farbe }} />
            {r.name}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden>
            <circle cx="5" cy="5" r="3.5" fill="var(--color-white)" stroke={FARBE_SOLL} strokeWidth="1.5" />
          </svg>
          {tx.unvollstaendig}
        </span>
      </div>
    </div>
  );
}
