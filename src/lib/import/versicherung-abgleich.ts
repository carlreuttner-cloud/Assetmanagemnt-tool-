import { dezimal } from "@/lib/geld";
import type { ImportPolice } from "./versicherungen";

/**
 * Abgleich einer Police aus der Excel-Datei mit dem Bestand: Dieselbe Police (gleicher Versicherer, gleiche
 * Policennummer, gleiches Haus bzw. gleiche Gesellschaft) wird nicht doppelt angelegt, sondern als „geändert“
 * behandelt. Leere Zellen bleiben „unbekannt“ und löschen keinen vorhandenen Wert.
 */

/** Felder einer Police, wie sie gespeichert werden (Beträge und Daten als Text). */
export type PoliceDaten = Record<string, string | number | boolean | null>;

export type BestandsPolice = { id: string; hausId: string | null; gesellschaftId: string; versicherer: string; policennummer: string | null } & Record<string, unknown>;

const klein = (s: string) => s.trim().toLocaleLowerCase("de").replace(/\s+/g, " ");

/** Schlüssel zum Wiedererkennen; null, wenn die Policennummer fehlt (dann ist keine sichere Zuordnung möglich). */
export function policenSchluessel(p: { versicherer: string; policennummer: string | null; hausId: string | null; gesellschaftId: string }): string | null {
  const nummer = p.policennummer ? klein(p.policennummer).replace(/[\s./-]/g, "") : "";
  if (!nummer) return null;
  return [klein(p.versicherer), nummer, p.hausId ?? "", p.gesellschaftId].join("|");
}

const BETRAEGE: Record<string, number> = { versicherungssumme: 2, wert1914: 2, anpassungsfaktor: 4, selbstbehalt: 2, jahrespraemie: 2 };
const DATEN = new Set(["beginn", "ablauf", "stand"]);

/** Werte der Datei in Speicherform; `quelle` gilt, wenn die Zeile keine eigene Quelle nennt. */
export function policeDaten(p: ImportPolice, quelle: string): PoliceDaten {
  return {
    hausId: p.hausId,
    gesellschaftId: p.gesellschaftId,
    art: p.art,
    bezeichnung: p.bezeichnung?.slice(0, 200) ?? null,
    versicherer: p.versicherer.slice(0, 200),
    makler: p.makler?.slice(0, 200) ?? null,
    policennummer: p.policennummer?.slice(0, 100) ?? null,
    versicherungsnehmer: p.versicherungsnehmer?.slice(0, 200) ?? null,
    beginn: p.beginn,
    ablauf: p.ablauf,
    kuendigungsfristMonate: p.kuendigungsfristMonate,
    automatischeVerlaengerung: p.automatischeVerlaengerung,
    versicherungssumme: p.versicherungssumme?.toFixed(2) ?? null,
    wert1914: p.wert1914?.toFixed(2) ?? null,
    anpassungsfaktor: p.anpassungsfaktor?.toFixed(4) ?? null,
    selbstbehalt: p.selbstbehalt?.toFixed(2) ?? null,
    jahrespraemie: p.jahrespraemie?.toFixed(2) ?? null,
    zahlweise: p.zahlweise,
    mietausfallMonate: p.mietausfallMonate,
    ...p.risiken,
    quelle: p.quelle?.slice(0, 300) ?? quelle,
    stand: p.stand,
  };
}

/** Bringt einen gespeicherten Wert in dieselbe Form wie `policeDaten` (zum Vergleichen). */
function vergleichswert(feld: string, wert: unknown): string | number | boolean | null {
  if (wert === null || wert === undefined) return null;
  if (feld in BETRAEGE) return dezimal(wert as string).toFixed(BETRAEGE[feld]);
  if (DATEN.has(feld)) return wert instanceof Date ? wert.toISOString().slice(0, 10) : String(wert).slice(0, 10);
  return wert as string | number | boolean;
}

/**
 * Felder, die sich gegenüber dem Bestand ändern. Leere Werte der Datei (unbekannt) ändern nichts; die
 * Quellenangabe wird nur mitgeschrieben, wenn sich sonst etwas ändert.
 */
export function policenAenderung(neu: PoliceDaten, bestand: Record<string, unknown>): PoliceDaten {
  const aenderung: PoliceDaten = {};
  for (const [feld, wert] of Object.entries(neu)) {
    if (wert === null || feld === "quelle" || feld === "hausId" || feld === "gesellschaftId") continue;
    if (vergleichswert(feld, bestand[feld]) !== wert) aenderung[feld] = wert;
  }
  if (Object.keys(aenderung).length > 0 && neu.quelle && neu.quelle !== bestand.quelle) aenderung.quelle = neu.quelle;
  return aenderung;
}
