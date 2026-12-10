/**
 * Formatvorlagen der Word-Berichte (Analysen, Prompt 10): Gliederung nur über Formatvorlagen (Titel,
 * Überschrift 1–3 mit Nummerierung 1, 1.1, 1.1.1), Tabellenformatvorlage „Analyse-Tabelle“, Zeichen-
 * vorlage „Lücke“ (gelb). Bringt eine Kunden-Vorlage Formatvorlagen gleichen Namens mit, werden deren
 * verwendet; fehlende werden ergänzt. Reine Funktionen ohne Datenbank.
 */
import { WORD_ANALYSE } from "@/lib/farben";

/** Rolle → Word-Name der Formatvorlage (Word erkennt die englischen Namen der eingebauten Vorlagen in jeder Sprache). */
export const STIL_NAMEN = {
  standard: "Normal",
  titel: "Title",
  untertitel: "Subtitle",
  h1: "heading 1",
  h2: "heading 2",
  h3: "heading 3",
  verzeichnisKopf: "TOC Heading",
  verzeichnis1: "toc 1",
  verzeichnis2: "toc 2",
  verzeichnis3: "toc 3",
  kennzahl: "Kennzahl groß",
  tabellentext: "Tabellentext",
  tabellenkopf: "Tabellenkopf",
  beschriftung: "caption",
  fussnote: "Fußnote",
  hinweis: "Hinweis",
  kopfzeile: "header",
  fusszeile: "footer",
  kommentar: "annotation text",
  kommentarZeichen: "annotation reference",
  luecke: "Lücke",
  tabelle: "Analyse-Tabelle",
} as const;
export type StilRolle = keyof typeof STIL_NAMEN;

/** Rolle → styleId in der fertigen styles.xml */
export type StilKennungen = Record<StilRolle, string>;

/** Nummer der Gliederungs-Nummerierung in numbering.xml (hoch, damit sie Nummern der Vorlage nicht trifft) */
export const NUM_UEBERSCHRIFT = 9001;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Kennung einer Formatvorlage nach ihrem Word-Namen (z. B. „heading 1“ → „berschrift1“ in deutschen Dateien). */
export function stilKennung(styles: string, name: string): string | null {
  const gesucht = name.toLowerCase();
  for (const m of styles.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const n = /<w:name w:val="([^"]*)"/.exec(m[2]);
    if (n && n[1].replace(/&amp;/g, "&").toLowerCase() === gesucht) return m[1];
  }
  return null;
}

interface Definition {
  rolle: StilRolle;
  id: string;
  typ: "paragraph" | "character" | "table";
  xml: (k: (r: StilRolle) => string) => string;
}

const halbpunkte = (pt: number) => Math.round(pt * 2);

/** Unsere Formatvorlagen. `akzent` ohne #. Schrift Calibri 10,5 pt. */
function definitionen(akzent: string): Definition[] {
  const f = WORD_ANALYSE;
  const farbe = (c: string) => `<w:color w:val="${c}"/>`;
  const groesse = (pt: number) => `<w:sz w:val="${halbpunkte(pt)}"/><w:szCs w:val="${halbpunkte(pt)}"/>`;
  const absatz = (r: StilRolle, inhalt: string, o: { basis?: StilRolle; folge?: StilRolle; ui?: number; standard?: boolean; qFormat?: boolean } = {}) => (k: (r: StilRolle) => string) =>
    `<w:style w:type="paragraph"${o.standard ? ' w:default="1"' : ""} w:styleId="${k(r)}"><w:name w:val="${esc(STIL_NAMEN[r])}"/>${o.basis ? `<w:basedOn w:val="${k(o.basis)}"/>` : ""}${o.folge ? `<w:next w:val="${k(o.folge)}"/>` : ""}${o.ui != null ? `<w:uiPriority w:val="${o.ui}"/>` : ""}${o.qFormat !== false ? "<w:qFormat/>" : ""}${inhalt}</w:style>`;
  const ueberschrift = (r: "h1" | "h2" | "h3", ebene: number, pt: number, vor: number) =>
    absatz(r, `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${vor}" w:after="120"/><w:outlineLvl w:val="${ebene}"/></w:pPr><w:rPr><w:b/>${farbe(akzent)}${groesse(pt)}</w:rPr>`, { basis: "standard", folge: "standard", ui: 9 });
  const verzeichnis = (r: "verzeichnis1" | "verzeichnis2" | "verzeichnis3", einzug: number) =>
    absatz(r, `<w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9062"/></w:tabs><w:spacing w:after="60"/><w:ind w:left="${einzug}"/></w:pPr>${r === "verzeichnis1" ? "<w:rPr><w:b/></w:rPr>" : ""}`, { basis: "standard", folge: "standard", ui: 39, qFormat: false });
  const rand = (seite: string, art = "single", sz = 4, c: string = f.linie) => `<w:${seite} w:val="${art}" w:sz="${sz}" w:space="0" w:color="${c}"/>`;
  return [
    {
      rolle: "standard",
      id: "Normal",
      typ: "paragraph",
      xml: absatz("standard", `<w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${farbe(f.text)}${groesse(10.5)}<w:lang w:val="de-DE"/></w:rPr>`, { standard: true }),
    },
    { rolle: "titel", id: "Title", typ: "paragraph", xml: absatz("titel", `<w:pPr><w:spacing w:before="2400" w:after="240"/></w:pPr><w:rPr><w:b/>${farbe(akzent)}${groesse(28)}</w:rPr>`, { basis: "standard", folge: "standard", ui: 10 }) },
    { rolle: "untertitel", id: "Subtitle", typ: "paragraph", xml: absatz("untertitel", `<w:pPr><w:spacing w:after="360"/></w:pPr><w:rPr>${farbe(f.grau)}${groesse(14)}</w:rPr>`, { basis: "standard", folge: "standard", ui: 11 }) },
    { rolle: "h1", id: "Heading1", typ: "paragraph", xml: ueberschrift("h1", 0, 16, 360) },
    { rolle: "h2", id: "Heading2", typ: "paragraph", xml: ueberschrift("h2", 1, 13, 240) },
    { rolle: "h3", id: "Heading3", typ: "paragraph", xml: ueberschrift("h3", 2, 11, 200) },
    { rolle: "verzeichnisKopf", id: "TOCHeading", typ: "paragraph", xml: absatz("verzeichnisKopf", `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="240"/></w:pPr><w:rPr><w:b/>${farbe(akzent)}${groesse(16)}</w:rPr>`, { basis: "standard", folge: "standard", ui: 39 }) },
    { rolle: "verzeichnis1", id: "TOC1", typ: "paragraph", xml: verzeichnis("verzeichnis1", 0) },
    { rolle: "verzeichnis2", id: "TOC2", typ: "paragraph", xml: verzeichnis("verzeichnis2", 220) },
    { rolle: "verzeichnis3", id: "TOC3", typ: "paragraph", xml: verzeichnis("verzeichnis3", 440) },
    { rolle: "kennzahl", id: "KennzahlGross", typ: "paragraph", xml: absatz("kennzahl", `<w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:b/>${farbe(akzent)}${groesse(18)}</w:rPr>`, { basis: "standard" }) },
    { rolle: "tabellentext", id: "Tabellentext", typ: "paragraph", xml: absatz("tabellentext", `<w:pPr><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr>${groesse(9)}</w:rPr>`, { basis: "standard" }) },
    { rolle: "tabellenkopf", id: "Tabellenkopf", typ: "paragraph", xml: absatz("tabellenkopf", `<w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/>${farbe(f.kopfText)}</w:rPr>`, { basis: "tabellentext" }) },
    { rolle: "beschriftung", id: "Caption", typ: "paragraph", xml: absatz("beschriftung", `<w:pPr><w:spacing w:before="60" w:after="200"/></w:pPr><w:rPr><w:i/>${farbe(f.grau)}${groesse(9)}</w:rPr>`, { basis: "standard", folge: "standard", ui: 35 }) },
    { rolle: "fussnote", id: "Fussnote", typ: "paragraph", xml: absatz("fussnote", `<w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr>${farbe(f.grau)}${groesse(8)}</w:rPr>`, { basis: "standard" }) },
    { rolle: "hinweis", id: "Hinweis", typ: "paragraph", xml: absatz("hinweis", `<w:rPr><w:i/>${farbe(f.grau)}</w:rPr>`, { basis: "standard" }) },
    { rolle: "kopfzeile", id: "Header", typ: "paragraph", xml: absatz("kopfzeile", `<w:pPr><w:tabs><w:tab w:val="right" w:pos="9072"/></w:tabs><w:spacing w:after="0"/></w:pPr><w:rPr>${farbe(f.grau)}${groesse(8)}</w:rPr>`, { basis: "standard", ui: 99, qFormat: false }) },
    { rolle: "fusszeile", id: "Footer", typ: "paragraph", xml: absatz("fusszeile", `<w:pPr><w:tabs><w:tab w:val="right" w:pos="9072"/></w:tabs><w:spacing w:after="0"/></w:pPr><w:rPr>${farbe(f.grau)}${groesse(8)}</w:rPr>`, { basis: "standard", ui: 99, qFormat: false }) },
    { rolle: "kommentar", id: "CommentText", typ: "paragraph", xml: absatz("kommentar", `<w:rPr>${groesse(10)}</w:rPr>`, { basis: "standard", ui: 99, qFormat: false }) },
    {
      rolle: "kommentarZeichen",
      id: "CommentReference",
      typ: "character",
      xml: (k) => `<w:style w:type="character" w:styleId="${k("kommentarZeichen")}"><w:name w:val="annotation reference"/><w:uiPriority w:val="99"/><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr></w:style>`,
    },
    {
      rolle: "luecke",
      id: "Luecke",
      typ: "character",
      xml: (k) => `<w:style w:type="character" w:styleId="${k("luecke")}"><w:name w:val="${esc(STIL_NAMEN.luecke)}"/><w:qFormat/><w:rPr><w:shd w:val="clear" w:color="auto" w:fill="FFFF00"/></w:rPr></w:style>`,
    },
    {
      rolle: "tabelle",
      id: "AnalyseTabelle",
      typ: "table",
      xml: (k) =>
        `<w:style w:type="table" w:styleId="${k("tabelle")}"><w:name w:val="${esc(STIL_NAMEN.tabelle)}"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="40"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr>${groesse(9)}</w:rPr>` +
        `<w:tblPr><w:tblBorders>${rand("top")}${rand("bottom")}${rand("insideH")}</w:tblBorders><w:tblCellMar><w:top w:w="28" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="28" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
        `<w:tblStylePr w:type="firstRow"><w:rPr><w:b/>${farbe(f.kopfText)}</w:rPr><w:tblPr/><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${akzent}"/></w:tcPr></w:tblStylePr></w:style>`,
    },
  ];
}

const TABELLE_NORMAL = `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`;

/**
 * styles.xml für den Bericht: ohne Vorlage unsere Formatvorlagen; mit Vorlage deren styles.xml, in der
 * vorhandene Formatvorlagen gleichen Namens verwendet und fehlende ergänzt werden.
 */
export function baueStile(akzent: string, vorlage?: string | null): { xml: string; k: StilKennungen } {
  const defs = definitionen(akzent);
  const k = {} as StilKennungen;
  if (!vorlage) {
    for (const d of defs) k[d.rolle] = d.id;
    const kopf = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="de-DE" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>`;
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${kopf}${TABELLE_NORMAL}${defs.map((d) => d.xml((r) => k[r])).join("")}</w:styles>`;
    return { xml, k };
  }
  // Vorlage: vorhandene Kennungen nach Namen übernehmen, freie Kennungen für fehlende wählen
  const vergeben = new Set([...vorlage.matchAll(/w:styleId="([^"]+)"/g)].map((m) => m[1]));
  const fehlend: Definition[] = [];
  for (const d of defs) {
    const vorhanden = stilKennung(vorlage, STIL_NAMEN[d.rolle]);
    if (vorhanden) k[d.rolle] = vorhanden;
    else {
      let id = d.id;
      for (let i = 2; vergeben.has(id); i++) id = `Analyse${d.id}${i > 2 ? i : ""}`;
      vergeben.add(id);
      k[d.rolle] = id;
      fehlend.push(d);
    }
  }
  let ergaenzt = fehlend.map((d) => d.xml((r) => k[r])).join("");
  // Tabellenvorlage braucht „TableNormal“ als Basis
  if (fehlend.some((d) => d.rolle === "tabelle") && !vergeben.has("TableNormal")) ergaenzt = TABELLE_NORMAL + ergaenzt;
  const xml = vorlage.replace(/<\/w:styles>\s*$/, `${ergaenzt}</w:styles>`);
  return { xml, k };
}

/**
 * Gliederungs-Nummerierung 1 / 1.1 / 1.1.1 als abstractNum + num. Mit Vorlage werden beide in deren
 * numbering.xml eingefügt (abstractNum vor allen num-Einträgen, wie das Schema es verlangt).
 */
export function baueNummerierung(vorlage?: string | null): string {
  const ebene = (i: number) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="${Array.from({ length: i + 1 }, (_, j) => `%${j + 1}`).join(".")}${i === 0 ? "." : ""}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${567 + i * 142}" w:hanging="${567 + i * 142}"/></w:pPr></w:lvl>`;
  const abstrakt = `<w:abstractNum w:abstractNumId="${NUM_UEBERSCHRIFT}"><w:multiLevelType w:val="multilevel"/>${[0, 1, 2].map(ebene).join("")}</w:abstractNum>`;
  const num = `<w:num w:numId="${NUM_UEBERSCHRIFT}"><w:abstractNumId w:val="${NUM_UEBERSCHRIFT}"/></w:num>`;
  if (!vorlage) return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abstrakt}${num}</w:numbering>`;
  const ersteNum = vorlage.search(/<w:num\b/);
  const mitAbstrakt = ersteNum >= 0 ? vorlage.slice(0, ersteNum) + abstrakt + vorlage.slice(ersteNum) : vorlage.replace(/<\/w:numbering>\s*$/, `${abstrakt}</w:numbering>`);
  // num-Einträge stehen vor w:numIdMacAtCleanup (falls vorhanden)
  const cleanup = mitAbstrakt.search(/<w:numIdMacAtCleanup\b/);
  return cleanup >= 0 ? mitAbstrakt.slice(0, cleanup) + num + mitAbstrakt.slice(cleanup) : mitAbstrakt.replace(/<\/w:numbering>\s*$/, `${num}</w:numbering>`);
}
