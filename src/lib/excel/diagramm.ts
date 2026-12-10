/**
 * Native Excel-Diagramme: exceljs kann keine Diagramme schreiben. Deshalb öffnet `fuegeDiagrammeEin` die
 * fertige Datei (writeBuffer) mit jszip und ergänzt die DrawingML-Teile: xl/charts/chartN.xml
 * (c:lineChart, c:barChart mit barDir col|bar, Wasserfall als gestapelte Säulen mit unsichtbarer Basis),
 * xl/drawings/drawingN.xml mit Anker, die .rels-Dateien von Blatt und Zeichnung und die Einträge in
 * [Content_Types].xml. Hat exceljs für das Blatt schon eine Zeichnung (Bilder), werden die Diagramme
 * dort eingehängt.
 *
 * Die Diagramme verweisen auf Zellen des Blatts, damit man sie in Excel weiterbearbeiten kann.
 * Aussehen: Titel mit Einheit, Arial, Legende unten, Achse mit Tausenderformat, ohne 3D und ohne
 * abgerundete Ecken, leere Zellen als Lücke (nie 0), Plan/Entwurf gestrichelt.
 */
import JSZip from "jszip";
import { NS_A, NS_C, NS_R, diagrammXml, xml, type DiagrammTeil } from "../drawingml";

export { EMU_CM, diagrammXml, xml, type DiagrammReihe, type DiagrammTeil } from "../drawingml";

const NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const NS_PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYP_CHART = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";
const TYP_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
const CT_CHART = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const CT_DRAWING = "application/vnd.openxmlformats-officedocument.drawing+xml";

/** Ein Anker (xdr:oneCellAnchor) mit Diagramm-Rahmen, der auf rId zeigt. */
export function ankerXml(d: DiagrammTeil, rId: string, id: number): string {
  return (
    `<xdr:oneCellAnchor><xdr:from><xdr:col>${d.anker!.spalte}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${d.anker!.zeile}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
    `<xdr:ext cx="${d.anker!.breite}" cy="${d.anker!.hoehe}"/>` +
    `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${xml(d.titel)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
    `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="${rId}"/></a:graphicData></a:graphic></xdr:graphicFrame>` +
    `<xdr:clientData/></xdr:oneCellAnchor>`
  );
}

const leereRels = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"></Relationships>`;

/** Nächste freie Relationship-ID in einer .rels-Datei. */
function naechsteRid(rels: string): string {
  const ids = [...rels.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1]));
  return `rId${Math.max(0, ...ids) + 1}`;
}
const relEinfuegen = (rels: string, id: string, typ: string, ziel: string) => rels.replace("</Relationships>", `<Relationship Id="${id}" Type="${typ}" Target="${ziel}"/></Relationships>`);
const overrideEinfuegen = (ct: string, teil: string, typ: string) => (ct.includes(`PartName="${teil}"`) ? ct : ct.replace("</Types>", `<Override PartName="${teil}" ContentType="${typ}"/></Types>`));

/** Freie Nummer für einen Teil (xl/charts/chart{n}.xml). */
function freieNummer(zip: JSZip, muster: (n: number) => string): number {
  let n = 1;
  while (zip.file(muster(n))) n++;
  return n;
}

/**
 * Hängt die Diagramme in das Blatt `blattNr` (1-basiert, Datei xl/worksheets/sheet{n}.xml) ein und
 * gibt die geänderte Datei zurück.
 */
export async function fuegeDiagrammeEin(datei: ArrayBuffer | Uint8Array, diagramme: DiagrammTeil[], blattNr = 1): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(datei);
  if (!diagramme.length) return zip.generateAsync({ type: "arraybuffer" });
  const blattPfad = `xl/worksheets/sheet${blattNr}.xml`;
  const blattRelsPfad = `xl/worksheets/_rels/sheet${blattNr}.xml.rels`;
  let blatt = await zip.file(blattPfad)!.async("string");
  let blattRels = (await zip.file(blattRelsPfad)?.async("string")) ?? leereRels();
  let ct = await zip.file("[Content_Types].xml")!.async("string");

  // Vorhandene Zeichnung (Bilder von exceljs) wiederverwenden
  let zeichnungPfad: string;
  let zeichnung: string;
  const vorhanden = /<drawing r:id="(rId\d+)"\s*\/>/.exec(blatt);
  if (vorhanden) {
    const ziel = new RegExp(`Id="${vorhanden[1]}"[^>]*Target="([^"]+)"`).exec(blattRels) ?? new RegExp(`Target="([^"]+)"[^>]*Id="${vorhanden[1]}"`).exec(blattRels);
    zeichnungPfad = `xl/drawings/${ziel![1].split("/").pop()}`;
    zeichnung = await zip.file(zeichnungPfad)!.async("string");
  } else {
    const n = freieNummer(zip, (i) => `xl/drawings/drawing${i}.xml`);
    zeichnungPfad = `xl/drawings/drawing${n}.xml`;
    zeichnung = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}"></xdr:wsDr>`;
    const rId = naechsteRid(blattRels);
    blattRels = relEinfuegen(blattRels, rId, TYP_DRAWING, `../drawings/drawing${n}.xml`);
    // <drawing> steht im Blatt vor <legacyDrawing> (Notizen), <tableParts> und <extLst>
    const tag = `<drawing r:id="${rId}"/>`;
    const vor = ["<legacyDrawing", "<legacyDrawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst", "</worksheet>"].map((t) => blatt.indexOf(t)).filter((i) => i >= 0);
    const stelle = Math.min(...vor);
    blatt = blatt.slice(0, stelle) + tag + blatt.slice(stelle);
    if (!blatt.includes('xmlns:r="')) blatt = blatt.replace("<worksheet ", `<worksheet xmlns:r="${NS_R}" `);
    ct = overrideEinfuegen(ct, `/${zeichnungPfad}`, CT_DRAWING);
  }
  const zeichnungName = zeichnungPfad.split("/").pop()!;
  const zeichnungRelsPfad = `xl/drawings/_rels/${zeichnungName}.rels`;
  let zeichnungRels = (await zip.file(zeichnungRelsPfad)?.async("string")) ?? leereRels();

  let naechsteId = Math.max(1, ...[...zeichnung.matchAll(/cNvPr id="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
  let anker = "";
  for (const d of diagramme) {
    const n = freieNummer(zip, (i) => `xl/charts/chart${i}.xml`);
    zip.file(`xl/charts/chart${n}.xml`, diagrammXml(d));
    ct = overrideEinfuegen(ct, `/xl/charts/chart${n}.xml`, CT_CHART);
    const rId = naechsteRid(zeichnungRels);
    zeichnungRels = relEinfuegen(zeichnungRels, rId, TYP_CHART, `../charts/chart${n}.xml`);
    anker += ankerXml(d, rId, naechsteId++);
  }
  zeichnung = zeichnung.replace("</xdr:wsDr>", `${anker}</xdr:wsDr>`);

  zip.file(blattPfad, blatt);
  zip.file(blattRelsPfad, blattRels);
  zip.file(zeichnungPfad, zeichnung);
  zip.file(zeichnungRelsPfad, zeichnungRels);
  zip.file("[Content_Types].xml", ct);
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
