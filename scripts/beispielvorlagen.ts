/**
 * Schreibt fiktive Beispielvorlagen für eigene Berichte nach testdaten/vorlagen/ (nicht im Seed
 * verwendet): eine Excel-Vorlage für den Bankbericht, eine Word-Vorlage für die
 * Jahresabschluss-Vorbereitung (Investorenbrief) und eine PDF-Vorlage für Prüfungsunterlagen.
 * Alle Namen, Banken und Zahlen sind erfunden; die Zahlen stehen für einen „Vorjahresbericht“.
 *
 * Start: `npm run testdaten:vorlagen`
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { demoPdf } from "../prisma/testdaten/demo-pdf";
import { zipPuffer } from "../src/lib/zip";

const ZIEL = path.join(process.cwd(), "testdaten", "vorlagen");
const DATUM = new Date("2026-11-30T09:00:00Z");

async function excel(): Promise<Uint8Array> {
  const mappe = new ExcelJS.Workbook();
  mappe.created = DATUM;
  mappe.modified = DATUM;
  const b = mappe.addWorksheet("Bankreporting");
  b.getColumn(1).width = 46;
  b.getColumn(2).width = 20;
  b.getColumn(3).width = 40;
  const titel = b.addRow(["Jährliches Bankreporting (DEMO-Vorlage, Musterbank AG)"]);
  titel.font = { bold: true, size: 14 };
  b.addRow(["Alle Angaben sind frei erfunden. Stand Vorjahresbericht: 31.12.2025"]);
  b.addRow([]);
  const abschnitt = (name: string) => (b.addRow([name]).font = { bold: true, color: { argb: "FF1E3A8A" } });
  const zeile = (label: string, wert: number | string, format?: string, bemerkung = "") => {
    const r = b.addRow([label, wert, bemerkung]);
    if (format) r.getCell(2).numFmt = format;
  };
  const euro = '#,##0.00 "€"';
  abschnitt("Objekt und Vermietung");
  zeile("Verkehrswert", 18_400_000, euro, "laut Gutachten");
  zeile("Ist-JNKM", 1_012_500, euro, "Jahresnettokaltmiete");
  zeile("Leerstandsquote (Fläche)", 0.042, "0.00%");
  zeile("Anzahl Mitarbeiter vor Ort", 2, "0", "wird von uns nicht geführt");
  b.addRow([]);
  abschnitt("Finanzierung");
  zeile("Restschuld", 11_250_000, euro, "laut Saldenbestätigung");
  zeile("Kapitaldienst", 742_300, euro, "Zins und Tilgung, 12 Monate");
  b.addRow([]);
  abschnitt("Kennzahlen");
  zeile("LTV", 0.6114, "0.00%");
  zeile("DSCR", 1.36, "0.00");
  zeile("Debt Yield", 0.09, "0.00%");
  zeile("Rating der Bank", "BB+", undefined, "vergibt die Bank");
  return new Uint8Array(await mappe.xlsx.writeBuffer());
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const p = (text: string, stil?: string) => `<w:p>${stil ? `<w:pPr><w:pStyle w:val="${stil}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
const tabelle = (zeilen: string[][]) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="Tabellenraster"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr>${zeilen.map((z) => `<w:tr>${z.map((c) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${p(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;

async function word(): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const dokument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[
    p("Investorenbrief zum Geschäftsjahr 2025 (DEMO-Vorlage)", "Titel"),
    p("Alle Namen und Zahlen sind frei erfunden."),
    p("Geschäftsverlauf", "berschrift1"),
    p(
      "Sehr geehrte Gesellschafterinnen und Gesellschafter, das Geschäftsjahr 2025 verlief für die Muster Grundbesitz GmbH & Co. KG insgesamt planmäßig. Die Vermietung blieb stabil, größere Mietausfälle waren nicht zu verzeichnen. Wir berichten Ihnen im Folgenden über Ertragslage, Finanzierung und die wesentlichen Kennzahlen.",
    ),
    p("Ertragslage", "berschrift1"),
    tabelle([
      ["Position", "2025"],
      ["Umsatzerlöse", "1.012.500,00 €"],
      ["Zinsaufwendungen", "318.200,00 €"],
      ["EBITDA", "742.000,00 €"],
      ["Anzahl Beschäftigte", "3"],
    ]),
    p("Finanzierung", "berschrift1"),
    p(
      "Die Finanzierung der Gesellschaft ist langfristig gesichert. Die Darlehen wurden im Berichtsjahr planmäßig bedient; Sondertilgungen erfolgten nicht. Die Zinsbindungen laufen überwiegend bis nach 2029, sodass kurzfristig kein Anschlussfinanzierungsbedarf besteht.",
    ),
    tabelle([
      ["Position", "31.12.2025"],
      ["Verbindlichkeiten gegenüber Kreditinstituten", "11.250.000,00 €"],
      ["Liquide Mittel", "412.800,00 €"],
      ["Eigenkapitalquote", "31,50 %"],
    ]),
    p("Ausblick", "berschrift1"),
    p("Für das kommende Jahr erwarten wir bei unveränderter Vermietung ein Ergebnis auf dem Niveau des Berichtsjahres. Über wesentliche Abweichungen werden wir Sie zeitnah informieren."),
  ].join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  // Formatvorlagen mit deutscher Kennung (wie Word sie in deutschen Dateien schreibt) und eigener Hausfarbe
  const stile = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/><w:sz w:val="22"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/><w:basedOn w:val="Standard"/><w:rPr><w:b/><w:color w:val="14532D"/><w:sz w:val="44"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="14532D"/><w:sz w:val="30"/></w:rPr></w:style><w:style w:type="table" w:styleId="Tabellenraster"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="14532D"/><w:left w:val="single" w:sz="4" w:space="0" w:color="14532D"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="14532D"/><w:right w:val="single" w:sz="4" w:space="0" w:color="14532D"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="14532D"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="14532D"/></w:tblBorders></w:tblPr></w:style></w:styles>`;
  const typen = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const dokRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const eintrag = (pfad: string, text: string) => ({ pfad, datum: DATUM, komprimieren: true, inhalt: async () => enc.encode(text) });
  return zipPuffer([eintrag("[Content_Types].xml", typen), eintrag("_rels/.rels", rels), eintrag("word/document.xml", dokument), eintrag("word/_rels/document.xml.rels", dokRels), eintrag("word/styles.xml", stile)]);
}

async function pdf(): Promise<Uint8Array> {
  const { bytes } = await demoPdf("Prüfungsunterlagen: Übersicht für den Abschlussprüfer (Vorlage)", [
    "Übersicht für den Abschlussprüfer, Geschäftsjahr 2025",
    "Muster Grundbesitz GmbH & Co. KG (erfunden)",
    "",
    "Mieten und Forderungen",
    "Soll-Miete im Geschäftsjahr          1.020.000,00 €",
    "Ist-Miete im Geschäftsjahr           1.012.500,00 €",
    "Mietrückstände zum Stichtag             18.400,00 €",
    "Kautionen                               96.000,00 €",
    "",
    "Bankabstimmung",
    "Verbindlichkeiten gegenüber Kreditinstituten laut Abschluss   11.250.000,00 €",
    "Liquide Mittel laut Abschluss            412.800,00 €",
    "Offene Posten Lieferanten                 27.300,00 €",
  ]);
  return bytes;
}

async function main() {
  await mkdir(ZIEL, { recursive: true });
  await writeFile(path.join(ZIEL, "bankbericht-musterbank.xlsx"), await excel());
  await writeFile(path.join(ZIEL, "investorenbrief-jahresabschluss.docx"), await word());
  await writeFile(path.join(ZIEL, "pruefungsunterlagen-uebersicht.pdf"), await pdf());
  console.log(`Beispielvorlagen geschrieben nach ${ZIEL}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
