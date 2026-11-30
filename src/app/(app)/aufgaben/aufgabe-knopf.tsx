import Link from "next/link";
import type { Texte } from "@/i18n";
import { aufgabeAusFristKnopf, aufgabeAusWarnungKnopf } from "./aktionen";

/**
 * Knopf „Aufgabe“ neben einer Frist oder Warnung; gibt es schon eine offene Aufgabe, ein Link darauf.
 * Schlichtes Formular ohne eigene Client-Komponente, damit lange Listen leicht bleiben.
 */
export function AufgabeKnopf({
  art,
  schluessel,
  offen,
  t,
  personen,
  ich,
}: {
  art: "frist" | "warnung";
  schluessel: string;
  offen: Map<string, string>;
  t: Texte;
  /** Auswahl der zuständigen Person (Voreinstellung: angemeldeter Benutzer) */
  personen?: Array<{ id: string; name: string }>;
  ich?: string;
}) {
  const ta = t.aufgaben;
  if (offen.has(schluessel)) {
    return (
      <Link href="/aufgaben" className="text-xs font-medium text-amber-700 hover:underline" data-aufgabe-offen>
        {ta.offenHinweis}
      </Link>
    );
  }
  return (
    <form action={art === "frist" ? aufgabeAusFristKnopf : aufgabeAusWarnungKnopf} className="inline">
      <input type="hidden" name="schluessel" value={schluessel} />
      {personen && personen.length > 1 && (
        <select name="zustaendigId" defaultValue={ich} aria-label={ta.zustaendig} className="mr-1 max-w-32 rounded border border-slate-200 bg-white px-1 py-0.5 text-xs" data-aufgabe-person>
          {personen.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline" data-aufgabe-knopf>
        + {art === "frist" ? ta.ausFrist : ta.ausWarnung}
      </button>
    </form>
  );
}
