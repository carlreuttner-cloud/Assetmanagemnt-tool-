"use client";

import { startTransition, useActionState } from "react";
import { knopfKlasse } from "@/components/klassen";
import { versicherungImport, type ImportErgebnis } from "./aktionen";

type Texte = {
  datei: string;
  pruefen: string;
  uebernehmen: string;
  zeile: string;
  haus: string;
  gesellschaft: string;
  art: string;
  versicherer: string;
  ablauf: string;
  praemie: string;
  fehler: string;
  ok: string;
  gesamt: string;
  fehlerZeilen: string;
  laeuft: string;
};

const fuelle = (s: string, w: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(w[k] ?? ""));

/** Upload, Vorschau je Zeile und Übernahme nach Bestätigung. */
export function VersicherungImportFormular({ t }: { t: Texte }) {
  const [ergebnis, ausfuehren, laeuft] = useActionState<ImportErgebnis, FormData>(versicherungImport, {});
  const v = ergebnis.vorschau;
  const fehlerhaft = v ? v.zeilen.filter((z) => z.fehler.length).length : 0;
  return (
    <div className="space-y-4">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => ausfuehren(fd));
        }}
      >
        <label className="block text-sm">
          <span className="font-medium text-slate-700">{t.datei}</span>
          <input name="datei" type="file" accept=".xlsx" className="mt-1 block text-sm" required />
        </label>
        <button type="submit" className={knopfKlasse("primaer")} disabled={laeuft}>
          {laeuft ? t.laeuft : t.pruefen}
        </button>
      </form>
      {ergebnis.fehler && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{ergebnis.fehler}</p>}
      {ergebnis.ok && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800" data-import-ok>{ergebnis.ok}</p>}
      {v && (
        <div className="space-y-3" data-import-vorschau>
          <p className="text-sm text-slate-700">
            {fuelle(t.gesamt, { gueltig: v.gueltig, gesamt: v.zeilen.length })} {fehlerhaft > 0 && <span className="text-red-700">{fuelle(t.fehlerZeilen, { anzahl: fehlerhaft })}</span>}
          </p>
          <div className="overflow-x-auto">
            <table className="tabelle" data-nicht-sortieren="">
              <thead>
                <tr>
                  <th>{t.zeile}</th>
                  <th>{t.haus}</th>
                  <th>{t.gesellschaft}</th>
                  <th>{t.art}</th>
                  <th>{t.versicherer}</th>
                  <th>{t.ablauf}</th>
                  <th className="text-right">{t.praemie}</th>
                  <th>{t.fehler}</th>
                </tr>
              </thead>
              <tbody>
                {v.zeilen.map((z) => (
                  <tr key={z.zeile} className={z.fehler.length ? "bg-red-50" : undefined}>
                    <td>{z.zeile}</td>
                    <td>{z.haus ?? "–"}</td>
                    <td>{z.gesellschaft ?? "–"}</td>
                    <td>{z.art ?? "–"}</td>
                    <td>{z.versicherer ?? "–"}</td>
                    <td>{z.ablauf ?? "–"}</td>
                    <td className="text-right tabular-nums">{z.praemie ?? "–"}</td>
                    <td className="text-xs">{z.fehler.length ? <span className="text-red-700">{z.fehler.join("; ")}</span> : <span className="text-emerald-700">{t.ok}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {v.gueltig > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                startTransition(() => ausfuehren(fd));
              }}
            >
              <input type="hidden" name="dateiname" value={v.dateiname} />
              <input type="hidden" name="daten" value={v.daten} />
              <input type="hidden" name="modus" value="uebernehmen" />
              <button type="submit" className={knopfKlasse("primaer")} disabled={laeuft}>
                {fuelle(t.uebernehmen, { anzahl: v.gueltig })}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
