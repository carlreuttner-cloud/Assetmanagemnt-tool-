import Link from "next/link";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import { PRO_SEITE, seitenLink, seitenNummern, type Seite } from "@/lib/seiten";

type Suche = Record<string, string | string[] | undefined>;

/**
 * Seitennavigation unter großen Listen (serverseitig, 100 Einträge je Seite). Erscheint nur, wenn es
 * mehr als eine Seite gibt; die übrigen URL-Parameter (Filter, Sortierung) bleiben erhalten.
 */
export function Seitennavigation({ seite, pfad, sp, t, f }: { seite: Seite<unknown>; pfad: string; sp: Suche; t: Texte; f: Formatierer }) {
  if (seite.seiten <= 1) return null;
  const tb = t.blaettern;
  const klasse = "rounded-md px-2.5 py-1 text-sm ring-1 ring-inset";
  const link = (n: number) => seitenLink(pfad, sp, n, seite.parameter.seite);
  return (
    <nav aria-label={tb.navigation} data-seitennavigation className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
      <p className="text-sm text-slate-600" title={fuelle(tb.hinweis, { proSeite: PRO_SEITE })}>
        {fuelle(tb.bereich, { von: f.zahl(seite.von), bis: f.zahl(seite.bis), gesamt: f.zahl(seite.gesamt) })}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {seite.seite > 1 ? (
          <Link href={link(seite.seite - 1)} className={`${klasse} bg-white text-slate-700 ring-slate-300 hover:bg-slate-50`} rel="prev">
            ← {tb.zurueck}
          </Link>
        ) : (
          <span className={`${klasse} text-slate-300 ring-slate-200`} aria-disabled="true">← {tb.zurueck}</span>
        )}
        {seitenNummern(seite.seite, seite.seiten).map((n, i) =>
          n === null ? (
            <span key={`luecke-${i}`} className="px-1 text-slate-400">…</span>
          ) : n === seite.seite ? (
            <span key={n} aria-current="page" className={`${klasse} bg-slate-900 font-medium text-white ring-slate-900`}>{n}</span>
          ) : (
            <Link key={n} href={link(n)} aria-label={fuelle(tb.seite, { seite: n })} className={`${klasse} bg-white text-slate-700 ring-slate-300 hover:bg-slate-50`}>
              {n}
            </Link>
          ),
        )}
        {seite.seite < seite.seiten ? (
          <Link href={link(seite.seite + 1)} className={`${klasse} bg-white text-slate-700 ring-slate-300 hover:bg-slate-50`} rel="next">
            {tb.weiter} →
          </Link>
        ) : (
          <span className={`${klasse} text-slate-300 ring-slate-200`} aria-disabled="true">{tb.weiter} →</span>
        )}
      </div>
    </nav>
  );
}
