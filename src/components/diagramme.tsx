/**
 * Schlanke SVG-Diagramme (Server-Komponenten, keine Bibliothek). Werte kommen als Decimal und
 * werden nur für die Zeichenposition in Bildschirmkoordinaten umgerechnet. Liniendiagramme nutzen die
 * gemeinsame Komponente `LinienDiagramm` (Legende zum Ein-/Ausblenden, Hervorheben, Tooltip).
 */
import type { Decimal } from "@/lib/geld";
import type { IsoDatum } from "@/lib/datum";
import { STANDARD_SPRACHE, texte } from "@/i18n";
import { DiagrammTipp } from "./diagramm-tipp";
import { LinienDiagramm, type DiagrammReihe, type LegendenEintrag } from "./linien-diagramm";
import { skala, type AchsenFormat } from "@/lib/diagramm-skala";

/** Allgemeine Diagrammfarben, zentral in src/lib/farben.ts. */
import { ACHSE_FARBE, BEDEUTUNG_FARBE, DIAGRAMM_FARBEN, ENTWURF_FARBE, linienStil, type LinienSymbol } from "@/lib/farben";
export const FARBEN = DIAGRAMM_FARBEN;

/**
 * Punkte mit y = null sind unbekannt: die Linie wird dort unterbrochen statt auf 0 gezogen.
 * `gruppe` fasst Reihen zu einem Legenden-Eintrag zusammen (z. B. Teilabschnitte einer Hausverwaltung).
 */
export type Reihe = {
  name: string;
  farbe?: string;
  /** Symbol der Linie (Standard: nach Reihenfolge, siehe `linienStil`) */
  symbol?: LinienSymbol;
  punkte: { x: IsoDatum; y: Decimal | null; zusatz?: string[]; unvollstaendig?: boolean }[];
  gestrichelt?: boolean;
  gruppe?: string;
  /** Name in der Legende (Standard: name) */
  legende?: string;
};

const B = 600;
const H = 240;
const RAND = { l: 72, r: 28, o: 12, u: 28 };

export function Liniendiagramm({
  reihen,
  formatY,
  formatX,
  nullLinie = false,
  ab0 = false,
  grenzen = [],
  achse,
  auswahl,
  sprache = STANDARD_SPRACHE,
}: {
  /** waagerechte Grenzlinien (z. B. Covenant-Grenze), gestrichelt mit Beschriftung */
  grenzen?: { name: string; wert: Decimal; farbe?: string }[];
  reihen: Reihe[];
  formatY: (w: Decimal) => string;
  formatX: (d: IsoDatum) => string;
  nullLinie?: boolean;
  /** y-Achse bei 0 beginnen */
  ab0?: boolean;
  /** Format der Achsenwerte wie `formatY`: dann passt sich die y-Achse beim Ausblenden an die sichtbaren Linien an */
  achse?: AchsenFormat;
  /** gemeinsame, gespeicherte Legenden-Auswahl mehrerer Diagramme (siehe LinienDiagramm) */
  auswahl?: string;
  sprache?: string;
}) {
  const alle = reihen.flatMap((r) => r.punkte).filter((p): p is { x: IsoDatum; y: Decimal } => p.y !== null);
  if (alle.length === 0) return null;
  const s = skala(
    alle.map((p) => p.y),
    { ab0, grenzen: grenzen.map((g) => g.wert) },
  )!;
  const zahl = (w: Decimal) => w.toFixed();
  // Farbe und Symbol je Legenden-Gruppe (Teilabschnitte einer Gruppe teilen sie)
  const gruppenListe = [...new Set(reihen.map((r) => r.gruppe ?? r.name))];
  const stile = reihen.map((r) => {
    const i = gruppenListe.indexOf(r.gruppe ?? r.name);
    const erste = reihen.find((x) => (x.gruppe ?? x.name) === (r.gruppe ?? r.name))!;
    return { farbe: r.farbe ?? erste.farbe ?? FARBEN[i % FARBEN.length], symbol: r.symbol ?? erste.symbol ?? linienStil(i).symbol };
  });
  const kReihen: DiagrammReihe[] = reihen.map((r, i) => ({
    schluessel: String(i),
    gruppe: r.gruppe ?? r.name,
    name: r.name,
    farbe: stile[i].farbe,
    symbol: stile[i].symbol,
    gestrichelt: r.gestrichelt,
    punkte: r.punkte.map((p) => ({
      x: p.x,
      y: p.y === null ? null : zahl(p.y),
      text: p.y === null ? undefined : formatY(p.y),
      titel: p.y === null ? [] : [r.name, `${formatX(p.x)}: ${formatY(p.y)}`, ...(p.zusatz ?? [])],
      unvollstaendig: p.unvollstaendig,
    })),
  }));
  const legende: LegendenEintrag[] = [];
  for (const [i, r] of reihen.entries()) {
    const gruppe = r.gruppe ?? r.name;
    if (legende.some((e) => e.gruppe === gruppe)) continue;
    const teile = reihen.filter((x) => (x.gruppe ?? x.name) === gruppe);
    legende.push({ gruppe, name: r.legende ?? r.name, farbe: stile[i].farbe, symbol: stile[i].symbol, gestrichelt: teile.every((x) => x.gestrichelt) });
  }
  return (
    <LinienDiagramm
      reihen={kReihen}
      legende={reihen.length > 1 ? legende : []}
      xTexte={Object.fromEntries([...new Set(alle.map((p) => p.x))].map((x) => [x, formatX(x)]))}
      achse={achse ?? null}
      festeAchse={{ min: zahl(s.min), max: zahl(s.max), ticks: s.ticks.map((w) => ({ wert: zahl(w), text: formatY(w) })) }}
      sprache={sprache}
      ab0={ab0}
      nullLinie={nullLinie}
      grenzen={grenzen.map((g) => ({ name: g.name, wert: zahl(g.wert), text: `${g.name}: ${formatY(g.wert)}`, farbe: g.farbe }))}
      auswahl={auswahl}
      texte={texte(sprache).diagramm}
    />
  );
}

export function Legende({ eintraege }: { eintraege: { name: string; farbe: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {eintraege.map((e) => (
        <span key={e.name} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: e.farbe }} />
          {e.name}
        </span>
      ))}
    </div>
  );
}

/** Waagerechte Balken, z. B. für Anteile je Gesellschaft. */
export function Balkendiagramm({ balken, format }: { balken: { name: string; wert: Decimal; farbe?: string; zusatz?: string }[]; format: (w: Decimal) => string }) {
  const max = balken.reduce((m, b) => (b.wert.greaterThan(m) ? b.wert : m), balken[0]?.wert.times(0) ?? null);
  if (!max) return null;
  return (
    <div className="space-y-2">
      {balken.map((b, i) => {
        const breite = max.isZero() ? 0 : Math.max(0, b.wert.dividedBy(max).times(100).toNumber());
        return (
          <div key={b.name} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="truncate text-slate-700">{b.name}</span>
              <span className="shrink-0 tabular-nums text-slate-900">
                {format(b.wert)}
                {b.zusatz && <span className="ml-1 text-xs text-slate-500">{b.zusatz}</span>}
              </span>
            </div>
            <div className="mt-1 h-2 rounded bg-slate-100">
              <div className="h-2 rounded" style={{ width: `${breite}%`, background: b.farbe ?? FARBEN[i % FARBEN.length] }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Senkrechte Säulen je Jahr (z. B. belegte Restschuld). Fehlende Jahre bleiben leer statt 0,
 * Entwürfe sind schraffiert, ein Planwert erscheint als waagerechter Strich.
 */
export function Jahressaeulen({
  jahre,
  format,
  formatKurz,
  legende,
}: {
  jahre: { jahr: number; wert: Decimal | null; entwurf?: boolean; plan?: Decimal | null; titel?: string }[];
  format: (w: Decimal) => string;
  formatKurz: (w: Decimal) => string;
  legende: { beleg: string; entwurf: string; plan: string };
}) {
  if (jahre.length === 0) return null;
  const werte = jahre.flatMap((j) => [j.wert, j.plan ?? null]).filter((w): w is Decimal => w !== null);
  if (werte.length === 0) return null;
  // Skala immer ab 0; negative Werte (z. B. Verluste) zeigen nach unten.
  const null0 = werte[0].times(0);
  const max = werte.reduce((m, w) => (w.greaterThan(m) ? w : m), null0);
  const min = werte.reduce((m, w) => (w.lessThan(m) ? w : m), null0);
  const spanne = max.minus(min);
  const hoehe = H - RAND.o - RAND.u;
  const y = (w: Decimal) => RAND.o + hoehe - (spanne.isZero() ? 0 : w.minus(min).dividedBy(spanne).toNumber()) * hoehe;
  const breite = (B - RAND.l - RAND.r) / jahre.length;
  const linien = [0, 1, 2, 3, 4].map((i) => min.plus(spanne.times(i).dividedBy(4)));
  const farbe = FARBEN[0];
  const mitPlan = jahre.some((j) => j.plan);
  const mitEntwurf = jahre.some((j) => j.entwurf);
  return (
    <div>
      <DiagrammTipp>
        <svg viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img">
          <defs>
            <pattern id="schraffur" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={ENTWURF_FARBE.schraffur} />
              <line x1="0" y1="0" x2="0" y2="6" stroke={farbe} strokeWidth="2" />
            </pattern>
          </defs>
          {linien.map((w, i) => (
            <g key={i}>
              <line x1={RAND.l} x2={B - RAND.r} y1={y(w)} y2={y(w)} stroke={ACHSE_FARBE.raster} />
              <text x={RAND.l - 6} y={y(w) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
                {formatKurz(w)}
              </text>
            </g>
          ))}
          {min.lessThan(0) && <line x1={RAND.l} x2={B - RAND.r} y1={y(null0)} y2={y(null0)} stroke={ACHSE_FARBE.null} />}
          {jahre.map((j, i) => {
            const x0 = RAND.l + i * breite + breite * 0.2;
            const b = breite * 0.6;
            return (
              <g key={j.jahr}>
                {j.wert !== null ? (
                  <rect
                    x={x0}
                    y={Math.min(y(j.wert), y(null0))}
                    width={b}
                    height={Math.abs(y(null0) - y(j.wert))}
                    fill={j.entwurf ? "url(#schraffur)" : j.wert.isNegative() ? BEDEUTUNG_FARBE.negativ : farbe}
                    stroke={j.wert.isNegative() ? BEDEUTUNG_FARBE.negativ : farbe}
                    tabIndex={0}
                    aria-label={`${j.jahr}: ${format(j.wert)}${j.titel ? ` · ${j.titel}` : ""}`}
                    data-tip={[String(j.jahr), format(j.wert), ...(j.titel ? [j.titel] : []), ...(j.plan ? [`${legende.plan}: ${format(j.plan)}`] : [])].join("\n")}
                  />
                ) : (
                  <text x={x0 + b / 2} y={y(null0) - 4} textAnchor="middle" fontSize="12" fill={ACHSE_FARBE.null}>
                    –
                  </text>
                )}
                {j.plan && <line x1={x0 - 4} x2={x0 + b + 4} y1={y(j.plan)} y2={y(j.plan)} stroke={FARBEN[2]} strokeWidth="2" strokeDasharray="4 3" />}
                <text x={x0 + b / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={ACHSE_FARBE.text}>
                  {j.jahr}
                </text>
              </g>
            );
          })}
        </svg>
      </DiagrammTipp>
      <Legende
        eintraege={[{ name: legende.beleg, farbe }, ...(mitEntwurf ? [{ name: legende.entwurf, farbe: ENTWURF_FARBE.legende }] : []), ...(mitPlan ? [{ name: legende.plan, farbe: FARBEN[2] }] : [])]}
      />
    </div>
  );
}

/** Einfache Säulen mit Beschriftung je Säule (z. B. Fälligkeiten je Jahr). Unbekannte Werte erscheinen als „?“. */
export function Saeulen({
  saeulen,
  format,
  formatKurz,
  unbekannt,
}: {
  saeulen: { name: string; wert: Decimal | null; farbe?: string; titel?: string }[];
  format: (w: Decimal) => string;
  formatKurz: (w: Decimal) => string;
  unbekannt: string;
}) {
  const bekannt = saeulen.flatMap((s) => (s.wert === null ? [] : [s.wert]));
  if (saeulen.length === 0 || bekannt.length === 0) return null;
  const null0 = bekannt[0].times(0);
  const max = bekannt.reduce((m, w) => (w.greaterThan(m) ? w : m), null0);
  const min = bekannt.reduce((m, w) => (w.lessThan(m) ? w : m), null0);
  const spanne = max.minus(min);
  const hoehe = H - RAND.o - RAND.u - 14;
  const y = (w: Decimal) => RAND.o + 14 + hoehe - (spanne.isZero() ? 0 : w.minus(min).dividedBy(spanne).toNumber()) * hoehe;
  const breite = (B - RAND.l - RAND.r) / saeulen.length;
  const linien = [0, 1, 2, 3, 4].map((i) => min.plus(spanne.times(i).dividedBy(4)));
  return (
    <DiagrammTipp>
      <svg viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img">
        {linien.map((w, i) => (
          <g key={i}>
            <line x1={RAND.l} x2={B - RAND.r} y1={y(w)} y2={y(w)} stroke={ACHSE_FARBE.raster} />
            <text x={RAND.l - 6} y={y(w) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
              {formatKurz(w)}
            </text>
          </g>
        ))}
        {saeulen.map((s, i) => {
          const bb = Math.min(72, breite * 0.7);
          const x0 = RAND.l + i * breite + (breite - bb) / 2;
          return (
            <g key={s.name}>
              {s.wert === null ? (
                <text
                  x={x0 + bb / 2}
                  y={y(null0) - 6}
                  textAnchor="middle"
                  fontSize="14"
                  fill={BEDEUTUNG_FARBE.warnung}
                  tabIndex={0}
                  aria-label={`${s.titel ?? s.name}: ${unbekannt}`}
                  data-tip={`${s.titel ?? s.name}\n${unbekannt}`}
                >
                  ?
                </text>
              ) : (
                <>
                  <rect
                    x={x0}
                    y={Math.min(y(s.wert), y(null0))}
                    width={bb}
                    height={Math.max(1, Math.abs(y(s.wert) - y(null0)))}
                    fill={s.farbe ?? FARBEN[0]}
                    tabIndex={0}
                    aria-label={`${s.titel ?? s.name}: ${format(s.wert)}`}
                    data-tip={`${s.titel ?? s.name}\n${format(s.wert)}`}
                  />
                  {saeulen.length <= 12 && (
                    <text x={x0 + bb / 2} y={Math.min(y(s.wert), y(null0)) - 4} textAnchor="middle" fontSize="10" fill={ACHSE_FARBE.text}>
                      {formatKurz(s.wert)}
                    </text>
                  )}
                </>
              )}
              <text x={x0 + bb / 2} y={H - 8} textAnchor="middle" fontSize="10" fill={ACHSE_FARBE.text}>
                {s.name}
              </text>
            </g>
          );
        })}
      </svg>
    </DiagrammTipp>
  );
}

export type WasserfallSchritt = {
  name: string;
  titel: string;
  wert: Decimal | null;
  /** start: Balken ab 0; abzug/verteilung: hängt am laufenden Stand; summe: Zwischensumme ab 0 */
  art: "start" | "abzug" | "summe" | "verteilung";
  /** Unbekannter Schritt, der den laufenden Stand nicht unterbricht (z. B. fehlende Bewirtschaftungskosten in der Mietbrücke) */
  ohneWirkung?: boolean;
};

/** Beschriftung unter schmalen Balken: bei Platzmangel an Leerzeichen auf höchstens zwei Zeilen umbrechen. */
function zeilen(text: string, breite: number): string[] {
  const max = Math.max(6, Math.floor(breite / 5.5));
  if (text.length <= max || !text.includes(" ")) return [text];
  const woerter = text.split(" ");
  let erste = woerter[0];
  let k = 1;
  while (k < woerter.length - 1 && `${erste} ${woerter[k]}`.length <= max) erste = `${erste} ${woerter[k++]}`;
  return [erste, woerter.slice(k).join(" ")];
}

/**
 * Waterfall-Diagramm: Abzüge hängen am laufenden Stand. Ist ein Schritt unbekannt, sind auch alle
 * folgenden Positionen unbekannt; sie werden als „?“ gezeigt statt mit 0 weitergerechnet.
 */
export function Wasserfall({ schritte, format, formatKurz, unbekannt }: { schritte: WasserfallSchritt[]; format: (w: Decimal) => string; formatKurz: (w: Decimal) => string; unbekannt: string }) {
  if (schritte.length === 0) return null;
  const balken: Array<{ s: WasserfallSchritt; von: Decimal; bis: Decimal } | { s: WasserfallSchritt; von: null; bis: null }> = [];
  let stand: Decimal | null = null;
  for (const s of schritte) {
    if (s.wert === null && s.ohneWirkung) {
      balken.push({ s, von: null, bis: null });
      continue;
    }
    if (s.wert === null || (s.art !== "start" && stand === null)) {
      balken.push({ s, von: null, bis: null });
      stand = null;
      continue;
    }
    if (s.art === "start") {
      balken.push({ s, von: s.wert.times(0), bis: s.wert });
      stand = s.wert;
    } else if (s.art === "summe") {
      balken.push({ s, von: s.wert.times(0), bis: s.wert });
      stand = s.wert;
    } else {
      const neu: Decimal = stand!.minus(s.wert);
      balken.push({ s, von: neu, bis: stand! });
      stand = neu;
    }
  }
  const werte = balken.flatMap((b) => (b.von === null ? [] : [b.von, b.bis]));
  if (werte.length === 0) return null;
  const null0 = werte[0].times(0);
  const max = werte.reduce((m, w) => (w.greaterThan(m) ? w : m), null0);
  const min = werte.reduce((m, w) => (w.lessThan(m) ? w : m), null0);
  const spanne = max.minus(min);
  const hoehe = H - RAND.o - RAND.u;
  const y = (w: Decimal) => RAND.o + hoehe - (spanne.isZero() ? 0 : w.minus(min).dividedBy(spanne).toNumber()) * hoehe;
  const breite = (B - RAND.l - RAND.r) / balken.length;
  const linien = [0, 1, 2, 3, 4].map((i) => min.plus(spanne.times(i).dividedBy(4)));
  const farbe = (art: WasserfallSchritt["art"]) => (art === "abzug" ? BEDEUTUNG_FARBE.negativ : art === "summe" ? BEDEUTUNG_FARBE.summe : art === "verteilung" ? FARBEN[1] : FARBEN[0]);
  return (
    <DiagrammTipp>
      <svg viewBox={`0 0 ${B} ${H}`} className="h-auto w-full" role="img">
        {linien.map((w, i) => (
          <g key={i}>
            <line x1={RAND.l} x2={B - RAND.r} y1={y(w)} y2={y(w)} stroke={ACHSE_FARBE.raster} />
            <text x={RAND.l - 6} y={y(w) + 4} textAnchor="end" fontSize="11" fill={ACHSE_FARBE.text}>
              {formatKurz(w)}
            </text>
          </g>
        ))}
        {min.lessThan(0) && <line x1={RAND.l} x2={B - RAND.r} y1={y(null0)} y2={y(null0)} stroke={ACHSE_FARBE.null} />}
        {balken.map((b, i) => {
          const x0 = RAND.l + i * breite + breite * 0.15;
          const bb = breite * 0.7;
          return (
            <g key={b.s.name}>
              {b.von === null ? (
                <text
                  x={x0 + bb / 2}
                  y={y(null0) - 6}
                  textAnchor="middle"
                  fontSize="14"
                  fill={BEDEUTUNG_FARBE.warnung}
                  tabIndex={0}
                  aria-label={`${b.s.titel}: ${unbekannt}`}
                  data-tip={`${b.s.titel}\n${unbekannt}`}
                >
                  ?
                </text>
              ) : (
                <rect
                  x={x0}
                  y={Math.min(y(b.von), y(b.bis))}
                  width={bb}
                  height={Math.max(1, Math.abs(y(b.bis) - y(b.von)))}
                  fill={farbe(b.s.art)}
                  tabIndex={0}
                  aria-label={`${b.s.titel}: ${format(b.s.wert!)}`}
                  data-tip={`${b.s.titel}\n${format(b.s.wert!)}`}
                />
              )}
              <text x={x0 + bb / 2} y={H - 8} textAnchor="middle" fontSize="10" fill={ACHSE_FARBE.text}>
                {zeilen(b.s.name, breite).map((z, j, alle) => (
                  <tspan key={j} x={x0 + bb / 2} y={H - 8 - (alle.length - 1 - j) * 11}>
                    {z}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </DiagrammTipp>
  );
}
