/**
 * Darstellung der Rückstandsentwicklung: Marke mit Pfeil, Farbe und Tooltip sowie ein kleiner
 * Verlauf (Sparkline) der letzten 12 Monate. Server-Komponenten ohne JavaScript im Browser.
 */
import { fuelle, type Texte } from "@/i18n";
import { formatMonat, type IsoDatum } from "@/lib/datum";
import { ACHSE_FARBE, RUECKSTAND_FARBE } from "@/lib/farben";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { entwicklungPfeil, entwicklungTon, type Entwicklung, type RueckstandEntwicklung } from "@/lib/rueckstand";

const mitVorzeichen = (d: Decimal, text: string) => (d.greaterThan(0) ? `+${text}` : text);

/** Tooltip mit beiden Werten, Stichtagen und Quellen. */
export function entwicklungTooltip(e: RueckstandEntwicklung, grund: string, t: Texte, f: Formatierer): string {
  const tr = t.rueckstaende;
  const wert = (b: Decimal | null) => (b === null ? tr.unbekannt : f.betrag(b));
  const teile = [
    fuelle(tr.tooltip, {
      entwicklung: tr.entwicklungen[e.entwicklung],
      vergleichDatum: e.vergleich.stichtag ? f.datum(e.vergleich.stichtag) : e.vergleichMonat ? formatMonat(e.vergleichMonat, f.sprache) : "–",
      vergleich: wert(e.vergleich.betrag),
      aktuellDatum: f.datum(e.aktuell.stichtag),
      aktuell: wert(e.aktuell.betrag),
    }),
  ];
  if (e.veraenderung) teile.push(`${tr.veraenderung}: ${mitVorzeichen(e.veraenderung, f.betrag(e.veraenderung))}`);
  if (grund) teile.push(grund);
  teile.push(fuelle(tr.tooltipQuellen, { vergleichQuelle: e.vergleich.quelle ?? "–", aktuellQuelle: e.aktuell.quelle ?? "–" }));
  return teile.join(" · ");
}

/** Marke „▲ gestiegen“, „neu“, „ausgeglichen“ … in der Farbe der Entwicklung. */
export function EntwicklungMarke({ entwicklung, titel, t, kurz = false }: { entwicklung: Entwicklung; titel: string; t: Texte; kurz?: boolean }) {
  const farbe = RUECKSTAND_FARBE[entwicklungTon(entwicklung)];
  const neu = entwicklung === "neu" || entwicklung === "ausgeglichen";
  return (
    <span
      className={`inline-flex items-baseline gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs ring-1 ring-inset ${neu ? "font-semibold uppercase tracking-wide" : ""}`}
      style={{ color: farbe.text, backgroundColor: farbe.hintergrund, ["--tw-ring-color" as string]: farbe.rand }}
      title={titel}
      data-entwicklung={entwicklung}
    >
      <span aria-hidden className="text-[0.65rem]">
        {entwicklungPfeil(entwicklung)}
      </span>
      {!kurz || neu ? <span>{t.rueckstaende.entwicklungen[entwicklung]}</span> : <span className="sr-only">{t.rueckstaende.entwicklungen[entwicklung]}</span>}
    </span>
  );
}

/** Kleiner Verlauf der letzten 12 Monate; unbekannte Monate als Lücke, Linie in der Farbe der Entwicklung. */
export function RueckstandVerlauf({ verlauf, entwicklung, t, f }: { verlauf: Array<{ monat: IsoDatum; betrag: Decimal | null }>; entwicklung: Entwicklung; t: Texte; f: Formatierer }) {
  if (verlauf.length === 0) return <span className="text-xs text-slate-500">–</span>;
  const B = 84;
  const H = 22;
  const max = verlauf.reduce((m, v) => (v.betrag && v.betrag.greaterThan(m) ? v.betrag : m), dezimal(0));
  const x = (i: number) => 2 + (i * (B - 4)) / Math.max(1, verlauf.length - 1);
  const y = (b: Decimal) => (max.isZero() ? H - 2 : H - 2 - b.dividedBy(max).times(H - 4).toNumber());
  // Linienstücke zwischen bekannten Nachbarmonaten (Lücke bei unbekannt)
  const stuecke: string[] = [];
  let aktuell: string[] = [];
  verlauf.forEach((v, i) => {
    if (v.betrag === null) {
      if (aktuell.length) stuecke.push(aktuell.join(" "));
      aktuell = [];
    } else aktuell.push(`${aktuell.length ? "L" : "M"}${x(i).toFixed(1)},${y(v.betrag).toFixed(1)}`);
  });
  if (aktuell.length) stuecke.push(aktuell.join(" "));
  const farbe = RUECKSTAND_FARBE[entwicklungTon(entwicklung)].text;
  const letzter = verlauf.at(-1)!;
  const titel = [
    fuelle(t.rueckstaende.verlaufTitel, { von: formatMonat(verlauf[0].monat, f.sprache), bis: formatMonat(letzter.monat, f.sprache) }),
    ...verlauf.map((v) => `${formatMonat(v.monat, f.sprache)}: ${v.betrag === null ? t.rueckstaende.unbekannt : f.betrag(v.betrag)}`),
  ].join("\n");
  return (
    <svg width={B} height={H} viewBox={`0 0 ${B} ${H}`} role="img" aria-label={titel} data-verlauf>
      <title>{titel}</title>
      <line x1={2} x2={B - 2} y1={H - 2} y2={H - 2} stroke={ACHSE_FARBE.raster} strokeWidth={1} />
      {stuecke.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={farbe} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {verlauf.map((v, i) => (v.betrag === null ? null : <circle key={i} cx={x(i)} cy={y(v.betrag)} r={i === verlauf.length - 1 ? 2 : 0.9} fill={farbe} />))}
    </svg>
  );
}
