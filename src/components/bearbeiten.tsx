"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { speichereAenderungen } from "@/app/(app)/bearbeiten-aktion";
import { aenderungsSchluessel, type Aenderung, type FeldTyp } from "@/lib/bearbeiten";

/**
 * Bearbeiten-Modus (Grundregel 3), Teil im Browser:
 * - Der Schalter „Bearbeiten“ erscheint oben nur, wenn die Ansicht änderbare Felder enthält. Die Felder
 *   werden auf dem Server nur für Benutzer mit Recht „schreiben“ im Bereich als änderbar ausgegeben.
 * - Im normalen Modus ist nichts direkt änderbar.
 * - Geänderte Felder bleiben bis zum Speichern hervorgehoben. Speichern, Verwerfen und Rückgängig
 *   (letzte Änderung) gelten für alle Änderungen gemeinsam. Nach dem Speichern rechnet der Server die
 *   Ansicht neu, damit alle abhängigen Kennzahlen den neuen Wert verwenden.
 */

export type BearbeitenTexte = {
  schalter: string;
  an: string;
  aus: string;
  hinweis: string;
  modus: string;
  anzahl: string;
  keine: string;
  speichern: string;
  speichert: string;
  verwerfen: string;
  verwerfenFrage: string;
  rueckgaengig: string;
  verlassenFrage: string;
  ueberschreiben: string;
  ueberschrieben: string;
  berechnet: string;
  zurueckZurBerechnung: string;
  wirdZurueckgesetzt: string;
  angaben: string;
  neuerWert: string;
  geaendert: string;
};

type Eintrag = { aenderung: Aenderung; label: string; alt: string; neu: string };
type Kontext = {
  an: boolean;
  felder: number;
  umschalten: () => void;
  aenderungen: Map<string, Eintrag>;
  fehlerJe: Record<string, string>;
  setze: (schluessel: string, eintrag: Eintrag | null) => void;
  registriere: () => () => void;
  texte: BearbeitenTexte;
};

const BearbeitenKontext = createContext<Kontext | null>(null);

function useBearbeiten(): Kontext | null {
  return useContext(BearbeitenKontext);
}

/** Umschließt den Inhaltsbereich: Schalter, Leiste mit Speichern/Verwerfen/Rückgängig und die Felder. */
export function BearbeitenBereich({ texte, kopf, children }: { texte: BearbeitenTexte; kopf: ReactNode; children: ReactNode }) {
  const [an, setAn] = useState(false);
  const [felder, setFelder] = useState(0);
  const [aenderungen, setAenderungen] = useState<Map<string, Eintrag>>(new Map());
  const [verlauf, setVerlauf] = useState<Array<{ schluessel: string; vorher: Eintrag | undefined }>>([]);
  const [fehlerJe, setFehlerJe] = useState<Record<string, string>>({});
  const [meldung, setMeldung] = useState<{ ok?: string; fehler?: string } | null>(null);
  const [laeuft, starte] = useTransition();
  const pfad = usePathname();
  const letzterPfad = useRef(pfad);

  // Neue Ansicht: Modus aus, nicht gespeicherte Änderungen verworfen (das Verlassen wird vorher abgefragt).
  useEffect(() => {
    if (letzterPfad.current === pfad) return;
    letzterPfad.current = pfad;
    setAn(false);
    setAenderungen(new Map());
    setVerlauf([]);
    setFehlerJe({});
    setMeldung(null);
  }, [pfad]);

  useEffect(() => {
    if (aenderungen.size === 0) return;
    const warnen = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warnen);
    return () => window.removeEventListener("beforeunload", warnen);
  }, [aenderungen.size]);

  const setze = (schluessel: string, eintrag: Eintrag | null) => {
    const vorher = aenderungen.get(schluessel);
    if (!eintrag && !vorher) return;
    if (eintrag && vorher && vorher.neu === eintrag.neu && vorher.aenderung.art === eintrag.aenderung.art) return;
    setVerlauf((v) => [...v, { schluessel, vorher }]);
    const neu = new Map(aenderungen);
    if (eintrag) neu.set(schluessel, eintrag);
    else neu.delete(schluessel);
    setAenderungen(neu);
    if (schluessel in fehlerJe) {
      const rest = { ...fehlerJe };
      delete rest[schluessel];
      setFehlerJe(rest);
    }
    setMeldung(null);
  };

  const registriere = useCallback(() => {
    setFelder((n) => n + 1);
    return () => setFelder((n) => n - 1);
  }, []);

  const rueckgaengig = () => {
    const letzte = verlauf.at(-1);
    if (!letzte) return;
    setVerlauf((v) => v.slice(0, -1));
    setAenderungen((alt) => {
      const neu = new Map(alt);
      if (letzte.vorher) neu.set(letzte.schluessel, letzte.vorher);
      else neu.delete(letzte.schluessel);
      return neu;
    });
  };
  const verwerfen = () => {
    setAenderungen(new Map());
    setVerlauf([]);
    setFehlerJe({});
    setMeldung(null);
  };
  const speichern = () => {
    const liste = Array.from(aenderungen.values()).map((e) => e.aenderung);
    starte(async () => {
      const ergebnis = await speichereAenderungen(liste);
      if (ergebnis.fehler) {
        setFehlerJe(ergebnis.fehlerJe ?? {});
        setMeldung({ fehler: ergebnis.fehler });
        return;
      }
      setAenderungen(new Map());
      setVerlauf([]);
      setFehlerJe({});
      setMeldung({ ok: ergebnis.ok });
    });
  };
  const umschalten = () => {
    if (an && aenderungen.size > 0 && !window.confirm(texte.verwerfenFrage)) return;
    if (an) verwerfen();
    setAn(!an);
  };

  const wert: Kontext = { an, felder, umschalten, aenderungen, fehlerJe, setze, registriere, texte };

  return (
    <BearbeitenKontext.Provider value={wert}>
      <div className="flex flex-wrap items-start gap-x-4">{kopf}</div>
      {an && (
        <div
          className="sticky top-0 z-30 mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 shadow-sm"
          data-bearbeiten-leiste
          data-nicht-drucken
        >
          <span className="font-medium">{texte.modus}</span>
          <span data-anzahl-aenderungen={aenderungen.size}>{aenderungen.size === 0 ? texte.keine : texte.anzahl.replace("{anzahl}", String(aenderungen.size))}</span>
          {meldung?.ok && <span className="text-emerald-700">{meldung.ok}</span>}
          {meldung?.fehler && <span className="text-red-700">{meldung.fehler}</span>}
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={rueckgaengig} disabled={verlauf.length === 0 || laeuft} className="rounded-md bg-white px-3 py-1 ring-1 ring-amber-300 ring-inset hover:bg-amber-100 disabled:opacity-50">
              ↶ {texte.rueckgaengig}
            </button>
            <button
              type="button"
              onClick={() => (aenderungen.size === 0 || window.confirm(texte.verwerfenFrage)) && verwerfen()}
              disabled={aenderungen.size === 0 || laeuft}
              className="rounded-md bg-white px-3 py-1 ring-1 ring-amber-300 ring-inset hover:bg-amber-100 disabled:opacity-50"
            >
              {texte.verwerfen}
            </button>
            <button type="button" onClick={speichern} disabled={aenderungen.size === 0 || laeuft} className="rounded-md bg-knopf px-3 py-1 font-medium text-white hover:bg-knopf-hover disabled:opacity-50" data-bearbeiten-speichern>
              {laeuft ? texte.speichert : texte.speichern}
            </button>
          </span>
        </div>
      )}
      {children}
    </BearbeitenKontext.Provider>
  );
}

/** Schalter „Bearbeiten“ oben in der Ansicht; nur sichtbar, wenn die Ansicht für den Benutzer änderbare Felder enthält. */
export function BearbeitenSchalter() {
  const k = useBearbeiten();
  if (!k || k.felder <= 0) return null;
  const { an, umschalten, texte } = k;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={an}
      title={texte.hinweis}
      onClick={umschalten}
      data-bearbeiten-schalter
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-xs ${an ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
    >
      <span className={`relative inline-block h-4 w-7 rounded-full transition ${an ? "bg-amber-500" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${an ? "left-3.5" : "left-0.5"}`} />
      </span>
      {texte.schalter}: {an ? texte.an : texte.aus}
    </button>
  );
}

const EINGABE = "w-full min-w-24 rounded border px-1.5 py-0.5 text-sm font-normal tabular-nums shadow-sm focus:outline-none";

/** Eingabefeld im Bearbeiten-Modus; übernimmt die Änderung beim Verlassen des Felds oder mit Enter. */
function Eingabe({
  wert,
  typ,
  label,
  geaendert,
  fehler,
  rechts,
  beiAenderung,
}: {
  wert: string;
  typ: FeldTyp | "prozent" | "faktor";
  label: string;
  geaendert: boolean;
  fehler?: string;
  rechts?: boolean;
  beiAenderung: (wert: string) => void;
}) {
  const [entwurf, setEntwurf] = useState(wert);
  const [vorherigerWert, setVorherigerWert] = useState(wert);
  if (vorherigerWert !== wert) {
    // Wert von außen geändert (Rückgängig, Verwerfen, Speichern): Entwurf angleichen
    setVorherigerWert(wert);
    setEntwurf(wert);
  }
  return (
    <span className="inline-flex flex-col gap-0.5">
      <input
        type={typ === "datum" ? "date" : "text"}
        inputMode={typ === "text" || typ === "datum" ? undefined : "decimal"}
        aria-label={label}
        title={label}
        value={entwurf}
        onChange={(e) => setEntwurf(e.target.value)}
        onBlur={() => entwurf !== wert && beiAenderung(entwurf)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEntwurf(wert);
        }}
        data-bearbeiten-feld
        data-geaendert={geaendert ? "" : undefined}
        className={`${EINGABE} ${rechts ? "text-right" : ""} ${
          fehler ? "border-red-400 bg-red-50" : geaendert ? "border-amber-400 bg-amber-50 ring-2 ring-amber-200" : "border-slate-300 bg-white focus:border-slate-500"
        }`}
      />
      {fehler && <span className="text-xs font-normal whitespace-normal text-red-700">{fehler}</span>}
    </span>
  );
}

/**
 * Ein Ausgangswert, der im Bearbeiten-Modus direkt geändert werden kann. Im normalen Modus nur die Anzeige.
 * `rohwert`: Wert für das Eingabefeld in deutscher Schreibweise (z. B. „1234,56“, Datum „JJJJ-MM-TT“).
 */
export function BearbeitbarFeld({
  ziel,
  typ,
  rohwert,
  label,
  anzeige,
  rechts,
}: {
  ziel: { art: "feld"; tabelle: Extract<Aenderung, { art: "feld" }>["tabelle"]; id: string; feld: string } | { art: "verkehrswert"; hausId: string };
  typ: FeldTyp;
  rohwert: string;
  label: string;
  anzeige: ReactNode;
  rechts?: boolean;
}) {
  const k = useBearbeiten();
  const registriere = k?.registriere;
  useEffect(() => registriere?.(), [registriere]);
  if (!k?.an) return <>{anzeige}</>;
  const schluessel = aenderungsSchluessel({ ...ziel, wert: "" } as Aenderung);
  const eintrag = k.aenderungen.get(schluessel);
  return (
    <Eingabe
      wert={eintrag?.neu ?? rohwert}
      typ={typ}
      label={label}
      rechts={rechts}
      geaendert={!!eintrag}
      fehler={k.fehlerJe[schluessel]}
      beiAenderung={(neu) => k.setze(schluessel, neu === rohwert ? null : { aenderung: { ...ziel, wert: neu } as Aenderung, label, alt: rohwert, neu })}
    />
  );
}

/**
 * Berechneter Wert, der bewusst manuell überschrieben werden kann. Überschrieben: Wert mit Marke
 * „manuell überschrieben“, der berechnete Wert bleibt daneben sichtbar. Im Bearbeiten-Modus: Angaben,
 * aus denen der Wert entsteht (änderbar), Eingabe zum Überschreiben und „zurück zur Berechnung“.
 */
export function UeberschreibbarWert({
  bezug,
  bezugId,
  kennzahl,
  einheit,
  label,
  berechnet,
  ueberschrieben,
  angaben,
}: {
  bezug: Extract<Aenderung, { art: "ueberschreiben" }>["bezug"];
  bezugId: string;
  kennzahl: string;
  einheit: "prozent" | "faktor";
  label: string;
  berechnet: ReactNode;
  ueberschrieben: { anzeige: string; rohwert: string; quelle: string } | null;
  angaben?: ReactNode;
}) {
  const k = useBearbeiten();
  const registriere = k?.registriere;
  useEffect(() => registriere?.(), [registriere]);
  const [offen, setOffen] = useState<"angaben" | "ueberschreiben" | null>(null);
  const tx = k?.texte;
  const marke = tx && (
    <span className="ml-1 rounded bg-violet-50 px-1 py-0.5 align-middle text-[10px] font-medium tracking-wide text-violet-800 uppercase ring-1 ring-violet-200 ring-inset" data-sortierung-ignorieren title={ueberschrieben?.quelle}>
      {tx.ueberschrieben}
    </span>
  );
  if (!k?.an || !tx) {
    if (!ueberschrieben) return <>{berechnet}</>;
    return (
      <span className="inline-flex flex-col" data-ueberschrieben>
        <span className="inline-flex items-baseline" title={ueberschrieben.quelle}>
          {ueberschrieben.anzeige}
          {marke}
        </span>
        <span className="text-xs font-normal text-slate-500">
          {tx?.berechnet}: {berechnet}
        </span>
      </span>
    );
  }
  const schluessel = aenderungsSchluessel({ art: "berechnung", bezug, bezugId, kennzahl });
  const eintrag = k.aenderungen.get(schluessel);
  const zuruecksetzen = eintrag?.aenderung.art === "berechnung";
  const aktuell = zuruecksetzen ? "" : (eintrag?.neu ?? ueberschrieben?.rohwert ?? "");
  const eingabeOffen = offen === "ueberschreiben" || !!eintrag || !!ueberschrieben;
  return (
    <span className="inline-flex flex-col items-start gap-0.5 text-left text-sm font-normal normal-case tracking-normal" data-ueberschreibbar>
      <span className="inline-flex items-baseline gap-1">
        {berechnet}
      </span>
      <span className="inline-flex gap-2 text-xs">
        {angaben && (
          <button type="button" onClick={() => setOffen(offen === "angaben" ? null : "angaben")} className="text-sky-700 hover:underline" aria-expanded={offen === "angaben"}>
            {tx.angaben}
          </button>
        )}
        {!eingabeOffen && (
          <button type="button" onClick={() => setOffen("ueberschreiben")} className="text-violet-700 hover:underline" data-ueberschreiben-oeffnen>
            {tx.ueberschreiben}
          </button>
        )}
      </span>
      {offen === "angaben" && angaben && <span className="block w-72 max-w-[85vw] rounded-md border border-slate-200 bg-white p-2 text-xs whitespace-normal shadow-sm">{angaben}</span>}
      {eingabeOffen && (
        <span className="inline-flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500">{tx.ueberschreiben}:</span>
          <span className="w-24">
            <Eingabe
              wert={aktuell}
              typ={einheit}
              label={`${label}: ${tx.ueberschreiben}`}
              rechts
              geaendert={!!eintrag && !zuruecksetzen}
              fehler={k.fehlerJe[schluessel]}
              beiAenderung={(neu) => {
                const basis = ueberschrieben?.rohwert ?? "";
                if (neu === basis) k.setze(schluessel, null);
                else if (!neu.trim()) k.setze(schluessel, ueberschrieben ? { aenderung: { art: "berechnung", bezug, bezugId, kennzahl }, label, alt: basis, neu: "" } : null);
                else k.setze(schluessel, { aenderung: { art: "ueberschreiben", bezug, bezugId, kennzahl, wert: neu }, label, alt: basis, neu });
              }}
            />
          </span>
        </span>
      )}
      {ueberschrieben && !zuruecksetzen && (
        <button
          type="button"
          onClick={() => k.setze(schluessel, { aenderung: { art: "berechnung", bezug, bezugId, kennzahl }, label, alt: ueberschrieben.rohwert, neu: "" })}
          className="rounded bg-white px-2 py-0.5 text-xs text-violet-800 ring-1 ring-violet-200 ring-inset hover:bg-violet-50"
          data-zurueck-zur-berechnung
        >
          {tx.zurueckZurBerechnung}
        </button>
      )}
      {zuruecksetzen && <span className="rounded bg-amber-50 px-1 text-xs text-amber-800 ring-2 ring-amber-200">{tx.wirdZurueckgesetzt}</span>}
    </span>
  );
}

/** Inhalt nur im Bearbeiten-Modus zeigen (z. B. Löschen-Knöpfe an Listen von Ausgangswerten). */
export function NurBeimBearbeiten({ children }: { children: ReactNode }) {
  const k = useBearbeiten();
  return k?.an ? <>{children}</> : null;
}
