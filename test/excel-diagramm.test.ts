import ExcelJS from "exceljs";
import JSZip from "jszip";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SaxesParser } from "saxes";
import { describe, expect, it } from "vitest";
import { diagrammXml, type DiagrammTeil } from "@/lib/excel/diagramm";
import { klassischXlsx, wasserfall } from "@/lib/excel/klassisch";
import type { ExportModell } from "@/lib/export/modell";
import { beispielKredite } from "./hilfen/beispiel-export";
import { hatLibreOffice } from "./hilfen/libreoffice";

/** Wirft bei nicht wohlgeformtem XML. */
function wohlgeformt(text: string) {
  const p = new SaxesParser({ xmlns: true });
  p.on("error", (e) => {
    throw e;
  });
  p.write(text).close();
}

// 1×1-PNG (weiß)
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";

function mitDiagrammen(): ExportModell {
  const m = beispielKredite();
  m.fuss = { ...m.fuss, diagrammdaten: "Diagrammdaten", basis: "Basis", veraenderung: "Veränderung", luecke: "Leere Zelle = unbekannt" };
  m.diagramme = [
    {
      titel: "Restschuld je Jahr",
      einheit: "€",
      art: "saeulen",
      x: ["2024", "2025", "2026"],
      reihen: [
        { name: "belegt", werte: ["1500000", null, "1382650"] },
        { name: "Plan", werte: ["1500000", "1440000", "1380000"], gestrichelt: true, art: "linie" },
      ],
    },
    { titel: "Vom Kaufpreis zum Eigenkapital", einheit: "€", art: "wasserfall", x: ["Kaufpreis", "Darlehen", "Eigenkapital"], reihen: [{ name: "Schritt", werte: ["2600000", "-1382650", "1217350"] }], summen: [0, 2] },
  ];
  return m;
}

async function zipVon(m: ExportModell) {
  return JSZip.loadAsync(await klassischXlsx(m, m.blatt));
}

/** Zeile des Spaltenkopfs: nach Kopf (4), Auf einen Blick (4 + 2) und je Diagramm 18 Zeilen. */
const kopfZeile = (diagramme: number) => 11 + diagramme * 18;

describe("Wasserfall", () => {
  it("Basis unsichtbar, Höhe |Δ|, Summen auf 0, nach Lücke unbekannt bis zur nächsten Summe", () => {
    expect(wasserfall(["100", "-30", "20", "90"], [0, 3])).toEqual({ basis: ["0", "70", "70", "0"], hoehe: ["100", "30", "20", "90"] });
    expect(wasserfall(["100", null, "20", "90"], [0, 3])).toEqual({ basis: ["0", null, null, "0"], hoehe: ["100", null, null, "90"] });
  });
});

describe("Diagramm-XML", () => {
  const teil: DiagrammTeil = {
    titel: "Restschuld je Jahr in €",
    richtung: "col",
    gestapelt: false,
    kategorien: "'Kredite'!$B$40:$B$42",
    reihen: [
      { name: "belegt", werte: "'Kredite'!$C$40:$C$42", farbe: "1D3A6A", art: "saeulen" },
      { name: "Plan", nameRef: "'Kredite'!$D$39", werte: "'Kredite'!$D$40:$D$42", farbe: "418AD1", art: "linie", gestrichelt: true },
    ],
    achsenFormat: "#,##0",
    anker: { spalte: 1, zeile: 10, breite: 5760000, hoehe: 2880000 },
  };

  it("ist wohlgeformt: Säulen plus gestrichelte Linie, Lücken, Legende unten, keine runden Ecken, kein 3D", () => {
    const x = diagrammXml(teil);
    wohlgeformt(x);
    expect(x).toContain('<c:barDir val="col"/>');
    expect(x).toContain("<c:lineChart>");
    expect(x).toContain('<a:prstDash val="dash"/>');
    expect(x).toContain('<c:dispBlanksAs val="gap"/>');
    expect(x).toContain('<c:roundedCorners val="0"/>');
    expect(x).toContain('<c:legendPos val="b"/>');
    expect(x).toContain('formatCode="#,##0"');
    expect(x).toContain("<a:t>Restschuld je Jahr in €</a:t>");
    expect(x).toContain('<a:latin typeface="Arial"/>');
    expect(x).not.toMatch(/view3D|bar3D|line3D/);
    expect(x).toContain("<c:f>'Kredite'!$D$39</c:f>");
  });

  it("Balken waagerecht", () => {
    expect(diagrammXml({ ...teil, richtung: "bar" })).toContain('<c:barDir val="bar"/>');
  });
});

describe("Diagramme in der Excel-Datei", () => {
  it("Teile, Verweise und Content-Types stimmen", async () => {
    const zip = await zipVon(mitDiagrammen());
    const dateien = Object.keys(zip.files);
    expect(dateien).toEqual(expect.arrayContaining(["xl/charts/chart1.xml", "xl/charts/chart2.xml", "xl/drawings/drawing1.xml", "xl/drawings/_rels/drawing1.xml.rels", "xl/worksheets/_rels/sheet1.xml.rels"]));
    for (const d of dateien.filter((f) => f.endsWith(".xml") || f.endsWith(".rels"))) wohlgeformt(await zip.file(d)!.async("string"));
    const blatt = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    const rid = /<drawing r:id="(rId\d+)"\/>/.exec(blatt)![1];
    const blattRels = await zip.file("xl/worksheets/_rels/sheet1.xml.rels")!.async("string");
    expect(blattRels).toMatch(new RegExp(`Id="${rid}"[^>]*Target="../drawings/drawing1.xml"`));
    expect(blatt.indexOf("<drawing ")).toBeGreaterThan(blatt.indexOf("<headerFooter"));
    const zeichnung = await zip.file("xl/drawings/drawing1.xml")!.async("string");
    expect(zeichnung.match(/<xdr:oneCellAnchor>/g)).toHaveLength(2);
    expect(zeichnung).toContain('<xdr:ext cx="5760000" cy="2880000"/>');
    const zRels = await zip.file("xl/drawings/_rels/drawing1.xml.rels")!.async("string");
    expect(zRels).toContain('Target="../charts/chart1.xml"');
    expect(zRels).toContain('Target="../charts/chart2.xml"');
    const ct = await zip.file("[Content_Types].xml")!.async("string");
    expect(ct).toContain('PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"');
    expect(ct).toContain('PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"');
    const wf = await zip.file("xl/charts/chart2.xml")!.async("string");
    expect(wf).toContain('<c:grouping val="stacked"/>');
    expect(wf).toContain("<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:invertIfNegative");
  });

  it("Diagrammdaten stehen im Blatt, unbekannt als leere Zelle; das Diagramm verweist auf diese Zellen", async () => {
    const puffer = await klassischXlsx(mitDiagrammen(), "Kredite");
    const mappe = new ExcelJS.Workbook();
    await mappe.xlsx.load(puffer);
    const b = mappe.worksheets[0];
    let titel = 0;
    b.eachRow((r, n) => {
      if (String(r.getCell(2).value).startsWith("Diagrammdaten: Restschuld je Jahr in €")) titel = n;
    });
    expect(titel).toBeGreaterThan(0);
    expect(b.getCell(titel + 1, 3).value).toBe("belegt");
    expect(b.getCell(titel + 2, 2).value).toBe("2024");
    expect(b.getCell(titel + 2, 3).value).toBe(1500000);
    expect(b.getCell(titel + 3, 3).value).toBeNull();
    expect(b.getCell(titel + 5, 2).value).toBe("Leere Zelle = unbekannt");
    const chart = await (await JSZip.loadAsync(puffer)).file("xl/charts/chart1.xml")!.async("string");
    expect(chart).toContain(`<c:f>'Kredite'!$B$${titel + 2}:$B$${titel + 4}</c:f>`);
    expect(chart).toContain(`<c:f>'Kredite'!$C$${titel + 2}:$C$${titel + 4}</c:f>`);
    // Diagramme stehen unter „Auf einen Blick“, der Spaltenkopf darunter
    expect(b.getCell(kopfZeile(2), 1).value).toBe("Nr.");
  });

  it("Zeitreihe ohne Lücken verweist direkt auf die Tabelle", async () => {
    const m = beispielKredite();
    m.diagramme = [{ titel: "Zinsen und Tilgung", einheit: "€", art: "linie", x: [], reihen: [], bezug: { zeilen: ["1.1", "1.2"], spalten: ["zinsen", "tilgung"] } }];
    const zip = await zipVon(m);
    const chart = await zip.file("xl/charts/chart1.xml")!.async("string");
    expect(chart).toContain(`<c:f>'Kredite'!$J$${kopfZeile(1)}:$K$${kopfZeile(1)}</c:f>`);
    expect(chart).toContain(`<c:f>'Kredite'!$J$${kopfZeile(1) + 3}:$K$${kopfZeile(1) + 3}</c:f>`);
    const blatt = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(blatt).not.toContain("Diagrammdaten");
  });

  it("Bild (Ersatz-Export) und natives Diagramm teilen sich eine Zeichnung", async () => {
    const m = mitDiagrammen();
    m.diagramme.unshift({ titel: "Mietverlauf", einheit: "", art: "linie", x: [], reihen: [], bild: { png: PNG, breite: 600, hoehe: 300 } });
    const zip = await zipVon(m);
    expect(Object.keys(zip.files).filter((f) => /^xl\/drawings\/drawing\d+\.xml$/.test(f))).toHaveLength(1);
    const zeichnung = await zip.file("xl/drawings/drawing1.xml")!.async("string");
    expect(zeichnung).toContain("<xdr:pic>");
    expect(zeichnung.match(/<c:chart /g)).toHaveLength(2);
    wohlgeformt(zeichnung);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice liest die Diagramme (bleiben beim Speichern erhalten)", { timeout: 120000 }, async () => {
    const ordner = mkdtempSync(join(tmpdir(), "lo-dia-"));
    writeFileSync(join(ordner, "ein.xlsx"), Buffer.from(await klassischXlsx(mitDiagrammen(), "Kredite")));
    execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${ordner}/profil`, "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", join(ordner, "aus"), join(ordner, "ein.xlsx")], { stdio: "ignore", timeout: 120000 });
    const aus = await JSZip.loadAsync(readFileSync(join(ordner, "aus", "ein.xlsx")));
    const charts = Object.keys(aus.files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f));
    expect(charts).toHaveLength(2);
    expect(await aus.file(charts[0])!.async("string")).toMatch(/barChart|lineChart/);
  });
});
