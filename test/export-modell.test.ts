import { describe, expect, it } from "vitest";
import { pruefeFormeln, rechneFormel, zahlenFormat, type ExportModell } from "@/lib/export/modell";
import { beispielKredite } from "./hilfen/beispiel-export";

describe("Exportmodell", () => {
  it("Zahlenformate wie Vorlage A „Klassisch“", () => {
    expect(zahlenFormat("betrag")).toBe('#,##0 "€";(#,##0 "€");"–"');
    expect(zahlenFormat("prozent")).toBe("0.0%");
    expect(zahlenFormat("zins")).toBe("0.00%");
    expect(zahlenFormat("faktor")).toBe('0.00 "x"');
    expect(zahlenFormat("flaeche")).toBe('#,##0 "m²"');
    expect(zahlenFormat("eurQm")).toBe('#,##0.00 "€/m²"');
    expect(zahlenFormat("jahre")).toBe('0.0 "J."');
    expect(zahlenFormat("datum")).toBe("dd.mm.yyyy");
    expect(zahlenFormat("betrag", 2)).toBe('#,##0.00 "€";(#,##0.00 "€");"–"');
  });

  it("jede Formel ergibt den App-Wert (Beispiel Kredite)", () => {
    expect(pruefeFormeln(beispielKredite())).toEqual([]);
  });

  it("SUMME überspringt „unbekannt“, Quotient mit Lücke bleibt unbekannt", () => {
    const m = beispielKredite();
    const summe = m.abschnitte[1].zeilen[2];
    expect(rechneFormel(m, summe.werte!.rest.formel!, { zeile: summe, spalte: "rest" })?.toString()).toBe("452250");
    const z = m.abschnitte[1].zeilen[1];
    expect(rechneFormel(m, { art: "quotient", zaehler: "@rest", nenner: "@ursprung" }, { zeile: z, spalte: "rest" })).toBeNull();
    expect(rechneFormel(m, { art: "quotient", zaehler: "@ursprung", nenner: "@tilgung" }, { zeile: z, spalte: "" })).toBeNull();
  });

  it("findet Abweichungen zwischen Formel und App-Wert", () => {
    const m: ExportModell = beispielKredite();
    m.abschnitte[0].zeilen[2].werte!.rest.w = "930401";
    expect(pruefeFormeln(m)).toEqual([expect.objectContaining({ zeile: "1.S", spalte: "rest", app: "930401", formel: "930400" })]);
  });
});
