"use client";
/**
 * Diagramm „Entwicklung der Jahresnettokaltmiete je Hausverwaltung“ mit Umschaltern für Darstellung
 * (in €, Veränderung in % seit Beginn des Zeitraums, % zum Vorjahresmonat) und Zeitraum. Alle Werte und
 * Texte rechnet der Server (src/lib/hv-mietentwicklung.ts); hier wird nur ausgewählt und gezeichnet.
 * Die Legenden-Auswahl teilt es mit dem Leerstands-Diagramm der Seite (Schlüssel „hausverwaltungen“).
 */
import { useState } from "react";
import { LinienDiagramm, type DiagrammReihe, type DiagrammTexte } from "@/components/linien-diagramm";
import type { IsoDatum } from "@/lib/datum";
import type { LinienSymbol } from "@/lib/farben";
import type { MietverlaufZeitraum } from "@/lib/mietverlauf";

export type JnkmAnsicht = "eur" | "start" | "vorjahr";

export type JnkmPunkt = {
  x: IsoDatum;
  eur: string | null;
  start: Record<MietverlaufZeitraum, string | null>;
  vorjahr: string | null;
  /** Tooltip: Hausverwaltung, Monat, JNKM */
  kopf: string[];
  startText: Record<MietverlaufZeitraum, string>;
  vorjahrText: string;
  /** Wert allein für die Tooltip-Tabelle (je Darstellung) */
  kurz: { eur: string; vorjahr: string; start: Record<MietverlaufZeitraum, string> };
  /** Tooltip: Häuser, Quelle, ggf. unvollständig */
  fuss: string[];
  unvollstaendig: boolean;
};

export type JnkmReihe = { id: string; name: string; farbe: string; symbol: LinienSymbol; punkte: JnkmPunkt[] };

export type JnkmTexte = {
  darstellung: string;
  ansichten: Record<JnkmAnsicht, string>;
  zeitraum: string;
  zeitraeume: Record<MietverlaufZeitraum, string>;
  achse: Record<JnkmAnsicht, string>;
  keineDaten: string;
};

export function JnkmDiagramm({
  reihen,
  ab,
  xTexte,
  sprache,
  waehrung,
  texte: tx,
  diagrammTexte,
}: {
  reihen: JnkmReihe[];
  ab: Record<MietverlaufZeitraum, IsoDatum | null>;
  xTexte: Record<string, string>;
  sprache: string;
  waehrung: string;
  texte: JnkmTexte;
  diagrammTexte: DiagrammTexte;
}) {
  const [ansicht, setAnsicht] = useState<JnkmAnsicht>("start");
  const [zeitraum, setZeitraum] = useState<MietverlaufZeitraum>("12m");
  const von = ab[zeitraum];
  const wert = (p: JnkmPunkt) => (ansicht === "eur" ? p.eur : ansicht === "start" ? p.start[zeitraum] : p.vorjahr);
  const diagrammReihen: DiagrammReihe[] = reihen.map((r) => ({
    schluessel: r.id,
    gruppe: r.id,
    name: r.name,
    farbe: r.farbe,
    symbol: r.symbol,
    punkte: r.punkte
      .filter((p) => !von || p.x >= von)
      .map((p) => {
        const veraenderung = ansicht === "vorjahr" ? p.vorjahrText : p.startText[zeitraum];
        // Tooltip-Wert: in € der Betrag, sonst die Veränderung; Zusatz (dritte Zeile ff.) mit Monat, Betrag, Häusern und Quelle
        return { x: p.x, y: wert(p), text: ansicht === "eur" ? p.kurz.eur : ansicht === "vorjahr" ? p.kurz.vorjahr : p.kurz.start[zeitraum], unvollstaendig: p.unvollstaendig, titel: [...p.kopf, ...(ansicht === "eur" ? [] : [veraenderung]), ...p.fuss] };
      }),
  }));
  const mitWerten = diagrammReihen.some((r) => r.punkte.some((p) => p.y !== null));

  const gruppe = <K extends string>(label: string, werte: Record<K, string>, aktiv: K, setzen: (k: K) => void, attr: string) => (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-300">
      {(Object.keys(werte) as K[]).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => setzen(k)}
          aria-pressed={aktiv === k}
          {...{ [attr]: k }}
          className={`px-2.5 py-1 ${aktiv === k ? "bg-slate-800 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
        >
          {werte[k]}
        </button>
      ))}
    </div>
  );

  return (
    <div data-jnkm-diagramm>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm print:hidden">
        {gruppe(tx.darstellung, tx.ansichten, ansicht, setAnsicht, "data-ansicht")}
        {gruppe(tx.zeitraum, tx.zeitraeume, zeitraum, setZeitraum, "data-zeitraum")}
      </div>
      <p className="mb-1 text-xs font-medium text-slate-600" data-achse>
        {tx.achse[ansicht]}
      </p>
      {mitWerten ? (
        <LinienDiagramm
          reihen={diagrammReihen}
          legende={reihen.map((r) => ({ gruppe: r.id, name: r.name, farbe: r.farbe, symbol: r.symbol }))}
          xTexte={xTexte}
          achse={ansicht === "eur" ? { art: "betragKurz" } : { art: "prozent", stellen: 1 }}
          sprache={sprache}
          waehrung={waehrung}
          nullLinie={ansicht !== "eur"}
          ab0={ansicht === "eur"}
          auswahl="hausverwaltungen"
          texte={diagrammTexte}
          ariaLabel={tx.achse[ansicht]}
        />
      ) : (
        <p className="py-6 text-sm text-slate-500">{tx.keineDaten}</p>
      )}
    </div>
  );
}
