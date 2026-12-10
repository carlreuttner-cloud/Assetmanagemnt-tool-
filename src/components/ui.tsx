/**
 * Kleine Bausteine für eine einheitliche Oberfläche (Server-Komponenten, ohne Zustand).
 */
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { texte } from "@/i18n";
import type { SortZustand } from "@/lib/sortierung";
import type { Parameter } from "@/lib/seiten";
import { KarteEinklappbar, TabelleEinklappbar } from "./einklappen";
import { TabellenRahmen } from "./tabellen-sortierung";
import { SeitenBrotkrumen } from "./navigation-kontext";
import { ObjektReiterzeile } from "./arbeitsbereiche-leiste";
import { knopfKlasse, type KnopfArt } from "./klassen";

export { knopfKlasse, rechts, zahl, type KnopfArt } from "./klassen";

export function Seitenkopf({
  titel,
  krume,
  beschreibung,
  zurueck,
  aktionen,
}: {
  titel: ReactNode;
  /** Titel als reiner Text für die Brotkrumen (nötig, wenn `titel` kein Text ist, z. B. `Bearbeitbar`) */
  krume?: string;
  beschreibung?: ReactNode;
  zurueck?: { href: string; text: string };
  aktionen?: ReactNode;
}) {
  const zurueckLink = zurueck && (
    <Link href={zurueck.href} className="mb-2 inline-block text-sm text-slate-500 hover:text-slate-800">
      ← {zurueck.text}
    </Link>
  );
  return (
    <div className="mb-8">
      {/* Brotkrumen (Seitenleiste: immer; Reiter: auf Detailseiten), sonst der Zurück-Link */}
      <SeitenBrotkrumen titel={krume ?? (typeof titel === "string" ? titel : undefined)} zurueck={zurueck} sonst={zurueckLink} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold" data-seitentitel>
            {titel}
          </h1>
          {/* Kein <p>: Die Beschreibung kann Werte mit aufklappbarer Herkunft (ⓘ) enthalten, die in einem Absatz nicht erlaubt sind. */}
          {beschreibung && <div className="mt-2 max-w-prose text-slate-600">{beschreibung}</div>}
        </div>
        {aktionen && (
          <div className="flex flex-wrap gap-2" data-nicht-drucken data-aktionen>
            {aktionen}
          </div>
        )}
      </div>
      {/* Objektreiter von Haus, Gesellschaft und Kredit (nur in der Navigation „Arbeitsbereiche“) */}
      <Suspense>
        <ObjektReiterzeile />
      </Suspense>
    </div>
  );
}

/** Texte für Minus/Plus (Einklappen) aus src/i18n. */
const einklappTexte = () => texte().einklappen;

/**
 * Karte (Abschnitt). Mit Titel ist sie einklappbar (Minus oben rechts, Plus zum Aufklappen, je Ansicht
 * gemerkt); `einklappbar={false}` schaltet das für kleine Formulare o. Ä. ab.
 */
export function Karte({
  titel,
  aktionen,
  children,
  className = "",
  einklappbar = true,
  anfangsZu = false,
}: {
  titel?: ReactNode;
  aktionen?: ReactNode;
  children: ReactNode;
  className?: string;
  einklappbar?: boolean;
  /** standardmäßig eingeklappt (nur mit Titel) */
  anfangsZu?: boolean;
}) {
  if (titel && einklappbar)
    return (
      <KarteEinklappbar titel={titel} aktionen={aktionen} className={className} texte={einklappTexte()} anfangsZu={anfangsZu}>
        {children}
      </KarteEinklappbar>
    );
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 ${className}`} data-karte>
      {(titel || aktionen) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {titel && <h2 className="text-base font-semibold" data-kartentitel>{titel}</h2>}
          {aktionen && <div className="flex flex-wrap gap-2">{aktionen}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Kennzahl-Kachel: genau eine große Zahl (`wert`) und höchstens eine Nebenzeile (`unter`). Alles Weitere
 * (Vorjahr und Covenant-Grenze aus `vergleich`, zusätzliche Werte aus `mehr`) steht aufklappbar unter
 * „Weitere Werte“, damit nichts wegfällt. `verlauf` ist die Mini-Verlaufslinie (nur im Design „Modern“).
 */
export function Kachel({
  titel,
  wert,
  unter,
  ton,
  vergleich,
  verlauf,
  mehr,
  gross,
  frage,
  href,
  hrefText,
  ampel,
}: {
  /** Kernkennzahl (größere Zahl, z. B. die erste Reihe der Übersicht) */
  gross?: boolean;
  /** kleiner Fragesatz über dem Fachbegriff („Was ist es wert?“) */
  frage?: ReactNode;
  /** ganze Kachel klickbar (auch per Tastatur); Links und ⓘ in der Kachel bleiben bedienbar */
  href?: string;
  /** Text des Kachel-Links für Screenreader */
  hrefText?: string;
  /** Ampelpunkt neben dem Titel (z. B. `AmpelPunkt`) */
  ampel?: ReactNode;
  titel: ReactNode;
  wert: ReactNode;
  unter?: ReactNode;
  ton?: Ton;
  vergleich?: ReactNode;
  verlauf?: ReactNode;
  mehr?: ReactNode;
}) {
  const weitere = (vergleich || mehr) && (
    <details className="group/mehr mt-2 text-xs text-slate-500" data-kachel-mehr>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="inline-block transition-transform duration-150 group-open/mehr:rotate-90 motion-reduce:transition-none">
          ›
        </span>
        {texte().kachel.mehr}
      </summary>
      <div className="mt-1 space-y-1 [&_summary]:whitespace-normal">
        {vergleich && <div data-kachel-vergleich>{vergleich}</div>}
        {mehr}
      </div>
    </details>
  );
  return (
    <div
      className={`min-w-0 rounded-xl border border-slate-200 bg-white break-words ${gross ? "p-3 sm:p-5" : "p-4"} ${href ? "relative transition-colors hover:border-slate-400 focus-within:border-slate-400 [&_a:not([data-kachel-link])]:relative [&_a:not([data-kachel-link])]:z-[1] [&_details]:relative [&_details]:z-[1] [&_abbr]:relative [&_abbr]:z-[1]" : ""}`}
      data-kachel
      data-gross={gross ? "" : undefined}
      data-ton={ton}
    >
      {href && <Link href={href} aria-label={hrefText} className="absolute inset-0 z-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500" data-kachel-link />}
      {frage && (
        <div className="text-xs font-medium text-slate-500" data-kachel-frage>
          {frage}
        </div>
      )}
      <div className={`flex items-start justify-between gap-2 text-slate-500 hyphens-auto ${frage ? "text-base font-medium text-slate-800" : "text-sm"}`} data-kachel-titel>
        <span>
        {titel}
        {(ton === "warnung" || ton === "schlecht") && (
          <span className={`ml-2 inline-block rounded px-1.5 align-middle text-[11px] font-medium ${TON_TEXT[ton]} ring-1 ring-inset ring-current/30`} data-kachel-ton>
            {texte().kachel.ton[ton]}
          </span>
        )}
        </span>
        {ampel}
      </div>
      <div className={`mt-1 flex flex-wrap items-baseline ${gross ? "text-lg sm:text-3xl" : "text-2xl"} font-semibold leading-tight tabular-nums [&_summary]:whitespace-normal ${ton ? TON_TEXT[ton] : "text-slate-900"}`} data-kachel-wert>
        {wert}
      </div>
      {verlauf && <div data-kachel-verlauf>{verlauf}</div>}
      {unter && (
        <div className="mt-1 text-xs text-slate-500 tabular-nums [&_summary]:whitespace-normal" data-kachel-unter>
          {unter}
        </div>
      )}
      {weitere}
    </div>
  );
}

/**
 * Raster für Kennzahl-Kacheln: so viele Spalten, wie bei mindestens 15rem Breite in den
 * Inhaltsbereich passen (höchstens 4), damit nichts abgeschnitten wird oder seitlich herausläuft.
 */
export function Kacheln({ children }: { children: ReactNode }) {
  return <div className="kacheln">{children}</div>;
}

/** Zwei Werte untereinander: Monatsmiete und daraus berechnete Jahresmiete. */
export function MieteZelle({ monat, jahr }: { monat: ReactNode; jahr: ReactNode }) {
  return (
    <div className="tabular-nums" data-teile>
      <div data-teil>{monat}</div>
      <div className="text-xs text-slate-500" data-teil>
        {jahr}
      </div>
    </div>
  );
}

export type Ton = "gut" | "warnung" | "schlecht" | "neutral";
const TON_TEXT: Record<Ton, string> = {
  gut: "text-emerald-700",
  warnung: "text-amber-700",
  schlecht: "text-red-700",
  neutral: "text-slate-700",
};
const TON_MARKE: Record<Ton, string> = {
  gut: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warnung: "bg-amber-50 text-amber-800 ring-amber-200",
  schlecht: "bg-red-50 text-red-800 ring-red-200",
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function Marke({ ton = "neutral", children }: { ton?: Ton; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TON_MARKE[ton]}`}>{children}</span>;
}

/**
 * Gemeinsame Tabelle für die ganze App (Gestaltung in globals.css, Klasse `tabelle`):
 * - Zahlenspalten (Beträge, %, LTV, DSCR, Flächen): Zellen mit `rechts` (bzw. `zahl`). Die
 *   Überschrift derselben Spalte wird automatisch ebenfalls rechtsbündig, Ziffern sind
 *   gleich breit (tabular-nums), Zahlenspalten nehmen nur die nötige Breite ein.
 * - Textspalten: links; lange Texte brechen um, `Gekuerzt` kürzt mit „…“ und Tooltip.
 * - Info-Symbole (ⓘ) haben eine feste Breite, damit Werte untereinander stehen.
 * - Sortieren (Grundregel 2): Klick auf eine Spaltenüberschrift, siehe `TabellenRahmen` und
 *   src/lib/sortierung.ts. Seitenweise Listen (`seite`, siehe src/lib/seiten.ts) sortiert der Server.
 *   Eigener Sortierwert einer Zelle mit `data-sortwert` (Zahl als
 *   „1234.56“, Datum als „JJJJ-MM-TT“, leer = unbekannt); ausschalten mit `sortierbar={false}`.
 */
export function Tabelle({
  children,
  className = "",
  sortierbar = true,
  seite,
}: {
  children: ReactNode;
  className?: string;
  sortierbar?: boolean;
  /** Seitenweise Liste (src/lib/seiten.ts): Spaltenklick sortiert auf dem Server über alle Seiten */
  seite?: { sortierung: SortZustand; parameter?: Parameter };
}) {
  return (
    <TabelleEinklappbar texte={einklappTexte()}>
      <TabellenRahmen hinweis={texte().tabelle.sortieren} server={seite ? { zustand: seite.sortierung, parameter: seite.parameter } : undefined}>
        <table className={`tabelle ${className}`} data-nicht-sortieren={sortierbar ? undefined : ""}>
          {children}
        </table>
      </TabellenRahmen>
    </TabelleEinklappbar>
  );
}

/** Klasse für Zahlenzellen und ihre Überschrift: rechtsbündig, gleich breite Ziffern. */

/** Text, der bei Platzmangel mit „…“ gekürzt wird; der volle Text steht im Tooltip. */
export function Gekuerzt({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`block min-w-0 truncate ${className}`} title={text}>
      {text}
    </span>
  );
}

export function KnopfLink({ href, art = "sekundaer", children }: { href: string; art?: KnopfArt; children: ReactNode }) {
  // Downloads (/api/…) als gewöhnlicher Link: eine Client-Navigation auf eine Datei lässt den Router hängen,
  // danach greifen Server-Aktionen der Seite nicht mehr.
  if (href.startsWith("/api/"))
    return (
      <a href={href} className={knopfKlasse(art)}>
        {children}
      </a>
    );
  return (
    <Link href={href} className={knopfKlasse(art)}>
      {children}
    </Link>
  );
}

/**
 * Leere Liste: sagt, was fehlt, und verlinkt auf Wunsch zum Anlegen oder Importieren (`aktionen`).
 */
export function Leer({ children, aktionen }: { children: ReactNode; aktionen?: Array<{ href: string; text: string }> }) {
  if (!aktionen?.length) return <p className="py-4 text-sm text-slate-500">{children}</p>;
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-600" data-leer>
      <p className="max-w-prose">{children}</p>
      <div className="flex flex-wrap gap-2">
        {aktionen.map((a, i) => (
          <Link key={a.href} href={a.href} className={knopfKlasse(i === 0 ? "primaer" : "sekundaer")}>
            {a.text}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Beschriftete Werte in zwei Spalten (Stammdaten). */
export function Angaben({ eintraege }: { eintraege: Array<[ReactNode, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {eintraege.map(([name, wert], i) => (
        <div key={i}>
          <dt className="text-slate-500">{name}</dt>
          <dd className="mt-0.5 font-medium">{wert ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------------------
// Formularfelder (ohne Zustand; das Formular selbst ist `Formular` in formular.tsx)
// ---------------------------------------------------------------------------

/** Grundklasse für Eingabefelder (auch für eigene Felder auf Seiten ohne `Feld`). */
export const EINGABE_KLASSE = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base shadow-sm disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";
const EINGABE = `${EINGABE_KLASSE} focus:border-akzent focus:outline-none focus-visible:ring-2 focus-visible:ring-akzent/30`;

export function Feld({
  name,
  label,
  hinweis,
  typ = "text",
  wert,
  pflicht,
  platzhalter,
  breit,
  ...rest
}: {
  name: string;
  label: ReactNode;
  hinweis?: ReactNode;
  typ?: "text" | "date" | "month" | "email" | "number" | "file" | "color" | "password" | "time";
  wert?: string | null;
  pflicht?: boolean;
  platzhalter?: string;
  breit?: boolean;
  inputMode?: "decimal" | "numeric" | "text";
  autoComplete?: string;
  accept?: string;
  multiple?: boolean;
}) {
  return (
    <label className={`block text-sm ${breit ? "sm:col-span-2" : ""}`}>
      <span className="font-medium text-slate-700">{label}</span>
      <input
        name={name}
        type={typ}
        defaultValue={wert ?? undefined}
        required={pflicht}
        placeholder={platzhalter}
        className={EINGABE}
        {...rest}
      />
      {hinweis && <span className="mt-1 block text-xs text-slate-500">{hinweis}</span>}
    </label>
  );
}

export function Auswahl({
  name,
  label,
  optionen,
  wert,
  pflicht,
  leerText,
  hinweis,
}: {
  name: string;
  label: ReactNode;
  optionen: Array<{ wert: string; text: string }>;
  wert?: string | null;
  pflicht?: boolean;
  leerText?: string;
  hinweis?: ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <select name={name} defaultValue={wert ?? ""} required={pflicht} className={EINGABE}>
        {leerText !== undefined && <option value="">{leerText}</option>}
        {optionen.map((o) => (
          <option key={o.wert} value={o.wert}>
            {o.text}
          </option>
        ))}
      </select>
      {hinweis && <span className="mt-1 block text-xs text-slate-500">{hinweis}</span>}
    </label>
  );
}

export function Textfeld({ name, label, wert, zeilen = 3 }: { name: string; label: ReactNode; wert?: string | null; zeilen?: number }) {
  return (
    <label className="block text-sm sm:col-span-2">
      <span className="font-medium text-slate-700">{label}</span>
      <textarea name={name} defaultValue={wert ?? undefined} rows={zeilen} className={EINGABE} />
    </label>
  );
}

export function Felder({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;
}

export function Ankreuzfeld({ name, label, wert }: { name: string; label: ReactNode; wert?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={wert} className="h-4 w-4 rounded border-slate-300" />
      <span className="font-medium text-slate-700">{label}</span>
    </label>
  );
}

/** Umschalter als Links (z. B. Filter), der aktive ist hervorgehoben. */
export function Reiter({ eintraege }: { eintraege: Array<{ href: string; text: ReactNode; aktiv: boolean }> }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2 text-sm" data-reiter>
      {eintraege.map((e) => (
        <Link
          key={e.href}
          href={e.href}
          aria-current={e.aktiv ? "true" : undefined}
          className={`rounded-full px-3 py-1 ring-1 ring-inset ${e.aktiv ? "bg-knopf text-knopf-text ring-knopf" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
        >
          {e.text}
        </Link>
      ))}
    </div>
  );
}
