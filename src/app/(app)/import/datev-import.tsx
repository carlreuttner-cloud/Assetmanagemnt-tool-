"use client";

import { startTransition, useActionState, useState } from "react";
import { Auswahl, Feld, Felder, Marke, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { formatierer } from "@/lib/format";
import { POSTEN } from "@/lib/import/datev";
import { datevUebernehmen, datevVorschau, type DatevErgebnis, type DatevVorschau } from "./datev-aktionen";
import { DateiHinweise, ImportLink, TabellenRueckfrageFelder } from "./datei-rueckfrage";

type Mandant = { waehrung: string; sprache: string };

function Vorschau({ v, t, mandant, neuPruefen, verwerfen, laeuftPruefen }: { v: DatevVorschau; t: Texte; mandant: Mandant; neuPruefen: (fd: FormData) => void; verwerfen: () => void; laeuftPruefen: boolean }) {
  const f = formatierer(mandant);
  const td = t.datev;
  const [zuordnung, setZuordnung] = useState<Record<string, string>>(() => Object.fromEntries(v.konten.map((k) => [k.konto, k.ziel ?? ""])));
  const [ergebnis, uebernehmen, laeuft] = useActionState<{ fehler?: string; ok?: string; importId?: string }, FormData>(datevUebernehmen, {});
  const [doppeltOk, setDoppeltOk] = useState(false);
  const eingabe = JSON.stringify({ ablage: v.datei.ablage, dateiname: v.datei.dateiname, blatt: v.datei.blatt ?? "", spalten: v.datei.zuordnung, gesellschaftId: v.gesellschaftId, jahr: String(v.jahr), beginn: v.beginn, ende: v.ende, rahmen: v.rahmen, zuordnung });
  const geaendert = v.konten.some((k) => (zuordnung[k.konto] ?? "") !== (k.ziel ?? ""));
  const postenName = (p: string) => (t.finanzen.posten as Record<string, string>)[p] ?? p;
  const sende = (aktion: (fd: FormData) => void) => {
    const fd = new FormData();
    fd.set("eingabeJson", eingabe);
    if (doppeltOk) fd.set("doppeltBestaetigt", "ja");
    startTransition(() => aktion(fd));
  };

  return (
    <div className="space-y-5">
      <div className="text-sm">
        <span className="font-medium">{v.dateiname}</span>
        <span className="ml-2 text-slate-600">
          {v.gesellschaft} · {td.jahr} {v.jahr} ({f.datum(v.beginn)} – {f.datum(v.ende)}) · {td.rahmenArten[v.rahmen]}
        </span>
        {v.kopf && <div className="mt-1 text-xs text-slate-500">{v.kopf}</div>}
      </div>
      <DateiHinweise d={v.datei} t={t} sprache={mandant.sprache} />
      {v.vorhanden && (
        <p className={`rounded-md px-3 py-2 text-sm ${v.vorhanden === "ENDGUELTIG" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`} data-datev-vorhanden={v.vorhanden}>
          {fuelle(v.vorhanden === "ENDGUELTIG" ? td.vorhandenEndgueltig : td.vorhandenEntwurf, { jahr: v.jahr })}
        </p>
      )}
      {v.unlesbar.length > 0 && <p className="text-sm text-amber-700">{fuelle(td.unlesbar, { anzahl: v.unlesbar.length, zeilen: v.unlesbar.slice(0, 10).join(", ") })}</p>}

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <Tabelle>
          <thead>
            <tr>
              <th>{td.konto}</th>
              <th>{td.bezeichnung}</th>
              <th className={rechts}>{td.saldo}</th>
              <th>{td.posten}</th>
            </tr>
          </thead>
          <tbody>
            {v.konten.map((k) => {
              const wert = zuordnung[k.konto] ?? "";
              return (
                <tr key={k.konto} data-datev-konto={k.konto}>
                  <td className="tabular-nums">{k.konto}</td>
                  <td>{k.bezeichnung || "–"}</td>
                  <td className={rechts}>{f.betrag(k.saldo)}</td>
                  <td>
                    <select
                      value={wert}
                      onChange={(e) => setZuordnung((z) => ({ ...z, [k.konto]: e.target.value }))}
                      className={`w-full max-w-64 rounded-md border bg-white px-2 py-1 text-sm ${wert === "" ? "border-amber-400" : "border-slate-300"}`}
                    >
                      <option value="">{td.offen}</option>
                      {POSTEN.map((p) => (
                        <option key={p} value={p}>
                          {postenName(p)}
                        </option>
                      ))}
                      <option value="ignorieren">{td.ignorieren}</option>
                    </select>
                    {wert !== (k.vorschlag ?? "") && (
                      <span className="ml-2 text-xs text-slate-500">
                        {td.vorschlag}: {k.vorschlag ? (k.vorschlag === "ignorieren" ? td.ignorieren : postenName(k.vorschlag)) : td.offen}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabelle>

        <div className="space-y-3 text-sm">
          <div className="font-medium">{td.summen}</div>
          {geaendert && <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">{td.geaendert}</p>}
          <dl className="space-y-1">
            {POSTEN.filter((p) => p !== "eigenkapital" && v.werte[p] !== undefined).map((p) => (
              <div key={p} className="flex justify-between gap-3">
                <dt>{postenName(p)}</dt>
                <dd className="tabular-nums">{f.betrag(v.werte[p])}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3">
              <dt>{td.kapitalkonten}</dt>
              <dd className="tabular-nums">{v.werte.eigenkapital ? f.betrag(v.werte.eigenkapital) : "–"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-1 font-medium" data-datev-jahresergebnis={v.jahresergebnis ?? ""}>
              <dt>{td.jahresergebnis}</dt>
              <dd className="tabular-nums">{v.jahresergebnis ? f.betrag(v.jahresergebnis) : t.allgemein.unbekannt}</dd>
            </div>
            <div className="flex justify-between gap-3 font-medium">
              <dt>{postenName("eigenkapital")}</dt>
              <dd className="tabular-nums">{v.eigenkapital ? f.betrag(v.eigenkapital) : t.allgemein.unbekannt}</dd>
            </div>
            <p className="text-xs text-slate-500">{td.eigenkapitalHinweis}</p>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-1">
              <dt>{td.aktiva}</dt>
              <dd className="tabular-nums">{f.betrag(v.aktiva)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{td.passiva}</dt>
              <dd className="tabular-nums">{f.betrag(v.passiva)}</dd>
            </div>
          </dl>
          {v.offen > 0 && <p className="text-amber-700">{fuelle(td.offenHinweis, { anzahl: v.offen })}</p>}
          {v.differenz && v.differenz !== "0.00" && v.differenz !== "-0.00" && <p className="text-amber-700">{fuelle(td.differenz, { betrag: f.betrag(v.differenz) })}</p>}
        </div>
      </div>

      {ergebnis.ok ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-emerald-700" data-datev-ergebnis>
            {ergebnis.ok}
          </span>
          <ImportLink id={ergebnis.importId} t={t} />
          <button type="button" onClick={verwerfen} className={knopfKlasse("sekundaer")}>
            {t.importe.verwerfen}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {v.datei.doppelt && (
            <label className="flex basis-full items-center gap-2 text-sm text-amber-900">
              <input type="checkbox" checked={doppeltOk} onChange={(e) => setDoppeltOk(e.target.checked)} className="h-4 w-4" />
              {t.importprotokoll.doppeltBestaetigung}
            </label>
          )}
          {geaendert && (
            <button type="button" disabled={laeuftPruefen} onClick={() => sende(neuPruefen)} className={knopfKlasse("sekundaer")}>
              {t.leerstandImport.neuPruefen}
            </button>
          )}
          <button type="button" disabled={laeuft || geaendert || v.vorhanden === "ENDGUELTIG" || (!!v.datei.doppelt && !doppeltOk)} onClick={() => sende(uebernehmen)} className={knopfKlasse("primaer")}>
            {td.uebernehmen}
          </button>
          <button type="button" onClick={verwerfen} className={knopfKlasse("sekundaer")}>
            {t.importe.verwerfen}
          </button>
          {v.offen > 0 && <Marke ton="warnung">{fuelle(td.offenHinweis, { anzahl: v.offen })}</Marke>}
          {ergebnis.fehler && (
            <span role="alert" className="text-sm text-red-700">
              {ergebnis.fehler}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function DatevImport({ mandant, gesellschaften, jahrVorwahl }: { mandant: Mandant; gesellschaften: Array<{ id: string; name: string }>; jahrVorwahl: number }) {
  const t = texte(mandant.sprache);
  const td = t.datev;
  const [ergebnis, pruefen, laeuft] = useActionState<DatevErgebnis, FormData>(datevVorschau, {});
  const [aktiv, setAktiv] = useState(false);
  const [schluessel, setSchluessel] = useState(0);

  if (aktiv && ergebnis.vorschau) {
    return (
      <Vorschau
        key={schluessel}
        v={ergebnis.vorschau}
        t={t}
        mandant={mandant}
        laeuftPruefen={laeuft}
        neuPruefen={(fd) => {
          setSchluessel((s) => s + 1);
          pruefen(fd);
        }}
        verwerfen={() => setAktiv(false)}
      />
    );
  }
  if (aktiv && laeuft) return <p className="text-sm text-slate-500">{t.allgemein.laden}</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setAktiv(true);
        setSchluessel((s) => s + 1);
        startTransition(() => pruefen(fd));
      }}
    >
      <p className="text-sm text-slate-600">{td.hinweis}</p>
      <Felder>
        {aktiv && ergebnis.rueckfrage && !laeuft ? (
          <TabellenRueckfrageFelder key={schluessel} r={ergebnis.rueckfrage} t={t} />
        ) : (
          <Feld name="datei" label={td.datei} typ="file" accept=".csv,.xlsx,.xls,text/csv,text/plain" pflicht breit />
        )}
        <Auswahl name="gesellschaftId" label={td.gesellschaft} pflicht optionen={gesellschaften.map((g) => ({ wert: g.id, text: g.name }))} leerText="" />
        <Auswahl name="rahmen" label={td.rahmen} pflicht wert="SKR04" optionen={(["SKR03", "SKR04"] as const).map((r) => ({ wert: r, text: td.rahmenArten[r] }))} />
        <Feld name="jahr" label={td.jahr} typ="number" inputMode="numeric" wert={String(jahrVorwahl)} pflicht />
        <Feld name="beginn" label={td.beginn} typ="date" />
        <Feld name="ende" label={td.ende} typ="date" />
      </Felder>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={laeuft} className={knopfKlasse("primaer")}>
          {aktiv && ergebnis.rueckfrage ? t.importprotokoll.zuordnungPruefen : t.importe.vorschau}
        </button>
        {ergebnis.fehler && (
          <span role="alert" className="text-sm text-red-700">
            {ergebnis.fehler}
          </span>
        )}
      </div>
    </form>
  );
}
