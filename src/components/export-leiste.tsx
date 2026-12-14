"use client";

import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { Ausklappmenue, MENUE_EINTRAG } from "@/components/ausklappmenue";
import { hatSpaetereModelle, ladeExportModelle, leseExportModelle } from "@/lib/export/modelle-lesen";
import { WERKZEUG_KNOPF } from "@/components/klassen";
import { exportAuswahlPruefen, type KiPruefErgebnis } from "@/app/(app)/export/aktionen";
import { fuelle } from "@/i18n/fuelle";
import { blattName, dateiName } from "@/lib/export";
import { ansichtZuModell, type AnsichtTexte } from "@/lib/export/ansicht";
import { filterInWorten, leseAnsicht, leseDiagramme } from "@/lib/export/ansicht-lesen";
import type { ExportModell } from "@/lib/export/modell";
import { alleAn, auswahlBeschreibung, auswahlInfo, pruefeAuswahl, wendeAuswahlAn, type AuswahlTexte, type ExportAuswahl } from "@/lib/export-auswahl";
import { datumFormat } from "@/lib/intl";

type Texte = {
  exportieren: string;
  excel: string;
  pdf: string;
  excelTitel: string;
  pdfTitel: string;
  laeuft: string;
  monat: string;
  jahr: string;
  /** Abkürzung → Erklärung (für den Fuß des Blatts) */
  glossar: Record<string, string>;
  klassisch: Omit<AnsichtTexte, "glossar"> & { wer: string; wann: string; standZum: string; filter: string; keineFilter: string; untermenue: string };
  auswahl: {
    titel: string;
    beschreibung: string;
    aufEinenBlick: string;
    abschnitte: string;
    kacheln: string;
    spalten: string;
    zeilen: string;
    spalte: string;
    spaltenWaehlen: string;
    alle: string;
    keine: string;
    pruefung: string;
    regelOk: string;
    kiPruefen: string;
    kiLaeuft: string;
    kiDatenschutz: string;
    kiOk: string;
    kiPraefix: string;
    kiFehler: string;
    abbrechen: string;
    exportieren: string;
    regeln: AuswahlTexte;
  };
};

/** Angaben für Kopf Zeile 2 und 3 (Wer, Wann) des Ersatz-Exports. */
type Kopf = { mandant: string; benutzer: string; sprache: string; standZum: string | null };

const datumText = (sprache: string, d: Date) => datumFormat(sprache, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);

/**
 * Excel-Export und PDF über den Druckdialog. Excel liefert genau ein Blatt im Layout „Klassisch“:
 * aus dem Exportmodell der Seite (ExportDaten), sonst aus der Ansicht (Ersatz-Export). Vor dem
 * Export wählt man Abschnitte und Spalten; Regeln prüfen die Auswahl sofort, die KI auf Wunsch.
 */
export function ExportLeiste({ texte, kopf, ki }: { texte: Texte; kopf: Kopf; ki: { erlaubt: boolean } }) {
  const [laeuft, setLaeuft] = useState(false);
  const [modell, setModell] = useState<ExportModell | null>(null);
  const [eigeneModelle, setEigeneModelle] = useState<Array<{ name: string; modell: ExportModell }>>([]);
  // Exportmodelle der Seite werden erst beim Öffnen des Menüs vom Server geholt (ExportDaten)
  const [laedt, setLaedt] = useState(false);
  const leseModelle = () => {
    const wurzel = document.getElementById("inhalt") ?? document;
    if (!hatSpaetereModelle(wurzel)) return setEigeneModelle(leseExportModelle(wurzel));
    setEigeneModelle([]);
    setLaedt(true);
    void ladeExportModelle(window.location.href)
      .then(setEigeneModelle)
      .finally(() => setLaedt(false));
  };
  const [auswahl, setAuswahl] = useState<ExportAuswahl | null>(null);
  const [kiStand, setKiStand] = useState<{ laeuft: boolean; ergebnis: KiPruefErgebnis | null }>({ laeuft: false, ergebnis: null });
  const ta = texte.auswahl;
  const tk = texte.klassisch;

  /** Ersatz-Export: Modell aus der sichtbaren Ansicht. */
  async function ausAnsicht(inhalt: HTMLElement): Promise<ExportModell> {
    const gelesen = { ...leseAnsicht(inhalt, texte.monat, texte.jahr), diagramme: await leseDiagramme(inhalt) };
    const filter = filterInWorten(inhalt);
    const ansicht = document.querySelector("[data-ansicht]")?.textContent?.trim() ?? "";
    const stichtag = kopf.standZum ? new Date(`${kopf.standZum}T00:00:00Z`) : new Date();
    const wer = [fuelle(tk.wer, { mandant: kopf.mandant }), ansicht, filter].filter(Boolean).join(" · ");
    const wann = [
      fuelle(tk.wann, { stichtag: datumText(kopf.sprache, stichtag), erstellt: datumText(kopf.sprache, new Date()), von: kopf.benutzer }),
      kopf.standZum ? fuelle(tk.standZum, { datum: datumText(kopf.sprache, stichtag) }) : "",
      filter ? fuelle(tk.filter, { filter }) : tk.keineFilter,
    ]
      .filter(Boolean)
      .join(" · ");
    return ansichtZuModell(gelesen, { titel: gelesen.seitenTitel, wer, wann }, { ...tk, glossar: texte.glossar });
  }

  async function oeffnen(eigenes?: ExportModell) {
    const inhalt = document.getElementById("inhalt");
    if (!inhalt) return;
    const m = eigenes ?? (await ausAnsicht(inhalt));
    const info = auswahlInfo(m);
    setModell(m);
    setAuswahl(alleAn(info.gruppen, info.abschnitte, m.aufEinenBlick.length > 0));
    setKiStand({ laeuft: false, ergebnis: null });
  }
  const schliessen = () => {
    setModell(null);
    setAuswahl(null);
  };
  // Esc schließt den Auswahldialog
  useEffect(() => {
    if (!modell) return;
    const taste = (e: KeyboardEvent) => e.key === "Escape" && schliessen();
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [modell]);

  const info = modell ? auswahlInfo(modell) : null;
  const regelHinweise = modell && auswahl && info ? pruefeAuswahl(info.gruppen, info.abschnitte, auswahl, ta.regeln) : [];
  const nichtsGewaehlt = !!auswahl && !auswahl.kacheln && !Object.values(auswahl.abschnitte).some(Boolean);

  async function kiPruefen() {
    if (!modell || !auswahl || !info) return;
    setKiStand({ laeuft: true, ergebnis: null });
    try {
      const ergebnis = await exportAuswahlPruefen(
        auswahlBeschreibung(
          modell.titel,
          info.gruppen,
          info.abschnitte,
          modell.aufEinenBlick.map((k) => k.bezeichnung),
          auswahl,
        ),
      );
      setKiStand({ laeuft: false, ergebnis });
    } catch {
      setKiStand({ laeuft: false, ergebnis: { status: "fehler", meldung: ta.kiFehler } });
    }
  }

  async function excel() {
    if (!modell || !auswahl) return;
    setLaeuft(true);
    try {
      const { klassischXlsx } = await import("@/lib/excel/klassisch");
      const puffer = await klassischXlsx(wendeAuswahlAn(modell, auswahl), blattName(modell.blatt || modell.titel, new Set()), { unbekannt: tk.unbekannt });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([puffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      link.download = dateiName(modell.blatt || modell.titel, new Date().toISOString().slice(0, 10), "xlsx");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      schliessen();
    } catch (fehler) {
      console.error("Excel-Export fehlgeschlagen", fehler);
    } finally {
      setLaeuft(false);
    }
  }

  const setzeSpalten = (gruppe: string, aenderung: (x: boolean[]) => boolean[]) =>
    setAuswahl((a) => (a ? { ...a, spalten: { ...a.spalten, [gruppe]: aenderung(a.spalten[gruppe] ?? []) } } : a));
  const setzeAbschnitt = (id: string, an: boolean) => setAuswahl((a) => (a ? { ...a, abschnitte: { ...a.abschnitte, [id]: an } } : a));

  /** Spaltenwahl einer Gruppe (gemeinsame Spalten oder eigene Spalten eines Abschnitts). */
  const spaltenWahl = (gruppe: string, namen: string[]) => {
    const an = auswahl?.spalten[gruppe] ?? [];
    return (
      <details className="mt-2" data-export-spalten={gruppe}>
        <summary className="cursor-pointer text-xs text-slate-600">
          {ta.spaltenWaehlen} ({an.filter(Boolean).length}/{namen.length})
        </summary>
        <div className="mt-2 flex gap-3 text-xs">
          <button type="button" className="text-slate-600 underline" onClick={() => setzeSpalten(gruppe, (x) => x.map(() => true))}>
            {ta.alle}
          </button>
          <button type="button" className="text-slate-600 underline" onClick={() => setzeSpalten(gruppe, (x) => x.map(() => false))}>
            {ta.keine}
          </button>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {namen.map((name, i) => (
            <label key={i} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={!!an[i]} onChange={(e) => setzeSpalten(gruppe, (x) => x.map((w, j) => (j === i ? e.target.checked : w)))} />
              {name}
            </label>
          ))}
        </div>
      </details>
    );
  };

  const knopf = "rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60";
  const hinweisFarbe = (art: "warnung" | "hinweis") => (art === "warnung" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-700");
  const gemeinsam = info?.gruppen.find((g) => g.id === "");
  return (
    <div data-nicht-drucken>
      <Ausklappmenue
        rechts
        klasse={WERKZEUG_KNOPF}
        titel={texte.exportieren}
        beimOeffnen={leseModelle}
        knopf={
          <>
            <Download aria-hidden className="size-4" />
            {laeuft ? texte.laeuft : texte.exportieren}
          </>
        }
        data-export-menue
      >
        {eigeneModelle.length > 1 ? (
          // Mehrere Downloads der Seite (z. B. „Übersicht“ und „Entwicklung“): je Eintrag ein eigenes Blatt
          eigeneModelle.map((e, i) => (
            <button key={i} type="button" role="menuitem" className={MENUE_EINTRAG} onClick={() => oeffnen(e.modell)} disabled={laeuft || laedt} title={texte.excelTitel} data-export="excel" data-export-eintrag={e.name}>
              <FileSpreadsheet aria-hidden className="size-4 text-slate-500" />
              {fuelle(tk.untermenue, { name: e.name || e.modell.titel })}
            </button>
          ))
        ) : (
          <button type="button" role="menuitem" className={MENUE_EINTRAG} onClick={() => oeffnen(eigeneModelle[0]?.modell)} disabled={laeuft || laedt} title={texte.excelTitel} data-export="excel" data-export-laedt={laedt ? "" : undefined}>
            <FileSpreadsheet aria-hidden className="size-4 text-slate-500" />
            {laedt ? texte.laeuft : texte.excel}
          </button>
        )}
        <button type="button" role="menuitem" className={MENUE_EINTRAG} onClick={() => window.print()} title={texte.pdfTitel} data-export="pdf">
          <Printer aria-hidden className="size-4 text-slate-500" />
          {texte.pdf}
        </button>
      </Ausklappmenue>

      {modell && auswahl && info && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-schleier/40 p-4 sm:p-10" role="presentation" onClick={schliessen}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-auswahl-titel"
            data-export-auswahl
            className="w-full max-w-3xl rounded-xl bg-white p-6 text-sm shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="export-auswahl-titel" className="text-lg font-semibold text-slate-900">
              {ta.titel}
            </h2>
            <p className="mt-1 text-slate-600">{ta.beschreibung}</p>

            <div className="mt-4 space-y-2">
              {modell.aufEinenBlick.length > 0 && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={auswahl.kacheln} onChange={(e) => setAuswahl({ ...auswahl, kacheln: e.target.checked })} />
                  <span className="font-medium">{ta.aufEinenBlick}</span>
                  <span className="text-xs text-slate-500">
                    ({modell.aufEinenBlick.length} {ta.kacheln})
                  </span>
                </label>
              )}
              {gemeinsam && (
                <div className="rounded-lg border border-slate-200 p-3" data-export-tabelle="">
                  <span className="font-medium">{ta.spalten}</span>
                  {spaltenWahl("", gemeinsam.spalten)}
                </div>
              )}
              {info.abschnitte.length > 0 && <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{ta.abschnitte}</h3>}
              {info.abschnitte.map((a) => {
                const eigene = info.gruppen.find((g) => g.id === a.id && a.gruppe === a.id);
                return (
                  <div key={a.id} className="rounded-lg border border-slate-200 p-3" data-export-tabelle={a.titel}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={!!auswahl.abschnitte[a.id]} onChange={(e) => setzeAbschnitt(a.id, e.target.checked)} />
                      <span className="font-medium">{a.titel}</span>
                      <span className="text-xs text-slate-500">
                        ({eigene ? `${(auswahl.spalten[a.id] ?? []).filter(Boolean).length}/${eigene.spalten.length} ${ta.spalten}, ` : ""}
                        {a.zeilen} {ta.zeilen})
                      </span>
                    </label>
                    {eigene && auswahl.abschnitte[a.id] && spaltenWahl(a.id, eigene.spalten)}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-2" aria-live="polite">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{ta.pruefung}</h3>
              {regelHinweise.length === 0 ? (
                <p className="text-xs text-emerald-800">{ta.regelOk}</p>
              ) : (
                <ul className="space-y-1">
                  {regelHinweise.map((h, i) => (
                    <li key={i} className={`rounded border px-2 py-1 text-xs ${hinweisFarbe(h.art)}`}>
                      {h.text}
                    </li>
                  ))}
                </ul>
              )}
              {ki.erlaubt && (
                <div className="pt-1">
                  <button type="button" className={knopf} onClick={kiPruefen} disabled={kiStand.laeuft || nichtsGewaehlt}>
                    {kiStand.laeuft ? ta.kiLaeuft : ta.kiPruefen}
                  </button>
                  <span className="ml-2 text-xs text-slate-500">{ta.kiDatenschutz}</span>
                  {kiStand.ergebnis?.status === "fehler" && <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900">{kiStand.ergebnis.meldung}</p>}
                  {kiStand.ergebnis?.status === "ok" && (
                    <div className="mt-2">
                      {kiStand.ergebnis.hinweise.length === 0 ? (
                        <p className="text-xs text-emerald-800">{ta.kiOk}</p>
                      ) : (
                        <ul className="space-y-1">
                          {kiStand.ergebnis.hinweise.map((h, i) => (
                            <li key={i} className={`rounded border px-2 py-1 text-xs ${hinweisFarbe(h.art)}`}>
                              {ta.kiPraefix} {h.text}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-1 text-[11px] text-slate-500">{kiStand.ergebnis.quelle}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50" onClick={schliessen}>
                {ta.abbrechen}
              </button>
              <button type="button" className="rounded-md bg-knopf px-3 py-1.5 font-medium text-knopf-text hover:bg-knopf-hover disabled:opacity-50" onClick={excel} disabled={laeuft || nichtsGewaehlt} data-export-start>
                {laeuft ? texte.laeuft : ta.exportieren}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
