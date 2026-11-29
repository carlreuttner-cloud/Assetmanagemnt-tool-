import { describe, expect, it } from "vitest";
import { demoAuslese, dokumentAlsText, findeZitat, leseZahl, MAX_ZEICHEN, normalisiere, pruefeAuslese, wertImZitat } from "@/lib/vertragsauslese";

const DARLEHEN = [
  `Darlehensvertrag zwischen Testbank Nord AG (Bank) und der Lindenhof GmbH
1. Darlehensbetrag: Die Bank gewährt ein Darlehen im Nennbetrag von 4.800.000,00 EUR.
2. Zinsen: Der gebundene Sollzins beträgt 3,15 % p. a. Die Zinsbindung endet am 30.06.2033.
3. Laufzeit bis 30.06.2038; nach Ablauf der Zinsbindung wird ein neuer Zinssatz vereinbart.
4. Sondertilgung: Die Darlehensnehmerin ist berechtigt, jährlich bis zu 5 % des Darlehens-
betrags ohne Entgelt zu tilgen.`,
  `5. Sicherheiten: Buchgrundschuld über 5.000.000,00 EUR auf dem Beleihungsobjekt.
6. Finanzkennzahlen: Der LTV darf während der Laufzeit 65,00 % nicht überschreiten.
Der DSCR muss jeweils zum 31.12. mindestens 1,20 betragen.`,
];

const MIETE = [
  `§ 1 Mietbeginn und Laufzeit
Das Mietverhältnis beginnt am 01.04.2022 und ist fest abgeschlossen bis zum 31.03.2032.
Das Mietverhältnis verlängert sich jeweils um ein Jahr, wenn es nicht gekündigt wird.
§ 2 Miete
Die monatliche Nettokaltmiete beträgt 2.450,00 EUR zuzüglich Nebenkosten.`,
  `§ 3 Wertsicherung
Die Miete ist an den Verbraucherpreisindex für Deutschland (Basis 2020 = 100) gebunden.
§ 5 Kündigung
Danach beträgt die Kündigungsfrist sechs Monate zum Quartalsende.`,
];

const antwort = (vorschlaege: unknown[], covenants: unknown[] = []) => ({ vorschlaege, covenants, nichtGefunden: [], zusammenfassung: "" });

describe("Fundstellen und Werte", () => {
  it("findet Zitate trotz Zeilenumbruch, Trennstrich und anderer Anführungszeichen", () => {
    expect(normalisiere("Darlehens-\nbetrags  ohne")).toBe("darlehensbetrags ohne");
    expect(findeZitat(DARLEHEN, 1, "jährlich bis zu 5 % des Darlehensbetrags ohne Entgelt")).toBe(1);
    expect(findeZitat(DARLEHEN, 1, "Der LTV darf während der Laufzeit 65,00 % nicht überschreiten.")).toBe(2);
    expect(findeZitat(DARLEHEN, 1, "Der Sollzins beträgt 2,00 %")).toBeNull();
    expect(findeZitat(DARLEHEN, 1, "zu")).toBeNull();
  });

  it("prüft, ob Datum und Zahl wörtlich im Zitat stehen", () => {
    expect(wertImZitat("datum", "2033-06-30", "Die Zinsbindung endet am 30.06.2033.")).toBe(true);
    expect(wertImZitat("datum", "2022-04-01", "beginnt am 1. April 2022")).toBe(true);
    expect(wertImZitat("datum", "2033-06-30", "endet am 30.06.2034")).toBe(false);
    expect(wertImZitat("prozent", "3.15", "Sollzins beträgt 3,15 % p. a.")).toBe(true);
    expect(wertImZitat("betrag", "4800000", "Nennbetrag von 4.800.000,00 EUR")).toBe(true);
    expect(wertImZitat("betrag", "480000", "Nennbetrag von 4.800.000,00 EUR")).toBe(false);
    expect(leseZahl("1.234,56")?.toFixed()).toBe("1234.56");
    expect(leseZahl("abc")).toBeNull();
  });
});

describe("Prüfung der KI-Antwort", () => {
  it("übernimmt nur belegte Vorschläge im richtigen Format", () => {
    const e = pruefeAuslese(
      antwort([
        { feld: "sollzins", wert: "3.15", seite: 1, zitat: "Der gebundene Sollzins beträgt 3,15 % p. a.", hinweis: "" },
        { feld: "zinsbindungBis", wert: "2033-06-30", seite: 1, zitat: "Die Zinsbindung endet am 30.06.2033.", hinweis: "" },
        { feld: "marge", wert: "1.5", seite: 1, zitat: "Marge 1,5 Prozentpunkte", hinweis: "" }, // Zitat erfunden
        { feld: "laufzeitBis", wert: "30.06.2038", seite: 1, zitat: "Laufzeit bis 30.06.2038", hinweis: "" }, // Format
        { feld: "sollzins", wert: "3.15", seite: 1, zitat: "Der gebundene Sollzins beträgt 3,15 % p. a.", hinweis: "" }, // doppelt
        { feld: "anfangsmiete", wert: "100", seite: 1, zitat: "Darlehensvertrag zwischen Testbank", hinweis: "" }, // falsche Vertragsart
        { feld: "ursprungsbetrag", wert: "4900000", seite: 1, zitat: "im Nennbetrag von 4.800.000,00 EUR", hinweis: "" }, // Wert nicht im Zitat
      ]),
      "KREDITVERTRAG",
      DARLEHEN,
      false,
    );
    expect(e.vorschlaege.map((v) => [v.feld, v.wert, v.pruefung])).toEqual([
      ["sollzins", "3.15", "ok"],
      ["zinsbindungBis", "2033-06-30", "ok"],
      ["ursprungsbetrag", "4900000", "wertNichtImZitat"],
    ]);
    expect(e.verworfen.map((v) => [v.feld, v.grund])).toEqual([
      ["marge", "zitatNichtGefunden"],
      ["laufzeitBis", "format"],
      ["sollzins", "doppelt"],
      ["anfangsmiete", "unbekanntesFeld"],
    ]);
  });

  it("prüft Covenants und korrigiert die Seitenzahl", () => {
    const e = pruefeAuslese(
      antwort([], [
        { kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: "65", seite: 1, zitat: "Der LTV darf während der Laufzeit 65,00 % nicht überschreiten." },
        { kennzahl: "EBITDA", vergleich: "MINDESTENS", schwellenwert: "2", seite: 2, zitat: "Der DSCR muss" },
        { kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: "1.2", seite: 2, zitat: "mindestens 1,30 betragen" },
      ]),
      "KREDITVERTRAG",
      DARLEHEN,
      false,
    );
    expect(e.covenants).toEqual([{ kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: "65", seite: 2, zitat: "Der LTV darf während der Laufzeit 65,00 % nicht überschreiten.", pruefung: "ok" }]);
    expect(e.verworfen.map((v) => v.grund)).toEqual(["unbekanntesFeld", "zitatNichtGefunden"]);
  });

  it("wirft bei falschem Antwortformat", () => {
    expect(() => pruefeAuslese({ foo: 1 }, "MIETVERTRAG", MIETE, false)).toThrow();
  });
});

describe("Beispielauslese ohne KI", () => {
  it("liest Kreditvertrag einschließlich Covenants aus und besteht die eigene Prüfung", () => {
    const e = pruefeAuslese(demoAuslese("KREDITVERTRAG", DARLEHEN), "KREDITVERTRAG", DARLEHEN, false);
    const w = Object.fromEntries(e.vorschlaege.map((v) => [v.feld, v.wert]));
    expect(w).toMatchObject({ ursprungsbetrag: "4800000", sollzins: "3.15", zinsbindungBis: "2033-06-30", laufzeitBis: "2038-06-30" });
    expect(e.vorschlaege.every((v) => v.pruefung === "ok")).toBe(true);
    expect(e.covenants.map((c) => [c.kennzahl, c.vergleich, c.schwellenwert])).toEqual([
      ["LTV", "HOECHSTENS", "65"],
      ["DSCR", "MINDESTENS", "1.2"],
    ]);
    expect(e.nichtGefunden).toContain("marge");
    expect(e.verworfen).toEqual([]);
  });

  it("liest Mietvertrag aus; fehlende Staffel bleibt Datenlücke", () => {
    const e = pruefeAuslese(demoAuslese("MIETVERTRAG", MIETE), "MIETVERTRAG", MIETE, false);
    const w = Object.fromEntries(e.vorschlaege.map((v) => [v.feld, v.wert]));
    expect(w).toMatchObject({ beginn: "2022-04-01", ende: "2032-03-31", anfangsmiete: "2450" });
    expect(w.indexierung).toContain("Verbraucherpreisindex");
    expect(w.kuendigungsfrist).toContain("sechs Monate");
    expect(e.nichtGefunden).toContain("staffel");
    expect(e.vorschlaege.find((v) => v.feld === "indexierung")?.seite).toBe(2);
  });

  it("kürzt sehr lange Dokumente und sagt es", () => {
    const lang = Array.from({ length: 200 }, () => "x".repeat(2000));
    const { text, gekuerzt } = dokumentAlsText(lang);
    expect(gekuerzt).toBe(true);
    expect(text.length).toBeLessThanOrEqual(MAX_ZEICHEN + 200);
    expect(dokumentAlsText(MIETE)).toMatchObject({ gekuerzt: false });
    expect(dokumentAlsText(MIETE).text).toContain("=== Seite 2 ===");
  });
});
