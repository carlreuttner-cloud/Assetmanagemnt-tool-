import { fuelle, type Texte } from "@/i18n";
import { ACHSE_FARBE, BEDEUTUNG_FARBE, DIAGRAMM_FARBEN, KARTEN_FARBE, NEUTRAL_FARBE } from "@/lib/farben";
import { KARTE, UMRISS, kartenPunkt } from "@/lib/maerkte";

export interface KartenStadt {
  schluessel: string;
  name: string;
  haeuser: number;
  breite: number;
  laenge: number;
  mitMarktmiete: boolean;
}

/** Übersichtskarte ohne fremde Kartendienste: grober Umriss Deutschlands und ein Kreis je Stadt (Größe = Anzahl Häuser). */
export function MarktKarte({ staedte, t }: { staedte: KartenStadt[]; t: Texte }) {
  const tm = t.maerkte;
  const umriss = UMRISS.map(([l, b]) => kartenPunkt(l, b)).map((p) => `${p.x},${p.y}`).join(" ");
  const max = Math.max(1, ...staedte.map((s) => s.haeuser));
  return (
    <figure data-markt-karte>
      <svg viewBox={`0 0 ${KARTE.breite} ${KARTE.hoehe}`} className="h-auto w-full max-w-md" role="img" aria-label={fuelle(tm.karteAria, { anzahl: staedte.length })}>
        <polygon points={umriss} fill={KARTEN_FARBE.land} stroke={NEUTRAL_FARBE} strokeWidth={1.5} strokeLinejoin="round" />
        {[...staedte]
          .sort((a, b) => b.haeuser - a.haeuser)
          .map((s) => {
            const p = kartenPunkt(s.laenge, s.breite);
            const r = 5 + 11 * Math.sqrt(s.haeuser / max);
            return (
              <a key={s.schluessel} href={`#stadt-${encodeURIComponent(s.schluessel)}`}>
                <title>{fuelle(tm.karteTitel, { stadt: s.name, haeuser: s.haeuser })}</title>
                <circle cx={p.x} cy={p.y} r={r} fill={DIAGRAMM_FARBEN[1]} fillOpacity={0.55} stroke={s.mitMarktmiete ? BEDEUTUNG_FARBE.gut : KARTEN_FARBE.schrift} strokeWidth={s.mitMarktmiete ? 2.5 : 1} />
                <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill={KARTEN_FARBE.schrift}>
                  {s.haeuser}
                </text>
                <text x={p.x + r + 3} y={p.y + 3.5} fontSize={10} fill={ACHSE_FARBE.text}>
                  {s.name}
                </text>
              </a>
            );
          })}
      </svg>
      <figcaption className="mt-1 text-xs text-slate-500">{tm.karteHinweis}</figcaption>
    </figure>
  );
}
