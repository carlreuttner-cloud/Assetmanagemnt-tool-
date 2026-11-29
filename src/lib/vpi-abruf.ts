import "server-only";
import { leseIndexCsv, type GeleseneReihe } from "./indexmiete";

/**
 * Abruf des Verbraucherpreisindex für Deutschland (Monatswerte, Tabelle 61111-0002) über die
 * GENESIS-Online-Schnittstelle des Statistischen Bundesamts. Benötigt einen kostenlosen
 * Zugang: GENESIS_TOKEN (API-Token aus dem Benutzerkonto) in der .env. Der Abruf läuft nur auf
 * Knopfdruck. Ohne Zugang bleibt der CSV-Import (Download der Tabelle von destatis.de).
 */
export const VPI_TABELLE = "61111-0002";
export const VPI_QUELLE = `Statistisches Bundesamt (Destatis), GENESIS-Online ${VPI_TABELLE}`;
const ADRESSE = process.env.GENESIS_URL || "https://www-genesis.destatis.de/genesisWS/rest/2020/data/tablefile";

export class AbrufFehler extends Error {}

export function vpiAbrufEingerichtet(): boolean {
  return !!process.env.GENESIS_TOKEN;
}

export async function rufeVpiAb(abJahr: number): Promise<GeleseneReihe> {
  const token = process.env.GENESIS_TOKEN;
  if (!token) throw new AbrufFehler("nichtEingerichtet");
  const formular = new URLSearchParams({ name: VPI_TABELLE, area: "all", compress: "false", format: "ffcsv", startyear: String(abJahr), language: "de" });
  let antwort: Response;
  try {
    antwort = await fetch(ADRESSE, {
      method: "POST",
      headers: { username: token, password: "", "Content-Type": "application/x-www-form-urlencoded" },
      body: formular,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new AbrufFehler("verbindung");
  }
  const text = await antwort.text();
  if (!antwort.ok) throw new AbrufFehler(`status:${antwort.status}`);
  // Fehler meldet GENESIS als JSON mit „Status“ statt als CSV.
  if (text.trimStart().startsWith("{")) {
    let meldung = "format";
    try {
      const j = JSON.parse(text) as { Status?: { Content?: string } };
      if (j.Status?.Content) meldung = `meldung:${j.Status.Content.slice(0, 200)}`;
    } catch {
      /* Format unbekannt */
    }
    throw new AbrufFehler(meldung);
  }
  const reihe = leseIndexCsv(text);
  if (reihe.werte.length === 0) throw new AbrufFehler("leer");
  return reihe;
}
