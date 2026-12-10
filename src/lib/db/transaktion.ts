import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { basisDb } from "./client";

/**
 * „Alles oder nichts“ für Importe und andere Sammeländerungen.
 *
 * `inTransaktion(mandantId, fn)` öffnet eine Datenbank-Transaktion und merkt sie sich für den
 * gesamten Aufruf (AsyncLocalStorage). Der Mandantenzugriff (`mandantDb`, src/lib/db/mandant.ts)
 * leitet dann jede Abfrage, jede Verknüpfungsprüfung und jeden Protokolleintrag über diese
 * Transaktion. Bricht `fn` mit einem Fehler ab, ist nichts gespeichert – auch kein Protokoll.
 *
 * Innerhalb eines Imports (`fuehreImportDurch`, src/lib/daten/importvorgang.ts) ist zusätzlich
 * `importvorgangId` gesetzt: jeder Eintrag im Änderungsprotokoll wird damit verknüpft und bekommt
 * eine fortlaufende Nummer, damit „Rückgängig“ die Änderungen in umgekehrter Reihenfolge findet.
 */

export type TransaktionsClient = Parameters<Parameters<typeof basisDb.$transaction>[0]>[0];

export type Transaktion = {
  client: TransaktionsClient;
  mandantId: string;
  importvorgangId: string | null;
  /** Zähler für `Aenderungsprotokoll.importReihenfolge` */
  reihenfolge: number;
  /** Stelle in der Originaldatei, die gerade übernommen wird (z. B. „Zeile 12“); landet im Protokoll */
  fundstelle: string | null;
};

const speicher = new AsyncLocalStorage<Transaktion>();

/** Laufende Transaktion dieses Mandanten (undefined = keine). */
export function aktiveTransaktion(mandantId: string): Transaktion | undefined {
  const t = speicher.getStore();
  return t && t.mandantId === mandantId ? t : undefined;
}

/** Wartezeiten: große Mieterlisten (mehrere tausend Zeilen) brauchen deutlich länger als die Voreinstellung von 5 s. */
const OPTIONEN = { maxWait: 30_000, timeout: 600_000 };

/**
 * Führt `fn` in einer Transaktion aus. Ein verschachtelter Aufruf läuft in der äußeren Transaktion mit
 * (ein Fehler bricht dann das Ganze ab). Eine Transaktion gilt nur für ihren Mandanten.
 */
export async function inTransaktion<T>(mandantId: string, fn: (t: Transaktion) => Promise<T>): Promise<T> {
  const bestehend = speicher.getStore();
  if (bestehend) {
    if (bestehend.mandantId !== mandantId) throw new Error("Transaktion eines anderen Mandanten");
    return fn(bestehend);
  }
  return basisDb.$transaction((client) => {
    const t: Transaktion = { client, mandantId, importvorgangId: null, reihenfolge: 0, fundstelle: null };
    return speicher.run(t, () => fn(t));
  }, OPTIONEN);
}
