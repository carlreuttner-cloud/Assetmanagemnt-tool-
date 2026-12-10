import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import type { BerichtInhalt } from "@/lib/bericht";
import { faktenSammler } from "@/lib/analyse/fakten";
import { pruefeAbschnittText } from "@/lib/analyse/text";
import { analyseDocx } from "@/lib/docx/analyse";
import { pruefeDocxStruktur } from "@/lib/docx/pruefen";
import { baueNummerierung, baueStile, stilKennung } from "@/lib/docx/stile";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { zipPuffer } from "@/lib/zip";
import { hatXmllint, xmlFehler } from "./hilfen/xml";

const t = texte("de-DE");
const f = formatierer();
const dec = new TextDecoder();

function beispiel(): BerichtInhalt {
  const s = faktenSammler(f, t.analysen.fakten);
  s.vergleich("vermietung", "JNKM Gesamt", { ist: dezimal("1284300"), vorperiode: dezimal("1231000") }, "betrag", { zeitraum: "Geschäftsjahr 2026", quelle: "Mieterliste" });
  s.wert("vermietung", "Bewirtschaftungskosten 2026 Haus Lindenhof", null, "betrag", { fehlt: "Kosten nicht erfasst" });
  const text = "Die Jahresnettokaltmiete (JNKM) lag bei [[F1]] und damit [[F3]] über dem Vorjahr. Kosten: [[F5]]. Die Quote stieg auf 4,1 %.";
  const breit = Array.from({ length: 9 }, (_, i) => ({ titel: `Spalte ${i + 1}`, typ: i ? ("betrag" as const) : ("text" as const) }));
  return {
    version: 2,
    art: "JAHRESBERICHT",
    titel: "Jahresbericht 2026",
    untertitel: "Geschäftsjahr 2026",
    mandant: "Testmandant",
    umfang: "Muster GmbH & Co. KG",
    stichtag: "2026-12-31",
    geschaeftsjahr: 2026,
    erstelltAm: "2027-01-15T10:00:00.000Z",
    erstelltVon: "Erika Muster",
    kennzeichnung: null,
    abschnitte: [
      {
        id: "vermietung",
        titel: "Vermietung",
        bloecke: [
          {
            art: "tabelle",
            titel: "Miete je Haus",
            spalten: [{ titel: "Haus" }, { titel: "JNKM", typ: "betrag" }, { titel: "Leerstand", typ: "prozent" }],
            zeilen: [
              [{ text: "Lindenhof" }, { text: "500.000,00 €", typ: "betrag", roh: "500000.00", quelle: "Mieterliste", stichtag: "2026-12-31", hinweis: "Monatsmiete × 12" }, { text: "unbekannt", typ: "prozent", roh: null, unbekannt: true, pruefen: "Leerstandsliste fehlt" }],
              [{ text: "Summe" }, { text: "500.000,00 €", typ: "betrag", roh: "500000.00" }, { text: "–" }],
            ],
            zeilenArt: [null, "ergebnis"],
          },
          { art: "tabelle", titel: "Breite Tabelle", spalten: breit, zeilen: [breit.map((s2, i) => ({ text: i ? "1,00 €" : s2.titel, typ: s2.typ }))] },
          { art: "text", text: "Hinweis <mit> & Sonderzeichen", ton: "hinweis" },
        ],
      },
    ],
    luecken: [{ abschnitt: "Vermietung", text: "Lindenhof – Leerstand: Leerstandsliste fehlt" }],
    quellen: ["Mieterliste zum 31.12.2026"],
    fakten: s.liste,
    texte: { vermietung: { text, modell: "Testmodell", erstelltAm: "2027-01-15T10:00:00.000Z", geprueft: pruefeAbschnittText(text, s.liste) } },
  };
}

const ENTWURF = { status: "ENTWURF" as const, freigegebenVon: null, freigegebenAm: null };

describe("Word-Renderer", () => {
  it("erzeugt eine gültige Datei mit Inhaltsverzeichnis, Kommentaren, Lücken und Querformat", async () => {
    const datei = await analyseDocx(beispiel(), ENTWURF, t, f);
    // Zum Ansehen: DOCX_AUSGABE=/tmp/beispiel.docx npx vitest run test/analyse-docx.test.ts
    if (process.env.DOCX_AUSGABE) writeFileSync(process.env.DOCX_AUSGABE, datei);
    const { teile, fehler } = pruefeDocxStruktur(datei);
    expect(fehler).toEqual([]);
    if (hatXmllint()) for (const [p, d] of teile) if (p.endsWith(".xml") || p.endsWith(".rels")) expect(xmlFehler(d), p).toBeNull();
    const doc = dec.decode(teile.get("word/document.xml"));
    expect(doc).toContain('TOC \\o "1-3"');
    expect(dec.decode(teile.get("word/settings.xml"))).toContain('<w:updateFields w:val="true"/>');
    // Werte aus Verweisen eingesetzt, Lücke gelb, fremde Zahl als Kommentar
    expect(doc).toContain("1.284.300,00");
    expect(doc).toContain('<w:rStyle w:val="Luecke"/>');
    expect(doc).toContain("[unbekannt: Bewirtschaftungskosten 2026 Haus Lindenhof, Kosten nicht erfasst]");
    const kommentare = dec.decode(teile.get("word/comments.xml"));
    expect(kommentare).toContain("4,1");
    expect(kommentare).toContain("Leerstandsliste fehlt");
    // Querformat für die Tabelle mit neun Spalten, danach zurück
    expect(doc).toContain('w:orient="landscape"');
    expect(doc.match(/<w:sectPr>/g)!.length).toBeGreaterThanOrEqual(3);
    // Kopfzeile wiederholt, Zeilen brechen nicht, Ergebnis mit Doppellinie
    expect(doc).toContain("<w:tblHeader/>");
    expect(doc).toContain("<w:cantSplit/>");
    expect(doc).toContain('w:val="double"');
    // Überschriften nummeriert über numbering.xml
    expect(doc).toContain('<w:numId w:val="9001"/>');
    // Entwurf: Wasserzeichen und Kopfzeile
    const kopf = dec.decode(teile.get("word/header1.xml"));
    expect(kopf).toContain("ENTWURF");
    expect(kopf).toContain("v:textpath");
    expect(dec.decode(teile.get("word/footer1.xml"))).toContain("NUMPAGES");
    // Anhang mit Fakt und Abkürzung aus dem Glossar
    expect(doc).toContain("Monatsmiete × 12");
    expect(doc).toContain(t.glossar.JNKM.lang.slice(0, 20));
  });

  it("freigegeben: ohne Wasserzeichen und ohne Entwurf in der Kopfzeile", async () => {
    const datei = await analyseDocx(beispiel(), { status: "FREIGEGEBEN", freigegebenVon: "Max", freigegebenAm: new Date("2027-01-20T09:00:00Z") }, t, f);
    const { teile, fehler } = pruefeDocxStruktur(datei);
    expect(fehler).toEqual([]);
    expect(dec.decode(teile.get("word/header1.xml"))).not.toContain("ENTWURF");
  });

  it("Bericht Version 1 (ohne Fakten und Texte) bleibt lesbar", async () => {
    const v1 = { ...beispiel(), version: 1 as const, art: "BANKBERICHT" as const, fakten: undefined, texte: undefined };
    const { fehler, teile } = pruefeDocxStruktur(await analyseDocx(v1, ENTWURF, t, f));
    expect(fehler).toEqual([]);
    expect(dec.decode(teile.get("word/document.xml"))).not.toContain("Luecke");
  });

  it("übernimmt Formatvorlagen einer Kunden-Vorlage mit gleichem Namen und ergänzt fehlende", async () => {
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="Eigene Vorlage"/></w:style></w:styles>`;
    const { xml, k } = baueStile("1D3A6A", styles);
    expect(k.h1).toBe("berschrift1");
    expect(k.standard).toBe("Standard");
    // Kennung „Heading2“ ist in der Vorlage schon vergeben → eigene Kennung
    expect(k.h2).not.toBe("Heading2");
    expect(stilKennung(xml, "heading 2")).toBe(k.h2);
    expect(xml).toContain("Georgia");
    const numbering = `<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"/><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
    const n = baueNummerierung(numbering);
    expect(n.indexOf('w:abstractNumId="9001"')).toBeLessThan(n.indexOf('<w:num w:numId="1"'));
    const vorlage = new Map<string, Uint8Array>([["word/styles.xml", new TextEncoder().encode(styles)], ["word/numbering.xml", new TextEncoder().encode(numbering)]]);
    const datei = await analyseDocx(beispiel(), ENTWURF, t, f, { vorlage });
    const { teile, fehler } = pruefeDocxStruktur(datei);
    expect(fehler).toEqual([]);
    if (hatXmllint()) for (const p of ["word/styles.xml", "word/numbering.xml", "word/document.xml"]) expect(xmlFehler(teile.get(p)!), p).toBeNull();
    expect(dec.decode(teile.get("word/document.xml"))).toContain('<w:pStyle w:val="berschrift1"/>');
  });

  it("Strukturprüfung findet fehlende Teile und Relationen", async () => {
    const enc = new TextEncoder();
    const kaputt = await zipPuffer([
      { pfad: "[Content_Types].xml", datum: new Date(), komprimieren: false, inhalt: async () => enc.encode('<Types xmlns="x"><Default Extension="xml" ContentType="application/xml"/></Types>') },
      { pfad: "word/document.xml", datum: new Date(), komprimieren: false, inhalt: async () => enc.encode('<w:document r:id="rId9"><w:commentReference w:id="3"/></w:document>') },
    ]);
    const { fehler } = pruefeDocxStruktur(kaputt);
    expect(fehler.join("\n")).toMatch(/_rels\/\.rels fehlt/);
    expect(fehler.join("\n")).toMatch(/rId9 ohne Relation/);
    expect(fehler.join("\n")).toMatch(/Kommentar 3 fehlt/);
  });
});
