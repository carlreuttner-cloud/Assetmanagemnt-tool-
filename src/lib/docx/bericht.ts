/**
 * Word-Datei eines Berichts aus dem eingefrorenen `BerichtInhalt` (eigene, kleine Umsetzung des
 * offenen OOXML-Formats, ohne fremde Bibliothek). Wird eine Word-Vorlage mitgegeben, übernimmt die
 * Datei deren Formatvorlagen (styles.xml, Schriften, Design), damit der Bericht aussieht wie die
 * Vorlage. Zahlen kommen ausschließlich aus dem Bericht.
 */
import "server-only";
import { fuelle, type Texte } from "@/i18n";
import type { BerichtInhalt, BerichtStatusAngabe, Block, Zelle } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { zipPuffer, type ZipEintrag } from "@/lib/zip";

const ROT = "B91C1C";
const GRAU = "64748B";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

type Lauf = { fett?: boolean; kursiv?: boolean; farbe?: string; klein?: boolean };

function absatz(text: string, o: Lauf & { stil?: string; rechts?: boolean } = {}): string {
  const pPr = `${o.stil ? `<w:pStyle w:val="${esc(o.stil)}"/>` : ""}${o.rechts ? '<w:jc w:val="right"/>' : ""}`;
  const rPr = `${o.fett ? "<w:b/>" : ""}${o.kursiv ? "<w:i/>" : ""}${o.farbe ? `<w:color w:val="${o.farbe}"/>` : ""}${o.klein ? '<w:sz w:val="16"/>' : ""}`;
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
}

const RAHMEN = ["top", "left", "bottom", "right", "insideH", "insideV"].map((r) => `<w:${r} w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>`).join("");

function tabelle(zeilen: Array<Array<{ text: string } & Lauf & { rechts?: boolean }>>): string {
  const tr = zeilen.map((z) => `<w:tr>${z.map((c) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${absatz(c.text, c)}</w:tc>`).join("")}</w:tr>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${RAHMEN}</w:tblBorders></w:tblPr>${tr}</w:tbl>${absatz("")}`;
}

const zahl = (z: Zelle) => !!z.typ && z.typ !== "text" && z.typ !== "datum";
const zelle = (z: Zelle) => ({ text: z.text, rechts: zahl(z), fett: z.fett, farbe: z.unbekannt || z.ton === "schlecht" ? ROT : undefined });

/** Herleitung, Quelle, Stichtag und Prüfhinweis einer Zelle als Anmerkung unter der Tabelle. */
function anmerkung(ort: string, z: Zelle, f: Formatierer, t: Texte): string | null {
  const teile = [z.hinweis, z.quelle, z.stichtag ? fuelle(t.berichtswesen.stand, { datum: f.datum(z.stichtag) }) : null, z.pruefen].filter(Boolean);
  return teile.length ? `${ort}: ${teile.join(" · ")}` : null;
}

function block(b: Block, f: Formatierer, t: Texte): string {
  if (b.art === "text") return absatz(b.text, b.ton === "warnung" ? { farbe: ROT } : b.ton === "hinweis" ? { kursiv: true } : {});
  const noten: string[] = [];
  if (b.art === "angaben") {
    for (const x of b.zeilen) {
      const n = anmerkung(x.label, x.wert, f, t);
      if (n) noten.push(n);
    }
    return tabelle(b.zeilen.map((x) => [{ text: x.label, fett: true }, zelle(x.wert)])) + noten.map((n) => absatz(n, { klein: true, farbe: GRAU })).join("");
  }
  const kopf = b.spalten.map((s) => ({ text: s.titel, fett: true, rechts: !!s.typ && s.typ !== "text" && s.typ !== "datum" }));
  for (const r of b.zeilen)
    r.forEach((c, i) => {
      const n = i > 0 ? anmerkung(`${r[0]?.text ?? ""} – ${b.spalten[i]?.titel ?? ""}`, c, f, t) : null;
      if (n && noten.length < 200) noten.push(n);
    });
  return (
    (b.titel ? absatz(b.titel, { fett: true }) : "") +
    tabelle([kopf, ...b.zeilen.map((r) => r.map(zelle)), ...(b.summe ? [b.summe.map((c) => ({ ...zelle(c), fett: true }))] : [])]) +
    noten.map((n) => absatz(n, { klein: true, farbe: GRAU })).join("")
  );
}

/** Kennung einer Formatvorlage nach ihrem Word-Namen (z. B. „heading 1“ → „berschrift1“ in deutschen Dateien). */
function stilKennung(styles: string, name: string): string | null {
  for (const m of styles.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) if (new RegExp(`<w:name w:val="${name}"`, "i").test(m[2])) return m[1];
  return null;
}

const STANDARD_STILE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style></w:styles>`;

export async function berichtDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, vorlage?: Map<string, Uint8Array> | null, fusszeile?: string | null): Promise<Uint8Array> {
  const tw = t.berichtswesen;
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  const vorlagenStile = vorlage?.get("word/styles.xml");
  const stile = vorlagenStile ? dec.decode(vorlagenStile) : STANDARD_STILE;
  const titelStil = stilKennung(stile, "Title") ?? undefined;
  const h1 = stilKennung(stile, "heading 1") ?? undefined;
  const ueberschrift = (text: string) => absatz(text, h1 ? { stil: h1 } : { fett: true });

  const teile: string[] = [];
  teile.push(absatz(inhalt.mandant, { farbe: GRAU }));
  teile.push(absatz(`${inhalt.titel}: ${inhalt.umfang}`, titelStil ? { stil: titelStil } : { fett: true }));
  teile.push(absatz(inhalt.untertitel));
  if (inhalt.kennzeichnung) teile.push(absatz(inhalt.kennzeichnung, { fett: true, farbe: ROT }));
  if (status.status !== "FREIGEGEBEN") teile.push(absatz(tw.entwurf, { fett: true, farbe: ROT }));
  teile.push(absatz(fuelle(tw.erstelltText, { datum: f.datumZeit(new Date(inhalt.erstelltAm)), name: inhalt.erstelltVon }), { klein: true, farbe: GRAU }));
  if (status.status === "FREIGEGEBEN" && status.freigegebenAm) teile.push(absatz(fuelle(tw.freigabeText, { datum: f.datumZeit(status.freigegebenAm), name: status.freigegebenVon ?? "" }), { klein: true, farbe: GRAU }));
  teile.push(absatz(fuelle(tw.eingefroren, { datum: f.datumZeit(new Date(inhalt.erstelltAm)) }), { klein: true, farbe: GRAU }));

  teile.push(ueberschrift(tw.inhaltsverzeichnis));
  [...inhalt.abschnitte.map((a) => a.titel), tw.datenluecken, tw.quellen].forEach((titel, i) => teile.push(absatz(`${i + 1}. ${titel}`)));

  inhalt.abschnitte.forEach((a, i) => {
    teile.push(ueberschrift(`${i + 1}. ${a.titel}`));
    for (const b of a.bloecke) teile.push(block(b, f, t));
  });

  teile.push(ueberschrift(`${inhalt.abschnitte.length + 1}. ${tw.datenluecken}`));
  teile.push(absatz(inhalt.luecken.length === 0 ? tw.keineLuecken : tw.lueckenHinweis, { kursiv: true }));
  if (inhalt.luecken.length) teile.push(tabelle(inhalt.luecken.map((l) => [{ text: l.abschnitt }, { text: l.text, farbe: ROT }])));
  teile.push(ueberschrift(`${inhalt.abschnitte.length + 2}. ${tw.quellen}`));
  for (const q of inhalt.quellen) teile.push(absatz(q));
  if (fusszeile) teile.push(absatz(fusszeile, { klein: true, farbe: GRAU }));

  const dokument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${teile.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  // Schriften, Design und Nummerierung der Vorlage mitnehmen, damit die Formatvorlagen vollständig sind.
  const mitnehmen = ["word/theme/theme1.xml", "word/fontTable.xml", "word/numbering.xml"].filter((p) => vorlage?.has(p));
  const typ: Record<string, string> = {
    "word/theme/theme1.xml": "application/vnd.openxmlformats-officedocument.theme+xml",
    "word/fontTable.xml": "application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml",
    "word/numbering.xml": "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml",
  };
  const bezug: Record<string, string> = { "word/theme/theme1.xml": "theme", "word/fontTable.xml": "fontTable", "word/numbering.xml": "numbering" };
  const typen = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${mitnehmen.map((p) => `<Override PartName="/${p}" ContentType="${typ[p]}"/>`).join("")}</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const dokRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${mitnehmen.map((p, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${bezug[p]}" Target="${p.slice(5)}"/>`).join("")}</Relationships>`;

  const datum = new Date(inhalt.erstelltAm);
  const eintrag = (pfad: string, daten: Uint8Array): ZipEintrag => ({ pfad, datum, komprimieren: true, inhalt: async () => daten });
  return zipPuffer([
    eintrag("[Content_Types].xml", enc.encode(typen)),
    eintrag("_rels/.rels", enc.encode(rels)),
    eintrag("word/document.xml", enc.encode(dokument)),
    eintrag("word/_rels/document.xml.rels", enc.encode(dokRels)),
    eintrag("word/styles.xml", enc.encode(stile)),
    ...mitnehmen.map((p) => eintrag(p, vorlage!.get(p)!)),
  ]);
}
