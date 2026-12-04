import Link from "next/link";
import type { ReactNode } from "react";
import { Balkendiagramm, Liniendiagramm, Saeulen, Wasserfall, type Reihe } from "@/components/diagramme";
import { Begriff, Unbekannt, type GlossarBegriff } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, KnopfLink, Leer, Marke, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import {
  KLUMPEN_SCHWELLEN,
  MATRIX_SCHWELLEN,
  MATRIX_SPALTEN,
  VERGLEICH_ZEILEN,
  faelligkeiten,
  hausStatus,
  klumpen,
  matrixZeile,
  mietbruecke,
  strengsteGrenzen,
  vergleichDifferenz,
  vergleichWert,
  verlauf,
  verlaufStichtage,
  verteilung,
  zinsSensitivitaet,
  type FaelligkeitJahr,
  type MatrixSpalte,
  type MatrixZelle,
  type VergleichZeile,
  type VerteilungTeil,
} from "@/lib/auswertung";
import type { Auswertung } from "@/lib/daten/auswertung";
import { warnungText } from "@/lib/daten/warnungen";
import { formatMonat, type IsoDatum } from "@/lib/datum";
import { ACHSE_FARBE, BEDEUTUNG_FARBE, DIAGRAMM_FARBEN, KARTEN_FARBE, NEUTRAL_FARBE, NUTZUNGSART_FARBE } from "@/lib/farben";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppenKennzahlen, hausKennzahlen, verkehrswertAm, type Kennzahlen } from "@/lib/kennzahlen";
import { restschuld } from "@/lib/kredit";
import { KARTE, UMRISS, kartenPunkt } from "@/lib/maerkte";
import { jahresNettokaltmiete } from "@/lib/miete";
import { NUTZUNGSARTEN } from "@/lib/nutzungsart";
import { statusWerte, type Ampel } from "@/lib/warnungen";

type Basis = { a: Auswertung; t: Texte; f: Formatierer };

const AMPEL_TON: Record<Ampel, Ton> = { rot: "schlecht", gelb: "warnung", gruen: "gut" };
const AMPEL_FARBE: Record<Ampel, string> = { rot: BEDEUTUNG_FARBE.negativ, gelb: BEDEUTUNG_FARBE.warnung, gruen: BEDEUTUNG_FARBE.gut };

/** Zeile unter jedem Diagramm: Quelle und Stichtag. */
export function Quellenzeile({ quelle, stichtag, t, f }: { quelle: string; stichtag: IsoDatum; t: Texte; f: Formatierer }) {
  return (
    <p className="mt-2 text-xs text-slate-500" data-quellenzeile>
      {fuelle(t.auswertungen.quelle, { quelle, datum: f.datum(stichtag) })}
    </p>
  );
}

/** Kennzahlen des Ausschnitts: auf Hausebene mit Kreditanteilen, sonst als Gruppe. */
export function ausschnittKennzahlen(a: Auswertung): Kennzahlen {
  return a.haus && a.haeuser.length === 1
    ? hausKennzahlen(a.haeuser[0], a.kredite, a.referenzwerte, a.stichtag)
    : gruppenKennzahlen(a.haeuser, a.kredite, a.referenzwerte, a.stichtag);
}

// ---------------------------------------------------------------------------
// Verlauf
// ---------------------------------------------------------------------------

export function VerlaufTeil({ a, t, f }: Basis) {
  const tv = t.auswertungen.verlauf;
  const punkte = verlauf(a.haeuser, a.kredite, a.referenzwerte, verlaufStichtage(a.stichtag, 5), a.haus ? "haus" : "gruppe").filter((p) => p.haeuser > 0);
  const grenzen = strengsteGrenzen(a.covenants);
  const reihe = (name: string, wert: (p: (typeof punkte)[number]) => Decimal | null, farbe: string, gestrichelt = false): Reihe => ({ name, farbe, gestrichelt, punkte: punkte.map((p) => ({ x: p.datum, y: wert(p) })) });
  const jahr = (d: IsoDatum) => `${d.slice(5, 7)}/${d.slice(2, 4)}`;
  const diagramm = (titel: ReactNode, reihen: Reihe[], formatY: (w: Decimal) => string, quelle: string, extra?: { grenze?: { name: string; wert: Decimal } | null; mitGrenzHinweis?: boolean; ab0?: boolean }) => (
    <Karte titel={titel}>
      {reihen.some((r) => r.punkte.some((p) => p.y !== null)) ? (
        <Liniendiagramm reihen={reihen} formatY={formatY} formatX={jahr} ab0={extra?.ab0} grenzen={extra?.grenze ? [extra.grenze] : []} />
      ) : (
        <p className="text-sm text-slate-500">{tv.keinDiagramm}</p>
      )}
      {extra?.mitGrenzHinweis && !extra.grenze && <p className="mt-1 text-xs text-slate-500">{tv.ohneGrenze}</p>}
      <Quellenzeile quelle={quelle} stichtag={a.stichtag} t={t} f={f} />
    </Karte>
  );
  const wert = (w: Decimal | null, text: (d: Decimal) => string) => (w === null ? <Unbekannt t={t} ausrichtung="rechts" /> : text(w));
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        {diagramm(<Begriff k="LTV" t={t}>{tv.ltv}</Begriff>, [reihe(tv.reihen.ltv, (p) => p.ltv, DIAGRAMM_FARBEN[0])], (w) => f.prozent(w, 0), tv.quelleLtv, {
          grenze: grenzen.ltv ? { name: tv.grenzeLtv, wert: grenzen.ltv } : null,
          mitGrenzHinweis: true,
        })}
        {diagramm(<Begriff k="DSCR" t={t}>{tv.dscr}</Begriff>, [reihe(tv.reihen.dscr, (p) => p.dscr, DIAGRAMM_FARBEN[1])], (w) => f.zahl(w, 2), tv.quelleDscr, {
          grenze: grenzen.dscr ? { name: tv.grenzeDscr, wert: grenzen.dscr } : null,
          mitGrenzHinweis: true,
        })}
        {diagramm(tv.wertSchuld, [reihe(tv.reihen.verkehrswert, (p) => p.verkehrswert, DIAGRAMM_FARBEN[0]), reihe(tv.reihen.restschuld, (p) => p.restschuld, DIAGRAMM_FARBEN[4])], (w) => f.betragKurz(w), tv.quelleLtv, { ab0: true })}
        {diagramm(<Begriff k="JNKM" t={t}>{tv.miete}</Begriff>, [reihe(tv.reihen.soll, (p) => p.sollJahr, DIAGRAMM_FARBEN[1]), reihe(tv.reihen.ist, (p) => p.istJahr, DIAGRAMM_FARBEN[2], true)], (w) => f.betragKurz(w), tv.quelleMiete)}
        {diagramm(<Begriff k="Leerstandsquote" t={t}>{tv.leerstand}</Begriff>, [reihe(tv.reihen.leerstand, (p) => p.leerstandQuote, DIAGRAMM_FARBEN[2])], (w) => f.prozent(w, 1), tv.quelleLeerstand, { ab0: true })}
      </div>
      <p className="text-sm text-slate-600">{tv.hinweis}</p>
      <Karte titel={tv.tabelle}>
        <Tabelle>
          <thead>
            <tr>
              <th>{tv.spalten.stichtag}</th>
              <th className={rechts}>{tv.spalten.haeuser}</th>
              <th className={rechts}>{tv.spalten.verkehrswert}</th>
              <th className={rechts}>{tv.spalten.restschuld}</th>
              <th className={rechts}>{tv.spalten.ltv}</th>
              <th className={rechts}>{tv.spalten.dscr}</th>
              <th className={rechts}>{tv.spalten.soll}</th>
              <th className={rechts}>{tv.spalten.ist}</th>
              <th className={rechts}>{tv.spalten.leerstand}</th>
            </tr>
          </thead>
          <tbody>
            {[...punkte].reverse().map((p) => (
              <tr key={p.datum}>
                <td data-sortwert={p.datum}>{f.datum(p.datum)}</td>
                <td className={rechts}>{p.haeuser}</td>
                <td className={rechts} data-sortwert={p.verkehrswert?.toString() ?? ""}>{wert(p.verkehrswert, (d) => f.betragGanz(d))}</td>
                <td className={rechts} data-sortwert={p.restschuld?.toString() ?? ""}>{wert(p.restschuld, (d) => f.betragGanz(d))}</td>
                <td className={rechts} data-sortwert={p.ltv?.toString() ?? ""}>{wert(p.ltv, (d) => f.prozent(d, 1))}</td>
                <td className={rechts} data-sortwert={p.dscr?.toString() ?? ""}>{wert(p.dscr, (d) => f.zahl(d, 2))}</td>
                <td className={rechts} data-sortwert={p.sollJahr?.toString() ?? ""}>{wert(p.sollJahr, (d) => f.betragGanz(d))}</td>
                <td className={rechts} data-sortwert={p.istJahr?.toString() ?? ""}>{wert(p.istJahr, (d) => f.betragGanz(d))}</td>
                <td className={rechts} data-sortwert={p.leerstandQuote?.toString() ?? ""}>{wert(p.leerstandQuote, (d) => f.prozent(d, 1))}</td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </Karte>
    </>
  );
}

// ---------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------

export function KartenTeil({ a, t, f }: Basis) {
  const tk = t.auswertungen.karte;
  const gName = new Map(a.gesellschaften.map((g) => [g.id, g.name]));
  const zeilen = a.haeuser.map((h) => {
    const info = a.hausInfo.get(h.id)!;
    return { h, info, status: hausStatus(h, a.kredite, a.warnungen) };
  });
  // Häuser am selben Punkt (gleiche Stadtmitte) im Kreis versetzen, damit jedes anklickbar bleibt.
  const jePunkt = new Map<string, typeof zeilen>();
  for (const z of zeilen) {
    if (!z.info.lage) continue;
    const s = `${z.info.lage.breite.toFixed(2)}|${z.info.lage.laenge.toFixed(2)}`;
    jePunkt.set(s, [...(jePunkt.get(s) ?? []), z]);
  }
  const punkte = [...jePunkt.values()].flatMap((gruppe) =>
    gruppe.map((z, i) => {
      const p = kartenPunkt(z.info.lage!.laenge, z.info.lage!.breite);
      const r = gruppe.length === 1 ? 0 : 7 + 2.2 * Math.ceil(gruppe.length / 6);
      const w = (2 * Math.PI * i) / gruppe.length;
      return { z, x: p.x + r * Math.cos(w), y: p.y + r * Math.sin(w), beschriftung: i === 0 ? { x: p.x + r + 9, y: p.y + 3.5, text: z.info.ort ?? "" } : null };
    }),
  );
  const ohneLage = zeilen.filter((z) => !z.info.lage);
  const umriss = UMRISS.map(([l, b]) => kartenPunkt(l, b)).map((p) => `${p.x},${p.y}`).join(" ");
  const rang: Record<Ampel, number> = { rot: 0, gelb: 1, gruen: 2 };
  const anzahl = (ampel: Ampel) => zeilen.filter((z) => z.status.ampel === ampel).length;
  return (
    <>
      <Kacheln>
        {(["rot", "gelb", "gruen"] as const).map((ampel) => (
          <Kachel key={ampel} titel={tk.status[ampel]} wert={anzahl(ampel)} ton={AMPEL_TON[ampel]} />
        ))}
      </Kacheln>
      <Karte titel={tk.titel}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,28rem)_1fr]">
          <figure data-haus-karte>
            <svg viewBox={`0 0 ${KARTE.breite} ${KARTE.hoehe}`} className="h-auto w-full max-w-md" role="img" aria-label={fuelle(tk.aria, { anzahl: punkte.length })}>
              <polygon points={umriss} fill={KARTEN_FARBE.land} stroke={NEUTRAL_FARBE} strokeWidth={1.5} strokeLinejoin="round" />
              {punkte.map((p) => p.beschriftung && (
                <text key={`t-${p.z.h.id}`} x={p.beschriftung.x} y={p.beschriftung.y} fontSize={10} fill={ACHSE_FARBE.text}>
                  {p.beschriftung.text}
                </text>
              ))}
              {[...punkte]
                .sort((x, y) => rang[y.z.status.ampel] - rang[x.z.status.ampel])
                .map((p) => (
                  <a key={p.z.h.id} href={a.darfHaeuser ? `/haeuser/${p.z.h.id}` : undefined} data-haus-punkt={p.z.status.ampel}>
                    <title>{fuelle(tk.punktTitel, { haus: p.z.info.bezeichnung, ort: p.z.info.ort ?? "–", status: tk.status[p.z.status.ampel] })}</title>
                    <circle cx={p.x} cy={p.y} r={5} fill={AMPEL_FARBE[p.z.status.ampel]} stroke={KARTEN_FARBE.schrift} strokeWidth={1.2} />
                  </a>
                ))}
            </svg>
            <figcaption className="mt-1 text-xs text-slate-500">{tk.lageHinweis}</figcaption>
          </figure>
          <div className="space-y-3 text-sm text-slate-600">
            <p>{tk.legende}</p>
            <ul className="space-y-1">
              {(["rot", "gelb", "gruen"] as const).map((ampel) => (
                <li key={ampel} className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded-full" style={{ background: AMPEL_FARBE[ampel] }} />
                  {tk.status[ampel]}: {anzahl(ampel)}
                </li>
              ))}
            </ul>
            {ohneLage.length > 0 && <p className="text-amber-700">{fuelle(tk.ohneLage, { namen: ohneLage.map((z) => z.info.bezeichnung).join(", ") })}</p>}
            <Quellenzeile quelle={tk.quelle} stichtag={a.stichtag} t={t} f={f} />
          </div>
        </div>
      </Karte>
      <Karte titel={tk.liste}>
        <Tabelle>
          <thead>
            <tr>
              <th>{tk.spalten.haus}</th>
              <th>{tk.spalten.ort}</th>
              <th>{tk.spalten.gesellschaft}</th>
              <th>{tk.spalten.status}</th>
              <th>{tk.spalten.gruende}</th>
            </tr>
          </thead>
          <tbody>
            {[...zeilen]
              .sort((x, y) => rang[x.status.ampel] - rang[y.status.ampel] || x.info.bezeichnung.localeCompare(y.info.bezeichnung, "de"))
              .map((z) => (
                <tr key={z.h.id}>
                  <td>{a.darfHaeuser ? <Link href={`/haeuser/${z.h.id}`} className="font-medium text-teal-700 hover:underline">{z.info.bezeichnung}</Link> : z.info.bezeichnung}</td>
                  <td>{z.info.ort ?? <Unbekannt t={t} />}</td>
                  <td>{gName.get(z.h.gesellschaftId)}</td>
                  <td data-sortwert={String(2 - rang[z.status.ampel])}>
                    <Marke ton={AMPEL_TON[z.status.ampel]}>{tk.status[z.status.ampel]}</Marke>
                  </td>
                  <td className="text-sm text-slate-600">
                    {z.status.warnungen.length === 0
                      ? tk.keineGruende
                      : z.status.warnungen.map((w, i) => <div key={i}>{`${t.uebersicht.arten[w.art]}: ${warnungText(w, t, f, a.stichtag)}`}</div>)}
                  </td>
                </tr>
              ))}
          </tbody>
        </Tabelle>
      </Karte>
    </>
  );
}

// ---------------------------------------------------------------------------
// Ampel-Matrix
// ---------------------------------------------------------------------------

const MATRIX_BEGRIFF: Partial<Record<MatrixSpalte, GlossarBegriff>> = { ltv: "LTV", dscr: "DSCR", leerstand: "Leerstandsquote" };

export function AmpelTeil({ a, t, f }: Basis) {
  const ta = t.auswertungen.ampel;
  const zeilen = a.gesellschaften
    .map((g) => {
      const hs = a.haeuser.filter((h) => h.gesellschaftId === g.id);
      const ks = a.kredite.filter((k) => k.gesellschaftId === g.id);
      const kIds = new Set(ks.map((k) => k.id));
      const cov = a.covenants.filter((c) => kIds.has(c.kreditId));
      const k = gruppenKennzahlen(hs, ks, a.referenzwerte, a.stichtag);
      const status = statusWerte(g.id, hs, ks, cov, a.referenzwerte, a.stichtag, a.details);
      const plan = a.liquiditaet.find((l) => l.id === g.id)?.plan ?? null;
      const mitKrediten = ks.some((x) => {
        const r = restschuld(x, a.stichtag);
        return r === null || r.greaterThan(0);
      });
      return { g, zeile: matrixZeile(k, status, strengsteGrenzen(cov), plan, a.stichtag, mitKrediten) };
    })
    .sort((x, y) => y.zeile.punkte - x.zeile.punkte || x.g.name.localeCompare(y.g.name, "de"));

  const text = (sp: MatrixSpalte, z: MatrixZelle): string => {
    if (z.wert === null) return "";
    switch (sp) {
      case "ltv":
      case "leerstand":
        return f.prozent(z.wert, 1);
      case "dscr":
        return f.zahl(z.wert, 2);
      case "zinsbindung":
        return z.datum ? f.datum(z.datum) : "";
      default:
        return f.betragGanz(z.wert);
    }
  };
  const zusatz = (sp: MatrixSpalte, z: MatrixZelle): string | undefined => {
    if (sp === "zinsbindung" && z.wert && z.datum) return fuelle(ta.zinsbindungBis, { datum: f.datum(z.datum), monate: f.zahl(z.wert, 0) });
    if (sp === "liquiditaet" && z.datum) return [fuelle(ta.liquiditaetTief, { monat: formatMonat(z.datum) }), z.grenze ? fuelle(ta.mindest, { betrag: f.betragGanz(z.grenze) }) : null].filter(Boolean).join(" · ");
    if ((sp === "ltv" || sp === "dscr" || sp === "leerstand") && z.grenze) {
      const g = sp === "dscr" ? f.zahl(z.grenze, 2) : f.prozent(z.grenze, 0);
      return fuelle(z.ausCovenant ? ta.grenzeCovenant : ta.grenzeStandard, { grenze: g });
    }
    return undefined;
  };
  const zelle = (sp: MatrixSpalte, z: MatrixZelle, mitKrediten: boolean) => {
    // Sortierwert so, dass „absteigend“ das Kritische nach oben bringt.
    const kritischHoch = sp === "ltv" || sp === "leerstand" || sp === "rueckstand";
    const sortwert = z.wert === null ? "" : (kritischHoch ? z.wert : z.wert.negated()).toString();
    return (
      <td key={sp} className={rechts} data-sortwert={sortwert} data-ampel={z.ampel} title={zusatz(sp, z)}>
        {z.ampel === "ohne" ? (
          <span className="text-slate-500">{sp === "leerstand" || sp === "rueckstand" ? ta.ohneHaeuser : sp === "zinsbindung" && mitKrediten ? ta.ohneBindung : ta.ohne}</span>
        ) : z.ampel === "unbekannt" ? (
          <Unbekannt t={t} ausrichtung="rechts" grund={sp === "rueckstand" && !a.details ? ta.rueckstandGesperrt : undefined} />
        ) : (
          <Marke ton={AMPEL_TON[z.ampel]}>{text(sp, z)}</Marke>
        )}
        {sp === "zinsbindung" && z.wert && z.ampel !== "ohne" && <div className="text-xs text-slate-500">{fuelle(t.uebersicht.inMonaten, { monate: f.zahl(z.wert, 0) })}</div>}
        {sp === "liquiditaet" && z.datum && <div className="text-xs text-slate-500">{formatMonat(z.datum)}</div>}
      </td>
    );
  };
  const S = MATRIX_SCHWELLEN;
  return (
    <Karte titel={ta.titel}>
      <p className="mb-3 text-sm text-slate-600">{ta.hinweis}</p>
      <Tabelle>
        <thead>
          <tr>
            <th>{ta.spalten.gesellschaft}</th>
            <th>{ta.spalten.gesamt}</th>
            {MATRIX_SPALTEN.map((sp) => (
              <th key={sp} className={rechts}>
                {MATRIX_BEGRIFF[sp] ? <Begriff k={MATRIX_BEGRIFF[sp]} t={t}>{ta.spalten[sp]}</Begriff> : ta.spalten[sp]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map(({ g, zeile }) => {
            const rot = MATRIX_SPALTEN.filter((sp) => zeile[sp].ampel === "rot").length;
            const gelb = MATRIX_SPALTEN.filter((sp) => zeile[sp].ampel === "gelb").length;
            return (
              <tr key={g.id} data-matrix-zeile={g.id}>
                <td>
                  <Link href={`/gesellschaften/${g.id}`} className="font-medium text-teal-700 hover:underline">
                    {g.name}
                  </Link>
                </td>
                <td data-sortwert={String(zeile.punkte)}>
                  {rot > 0 && <Marke ton="schlecht">{fuelle(ta.gesamt.rot, { anzahl: rot })}</Marke>} {gelb > 0 && <Marke ton="warnung">{fuelle(ta.gesamt.gelb, { anzahl: gelb })}</Marke>}
                  {rot === 0 && gelb === 0 && <Marke ton="gut">{ta.gesamt.gruen}</Marke>}
                </td>
                {MATRIX_SPALTEN.map((sp) => zelle(sp, zeile[sp], zeile.ltv.ampel !== "ohne"))}
              </tr>
            );
          })}
        </tbody>
      </Tabelle>
      <p className="mt-3 text-xs text-slate-500">
        {fuelle(ta.schwellen, { ltvGelb: S.ltv.gelb, ltvRot: S.ltv.rot, dscrGelb: f.zahl(S.dscr.gelb, 1), dscrRot: f.zahl(S.dscr.rot, 1), leerGelb: S.leerstand.gelb, leerRot: S.leerstand.rot, zbGelb: S.zinsbindung.gelb, zbRot: S.zinsbindung.rot })}
      </p>
      <Quellenzeile quelle={ta.quelle} stichtag={a.stichtag} t={t} f={f} />
    </Karte>
  );
}

// ---------------------------------------------------------------------------
// Brücken
// ---------------------------------------------------------------------------

export function BrueckenTeil({ a, t, f }: Basis) {
  const tb = t.auswertungen.bruecken;
  const schritte = mietbruecke(ausschnittKennzahlen(a));
  // Ohne vollständige Bewirtschaftungskosten ist der Endwert der Cashflow vor Bewirtschaftungskosten (deutlich beschriftet)
  const name = (s: (typeof schritte)[number]) => (s.schluessel === "cashflow" && s.vorKosten ? tb.cashflowVorKosten : tb.schritte[s.schluessel]);
  return (
    <>
      <Karte titel={tb.mieteTitel}>
        <div className="max-w-3xl">
          <Wasserfall
            schritte={schritte.map((s) => ({ name: s.schluessel === "cashflow" && s.vorKosten ? tb.cashflowVorKostenKurz : tb.schritte[s.schluessel], titel: tb.lang[s.schluessel], wert: s.wert, art: s.art, ohneWirkung: s.schluessel === "bewirtschaftung" || s.schluessel === "noi" }))}
            format={(w) => f.betragGanz(w)}
            formatKurz={(w) => f.betragKurz(w)}
            unbekannt={t.allgemein.unbekannt}
          />
        </div>
        <p className="mt-2 text-sm text-slate-600">{tb.hinweis}</p>
        <Quellenzeile quelle={tb.quelle} stichtag={a.stichtag} t={t} f={f} />
        <div className="mt-4">
          <Tabelle sortierbar={false}>
            <thead>
              <tr>
                <th>{tb.spalten.schritt}</th>
                <th>{tb.spalten.erklaerung}</th>
                <th className={rechts}>{tb.spalten.wert}</th>
              </tr>
            </thead>
            <tbody>
              {schritte.map((s) => (
                <tr key={s.schluessel} className={s.art === "summe" || s.art === "start" ? "font-medium" : undefined}>
                  <td>{name(s)}</td>
                  <td className="text-sm text-slate-600">{tb.lang[s.schluessel]}</td>
                  <td className={rechts}>{s.wert === null ? <Unbekannt t={t} ausrichtung="rechts" /> : `${s.art === "abzug" ? "− " : ""}${f.betragGanz(s.wert)}`}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </div>
      </Karte>
      <Karte titel={tb.verkaufTitel}>
        <p className="mb-3 text-sm text-slate-600">{tb.verkaufHinweis}</p>
        <div className="flex flex-wrap gap-2">
          {a.gesellschaften.map((g) => (
            <KnopfLink key={g.id} href={`/gesellschaften/${g.id}/waterfall`}>
              {g.name}
            </KnopfLink>
          ))}
        </div>
      </Karte>
    </>
  );
}

// ---------------------------------------------------------------------------
// Fälligkeiten und Zins-Sensitivität
// ---------------------------------------------------------------------------

export function FinanzierungTeil({ a, t, f }: Basis) {
  const tf = t.auswertungen.finanzierung;
  if (a.kredite.length === 0) return <Leer>{tf.keineKredite}</Leer>;
  const k = ausschnittKennzahlen(a);
  const wand = (titel: string, jahre: FaelligkeitJahr[], farbe: string) => {
    const summe = jahre.reduce((s, j) => s.plus(j.restschuld), dezimal(0));
    const ohneBeleg = jahre.reduce((s, j) => s + j.ohneBeleg, 0);
    return (
      <Karte titel={<Begriff k="MaturityWall" t={t}>{titel}</Begriff>}>
        <Saeulen
          saeulen={jahre.map((j) => ({ name: j.jahr === "offen" ? tf.offen : j.jahr, wert: j.restschuld, farbe: j.jahr === "offen" ? BEDEUTUNG_FARBE.unbekannt : farbe }))}
          format={(w) => f.betragGanz(w)}
          formatKurz={(w) => f.betragKurz(w)}
          unbekannt={t.allgemein.unbekannt}
        />
        {ohneBeleg > 0 && <p className="mt-1 text-xs text-amber-700">{fuelle(tf.ohneBeleg, { anzahl: ohneBeleg })}</p>}
        {jahre.some((j) => j.jahr === "offen") && <p className="mt-1 text-xs text-slate-500">{tf.offenHinweis}</p>}
        <Quellenzeile quelle={tf.quelle} stichtag={a.stichtag} t={t} f={f} />
        <div className="mt-3">
          <Tabelle>
            <thead>
              <tr>
                <th>{tf.spalten.jahr}</th>
                <th className={rechts}>{tf.spalten.kredite}</th>
                <th className={rechts}>{tf.spalten.restschuld}</th>
                <th className={rechts}>{tf.spalten.anteil}</th>
              </tr>
            </thead>
            <tbody>
              {jahre.map((j) => (
                <tr key={j.jahr}>
                  <td data-sortwert={j.jahr === "offen" ? "" : j.jahr}>{j.jahr === "offen" ? tf.offen : j.jahr}</td>
                  <td className={rechts}>{j.anzahl}</td>
                  <td className={rechts} data-sortwert={j.restschuld.toString()}>{f.betragGanz(j.restschuld)}</td>
                  <td className={rechts}>{summe.isZero() ? "–" : f.prozent(j.restschuld.times(100).dividedBy(summe), 1)}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </div>
      </Karte>
    );
  };
  const stufen = zinsSensitivitaet(a.kredite, a.referenzwerte, a.stichtag);
  const fehlend = Math.max(...stufen.map((s) => s.fehlend));
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        {wand(tf.laufzeitTitel, faelligkeiten(a.kredite, a.stichtag, "laufzeitBis"), DIAGRAMM_FARBEN[1])}
        {wand(tf.zinsbindungTitel, faelligkeiten(a.kredite, a.stichtag, "zinsbindungBis"), DIAGRAMM_FARBEN[3])}
      </div>
      <Karte titel={<Begriff k="Zinsschock" t={t}>{tf.sensiTitel}</Begriff>}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <Saeulen
              saeulen={stufen.map((s, i) => ({ name: fuelle(tf.sensiStufe, { punkte: s.punkte }), wert: s.mehrkosten, farbe: [BEDEUTUNG_FARBE.warnung, DIAGRAMM_FARBEN[4], BEDEUTUNG_FARBE.negativ][i] }))}
              format={(w) => f.betragGanz(w)}
              formatKurz={(w) => f.betragKurz(w)}
              unbekannt={t.allgemein.unbekannt}
            />
          </div>
          <div>
            <Tabelle sortierbar={false}>
              <thead>
                <tr>
                  <th>{tf.sensiSpalten.stufe}</th>
                  <th className={rechts}>{tf.sensiSpalten.mehrkosten}</th>
                  <th className={rechts}>{tf.sensiSpalten.anteilMiete}</th>
                </tr>
              </thead>
              <tbody>
                {stufen.map((s) => (
                  <tr key={s.punkte}>
                    <td>{fuelle(tf.sensiStufe, { punkte: s.punkte })}</td>
                    <td className={rechts}>{f.betragGanz(s.mehrkosten)}</td>
                    <td className={rechts}>{k.istJahr.isZero() ? "–" : f.prozent(s.mehrkosten.times(100).dividedBy(k.istJahr), 1)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
            <p className="mt-3 text-sm text-slate-600">{tf.sensiHinweis}</p>
            {fehlend > 0 && <p className="mt-1 text-sm text-amber-700">{fuelle(tf.sensiFehlend, { anzahl: fehlend })}</p>}
            <p className="mt-2 text-sm">
              <Link href="/zinsrisiko" className="text-teal-700 hover:underline">
                {t.navigation.zinsrisiko} →
              </Link>
            </p>
          </div>
        </div>
        <Quellenzeile quelle={tf.sensiQuelle} stichtag={a.stichtag} t={t} f={f} />
      </Karte>
    </>
  );
}

// ---------------------------------------------------------------------------
// Verteilungen und Klumpenrisiko
// ---------------------------------------------------------------------------

export function VerteilungTeil({ a, t, f, mieter }: Basis & { mieter: Array<{ id: string; name: string; sollMiete: Decimal }> | null }) {
  const tv = t.auswertungen.verteilung;
  const gName = new Map(a.gesellschaften.map((g) => [g.id, g.name]));
  const haeuser = a.haeuser.map((h) => {
    const k = hausKennzahlen(h, [], a.referenzwerte, a.stichtag);
    const ort = a.hausInfo.get(h.id)?.ort?.trim() || null;
    return { h, k, ort, wert: verkehrswertAm(h, a.stichtag) };
  });
  const nachStadt = (wert: (x: (typeof haeuser)[number]) => Decimal | null) => verteilung(haeuser.map((x) => ({ schluessel: x.ort ?? "", name: x.ort ?? tv.ohneOrt, wert: wert(x) })));
  const nachGesellschaft = (wert: (x: (typeof haeuser)[number]) => Decimal | null) => verteilung(haeuser.map((x) => ({ schluessel: x.h.gesellschaftId, name: gName.get(x.h.gesellschaftId) ?? "", wert: wert(x) })));
  const nutzung = verteilung(haeuser.flatMap((x) => NUTZUNGSARTEN.map((art) => ({ schluessel: art, name: t.nutzungsarten[art], wert: jahresNettokaltmiete(x.k.nachArt[art].sollMonat) }))));
  const bank = verteilung(
    a.kredite.map((k) => {
      const name = a.kreditInfo.get(k.id)?.bank?.trim() || null;
      return { schluessel: name ?? "", name: name ?? tv.ohneBank, wert: restschuld(k, a.stichtag) };
    }),
  );
  const mieterV = mieter ? verteilung(mieter.map((m) => ({ schluessel: m.id, name: m.name, wert: jahresNettokaltmiete(m.sollMiete) }))) : null;

  const karte = (titel: ReactNode, v: { teile: VerteilungTeil[]; summe: Decimal; unbekannt: number }, quelle: string, farbe?: (t: VerteilungTeil, i: number) => string, hoechstens = 12) => (
    <Karte titel={titel}>
      {v.teile.length === 0 || v.summe.isZero() ? (
        <p className="text-sm text-slate-500">{t.auswertungen.verlauf.keinDiagramm}</p>
      ) : (
        <Balkendiagramm
          balken={v.teile.slice(0, hoechstens).map((x, i) => ({ name: x.name, wert: x.wert, farbe: farbe ? farbe(x, i) : DIAGRAMM_FARBEN[i % DIAGRAMM_FARBEN.length], zusatz: x.anteil ? f.prozent(x.anteil, 1) : undefined }))}
          format={(w) => f.betragGanz(w)}
        />
      )}
      <p className="mt-2 text-xs text-slate-500">
        {fuelle(tv.summe, { summe: f.betragGanz(v.summe) })}
        {v.unbekannt > 0 && <span className="text-amber-700"> · {fuelle(tv.unbekannt, { anzahl: v.unbekannt })}</span>}
      </p>
      <Quellenzeile quelle={quelle} stichtag={a.stichtag} t={t} f={f} />
    </Karte>
  );
  const klumpenKachel = (titel: string, teile: VerteilungTeil[], schwellen: { gelb: number; rot: number }) => {
    const k = klumpen(teile, schwellen);
    return (
      <Kachel
        titel={titel}
        wert={k.groesster?.anteil ? f.prozent(k.groesster.anteil, 1) : <Unbekannt t={t} />}
        ton={AMPEL_TON[k.ampel]}
        unter={
          k.groesster?.anteil && k.top3
            ? `${fuelle(tv.klumpenText, { name: k.groesster.name, anteil: f.prozent(k.groesster.anteil, 1), top3: f.prozent(k.top3, 1) })} (${fuelle(tv.klumpenSchwelle, schwellen)})`
            : undefined
        }
      />
    );
  };
  return (
    <>
      <Kacheln>
        {klumpenKachel(tv.klumpenBank, bank.teile, KLUMPEN_SCHWELLEN.bank)}
        {mieterV ? klumpenKachel(tv.klumpenMieter, mieterV.teile, KLUMPEN_SCHWELLEN.mieter) : <Kachel titel={tv.klumpenMieter} wert="–" unter={tv.mieterGesperrt} />}
      </Kacheln>
      <div className="grid gap-6 xl:grid-cols-2">
        {karte(tv.wertStadt, nachStadt((x) => x.wert), tv.quelleWert)}
        {karte(<Begriff k="JNKM" t={t}>{tv.mieteStadt}</Begriff>, nachStadt((x) => x.k.sollJahr), tv.quelleMiete)}
        {karte(tv.wertGesellschaft, nachGesellschaft((x) => x.wert), tv.quelleWert)}
        {karte(tv.mieteGesellschaft, nachGesellschaft((x) => x.k.sollJahr), tv.quelleMiete)}
        <div>
          {karte(tv.mieteNutzung, nutzung, tv.quelleMiete, (x) => NUTZUNGSART_FARBE[x.schluessel as keyof typeof NUTZUNGSART_FARBE])}
          <p className="mt-2 text-xs text-slate-500">{tv.wertNutzungHinweis}</p>
        </div>
        {karte(tv.schuldBank, bank, tv.quelleBank)}
        {mieterV && karte(tv.mieteMieter, mieterV, tv.quelleMiete, undefined, 10)}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Vergleich
// ---------------------------------------------------------------------------

export type VergleichSeite = { name: string; href: string; k: Kennzahlen };

const VERGLEICH_FORMAT: Record<VergleichZeile, "zahl" | "betrag" | "prozent" | "faktor" | "betrag2"> = {
  haeuser: "zahl", einheiten: "zahl", flaeche: "zahl", verkehrswert: "betrag", kaufpreis: "betrag", restschuld: "betrag", ltv: "prozent", sollJahr: "betrag", istJahr: "betrag",
  sollProM2: "betrag2", leerstandQuote: "prozent", rueckstand: "betrag", kapitaldienstJahr: "betrag", dscr: "faktor", icr: "faktor", mietrendite: "prozent", bruttoanfangsrendite: "prozent", kaufpreisfaktor: "faktor",
};

export function VergleichTabelle({ links, rechts: rechtsSeite, t, f, stichtag, mitRueckstand }: { links: VergleichSeite; rechts: VergleichSeite; t: Texte; f: Formatierer; stichtag: IsoDatum; mitRueckstand: boolean }) {
  const tv = t.auswertungen.vergleich;
  const text = (z: VergleichZeile, w: Decimal, differenz = false) => {
    const art = VERGLEICH_FORMAT[z];
    const s = art === "betrag" ? f.betragGanz(w) : art === "betrag2" ? f.betrag(w) : art === "prozent" ? (differenz ? `${f.zahl(w, 1)} PP` : f.prozent(w, 1)) : art === "faktor" ? f.zahl(w, 2) : f.zahl(w, 0);
    return differenz && w.greaterThan(0) ? `+${s}` : s;
  };
  const zeilen = VERGLEICH_ZEILEN.filter((z) => mitRueckstand || z !== "rueckstand");
  return (
    <>
      <Tabelle>
        <thead>
          <tr>
            <th>{tv.kennzahl}</th>
            <th className={rechts}>
              <Link href={links.href} className="text-teal-700 hover:underline">{links.name}</Link>
            </th>
            <th className={rechts}>
              <Link href={rechtsSeite.href} className="text-teal-700 hover:underline">{rechtsSeite.name}</Link>
            </th>
            <th className={rechts}>{tv.differenz}</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => {
            const wa = vergleichWert(links.k, z);
            const wb = vergleichWert(rechtsSeite.k, z);
            const d = vergleichDifferenz(wa, wb, z);
            return (
              <tr key={z} data-vergleich={z}>
                <td>{tv.zeilen[z]}</td>
                <td className={rechts} data-sortwert={wa?.toString() ?? ""}>{wa === null ? <Unbekannt t={t} ausrichtung="rechts" /> : text(z, wa)}</td>
                <td className={rechts} data-sortwert={wb?.toString() ?? ""}>{wb === null ? <Unbekannt t={t} ausrichtung="rechts" /> : text(z, wb)}</td>
                <td className={rechts} data-sortwert={d?.differenz.toString() ?? ""}>
                  {d === null ? (
                    <Unbekannt t={t} ausrichtung="rechts" />
                  ) : (
                    <span className={d.wertung === "besser" ? "text-emerald-700" : d.wertung === "schlechter" ? "text-red-700" : undefined} title={d.wertung === "besser" ? tv.besser : d.wertung === "schlechter" ? tv.schlechter : undefined}>
                      {text(z, d.differenz, true)}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Tabelle>
      <Quellenzeile quelle={tv.quelle} stichtag={stichtag} t={t} f={f} />
    </>
  );
}
