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

export type DiagrammReihe = {
  /** Name als Text oder Zellverweis ('Blatt'!$B$40) */
  name: string;
  nameRef?: string;
  /** Zellbereich der Werte ('Blatt'!$C$41:$C$50) */
  werte: string;
  /** Farbe ohne # („1D3A6A“) */
  farbe: string;
  art: "linie" | "saeulen";
  gestrichelt?: boolean;
  /** Unsichtbar (Basis des Wasserfalls) */
  unsichtbar?: boolean;
};

export type DiagrammTeil = {
  titel: string;
  /** Säulen senkrecht (col) oder Balken waagerecht (bar) */
  richtung: "col" | "bar";
  gestapelt: boolean;
  /** Zellbereich der Kategorien (x-Achse) */
  kategorien: string;
  reihen: DiagrammReihe[];
  /** Zahlenformat der Werteachse */
  achsenFormat: string;
  /** Werteachse beginnt bei 0 (Säulen/Balken mit nur positiven Werten; Säulen nie abgeschnitten) */
  abNull?: boolean;
  /** Anker: linke obere Zelle (0-basiert) und Größe in EMU */
  anker: { spalte: number; zeile: number; breite: number; hoehe: number };
};

/** 1 cm in EMU (English Metric Units) */
export const EMU_CM = 360000;

const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const NS_PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYP_CHART = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";
const TYP_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
const CT_CHART = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const CT_DRAWING = "application/vnd.openxmlformats-officedocument.drawing+xml";

/** XML-Sonderzeichen maskieren. */
export const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const schrift = (groesse: number, fett = false, farbe = "334155") =>
  `<a:defRPr sz="${groesse * 100}" b="${fett ? 1 : 0}"><a:solidFill><a:srgbClr val="${farbe}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:defRPr>`;
const textEigenschaften = (groesse: number) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${schrift(groesse)}</a:pPr><a:endParaRPr lang="de-DE"/></a:p></c:txPr>`;
const linie = (farbe: string, breite = 9525) => `<a:ln w="${breite}"><a:solidFill><a:srgbClr val="${farbe}"/></a:solidFill></a:ln>`;

function reiheXml(r: DiagrammReihe, i: number, kategorien: string): string {
  const tx = r.nameRef
    ? `<c:tx><c:strRef><c:f>${xml(r.nameRef)}</c:f></c:strRef></c:tx>`
    : `<c:tx><c:v>${xml(r.name)}</c:v></c:tx>`;
  const strich = r.gestrichelt ? `<a:prstDash val="dash"/>` : "";
  const spPr =
    r.art === "linie"
      ? `<c:spPr><a:ln w="22225" cap="rnd"><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill>${strich}<a:round/></a:ln></c:spPr>`
      : r.unsichtbar
        ? `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>`
        : `<c:spPr><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill>${r.gestrichelt ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill><a:prstDash val="dash"/></a:ln>` : "<a:ln><a:noFill/></a:ln>"}</c:spPr>`;
  const marker = r.art === "linie" ? `<c:marker><c:symbol val="none"/></c:marker>` : `<c:invertIfNegative val="0"/>`;
  const ende = r.art === "linie" ? `<c:smooth val="0"/>` : "";
  return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${spPr}${marker}<c:cat><c:strRef><c:f>${xml(kategorien)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${xml(r.werte)}</c:f></c:numRef></c:val>${ende}</c:ser>`;
}

/** chartN.xml für ein Diagramm. */
export function diagrammXml(d: DiagrammTeil): string {
  const KAT = 500001;
  const WERT = 500002;
  const saeulen = d.reihen.map((r, i) => ({ r, i })).filter((x) => x.r.art === "saeulen");
  const linien = d.reihen.map((r, i) => ({ r, i })).filter((x) => x.r.art === "linie");
  const achsen = `<c:axId val="${KAT}"/><c:axId val="${WERT}"/>`;
  const balken = saeulen.length
    ? `<c:barChart><c:barDir val="${d.richtung}"/><c:grouping val="${d.gestapelt ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${saeulen
        .map((x) => reiheXml(x.r, x.i, d.kategorien))
        .join("")}<c:gapWidth val="60"/>${d.gestapelt ? `<c:overlap val="100"/>` : ""}${achsen}</c:barChart>`
    : "";
  const linienXml = linien.length
    ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${linien.map((x) => reiheXml(x.r, x.i, d.kategorien)).join("")}<c:marker val="1"/>${achsen}</c:lineChart>`
    : "";
  const waagerecht = d.richtung === "bar" && saeulen.length > 0;
  const katAchse = `<c:catAx><c:axId val="${KAT}"/><c:scaling><c:orientation val="${waagerecht ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${waagerecht ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr>${linie("94A3B8")}</c:spPr>${textEigenschaften(8)}<c:crossAx val="${WERT}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const wertAchse = `<c:valAx><c:axId val="${WERT}"/><c:scaling><c:orientation val="minMax"/>${d.abNull ? '<c:min val="0"/>' : ""}</c:scaling><c:delete val="0"/><c:axPos val="${waagerecht ? "b" : "l"}"/><c:majorGridlines><c:spPr>${linie("E2E8F0")}</c:spPr></c:majorGridlines><c:numFmt formatCode="${xml(d.achsenFormat)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${textEigenschaften(8)}<c:crossAx val="${KAT}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  // Unsichtbare Reihen (Wasserfall-Basis) nicht in der Legende
  const versteckt = d.reihen.map((r, i) => (r.unsichtbar ? `<c:legendEntry><c:idx val="${i}"/><c:delete val="1"/></c:legendEntry>` : "")).join("");
  const titel = `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${schrift(11, true, "1D3A6A")}</a:pPr><a:r><a:rPr lang="de-DE" sz="1100" b="1"><a:solidFill><a:srgbClr val="1D3A6A"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${xml(d.titel)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">` +
    `<c:date1904 val="0"/><c:lang val="de-DE"/><c:roundedCorners val="0"/>` +
    `<c:chart>${titel}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${balken}${linienXml}${katAchse}${wertAchse}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>` +
    `<c:legend><c:legendPos val="b"/>${versteckt}<c:overlay val="0"/>${textEigenschaften(8)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>${textEigenschaften(9)}` +
    `</c:chartSpace>`
  );
}

/** Ein Anker (xdr:oneCellAnchor) mit Diagramm-Rahmen, der auf rId zeigt. */
export function ankerXml(d: DiagrammTeil, rId: string, id: number): string {
  return (
    `<xdr:oneCellAnchor><xdr:from><xdr:col>${d.anker.spalte}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${d.anker.zeile}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
    `<xdr:ext cx="${d.anker.breite}" cy="${d.anker.hoehe}"/>` +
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
