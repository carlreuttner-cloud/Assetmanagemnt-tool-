/**
 * Gemeinsame DrawingML-Diagramme (c:chartSpace) für Excel-Exporte (src/lib/excel/diagramm.ts) und
 * Word-Berichte (src/lib/docx/diagramm.ts): Linie, Säulen, Balken, Wasserfall (gestapelte Säulen mit
 * unsichtbarer Basis) und Ring (nur Nutzungsmix). Titel mit Einheit, Arial, Legende unten, Achse mit
 * Tausenderformat, ohne 3D und ohne abgerundete Ecken, leere Werte als Lücke (nie 0), Plan/Entwurf
 * gestrichelt. Word braucht zusätzlich Zwischenspeicher der Werte (`cache`) und den Verweis auf die
 * eingebettete Arbeitsmappe (`extern`), damit man dort „Daten bearbeiten“ kann.
 */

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
  /** Farben je Punkt (Ring; bei Säulen z. B. aktuelles Jahr hervorgehoben) */
  punktFarben?: Array<string | null>;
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
  /** Anker: linke obere Zelle (0-basiert) und Größe in EMU (nur Excel) */
  anker?: { spalte: number; zeile: number; breite: number; hoehe: number };
  /** Ring statt Säulen/Linie (eine Reihe, Farben je Punkt; nur Nutzungsmix) */
  ring?: boolean;
  /** Zwischenspeicher für Word: Kategorien, Reihennamen und Werte (Dezimal-Text, null = Lücke) */
  cache?: { kategorien: string[]; namen: string[]; werte: Array<Array<string | null>> };
  /** Relation der eingebetteten Arbeitsmappe (Word, c:externalData) */
  extern?: string;
  /** Werte an Säulen bzw. Punkten beschriften (Zahlenformat) */
  werteZeigen?: { format: string };
  /** ohne Legende */
  ohneLegende?: boolean;
  /** ohne Titel (die Überschrift steht im Text darüber) */
  ohneTitel?: boolean;
};

/** 1 cm in EMU (English Metric Units) */
export const EMU_CM = 360000;

export const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
export const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
export const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** XML-Sonderzeichen maskieren. */
export const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const schrift = (groesse: number, fett = false, farbe = "334155") =>
  `<a:defRPr sz="${groesse * 100}" b="${fett ? 1 : 0}"><a:solidFill><a:srgbClr val="${farbe}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:defRPr>`;
const textEigenschaften = (groesse: number) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${schrift(groesse)}</a:pPr><a:endParaRPr lang="de-DE"/></a:p></c:txPr>`;
const linie = (farbe: string, breite = 9525) => `<a:ln w="${breite}"><a:solidFill><a:srgbClr val="${farbe}"/></a:solidFill></a:ln>`;

const strCache = (werte: string[]) => `<c:strCache><c:ptCount val="${werte.length}"/>${werte.map((w, i) => `<c:pt idx="${i}"><c:v>${xml(w)}</c:v></c:pt>`).join("")}</c:strCache>`;
const numCache = (werte: Array<string | null>) =>
  `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${werte.length}"/>${werte.map((w, i) => (w == null ? "" : `<c:pt idx="${i}"><c:v>${xml(w)}</c:v></c:pt>`)).join("")}</c:numCache>`;
const reihenName = (r: DiagrammReihe, i: number, cache?: DiagrammTeil["cache"]) =>
  r.nameRef ? `<c:tx><c:strRef><c:f>${xml(r.nameRef)}</c:f>${cache ? strCache([cache.namen[i] ?? r.name]) : ""}</c:strRef></c:tx>` : `<c:tx><c:v>${xml(r.name)}</c:v></c:tx>`;
const kategorienXml = (kategorien: string, cache?: DiagrammTeil["cache"]) => `<c:cat><c:strRef><c:f>${xml(kategorien)}</c:f>${cache ? strCache(cache.kategorien) : ""}</c:strRef></c:cat>`;
const werteXml = (r: DiagrammReihe, i: number, cache?: DiagrammTeil["cache"]) => `<c:val><c:numRef><c:f>${xml(r.werte)}</c:f>${cache ? numCache(cache.werte[i] ?? []) : ""}</c:numRef></c:val>`;

/** Farben einzelner Säulen (dPt); Punkte ohne Farbe behalten die Reihenfarbe */
const punktXml = (r: DiagrammReihe) =>
  r.art === "saeulen" && r.punktFarben && !r.unsichtbar
    ? r.punktFarben
        .map((f, i) => (f ? `<c:dPt><c:idx val="${i}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${f}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:dPt>` : ""))
        .join("")
    : "";

/** Datenbeschriftungen einer Reihe (nur sichtbare Reihen) */
const beschriftungXml = (r: DiagrammReihe, d?: DiagrammTeil) => {
  if (!d?.werteZeigen || r.unsichtbar) return "";
  const lage = r.art === "linie" ? "t" : d.gestapelt ? "ctr" : "outEnd";
  return `<c:dLbls><c:numFmt formatCode="${xml(d.werteZeigen.format)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textEigenschaften(7)}<c:dLblPos val="${lage}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
};

function reiheXml(r: DiagrammReihe, i: number, kategorien: string, cache?: DiagrammTeil["cache"], d?: DiagrammTeil): string {
  const tx = reihenName(r, i, cache);
  const strich = r.gestrichelt ? `<a:prstDash val="dash"/>` : "";
  const spPr =
    r.art === "linie"
      ? `<c:spPr><a:ln w="22225" cap="rnd"><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill>${strich}<a:round/></a:ln></c:spPr>`
      : r.unsichtbar
        ? `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>`
        : `<c:spPr><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill>${r.gestrichelt ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${r.farbe}"/></a:solidFill><a:prstDash val="dash"/></a:ln>` : "<a:ln><a:noFill/></a:ln>"}</c:spPr>`;
  const marker = r.art === "linie" ? `<c:marker><c:symbol val="none"/></c:marker>` : `<c:invertIfNegative val="0"/>`;
  const ende = r.art === "linie" ? `<c:smooth val="0"/>` : "";
  return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${spPr}${marker}${punktXml(r)}${beschriftungXml(r, d)}${kategorienXml(kategorien, cache)}${werteXml(r, i, cache)}${ende}</c:ser>`;
}

/** Einzige Reihe eines Rings, Farben je Punkt */
function ringReiheXml(r: DiagrammReihe, kategorien: string, cache?: DiagrammTeil["cache"]): string {
  const punkte = (r.punktFarben ?? [])
    .map((f, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${f}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`)
    .join("");
  return `<c:ser><c:idx val="0"/><c:order val="0"/>${reihenName(r, 0, cache)}${punkte}${kategorienXml(kategorien, cache)}${werteXml(r, 0, cache)}</c:ser>`;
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
        .map((x) => reiheXml(x.r, x.i, d.kategorien, d.cache, d))
        .join("")}<c:gapWidth val="60"/>${d.gestapelt ? `<c:overlap val="100"/>` : ""}${achsen}</c:barChart>`
    : "";
  const linienXml = linien.length
    ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${linien.map((x) => reiheXml(x.r, x.i, d.kategorien, d.cache, d)).join("")}<c:marker val="1"/>${achsen}</c:lineChart>`
    : "";
  const waagerecht = d.richtung === "bar" && saeulen.length > 0;
  const katAchse = `<c:catAx><c:axId val="${KAT}"/><c:scaling><c:orientation val="${waagerecht ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${waagerecht ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr>${linie("94A3B8")}</c:spPr>${textEigenschaften(8)}<c:crossAx val="${WERT}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const wertAchse = `<c:valAx><c:axId val="${WERT}"/><c:scaling><c:orientation val="minMax"/>${d.abNull ? '<c:min val="0"/>' : ""}</c:scaling><c:delete val="0"/><c:axPos val="${waagerecht ? "b" : "l"}"/><c:majorGridlines><c:spPr>${linie("E2E8F0")}</c:spPr></c:majorGridlines><c:numFmt formatCode="${xml(d.achsenFormat)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${textEigenschaften(8)}<c:crossAx val="${KAT}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  // Unsichtbare Reihen (Wasserfall-Basis) nicht in der Legende
  const versteckt = d.reihen.map((r, i) => (r.unsichtbar ? `<c:legendEntry><c:idx val="${i}"/><c:delete val="1"/></c:legendEntry>` : "")).join("");
  const titel = `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${schrift(11, true, "1D3A6A")}</a:pPr><a:r><a:rPr lang="de-DE" sz="1100" b="1"><a:solidFill><a:srgbClr val="1D3A6A"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${xml(d.titel)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  const flaeche =
    d.ring && d.reihen[0]
      ? `<c:doughnutChart><c:varyColors val="1"/>${ringReiheXml(d.reihen[0], d.kategorien, d.cache)}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`
      : `${balken}${linienXml}${katAchse}${wertAchse}`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">` +
    `<c:date1904 val="0"/><c:lang val="de-DE"/><c:roundedCorners val="0"/>` +
    `<c:chart>${d.ohneTitel ? "" : titel}<c:autoTitleDeleted val="${d.ohneTitel ? 1 : 0}"/><c:plotArea><c:layout/>${flaeche}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>` +
    `${d.ohneLegende ? "" : `<c:legend><c:legendPos val="b"/>${versteckt}<c:overlay val="0"/>${textEigenschaften(8)}</c:legend>`}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>${textEigenschaften(9)}` +
    `${d.extern ? `<c:externalData r:id="${d.extern}"><c:autoUpdate val="0"/></c:externalData>` : ""}` +
    `</c:chartSpace>`
  );
}

