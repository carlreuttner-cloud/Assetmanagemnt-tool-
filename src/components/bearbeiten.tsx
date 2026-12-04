"use client";

import { WERKZEUG_KNOPF } from "@/components/klassen";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { speichereFeld, type SpeicherErgebnis } from "@/app/(app)/bearbeiten-aktion";
import { BEARBEITEN_COOKIE, aenderungsSchluessel, type Aenderung, type FeldTyp } from "@/lib/bearbeiten";

/**
 * Bearbeiten-Modus (Grundregel 3), Teil im Browser:
 * - Ein globaler Schalter „Bearbeiten“ oben rechts neben „Stichtage und Quellen“, sichtbar für alle Benutzer
 *   mit Schreibrecht in mindestens einem Bereich. Der Zustand steht in einem Cookie und gilt auf allen Seiten,
 *   bis er ausgeschaltet wird. Solange er an ist, zeigt ein schmaler Balken „Bearbeiten-Modus aktiv“.
 * - Im Modus ist jeder Ausgangswert dort änderbar, wo er steht: anklicken, ändern, Enter (Esc bricht ab).
 *   Gespeichert wird sofort je Feld an der Quelle; danach rechnet der Server die Ansicht neu.
 *   Kurz erscheint „gespeichert“ mit „Rückgängig“.
 * - Felder ohne Recht (Bereich nur lesen, Ausschnitt, Stichtags-Ansicht) zeigen im Modus ein Schloss mit Grund.
 * - Im normalen Modus ist nichts direkt änderbar.
 */

export type BearbeitenTexte = {
  schalter: string;
  an: string;
  aus: string;
  hinweis: string;
  balken: string;
  balkenHinweis: string;
  balkenAnzahl: string;
  balkenEinWert: string;
  balkenKeine: string;
  balkenNurGesperrt: string;
  balkenStand: string;
  ausschalten: string;
  anklicken: string;
  feldGespeichert: string;
  rueckgaengigGemacht: string;
  speichert: string;
  rueckgaengig: string;
  gesperrt: string;
  gesperrtStand: string;
  ueberschreiben: string;
  ueberschrieben: string;
  berechnet: string;
  zurueckZurBerechnung: string;
  angaben: string;
};

type Meldung = { text: string; rueckgaengig?: () => void; fehler?: boolean; id: number };
type Kontext = {
  an: boolean;
  /** Stichtags-Ansicht: Werte zeigen einen früheren Stand und sind gesperrt */
  stand: boolean;
  umschalten: () => void;
  texte: BearbeitenTexte;
  /** Speichert eine Änderung sofort; `zurueck` hebt sie wieder auf (für „Rückgängig“). */
  speichere: (a: Aenderung, label: string, zurueck: Aenderung | null) => Promise<SpeicherErgebnis>;
};

const BearbeitenKontext = createContext<Kontext | null>(null);

/** Seiten, auf denen Ausgangswerte änderbar sind (nur Bereiche mit Schreibrecht); Ziel im Balken, wenn die aktuelle Seite nichts Änderbares hat. */
export type BearbeitenZiel = { href: string; text: string };

/** Was die aktuelle Seite im Bearbeiten-Modus bietet: änderbare Werte, nur gesperrte oder gar keine. */
type Seitenstand = { aenderbar: number; gesperrt: number } | null;

/**
 * Zählt die änderbaren und gesperrten Werte im Inhaltsbereich und hält die Zahl aktuell, wenn die Seite
 * wechselt oder nachlädt. So kann der Balken sagen, ob auf dieser Seite überhaupt etwas änderbar ist.
 */
function useSeitenstand(an: boolean): Seitenstand {
  const pfad = usePathname();
  const [stand, setStand] = useState<Seitenstand>(null);
  useEffect(() => {
    if (!an) return;
    const inhalt = document.getElementById("inhalt");
    if (!inhalt) return;
    let rahmen = 0;
    const zaehlen = () => {
      cancelAnimationFrame(rahmen);
      rahmen = requestAnimationFrame(() => {
        const aenderbar = inhalt.querySelectorAll("[data-bearbeitbar], [data-ueberschreibbar], [data-bearbeiten-offen]").length;
        const gesperrt = inhalt.querySelectorAll("[data-bearbeiten-gesperrt]").length;
        setStand((alt) => (alt && alt.aenderbar === aenderbar && alt.gesperrt === gesperrt ? alt : { aenderbar, gesperrt }));
      });
    };
    zaehlen();
    const beobachter = new MutationObserver(zaehlen);
    beobachter.observe(inhalt, { childList: true, subtree: true });
    return () => {
      beobachter.disconnect();
      cancelAnimationFrame(rahmen);
    };
  }, [an, pfad]);
  return an ? stand : null;
}

function useBearbeiten(): Kontext | null {
  return useContext(BearbeitenKontext);
}

const MELDUNG_MS = 8000;
let meldungen = 0;
const neueMeldungsId = () => ++meldungen;

/** Umschließt den Inhaltsbereich: Zustand des Modus, Balken oben und die kurze Bestätigung „gespeichert“. */
export function BearbeitenModus({
  an: anfangs,
  darf,
  stand,
  texte,
  ziele,
  children,
}: {
  an: boolean;
  darf: boolean;
  stand: boolean;
  texte: BearbeitenTexte;
  /** Seiten mit änderbaren Ausgangswerten, für den Hinweis auf Seiten ohne änderbare Werte */
  ziele: BearbeitenZiel[];
  children: ReactNode;
}) {
  const [an, setAn] = useState(anfangs && darf);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const seite = useSeitenstand(an && darf);

  useEffect(() => {
    document.getElementById("inhalt")?.setAttribute("data-bearbeiten", an ? "an" : "aus");
  }, [an]);
  useEffect(() => {
    if (!meldung) return;
    const id = window.setTimeout(() => setMeldung((m) => (m?.id === meldung.id ? null : m)), MELDUNG_MS);
    return () => window.clearTimeout(id);
  }, [meldung]);

  const umschalten = useCallback(() => {
    setAn((alt) => {
      const neu = !alt;
      document.cookie = `${BEARBEITEN_COOKIE}=${neu ? "an" : "aus"}; path=/; max-age=31536000; samesite=lax`;
      return neu;
    });
    setMeldung(null);
  }, []);

  const speichere = useCallback(
    async (a: Aenderung, label: string, zurueck: Aenderung | null): Promise<SpeicherErgebnis> => {
      const ergebnis = await speichereFeld(a);
      if (ergebnis.fehler) return ergebnis;
      const gegen = ergebnis.rueckgaengig ?? zurueck;
      const id = neueMeldungsId();
      setMeldung({
        id,
        text: texte.feldGespeichert.replace("{feld}", label),
        rueckgaengig: gegen
          ? () => {
              setMeldung(null);
              void speichereFeld(gegen).then((r) =>
                setMeldung({ id: neueMeldungsId(), text: r.fehler ? (r.fehlerJe ? Object.values(r.fehlerJe)[0] : r.fehler) : texte.rueckgaengigGemacht.replace("{feld}", label), fehler: !!r.fehler }),
              );
            }
          : undefined,
      });
      return ergebnis;
    },
    [texte],
  );

  const wert: Kontext = { an: an && darf, stand, umschalten, texte, speichere };
  return (
    <BearbeitenKontext.Provider value={wert}>
      {wert.an && (
        <div
          className="sticky top-0 z-30 -mx-8 -mt-8 mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-100 px-8 py-1.5 text-xs text-amber-900"
          role="status"
          data-bearbeiten-balken
          data-nicht-drucken
        >
          <span className="font-semibold">✎ {texte.balken}</span>
          <BalkenHinweis seite={seite} stand={stand} texte={texte} ziele={ziele} />
          <button type="button" onClick={umschalten} className="ml-auto rounded bg-white px-2 py-0.5 font-medium ring-1 ring-amber-300 ring-inset hover:bg-amber-50">
            {texte.ausschalten}
          </button>
        </div>
      )}
      {children}
      {meldung && (
        <div
          className={`fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-lg px-4 py-2 text-sm shadow-lg ring-1 ${meldung.fehler ? "bg-red-50 text-red-800 ring-red-200" : "bg-white text-slate-800 ring-slate-200"}`}
          role="status"
          data-bearbeiten-meldung
          data-nicht-drucken
        >
          <span>{meldung.fehler ? "⚠" : "✓"} {meldung.text}</span>
          {meldung.rueckgaengig && (
            <button type="button" onClick={meldung.rueckgaengig} className="font-medium text-teal-700 hover:underline" data-bearbeiten-rueckgaengig>
              ↶ {texte.rueckgaengig}
            </button>
          )}
        </div>
      )}
    </BearbeitenKontext.Provider>
  );
}

/**
 * Hinweis im Balken je Seite: wie viele Werte hier änderbar sind, oder, wenn keine, dass die Zahlen dieser
 * Seite berechnet sind, mit Links zu den Seiten, auf denen die Ausgangswerte änderbar sind.
 */
function BalkenHinweis({ seite, stand, texte, ziele }: { seite: Seitenstand; stand: boolean; texte: BearbeitenTexte; ziele: BearbeitenZiel[] }) {
  if (stand) return <span className="text-amber-800" data-bearbeiten-seite="stand">{texte.balkenStand}</span>;
  if (!seite || seite.aenderbar > 0)
    return (
      <span className="text-amber-800" data-bearbeiten-seite={seite ? "aenderbar" : undefined}>
        {seite && <span className="font-medium">{seite.aenderbar === 1 ? texte.balkenEinWert : texte.balkenAnzahl.replace("{anzahl}", String(seite.aenderbar))} </span>}
        {texte.balkenHinweis}
      </span>
    );
  if (seite.gesperrt > 0) return <span className="text-amber-800" data-bearbeiten-seite="gesperrt">{texte.balkenNurGesperrt}</span>;
  return (
    <span className="text-amber-800" data-bearbeiten-seite="keine">
      {texte.balkenKeine}{" "}
      {ziele.map((z, i) => (
        <span key={z.href}>
          {i > 0 && " · "}
          <Link href={z.href} className="font-medium text-amber-950 underline hover:no-underline">
            {z.text}
          </Link>
        </span>
      ))}
    </span>
  );
}

/** Globaler Schalter „Bearbeiten“; sieht aus wie „Stichtage und Quellen“. Nur für Benutzer mit Schreibrecht. */
export function BearbeitenSchalter() {
  const k = useBearbeiten();
  if (!k) return null;
  const { an, umschalten, texte } = k;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={an}
      title={texte.hinweis}
      onClick={umschalten}
      data-bearbeiten-schalter
      className={WERKZEUG_KNOPF}
    >
      <span className={`relative inline-block h-4 w-7 rounded-full transition ${an ? "bg-amber-500" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${an ? "left-3.5" : "left-0.5"}`} />
      </span>
      <span>
        {texte.schalter}
        <span className="hidden xl:inline">: {an ? texte.an : texte.aus}</span>
      </span>
    </button>
  );
}

const EINGABE = "w-full min-w-24 rounded border px-1.5 py-0.5 text-sm font-normal tabular-nums shadow-sm focus:outline-none";

/** Eingabefeld: Enter speichert, Esc bricht ab, Verlassen mit geändertem Wert speichert ebenfalls. */
function Eingabe({
  wert,
  typ,
  label,
  fehler,
  laeuft,
  rechts,
  speichern,
  abbrechen,
}: {
  wert: string;
  typ: FeldTyp | "prozent" | "faktor";
  label: string;
  fehler?: string;
  laeuft: boolean;
  rechts?: boolean;
  speichern: (wert: string) => void;
  abbrechen: () => void;
}) {
  const [entwurf, setEntwurf] = useState(wert);
  const fertig = useRef(false);
  return (
    <span className="inline-flex flex-col gap-0.5 text-left" data-bearbeiten-offen>
      <input
        type={typ === "datum" ? "date" : "text"}
        inputMode={typ === "text" || typ === "datum" ? undefined : "decimal"}
        aria-label={label}
        aria-invalid={!!fehler}
        title={label}
        value={entwurf}
        autoFocus
        readOnly={laeuft}
        onChange={(e) => {
          fertig.current = false;
          setEntwurf(e.target.value);
        }}
        onBlur={() => {
          if (fertig.current) return;
          if (entwurf !== wert) speichern(entwurf);
          else abbrechen();
        }}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") {
            e.preventDefault();
            fertig.current = true;
            speichern(entwurf);
          }
          if (e.key === "Escape") {
            fertig.current = true;
            abbrechen();
          }
        }}
        data-bearbeiten-feld
        className={`${EINGABE} ${rechts ? "text-right" : ""} ${fehler ? "border-red-400 bg-red-50" : "border-amber-400 bg-white ring-2 ring-amber-200"} ${laeuft ? "opacity-60" : ""}`}
      />
      {fehler && (
        <span className="max-w-64 text-xs font-normal whitespace-normal text-red-700" role="alert" data-bearbeiten-fehler>
          {fehler}
        </span>
      )}
    </span>
  );
}

/**
 * Klickfläche um einen Wert im Bearbeiten-Modus. Ein Klick auf den Wert öffnet das Feld; das ⓘ, die
 * aufgeklappte Herleitung und Links behalten ihre Wirkung.
 */
function Klickwert({ label, rechts, oeffnen, children }: { label: string; rechts?: boolean; oeffnen: () => void; children: ReactNode }) {
  const klick = (e: MouseEvent<HTMLSpanElement>) => {
    const ziel = e.target as Element;
    if (ziel.closest(".info-symbol, a")) return;
    const details = ziel.closest("details");
    if (details && !ziel.closest("summary")) return;
    e.preventDefault();
    oeffnen();
  };
  return (
    <span
      role="button"
      tabIndex={0}
      title={label}
      onClick={klick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          oeffnen();
        }
      }}
      data-bearbeitbar
      className={`-mx-0.5 inline-block cursor-text rounded bg-amber-50 px-0.5 underline decoration-amber-500 decoration-dashed underline-offset-4 ring-1 ring-amber-200 ring-inset hover:bg-amber-100 focus:outline-2 focus:outline-amber-400 ${rechts ? "text-right" : ""}`}
    >
      {children}
    </span>
  );
}

function fehlerAus(ergebnis: SpeicherErgebnis, schluessel: string): string | undefined {
  return ergebnis.fehlerJe?.[schluessel] ?? ergebnis.fehler;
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
  anzeigeImModus,
  nebenan,
  rechts,
}: {
  ziel: { art: "feld"; tabelle: Extract<Aenderung, { art: "feld" }>["tabelle"]; id: string; feld: string } | { art: "verkehrswert"; hausId: string };
  typ: FeldTyp;
  rohwert: string;
  label: string;
  anzeige: ReactNode;
  /** Anzeige im Bearbeiten-Modus, falls anders (z. B. ohne Link) */
  anzeigeImModus?: ReactNode;
  /** Zusatz neben dem Wert im Bearbeiten-Modus (z. B. ↗ zum Öffnen) */
  nebenan?: ReactNode;
  rechts?: boolean;
}) {
  const k = useBearbeiten();
  const [offen, setOffen] = useState(false);
  const [fehler, setFehler] = useState<string>();
  const [laeuft, setLaeuft] = useState(false);
  if (!k?.an) return <>{anzeige}</>;
  if (k.stand) return <GesperrtFeld anzeige={anzeige} grund={k.texte.gesperrtStand} />;
  const schluessel = aenderungsSchluessel({ ...ziel, wert: "" } as Aenderung);
  if (!offen)
    return (
      <>
        <Klickwert label={k.texte.anklicken.replace("{feld}", label)} rechts={rechts} oeffnen={() => setOffen(true)}>
          {(anzeigeImModus ?? anzeige) === "" ? <span className="text-xs italic text-slate-500">{label}</span> : (anzeigeImModus ?? anzeige)}
        </Klickwert>
        {nebenan}
      </>
    );
  const speichern = async (neu: string) => {
    if (laeuft) return;
    if (neu === rohwert) {
      setOffen(false);
      setFehler(undefined);
      return;
    }
    setLaeuft(true);
    const zurueck = ziel.art === "feld" ? ({ ...ziel, wert: rohwert } as Aenderung) : null;
    const ergebnis = await k.speichere({ ...ziel, wert: neu } as Aenderung, label, zurueck);
    setLaeuft(false);
    if (ergebnis.fehler) setFehler(fehlerAus(ergebnis, schluessel));
    else {
      setFehler(undefined);
      setOffen(false);
    }
  };
  return (
    <Eingabe
      wert={rohwert}
      typ={typ}
      label={label}
      rechts={rechts}
      fehler={fehler}
      laeuft={laeuft}
      speichern={(w) => void speichern(w)}
      abbrechen={() => {
        setOffen(false);
        setFehler(undefined);
      }}
    />
  );
}

/** Ein Wert, den der Benutzer nicht ändern darf: im Bearbeiten-Modus mit Schloss und Grund, sonst nur die Anzeige. */
export function GesperrtFeld({ anzeige, grund }: { anzeige: ReactNode; grund: string }) {
  const k = useBearbeiten();
  if (!k?.an) return <>{anzeige}</>;
  return (
    <span className="inline-flex items-baseline gap-1" title={grund} data-bearbeiten-gesperrt>
      {anzeige}
      <span aria-hidden className="text-[10px] text-slate-500">
        🔒
      </span>
      <span className="sr-only">
        {k.texte.gesperrt}: {grund}
      </span>
    </span>
  );
}

/**
 * Berechneter Wert, der bewusst manuell überschrieben werden kann. Überschrieben: Wert mit Marke
 * „manuell überschrieben“, der berechnete Wert bleibt daneben sichtbar. Im Bearbeiten-Modus: Angaben,
 * aus denen der Wert entsteht (änderbar), Eingabe zum Überschreiben und „zurück zur Berechnung“, je sofort gespeichert.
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
  const [offen, setOffen] = useState<"angaben" | "ueberschreiben" | null>(null);
  const [fehler, setFehler] = useState<string>();
  const [laeuft, setLaeuft] = useState(false);
  const tx = k?.texte;
  const marke = tx && (
    <span className="ml-1 rounded bg-violet-50 px-1 py-0.5 align-middle text-[10px] font-medium tracking-wide text-violet-800 uppercase ring-1 ring-violet-200 ring-inset" data-sortierung-ignorieren title={ueberschrieben?.quelle}>
      {tx.ueberschrieben}
    </span>
  );
  const anzeigeNormal = !ueberschrieben ? (
    <>{berechnet}</>
  ) : (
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
  if (!k?.an || !tx) return anzeigeNormal;
  if (k.stand) return <GesperrtFeld anzeige={anzeigeNormal} grund={tx.gesperrtStand} />;
  const schluessel = aenderungsSchluessel({ art: "berechnung", bezug, bezugId, kennzahl });
  const vorher: Aenderung = ueberschrieben ? { art: "ueberschreiben", bezug, bezugId, kennzahl, wert: ueberschrieben.rohwert } : { art: "berechnung", bezug, bezugId, kennzahl };
  const ausfuehren = async (a: Aenderung) => {
    setLaeuft(true);
    const ergebnis = await k.speichere(a, label, vorher);
    setLaeuft(false);
    if (ergebnis.fehler) setFehler(fehlerAus(ergebnis, schluessel));
    else {
      setFehler(undefined);
      setOffen(null);
    }
  };
  return (
    <span className="inline-flex flex-col items-start gap-0.5 text-left text-sm font-normal normal-case tracking-normal" data-ueberschreibbar>
      {anzeigeNormal}
      <span className="inline-flex gap-2 text-xs">
        {angaben && (
          <button type="button" onClick={() => setOffen(offen === "angaben" ? null : "angaben")} className="text-teal-700 hover:underline" aria-expanded={offen === "angaben"}>
            {tx.angaben}
          </button>
        )}
        {offen !== "ueberschreiben" && (
          <button type="button" onClick={() => setOffen("ueberschreiben")} className="text-violet-700 hover:underline" data-ueberschreiben-oeffnen>
            {tx.ueberschreiben}
          </button>
        )}
        {ueberschrieben && (
          <button type="button" disabled={laeuft} onClick={() => void ausfuehren({ art: "berechnung", bezug, bezugId, kennzahl })} className="text-violet-800 hover:underline" data-zurueck-zur-berechnung>
            {tx.zurueckZurBerechnung}
          </button>
        )}
      </span>
      {offen === "angaben" && angaben && <span className="block w-72 max-w-[85vw] rounded-md border border-slate-200 bg-white p-2 text-xs whitespace-normal shadow-sm">{angaben}</span>}
      {offen === "ueberschreiben" && (
        <span className="inline-flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500">{tx.ueberschreiben}:</span>
          <span className="w-24">
            <Eingabe
              wert={ueberschrieben?.rohwert ?? ""}
              typ={einheit}
              label={`${label}: ${tx.ueberschreiben}`}
              rechts
              fehler={fehler}
              laeuft={laeuft}
              speichern={(neu) => {
                if (neu === (ueberschrieben?.rohwert ?? "")) return setOffen(null);
                if (!neu.trim()) return void (ueberschrieben ? ausfuehren({ art: "berechnung", bezug, bezugId, kennzahl }) : setOffen(null));
                void ausfuehren({ art: "ueberschreiben", bezug, bezugId, kennzahl, wert: neu });
              }}
              abbrechen={() => {
                setOffen(null);
                setFehler(undefined);
              }}
            />
          </span>
        </span>
      )}
    </span>
  );
}

/** Inhalt nur im Bearbeiten-Modus zeigen (z. B. Löschen-Knöpfe an Listen von Ausgangswerten). */
export function NurBeimBearbeiten({ children }: { children: ReactNode }) {
  const k = useBearbeiten();
  return k?.an ? <>{children}</> : null;
}
