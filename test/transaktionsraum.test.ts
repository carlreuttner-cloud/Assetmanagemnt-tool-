import { describe, expect, it } from "vitest";
import { raumFilter } from "@/lib/daten/transaktionsraum";
import { MAX_ZEICHEN, demoRaumAntwort, dokumenteAlsText, leseFundstellen, pruefeRaumAntwort, raumStatus, suchwoerter, type RaumDokument } from "@/lib/transaktionsraum";

const dokumente: RaumDokument[] = [
  { id: "d1", titel: "Darlehensvertrag", seiten: ["1. Darlehen\nDer Darlehensbetrag beträgt 2.400.000,00 EUR.", "2. Zinsen: Der gebundene Sollzins beträgt 3,15 % p. a."] },
  { id: "d2", titel: "Mietvertrag", seiten: ["Die Nettokaltmiete beträgt 4.200,00 EUR monatlich."] },
];

describe("Transaktionsdatenraum", () => {
  it("Status: widerrufen vor abgelaufen vor aktiv", () => {
    const jetzt = new Date("2026-11-30T12:00:00Z");
    expect(raumStatus({ gueltigBis: new Date("2026-12-31"), widerrufenAm: null }, jetzt)).toBe("aktiv");
    expect(raumStatus({ gueltigBis: new Date("2026-11-01"), widerrufenAm: null }, jetzt)).toBe("abgelaufen");
    expect(raumStatus({ gueltigBis: new Date("2026-12-31"), widerrufenAm: new Date("2026-11-29") }, jetzt)).toBe("widerrufen");
  });

  it("behält nur Fundstellen, deren Zitat wirklich im freigegebenen Dokument steht", () => {
    const r = pruefeRaumAntwort(
      {
        antwort: "Der Sollzins beträgt 3,15 % p. a.",
        fundstellen: [
          { dokument: 1, seite: 1, zitat: "Der gebundene Sollzins beträgt 3,15 % p. a." },
          { dokument: 1, seite: 2, zitat: "Der Sollzins beträgt 2,00 % p. a." },
          { dokument: 3, seite: 1, zitat: "irgendwas" },
        ],
        nichtBeantwortbar: false,
      },
      dokumente,
      false,
    );
    // Seite wird korrigiert, wenn das Zitat auf einer anderen Seite steht
    expect(r.fundstellen).toEqual([{ dokumentId: "d1", titel: "Darlehensvertrag", seite: 2, zitat: "Der gebundene Sollzins beträgt 3,15 % p. a." }]);
    expect(r.verworfen.map((v) => v.grund)).toEqual(["zitatNichtGefunden", "dokumentUnbekannt"]);
    expect(r.ohneBeleg).toBe(false);
  });

  it("kennzeichnet eine Antwort ohne belegte Fundstelle", () => {
    const r = pruefeRaumAntwort({ antwort: "Vermutlich 3 %.", fundstellen: [{ dokument: 1, seite: 1, zitat: "erfundenes Zitat aus dem Nichts" }], nichtBeantwortbar: false }, dokumente, true);
    expect(r.ohneBeleg).toBe(true);
    expect(r.gekuerzt).toBe(true);
    expect(() => pruefeRaumAntwort({ antwort: 1 }, dokumente, false)).toThrow();
  });

  it("Beispielantwort ohne KI zitiert die passendste Zeile", () => {
    expect(suchwoerter("Wie hoch ist der Sollzins?")).toEqual(["hoch", "sollzins"]);
    const r = pruefeRaumAntwort(demoRaumAntwort("Wie hoch ist der Sollzins?", dokumente), dokumente, false);
    expect(r.fundstellen[0]).toMatchObject({ dokumentId: "d1", seite: 2 });
    expect(pruefeRaumAntwort(demoRaumAntwort("Grundbuch Abteilung III", dokumente), dokumente, false).nichtBeantwortbar).toBe(true);
  });

  it("Dokumenttext für die KI mit Nummer, Titel und Seite, gekürzt bei Überlänge", () => {
    expect(dokumenteAlsText(dokumente).text).toContain("=== D2: Mietvertrag, Seite 1 ===");
    const lang = dokumenteAlsText([{ id: "x", titel: "Lang", seiten: ["a".repeat(MAX_ZEICHEN), "b"] }]);
    expect(lang.gekuerzt).toBe(true);
  });

  it("liest nur vollständige Fundstellen aus gespeichertem JSON", () => {
    expect(leseFundstellen([{ dokumentId: "d1", titel: "T", seite: 1, zitat: "z" }, { dokumentId: "d1" }, null])).toHaveLength(1);
    expect(leseFundstellen("kaputt")).toEqual([]);
  });

  it("Räume nur im sichtbaren Datenumfang", () => {
    expect(raumFilter({ gesellschaftIds: "alle", hausIds: "alle" } as never)).toEqual({});
    expect(raumFilter({ gesellschaftIds: ["g1"], hausIds: ["h1"] } as never)).toEqual({ OR: [{ gesellschaftId: { in: ["g1"] } }, { hausId: { in: ["h1"] } }] });
  });
});
