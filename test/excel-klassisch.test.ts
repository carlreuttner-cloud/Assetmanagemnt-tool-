import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { klassischXlsx, spaltenBuchstabe } from "@/lib/excel/klassisch";
import type { ExportModell } from "@/lib/export/modell";
import { beispielKredite } from "./hilfen/beispiel-export";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

async function lade(m: ExportModell) {
  const mappe = new ExcelJS.Workbook();
  await mappe.xlsx.load(await klassischXlsx(m, m.blatt));
  return mappe;
}
const zeileMit = (blatt: ExcelJS.Worksheet, text: string) => {
  let gefunden = 0;
  blatt.eachRow((r, n) => {
    if (!gefunden && r.getCell(1).value === text) gefunden = n;
    if (!gefunden && r.getCell(2).value === text) gefunden = n;
  });
  return gefunden;
};

describe("Excel im Layout „Klassisch“", () => {
  it("ein Blatt mit Kopf in drei Zeilen und Linie in Akzentfarbe", async () => {
    const mappe = await lade(beispielKredite());
    expect(mappe.worksheets).toHaveLength(1);
    const b = mappe.worksheets[0];
    expect(b.name).toBe("Kredite");
    expect(b.getCell("A1").value).toBe("Kreditübersicht in €");
    expect(b.getCell("A1").font).toMatchObject({ name: "Arial", size: 16, bold: true, color: { argb: "FF1D3A6A" } });
    expect(b.getCell("A2").font).toMatchObject({ size: 11, bold: true });
    expect(b.getCell("A3").font).toMatchObject({ size: 10, color: { argb: "FF64748B" } });
    expect(b.getCell("M3").border.bottom).toMatchObject({ style: "medium" });
  });

  it("Spaltenkopf weiß auf Akzent, Zahlenköpfe rechtsbündig, fixiert und beim Drucken wiederholt", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const k = zeileMit(b, "Nr.");
    expect(k).toBe(11);
    expect(b.getRow(k).height).toBe(30);
    expect(b.getCell(k, 2).value).toBe("Kredit");
    expect(b.getCell(k, 13).value).toBe("Quelle · Stichtag · Herleitung");
    expect(b.getCell(k, 3).fill).toMatchObject({ fgColor: { argb: "FF1D3A6A" } });
    expect(b.getCell(k, 3).font).toMatchObject({ bold: true, color: { argb: "FFFFFFFF" } });
    expect(b.getCell(k, 3).alignment).toMatchObject({ horizontal: "left", wrapText: true });
    expect(b.getCell(k, 5).alignment).toMatchObject({ horizontal: "right" });
    expect(b.views[0]).toMatchObject({ state: "frozen", xSplit: 2, ySplit: 11, showGridLines: false });
    expect(b.pageSetup.printTitlesRow).toBe("11:11");
    expect(b.pageSetup).toMatchObject({ orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 });
    expect(b.headerFooter.oddFooter).toContain("&A");
    expect(b.headerFooter.oddFooter).toContain("Seite &P von &N");
  });

  it("Abschnitt-Band, Detailzeilen mit echten Zahlen und Formaten", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const band = zeileMit(b, "Reuttner Wohnbau GmbH & Co. KG");
    expect(b.getCell(band, 1).value).toBe("1");
    expect(b.getCell(band, 13).fill).toMatchObject({ fgColor: { argb: "FFEEF2F8" } });
    expect(b.getCell(band, 2).font).toMatchObject({ size: 11, bold: true, color: { argb: "FF1D3A6A" } });
    const r = band + 1;
    expect(b.getCell(r, 1).value).toBe("1.1");
    expect(b.getCell(r, 1).font.color?.argb).toBe("FF64748B");
    expect(b.getCell(r, 2).alignment).toMatchObject({ indent: 1 });
    expect(b.getCell(r, 5).value).toBe(0.031);
    expect(b.getCell(r, 5).numFmt).toBe("0.00%");
    expect(b.getCell(r, 6).value).toEqual(new Date("2031-06-30T00:00:00Z"));
    expect(b.getCell(r, 6).numFmt).toBe("dd.mm.yyyy");
    expect(b.getCell(r, 7).value).toBe(900000);
    expect(b.getCell(r, 7).numFmt).toBe('#,##0 "€";(#,##0 "€");"–"');
    expect(b.getCell(r, 7).alignment).toMatchObject({ horizontal: "right" });
    // Kapitaldienst = Zinsen + Tilgung in derselben Zeile
    expect(b.getCell(r, 12).value).toEqual({ formula: `SUM(J${r},K${r})`, result: 42564 });
    expect(b.getCell(r, 13).value).toBe("Kontoauszug 31.10.2026");
    expect(b.getCell(r, 13).font).toMatchObject({ size: 9 });
  });

  it("„unbekannt“ als roter kursiver Text, nie 0, plus bedingte Formatierung für das ganze Blatt", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const r = zeileMit(b, "2.2");
    expect(b.getCell(r, 8).value).toBe("unbekannt");
    expect(b.getCell(r, 8).font).toMatchObject({ italic: true, color: { argb: "FFB91C1C" } });
    expect(b.getCell(r, 6).value).toBe("–");
    expect(b.getCell(r, 11).value).toBe(0);
    const cf = (b as unknown as { conditionalFormattings: Array<{ ref: string; rules: unknown[] }> }).conditionalFormattings[0];
    expect(cf.ref).toMatch(/^C1:M\d+$/);
    expect(cf.rules[0]).toMatchObject({ type: "cellIs", operator: "equal", formulae: ['"unbekannt"'] });
  });

  it("Zwischensummen als SUMME mit Linie darüber, Ergebnis mit Doppellinie", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const s1 = zeileMit(b, "= Summe Reuttner Wohnbau");
    expect(b.getCell(s1, 1).value).toBeNull();
    expect(b.getCell(s1, 2).font).toMatchObject({ bold: true });
    expect(b.getCell(s1, 7).value).toEqual({ formula: `SUM(G${s1 - 2}:G${s1 - 1})`, result: 1050000 });
    expect(b.getCell(s1, 7).border.top).toMatchObject({ style: "thin" });
    const g = zeileMit(b, "= Gesamt alle Gesellschaften (unvollständig)");
    const s2 = zeileMit(b, "= Summe Lindenweg Projekt (unvollständig)");
    expect(b.getCell(g, 8).value).toEqual({ formula: `SUM(H${s1},H${s2})`, result: 1382650 });
    expect(b.getCell(g, 2).font).toMatchObject({ size: 11, bold: true });
    expect(b.getCell(g, 13).border).toMatchObject({ top: { style: "thin" }, bottom: { style: "double" } });
  });

  it("Kennzahlen als Formeln mit „unbekannt“-Schutz, Wert neben der Bezeichnung, Herleitung daneben", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const k1 = zeileMit(b, "3.1");
    const k2 = zeileMit(b, "3.2");
    const ltv = zeileMit(b, "3.3");
    const g = zeileMit(b, "= Gesamt alle Gesellschaften (unvollständig)");
    expect(b.getCell(k1, 3).value).toEqual({ formula: `H${g}`, result: 1382650 });
    expect(b.getCell(ltv, 3).value).toEqual({ formula: `IF(AND(ISNUMBER(C${k1}),ISNUMBER(C${k2})),IF(C${k2}=0,"unbekannt",C${k1}/C${k2}),"unbekannt")`, result: 0.5318 });
    expect(b.getCell(ltv, 3).numFmt).toBe("0.0%");
    expect(b.getCell(ltv, 2).font).toMatchObject({ bold: true });
    expect(b.getCell(ltv, 3).border.top).toMatchObject({ style: "thin" });
    expect(b.getCell(ltv, 4).value).toBe("= 3.1 ÷ 3.2");
    const zins = zeileMit(b, "3.7");
    const formel = (b.getCell(zins, 3).value as { formula: string }).formula;
    // vier Kredite in einer Spalte (Summenzeilen dazwischen ohne Zinssatz): SUMPRODUCT über die Spalten
    const von = zeileMit(b, "1.1");
    const bis = zeileMit(b, "2.2");
    expect(formel).toBe(`IF(SUMPRODUCT(--ISNUMBER(E${von}:E${bis}),H${von}:H${bis})=0,"unbekannt",SUMPRODUCT(E${von}:E${bis},H${von}:H${bis})/SUMPRODUCT(--ISNUMBER(E${von}:E${bis}),H${von}:H${bis}))`);
  });

  it("gewichteter Schnitt mit wenigen Zeilen: Einzelglieder mit „unbekannt“-Schutz", async () => {
    const m = beispielKredite();
    const z = m.abschnitte[2].zeilen[6].wert!;
    z.formel = { art: "gewichtet", werte: ["1.1@zins", "1.2@zins"], gewichte: ["1.1@rest", "1.2@rest"] };
    z.w = "0.028";
    const b = (await lade(m)).worksheets[0];
    const formel = (b.getCell(zeileMit(b, "3.7"), 3).value as { formula: string }).formula;
    expect(formel).toContain(`IF(AND(ISNUMBER(E${zeileMit(b, "1.2")}),ISNUMBER(H${zeileMit(b, "1.2")})),E`);
  });

  it("„Auf einen Blick“ verweist auf die Zellen unten", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    expect(b.getCell("A5").value).toBe("Auf einen Blick");
    expect(b.getCell("B6").value).toBe("Restschuld belegt");
    expect(b.getCell("C6").value).toEqual({ formula: `C${zeileMit(b, "3.1")}`, result: 1382650 });
    expect(b.getCell("C6").font).toMatchObject({ bold: true });
    expect(b.getCell("D6").font).toMatchObject({ italic: true });
    expect(b.getCell("C7").numFmt).toBe("0.0%");
  });

  it("Fuß mit roten Lücken-Hinweisen, Abkürzungen und Quellen in Arial 9", async () => {
    const b = (await lade(beispielKredite())).worksheets[0];
    const h = zeileMit(b, "Hinweise");
    expect(b.getCell(h, 1).font).toMatchObject({ size: 9, bold: true });
    expect(b.getCell(h + 1, 2).font).toMatchObject({ size: 9, color: { argb: "FFB91C1C" } });
    expect(b.getCell(h + 2, 2).font.color?.argb).toBe("FF64748B");
    expect(b.getCell(zeileMit(b, "Abkürzungen") + 1, 2).value).toBe("LTV = Loan to Value: Restschuld ÷ Verkehrswert");
    expect(zeileMit(b, "Quellen")).toBeGreaterThan(h);
  });

  it("Formel auf Weggelassenes wird zum festen App-Wert; Hochformat bei wenigen Spalten", async () => {
    const m = beispielKredite();
    m.spalten = m.spalten.filter((s) => ["zinsen", "kd"].includes(s.id));
    const b = (await lade(m)).worksheets[0];
    const r = zeileMit(b, "1.1");
    expect(b.getCell(r, 4).value).toBe(42564);
    expect(b.pageSetup.orientation).toBe("portrait");
  });

  it("Abschnitte mit eigenen Spalten bekommen eigene Spaltenköpfe", async () => {
    const m = beispielKredite();
    m.abschnitte[1].spalten = [{ id: "rest", titel: "Restschuld", typ: "betrag" }];
    m.abschnitte[1].bezeichnung = "Darlehen";
    const b = (await lade(m)).worksheets[0];
    const band = zeileMit(b, "Lindenweg Projekt GbR");
    expect(b.getCell(band + 1, 2).value).toBe("Darlehen");
    expect(b.getCell(band + 1, 3).value).toBe("Restschuld");
    expect(b.getCell(band + 2, 3).value).toBe(452250);
  });

  it("Spaltenbuchstaben", () => {
    expect([1, 26, 27, 52, 703].map(spaltenBuchstabe)).toEqual(["A", "Z", "AA", "AZ", "AAA"]);
  });
});

describe("Formeln in LibreOffice neu gerechnet", () => {
  it.skipIf(!hatLibreOffice())("ergeben dieselben Werte wie die App", { timeout: 120000 }, async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(beispielKredite(), "Kredite"));
    expect(ergebnis.length).toBeGreaterThan(20);
    // App-Werte sind wie angezeigt gerundet: Toleranz = halbe letzte Stelle (Beträge 0,5 €, Faktor/Anteile 0,005)
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), e.zelle).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});
