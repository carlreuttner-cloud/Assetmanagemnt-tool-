/**
 * Aufbereitung des Änderungsprotokolls für die Anzeige: je geändertem Feld eine Zeile mit altem und neuem Wert.
 * Technische Felder (Zeitstempel, Mandant) werden ausgelassen. Reine Funktionen.
 */
const TECHNISCH = new Set(["id", "mandantId", "erstelltAm", "geaendertAm", "angelegtAm"]);

export type ProtokollZeile = { feld: string; alt: string | null; neu: string | null };

function text(wert: unknown): string | null {
  if (wert === null || wert === undefined || wert === "") return null;
  if (typeof wert === "string") return /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(wert) ? wert.slice(0, 10) : wert;
  if (typeof wert === "number" || typeof wert === "boolean") return String(wert);
  return JSON.stringify(wert);
}

const alsObjekt = (w: unknown): Record<string, unknown> => (w && typeof w === "object" && !Array.isArray(w) ? (w as Record<string, unknown>) : {});

export function protokollZeilen(aktion: "ERSTELLT" | "GEAENDERT" | "GELOESCHT", alteWerte: unknown, neueWerte: unknown): ProtokollZeile[] {
  const alt = alsObjekt(alteWerte);
  const neu = alsObjekt(neueWerte);
  const felder = [...new Set([...Object.keys(alt), ...Object.keys(neu)])].filter((f) => !TECHNISCH.has(f));
  const zeilen = felder
    .map((feld) => ({ feld, alt: aktion === "ERSTELLT" ? null : text(alt[feld]), neu: aktion === "GELOESCHT" ? null : text(neu[feld]) }))
    .filter((z) => (aktion === "GEAENDERT" ? z.alt !== z.neu : z.alt !== null || z.neu !== null));
  return zeilen.length > 0 ? zeilen : [{ feld: "–", alt: null, neu: null }];
}
