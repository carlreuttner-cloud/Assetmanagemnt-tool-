import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { aktuellerIndex, indexAnpassung, leseIndexCsv, mindestabstand, type IndexRegel, type Indexpunkt } from "@/lib/indexmiete";
import { sammleFristen } from "@/lib/fristen";

const p = (monat: string, wert: string, basisjahr = 2020): Indexpunkt => ({ basisjahr, monat, wert: dezimal(wert), quelle: "Test", abgerufenAm: "2026-11-01" });
const WERTE = [p("2024-01-01", "117.6"), p("2025-01-01", "120.3"), p("2026-09-01", "124.0"), p("2026-10-01", "124.5"), p("2026-10-01", "131.0", 2015)];

const regel = (r: Partial<IndexRegel> = {}): IndexRegel => ({
  einheitArt: "GEWERBE",
  miete: dezimal("2000"),
  beginn: "2024-01-15",
  letzteMieterhoehung: null,
  basisMonat: "2024-01-01",
  basisjahr: 2020,
  basisWert: null,
  schwelle: dezimal("5"),
  schwelleArt: "PROZENT",
  weitergabeProzent: dezimal("100"),
  mindestabstandMonate: 12,
  ...r,
});

describe("Indexanpassung", () => {
  it("rechnet Änderung und neue Miete aus dem jüngsten Wert desselben Basisjahrs", () => {
    const e = indexAnpassung(regel(), WERTE, "2026-11-29");
    expect(e.art).toBe("berechnet");
    if (e.art !== "berechnet") return;
    expect(e.aktuell.monat).toBe("2026-10-01");
    expect(e.aktuell.wert.toFixed(1)).toBe("124.5"); // nicht der Wert mit Basis 2015
    expect(e.aenderungProzent.toFixed(4)).toBe("5.8673"); // 124,5 ÷ 117,6 − 1
    expect(e.aenderungPunkte.toFixed(1)).toBe("6.9");
    expect(e.neueMiete.toFixed(2)).toBe("2117.35");
    expect(e.differenz.toFixed(2)).toBe("117.35");
    expect(e.status).toBe("faellig");
    expect(e.fruehestens).toBe("2025-01-15");
    expect(e.wirksamAb).toBe("2026-12-01"); // Gewerbe: nächster Monatsbeginn
  });

  it("Schwelle in Punkten, Weitergabe und Ausgangsindex laut Vertrag", () => {
    const e = indexAnpassung(regel({ schwelle: dezimal("7"), schwelleArt: "PUNKTE", weitergabeProzent: dezimal("60"), basisWert: dezimal("118.0") }), WERTE, "2026-11-29");
    if (e.art !== "berechnet") throw new Error("erwartet berechnet");
    expect(e.basis).toMatchObject({ ausVertrag: true });
    expect(e.aenderungPunkte.toFixed(1)).toBe("6.5");
    expect(e.status).toBe("schwelleNichtErreicht");
    // 2000 × (1 + 5,508…% × 60 %) = 2066,10
    expect(e.neueMiete.toFixed(2)).toBe("2066.10");
  });

  it("Wohnraum: mindestens 12 Monate, wirksam ab übernächstem Monat; Wartefrist", () => {
    const e = indexAnpassung(regel({ einheitArt: "WOHNUNG", schwelle: null, schwelleArt: null, mindestabstandMonate: 6, letzteMieterhoehung: "2026-03-01" }), WERTE, "2026-11-29");
    if (e.art !== "berechnet") throw new Error("erwartet berechnet");
    expect(mindestabstand({ einheitArt: "WOHNUNG", mindestabstandMonate: 6 })).toEqual({ monate: 12, quelle: "gesetz" });
    expect(e.fruehestens).toBe("2027-03-01");
    expect(e.status).toBe("wartefrist");
    expect(e.wirksamAb).toBe("2027-05-01");
  });

  it("fehlende Angaben bleiben unbekannt, nichts wird geschätzt", () => {
    expect(indexAnpassung(regel({ basisMonat: null, weitergabeProzent: null }), WERTE, "2026-11-29")).toEqual({ art: "unbekannt", luecken: ["basisMonat", "weitergabe"] });
    expect(indexAnpassung(regel({ mindestabstandMonate: null }), WERTE, "2026-11-29")).toEqual({ art: "unbekannt", luecken: ["mindestabstand"] });
    expect(indexAnpassung(regel({ basisMonat: "2023-05-01" }), WERTE, "2026-11-29")).toEqual({ art: "unbekannt", luecken: ["basisWert"] });
    expect(indexAnpassung(regel({ basisjahr: 2010, basisWert: dezimal("100") }), WERTE, "2026-11-29")).toEqual({ art: "unbekannt", luecken: ["aktuellerWert"] });
    expect(aktuellerIndex(WERTE, 2020, "2026-09-30")?.monat).toBe("2026-09-01");
  });
});

describe("Einlesen der Indexreihe", () => {
  it("liest GENESIS-ffcsv mit Monatscode und Basisjahr im Kopf", () => {
    const csv = [
      "Statistik_Code;Statistik_Label;Zeit_Code;Zeit_Label;Zeit;1_Merkmal_Code;1_Merkmal_Label;1_Auspraegung_Code;1_Auspraegung_Label;2_Merkmal_Code;2_Merkmal_Label;2_Auspraegung_Code;2_Auspraegung_Label;PREIS1__Verbraucherpreisindex__2020=100",
      "61111;Verbraucherpreisindex;JAHR;Jahr;2025;DINSG;Deutschland;DG;Deutschland;MONAT;Monate;MONAT01;Januar;120,3",
      "61111;Verbraucherpreisindex;JAHR;Jahr;2025;DINSG;Deutschland;DG;Deutschland;MONAT;Monate;MONAT02;Februar;120,8",
      "61111;Verbraucherpreisindex;JAHR;Jahr;2026;DINSG;Deutschland;DG;Deutschland;MONAT;Monate;MONAT12;Dezember;...",
    ].join("\n");
    expect(leseIndexCsv(csv)).toEqual({ basisjahr: 2020, werte: [{ monat: "2025-01-01", wert: "120.3" }, { monat: "2025-02-01", wert: "120.8" }], uebersprungen: 1 });
  });

  it("liest einfache Tabellen (Jahr;Monat;Wert) und JJJJ-MM ohne Basisjahr", () => {
    expect(leseIndexCsv("Jahr;Monat;VPI\n2024;Januar;117,6\n2024;Feb.;118,1\n2024;März;-")).toMatchObject({ basisjahr: null, werte: [{ monat: "2024-01-01", wert: "117.6" }, { monat: "2024-02-01", wert: "118.1" }], uebersprungen: 1 });
    expect(leseIndexCsv("Basis 2020 = 100\n2026-10;124.5").werte).toEqual([{ monat: "2026-10-01", wert: "124.5" }]);
  });
});

describe("Fristen", () => {
  const t = { grundZinsbindung: "", grundKreditende: "", grundMietende: "", grundMieterhoehung: "§558", grundIndexanpassung: "Index {aenderung} → {neu}", basisLetzte: "", basisBeginn: "", gewerbe: "Gewerbe" };
  const mv = { id: "M1", mieter: "X", einheit: "W1", einheitArt: "WOHNUNG" as const, haus: "H", gesellschaftId: "G", beginn: "2024-01-15", ende: null, letzteMieterhoehung: null };
  it("Indexmiete ersetzt die Mieterhöhung nach § 558 und zeigt fällige Anpassungen", () => {
    const { fristen, luecken } = sammleFristen(
      { kredite: [], mietverhaeltnisse: [{ ...mv, index: { art: "berechnet", schwelleErreicht: true, fruehestens: "2025-01-15", wirksamAb: "2027-01-01", neueMiete: "2.117,35 €", aenderung: "5,87 %" } }, { ...mv, id: "M2", index: { art: "unbekannt", grund: "Basis fehlt" } }] },
      "2026-11-29",
      "2027-12-31",
      t,
      (d) => d,
    );
    expect(fristen.map((f) => [f.art, f.datum, f.grundlage])).toEqual([["indexanpassung", "2026-11-29", "Index 5,87 % → 2.117,35 €"]]);
    expect(luecken).toEqual([expect.objectContaining({ art: "indexanpassung", grund: "Basis fehlt" })]);
  });
});
