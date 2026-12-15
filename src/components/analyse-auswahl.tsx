"use client";

import { useMemo, useState } from "react";

export interface AuswahlArt {
  art: string;
  name: string;
  fuer: string;
  empfaenger: string;
  von: string;
  bis: string;
  /** Abschnitte in gemerkter bzw. Standardreihenfolge; Pflichtabschnitte (Datenlücken, Anhang) fehlen hier */
  abschnitte: Array<{ id: string; titel: string; verfuegbar: boolean; gewaehlt: boolean }>;
  /** Seiten der Kompaktform (nur Jahres- und Halbjahresbericht); die erste ist Pflicht */
  kompakt: Array<{ id: string; titel: string; verfuegbar: boolean }> | null;
}

export interface AuswahlTexte {
  art: string;
  gesellschaften: string;
  gesellschaftenHinweis: string;
  portfolio: string;
  portfolioOhne: string;
  zeitraumVon: string;
  zeitraumBis: string;
  zeitraumHinweis: string;
  vergleich: string;
  empfaenger: string;
  empfaengerHinweis: string;
  abschnitte: string;
  abschnitteHinweis: string;
  folgt: string;
  hoch: string;
  runter: string;
  ziehen: string;
  pflicht: string;
  hinweise: string;
  hinweiseHinweis: string;
  mieternamen: string;
  mieternamenHinweis: string;
  wordVorlage: string;
  wordVorlageOhne: string;
  wordVorlageHinweis: string;
  form: string;
  formHinweis: string;
  formen: { KOMPAKT: string; AUSFUEHRLICH: string };
  seiten: string;
  seitenHinweis: string;
  seitePflicht: string;
  herleitung: string;
  herleitungHinweis: string;
}

/**
 * Auswahl im Fenster „Analysen“ (innerhalb des Formulars): Art als Kacheln, Gesellschaften, Zeitraum,
 * Vergleich, Empfänger, Abschnitte mit Häkchen und Reihenfolge (Ziehen oder Pfeile). Die Texte kommen
 * als Props von der Server-Seite.
 */
export function AnalyseAuswahl({
  arten,
  startArt,
  gesellschaften,
  vorausgewaehlt,
  portfolios,
  vergleiche,
  empfaenger,
  vorlagen,
  texte: tx,
}: {
  arten: AuswahlArt[];
  startArt: string;
  gesellschaften: Array<{ id: string; name: string }>;
  vorausgewaehlt: string[];
  portfolios: Array<{ id: string; name: string; gesellschaftIds: string[] }>;
  vergleiche: Array<{ wert: string; text: string }>;
  empfaenger: Array<{ wert: string; text: string }>;
  vorlagen: Array<{ id: string; text: string }>;
  texte: AuswahlTexte;
}) {
  const [art, setArt] = useState(startArt);
  const def = useMemo(() => arten.find((a) => a.art === art) ?? arten[0], [arten, art]);
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set(vorausgewaehlt));
  const [abschnitte, setAbschnitte] = useState(def.abschnitte);
  const [zeitraum, setZeitraum] = useState({ von: def.von, bis: def.bis });
  const [empf, setEmpf] = useState(def.empfaenger);
  const [gezogen, setGezogen] = useState<number | null>(null);
  const [form, setForm] = useState<"KOMPAKT" | "AUSFUEHRLICH">("KOMPAKT");
  const [ohneSeiten, setOhneSeiten] = useState<Set<string>>(new Set());
  const kompakt = def.kompakt !== null && form === "KOMPAKT";

  const waehleArt = (neu: string) => {
    const d = arten.find((a) => a.art === neu)!;
    setArt(neu);
    setAbschnitte(d.abschnitte);
    setZeitraum({ von: d.von, bis: d.bis });
    setEmpf(d.empfaenger);
    setOhneSeiten(new Set());
  };
  const verschiebe = (von: number, nach: number) => {
    if (nach < 0 || nach >= abschnitte.length || von === nach) return;
    const liste = [...abschnitte];
    const [x] = liste.splice(von, 1);
    liste.splice(nach, 0, x);
    setAbschnitte(liste);
  };
  const feld = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

  return (
    <div className="space-y-6" data-analyse-auswahl>
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">{tx.art}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {arten.map((a) => (
            <label key={a.art} className={`cursor-pointer rounded-lg border p-3 text-sm ${a.art === art ? "border-akzent bg-slate-50 ring-1 ring-akzent" : "border-slate-200 hover:bg-slate-50"}`} data-art-kachel={a.art}>
              <input type="radio" name="art" value={a.art} checked={a.art === art} onChange={() => waehleArt(a.art)} className="sr-only" />
              <span className="block font-medium text-slate-900">{a.name}</span>
              <span className="mt-1 block text-slate-600">{a.fuer}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium text-slate-700">{tx.gesellschaften}</legend>
        <p className="text-xs text-slate-500">{tx.gesellschaftenHinweis}</p>
        {portfolios.length > 0 && (
          <label className="mt-2 block max-w-sm text-sm text-slate-700">
            {tx.portfolio}
            <select className={feld} defaultValue="" onChange={(e) => {
              const p = portfolios.find((x) => x.id === e.target.value);
              if (p) setGewaehlt(new Set(p.gesellschaftIds));
            }}>
              <option value="">{tx.portfolioOhne}</option>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="mt-2 grid max-h-56 gap-1 overflow-y-auto rounded-md border border-slate-200 p-2 sm:grid-cols-2 lg:grid-cols-3">
          {gesellschaften.map((g) => (
            <label key={g.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="gesellschaft"
                value={g.id}
                checked={gewaehlt.has(g.id)}
                onChange={(e) => {
                  const s = new Set(gewaehlt);
                  if (e.target.checked) s.add(g.id);
                  else s.delete(g.id);
                  setGewaehlt(s);
                }}
              />
              {g.name}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm font-medium text-slate-700">
          {tx.zeitraumVon}
          <input type="date" name="von" required value={zeitraum.von} onChange={(e) => setZeitraum({ ...zeitraum, von: e.target.value })} className={feld} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {tx.zeitraumBis}
          <input type="date" name="bis" required value={zeitraum.bis} onChange={(e) => setZeitraum({ ...zeitraum, bis: e.target.value })} className={feld} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {tx.vergleich}
          <select name="vergleich" defaultValue="VORPERIODE" className={feld}>
            {vergleiche.map((v) => (
              <option key={v.wert} value={v.wert}>
                {v.text}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {tx.empfaenger}
          <select name="empfaenger" value={empf} onChange={(e) => setEmpf(e.target.value)} className={feld}>
            {empfaenger.map((v) => (
              <option key={v.wert} value={v.wert}>
                {v.text}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">{tx.empfaengerHinweis}</span>
        </label>
      </div>
      <p className="-mt-4 text-xs text-slate-500">{tx.zeitraumHinweis}</p>

      {def.kompakt !== null && (
        <fieldset data-form-wahl>
          <legend className="text-sm font-medium text-slate-700">{tx.form}</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {(["KOMPAKT", "AUSFUEHRLICH"] as const).map((x) => (
              <label key={x} className="flex items-center gap-2 text-sm">
                <input type="radio" name="form" value={x} checked={form === x} onChange={() => setForm(x)} />
                {tx.formen[x]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">{tx.formHinweis}</p>
        </fieldset>
      )}

      {kompakt && def.kompakt && (
        <fieldset data-kompakt-seiten>
          <legend className="text-sm font-medium text-slate-700">{tx.seiten}</legend>
          <p className="text-xs text-slate-500">{tx.seitenHinweis}</p>
          <ol className="mt-2 max-w-xl space-y-1">
            {def.kompakt.map((s, i) => {
              const pflicht = i === 0;
              const an = pflicht || (s.verfuegbar && !ohneSeiten.has(s.id));
              return (
                <li key={s.id} className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${s.verfuegbar ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50 text-slate-500"}`} data-seite={s.id}>
                  <span className="w-5 text-right text-slate-500 tabular-nums">{i + 1}</span>
                  <input
                    type="checkbox"
                    aria-label={s.titel}
                    checked={an}
                    disabled={pflicht || !s.verfuegbar}
                    onChange={(e) => {
                      const neu = new Set(ohneSeiten);
                      if (e.target.checked) neu.delete(s.id);
                      else neu.add(s.id);
                      setOhneSeiten(neu);
                    }}
                  />
                  {an && <input type="hidden" name="gliederung" value={s.id} />}
                  <span className="flex-1">
                    {s.titel}
                    {pflicht && <span className="ml-2 text-xs text-slate-500">({tx.seitePflicht})</span>}
                    {!s.verfuegbar && <span className="ml-2 text-xs">({tx.folgt})</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="herleitungAnhang" value="ja" className="mt-1" />
            <span>
              {tx.herleitung}
              <span className="block text-xs text-slate-500">{tx.herleitungHinweis}</span>
            </span>
          </label>
        </fieldset>
      )}

      <fieldset hidden={kompakt}>
        <legend className="text-sm font-medium text-slate-700">{tx.abschnitte}</legend>
        <p className="text-xs text-slate-500">{tx.abschnitteHinweis}</p>
        <ol className="mt-2 max-w-xl space-y-1" data-abschnitte>
          {abschnitte.map((a, i) => (
            <li
              key={a.id}
              draggable
              title={tx.ziehen}
              onDragStart={() => setGezogen(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (gezogen !== null) verschiebe(gezogen, i);
                setGezogen(null);
              }}
              className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${a.verfuegbar ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50 text-slate-500"}`}
              data-abschnitt={a.id}
            >
              <span aria-hidden className="cursor-grab text-slate-500">⋮⋮</span>
              <input
                type="checkbox"
                aria-label={a.titel}
                checked={a.gewaehlt && a.verfuegbar}
                disabled={!a.verfuegbar}
                onChange={(e) => setAbschnitte(abschnitte.map((x) => (x.id === a.id ? { ...x, gewaehlt: e.target.checked } : x)))}
              />
              {a.gewaehlt && a.verfuegbar && !kompakt && <input type="hidden" name="gliederung" value={a.id} />}
              <span className="flex-1">
                {a.titel}
                {!a.verfuegbar && <span className="ml-2 text-xs">({tx.folgt})</span>}
              </span>
              <button type="button" className="px-1 text-slate-500 hover:text-slate-900" aria-label={tx.hoch} onClick={() => verschiebe(i, i - 1)} disabled={i === 0}>
                ↑
              </button>
              <button type="button" className="px-1 text-slate-500 hover:text-slate-900" aria-label={tx.runter} onClick={() => verschiebe(i, i + 1)} disabled={i === abschnitte.length - 1}>
                ↓
              </button>
            </li>
          ))}
          <li className="px-2 py-1 text-xs text-slate-500">{tx.pflicht}</li>
        </ol>
      </fieldset>

      <label className="block max-w-3xl text-sm font-medium text-slate-700">
        {tx.hinweise}
        <textarea name="wuensche" rows={3} maxLength={2000} className={feld} />
        <span className="mt-1 block text-xs font-normal text-slate-500">{tx.hinweiseHinweis}</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="mieternamen" value="ja" className="mt-1" />
          <span>
            {tx.mieternamen}
            <span className="block text-xs text-slate-500">{tx.mieternamenHinweis}</span>
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {tx.wordVorlage}
          <select name="wordVorlageId" defaultValue="" className={feld}>
            <option value="">{tx.wordVorlageOhne}</option>
            {vorlagen.map((v) => (
              <option key={v.id} value={v.id}>
                {v.text}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">{tx.wordVorlageHinweis}</span>
        </label>
      </div>
    </div>
  );
}
