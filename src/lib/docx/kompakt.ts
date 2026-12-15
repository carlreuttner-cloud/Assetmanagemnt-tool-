/**
 * Word-Renderer der Kompaktform (Prompt 11): etwa sechs Seiten A4 hoch, jede Seite ein eigener
 * Word-Abschnitt (genau ein Abschnittswechsel je Seite). Ränder 15 mm, Fußzeile
 * „Gesellschaft · Jahresbericht 2026“ links und „Seite x / y“ rechts, keine Kopfzeile außer dem Band
 * auf Seite 1. Titel serif, Text serifenlos (Formatvorlagen „Kompakt …“ in stile.ts).
 *
 * Kacheln, Kästen, Spalten und die Seitenspalte sind randlose Word-Tabellen, Diagramme echte
 * Word-Diagramme mit eingebetteten Daten (aktuelles Jahr Akzent, Vorjahre grau, Abzüge rot). Das
 * Verzeichnis „In diesem Bericht“ nutzt Textmarken und PAGEREF-Felder. Bis zur Freigabe Wasserzeichen.
 *
 * Zahlen kommen ausschließlich aus dem Bericht; die Ausgabe kürzt Texte nach den Platzregeln
 * (kompakt-text.ts), rechnet aber nichts. Word-Dateien sind immer hell.
 */
import "server-only";
import { fuelle, type Texte } from "@/i18n";
import { type Ampel, type BerichtDiagramm, type BerichtInhalt, type BerichtStatusAngabe, type Block, type EinfacherBlock, type Kachel, type Zelle } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { WORD_ANALYSE } from "@/lib/farben";
import { ersetzeVerweise } from "@/lib/analyse/text";
import { istKompaktSeite, type KompaktSeite } from "@/lib/analyse/arten";
import { zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import type { Fakt } from "@/lib/analyse/fakten";
import { zipPuffer, type ZipEintrag } from "@/lib/zip";
import { NS, REL, XML_KOPF, absatz, bild, bildGroesse, esc, feld, lauf, wasserzeichen, type LaufArt, type WordOptionen } from "./analyse";
import { diagrammTitel, wordDiagramm } from "./diagramm";
import { baueKompaktStile, baueNummerierung, type KompaktKennungen } from "./stile";

/** A4 in Twips, Ränder 15 mm */
export const KOMPAKT_SEITE = { breite: 11906, hoehe: 16838, rand: 850 };
const TB = KOMPAKT_SEITE.breite - 2 * KOMPAKT_SEITE.rand;
const EMU_TWIP = 635;
const SPALTEN_ABSTAND = 400;

/** Akzent mit Weiß gemischt (Fläche „In fünf Sätzen“) */
export function aufgehellt(farbe: string, anteilWeiss: number): string {
  const n = parseInt(farbe, 16);
  const kanal = (v: number) =>
    Math.round(v + (255 - v) * anteilWeiss)
      .toString(16)
      .padStart(2, "0");
  return `${kanal((n >> 16) & 255)}${kanal((n >> 8) & 255)}${kanal(n & 255)}`.toUpperCase();
}

const ampelFarbe = (a: Ampel) => (a === "gruen" ? WORD_ANALYSE.gut : a === "gelb" ? WORD_ANALYSE.warnung : WORD_ANALYSE.unbekannt);
const tonFarbe = (ton: "gut" | "schlecht" | "neutral") => (ton === "gut" ? WORD_ANALYSE.gut : ton === "schlecht" ? WORD_ANALYSE.unbekannt : WORD_ANALYSE.grau);
const istZahl = (typ?: string) => !!typ && typ !== "text" && typ !== "datum";
const marke = (name: string) => `Seite_${name.replace(/[^A-Za-z0-9_]/g, "_")}`;

export async function kompaktDocx(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, o: WordOptionen = {}): Promise<Uint8Array> {
  const tk = t.analysen.kompakt;
  const tword = t.analysen.word;
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  const vorlage = o.vorlage ?? null;
  const mk = o.marke ?? null;
  const entwurf = status.status !== "FREIGEGEBEN";
  const akzent = (mk?.farbe ?? `#${WORD_ANALYSE.akzent}`).replace("#", "").toUpperCase();
  const vorlagenStile = vorlage?.get("word/styles.xml");
  const { xml: stileXml, k } = baueKompaktStile(akzent, vorlagenStile ? dec.decode(vorlagenStile) : null);
  const vorlagenNummern = vorlage?.get("word/numbering.xml");
  const nummernXml = baueNummerierung(vorlagenNummern ? dec.decode(vorlagenNummern) : null);
  const logo = mk?.logo ? { ...mk.logo, groesse: bildGroesse(mk.logo.daten) } : null;
  const logoEndung = logo?.mime === "image/jpeg" ? "jpeg" : "png";
  const mitLogo = !!logo?.groesse;

  const faktListe: Fakt[] = inhalt.fakten ?? [];
  const fakten = new Map(faktListe.map((x) => [x.id, x]));
  const lueckeText = (x: Fakt) => fuelle(tword.luecke, { was: [x.bezeichnung, x.zeitraum, x.fehlt].filter(Boolean).join(", ") });
  const diagramme: Array<Promise<{ xml: string; mappe: Uint8Array }>> = [];
  let textmarke = 0;

  const st = (r: keyof KompaktKennungen) => `<w:pStyle w:val="${k[r]}"/>`;
  const p = (inhaltXml: string, r: keyof KompaktKennungen, zusatz = "") => absatz(inhaltXml, `${st(r)}${zusatz}`);
  const punkt = (a: Ampel | null | undefined) => (a ? lauf("● ", { farbe: ampelFarbe(a) }) : "");
  /** Zelle einer randlosen Tabelle */
  const tc = (w: number, inhaltXml: string, o2: { fuellung?: string; rand?: string; mar?: [number, number, number, number]; vAlign?: "top" | "bottom" | "center"; spannen?: number } = {}) => {
    const mar = o2.mar ? `<w:tcMar><w:top w:w="${o2.mar[0]}" w:type="dxa"/><w:left w:w="${o2.mar[1]}" w:type="dxa"/><w:bottom w:w="${o2.mar[2]}" w:type="dxa"/><w:right w:w="${o2.mar[3]}" w:type="dxa"/></w:tcMar>` : "";
    // Jede Zelle braucht mindestens einen Absatz
    const xml = inhaltXml.trim() ? inhaltXml : absatz("");
    const endetMitTabelle = /<\/w:tbl>$/.test(xml);
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o2.spannen ? `<w:gridSpan w:val="${o2.spannen}"/>` : ""}${o2.rand ? `<w:tcBorders>${o2.rand}</w:tcBorders>` : ""}${o2.fuellung ? `<w:shd w:val="clear" w:color="auto" w:fill="${o2.fuellung}"/>` : ""}${mar}${o2.vAlign ? `<w:vAlign w:val="${o2.vAlign}"/>` : ""}</w:tcPr>${xml}${endetMitTabelle ? absatz("", `${st("kText")}<w:spacing w:after="0" w:line="20" w:lineRule="exact"/>`) : ""}</w:tc>`;
  };
  const raster = (breiten: number[], zeilen: string[], o2: { einzug?: number } = {}) =>
    `<w:tbl><w:tblPr><w:tblStyle w:val="${k.kRaster}"/><w:tblW w:w="${breiten.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${o2.einzug ? `<w:tblInd w:w="${o2.einzug}" w:type="dxa"/>` : ""}<w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${breiten.map((b) => `<w:gridCol w:w="${b}"/>`).join("")}</w:tblGrid>${zeilen.join("")}</w:tbl>`;
  const linie = (seite: string, sz: number, farbe: string) => `<w:${seite} w:val="single" w:sz="${sz}" w:space="0" w:color="${farbe}"/>`;

  // ── Bausteine ────────────────────────────────────────────────────────
  const zellLauf = (z: Zelle, o2: LaufArt = {}) =>
    lauf(z.text, { ...o2, fett: z.fett || o2.fett, kursiv: z.unbekannt, farbe: z.unbekannt || z.ton === "schlecht" ? WORD_ANALYSE.unbekannt : z.ton === "warnung" ? WORD_ANALYSE.warnung : o2.farbe });

  const zwischentitel = (titel: string, w: number, zusatz?: string) =>
    p(lauf(titel) + (zusatz ? `<w:r><w:tab/></w:r>${lauf(zusatz, { farbe: WORD_ANALYSE.grau, stil: undefined })}` : ""), "kZwischentitel", `<w:tabs><w:tab w:val="clear" w:pos="10206"/><w:tab w:val="right" w:pos="${w}"/></w:tabs>`);

  const tabelle = (bl: Extract<EinfacherBlock, { art: "tabelle" }>, w: number): string => {
    const n = Math.max(bl.spalten.length, ...bl.zeilen.map((z) => z.length), 1);
    const erste = n === 1 ? w : Math.round(w * (n === 2 ? 0.62 : n <= 4 ? 0.4 : 0.28));
    const rest = n === 1 ? 0 : Math.floor((w - erste) / (n - 1));
    const b = (i: number) => (i === 0 ? erste : rest);
    const rechts = (i: number, z?: Zelle) => i > 0 && (istZahl(bl.spalten[i]?.typ) || istZahl(z?.typ));
    const zelle = (i: number, xml: string, rand = "") => `<w:tc><w:tcPr><w:tcW w:w="${b(i)}" w:type="dxa"/>${rand ? `<w:tcBorders>${rand}</w:tcBorders>` : ""}</w:tcPr>${xml}</w:tc>`;
    const mitKopf = bl.spalten.some((s) => s.titel);
    let xml = `<w:tbl><w:tblPr><w:tblStyle w:val="${k.kTabelle}"/><w:tblW w:w="${w}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="${mitKopf ? "0020" : "0000"}" w:firstRow="${mitKopf ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${Array.from({ length: n }, (_, i) => `<w:gridCol w:w="${b(i)}"/>`).join("")}</w:tblGrid>`;
    if (mitKopf)
      xml += `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${Array.from({ length: n }, (_, i) => zelle(i, p(lauf(bl.spalten[i]?.titel ?? ""), "kTabKopf", rechts(i) ? '<w:jc w:val="right"/>' : ""))).join("")}</w:tr>`;
    const zeile = (z: Zelle[], art: "zwischensumme" | "ergebnis" | null) => {
      const rand = art ? linie("top", 8, WORD_ANALYSE.linieDunkel) : "";
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: n }, (_, i) => {
        const c = z[i] ?? { text: "" };
        return zelle(i, p(zellLauf(c, { fett: !!art }), "kTabText", rechts(i, c) ? '<w:jc w:val="right"/>' : ""), rand);
      }).join("")}</w:tr>`;
    };
    bl.zeilen.forEach((z, i) => (xml += zeile(z, bl.zeilenArt?.[i] ?? null)));
    if (bl.summe) xml += zeile(bl.summe, "ergebnis");
    xml += "</w:tbl>";
    return (bl.titel ? zwischentitel(bl.titel, w, bl.titelZusatz) : "") + xml;
  };

  const diagramm = (dg: BerichtDiagramm, w: number, hoeheCm: number): string => {
    const nr = diagramme.length + 1;
    diagramme.push(wordDiagramm(dg, { basis: tword.diagrammBasis, veraenderung: tword.diagrammVeraenderung }, { akzent, ohneTitel: true, kurzeAchse: true }));
    const titel = diagrammTitel(dg);
    return (
      p(lauf(dg.titel), "kZwischentitel", '<w:spacing w:before="0" w:after="0"/>') +
      (dg.einheit ? p(lauf(fuelle(tk.inEinheit, { einheit: dg.einheit })), "kKachelZusatz", '<w:spacing w:after="0"/>') : "") +
      p(
        `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w * EMU_TWIP}" cy="${Math.round(hoeheCm * 360000)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${100 + nr}" name="${esc(`Diagramm ${nr}`)}" descr="${esc(titel)}"/><wp:cNvGraphicFramePr/>` +
          `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdDiagramm${nr}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
        "kText",
        '<w:spacing w:after="0"/>',
      ) +
      (dg.quelle ? p(lauf(fuelle(tword.abbildungQuelle, { quelle: dg.quelle })), "kFussnote", '<w:spacing w:before="0"/>') : "")
    );
  };

  const kacheln = (liste: Kachel[], w: number): string => {
    const jeZeile = 4;
    const breite = Math.floor(w / jeZeile);
    const zeilen: string[] = [];
    for (let i = 0; i < liste.length; i += jeZeile) {
      const teil = liste.slice(i, i + jeZeile);
      const oben = i === 0 ? linie("top", 12, WORD_ANALYSE.linieDunkel) : "";
      zeilen.push(
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: jeZeile }, (_, j) => {
          const x = teil[j];
          const rand = oben + linie("bottom", 4, WORD_ANALYSE.linie);
          if (!x) return tc(breite, "", { rand });
          const unten = [x.vorjahr ? lauf(x.vorjahr) : "", x.vorjahr && x.delta ? lauf(" · ") : "", x.delta ? lauf(x.delta.text, { fett: true, farbe: tonFarbe(x.delta.ton) }) : ""].join("");
          return tc(
            breite,
            p(punkt(x.ampel) + lauf(x.titel), "kKachelTitel") +
              p(x.wert.unbekannt ? lauf(x.wert.text, { kursiv: true, farbe: WORD_ANALYSE.unbekannt }) : lauf(x.wert.text), "kKachelWert") +
              p(unten || lauf(" "), "kKachelZusatz") +
              (x.zusatz ? p(lauf(x.zusatz), "kKachelZusatz") : ""),
            { rand, mar: [40, 0, 40, 170] },
          );
        }).join("")}</w:tr>`,
      );
    }
    return raster(Array(jeZeile).fill(breite), zeilen) + p("", "kText", '<w:spacing w:after="120"/>');
  };

  const band = (bl: Extract<Block, { art: "band" }>, seite: string): string => {
    const rechtsB = 3000;
    const linksB = KOMPAKT_SEITE.breite - rechtsB;
    const hell = aufgehellt(akzent, 0.75);
    textmarke++;
    const titel = p(`<w:bookmarkStart w:id="${textmarke}" w:name="${marke(seite)}"/>${lauf(bl.titel)}<w:bookmarkEnd w:id="${textmarke}"/>`, "kBandTitel");
    const links = p(lauf(bl.zeile, { farbe: hell }), "kBandZeile") + titel + p(lauf(bl.untertitel, { farbe: hell }), "kBandZeile", '<w:spacing w:after="0"/>');
    const rechts = (mitLogo ? p(bild("rIdLogo", 1, "Logo", logo!.groesse!, 1, 4), "kBandZeile", '<w:jc w:val="right"/>') : "") + p(lauf(bl.gross), "kBandGross") + p(lauf(bl.klein, { farbe: hell }), "kBandZeile", '<w:jc w:val="right"/><w:spacing w:after="0"/>');
    const zeile = `<w:tr>${tc(linksB, links, { fuellung: akzent, mar: [680, KOMPAKT_SEITE.rand, 450, 200], vAlign: "bottom" })}${tc(rechtsB, rechts, { fuellung: akzent, mar: [680, 0, 450, KOMPAKT_SEITE.rand], vAlign: "bottom" })}</w:tr>`;
    return raster([linksB, rechtsB], [zeile], { einzug: -KOMPAKT_SEITE.rand }) + p("", "kText", '<w:spacing w:after="200"/>');
  };

  const kasten = (bl: Extract<Block, { art: "kasten" }>, w: number, ctx: SeitenKontext): string => {
    if (bl.ton === "akzent") {
      // Titel links (ca. 30 mm), Inhalt rechts, helle Akzentfläche
      const tb = 1900;
      const fl = aufgehellt(akzent, 0.88);
      const zeile = `<w:tr>${tc(tb, p(lauf(bl.titel, { farbe: akzent }), "kZwischentitel", '<w:spacing w:before="0"/>'), { fuellung: fl, mar: [220, 280, 220, 120] })}${tc(w - tb, bloecke(bl.bloecke, w - tb - 400, ctx), { fuellung: fl, mar: [220, 120, 160, 280] })}</w:tr>`;
      return raster([tb, w - tb], [zeile]) + p("", "kText", '<w:spacing w:after="0"/>');
    }
    if (bl.ton === "luecke") {
      const zeile = `<w:tr>${tc(w, p(lauf(bl.titel), "kKastenTitel", "") + bloecke(bl.bloecke, w - 560, ctx), { fuellung: WORD_ANALYSE.lueckeFlaeche, rand: linie("left", 20, WORD_ANALYSE.warnung), mar: [160, 280, 160, 280] })}</w:tr>`;
      return raster([w], [zeile]) + p("", "kText", '<w:spacing w:after="0"/>');
    }
    // Seitenspalte: Titel, Inhalt, Abstand
    return p(lauf(bl.titel, { fett: true }), "kText", '<w:keepNext/><w:spacing w:before="0" w:after="80"/>') + bloecke(bl.bloecke, w, ctx) + p("", "kText", '<w:spacing w:after="200"/>');
  };

  const spalten = (bl: Extract<Block, { art: "spalten" }>, w: number, ctx: SeitenKontext): string => {
    const abstand = bl.verhaeltnis === "brief" ? 500 : SPALTEN_ABSTAND;
    const lb = bl.verhaeltnis === "brief" ? Math.round((w - abstand) * 0.66) : Math.floor((w - abstand) / 2);
    const rb = w - abstand - lb;
    const rechtsRand = bl.verhaeltnis === "brief" ? linie("left", 4, WORD_ANALYSE.linie) : "";
    const zeile = `<w:tr>${tc(lb, bloecke(bl.links, lb, ctx), { vAlign: "top" })}${tc(abstand, "")}${tc(rb, bloecke(bl.rechts, bl.verhaeltnis === "brief" ? rb - 300 : rb, ctx), { vAlign: "top", rand: rechtsRand, mar: bl.verhaeltnis === "brief" ? [0, 300, 0, 0] : undefined })}</w:tr>`;
    return raster([lb, abstand, rb], [zeile]) + p("", "kText", '<w:spacing w:after="120"/>');
  };

  /** Bankauflagen: Name und Ist links, Balken mit roter Grenzlinie in der Mitte, Puffer-Satz rechts */
  const auflagen = (bl: Extract<Block, { art: "auflagen" }>, w: number): string => {
    const b1 = Math.round(w * 0.3);
    const b2 = Math.round(w * 0.36);
    const b3 = w - b1 - b2;
    const balken = (ist: number, grenze: number, ampel: Ampel | null) => {
      // Abschnitte bis zur kleineren und zur größeren Marke; gefüllt bis Ist, rote Linie an der Grenze
      const marken = [...new Set([ist, grenze].map((x) => Math.max(0.01, Math.min(0.99, x))))].sort((x, y) => x - y);
      const grenzen = [0, ...marken, 1];
      const breiten = grenzen.slice(1).map((x, i) => Math.max(20, Math.round((x - grenzen[i]) * (b2 - 120))));
      const zellen = breiten.map((bw, i) => {
        const ende = grenzen[i + 1];
        const voll = ende <= Math.max(0.01, Math.min(0.99, ist)) + 1e-9;
        const rand = Math.abs(ende - Math.max(0.01, Math.min(0.99, grenze))) < 1e-9 ? linie("right", 18, WORD_ANALYSE.unbekannt) : "";
        return tc(bw, "", { fuellung: voll ? (ampel ? ampelFarbe(ampel) : akzent) : WORD_ANALYSE.flaecheGrau, rand });
      });
      return raster(breiten, [`<w:tr><w:trPr><w:trHeight w:val="170" w:hRule="exact"/></w:trPr>${zellen.join("")}</w:tr>`]);
    };
    const zeilen = bl.zeilen.map(
      (z) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tc(b1, p(punkt(z.ampel) + lauf(z.name, { fett: true }), "kTabText") + p(zellLauf(z.ist) + lauf(` · ${tk.finanzierung.grenze} ${z.grenze.text}`, { farbe: WORD_ANALYSE.grau }), "kTabText"), { rand: linie("bottom", 4, WORD_ANALYSE.linie), mar: [60, 0, 60, 100] })}` +
        `${tc(b2, balken(z.balkenIst, z.balkenGrenze, z.ampel), { rand: linie("bottom", 4, WORD_ANALYSE.linie), mar: [120, 60, 60, 60], vAlign: "center" })}${tc(b3, p(lauf(z.satz), "kTabText"), { rand: linie("bottom", 4, WORD_ANALYSE.linie), mar: [60, 100, 60, 0], vAlign: "center" })}</w:tr>`,
    );
    return (bl.titel ? zwischentitel(bl.titel, w) : "") + raster([b1, b2, b3], zeilen) + p("", "kText", '<w:spacing w:after="80"/>');
  };

  /** Termine mit Monatsband: Datum, Text, zwölf Felder (betroffene Monate in Akzentfarbe) */
  const termine = (bl: Extract<Block, { art: "termine" }>, w: number): string => {
    const b1 = 1100;
    const feldB = 150;
    const b3 = feldB * 12;
    const b2 = w - b1 - b3;
    const band = (monate: number[] | null) =>
      raster(
        Array(12).fill(feldB),
        [
          `<w:tr><w:trPr><w:trHeight w:val="${monate ? 150 : 200}" w:hRule="exact"/></w:trPr>${Array.from({ length: 12 }, (_, i) =>
            monate ? tc(feldB, "", { fuellung: monate.includes(i + 1) ? akzent : WORD_ANALYSE.flaecheGrau, rand: linie("right", 8, "FFFFFF") }) : tc(feldB, p(lauf(bl.monate[i] ?? ""), "kKachelZusatz", '<w:jc w:val="center"/><w:spacing w:after="0"/>')),
          ).join("")}</w:tr>`,
        ],
      );
    const zeilen = [
      `<w:tr>${tc(b1, "")}${tc(b2, "")}${tc(b3, band(null))}</w:tr>`,
      ...bl.zeilen.map((z) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tc(b1, p(lauf(z.wann, { fett: true, farbe: akzent }), "kTabText"), { rand: linie("bottom", 4, WORD_ANALYSE.linie), vAlign: "center" })}${tc(b2, p(lauf(z.text), "kTabText"), { rand: linie("bottom", 4, WORD_ANALYSE.linie), mar: [0, 80, 0, 80], vAlign: "center" })}${tc(b3, band(z.monate), { rand: linie("bottom", 4, WORD_ANALYSE.linie), vAlign: "center" })}</w:tr>`),
    ];
    return (bl.titel ? zwischentitel(bl.titel, w) : "") + raster([b1, b2, b3], zeilen) + p("", "kText", '<w:spacing w:after="80"/>');
  };

  const punkte = (bl: Extract<Block, { art: "punkte" }>) =>
    (bl.titel ? p(lauf(bl.titel, { fett: true }), "kText") : "") +
    bl.punkte.map((x) => p(punkt(x.ampel) + (x.fett ? lauf(`${x.fett}: `, { fett: true }) : "") + lauf(x.text), "kTabText", '<w:spacing w:after="60"/><w:ind w:left="200" w:hanging="200"/>')).join("");

  const verzeichnis = (bl: Extract<Block, { art: "verzeichnis" }>, w: number, ctx: SeitenKontext) =>
    p(lauf(bl.titel, { fett: true }), "kText", '<w:keepNext/><w:spacing w:after="80"/>') +
    bl.eintraege
      .filter((x) => ctx.seitenNr.has(x.id))
      .map((x) => p(lauf(x.titel) + "<w:r><w:tab/></w:r>" + feld(`PAGEREF ${marke(x.id)} \\h`, String(ctx.seitenNr.get(x.id))), "kVerzeichnis", `<w:tabs><w:tab w:val="clear" w:pos="3000"/><w:tab w:val="right" w:leader="dot" w:pos="${w}"/></w:tabs>`))
      .join("");

  /** Text mit eingesetzten Werten; Lücken gelb, unbekannte Verweise rot */
  const textLaeufe = (roh: string, o2: LaufArt = {}) =>
    ersetzeVerweise(roh, fakten, lueckeText)
      .map((x) => lauf(x.text, x.luecke ? { ...o2, stil: k.luecke, marker: true } : x.fehler ? { ...o2, farbe: WORD_ANALYSE.unbekannt } : o2))
      .join("");
  const ohneText = () => p(lauf(tk.ohneText, { kursiv: true, farbe: WORD_ANALYSE.grau }), "kText");

  const textstelle = (bl: Extract<Block, { art: "textstelle" }>, ctx: SeitenKontext): string => {
    const tx = ctx.text;
    if (bl.stelle === "saetze") {
      if (!tx || !tx.saetze.length) return ohneText();
      return tx.saetze.map((s, i) => p(lauf(`${i + 1}  `, { fett: true, farbe: akzent }) + textLaeufe(s), "kText", '<w:spacing w:after="60"/><w:ind w:left="240" w:hanging="240"/>')).join("");
    }
    const teile: string[] = [p(lauf(tk.brief.anrede), "kBrief")];
    if (!tx || !tx.briefErster) teile.push(ohneText());
    else {
      teile.push(p(textLaeufe(tx.briefErster), "kBriefHervorhebung"));
      for (const a of tx.brief) teile.push(p(textLaeufe(a), "kBrief"));
    }
    const gruss = bl.gruss ?? [];
    gruss.forEach((g, i) => teile.push(p(lauf(g, i === 1 ? { kursiv: true } : i >= 2 ? { farbe: WORD_ANALYSE.grau } : {}), i >= 2 ? "kTabText" : "kBrief", i === 0 ? '<w:keepNext/><w:spacing w:before="120" w:after="200"/>' : '<w:keepNext/><w:spacing w:after="40"/>')));
    return teile.join("");
  };

  interface SeitenKontext {
    text: ReturnType<typeof zerlegeKompaktText> | null;
    seitenNr: Map<string, number>;
  }

  const block = (bl: Block, w: number, ctx: SeitenKontext, seite: string): string => {
    switch (bl.art) {
      case "band":
        return band(bl, seite);
      case "kacheln":
        return kacheln(bl.kacheln, w);
      case "spalten":
        return spalten(bl, w, ctx);
      case "kasten":
        return kasten(bl, w, ctx);
      case "punkte":
        return punkte(bl);
      case "textstelle":
        return textstelle(bl, ctx);
      case "verzeichnis":
        return verzeichnis(bl, w, ctx);
      case "fussnote":
        return p(lauf(bl.text), "kFussnote");
      case "auflagen":
        return auflagen(bl, w);
      case "termine":
        return termine(bl, w);
      case "diagramm":
        return diagramm(bl.diagramm, w, w < TB * 0.6 ? 5.2 : 6.5);
      case "tabelle":
        return tabelle(bl, w);
      case "text":
        return p(lauf(bl.text, bl.ton === "warnung" ? { farbe: WORD_ANALYSE.unbekannt } : bl.ton === "hinweis" ? { kursiv: true, farbe: WORD_ANALYSE.grau } : {}), "kText");
      case "angaben":
        return tabelle({ art: "tabelle", spalten: [{ titel: "" }, { titel: "" }], zeilen: bl.zeilen.map((z) => [{ text: z.label }, z.wert]) }, w);
    }
  };
  let aktuelleSeite = "";
  const bloecke = (liste: readonly Block[], w: number, ctx: SeitenKontext) => liste.map((b) => block(b, w, ctx, aktuelleSeite)).join("");

  // ── Seiten ───────────────────────────────────────────────────────────
  const seiten = inhalt.abschnitte.filter((a) => istKompaktSeite(a.id));
  const seitenNr = new Map(seiten.map((a, i) => [a.id, i + 1]));
  const jahr = (inhalt.analyse?.zeitraum.bis ?? inhalt.stichtag).slice(0, 4);
  const halbjahr = inhalt.analyse?.art === "HALBJAHRESBERICHT";
  const sectPr = (erste: boolean) =>
    `<w:sectPr>${entwurf ? '<w:headerReference w:type="default" r:id="rIdKopf"/>' : ""}<w:footerReference w:type="default" r:id="rIdFuss"/><w:type w:val="nextPage"/><w:pgSz w:w="${KOMPAKT_SEITE.breite}" w:h="${KOMPAKT_SEITE.hoehe}"/>` +
    `<w:pgMar w:top="${erste ? 0 : KOMPAKT_SEITE.rand}" w:right="${KOMPAKT_SEITE.rand}" w:bottom="${KOMPAKT_SEITE.rand + 200}" w:left="${KOMPAKT_SEITE.rand}" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr>`;

  const koerper: string[] = [];
  seiten.forEach((a, i) => {
    aktuelleSeite = a.id;
    const seite = a.id as KompaktSeite;
    const roh = inhalt.texte?.[a.id]?.text ?? null;
    const ctx: SeitenKontext = { text: roh ? zerlegeKompaktText(seite, roh, faktListe) : null, seitenNr };
    const teile: string[] = [];
    if (!a.bloecke.some((b) => b.art === "band")) {
      // Seitenkopf: Thema (klein), Überschrift (KI, sonst Titel der Seite), Einleitung
      textmarke++;
      const ueberschrift = ctx.text?.ueberschrift ? textLaeufe(ctx.text.ueberschrift) : lauf(a.titel);
      teile.push(p(lauf(a.titel), "kKicker"));
      teile.push(p(`<w:bookmarkStart w:id="${textmarke}" w:name="${marke(a.id)}"/>${ueberschrift}<w:bookmarkEnd w:id="${textmarke}"/>`, "kTitel", '<w:spacing w:after="200"/>'));
      if (ctx.text?.einleitung) teile.push(p(textLaeufe(ctx.text.einleitung), "kEinleitung"));
    }
    teile.push(bloecke(a.bloecke, TB, ctx));
    const letzte = i === seiten.length - 1;
    koerper.push(letzte ? teile.join("") : `${teile.join("")}<w:p><w:pPr>${st("kText")}<w:spacing w:after="0" w:line="20" w:lineRule="exact"/>${sectPr(i === 0)}</w:pPr></w:p>`);
    if (letzte) koerper.push(sectPr(i === 0));
  });
  if (!seiten.length) koerper.push(p(lauf(tk.ohneText), "kText"), sectPr(false));
  const dokument = `${XML_KOPF}<w:document ${NS}><w:body>${koerper.join("")}</w:body></w:document>`;

  // ── Kopf (nur Wasserzeichen im Entwurf) und Fußzeile ─────────────────
  const kopf = `${XML_KOPF}<w:hdr ${NS}>${absatz(wasserzeichen(tword.wasserzeichen), `<w:pStyle w:val="${k.kopfzeile}"/>`)}</w:hdr>`;
  const umfang = inhalt.analyse?.gesellschaften.length === 1 ? inhalt.analyse.gesellschaften[0].name : inhalt.umfang;
  const links = fuelle(tk.fusszeile, { umfang, bericht: inhalt.titel, jahr: halbjahr ? fuelle(tk.halbjahrKurz, { jahr }) : jahr });
  const [vorSeite, zwischen, nachSeiten] = (() => {
    const s = tk.fusszeileSeite;
    const a = s.indexOf("{seite}");
    const b = s.indexOf("{seiten}");
    return [s.slice(0, a), s.slice(a + 7, b), s.slice(b + 8)];
  })();
  const fuss = `${XML_KOPF}<w:ftr ${NS}>${absatz(
    `${lauf(links)}<w:r><w:tab/></w:r>${lauf(vorSeite)}${feld("PAGE", "1")}${lauf(zwischen)}${feld("NUMPAGES", String(seiten.length))}${nachSeiten ? lauf(nachSeiten) : ""}`,
    `<w:pStyle w:val="${k.fusszeile}"/><w:pBdr>${linie("top", 4, WORD_ANALYSE.linie).replace('w:space="0"', 'w:space="4"')}</w:pBdr><w:tabs><w:tab w:val="clear" w:pos="9072"/><w:tab w:val="right" w:pos="${TB}"/></w:tabs>`,
  )}</w:ftr>`;

  const einstellungen = `${XML_KOPF}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/><w:defaultTabStop w:val="708"/><w:hyphenationZone w:val="425"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

  // ── Paket ──────────────────────────────────────────────────────────────
  const fertig = await Promise.all(diagramme);
  const mitnehmen = ["word/theme/theme1.xml", "word/fontTable.xml"].filter((x) => vorlage?.has(x));
  const typ: Record<string, string> = {
    "word/theme/theme1.xml": "application/vnd.openxmlformats-officedocument.theme+xml",
    "word/fontTable.xml": "application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml",
  };
  const bezug: Record<string, string> = { "word/theme/theme1.xml": "theme", "word/fontTable.xml": "fontTable" };
  const ct = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const typen =
    `${XML_KOPF}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${fertig.length ? '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>' : ""}` +
    `<Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${ct}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${ct}.settings+xml"/>` +
    `${entwurf ? `<Override PartName="/word/header1.xml" ContentType="${ct}.header+xml"/>` : ""}<Override PartName="/word/footer1.xml" ContentType="${ct}.footer+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `${fertig.map((_, i) => `<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join("")}` +
    `${mitnehmen.map((x) => `<Override PartName="/${x}" ContentType="${typ[x]}"/>`).join("")}</Types>`;
  const rels = `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const dokRels =
    `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStile" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rIdNummern" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rIdEinstellungen" Type="${REL}/settings" Target="settings.xml"/>` +
    `${entwurf ? `<Relationship Id="rIdKopf" Type="${REL}/header" Target="header1.xml"/>` : ""}<Relationship Id="rIdFuss" Type="${REL}/footer" Target="footer1.xml"/>` +
    `${mitLogo ? `<Relationship Id="rIdLogo" Type="${REL}/image" Target="media/logo.${logoEndung}"/>` : ""}` +
    `${fertig.map((_, i) => `<Relationship Id="rIdDiagramm${i + 1}" Type="${REL}/chart" Target="charts/chart${i + 1}.xml"/>`).join("")}` +
    `${mitnehmen.map((x, i) => `<Relationship Id="rIdVorlage${i + 1}" Type="${REL}/${bezug[x]}" Target="${x.slice(5)}"/>`).join("")}</Relationships>`;
  const datum = new Date(inhalt.erstelltAm).toISOString().replace(/\.\d{3}Z$/, "Z");
  const kern = `${XML_KOPF}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(`${inhalt.titel} ${inhalt.umfang}`)}</dc:title><dc:creator>${esc(inhalt.erstelltVon)}</dc:creator><dc:language>de-DE</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${datum}</dcterms:created></cp:coreProperties>`;
  const app = `${XML_KOPF}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${esc(mk?.name ?? inhalt.mandant)}</Application></Properties>`;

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
    ...(entwurf ? [eintrag("word/header1.xml", kopf)] : []),
    eintrag("word/footer1.xml", fuss),
    ...(mitLogo ? [eintrag(`word/media/logo.${logoEndung}`, logo!.daten, false)] : []),
    ...fertig.flatMap((dg, i) => [
      eintrag(`word/charts/chart${i + 1}.xml`, dg.xml),
      eintrag(
        `word/charts/_rels/chart${i + 1}.xml.rels`,
        `${XML_KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdMappe" Type="${REL}/package" Target="../embeddings/Microsoft_Excel_Worksheet${i + 1}.xlsx"/></Relationships>`,
      ),
      eintrag(`word/embeddings/Microsoft_Excel_Worksheet${i + 1}.xlsx`, dg.mappe, false),
    ]),
    ...mitnehmen.map((x) => eintrag(x, vorlage!.get(x)!)),
  ]);
}
