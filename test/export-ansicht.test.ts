import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { ansichtZuModell, type GeleseneAnsicht, type GeleseneZelle } from "@/lib/export/ansicht";
import { pruefeFormeln } from "@/lib/export/modell";

const tk = texte().export.klassisch;
const t = { ...tk, glossar: { LTV: "Loan to Value", DSCR: "Debt Service Coverage Ratio" } };
const k = (text: string): GeleseneZelle => ({ text, notiz: "", kopf: true });
const z = (text: string, notiz = ""): GeleseneZelle => ({ text, notiz, kopf: false });
const kopf = { titel: "Häuser", wer: "Mandant Demo", wann: "Stichtag 30.11.2026" };

function ansicht(): GeleseneAnsicht {
  return {
    seitenTitel: "Häuser",
    kacheln: [
      { titel: "Verkehrswert", wert: "2.600.000 €", unter: "2 Häuser", quelle: "Gutachten\n15.03.2025" },
      { titel: "LTV", wert: "53,2 %", unter: "", quelle: "" },
    ],
    tabellen: [
      {
        ueberschrift: "Häuser",
        gruppe: null,
        kopfZeilen: 1,
        raster: [
          [k("Haus"), k("Fläche"), k("Miete – Monat"), k("Miete – Jahr"), k("LTV"), k("Gutachten vom"), k("")],
          [z("Hauptstr. 12\nUlm"), z("546 m²"), z("6.426,00 €"), z("77.112,00 €"), z("56,4 %"), z("15.03.2025"), z("")],
          [z("Lindenweg 4"), z("308 m²"), z("unbekannt"), z("unbekannt"), z("–"), z("15.03.2025"), z("")],
          [z("Summe"), z("854 m²"), z("6.426,00 €\nunvollständig"), z("77.112,00 €"), z(""), z(""), z("")],
        ],
        fuss: [false, false, false, true],
      },
      {
        ueberschrift: "Kredite",
        gruppe: "Reuttner GmbH",
        kopfZeilen: 1,
        raster: [
          [k("Kredit"), k("Restschuld")],
          [z("Darlehen 1"), z("792.400,00 €\nStand 31.10.2026", "Kontoauszug\n31.10.2026")],
        ],
        fuss: [false, false],
      },
    ],
  };
}

describe("Ersatz-Export aus der Ansicht", () => {
  it("Kacheln werden „Auf einen Blick“ mit echten Werten", () => {
    const m = ansichtZuModell(ansicht(), kopf, t);
    expect(m.aufEinenBlick[0]).toEqual({ bezeichnung: "Verkehrswert", wert: { w: "2600000", typ: "betrag", stellen: 0 }, zusatz: "2 Häuser" });
    expect(m.aufEinenBlick[1].wert).toEqual({ w: "0.532", typ: "prozent", stellen: 1 });
    expect(m.quellen).toEqual(["Verkehrswert: Gutachten · 15.03.2025"]);
  });

  it("je Tabelle ein nummerierter Abschnitt mit eigenen Spalten, leere Spalten fallen weg", () => {
    const m = ansichtZuModell(ansicht(), kopf, t);
    expect(m.spalten).toEqual([]);
    expect(m.abschnitte.map((a) => `${a.nr} ${a.titel}`)).toEqual(["1 Häuser", "2 Kredite · Reuttner GmbH"]);
    const a = m.abschnitte[0];
    expect(a.bezeichnung).toBe("Haus");
    expect(a.spalten!.map((s) => [s.titel, s.typ, s.stellen])).toEqual([
      ["Fläche", "flaeche", 0],
      ["Miete – Monat", "betrag", 2],
      ["Miete – Jahr", "betrag", 2],
      ["LTV", "prozent", 1],
      ["Gutachten vom", "datum", 0],
    ]);
  });

  it("Detailzeilen: Zahlen, „unbekannt“ als null, Text in Zahlenspalten als fester Text", () => {
    const [h1, h2] = ansichtZuModell(ansicht(), kopf, t).abschnitte[0].zeilen;
    expect(h1).toMatchObject({ nr: "1.1", art: "detail", bezeichnung: "Hauptstr. 12 · Ulm" });
    expect(h1.werte!.s2).toEqual({ w: "6426.00", typ: "betrag", stellen: 2 });
    expect(h1.werte!.s5).toEqual({ w: "2025-03-15", typ: "datum" });
    expect(h2.werte!.s2).toEqual({ w: null });
    expect(h2.werte!.s4).toEqual({ w: null, text: "–" });
  });

  it("Fußzeile wird Zwischensumme, als SUMME nur wenn sie genau stimmt", () => {
    const m = ansichtZuModell(ansicht(), kopf, t);
    const s = m.abschnitte[0].zeilen[2];
    expect(s).toMatchObject({ art: "zwischensumme", bezeichnung: "= Summe" });
    expect(s.werte!.s1.formel).toEqual({ art: "summe", teile: ["1.1", "1.2"] });
    expect(s.werte!.s2.formel).toEqual({ art: "summe", teile: ["1.1", "1.2"] });
    expect(s.herleitung).toContain("Summe 1.1 bis 1.2");
    expect(s.herleitung).toContain("unvollständig");
    expect(pruefeFormeln(m)).toEqual([]);
  });

  it("Quellen der Zellen und Zusatzzeilen landen in der Herleitung; ohne Fußzeile eine Anzahl", () => {
    const zeilen = ansichtZuModell(ansicht(), kopf, t).abschnitte[1].zeilen;
    expect(zeilen[0].herleitung).toBe("Restschuld: Stand 31.10.2026 · Kontoauszug · 31.10.2026");
    expect(zeilen[1]).toEqual({ art: "text", bezeichnung: "= 1 Einträge" });
  });

  it("Lücken als roter Hinweis, nur vorkommende Abkürzungen im Fuß", () => {
    const m = ansichtZuModell(ansicht(), kopf, t);
    expect(m.hinweise[0]).toEqual({ text: expect.stringContaining("2 Werte in „1 Häuser“"), luecke: true });
    expect(m.abkuerzungen).toEqual([{ kurz: "LTV", lang: "Loan to Value" }]);
  });

  it("gleiche Spalten in allen Tabellen: ein gemeinsamer Spaltenkopf", () => {
    const a = ansicht();
    a.tabellen[1] = { ...a.tabellen[0], ueberschrift: "Weitere" };
    const m = ansichtZuModell(a, kopf, t);
    expect(m.spalten).toHaveLength(5);
    expect(m.kopf.bezeichnung).toBe("Haus");
    expect(m.abschnitte.every((x) => !x.spalten)).toBe(true);
  });
});

describe("Ersatz-Export: Sonderfälle der Ansicht", () => {
  it("Zahl mit Zusatz in derselben Zeile und Aufklapp-Zeilen", () => {
    const a: GeleseneAnsicht = {
      seitenTitel: "Übersicht",
      kacheln: [],
      tabellen: [
        {
          ueberschrift: "Gesellschaften",
          gruppe: null,
          kopfZeilen: 1,
          raster: [
            [k("Name"), k("NOI")],
            [z("CR Ahornhof"), z("172.280 € unvollständig")],
            [z("Konto 11/2026: Stand 5.000 € − Mindestbestand 2.000 €"), z("")],
          ],
          fuss: [false, false, false],
          breit: [false, false, true],
        },
      ],
    };
    const [zeile, anzahl] = ansichtZuModell(a, kopf, t).abschnitte[0].zeilen;
    expect(zeile.werte!.s1).toEqual({ w: "172280", typ: "betrag", stellen: 0 });
    expect(zeile.herleitung).toBe("NOI: unvollständig · Konto 11/2026: Stand 5.000 € − Mindestbestand 2.000 €");
    expect(anzahl.bezeichnung).toBe("= 1 Einträge");
  });
});
