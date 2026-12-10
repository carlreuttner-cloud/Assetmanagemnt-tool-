/**
 * „Diesen Import rückgängig machen“: rechnet aus dem Änderungsprotokoll eines Imports, welche Schritte den
 * Stand vor dem Import wiederherstellen. Reine Funktion; geschrieben wird in src/lib/daten/rueckgaengig.ts.
 *
 * Je Datensatz gilt: Zustand vorher = alte Werte des ersten Protokolleintrags im Import (fehlt, wenn der Import
 * ihn angelegt hat), Zustand nachher = neue Werte des letzten Eintrags (fehlt, wenn der Import ihn gelöscht hat).
 * - angelegt → löschen, geändert → alte Werte der geänderten Felder zurück, gelöscht → wiederherstellen.
 * - Weicht der heutige Wert vom Wert nach dem Import ab, hat ihn danach jemand geändert: Konflikt. Dann wird nie
 *   still überschrieben; der Benutzer entscheidet je Konflikt („zurücksetzen“ oder „so lassen“).
 */

export type ProtokollEintrag = {
  tabelle: string;
  datensatzId: string;
  aktion: "ERSTELLT" | "GEAENDERT" | "GELOESCHT";
  alteWerte: Record<string, unknown> | null;
  neueWerte: Record<string, unknown> | null;
  reihenfolge: number;
  fundstelle: string | null;
};

/** Felder, die sich bei jeder Änderung von selbst ändern und nie verglichen oder zurückgesetzt werden. */
export const AUTOMATISCHE_FELDER = new Set(["geaendertAm", "erstelltAm", "angelegtAm", "mandantId", "id"]);

export type FeldSchritt = { feld: string; vorher: unknown; nachImport: unknown; jetzt: unknown; konflikt: boolean };

export type RueckSchritt = {
  /** Schlüssel für Entscheidungen im Formular */
  schluessel: string;
  tabelle: string;
  datensatzId: string;
  art: "loeschen" | "zuruecksetzen" | "wiederherstellen" | "nichts";
  /** Werte, die wiederhergestellt bzw. zurückgesetzt werden */
  daten: Record<string, unknown> | null;
  felder: FeldSchritt[];
  konflikt: boolean;
  /** Grund des Konflikts */
  grund: "spaeterGeaendert" | "schonGeloescht" | "wiederDa" | null;
  /** Reihenfolge des letzten Eintrags (zum Sortieren: zuletzt Geändertes zuerst) */
  reihenfolge: number;
  fundstelle: string | null;
};

/** Gleichheit wie im Protokoll gespeichert (Decimal und Datum als Text, Json als Objekt). */
export function gleich(a: unknown, b: unknown): boolean {
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}

function normal(w: unknown): unknown {
  if (w === undefined) return null;
  if (w === null || typeof w !== "object") return w;
  if (Array.isArray(w)) return w.map(normal);
  return Object.fromEntries(
    Object.keys(w as Record<string, unknown>)
      .sort()
      .map((k) => [k, normal((w as Record<string, unknown>)[k])]),
  );
}

/**
 * Plant das Rückgängigmachen. `aktuell` liefert den heutigen Stand je Datensatz (als JSON wie im Protokoll,
 * null = gibt es nicht mehr).
 */
export function planeRueckgaengig(eintraege: ProtokollEintrag[], aktuell: (tabelle: string, id: string) => Record<string, unknown> | null): RueckSchritt[] {
  const jeDatensatz = new Map<string, ProtokollEintrag[]>();
  for (const e of [...eintraege].sort((a, b) => a.reihenfolge - b.reihenfolge)) {
    const k = `${e.tabelle}:${e.datensatzId}`;
    jeDatensatz.set(k, [...(jeDatensatz.get(k) ?? []), e]);
  }
  const schritte: RueckSchritt[] = [];
  for (const [schluessel, liste] of jeDatensatz) {
    const erster = liste[0];
    const letzter = liste[liste.length - 1];
    const vorher = erster.aktion === "ERSTELLT" ? null : erster.alteWerte;
    const nachher = letzter.aktion === "GELOESCHT" ? null : letzter.neueWerte;
    const jetzt = aktuell(erster.tabelle, erster.datensatzId);
    const basis = { schluessel, tabelle: erster.tabelle, datensatzId: erster.datensatzId, reihenfolge: letzter.reihenfolge, fundstelle: letzter.fundstelle ?? erster.fundstelle };
    const felderVon = (...objekte: Array<Record<string, unknown> | null>) =>
      [...new Set(objekte.flatMap((o) => Object.keys(o ?? {})))].filter((f) => !AUTOMATISCHE_FELDER.has(f)).sort();

    if (!vorher && !nachher) {
      schritte.push({ ...basis, art: "nichts", daten: null, felder: [], konflikt: false, grund: null });
    } else if (!vorher && nachher) {
      // Vom Import angelegt → löschen
      if (!jetzt) {
        schritte.push({ ...basis, art: "nichts", daten: null, felder: [], konflikt: false, grund: "schonGeloescht" });
        continue;
      }
      const felder = felderVon(nachher).map((feld) => ({ feld, vorher: null, nachImport: nachher[feld], jetzt: jetzt[feld], konflikt: !gleich(nachher[feld], jetzt[feld]) }));
      const konflikt = felder.some((f) => f.konflikt);
      schritte.push({ ...basis, art: "loeschen", daten: null, felder, konflikt, grund: konflikt ? "spaeterGeaendert" : null });
    } else if (vorher && !nachher) {
      // Vom Import gelöscht → wiederherstellen
      const daten = Object.fromEntries(Object.entries(vorher).filter(([f]) => f !== "mandantId"));
      schritte.push({ ...basis, art: "wiederherstellen", daten, felder: [], konflikt: !!jetzt, grund: jetzt ? "wiederDa" : null });
    } else if (vorher && nachher) {
      const geaendert = felderVon(vorher, nachher).filter((f) => !gleich(vorher[f], nachher[f]));
      if (!jetzt) {
        schritte.push({ ...basis, art: "nichts", daten: null, felder: [], konflikt: geaendert.length > 0, grund: geaendert.length > 0 ? "schonGeloescht" : null });
        continue;
      }
      const felder = geaendert.map((feld) => ({ feld, vorher: vorher[feld], nachImport: nachher[feld], jetzt: jetzt[feld], konflikt: !gleich(nachher[feld], jetzt[feld]) }));
      const konflikt = felder.some((f) => f.konflikt);
      schritte.push({
        ...basis,
        art: felder.length ? "zuruecksetzen" : "nichts",
        daten: felder.length ? Object.fromEntries(felder.map((f) => [f.feld, f.vorher])) : null,
        felder,
        konflikt,
        grund: konflikt ? "spaeterGeaendert" : null,
      });
    }
  }
  // Zuletzt Geändertes zuerst: abhängige Datensätze (z. B. Mietverhältnis) vor ihren Eltern (Mieter, Einheit).
  return schritte.sort((a, b) => b.reihenfolge - a.reihenfolge);
}

export type Entscheidung = "zuruecksetzen" | "lassen";

/**
 * Wendet die Entscheidungen an: Schritte ohne Konflikt laufen immer, Schritte mit Konflikt nur bei
 * „zuruecksetzen“. Fehlt für einen Konflikt die Entscheidung, ist das ein Fehler (nichts wird still entschieden).
 */
export function waehleSchritte(schritte: RueckSchritt[], entscheidungen: Record<string, Entscheidung>): { ausfuehren: RueckSchritt[]; offen: string[] } {
  const offen: string[] = [];
  const ausfuehren: RueckSchritt[] = [];
  for (const s of schritte) {
    if (s.art === "nichts") continue;
    if (!s.konflikt) ausfuehren.push(s);
    else if (entscheidungen[s.schluessel] === "zuruecksetzen") ausfuehren.push(s);
    else if (entscheidungen[s.schluessel] !== "lassen") offen.push(s.schluessel);
  }
  return { ausfuehren, offen };
}
