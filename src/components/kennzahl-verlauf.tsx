/**
 * Zusätze unter Kennzahl-Kacheln (alle Designs): Vorjahreswert und Covenant-Grenzen klein unter der
 * Kennzahl; im Design „Modern“ zusätzlich eine Mini-Verlaufslinie der letzten 12 Monate.
 *
 * Alle Werte kommen aus bestehenden Berechnungen (`zeitreihe` wie das Diagramm „Entwicklung“,
 * Covenants aus den Kreditverträgen). Es wird nichts geschätzt: fehlt ein Ausgangswert, steht
 * „unbekannt“; Monate ohne Wert fehlen in der Linie. Die Kachelwerte selbst bleiben unverändert.
 */
import type { ReactNode } from "react";
import { fuelle, type Texte } from "@/i18n";
import { formatMonat, monatsende, monatsNummer, type IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import { zeitreihe, type HausDaten, type ZeitreihenPunkt } from "@/lib/kennzahlen";
import type { KreditDaten } from "@/lib/kredit";
import { jahresNettokaltmiete } from "@/lib/miete";
import { MitHerleitung } from "./herleitung";

export type VerlaufArt = "verkehrswert" | "restschuld" | "sollMonat" | "sollJahr";

export interface DesignZusatz {
  /** Gleicher Tag ein Jahr vor dem Stichtag */
  vorjahrDatum: IsoDatum;
  vorjahr: ZeitreihenPunkt;
  /** 12 Monatswerte (Monatsenden, zuletzt der Stichtag); nur im Design „Modern“ gerechnet */
  verlauf: ZeitreihenPunkt[] | null;
}

/** Gleicher Kalendertag ein Jahr früher (29.02. → 28.02.). */
export function vorjahrDatum(stichtag: IsoDatum): IsoDatum {
  const [j, m, t] = stichtag.split("-").map(Number);
  const letzter = new Date(Date.UTC(j - 1, m, 0)).getUTCDate();
  return `${j - 1}-${String(m).padStart(2, "0")}-${String(Math.min(t, letzter)).padStart(2, "0")}`;
}

/** Die 12 Stichtage der Verlaufslinie: Monatsenden der elf Vormonate und der Stichtag selbst. */
export function verlaufStichtage(stichtag: IsoDatum): IsoDatum[] {
  const jetzt = monatsNummer(stichtag);
  return [...Array.from({ length: 11 }, (_, i) => monatsende(jetzt - 11 + i)), stichtag];
}

/**
 * Vorjahreswert (und im Design „Modern“ den Verlauf) mit derselben Rechnung wie die Entwicklung.
 * `verlauf` kann eine bereits gerechnete Reihe sein (Übersicht), sonst wird sie hier gerechnet.
 */
export function designZusatz(haeuser: HausDaten[], kredite: KreditDaten[], stichtag: IsoDatum, o: { mitVerlauf: boolean; verlauf?: ZeitreihenPunkt[] }): DesignZusatz {
  const datum = vorjahrDatum(stichtag);
  const [vorjahr] = zeitreihe(haeuser, kredite, [datum]);
  const verlauf = o.mitVerlauf ? (o.verlauf ?? zeitreihe(haeuser, kredite, verlaufStichtage(stichtag))) : null;
  return { vorjahrDatum: datum, vorjahr, verlauf };
}

export function verlaufWert(p: ZeitreihenPunkt, art: VerlaufArt): Decimal | null {
  if (art === "sollJahr") return jahresNettokaltmiete(p.sollMonat);
  return p[art];
}

const QUELLE: Record<VerlaufArt, keyof Texte["design"]["quelle"]> = {
  verkehrswert: "verkehrswert",
  restschuld: "restschuld",
  sollMonat: "miete",
  sollJahr: "miete",
};

/** „Vorjahr: 1.234.567 €“ mit ⓘ (Stichtag, Quelle, Rechnung); fehlender Wert = unbekannt. */
export function Vorjahr({ z, art, format, t, f, ersatz }: { z: DesignZusatz; art: VerlaufArt; format: (w: Decimal) => string; t: Texte; f: Formatierer; ersatz?: string }) {
  const td = t.design;
  // z. B. Haus erst nach dem Vorjahrestag gekauft: kein Vergleichswert (nicht 0)
  if (ersatz)
    return (
      <div data-design-zusatz>
        {td.vorjahr}: {ersatz}
      </div>
    );
  const wert = verlaufWert(z.vorjahr, art);
  return (
    <div data-design-zusatz>
      {td.vorjahr}:{" "}
      <MitHerleitung
        wert={wert === null ? t.allgemein.unbekannt : format(wert)}
        herleitung={{
          berechnung: td.vorjahrHerleitung.replace("{datum}", f.datum(z.vorjahrDatum)),
          stichtag: f.datum(z.vorjahrDatum),
          quelle: td.quelle[QUELLE[art]],
          ...(wert === null ? { fehlt: [fuelle(td.vorjahrUnbekannt, { datum: f.datum(z.vorjahrDatum) })] } : {}),
        }}
        t={t}
      />
    </div>
  );
}

export type CovenantAngabe = { kreditId: string; kennzahl: string; schwellenwert: Decimal | null; folge: string };
export type CovenantGrenzen = { von: Decimal; bis: Decimal; anzahl: number };

/** Spanne der vertraglichen Grenzen einer Kennzahl über die Kredite (nur Auflagen, keine Ausschüttungssperren). */
export function covenantGrenzen(covenants: CovenantAngabe[], kennzahl: "LTV" | "DSCR" | "ICR"): CovenantGrenzen | null {
  const passend = covenants.filter((c) => c.folge === "COVENANT" && c.kennzahl.toUpperCase() === kennzahl && c.schwellenwert !== null);
  if (passend.length === 0) return null;
  const werte = passend.map((c) => c.schwellenwert!);
  const von = werte.reduce((a, b) => (b.lessThan(a) ? b : a));
  const bis = werte.reduce((a, b) => (b.greaterThan(a) ? b : a));
  return { von, bis, anzahl: new Set(passend.map((c) => c.kreditId)).size };
}

/** „Covenant-Grenze LTV 70 % (3 Kredite)“ bzw. Spanne; Werte wie im Kreditvertrag hinterlegt. */
export function CovenantZeile({ g, kennzahl, format, t }: { g: CovenantGrenzen | null; kennzahl: ReactNode; format: (w: Decimal) => string; t: Texte }) {
  if (!g) return null;
  const td = t.design;
  const kredite = g.anzahl === 1 ? td.einKredit : fuelle(td.kredite, { anzahl: g.anzahl });
  const text = g.von.equals(g.bis) ? fuelle(td.covenantEine, { wert: format(g.von), kredite }) : fuelle(td.covenantSpanne, { von: format(g.von), bis: format(g.bis), kredite });
  return (
    <div data-design-zusatz title={td.covenantHinweis}>
      {kennzahl} {text}
    </div>
  );
}

/** Mini-Verlaufslinie (Sparkline) der letzten 12 Monate; Titel mit Kennzahl, Einheit und Zeitraum. */
export function Verlaufslinie({ z, art, name, einheit, t }: { z: DesignZusatz; art: VerlaufArt; name: string; einheit: string; t: Texte }) {
  if (!z.verlauf || z.verlauf.length < 2) return null;
  const werte = z.verlauf.map((p) => verlaufWert(p, art));
  const bekannt = werte.filter((w): w is Decimal => w !== null);
  if (bekannt.length < 2) return null;
  const min = bekannt.reduce((a, b) => (b.lessThan(a) ? b : a));
  const max = bekannt.reduce((a, b) => (b.greaterThan(a) ? b : a));
  const B = 120;
  const H = 28;
  const spanne = max.minus(min);
  const y = (w: Decimal) => (spanne.isZero() ? H / 2 : 2 + (H - 4) * (1 - w.minus(min).dividedBy(spanne).toNumber()));
  const x = (i: number) => (i / (werte.length - 1)) * B;
  // Lücken (unbekannte Monate) unterbrechen die Linie statt sie mit 0 zu füllen
  const stuecke: string[] = [];
  let aktuell: string[] = [];
  werte.forEach((w, i) => {
    if (w === null) {
      if (aktuell.length) stuecke.push(aktuell.join(" "));
      aktuell = [];
    } else aktuell.push(`${x(i).toFixed(1)},${y(w).toFixed(1)}`);
  });
  if (aktuell.length) stuecke.push(aktuell.join(" "));
  const titel =
    fuelle(t.design.verlauf, { name, einheit, von: formatMonat(z.verlauf[0].datum), bis: formatMonat(z.verlauf[z.verlauf.length - 1].datum) }) +
    (bekannt.length < werte.length ? ` ${t.design.verlaufLuecke}` : "");
  return (
    <svg viewBox={`0 0 ${B} ${H}`} preserveAspectRatio="none" className="mt-2 block h-7 w-full" role="img" aria-label={titel}>
      <title>{titel}</title>
      {stuecke.map((s, i) =>
        s.includes(" ") ? (
          <polyline key={i} points={s} fill="none" stroke="var(--color-teal-600)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ) : (
          <circle key={i} cx={s.split(",")[0]} cy={s.split(",")[1]} r={1.5} fill="var(--color-teal-600)" />
        ),
      )}
    </svg>
  );
}
