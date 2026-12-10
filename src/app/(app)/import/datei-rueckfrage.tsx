"use client";

import { useState } from "react";
import Link from "next/link";
import { fuelle, type Texte } from "@/i18n";
import type { DateiAngaben, TabellenRueckfrage } from "@/lib/daten/import-datei";

export type { DateiAngaben };
import { datumFormat } from "@/lib/intl";

/** Versteckte Felder, damit „Übernehmen“ dieselbe Datei mit demselben Blatt und derselben Zuordnung liest. */
export function DateiFelder({ d }: { d: DateiAngaben }) {
  return (
    <>
      <input type="hidden" name="ablage" value={d.ablage} />
      <input type="hidden" name="dateiname" value={d.dateiname} />
      <input type="hidden" name="blatt" value={d.blatt ?? ""} />
      {d.zuordnung && <input type="hidden" name="zuordnung" value={d.zuordnung} />}
    </>
  );
}

/** Hinweis „schon eingespielt“ mit Pflicht-Häkchen und Blatt/Zuordnung der Vorschau. */
export function DateiHinweise({ d, t, sprache }: { d: DateiAngaben; t: Texte; sprache: string }) {
  const tp = t.importprotokoll;
  return (
    <div className="space-y-2">
      {(d.blatt || d.zuordnungGemerkt) && (
        <p className="text-xs text-slate-500">
          {d.blatt && `${tp.blatt}: ${d.blatt}${d.blaetter.length > 1 ? ` (${d.blaetter.join(", ")})` : ""}`}
          {d.blatt && d.zuordnungGemerkt && " · "}
          {d.zuordnungGemerkt && tp.zuordnungGemerkt}
        </p>
      )}
      {d.doppelt && (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status" data-doppelt>
          {fuelle(tp.doppelt, { datum: datumFormat(sprache, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(d.doppelt.erstelltAm)) })}{" "}
          <Link href={`/importe/${d.doppelt.importId}`} className="underline">
            {tp.doppeltLink}
          </Link>
        </div>
      )}
    </div>
  );
}

/** Häkchen im Übernehmen-Formular, nur bei schon eingespielter Datei. */
export function DoppeltBestaetigung({ d, t }: { d: DateiAngaben; t: Texte }) {
  if (!d.doppelt) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-amber-900">
      <input type="checkbox" name="doppeltBestaetigt" value="ja" required className="h-4 w-4" />
      {t.importprotokoll.doppeltBestaetigung}
    </label>
  );
}

/** Link zum eben angelegten Importvorgang (nach der Übernahme). */
export function ImportLink({ id, t }: { id?: string; t: Texte }) {
  if (id === undefined) return null;
  return (
    <Link href={id ? `/importe/${id}` : "/importe"} className="text-sm text-sky-700 underline">
      {id ? t.importprotokoll.protokollLink : t.importprotokoll.zumProtokoll}
    </Link>
  );
}

type ZuordnungsDaten = NonNullable<TabellenRueckfrage["zuordnung"]>;

/** Auswahl „Spalte in der Datei → Feld“ (gesteuert); jedes Feld höchstens einmal. */
export function ZuordnungsAuswahl({ z, wert, aendern, t }: { z: ZuordnungsDaten; wert: Record<string, string>; aendern: (neu: Record<string, string>) => void; t: Texte }) {
  const tp = t.importprotokoll;
  const vergeben = new Set(Object.values(wert));
  const fehlend = z.felder.filter((x) => x.pflicht && !vergeben.has(x.feld)).map((x) => x.label);
  return (
    <div className="space-y-2" data-zuordnung>
      <p className="text-sm font-medium text-amber-900">{tp.zuordnungTitel}</p>
      <p className="text-xs text-amber-900">{tp.zuordnungHinweis}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {z.spalten.map((s) => (
          <label key={s.schluessel} className="block text-sm">
            <span className="text-slate-700">
              {tp.zuordnungSpalte}: <strong>{s.name}</strong>
            </span>
            <select
              value={wert[s.schluessel] ?? ""}
              onChange={(e) => {
                const feld = e.target.value;
                const neu = Object.fromEntries(Object.entries(wert).filter(([, f]) => !feld || f !== feld));
                neu[s.schluessel] = feld;
                aendern(neu);
              }}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              data-spalte={s.schluessel}
            >
              <option value="">{tp.zuordnungIgnorieren}</option>
              {z.felder.map((x) => (
                <option key={x.feld} value={x.feld}>
                  {x.label}
                  {x.pflicht ? ` (${tp.zuordnungPflicht})` : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {fehlend.length > 0 && <p className="text-xs text-red-700">{fuelle(tp.zuordnungFehlt, { felder: fehlend.join(", ") })}</p>}
    </div>
  );
}

/**
 * Rückfrage im Upload-Formular: Blatt wählen und – wenn Pflichtspalten nicht erkannt wurden – Spalten zuordnen.
 * Schickt die Datei nicht erneut, sondern den Namen der Vorschau-Ablage.
 */
export function TabellenRueckfrageFelder({ r, t }: { r: TabellenRueckfrage; t: Texte }) {
  const tp = t.importprotokoll;
  const [zuordnung, setZuordnung] = useState<Record<string, string>>(r.zuordnung?.vorschlag ?? {});
  return (
    <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3 sm:col-span-2" data-rueckfrage>
      <input type="hidden" name="ablage" value={r.ablage} />
      <input type="hidden" name="dateiname" value={r.dateiname} />
      <p className="text-sm font-medium text-amber-900">{r.dateiname}</p>
      {r.blaetter.length > 1 ? (
        <label className="block text-sm">
          <span className="font-medium text-slate-700">{tp.blatt}</span>
          <select name="blatt" defaultValue={r.blatt ?? ""} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
            {r.blaetter.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="blatt" value={r.blatt ?? ""} />
      )}
      {r.zuordnung ? (
        <>
          <input type="hidden" name="zuordnung" value={JSON.stringify(zuordnung)} />
          <ZuordnungsAuswahl z={r.zuordnung} wert={zuordnung} aendern={setZuordnung} t={t} />
        </>
      ) : (
        <p className="text-sm text-red-700">{fuelle(tp.keineTabelleIn, { datei: r.dateiname })}</p>
      )}
    </div>
  );
}
