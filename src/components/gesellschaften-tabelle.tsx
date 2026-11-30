import Link from "next/link";
import { Begriff, Kennzahl } from "@/components/herleitung";
import { Leer, MieteZelle, Tabelle, rechts } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import type { Kennzahlen } from "@/lib/kennzahlen";
import { AMPEL_GRUEN, type AmpelStand } from "@/lib/warnungen";
import { LeerstandZelle } from "./nutzungsart";

export type GesellschaftsZeile = {
  id: string;
  name: string;
  rechtsform: string | null;
  haeuser: Array<{ id: string; bezeichnung: string; ort: string | null }>;
  kredite: number;
  k: Kennzahlen;
  /** Zugeordnetes Portfolio (null = ohne Portfolio) */
  portfolio?: { id: string; name: string } | null;
};

/** Gesellschaften mit ihren Häusern und Kennzahlen; optional mit Summenzeile. */
export function GesellschaftenTabelle({
  zeilen,
  summe,
  summeText,
  t,
  f,
  stichtag,
  mitPortfolio = false,
  ampel,
}: {
  zeilen: GesellschaftsZeile[];
  /** Ampel je Gesellschaft aus den Warnungen; mit Ampel stehen kritische Gesellschaften zuerst */
  ampel?: Map<string, AmpelStand>;
  /** Spalte "Portfolio" zeigen (flache Liste aller Gesellschaften) */
  mitPortfolio?: boolean;
  summe?: Kennzahlen;
  summeText?: string;
  t: Texte;
  f: Formatierer;
  stichtag: IsoDatum;
}) {
  if (zeilen.length === 0) return <Leer>{t.allgemein.keineDaten}</Leer>;
  // Voreinstellung „kritisch zuerst“ (die Sortierung per Spaltenklick bleibt möglich)
  if (ampel) zeilen = [...zeilen].sort((a, b) => (ampel.get(b.id) ?? AMPEL_GRUEN).punkte - (ampel.get(a.id) ?? AMPEL_GRUEN).punkte);
  return (
    <Tabelle>
      <thead>
        <tr>
          <th>{t.gesellschaften.name}</th>
          {ampel && <th title={t.gesellschaften.ampel.erklaerung}>{t.gesellschaften.ampel.titel}</th>}
          {mitPortfolio && <th>{t.portfolios.portfolio}</th>}
          <th className={rechts}>{t.kennzahlen.kredite}</th>
          <th className={rechts}>{t.kennzahlen.verkehrswert}</th>
          <th className={rechts}>{t.kennzahlen.restschuld}</th>
          <th className={rechts}>
            <Begriff k="LTV" t={t} />
          </th>
          <th className={rechts}>
            {t.kennzahlen.sollMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
          </th>
          <th className={rechts}>{t.kennzahlen.leerstand}</th>
          <th className={rechts}>
            <Begriff k="DSCR" t={t} />
          </th>
        </tr>
      </thead>
      <tbody>
        {zeilen.map(({ id, name, rechtsform, haeuser, kredite, k, portfolio }) => (
          <tr key={id} className="align-top hover:bg-slate-50">
            <td>
              <Link href={`/gesellschaften/${id}`} className="font-medium text-slate-900 hover:underline">
                {name}
              </Link>
              {rechtsform && <div className="text-xs text-slate-500">{rechtsform}</div>}
              {haeuser.length > 0 && (
                <ul className="mt-1 flex flex-wrap gap-1">
                  {haeuser.map((h) => (
                    <li key={h.id}>
                      <Link href={`/haeuser/${h.id}`} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700 hover:bg-slate-200">
                        {h.bezeichnung}
                        {h.ort && <span className="text-slate-500"> · {h.ort}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </td>
            {ampel && <AmpelZelle stand={ampel.get(id) ?? AMPEL_GRUEN} t={t} />}
            {mitPortfolio && (
              <td>
                {portfolio ? (
                  <Link href={`/portfolios/${portfolio.id}`} className="hover:underline">
                    {portfolio.name}
                  </Link>
                ) : (
                  <span className="italic text-slate-500">{t.portfolios.ohne}</span>
                )}
              </td>
            )}
            <td className={rechts}>{kredite}</td>
            <td className={rechts}>
              <Kennzahl art="verkehrswert" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <Kennzahl art="restschuld" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <Kennzahl art="ltv" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <MieteZelle monat={f.betrag(k.sollMonat)} jahr={f.betrag(k.sollJahr)} />
            </td>
            <td className={rechts}>
              <LeerstandZelle quote={f.prozent(k.leerstandQuote, 1)} nachArt={k.nachArt} t={t} f={f} />
            </td>
            <td className={rechts}>
              <Kennzahl art="dscr" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
            </td>
          </tr>
        ))}
      </tbody>
      {summe && zeilen.length > 1 && (
        <tfoot>
          <tr>
            <td>
              {summeText ?? t.allgemein.summe}
              <div className="text-xs font-normal text-slate-500">
                {summe.haeuser} {t.gesellschaften.haeuser}
              </div>
            </td>
            {ampel && <td />}
            {mitPortfolio && <td />}
            <td className={rechts}>{zeilen.reduce((s, z) => s + z.kredite, 0)}</td>
            <td className={rechts}>
              <Kennzahl art="verkehrswert" k={summe} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <Kennzahl art="restschuld" k={summe} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <Kennzahl art="ltv" k={summe} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
            </td>
            <td className={rechts}>
              <MieteZelle monat={f.betrag(summe.sollMonat)} jahr={f.betrag(summe.sollJahr)} />
            </td>
            <td className={rechts}>
              <LeerstandZelle quote={f.prozent(summe.leerstandQuote, 1)} nachArt={summe.nachArt} t={t} f={f} />
            </td>
            <td className={rechts}>
              <Kennzahl art="dscr" k={summe} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
            </td>
          </tr>
        </tfoot>
      )}
    </Tabelle>
  );
}

const AMPEL_FARBE = { rot: "bg-red-600", gelb: "bg-amber-400", gruen: "bg-emerald-500" } as const;

/** Ampel mit kurzen Gründen; Sortwert = dringende Warnungen × 10 + Warnungen zum Beobachten. */
function AmpelZelle({ stand, t }: { stand: AmpelStand; t: Texte }) {
  const ta = t.gesellschaften.ampel;
  return (
    <td data-sortwert={String(stand.punkte)} title={ta.erklaerung}>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${AMPEL_FARBE[stand.ampel]}`} />
        <span className={stand.ampel === "rot" ? "font-medium text-red-700" : stand.ampel === "gelb" ? "text-amber-700" : "text-slate-600"}>{ta.stufen[stand.ampel]}</span>
      </span>
      {stand.gruende.length > 0 && (
        <ul className="mt-0.5 text-xs leading-tight">
          {stand.gruende.map((g) => {
            const text = fuelle(ta.grund, { art: t.uebersicht.arten[g.art], kennzahl: g.kennzahl ? ` ${g.kennzahl}` : "" });
            return (
              <li key={`${g.art}-${g.stufe}-${g.kennzahl}`} className={g.stufe === "hoch" ? "text-red-700" : "text-slate-500"}>
                {g.anzahl > 1 ? fuelle(ta.mehrfach, { grund: text, anzahl: g.anzahl }) : text}
              </li>
            );
          })}
        </ul>
      )}
    </td>
  );
}

