/**
 * Darstellung der Nutzungsarten (Wohnen, Gewerbe, Stellplätze): Marke mit Farbpunkt und der
 * Leerstand-Ring. Farben nur aus src/lib/farben.ts, Texte aus src/i18n.
 */
import { fuelle, type Texte } from "@/i18n";
import { BEDEUTUNG_FARBE, NEUTRAL_FARBE, VERMIETET_FARBE } from "@/lib/farben";
import { dezimal, type Decimal } from "@/lib/geld";
import type { Formatierer } from "@/lib/format";
import type { ArtSummen } from "@/lib/kennzahlen";
import { inFlaeche, NUTZUNGSART_FARBE, NUTZUNGSART_HINTERGRUND, NUTZUNGSARTEN, type Nutzungsart } from "@/lib/nutzungsart";

/** Farbpunkt in der Farbe der Nutzungsart. */
export function NutzungsartPunkt({ art, gross = false }: { art: Nutzungsart; gross?: boolean }) {
  return <span aria-hidden className={`inline-block shrink-0 rounded-full ${gross ? "h-3 w-3" : "h-2 w-2"}`} style={{ background: NUTZUNGSART_FARBE[art] }} />;
}

/** Kleine Marke „● Gewerbe“ in der Farbe der Nutzungsart. `mehrzahl` nimmt den Gruppennamen (Wohnen statt Wohnung). */
export function NutzungsartMarke({ art, t, mehrzahl = false }: { art: Nutzungsart; t: Texte; mehrzahl?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ background: NUTZUNGSART_HINTERGRUND[art], color: NUTZUNGSART_FARBE[art] }}
    >
      <NutzungsartPunkt art={art} />
      <span className="text-slate-700">{mehrzahl ? t.nutzungsarten[art] : t.einheitArten[art]}</span>
    </span>
  );
}

/**
 * Menge einer Nutzungsart: Fläche in m²; bei Stellplätzen zusätzlich die Stückzahl („180 m² · 12 Stück“),
 * ohne erfasste Fläche nur die Stückzahl.
 */
export function mengeText(art: Nutzungsart, flaeche: Decimal, anzahl: number, t: Texte, f: Formatierer): string {
  if (inFlaeche(art)) return f.flaeche(flaeche);
  if (flaeche.isZero()) return `${anzahl} ${t.nutzung.stueck}`;
  return fuelle(t.nutzung.stellplatzMenge, { flaeche: f.flaeche(flaeche), anzahl });
}

/** Text zum Leerstand einer Nutzungsart: „3 von 40 leer (180 m² von 2.500 m²)“. */
export function leerText(art: Nutzungsart, a: ArtSummen, t: Texte, f: Formatierer): string {
  const menge = inFlaeche(art) || !a.flaeche.isZero()
    ? fuelle(t.nutzung.leerFlaecheMenge, { leer: f.flaeche(a.leerFlaeche), gesamt: f.flaeche(a.flaeche) })
    : fuelle(t.nutzung.leerStueckMenge, { leer: a.leereEinheiten, gesamt: a.einheiten });
  return fuelle(t.nutzung.kreisEintrag, { art: t.nutzungsarten[art], leer: a.leereEinheiten, gesamt: a.einheiten, menge });
}

type RingTeil = { schluessel: string; farbe: string; anteil: number; text: string; legende: string };

/** Anteil in Prozentpunkten (Decimal) oder null, wenn der Nenner 0 bzw. unbekannt ist. */
function anteilProzent(zaehler: Decimal, nenner: Decimal): Decimal | null {
  return nenner.isZero() ? null : zaehler.div(nenner).times(100);
}

/**
 * Daten für den Leerstand-Ring: äußerer Ring = gesamte Wohn- und Gewerbefläche (vermietet in
 * neutraler Farbe, Leerstand je Nutzungsart in ihrer Farbe). Stellplätze zählen in Stück und
 * haben keine Fläche in der Leerstandsquote; sie stehen deshalb als schmaler innerer Ring
 * (leer/vermietet nach Stück) daneben, ebenfalls in ihrer festen Farbe.
 * Die Anteile werden mit Decimal gerechnet; nur die Zeichnung nutzt Gleitkommazahlen.
 */
export function leerstandRing(nachArt: Record<Nutzungsart, ArtSummen>, t: Texte, f: Formatierer) {
  const tn = t.nutzung;
  const flaechenArten = NUTZUNGSARTEN.filter((a) => inFlaeche(a) && nachArt[a].einheiten > 0);
  const gesamt = flaechenArten.reduce((s, a) => s.plus(nachArt[a].flaeche), dezimal(0));
  const leer = flaechenArten.reduce((s, a) => s.plus(nachArt[a].leerFlaeche), dezimal(0));
  const quote = anteilProzent(leer, gesamt);
  const aussen: RingTeil[] = [];
  if (quote) {
    const vermietet = gesamt.minus(leer);
    const pv = anteilProzent(vermietet, gesamt)!;
    const tv = fuelle(tn.ringEintrag, { name: tn.ringVermietet, prozent: f.prozent(pv, 1), menge: f.flaeche(vermietet) });
    aussen.push({ schluessel: "vermietet", farbe: VERMIETET_FARBE, anteil: pv.toNumber() / 100, text: tv, legende: tv });
    for (const a of flaechenArten) {
      const lf = nachArt[a].leerFlaeche;
      if (lf.isZero()) continue;
      const p = anteilProzent(lf, gesamt)!;
      const name = fuelle(tn.ringLeerArt, { art: t.nutzungsarten[a] });
      const text = fuelle(tn.ringEintrag, { name, prozent: f.prozent(p, 1), menge: f.flaeche(lf) });
      aussen.push({ schluessel: a, farbe: NUTZUNGSART_FARBE[a], anteil: p.toNumber() / 100, text: `${text} (${leerText(a, nachArt[a], t, f)})`, legende: text });
    }
  }
  const sp = nachArt.STELLPLATZ;
  let innen: RingTeil[] = [];
  if (sp.einheiten > 0) {
    // nach m²; Stellplätze ohne erfasste Fläche ersatzweise nach Stück
    const nachFlaeche = !sp.flaeche.isZero();
    const p = nachFlaeche ? anteilProzent(sp.leerFlaeche, sp.flaeche)! : anteilProzent(dezimal(sp.leereEinheiten), dezimal(sp.einheiten))!;
    const menge = nachFlaeche
      ? `${fuelle(tn.leerFlaecheMenge, { leer: f.flaeche(sp.leerFlaeche), gesamt: f.flaeche(sp.flaeche) })} · ${fuelle(tn.leerStueckMenge, { leer: sp.leereEinheiten, gesamt: sp.einheiten })}`
      : fuelle(tn.leerStueckMenge, { leer: sp.leereEinheiten, gesamt: sp.einheiten });
    const text = fuelle(tn.ringStellplatz, { menge, prozent: f.prozent(p, 1) });
    innen = [
      { schluessel: "sp-vermietet", farbe: VERMIETET_FARBE, anteil: 1 - p.toNumber() / 100, text, legende: text },
      { schluessel: "sp-leer", farbe: NUTZUNGSART_FARBE.STELLPLATZ, anteil: p.toNumber() / 100, text, legende: text },
    ].filter((x) => x.anteil > 0);
  }
  return { quote, aussen, innen, stellplaetze: sp.einheiten > 0 ? innen[0]?.legende ?? null : null, keinLeerstand: quote !== null && leer.isZero() };
}

/** Ein Ring aus Teilstücken (stroke-dasharray), Start oben, im Uhrzeigersinn; jedes Teilstück mit Tooltip. */
function Ring({ teile, r, breite, mitte }: { teile: RingTeil[]; r: number; breite: number; mitte: number }) {
  const umfang = 2 * Math.PI * r;
  const luecke = teile.length > 1 ? Math.min(1, umfang * 0.004) : 0;
  const starts = teile.map((_, i) => teile.slice(0, i).reduce((s, x) => s + x.anteil * umfang, 0));
  return (
    <g transform={`rotate(-90 ${mitte} ${mitte})`}>
      {teile.map((x, i) => {
        const laenge = Math.max(0, x.anteil * umfang - luecke);
        const el = (
          <circle
            key={x.schluessel}
            cx={mitte}
            cy={mitte}
            r={r}
            fill="none"
            stroke={x.farbe}
            strokeWidth={breite}
            strokeDasharray={`${laenge} ${umfang - laenge}`}
            strokeDashoffset={-starts[i]}
            data-ring-teil={x.schluessel}
          >
            <title>{x.text}</title>
          </circle>
        );
        return el;
      })}
    </g>
  );
}

/**
 * Leerstand als Ring (Donut) über die gesamte Wohn- und Gewerbefläche: vermietet neutral,
 * leer je Nutzungsart farbig, Leerstandsquote in der Mitte; Stellplätze als innerer Ring nach
 * Stück. Ohne Leerstand ein voller Ring „vermietet“ mit Hinweis „kein Leerstand“, ohne bekannte
 * Fläche ein gestrichelter Ring „unbekannt“. Tooltip je Teilstück.
 */
export function LeerstandKreis({
  nachArt,
  t,
  f,
  groesse = 44,
  legende = false,
}: {
  nachArt: Record<Nutzungsart, ArtSummen>;
  t: Texte;
  f: Formatierer;
  groesse?: number;
  legende?: boolean;
}) {
  const tn = t.nutzung;
  const d = leerstandRing(nachArt, t, f);
  const mitte = groesse / 2;
  const klein = groesse < 32;
  const breite = klein ? Math.max(3, groesse * 0.22) : groesse * 0.14;
  const rAussen = mitte - breite / 2 - 0.5;
  const innenBreite = breite * 0.45;
  const rInnen = rAussen - breite / 2 - innenBreite / 2 - (klein ? 0.5 : 2);
  const zeigeInnen = d.innen.length > 0 && !klein;
  const titel = [
    tn.ringTitel,
    d.quote === null ? tn.ringUnbekannt : `${tn.ringMitte}: ${f.prozent(d.quote, 1)}${d.keinLeerstand ? ` (${tn.kreisLeer})` : ""}`,
    ...d.aussen.map((x) => x.text),
    ...(d.stellplaetze ? [d.stellplaetze] : []),
  ].join("\n");
  const kreis = (
    <svg width={groesse} height={groesse} viewBox={`0 0 ${groesse} ${groesse}`} role="img" aria-label={titel} className="shrink-0" data-leerstand-kreis>
      <title>{titel}</title>
      {d.quote === null ? (
        <circle cx={mitte} cy={mitte} r={rAussen} fill="none" stroke={NEUTRAL_FARBE} strokeWidth={Math.max(1, breite / 3)} strokeDasharray="3 3" />
      ) : (
        <Ring teile={d.aussen} r={rAussen} breite={breite} mitte={mitte} />
      )}
      {zeigeInnen && <Ring teile={d.innen} r={rInnen} breite={innenBreite} mitte={mitte} />}
      {!klein && groesse >= 56 && (
        <text x={mitte} y={mitte} textAnchor="middle" dominantBaseline="central" fontSize={groesse * 0.16} fontWeight={600} fill={BEDEUTUNG_FARBE.summe} className="tabular-nums">
          {d.quote === null ? "?" : f.prozent(d.quote, 1)}
        </text>
      )}
    </svg>
  );
  if (!legende) return kreis;
  return (
    <div className="flex min-w-0 items-start gap-3" data-leerstand-ring>
      {kreis}
      <ul className="min-w-0 space-y-0.5 text-xs text-slate-600">
        {groesse < 56 && (
          <li className="font-medium text-slate-700">
            {tn.ringMitte}: {d.quote === null ? tn.ringUnbekannt : f.prozent(d.quote, 1)}
          </li>
        )}
        {d.keinLeerstand && <li className="font-medium text-slate-700">{tn.kreisLeer}</li>}
        {d.aussen.map((x) => (
          <li key={x.schluessel} className="flex items-start gap-1.5" title={x.text}>
            <span aria-hidden className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: x.farbe }} />
            <span className="min-w-0 tabular-nums">{x.legende}</span>
          </li>
        ))}
        {d.stellplaetze && (
          <li className="flex items-start gap-1.5" title={`${d.stellplaetze} · ${tn.ringInnen}`}>
            <span aria-hidden className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: NUTZUNGSART_FARBE.STELLPLATZ }} />
            <span className="min-w-0 tabular-nums">{d.stellplaetze}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Tabellenzelle Leerstand: Quote (nach Fläche) und ein Mini-Ring mit dem echten Anteil. */
export function LeerstandZelle({ quote, nachArt, t, f }: { quote: string; nachArt: Record<Nutzungsart, ArtSummen>; t: Texte; f: Formatierer }) {
  return (
    <span className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
      <span>{quote}</span>
      <LeerstandKreis nachArt={nachArt} t={t} f={f} groesse={20} />
    </span>
  );
}

/** Flächen je Nutzungsart als kurze Zeilen: „Wohnen 2.500 m²“, „Gewerbe 320 m²“, „Stellplätze 150 m² · 12 Stück“. */
export function FlaechenJeArt({ nachArt, t, f, waagerecht = false }: { nachArt: Record<Nutzungsart, ArtSummen>; t: Texte; f: Formatierer; waagerecht?: boolean }) {
  const arten = NUTZUNGSARTEN.filter((a) => nachArt[a].einheiten > 0);
  return (
    <span className={waagerecht ? "inline-flex flex-wrap gap-x-3 gap-y-0.5" : "inline-flex flex-col items-end gap-0.5"}>
      {arten.map((a) => (
        <span key={a} className="inline-flex items-center gap-1.5 whitespace-nowrap" title={t.nutzungsarten[a]}>
          <NutzungsartPunkt art={a} />
          {waagerecht && `${t.nutzungsarten[a]} `}
          {mengeText(a, nachArt[a].flaeche, nachArt[a].einheiten, t, f)}
        </span>
      ))}
    </span>
  );
}
