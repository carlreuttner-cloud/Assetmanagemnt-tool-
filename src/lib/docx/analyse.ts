/**
 * Word-Renderer für Berichte und Analysen (Prompt 10): eigene, kleine Umsetzung des offenen
 * OOXML-Formats ohne fremde Bibliothek. Erzeugt aus dem eingefrorenen `BerichtInhalt` eine Datei,
 * die man in Word frei weiterbearbeiten kann:
 *
 * - Gliederung nur über Formatvorlagen (stile.ts), Überschriften nummeriert über numbering.xml
 * - Deckblatt auf eigener Seite, Inhaltsverzeichnis als TOC-Feld (Word aktualisiert beim Öffnen)
 * - Kopfzeile mit Logo und „Gesellschaft · Bericht · Stichtag“, Fußzeile „Seite x von y“ als Feld;
 *   bis zur Freigabe Kopfzeile „Entwurf“ und Wasserzeichen
 * - echte Word-Tabellen: Kopfzeile wiederholt, Zeilen brechen nicht, Zahlen rechtsbündig,
 *   „unbekannt“ rot kursiv, Tabellen mit mehr als sieben Spalten im Querformat
 * - Texte mit Verweisen [[F…]]: Werte setzt der Code ein, Lücken gelb „[unbekannt: …]“
 * - Prüfstellen und fremde Zahlen als Word-Kommentare am Rand
 * - Anhang „Herleitung und Quellen“ mit jeder Zahl, Abkürzungen aus dem Glossar
 *
 * Zahlen kommen ausschließlich aus dem Bericht. Word-Dateien sind immer hell.
 */
import "server-only";
import { fuelle, type Texte } from "@/i18n";
import { einfacheBloecke, type BerichtInhalt, type BerichtStatusAngabe, type EinfacherBlock, type Zelle } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { WORD_ANALYSE } from "@/lib/farben";
import { absaetze, ersetzeVerweise, type AbschnittText } from "@/lib/analyse/text";
import type { Fakt } from "@/lib/analyse/fakten";
import { zipPuffer, type ZipEintrag } from "@/lib/zip";
import { diagrammTitel, wordDiagramm } from "./diagramm";
import { NUM_UEBERSCHRIFT, baueNummerierung, baueStile, type StilKennungen } from "./stile";

export interface WordMarke {
  name: string;
  farbe: string | null;
  fusszeile: string | null;
  logo: { daten: Uint8Array; mime: "image/png" | "image/jpeg" } | null;
}

export interface WordOptionen {
  /** entpackte Word-Vorlage des Mandanten (Formatvorlagen, Schriften, Design) */
  vorlage?: Map<string, Uint8Array> | null;
  marke?: WordMarke | null;
  /** nur Datenlücken und Anhang „Herleitung und Quellen“ (zweite Datei der Kompaktform) */
  nurAnhang?: { titel: string; untertitel: string } | null;
}

export const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
export const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const XML_KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** A4 in Twips, Ränder 2,5 cm */
const SEITE = { breite: 11906, hoehe: 16838, rand: 1417 };
const TEXTBREITE = { hoch: SEITE.breite - 2 * SEITE.rand, quer: SEITE.hoehe - 2 * SEITE.rand };
/** Ab so vielen Spalten steht eine Tabelle im Querformat */
export const MAX_SPALTEN_HOCH = 7;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

export interface LaufArt {
  fett?: boolean;
  kursiv?: boolean;
  farbe?: string;
  hoch?: boolean;
  stil?: string;
  /** Textmarker gelb (Lücken; zusätzlich zur Zeichenvorlage, damit Word und LibreOffice sie zeigen) */
  marker?: boolean;
}

export function lauf(text: string, o: LaufArt = {}): string {
  const rPr = `${o.stil ? `<w:rStyle w:val="${o.stil}"/>` : ""}${o.fett ? "<w:b/>" : ""}${o.kursiv ? "<w:i/>" : ""}${o.farbe ? `<w:color w:val="${o.farbe}"/>` : ""}${o.marker ? '<w:highlight w:val="yellow"/>' : ""}${o.hoch ? '<w:vertAlign w:val="superscript"/>' : ""}`;
  // Zeilenumbrüche im Text als <w:br/>
  const stuecke = text.split("\n");
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}${stuecke.map((s, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${esc(s)}</w:t>`).join("")}</w:r>`;
}

export const absatz = (inhalt: string, pPr = "") => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${inhalt}</w:p>`;
const stil = (id: string) => `<w:pStyle w:val="${id}"/>`;
const seitenumbruch = () => '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

export function feld(befehl: string, ergebnis: string): string {
  return `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${befehl} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${lauf(ergebnis)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
}

/** Breite und Höhe eines PNG oder JPEG in Pixeln (null, wenn nicht lesbar). */
export function bildGroesse(daten: Uint8Array): { breite: number; hoehe: number } | null {
  const dv = new DataView(daten.buffer, daten.byteOffset, daten.byteLength);
  if (daten.length > 24 && daten[0] === 0x89 && daten[1] === 0x50) return { breite: dv.getUint32(16), hoehe: dv.getUint32(20) };
  if (daten[0] === 0xff && daten[1] === 0xd8) {
    let i = 2;
    while (i + 9 < daten.length) {
      if (daten[i] !== 0xff) return null;
      const marker = daten[i + 1];
      const laenge = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { hoehe: dv.getUint16(i + 5), breite: dv.getUint16(i + 7) };
      i += 2 + laenge;
    }
  }
  return null;
}

export const EMU_CM = 360000;

export function bild(rId: string, id: number, name: string, groesse: { breite: number; hoehe: number }, hoeheCm: number, maxBreiteCm: number): string {
  let cy = Math.round(hoeheCm * EMU_CM);
  let cx = Math.round((cy * groesse.breite) / Math.max(1, groesse.hoehe));
  if (cx > maxBreiteCm * EMU_CM) {
    cx = Math.round(maxBreiteCm * EMU_CM);
    cy = Math.round((cx * groesse.hoehe) / Math.max(1, groesse.breite));
  }
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${esc(name)}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  );
}

/** Wasserzeichen „ENTWURF“ (VML wie das eingebaute Word-Wasserzeichen) */
export function wasserzeichen(text: string): string {
  const formeln = ["sum #0 0 10800", "prod #0 2 1", "sum 21600 0 @1", "sum 0 0 @2", "sum 21600 0 @3", "if @0 @3 0", "if @0 21600 @1", "if @0 0 @2", "if @0 @4 21600", "mid @5 @6", "mid @8 @5", "mid @7 @8", "mid @6 @7", "sum @6 0 @5"]
    .map((f) => `<v:f eqn="${f}"/>`)
    .join("");
  return (
    `<w:r><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas>${formeln}</v:formulas>` +
    `<v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/><v:textpath on="t" fitshape="t"/><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype>` +
    `<v:shape id="WasserzeichenEntwurf" o:spid="_x0000_s2049" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:440pt;height:110pt;rotation:315;z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="#${WORD_ANALYSE.wasserzeichen}" stroked="f">` +
    `<v:fill opacity=".5"/><v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="${esc(text)}"/></v:shape></w:pict></w:r>`
  );
}

interface Kommentar {
  id: number;
  text: string;
}

/** Zustand beim Aufbau des Dokuments */
class Aufbau {
  teile: string[] = [];
  kommentare: Kommentar[] = [];
  anhang: Array<{ nr: string; bezeichnung: string; wert: string; herleitung: string; quelle: string; stichtag: string }> = [];
  ueberschriften: Array<{ ebene: number; nummer: string; text: string }> = [];
  zaehler = [0, 0, 0];
  ausrichtung: "hoch" | "quer" = "hoch";
  ersterAbschnitt = true;
  alleTexte: string[] = [];
  /** Diagramme in Reihenfolge (werden nach dem Text erzeugt) */
  diagramme: Array<Promise<{ xml: string; mappe: Uint8Array }>> = [];

  constructor(
    readonly k: StilKennungen,
    readonly sectPr: (a: "hoch" | "quer", erster: boolean) => string,
  ) {}

  ueberschrift(ebene: 1 | 2 | 3, text: string) {
    this.zaehler[ebene - 1]++;
    for (let i = ebene; i < 3; i++) this.zaehler[i] = 0;
    const nummer = this.zaehler.slice(0, ebene).join(".") + (ebene === 1 ? "." : "");
    this.ueberschriften.push({ ebene, nummer, text });
    this.alleTexte.push(text);
    const rolle = ebene === 1 ? "h1" : ebene === 2 ? "h2" : "h3";
    this.teile.push(absatz(lauf(text), `${stil(this.k[rolle])}<w:numPr><w:ilvl w:val="${ebene - 1}"/><w:numId w:val="${NUM_UEBERSCHRIFT}"/></w:numPr>`));
  }

  kommentar(text: string): number {
    const id = this.kommentare.length;
    this.kommentare.push({ id, text });
    return id;
  }

  /** Umschalten Hoch-/Querformat über einen Abschnittswechsel */
  ausrichten(a: "hoch" | "quer") {
    if (a === this.ausrichtung) return;
    this.teile.push(`<w:p><w:pPr>${this.sectPr(this.ausrichtung, this.ersterAbschnitt)}</w:pPr></w:p>`);
    this.ersterAbschnitt = false;
    this.ausrichtung = a;
  }

  /** Text in einen Absatz mit Kommentar am ganzen Absatz */
  mitKommentar(inhalt: string, pPr: string, kommentare: string[]): string {
    if (!kommentare.length) return absatz(inhalt, pPr);
    const ids = kommentare.map((k) => this.kommentar(k));
    const start = ids.map((id) => `<w:commentRangeStart w:id="${id}"/>`).join("");
    const ende = ids.map((id) => `<w:commentRangeEnd w:id="${id}"/><w:r><w:rPr><w:rStyle w:val="${this.k.kommentarZeichen}"/></w:rPr><w:commentReference w:id="${id}"/></w:r>`).join("");
    return absatz(start + inhalt + ende, pPr);
  }
}

const istZahl = (typ?: string) => !!typ && typ !== "text" && typ !== "datum";

export async function analyseDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, o: WordOptionen = {}): Promise<Uint8Array> {
  const tw = t.berichtswesen;
  const ta = t.analysen;
  const tword = ta.word;
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  const vorlage = o.vorlage ?? null;
  const marke = o.marke ?? null;
  const entwurf = status.status !== "FREIGEGEBEN";
  const akzent = (marke?.farbe ?? `#${WORD_ANALYSE.akzent}`).replace("#", "").toUpperCase();
  const vorlagenStile = vorlage?.get("word/styles.xml");
  const { xml: stileXml, k } = baueStile(akzent, vorlagenStile ? dec.decode(vorlagenStile) : null);
  const vorlagenNummern = vorlage?.get("word/numbering.xml");
  const nummernXml = baueNummerierung(vorlagenNummern ? dec.decode(vorlagenNummern) : null);

  const logo = marke?.logo ? { ...marke.logo, groesse: bildGroesse(marke.logo.daten) } : null;
  const logoEndung = logo?.mime === "image/jpeg" ? "jpeg" : "png";
  const mitLogo = !!logo?.groesse;

  const sectPr = (a: "hoch" | "quer", erster: boolean) => {
    const breite = a === "hoch" ? SEITE.breite : SEITE.hoehe;
    const hoehe = a === "hoch" ? SEITE.hoehe : SEITE.breite;
    return (
      `<w:sectPr><w:headerReference w:type="default" r:id="rIdKopf"/><w:headerReference w:type="first" r:id="rIdKopfErste"/><w:footerReference w:type="default" r:id="rIdFuss"/><w:footerReference w:type="first" r:id="rIdFussErste"/>` +
      `<w:type w:val="nextPage"/><w:pgSz w:w="${breite}" w:h="${hoehe}"${a === "quer" ? ' w:orient="landscape"' : ""}/>` +
      `<w:pgMar w:top="${SEITE.rand}" w:right="${SEITE.rand}" w:bottom="${SEITE.rand}" w:left="${SEITE.rand}" w:header="708" w:footer="567" w:gutter="0"/>${erster ? "<w:titlePg/>" : ""}</w:sectPr>`
    );
  };
  const d = new Aufbau(k, sectPr);
  const faktListe: Fakt[] = inhalt.fakten ?? [];
  const fakten = new Map(faktListe.map((x) => [x.id, x]));
  const lueckeText = (x: Fakt) => fuelle(tword.luecke, { was: [x.bezeichnung, x.zeitraum, x.fehlt].filter(Boolean).join(", ") });

  // ── Zellen und Blöcke ───────────────────────────────────────────────────
  const anmerkungNr = (ort: string, z: Zelle): string | null => {
    if (!z.hinweis && !z.quelle && !z.stichtag) return null;
    if (d.anhang.length >= 600) return null;
    const nr = String(d.anhang.filter((x) => /^\d+$/.test(x.nr)).length + 1);
    d.anhang.push({ nr, bezeichnung: ort, wert: z.text, herleitung: z.hinweis ?? "", quelle: z.quelle ?? "", stichtag: z.stichtag ? f.datum(z.stichtag) : "" });
    return nr;
  };

  const zellAbsatz = (z: Zelle, ort: string | null, o2: { kopf?: boolean; fett?: boolean; rechts?: boolean } = {}) => {
    const art: LaufArt = {
      fett: z.fett || o2.fett,
      kursiv: z.unbekannt,
      farbe: z.unbekannt || z.ton === "schlecht" ? WORD_ANALYSE.unbekannt : z.ton === "warnung" ? WORD_ANALYSE.warnung : undefined,
    };
    const nr = ort ? anmerkungNr(ort, z) : null;
    d.alleTexte.push(z.text);
    const inhaltXml = lauf(z.text, art) + (nr ? lauf(` ${nr}`, { hoch: true, farbe: WORD_ANALYSE.grau }) : "");
    const pPr = `${stil(o2.kopf ? k.tabellenkopf : k.tabellentext)}${o2.rechts ? '<w:jc w:val="right"/>' : ""}`;
    return d.mitKommentar(inhaltXml, pPr, z.pruefen ? [fuelle(tword.kommentarPruefen, { text: `${ort ?? ""}: ${z.pruefen}` })] : []);
  };

  /** Ausrichtung des laufenden Abschnitts: quer, sobald er eine breite Tabelle enthält (Überschrift und Text stehen dann mit auf der Querseite) */
  let abschnittAusrichtung: "hoch" | "quer" = "hoch";
  const tabelle = (kopf: Array<{ titel: string; typ?: string }> | null, zeilen: Zelle[][], zeilenArt: Array<"zwischensumme" | "ergebnis" | null> = [], gewichte?: number[]) => {
    const spalten = Math.max(kopf?.length ?? 0, ...zeilen.map((z) => z.length), 1);
    d.ausrichten(spalten > MAX_SPALTEN_HOCH ? "quer" : abschnittAusrichtung);
    const breite = d.ausrichtung === "hoch" ? TEXTBREITE.hoch : TEXTBREITE.quer;
    const erste = spalten === 1 ? breite : Math.round(breite * (spalten <= 3 ? 0.45 : spalten <= 6 ? 0.32 : 0.22));
    const rest = spalten === 1 ? 0 : Math.floor((breite - erste) / (spalten - 1));
    const summeGewichte = gewichte?.reduce((a, x) => a + x, 0) ?? 0;
    const b = (i: number) => (gewichte && gewichte.length === spalten ? Math.floor((breite * gewichte[i]) / summeGewichte) : i === 0 ? erste : rest);
    const grid = Array.from({ length: spalten }, (_, i) => `<w:gridCol w:w="${b(i)}"/>`).join("");
    const linie = (seite: "top" | "bottom", art: "single" | "double") => `<w:${seite} w:val="${art}" w:sz="${art === "double" ? 6 : 8}" w:space="0" w:color="${akzent}"/>`;
    const tc = (i: number, inhaltXml: string, rand = "") => `<w:tc><w:tcPr><w:tcW w:w="${b(i)}" w:type="dxa"/>${rand ? `<w:tcBorders>${rand}</w:tcBorders>` : ""}</w:tcPr>${inhaltXml}</w:tc>`;
    const rechts = (i: number, z?: Zelle) => (kopf ? istZahl(kopf[i]?.typ) : false) || istZahl(z?.typ);
    let xml = `<w:tbl><w:tblPr><w:tblStyle w:val="${k.tabelle}"/><w:tblW w:w="${breite}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="${kopf ? "0620" : "0600"}" w:firstRow="${kopf ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>`;
    if (kopf)
      xml += `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${Array.from({ length: spalten }, (_, i) => tc(i, zellAbsatz({ text: kopf[i]?.titel ?? "" }, null, { kopf: true, rechts: rechts(i) }))).join("")}</w:tr>`;
    zeilen.forEach((zeile, zi) => {
      const za = zeilenArt[zi] ?? null;
      const rand = za === "zwischensumme" ? linie("top", "single") : za === "ergebnis" ? linie("top", "single") + linie("bottom", "double") : "";
      xml += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: spalten }, (_, i) => {
        const z = zeile[i] ?? { text: "" };
        const ort = i > 0 && kopf ? `${zeile[0]?.text ?? ""} – ${kopf[i]?.titel ?? ""}` : i > 0 ? (zeile[0]?.text ?? "") : null;
        return tc(i, zellAbsatz(z, ort, { fett: !!za, rechts: i > 0 && rechts(i, z) }), rand);
      }).join("")}</w:tr>`;
    });
    xml += "</w:tbl>";
    d.teile.push(xml);
    // Abstand nach der Tabelle; Querformat endet erst vor dem nächsten Hochformat-Inhalt
    d.teile.push(absatz("", stil(k.standard)));
  };

  const block = (bl: EinfacherBlock) => {
    if (bl.art === "diagramm") {
      d.ausrichten(abschnittAusrichtung);
      const dg = bl.diagramm;
      const nr = d.diagramme.length + 1;
      d.diagramme.push(wordDiagramm(dg, { basis: tword.diagrammBasis, veraenderung: tword.diagrammVeraenderung }));
      const breite = (d.ausrichtung === "hoch" ? TEXTBREITE.hoch : Math.round(TEXTBREITE.quer * 0.75)) * 635;
      const hoehe = 8 * EMU_CM;
      const titel = diagrammTitel(dg);
      d.alleTexte.push(titel);
      d.teile.push(
        absatz(
          `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${breite}" cy="${hoehe}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${100 + nr}" name="${esc(`Diagramm ${nr}`)}" descr="${esc(titel)}"/><wp:cNvGraphicFramePr/>` +
            `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdDiagramm${nr}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
          `${stil(k.standard)}<w:keepNext/>`,
        ),
      );
      const zusatz = [dg.quelle ? fuelle(tword.abbildungQuelle, { quelle: dg.quelle }) : null, dg.stand ? fuelle(tword.abbildungStand, { datum: f.datum(dg.stand) }) : null].filter(Boolean);
      d.teile.push(absatz(`${lauf(`${tword.abbildung} `)}${feld("SEQ Abbildung \\* ARABIC", String(nr))}${lauf(`: ${titel}${zusatz.length ? ` · ${zusatz.join(" · ")}` : ""}`)}`, stil(k.beschriftung)));
      return;
    }
    if (bl.art === "text") {
      d.ausrichten(abschnittAusrichtung);
      d.alleTexte.push(bl.text);
      if (bl.ton === "hinweis") d.teile.push(absatz(lauf(bl.text), stil(k.hinweis)));
      else d.teile.push(absatz(lauf(bl.text, bl.ton === "warnung" ? { farbe: WORD_ANALYSE.unbekannt } : {}), stil(k.standard)));
      return;
    }
    if (bl.art === "angaben") {
      tabelle(
        null,
        bl.zeilen.map((x) => [{ text: x.label, fett: true }, x.wert]),
        [],
        [2, 3],
      );
      return;
    }
    if (bl.titel) {
      d.ausrichten(bl.spalten.length > MAX_SPALTEN_HOCH ? "quer" : abschnittAusrichtung);
      d.ueberschrift(2, bl.titel);
    }
    const zeilen = [...bl.zeilen, ...(bl.summe ? [bl.summe] : [])];
    const arten = [...(bl.zeilenArt ?? bl.zeilen.map(() => null)), ...(bl.summe ? ["ergebnis" as const] : [])];
    tabelle(bl.spalten, zeilen, arten);
  };

  /** Text eines Abschnitts mit eingesetzten Werten, Lücken gelb, Prüfhinweise als Kommentar */
  const abschnittText = (text: AbschnittText) => {
    d.ausrichten(abschnittAusrichtung);
    const bestaetigt = new Set(text.bestaetigt ?? []);
    const fremd = text.geprueft.fremdeZahlen.filter((z) => !bestaetigt.has(z));
    const liste = absaetze(text.text);
    liste.forEach((roh, i) => {
      const teile = ersetzeVerweise(roh, fakten, lueckeText);
      const xml = teile.map((x) => lauf(x.text, x.luecke ? { stil: k.luecke, marker: true } : x.fehler ? { farbe: WORD_ANALYSE.unbekannt } : {})).join("");
      d.alleTexte.push(teile.map((x) => x.text).join(""));
      const imAbsatz = fremd.filter((z) => roh.replace(/\[\[[^\]]*\]\]/g, " ").includes(z));
      const verweise = teile.filter((x) => x.fehler).map((x) => x.text);
      const kommentare = [
        ...(imAbsatz.length ? [fuelle(tword.kommentarFremd, { zahlen: imAbsatz.join(", ") })] : []),
        ...(verweise.length ? [fuelle(tword.kommentarVerweis, { ids: verweise.join(", ") })] : []),
        // fremde Zahlen ohne eindeutigen Absatz am ersten Absatz
        ...(i === 0 ? fremd.filter((z) => !liste.some((a) => a.replace(/\[\[[^\]]*\]\]/g, " ").includes(z))).map((z) => fuelle(tword.kommentarFremd, { zahlen: z })) : []),
      ];
      d.teile.push(d.mitKommentar(xml, stil(k.standard), kommentare));
    });
    const herkunft = [
      text.demo ? tword.beispieltext : fuelle(tword.textHerkunft, { modell: text.modell, datum: f.datumZeit(new Date(text.erstelltAm)) }),
      text.bearbeitetVon && text.bearbeitetAm ? fuelle(tword.textBearbeitet, { name: text.bearbeitetVon, datum: f.datumZeit(new Date(text.bearbeitetAm)) }) : null,
    ].filter(Boolean);
    d.teile.push(absatz(lauf(herkunft.join(" · ")), stil(k.fussnote)));
  };

  // ── Inhalt ─────────────────────────────────────────────────────────────
  for (const a of o.nurAnhang ? [] : inhalt.abschnitte) {
    abschnittAusrichtung = a.bloecke.some((b) => b.art === "tabelle" && b.spalten.length > MAX_SPALTEN_HOCH) ? "quer" : "hoch";
    d.ausrichten(abschnittAusrichtung);
    d.ueberschrift(1, a.titel);
    const text = inhalt.texte?.[a.id];
    if (text) abschnittText(text);
    for (const bl of einfacheBloecke(a.bloecke)) block(bl);
  }

  abschnittAusrichtung = "hoch";
  d.ausrichten("hoch");
  d.ueberschrift(1, tw.datenluecken);
  d.teile.push(absatz(lauf(inhalt.luecken.length === 0 ? tw.keineLuecken : tw.lueckenHinweis), stil(k.hinweis)));
  if (inhalt.luecken.length)
    tabelle(
      [{ titel: tword.lueckenSpalten.abschnitt }, { titel: tword.lueckenSpalten.was }],
      inhalt.luecken.map((l) => [{ text: l.abschnitt }, { text: l.text }]),
      [],
      [1, 3],
    );

  // Anhang: Fakten (Version 2) und Anmerkungen der Tabellen
  d.ausrichten("hoch");
  d.ueberschrift(1, ta.abschnitte.anhang);
  d.teile.push(absatz(lauf(tword.anhangHinweis), stil(k.hinweis)));
  const sp = tword.anhangSpalten;
  const faktZeilen: Zelle[][] = faktListe
    .filter((x) => x.art === "wert")
    .map((x) => [
      { text: x.id },
      { text: x.bezeichnung },
      { text: x.text, typ: istZahl(x.typ) ? "betrag" : "text", unbekannt: x.roh == null },
      { text: [x.herleitung, x.roh == null ? x.fehlt : null].filter(Boolean).join(" · ") },
      { text: x.quelle ?? "" },
      { text: x.zeitraum ?? (x.stichtag ? f.datum(x.stichtag) : "") },
    ]);
  const anmerkungen: Zelle[][] = d.anhang.map((x) => [{ text: x.nr }, { text: x.bezeichnung }, { text: x.wert, typ: "betrag" }, { text: x.herleitung }, { text: x.quelle }, { text: x.stichtag }]);
  const zeilenAnhang = [...faktZeilen, ...anmerkungen];
  if (zeilenAnhang.length)
    tabelle(
      [{ titel: sp.nr }, { titel: sp.bezeichnung }, { titel: sp.wert, typ: "betrag" }, { titel: sp.herleitung }, { titel: sp.quelle }, { titel: sp.stichtag }],
      // Anhang-Zellen haben keine Herleitung und werden deshalb nicht noch einmal nummeriert
      zeilenAnhang,
      [],
      [0.6, 2.6, 1.5, 2.4, 1.6, 1.3],
    );

  // Abkürzungen: nur Begriffe, die im Bericht vorkommen
  const gesamt = ` ${d.alleTexte.join(" ")} `;
  const glossar = Object.entries(t.glossar).flatMap(([schluessel, w]) => (typeof w === "object" && w && "kurz" in w ? [{ schluessel, kurz: w.kurz, lang: w.lang }] : []));
  const vorkommend = glossar.filter((g) => new RegExp(`(^|[^\\p{L}])${g.kurz.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(gesamt));
  if (vorkommend.length) {
    d.ueberschrift(2, tword.abkuerzungen);
    tabelle(
      [{ titel: t.glossarSeite.begriff }, { titel: t.glossarSeite.erklaerung }],
      vorkommend.map((g) => [{ text: g.kurz, fett: true }, { text: g.lang }]),
      [],
      [1, 3],
    );
  }
  if (inhalt.quellen.length) {
    d.ausrichten("hoch");
    d.ueberschrift(2, tword.quellen);
    for (const q of inhalt.quellen) d.teile.push(absatz(lauf(q), stil(k.standard)));
  }
  if (marke?.fusszeile) d.teile.push(absatz(lauf(marke.fusszeile), stil(k.fussnote)));

  // ── Deckblatt und Inhaltsverzeichnis ───────────────────────────────────
  const vorne: string[] = [];
  if (mitLogo) vorne.push(absatz(bild("rIdLogo", 1, "Logo", logo!.groesse!, 1.8, 6), stil(k.standard)));
  vorne.push(absatz(lauf(marke?.name ?? inhalt.mandant, { farbe: WORD_ANALYSE.grau }), stil(k.standard)));
  vorne.push(absatz(lauf(o.nurAnhang?.titel ?? inhalt.titel), stil(k.titel)));
  vorne.push(absatz(lauf(o.nurAnhang?.untertitel ?? inhalt.umfang), stil(k.untertitel)));
  const angaben: Array<[string, string]> = [
    [tword.mandant, inhalt.mandant],
    [tword.gesellschaften, inhalt.analyse ? inhalt.analyse.gesellschaften.map((g) => g.name).join(", ") || inhalt.umfang : inhalt.umfang],
    ...(inhalt.analyse ? ([[tword.zeitraum, `${f.datum(inhalt.analyse.zeitraum.von)} – ${f.datum(inhalt.analyse.zeitraum.bis)}`]] as Array<[string, string]>) : []),
    [tword.stichtag, f.datum(inhalt.stichtag)],
    [tword.erstellt, fuelle(tw.erstelltText, { datum: f.datumZeit(new Date(inhalt.erstelltAm)), name: inhalt.erstelltVon })],
    ...(status.status === "FREIGEGEBEN" && status.freigegebenAm ? ([[tword.freigegeben, fuelle(tw.freigabeText, { datum: f.datumZeit(status.freigegebenAm), name: status.freigegebenVon ?? "" })]] as Array<[string, string]>) : []),
  ];
  for (const [label, wert] of angaben) vorne.push(absatz(lauf(`${label}: `, { fett: true }) + lauf(wert), stil(k.standard)));
  vorne.push(absatz(lauf(inhalt.untertitel), stil(k.hinweis)));
  if (inhalt.kennzeichnung) vorne.push(absatz(lauf(inhalt.kennzeichnung, { fett: true, farbe: WORD_ANALYSE.unbekannt }), stil(k.standard)));
  if (entwurf) vorne.push(absatz(lauf(tw.entwurf, { fett: true, farbe: WORD_ANALYSE.unbekannt }), stil(k.standard)));
  vorne.push(absatz(lauf(fuelle(tw.eingefroren, { datum: f.datumZeit(new Date(inhalt.erstelltAm)) })), stil(k.fussnote)));
  vorne.push(seitenumbruch());
  vorne.push(absatz(lauf(tw.inhaltsverzeichnis), stil(k.verzeichnisKopf)));
  // TOC-Feld mit vorgefüllten Einträgen (ohne Seitenzahlen); Word aktualisiert beim Öffnen
  const eintraege = d.ueberschriften.map((u, i) => {
    const s = u.ebene === 1 ? k.verzeichnis1 : u.ebene === 2 ? k.verzeichnis2 : k.verzeichnis3;
    const start =
      i === 0 ? `<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>` : "";
    const ende = i === d.ueberschriften.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : "";
    return absatz(start + lauf(`${u.nummer} ${u.text}`) + ende, stil(s));
  });
  vorne.push(...eintraege);
  vorne.push(absatz(lauf(tword.inhaltsverzeichnisHinweis), stil(k.fussnote)));
  vorne.push(seitenumbruch());

  const koerper = `${vorne.join("")}${d.teile.join("")}${sectPr(d.ausrichtung, d.ersterAbschnitt)}`;
  const dokument = `${XML_KOPF}<w:document ${NS}><w:body>${koerper}</w:body></w:document>`;

  // ── Kopf- und Fußzeilen ────────────────────────────────────────────────
  const kopfText = fuelle(tword.kopfzeile, { umfang: inhalt.umfang, bericht: inhalt.titel, stichtag: f.datum(inhalt.stichtag) });
  const kopf = (erste: boolean) => {
    const zeichen = entwurf ? wasserzeichen(tword.wasserzeichen) : "";
    if (erste) return `${XML_KOPF}<w:hdr ${NS}>${absatz(zeichen, stil(k.kopfzeile))}</w:hdr>`;
    const links = mitLogo ? bild("rIdLogoKopf", 2, "Logo", logo!.groesse!, 0.8, 4) + lauf("  ") : "";
    const rechts = entwurf ? `<w:r><w:tab/></w:r>${lauf(tw.entwurf, { fett: true, farbe: WORD_ANALYSE.unbekannt })}` : "";
    return `${XML_KOPF}<w:hdr ${NS}>${absatz(zeichen + links + lauf(kopfText) + rechts, stil(k.kopfzeile))}</w:hdr>`;
  };
  const [vorSeite, zwischen, nachSeiten] = (() => {
    const s = tword.fusszeile;
    const a = s.indexOf("{seite}");
    const b = s.indexOf("{seiten}");
    return [s.slice(0, a), s.slice(a + 7, b), s.slice(b + 8)];
  })();
  const fuss = (erste: boolean) =>
    erste
      ? `${XML_KOPF}<w:ftr ${NS}>${absatz("", stil(k.fusszeile))}</w:ftr>`
      : `${XML_KOPF}<w:ftr ${NS}>${absatz(`${marke?.fusszeile ? lauf(marke.fusszeile) : ""}<w:r><w:tab/></w:r>${lauf(vorSeite)}${feld("PAGE", "1")}${lauf(zwischen)}${feld("NUMPAGES", "1")}${nachSeiten ? lauf(nachSeiten) : ""}`, stil(k.fusszeile))}</w:ftr>`;

  // ── Kommentare ─────────────────────────────────────────────────────────
  const datum = new Date(inhalt.erstelltAm).toISOString().replace(/\.\d{3}Z$/, "Z");
  const kommentare = d.kommentare.length
    ? `${XML_KOPF}<w:comments ${NS}>${d.kommentare
        .map(
          (c) =>
            `<w:comment w:id="${c.id}" w:author="${esc(tword.kommentarAutor)}" w:date="${datum}" w:initials="${esc(tword.kommentarInitialen)}"><w:p><w:pPr>${stil(k.kommentar)}</w:pPr><w:r><w:rPr><w:rStyle w:val="${k.kommentarZeichen}"/></w:rPr><w:annotationRef/></w:r>${lauf(c.text)}</w:p></w:comment>`,
        )
        .join("")}</w:comments>`
    : null;

  const einstellungen = `${XML_KOPF}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/><w:defaultTabStop w:val="708"/><w:hyphenationZone w:val="425"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

  // ── Paket ──────────────────────────────────────────────────────────────
  const diagramme = await Promise.all(d.diagramme);
  const mitnehmen = ["word/theme/theme1.xml", "word/fontTable.xml"].filter((p) => vorlage?.has(p));
  const typ: Record<string, string> = {
    "word/theme/theme1.xml": "application/vnd.openxmlformats-officedocument.theme+xml",
    "word/fontTable.xml": "application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml",
  };
  const bezug: Record<string, string> = { "word/theme/theme1.xml": "theme", "word/fontTable.xml": "fontTable" };
  const ct = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const typen =
    `${XML_KOPF}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${diagramme.length ? '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>' : ""}` +
    `<Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${ct}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${ct}.settings+xml"/>` +
    `<Override PartName="/word/header1.xml" ContentType="${ct}.header+xml"/><Override PartName="/word/header2.xml" ContentType="${ct}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${ct}.footer+xml"/><Override PartName="/word/footer2.xml" ContentType="${ct}.footer+xml"/>` +
    `${kommentare ? `<Override PartName="/word/comments.xml" ContentType="${ct}.comments+xml"/>` : ""}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `${diagramme.map((_, i) => `<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join("")}` +
    `${mitnehmen.map((p) => `<Override PartName="/${p}" ContentType="${typ[p]}"/>`).join("")}</Types>`;
  const rels = `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const dokRels =
    `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStile" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rIdNummern" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rIdEinstellungen" Type="${REL}/settings" Target="settings.xml"/>` +
    `<Relationship Id="rIdKopf" Type="${REL}/header" Target="header1.xml"/><Relationship Id="rIdKopfErste" Type="${REL}/header" Target="header2.xml"/><Relationship Id="rIdFuss" Type="${REL}/footer" Target="footer1.xml"/><Relationship Id="rIdFussErste" Type="${REL}/footer" Target="footer2.xml"/>` +
    `${kommentare ? `<Relationship Id="rIdKommentare" Type="${REL}/comments" Target="comments.xml"/>` : ""}${mitLogo ? `<Relationship Id="rIdLogo" Type="${REL}/image" Target="media/logo.${logoEndung}"/>` : ""}` +
    `${diagramme.map((_, i) => `<Relationship Id="rIdDiagramm${i + 1}" Type="${REL}/chart" Target="charts/chart${i + 1}.xml"/>`).join("")}` +
    `${mitnehmen.map((p, i) => `<Relationship Id="rIdVorlage${i + 1}" Type="${REL}/${bezug[p]}" Target="${p.slice(5)}"/>`).join("")}</Relationships>`;
  const kopfRels = `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${mitLogo ? `<Relationship Id="rIdLogoKopf" Type="${REL}/image" Target="media/logo.${logoEndung}"/>` : ""}</Relationships>`;
  const kern = `${XML_KOPF}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(`${inhalt.titel} ${inhalt.umfang}`)}</dc:title><dc:creator>${esc(inhalt.erstelltVon)}</dc:creator><dc:language>de-DE</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${datum}</dcterms:created></cp:coreProperties>`;
  const app = `${XML_KOPF}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${esc(marke?.name ?? inhalt.mandant)}</Application></Properties>`;

  const zeit = new Date(inhalt.erstelltAm);
  const eintrag = (pfad: string, daten: Uint8Array | string, komprimieren = true): ZipEintrag => ({ pfad, datum: zeit, komprimieren, inhalt: async () => (typeof daten === "string" ? enc.encode(daten) : daten) });
  return zipPuffer([
    eintrag("[Content_Types].xml", typen),
    eintrag("_rels/.rels", rels),
    eintrag("docProps/core.xml", kern),
    eintrag("docProps/app.xml", app),
    eintrag("word/document.xml", dokument),
    eintrag("word/_rels/document.xml.rels", dokRels),
    eintrag("word/styles.xml", stileXml),
    eintrag("word/numbering.xml", nummernXml),
    eintrag("word/settings.xml", einstellungen),
    eintrag("word/header1.xml", kopf(false)),
    eintrag("word/header2.xml", kopf(true)),
    eintrag("word/_rels/header1.xml.rels", kopfRels),
    eintrag("word/footer1.xml", fuss(false)),
    eintrag("word/footer2.xml", fuss(true)),
    ...(kommentare ? [eintrag("word/comments.xml", kommentare)] : []),
    ...(mitLogo ? [eintrag(`word/media/logo.${logoEndung}`, logo!.daten, false)] : []),
    ...diagramme.flatMap((dg, i) => [
      eintrag(`word/charts/chart${i + 1}.xml`, dg.xml),
      eintrag(
        `word/charts/_rels/chart${i + 1}.xml.rels`,
        `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdMappe" Type="${REL}/package" Target="../embeddings/Microsoft_Excel_Worksheet${i + 1}.xlsx"/></Relationships>`,
      ),
      eintrag(`word/embeddings/Microsoft_Excel_Worksheet${i + 1}.xlsx`, dg.mappe, false),
    ]),
    ...mitnehmen.map((p) => eintrag(p, vorlage!.get(p)!)),
  ]);
}
