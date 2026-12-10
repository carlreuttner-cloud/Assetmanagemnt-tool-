"use client";

import { startTransition, useActionState, useState } from "react";
import { fuelle, texte, type Texte } from "@/i18n";
import { Feld, Marke, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { formatierer } from "@/lib/format";
import { DateiHinweise, ImportLink } from "./datei-rueckfrage";
import { kontoauszugUebernehmen, kontoauszugVorschau, type AuszugDatei, type AuszugStatus, type AuszugVorschauErgebnis } from "./kontoauszug-aktionen";

type KreditOption = { id: string; text: string };
const TON: Record<AuszugStatus, "gut" | "neutral" | "warnung" | "schlecht"> = {
  neu: "gut",
  vorhanden: "neutral",
  abweichend: "warnung",
  ohneSaldo: "schlecht",
  waehrung: "schlecht",
  ohneKredit: "warnung",
};

function Vorschau({
  dateien,
  kredite,
  t,
  mandant,
  neuPruefen,
  verwerfen,
  pruefenLaeuft,
}: {
  dateien: AuszugDatei[];
  kredite: KreditOption[];
  t: Texte;
  mandant: { waehrung: string; sprache: string };
  neuPruefen: (fd: FormData) => void;
  verwerfen: () => void;
  pruefenLaeuft: boolean;
}) {
  const tk = t.kontoauszuege;
  const ti = t.importe;
  const f = formatierer(mandant);
  const start = () => Object.fromEntries(dateien.flatMap((d, i) => d.auszuege.map((a) => [`${i}:${a.schluessel}`, a.kreditId ?? ""])));
  const [auswahl, setAuswahl] = useState<Record<string, string>>(start);
  const [ergebnis, uebernehmen, laeuft] = useActionState<{ fehler?: string; ok?: string; importIds?: string[] }, FormData>(kontoauszugUebernehmen, {});
  const [doppeltOk, setDoppeltOk] = useState<Record<number, boolean>>({});
  const neuIn = (d: AuszugDatei) => d.auszuege.some((a) => a.status === "neu" || a.status === "abweichend");
  const bestaetigungFehlt = dateien.some((d, i) => d.doppelt && neuIn(d) && !doppeltOk[i]);
  const geaendert = dateien.some((d, i) => d.auszuege.some((a) => (a.kreditId ?? "") !== auswahl[`${i}:${a.schluessel}`]));
  const formDaten = () => {
    const fd = new FormData();
    fd.set(
      "dateienJson",
      JSON.stringify(
        dateien.map((d, i) => ({
          ablage: d.ablage,
          dateiname: d.dateiname,
          doppeltBestaetigt: !!doppeltOk[i],
          auswahl: Object.fromEntries(d.auszuege.map((a) => [a.schluessel, auswahl[`${i}:${a.schluessel}`] ?? ""])),
        })),
      ),
    );
    return fd;
  };
  const anzahl = dateien.reduce((s, d) => s + d.auszuege.filter((a) => a.status === "neu" || a.status === "abweichend").length, 0);

  return (
    <div className="space-y-4">
      {dateien.map((d, i) => (
        <div key={`${d.dateiname}-${i}`} className="rounded-lg border border-slate-200 p-4" data-auszug-datei={d.dateiname}>
          <div className="font-medium">{d.dateiname}</div>
          <div className="text-xs text-slate-500">
            {[d.format, fuelle(tk.anzahlAuszuege, { anzahl: d.auszuege.length }), `SHA-256 ${d.pruefsumme.slice(0, 16)}…`].filter(Boolean).join(" · ")}
          </div>
          <DateiHinweise d={{ ablage: d.ablage, dateiname: d.dateiname, blatt: null, blaetter: [], zuordnung: "", zuordnungGemerkt: false, doppelt: d.doppelt }} t={t} sprache={mandant.sprache} />
          {d.doppelt && neuIn(d) && !ergebnis.ok && (
            <label className="mt-2 flex items-center gap-2 text-sm text-amber-900">
              <input type="checkbox" checked={!!doppeltOk[i]} onChange={(e) => setDoppeltOk((x) => ({ ...x, [i]: e.target.checked }))} className="h-4 w-4" />
              {t.importprotokoll.doppeltBestaetigung}
            </label>
          )}
          {d.fehler ? (
            <p className="mt-2 text-sm text-red-700">{tk.fehler[d.fehler]}</p>
          ) : (
            <div className="mt-3">
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tk.konto}</th>
                    <th>{tk.auszug}</th>
                    <th>{tk.stichtag}</th>
                    <th className={rechts}>{tk.schlusssaldo}</th>
                    <th>{tk.art}</th>
                    <th>{ti.kredit}</th>
                    <th>{ti.ergebnis}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.auszuege.map((a) => {
                    const key = `${i}:${a.schluessel}`;
                    return (
                      <tr key={key} data-auszug={a.auszugNummer ?? a.nr}>
                        <td className="font-mono text-xs">{a.konto || t.allgemein.unbekannt}</td>
                        <td className="text-xs">
                          {a.auszugNummer ?? "–"}
                          <div className="text-slate-500">
                            {a.erstelltAm ? fuelle(tk.erstellt, { datum: f.datum(a.erstelltAm) }) : null} {fuelle(tk.umsaetze, { anzahl: a.umsaetze })}
                          </div>
                        </td>
                        <td>{a.stichtag ? f.datum(a.stichtag) : t.allgemein.unbekannt}</td>
                        <td className={rechts}>
                          {a.betrag ? f.betrag(a.betrag) : "–"}
                          <div className="text-xs text-slate-500">{a.richtung ? tk.richtung[a.richtung] : ""}</div>
                        </td>
                        <td>{a.art ? t.saldoArten[a.art] : "–"}</td>
                        <td>
                          <select
                            value={auswahl[key] ?? ""}
                            onChange={(e) => setAuswahl((x) => ({ ...x, [key]: e.target.value }))}
                            className="block w-full min-w-48 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
                            aria-label={ti.kredit}
                          >
                            <option value="">{ti.kreditWaehlen}</option>
                            {kredite.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.text}
                              </option>
                            ))}
                          </select>
                          {a.kreditId && a.erkanntUeber && a.erkanntUeber !== "auswahl" && (
                            <span className="mt-1 block text-xs text-slate-500">{fuelle(ti.kreditErkannt, { merkmal: tk.merkmal[a.erkanntUeber] })}</span>
                          )}
                        </td>
                        <td>
                          <Marke ton={TON[a.status]}>{tk.status[a.status]}</Marke>
                          {a.status === "abweichend" && a.vorhandenBetrag && (
                            <div className="mt-1 text-xs text-amber-700">{fuelle(tk.abweichendHinweis, { betrag: f.betrag(a.vorhandenBetrag) })}</div>
                          )}
                          {a.status === "waehrung" && <div className="mt-1 text-xs text-red-700">{a.waehrung}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            </div>
          )}
        </div>
      ))}
      <p className="text-xs text-slate-500">{tk.uebernahmeHinweis}</p>
      <div className="flex flex-wrap items-center gap-3">
        {ergebnis.ok ? (
          <>
            <span className="text-sm text-emerald-700">{ergebnis.ok}</span>
            <ImportLink id={ergebnis.importIds?.length === 1 ? ergebnis.importIds[0] : ergebnis.importIds?.length ? "" : undefined} t={t} />
          </>
        ) : geaendert ? (
          <button type="button" disabled={pruefenLaeuft} onClick={() => neuPruefen(formDaten())} className={knopfKlasse("primaer")}>
            {ti.vorschau}
          </button>
        ) : anzahl > 0 ? (
          <button type="button" disabled={laeuft || bestaetigungFehlt} onClick={() => startTransition(() => uebernehmen(formDaten()))} className={knopfKlasse("primaer")}>
            {fuelle(tk.uebernehmen, { anzahl })}
          </button>
        ) : (
          <span className="text-sm text-slate-600">{ti.nichtsZuTun}</span>
        )}
        <button type="button" onClick={verwerfen} className={knopfKlasse("sekundaer")}>
          {ti.verwerfen}
        </button>
        {ergebnis.fehler && (
          <span role="alert" className="text-sm text-red-700">
            {ergebnis.fehler}
          </span>
        )}
      </div>
    </div>
  );
}

export function KontoauszugImport({ kredite, mandant }: { kredite: KreditOption[]; mandant: { waehrung: string; sprache: string } }) {
  const t = texte(mandant.sprache);
  const tk = t.kontoauszuege;
  const [ergebnis, pruefen, laeuft] = useActionState<AuszugVorschauErgebnis, FormData>(kontoauszugVorschau, {});
  const [aktiv, setAktiv] = useState(false);
  const [runde, setRunde] = useState(0);
  const starte = (fd: FormData) => {
    setAktiv(true);
    setRunde((r) => r + 1);
    startTransition(() => pruefen(fd));
  };

  if (aktiv && laeuft) return <p className="text-sm text-slate-500">{t.allgemein.laden}</p>;
  if (aktiv && ergebnis.dateien) {
    return (
      <Vorschau key={runde} dateien={ergebnis.dateien} kredite={kredite} t={t} mandant={mandant} neuPruefen={starte} verwerfen={() => setAktiv(false)} pruefenLaeuft={laeuft} />
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        starte(new FormData(e.currentTarget));
      }}
    >
      <p className="text-sm text-slate-600">{tk.hinweis}</p>
      <Feld name="dateien" label={t.importe.dateien} typ="file" accept=".xml,.sta,.mt940,.txt,.940,text/xml,application/xml,text/plain" multiple pflicht />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={laeuft} className={knopfKlasse("primaer")}>
          {t.importe.vorschau}
        </button>
        {aktiv && ergebnis.fehler && !laeuft && (
          <span role="alert" className="text-sm text-red-700">
            {ergebnis.fehler}
          </span>
        )}
      </div>
    </form>
  );
}
