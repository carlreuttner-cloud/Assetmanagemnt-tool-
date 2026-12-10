"use client";

import { startTransition, useActionState } from "react";
import Link from "next/link";
import { knopfKlasse } from "@/components/klassen";
import { fuelle } from "@/i18n/fuelle";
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
  status: string;
  statusNamen: Record<"neu" | "geaendert" | "unveraendert", string>;
  aendert: string;
  zusammenfassung: string;
  nichtsZuTun: string;
  doppelt: string;
  doppeltLink: string;
  doppeltBestaetigung: string;
  protokollLink: string;
};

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
      {ergebnis.ok && (
        <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800" data-import-ok>
          {ergebnis.ok}{" "}
          {ergebnis.importId && (
            <Link href={`/importe/${ergebnis.importId}`} className="underline">
              {t.protokollLink}
            </Link>
          )}
        </p>
      )}
      {v && (
        <div className="space-y-3" data-import-vorschau>
          <p className="text-sm text-slate-700">
            {fuelle(t.zusammenfassung, { neu: v.neu, geaendert: v.geaendert, unveraendert: v.unveraendert })} {fehlerhaft > 0 && <span className="text-red-700">{fuelle(t.fehlerZeilen, { anzahl: fehlerhaft })}</span>}
          </p>
          {v.doppelt && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status" data-doppelt>
              {fuelle(t.doppelt, { datum: v.doppelt.am })}{" "}
              <Link href={`/importe/${v.doppelt.importId}`} className="underline">
                {t.doppeltLink}
              </Link>
            </p>
          )}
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
                  <th>{t.status}</th>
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
                    <td className="text-xs" data-status={z.status ?? "fehler"}>
                      {z.fehler.length ? (
                        <span className="text-red-700">{z.fehler.join("; ")}</span>
                      ) : (
                        <span className={z.status === "unveraendert" ? "text-slate-500" : z.status === "geaendert" ? "text-amber-700" : "text-emerald-700"}>
                          {z.status ? t.statusNamen[z.status] : t.ok}
                          {z.aenderungen.length > 0 && ` (${fuelle(t.aendert, { felder: z.aenderungen.join(", ") })})`}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {v.gueltig === 0 && fehlerhaft === 0 && <p className="text-sm text-slate-600">{t.nichtsZuTun}</p>}
          {v.gueltig > 0 && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                startTransition(() => ausfuehren(fd));
              }}
            >
              <input type="hidden" name="dateiname" value={v.dateiname} />
              <input type="hidden" name="ablage" value={v.ablage} />
              {v.doppelt && (
                <label className="flex items-center gap-2 text-sm text-amber-900">
                  <input type="checkbox" name="doppeltBestaetigt" value="ja" required className="h-4 w-4" />
                  {t.doppeltBestaetigung}
                </label>
              )}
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
