"use client";

import { useActionState, type ReactNode } from "react";
import { knopfKlasse } from "@/components/klassen";
import type { AktionsErgebnis } from "@/lib/formular";

type Aktion = (vorher: AktionsErgebnis, fd: FormData) => Promise<AktionsErgebnis>;

function Meldung({ ergebnis }: { ergebnis: AktionsErgebnis }) {
  if (ergebnis.fehler)
    return (
      <span role="alert" className="text-sm text-red-700">
        {ergebnis.fehler}
      </span>
    );
  if (ergebnis.ok)
    return (
      <span role="status" className="text-sm text-emerald-700">
        {ergebnis.ok}
      </span>
    );
  return null;
}

/**
 * Formular einer Karte im Fenster „Daten einspielen“: die Tabelle mit den Häkchen (vom Server gerendert) und die
 * Knöpfe „Übernehmen“, „Nur ablegen“, „Verwerfen“. Welcher Knopf gedrückt wurde, steht im Feld `aktion`.
 */
export function KarteFormular({
  aktion,
  children,
  knoepfe,
  doppelt,
}: {
  aktion: Aktion;
  children: ReactNode;
  knoepfe: { uebernehmen: string | null; ablegen: string | null; verwerfen: string; laeuft: string };
  /** Dieselbe Datei wurde schon eingespielt: Übernehmen nur mit Häkchen */
  doppelt: string | null;
}) {
  const [ergebnis, ausfuehren, laeuft] = useActionState(aktion, {});
  return (
    <form action={ausfuehren} className="space-y-3" data-einspiel-karte-formular>
      {children}
      {doppelt && knoepfe.uebernehmen && (
        <label className="flex items-center gap-2 text-sm text-amber-900">
          <input type="checkbox" name="doppelt" value="ja" />
          {doppelt}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2" data-nicht-drucken>
        {knoepfe.uebernehmen && (
          <button type="submit" name="aktion" value="uebernehmen" disabled={laeuft} className={knopfKlasse("primaer")}>
            {laeuft ? knoepfe.laeuft : knoepfe.uebernehmen}
          </button>
        )}
        {knoepfe.ablegen && (
          <button type="submit" name="aktion" value="ablegen" disabled={laeuft} className={knopfKlasse("sekundaer")}>
            {knoepfe.ablegen}
          </button>
        )}
        <button type="submit" name="aktion" value="verwerfen" disabled={laeuft} className={knopfKlasse("gefahr")}>
          {knoepfe.verwerfen}
        </button>
        <Meldung ergebnis={ergebnis} />
      </div>
    </form>
  );
}

/** „Zuordnung ändern“ bzw. Antwort auf eine Rückfrage: Art, Objekt, Stichtag (Felder vom Server gerendert). */
export function ZuordnungFormular({ aktion, children, titel, anwenden, laeuft: laeuftText, offen }: { aktion: Aktion; children: ReactNode; titel: string; anwenden: string; laeuft: string; offen: boolean }) {
  const [ergebnis, ausfuehren, laeuft] = useActionState(aktion, {});
  return (
    <details open={offen} className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm" data-einspiel-zuordnung>
      <summary className="cursor-pointer font-medium text-slate-800">{titel}</summary>
      <form action={ausfuehren} className="mt-3 space-y-3">
        {children}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={laeuft} className={knopfKlasse("sekundaer")}>
            {laeuft ? laeuftText : anwenden}
          </button>
          <Meldung ergebnis={ergebnis} />
        </div>
      </form>
    </details>
  );
}

/** Ein Knopf mit eigener Aktion (z. B. „Alle bereiten übernehmen“). */
export function AktionsKnopf({ aktion, text, laeuft: laeuftText }: { aktion: Aktion; text: string; laeuft: string }) {
  const [ergebnis, ausfuehren, laeuft] = useActionState(aktion, {});
  return (
    <form action={ausfuehren} className="flex flex-wrap items-center gap-2">
      <button type="submit" disabled={laeuft} className={knopfKlasse("primaer")}>
        {laeuft ? laeuftText : text}
      </button>
      <Meldung ergebnis={ergebnis} />
    </form>
  );
}
