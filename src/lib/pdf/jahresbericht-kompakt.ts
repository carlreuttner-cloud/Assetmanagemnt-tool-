/**
 * PDF der Kompaktform (Prompt 11): gleicher Seitenplan wie Word (docx/kompakt.ts), jede Seite des
 * Berichts eine eigene Seite A4 hoch, Ränder 15 mm, Fußzeile „Gesellschaft · Jahresbericht 2026“ links
 * und „Seite x / y“ rechts. Titel serif (Times), Text serifenlos (Helvetica). Diagramme als einfache
 * Vektorgrafik (Säulen, gestapelte Säulen, Linien, Wasserfall); Kacheln, Kästen, Bankauflagen-Balken
 * und Monatsband wie in Word. Bis zur Freigabe „Entwurf“ quer über jeder Seite.
 *
 * Zahlen kommen ausschließlich aus dem Bericht; die Ausgabe kürzt Texte nach den Platzregeln
 * (kompakt-text.ts), rechnet aber nichts. Passt eine Seite trotzdem nicht, geht sie auf einer
 * Folgeseite weiter (statt Inhalt abzuschneiden).
 */
import "server-only";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { fuelle, type Texte } from "@/i18n";
import { diagrammAlsTabelle, type Ampel, type BerichtDiagramm, type BerichtInhalt, type BerichtStatusAngabe, type Block, type EinfacherBlock, type Kachel, type Zelle } from "@/lib/bericht";
import { einpassen, farbeAlsRgb } from "@/lib/branding";
import type { Marke } from "@/lib/daten/branding";
import { WORD_ANALYSE } from "@/lib/farben";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { istKompaktSeite, type KompaktSeite } from "@/lib/analyse/arten";
import { zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import { ersetzeVerweise } from "@/lib/analyse/text";
import type { Fakt } from "@/lib/analyse/fakten";
import { aufgehellt } from "@/lib/docx/kompakt";
import { diagrammTitel, tonFarbe } from "@/lib/docx/diagramm";
import { A4, pdfText } from "./schreiber";

const MM = 72 / 25.4;
export const KOMPAKT_PDF_RAND = 15 * MM;
const RAND = KOMPAKT_PDF_RAND;
const TB = A4.breite - 2 * RAND;
const UNTEN = RAND + 14;
const SPALTEN_ABSTAND = 14;

const hex = (h: string): RGB => {
  const { r, g, b } = farbeAlsRgb(h.startsWith("#") ? h : `#${h}`);
  return rgb(r, g, b);
};
const C = {
  text: hex(WORD_ANALYSE.text),
  grau: hex(WORD_ANALYSE.grau),
  linie: hex(WORD_ANALYSE.linie),
  linieDunkel: hex(WORD_ANALYSE.linieDunkel),
  rot: hex(WORD_ANALYSE.unbekannt),
  gelb: hex(WORD_ANALYSE.warnung),
  gruen: hex(WORD_ANALYSE.gut),
  flaeche: hex(WORD_ANALYSE.flaecheGrau),
  luecke: hex(WORD_ANALYSE.lueckeFlaeche),
  markiert: rgb(1, 0.94, 0.6),
  weiss: rgb(1, 1, 1),
};
const ampelFarbe = (a: Ampel) => (a === "gruen" ? C.gruen : a === "gelb" ? C.gelb : C.rot);
const istZahl = (typ?: string) => !!typ && typ !== "text" && typ !== "datum";

/** Ein Wort mit Schrift und Farbe (für Text mit eingesetzten Werten und Lücken). */
interface Lauf {
  text: string;
  font?: PDFFont;
  farbe?: RGB;
  markiert?: boolean;
}

export async function kompaktPdf(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, marke?: Marke | null): Promise<Uint8Array> {
  const tk = t.analysen.kompakt;
  const tword = t.analysen.word;
  const doc = await PDFDocument.create();
  doc.setTitle(pdfText(`${inhalt.titel} ${inhalt.umfang}`));
  doc.setCreator("Immobilien-Portfolio");
  doc.setCreationDate(new Date(inhalt.erstelltAm));
  const F = {
    normal: await doc.embedFont(StandardFonts.Helvetica),
    fett: await doc.embedFont(StandardFonts.HelveticaBold),
    kursiv: await doc.embedFont(StandardFonts.HelveticaOblique),
    serif: await doc.embedFont(StandardFonts.TimesRomanBold),
  };
  const akzentHex = (marke?.farbe ?? `#${WORD_ANALYSE.akzent}`).replace("#", "").toUpperCase();
  const akzent = hex(akzentHex);
  const akzentHell = hex(aufgehellt(akzentHex, 0.88));
  const bandHell = hex(aufgehellt(akzentHex, 0.75));
  const logo = marke?.logo ? (marke.logo.mime === "image/png" ? await doc.embedPng(marke.logo.daten) : await doc.embedJpg(marke.logo.daten)) : null;

  const faktListe: Fakt[] = inhalt.fakten ?? [];
  const fakten = new Map(faktListe.map((x) => [x.id, x]));
  const lueckeText = (x: Fakt) => fuelle(tword.luecke, { was: [x.bezeichnung, x.zeitraum, x.fehlt].filter(Boolean).join(", ") });

  // ── Satzzustand ───────────────────────────────────────────────────────
  const seiten: PDFPage[] = [];
  let seite!: PDFPage;
  let y = 0;
  /** false = nur messen (Höhe ermitteln), nichts zeichnen */
  let zeichnen = true;
  const neueSeite = (oben = RAND) => {
    seite = doc.addPage([A4.breite, A4.hoehe]);
    seiten.push(seite);
    y = A4.hoehe - oben;
  };
  const messe = (fn: () => void): number => {
    const [y0, z0] = [y, zeichnen];
    zeichnen = false;
    fn();
    const h = y0 - y;
    [y, zeichnen] = [y0, z0];
    return h;
  };

  // ── Grundformen ───────────────────────────────────────────────────────
  const breite = (text: string, font: PDFFont, groesse: number) => font.widthOfTextAtSize(pdfText(text), groesse);
  const schreib = (text: string, x: number, grundlinie: number, groesse: number, font: PDFFont = F.normal, farbe: RGB = C.text) => {
    if (zeichnen && text) seite.drawText(pdfText(text), { x, y: grundlinie, size: groesse, font, color: farbe });
  };
  const rechtsbuendig = (text: string, xRechts: number, grundlinie: number, groesse: number, font: PDFFont = F.normal, farbe: RGB = C.text) => schreib(text, xRechts - breite(text, font, groesse), grundlinie, groesse, font, farbe);
  const rechteck = (x: number, yUnten: number, w: number, h: number, farbe: RGB) => {
    if (zeichnen && w > 0 && h > 0) seite.drawRectangle({ x, y: yUnten, width: w, height: h, color: farbe });
  };
  const strich = (x1: number, y1: number, x2: number, y2: number, dicke: number, farbe: RGB, gestrichelt = false) => {
    if (zeichnen) seite.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: dicke, color: farbe, ...(gestrichelt ? { dashArray: [3, 2] } : {}) });
  };
  const punktKreis = (x: number, yMitte: number, r: number, farbe: RGB) => {
    if (zeichnen) seite.drawCircle({ x, y: yMitte, size: r, color: farbe });
  };
  /** Text auf eine Zeile kürzen (Platzregel: kürzen, nicht umbrechen) */
  const einzeilig = (text: string, w: number, font: PDFFont, groesse: number) => {
    if (breite(text, font, groesse) <= w) return text;
    let s = text;
    while (s.length > 1 && breite(`${s}…`, font, groesse) > w) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };

  /** Fließtext aus Läufen mit Umbruch; y rückt um die Zeilen vor. */
  const laeufe = (teile: Lauf[], x: number, w: number, groesse: number, o: { zeilenhoehe?: number; nachher?: number; einzug?: number } = {}) => {
    const zh = groesse * (o.zeilenhoehe ?? 1.38);
    const woerter: Array<Lauf & { font: PDFFont; farbe: RGB; breite: number; umbruch?: boolean }> = [];
    for (const l of teile) {
      const font = l.font ?? F.normal;
      const farbe = l.farbe ?? C.text;
      pdfText(l.text)
        .split(/(\n| )/)
        .forEach((w2) => {
          if (w2 === "\n") woerter.push({ text: "", font, farbe, breite: 0, umbruch: true });
          else if (w2 === " ") woerter.push({ text: " ", font, farbe, breite: font.widthOfTextAtSize(" ", groesse), markiert: l.markiert });
          else if (w2) woerter.push({ text: w2, font, farbe, breite: font.widthOfTextAtSize(w2, groesse), markiert: l.markiert });
        });
    }
    const zeilen: Array<typeof woerter> = [[]];
    let belegt = 0;
    const einzug = o.einzug ?? 0;
    for (const w2 of woerter) {
      const verfuegbar = w - (zeilen.length > 1 ? einzug : 0);
      if (w2.umbruch) {
        zeilen.push([]);
        belegt = 0;
        continue;
      }
      if (w2.text === " " && belegt === 0) continue;
      if (belegt + w2.breite > verfuegbar && belegt > 0 && w2.text !== " ") {
        const z = zeilen[zeilen.length - 1];
        while (z.length && z[z.length - 1].text === " ") z.pop();
        zeilen.push([]);
        belegt = 0;
      }
      zeilen[zeilen.length - 1].push(w2);
      belegt += w2.breite;
    }
    zeilen.forEach((z, i) => {
      let cx = x + (i > 0 ? einzug : 0);
      const grund = y - groesse;
      for (const w2 of z) {
        if (w2.markiert) rechteck(cx, grund - groesse * 0.25, w2.breite, groesse * 1.15, C.markiert);
        if (w2.text.trim()) schreib(w2.text, cx, grund, groesse, w2.font, w2.farbe);
        cx += w2.breite;
      }
      y -= zh;
    });
    y -= o.nachher ?? 3;
  };
  const absatz = (text: string, x: number, w: number, groesse: number, o: { font?: PDFFont; farbe?: RGB; nachher?: number; zeilenhoehe?: number } = {}) =>
    laeufe([{ text, font: o.font, farbe: o.farbe }], x, w, groesse, { nachher: o.nachher, zeilenhoehe: o.zeilenhoehe });
  /** Text mit Verweisen [[F…]]: Werte eingesetzt, Lücken gelb markiert, unbekannte Verweise rot */
  const verweisLaeufe = (roh: string, o: { font?: PDFFont; farbe?: RGB } = {}): Lauf[] =>
    ersetzeVerweise(roh, fakten, lueckeText).map((x) => ({ text: x.text, font: o.font, farbe: x.fehler ? C.rot : o.farbe, markiert: x.luecke }));

  const zellFarbe = (z: Zelle): RGB | undefined => (z.unbekannt || z.ton === "schlecht" ? C.rot : z.ton === "warnung" ? C.gelb : z.ton === "gut" ? C.gruen : undefined);
  const zellFont = (z: Zelle, fett = false) => (z.unbekannt ? F.kursiv : z.fett || fett ? F.fett : F.normal);

  const zwischentitel = (titel: string, x: number, w: number, zusatz?: string) => {
    y -= 4;
    schreib(einzeilig(titel, w * (zusatz ? 0.62 : 1), F.fett, 9), x, y - 9, 9, F.fett);
    if (zusatz) rechtsbuendig(zusatz, x + w, y - 9, 7, F.normal, C.grau);
    y -= 14;
  };

  // ── Bausteine ─────────────────────────────────────────────────────────
  const tabelle = (b: Extract<EinfacherBlock, { art: "tabelle" }>, x: number, w: number) => {
    if (b.titel) zwischentitel(b.titel, x, w, b.titelZusatz);
    const n = Math.max(b.spalten.length, ...b.zeilen.map((z) => z.length), 1);
    const erste = n === 1 ? w : w * (n === 2 ? 0.62 : n <= 4 ? 0.4 : 0.28);
    const rest = n === 1 ? 0 : (w - erste) / (n - 1);
    const bx = (i: number) => x + (i === 0 ? 0 : erste + (i - 1) * rest);
    const bw = (i: number) => (i === 0 ? erste : rest);
    const rechts = (i: number, z?: Zelle) => i > 0 && (istZahl(b.spalten[i]?.typ) || istZahl(z?.typ));
    const gr = 7.6;
    if (b.spalten.some((s) => s.titel)) {
      for (let i = 0; i < n; i++) {
        const s = einzeilig(b.spalten[i]?.titel ?? "", bw(i) - 4, F.normal, 6.8);
        if (rechts(i)) rechtsbuendig(s, bx(i) + bw(i) - 2, y - 8, 6.8, F.normal, C.grau);
        else schreib(s, bx(i) + (i ? 2 : 0), y - 8, 6.8, F.normal, C.grau);
      }
      y -= 11;
      strich(x, y, x + w, y, 0.6, C.linie);
    }
    const zeile = (z: Zelle[], art: "zwischensumme" | "ergebnis" | null) => {
      if (art) strich(x, y, x + w, y, art === "ergebnis" ? 0.9 : 0.6, C.linieDunkel);
      for (let i = 0; i < n; i++) {
        const c = z[i] ?? { text: "" };
        const font = zellFont(c, !!art);
        const s = einzeilig(c.text, bw(i) - 4, font, gr);
        if (rechts(i, c)) rechtsbuendig(s, bx(i) + bw(i) - 2, y - gr - 2, gr, font, zellFarbe(c) ?? C.text);
        else schreib(s, bx(i) + (i ? 2 : 0), y - gr - 2, gr, font, zellFarbe(c) ?? C.text);
      }
      y -= gr + 6;
      if (!art) strich(x, y, x + w, y, 0.3, C.linie);
    };
    b.zeilen.forEach((z, i) => zeile(z, b.zeilenArt?.[i] ?? null));
    if (b.summe) zeile(b.summe, "ergebnis");
    y -= 6;
  };

  /** Kurzform für Achsen und Werte (Beträge in Tsd./Mio.) */
  const kurz = (d: BerichtDiagramm, zahlWert: number) => {
    // nur zur Beschriftung (wie das Zahlenformat in Word): Werte kommen als Text aus dem Bericht
    const v = dezimal(zahlWert.toFixed(4));
    if (d.typ === "prozent") return `${f.zahl(v, 1)} %`;
    if (d.typ === "faktor") return f.zahl(v, 2);
    if (d.typ && d.typ !== "betrag") return f.zahl(v, 0);
    const a = v.abs();
    return a.gte(1_000_000) ? `${f.zahl(v.dividedBy(1_000_000), 1)} Mio.` : a.gte(1000) ? `${f.zahl(v.dividedBy(1000), 0)} Tsd.` : f.zahl(v, 0);
  };

  const diagramm = (d: BerichtDiagramm, x: number, w: number) => {
    const hoehe = w < TB * 0.6 ? 120 : 140;
    schreib(einzeilig(d.titel, w, F.fett, 9), x, y - 9, 9, F.fett);
    y -= 12;
    if (d.einheit) {
      schreib(fuelle(tk.inEinheit, { einheit: d.einheit }), x, y - 7, 7, F.normal, C.grau);
      y -= 10;
    }
    if (d.art !== "saeulen" && d.art !== "linie" && d.art !== "wasserfall") {
      tabelle(diagrammAlsTabelle(d, f, t.berichtswesen.unbekanntWert), x, w);
      return;
    }
    const zahl = (s: string | null | undefined) => (s == null ? null : Number(s));
    const reihen = d.reihen.map((r) => r.werte.map(zahl));
    const nx = d.x.length;
    // Wasserfall: Säule von–bis je Punkt (Summen stehen auf 0)
    const wasser: Array<[number, number] | null> = [];
    if (d.art === "wasserfall") {
      let laufend = 0;
      const summen = new Set(d.summen ?? []);
      reihen[0].forEach((v, i) => {
        if (v === null) return wasser.push(null);
        if (summen.has(i)) {
          laufend = v;
          wasser.push([0, v]);
        } else {
          wasser.push([laufend, laufend + v]);
          laufend += v;
        }
      });
    }
    const gestapelt = d.art === "saeulen" && !!d.gestapelt;
    const werte: number[] = [0];
    if (d.art === "wasserfall") wasser.forEach((p) => p && werte.push(...p));
    else if (gestapelt) for (let i = 0; i < nx; i++) werte.push(reihen.reduce((s, r) => s + Math.max(0, r[i] ?? 0), 0));
    else reihen.forEach((r) => r.forEach((v) => v !== null && werte.push(v)));
    let min = Math.min(...werte);
    let max = Math.max(...werte);
    if (d.art === "linie") {
      const nur = reihen.flat().filter((v): v is number => v !== null);
      if (nur.length) {
        min = Math.min(...nur);
        max = Math.max(...nur);
        const luft = max === min ? Math.abs(max) * 0.1 + 1 : (max - min) * 0.12;
        min = min >= 0 ? Math.max(0, min - luft) : min - luft;
        max += luft;
      }
    }
    if (max === min) max = min + 1;
    const legende = !d.ohneLegende && d.reihen.length > 1;
    const links = x + 38;
    const rechts = x + w - 4;
    const oben = y - (d.werteZeigen ? 10 : 4);
    // Beschriftungen mit „ · “ (z. B. „2025 · LTV 61 %“) zweizeilig
    const zweizeilig = d.x.some((l) => l.includes(" · "));
    const unten = y - hoehe + 14 + (legende ? 12 : 0) + (zweizeilig ? 7 : 0);
    const py = (v: number) => unten + ((v - min) / (max - min)) * (oben - unten);
    // Raster mit drei Linien und Beschriftung links
    for (let i = 0; i <= 2; i++) {
      const v = min + ((max - min) * i) / 2;
      strich(links, py(v), rechts, py(v), 0.3, C.linie);
      rechtsbuendig(kurz(d, v), links - 3, py(v) - 2.5, 6, F.normal, C.grau);
    }
    if (min < 0 && max > 0) strich(links, py(0), rechts, py(0), 0.6, C.grau);
    const schritt = (rechts - links) / Math.max(1, nx);
    const farbeReihe = (j: number) => (d.reihenTon?.[j] ? hex(tonFarbe(d.reihenTon[j]!, akzentHex)) : hex(WORD_ANALYSE.diagramm[(d.art === "wasserfall" ? 0 : j) % WORD_ANALYSE.diagramm.length]));
    const farbePunkt = (i: number, j: number) => (d.punktTon?.[i] ? hex(tonFarbe(d.punktTon[i]!, akzentHex)) : farbeReihe(j));
    // x-Beschriftung
    const xGroesse = nx > 8 ? 5.5 : 6.3;
    d.x.forEach((l, i) => {
      const [kopfZeile, ...rest] = l.split(" · ");
      [kopfZeile, rest.join(" · ")].forEach((teil, z) => {
        if (!teil) return;
        const s = einzeilig(teil, schritt - 2, F.normal, xGroesse);
        schreib(s, links + schritt * i + (schritt - breite(s, F.normal, xGroesse)) / 2, unten - 9 - z * 7, xGroesse, F.normal, C.grau);
      });
    });
    if (d.art === "wasserfall") {
      const bw = schritt * 0.62;
      wasser.forEach((p, i) => {
        if (!p) return;
        const [a, b] = p;
        const x0 = links + schritt * i + (schritt - bw) / 2;
        rechteck(x0, py(Math.min(a, b)), bw, Math.max(0.6, Math.abs(py(b) - py(a))), farbePunkt(i, 0));
        if (d.werteZeigen) {
          const s = kurz(d, reihen[0][i]!);
          schreib(s, x0 + (bw - breite(s, F.normal, 5.6)) / 2, py(Math.max(a, b)) + 2, 5.6, F.normal, C.text);
        }
        // Verbindungslinie zum nächsten Punkt
        const n2 = wasser[i + 1];
        if (n2) strich(x0 + bw, py(b), x0 + schritt, py(b), 0.3, C.grau);
      });
    } else if (d.art === "saeulen") {
      const saeulen = d.reihen.map((r, j) => ({ r, j })).filter((x2) => x2.r.art !== "linie");
      const gruppe = schritt * 0.7;
      const bw = gestapelt ? gruppe : gruppe / Math.max(1, saeulen.length);
      for (let i = 0; i < nx; i++) {
        let stapel = 0;
        saeulen.forEach(({ j }, k) => {
          const v = reihen[j][i];
          if (v === null) return;
          const x0 = links + schritt * i + (schritt - gruppe) / 2 + (gestapelt ? 0 : k * bw);
          const a = gestapelt ? stapel : 0;
          const b = gestapelt ? stapel + Math.max(0, v) : v;
          rechteck(x0, py(Math.min(a, b)), bw - (gestapelt ? 0 : 1), Math.max(0.6, Math.abs(py(b) - py(a))), saeulen.length === 1 ? farbePunkt(i, j) : farbeReihe(j));
          if (gestapelt) stapel = b;
          else if (d.werteZeigen) {
            const s = kurz(d, v);
            schreib(s, x0 + (bw - breite(s, F.normal, 5.6)) / 2, py(Math.max(a, b)) + 2, 5.6);
          }
        });
        if (gestapelt && d.werteZeigen && stapel > 0) {
          const s = kurz(d, stapel);
          schreib(s, links + schritt * i + (schritt - breite(s, F.normal, 5.6)) / 2, py(stapel) + 2, 5.6);
        }
      }
    }
    // Linien (eigene Diagrammart oder Linienreihen in Säulendiagrammen)
    d.reihen.forEach((r, j) => {
      if (d.art === "wasserfall" || (d.art === "saeulen" && r.art !== "linie")) return;
      const farbe = farbeReihe(j);
      let vorher: [number, number] | null = null;
      reihen[j].forEach((v, i) => {
        if (v === null) return void (vorher = null);
        const p: [number, number] = [links + schritt * i + schritt / 2, py(v)];
        if (vorher) strich(vorher[0], vorher[1], p[0], p[1], 1.4, farbe, !!r.gestrichelt);
        punktKreis(p[0], p[1], 1.8, farbe);
        vorher = p;
      });
      // letzter Wert am Ende der Linie
      const letzter = [...reihen[j].keys()].reverse().find((i) => reihen[j][i] !== null);
      if (letzter !== undefined) {
        const s = kurz(d, reihen[j][letzter]!);
        rechtsbuendig(s, Math.min(rechts, links + schritt * letzter + schritt / 2 + 4), py(reihen[j][letzter]!) + 4, 5.8, F.fett, farbe);
      }
    });
    y = unten - 12 - (zweizeilig ? 7 : 0);
    if (legende) {
      let lx = links;
      d.reihen.forEach((r, j) => {
        const s = einzeilig(r.name, 120, F.normal, 6.3);
        rechteck(lx, y - 6, 6, 6, farbeReihe(j));
        schreib(s, lx + 9, y - 6, 6.3, F.normal, C.grau);
        lx += 9 + breite(s, F.normal, 6.3) + 12;
      });
      y -= 12;
    }
    if (d.quelle) {
      absatz(fuelle(tword.abbildungQuelle, { quelle: d.quelle }), x, w, 6, { farbe: C.grau, nachher: 2 });
    }
    y -= 4;
  };

  const kacheln = (liste: Kachel[], x: number, w: number) => {
    const je = 4;
    const kb = w / je;
    for (let i = 0; i < liste.length; i += je) {
      const teil = liste.slice(i, i + je);
      const y0 = y;
      if (i === 0) strich(x, y0, x + w, y0, 1.2, C.linieDunkel);
      let tiefste = y0;
      teil.forEach((k, j) => {
        y = y0 - 6;
        const kx = x + j * kb;
        const iw = kb - 10;
        let tx = kx;
        if (k.ampel) {
          punktKreis(kx + 2.5, y - 5, 2.5, ampelFarbe(k.ampel));
          tx += 8;
        }
        schreib(einzeilig(k.titel, iw - (tx - kx), F.normal, 7), tx, y - 7, 7, F.normal, C.grau);
        y -= 11;
        schreib(einzeilig(k.wert.text, iw, k.wert.unbekannt ? F.kursiv : F.serif, 15), kx, y - 14, 15, k.wert.unbekannt ? F.kursiv : F.serif, k.wert.unbekannt ? C.rot : C.text);
        y -= 19;
        let ux = kx;
        if (k.vorjahr) {
          const s = einzeilig(k.vorjahr, iw, F.normal, 6.5);
          schreib(s, ux, y - 6.5, 6.5, F.normal, C.grau);
          ux += breite(s, F.normal, 6.5);
        }
        if (k.delta) {
          const s = `${k.vorjahr ? " · " : ""}${k.delta.text}`;
          schreib(s, ux, y - 6.5, 6.5, F.fett, k.delta.ton === "gut" ? C.gruen : k.delta.ton === "schlecht" ? C.rot : C.grau);
        }
        y -= 10;
        if (k.zusatz) {
          schreib(einzeilig(k.zusatz, iw, F.normal, 6.5), kx, y - 6.5, 6.5, F.normal, C.grau);
          y -= 10;
        }
        tiefste = Math.min(tiefste, y - 4);
      });
      y = tiefste;
      strich(x, y, x + w, y, 0.3, C.linie);
    }
    y -= 8;
  };

  const band = (b: Extract<Block, { art: "band" }>) => {
    const h = 92;
    const yo = A4.hoehe;
    rechteck(0, yo - h, A4.breite, h, akzent);
    schreib(b.zeile, RAND, yo - 30, 8, F.normal, bandHell);
    // Titel: erst kleiner setzen (bis 16 pt), dann kürzen
    const titelBreite = A4.breite - 2 * RAND - Math.max(110, breite(b.gross, F.fett, 18)) - 12;
    let tg = 22;
    while (tg > 16 && breite(b.titel, F.serif, tg) > titelBreite) tg -= 0.5;
    schreib(einzeilig(b.titel, titelBreite, F.serif, tg), RAND, yo - 56, tg, F.serif, C.weiss);
    schreib(b.untertitel, RAND, yo - 72, 8.5, F.normal, bandHell);
    if (logo && zeichnen) {
      const g = einpassen(logo.width, logo.height, 110, 22);
      seite.drawImage(logo, { x: A4.breite - RAND - g.breite, y: yo - 14 - g.hoehe, width: g.breite, height: g.hoehe });
    }
    rechtsbuendig(b.gross, A4.breite - RAND, yo - 58, 18, F.fett, C.weiss);
    rechtsbuendig(b.klein, A4.breite - RAND, yo - 72, 8, F.normal, bandHell);
    y = yo - h - 16;
  };

  const kasten = (b: Extract<Block, { art: "kasten" }>, x: number, w: number, ctx: SeitenKontext) => {
    if (b.ton === "seite") {
      schreib(b.titel, x, y - 8.5, 8.5, F.fett);
      y -= 13;
      bloecke(b.bloecke, x, w, ctx);
      y -= 8;
      return;
    }
    const pad = 9;
    if (b.ton === "akzent") {
      const tb = 30 * MM;
      const hInhalt = messe(() => bloecke(b.bloecke, x + tb, w - tb - pad, ctx));
      const hTitel = messe(() => absatz(b.titel, x + pad, tb - 2 * pad, 10, { font: F.serif }));
      const h = Math.max(hInhalt, hTitel) + 2 * pad;
      rechteck(x, y - h, w, h, akzentHell);
      const y0 = y;
      y -= pad;
      absatz(b.titel, x + pad, tb - 2 * pad, 10, { font: F.serif, farbe: akzent });
      y = y0 - pad;
      bloecke(b.bloecke, x + tb, w - tb - pad, ctx);
      y = y0 - h - 10;
      return;
    }
    // Lücke: hellgelb mit Randstrich links
    const hInhalt = messe(() => {
      y -= 13;
      bloecke(b.bloecke, x + pad + 3, w - 2 * pad - 3, ctx);
    });
    const h = hInhalt + 2 * pad - 4;
    rechteck(x, y - h, w, h, C.luecke);
    rechteck(x, y - h, 2.5, h, C.gelb);
    const y0 = y;
    y -= pad;
    schreib(b.titel, x + pad + 3, y - 8.5, 8.5, F.fett);
    y -= 13;
    bloecke(b.bloecke, x + pad + 3, w - 2 * pad - 3, ctx);
    y = y0 - h - 8;
  };

  const spalten = (b: Extract<Block, { art: "spalten" }>, x: number, w: number, ctx: SeitenKontext) => {
    const brief = b.verhaeltnis === "brief";
    const abstand = brief ? 18 : SPALTEN_ABSTAND;
    const lb = brief ? (w - abstand) * 0.66 : (w - abstand) / 2;
    const rb = w - abstand - lb;
    const y0 = y;
    bloecke(b.links, x, lb, ctx);
    const yl = y;
    y = y0;
    const rx = x + lb + abstand + (brief ? 10 : 0);
    bloecke(b.rechts, rx, rb - (brief ? 10 : 0), ctx);
    const yr = y;
    if (brief) strich(x + lb + abstand, y0, x + lb + abstand, Math.min(yl, yr) + 6, 0.4, C.linie);
    y = Math.min(yl, yr) - 4;
  };

  const punkte = (b: Extract<Block, { art: "punkte" }>, x: number, w: number) => {
    if (b.titel) {
      schreib(b.titel, x, y - 8.5, 8.5, F.fett);
      y -= 13;
    }
    for (const p of b.punkte) {
      const yz = y;
      if (p.ampel) punktKreis(x + 2.5, yz - 5, 2.5, ampelFarbe(p.ampel));
      laeufe([...(p.fett ? [{ text: `${p.fett}: `, font: F.fett }] : []), { text: p.text }], x + 9, w - 9, 7.8, { nachher: 3 });
    }
    y -= 3;
  };

  const auflagen = (b: Extract<Block, { art: "auflagen" }>, x: number, w: number) => {
    if (b.titel) zwischentitel(b.titel, x, w);
    const b1 = w * 0.3;
    const b2 = w * 0.36;
    const b3 = w - b1 - b2;
    for (const z of b.zeilen) {
      const y0 = y;
      let tx = x;
      if (z.ampel) {
        punktKreis(x + 2.5, y0 - 5.5, 2.5, ampelFarbe(z.ampel));
        tx += 8;
      }
      schreib(einzeilig(z.name, b1 - (tx - x) - 4, F.fett, 7.6), tx, y0 - 8, 7.6, F.fett);
      const ist = einzeilig(z.ist.text, b1 * 0.45, zellFont(z.ist), 7.6);
      schreib(ist, x, y0 - 19, 7.6, zellFont(z.ist), zellFarbe(z.ist) ?? C.text);
      schreib(einzeilig(` · ${tk.finanzierung.grenze} ${z.grenze.text}`, b1 - breite(ist, zellFont(z.ist), 7.6) - 4, F.normal, 7.6), x + breite(ist, zellFont(z.ist), 7.6), y0 - 19, 7.6, F.normal, C.grau);
      // Balken: grau ganz, gefüllt bis Ist, rote Linie an der Grenze
      const bx = x + b1 + 4;
      const bbreite = b2 - 12;
      const bm = y0 - 14;
      rechteck(bx, bm - 3.5, bbreite, 7, C.flaeche);
      rechteck(bx, bm - 3.5, bbreite * Math.max(0, Math.min(1, z.balkenIst)), 7, z.ampel ? ampelFarbe(z.ampel) : akzent);
      const gx = bx + bbreite * Math.max(0, Math.min(1, z.balkenGrenze));
      strich(gx, bm - 6, gx, bm + 6, 1.6, C.rot);
      y = y0 - 3;
      laeufe([{ text: z.satz }], x + b1 + b2 + 4, b3 - 4, 7.2, { nachher: 0 });
      y = Math.min(y, y0 - 26);
      strich(x, y, x + w, y, 0.3, C.linie);
      y -= 2;
    }
    y -= 6;
  };

  const termine = (b: Extract<Block, { art: "termine" }>, x: number, w: number) => {
    if (b.titel) zwischentitel(b.titel, x, w);
    const b1 = 52;
    const feld = 9;
    const b3 = feld * 12;
    const b2 = w - b1 - b3 - 8;
    const bandX = x + w - b3;
    b.monate.forEach((m, i) => schreib(m, bandX + i * feld + (feld - breite(m, F.normal, 6)) / 2, y - 6, 6, F.normal, C.grau));
    y -= 10;
    for (const z of b.zeilen) {
      schreib(einzeilig(z.wann, b1 - 4, F.fett, 7.6), x, y - 9, 7.6, F.fett, akzent);
      schreib(einzeilig(z.text, b2, F.normal, 7.6), x + b1, y - 9, 7.6);
      for (let i = 0; i < 12; i++) rechteck(bandX + i * feld, y - 11, feld - 1.2, 7, z.monate.includes(i + 1) ? akzent : C.flaeche);
      y -= 15;
      strich(x, y, x + w, y, 0.3, C.linie);
    }
    y -= 6;
  };

  const verzeichnis = (b: Extract<Block, { art: "verzeichnis" }>, x: number, w: number, ctx: SeitenKontext) => {
    schreib(b.titel, x, y - 8.5, 8.5, F.fett);
    y -= 13;
    for (const e of b.eintraege) {
      const nr = ctx.seitenNr.get(e.id);
      if (nr === undefined) continue;
      const s = einzeilig(e.titel, w - 24, F.normal, 7.8);
      schreib(s, x, y - 8, 7.8);
      const zahl = String(nr);
      rechtsbuendig(zahl, x + w, y - 8, 7.8);
      // Führungspunkte
      const von = x + breite(s, F.normal, 7.8) + 3;
      const bis = x + w - breite(zahl, F.normal, 7.8) - 3;
      if (bis > von) strich(von, y - 8, bis, y - 8, 0.4, C.linie, true);
      y -= 12;
    }
    y -= 6;
  };

  const ohneText = (x: number, w: number) => absatz(tk.ohneText, x, w, 8.5, { font: F.kursiv, farbe: C.grau });

  const textstelle = (b: Extract<Block, { art: "textstelle" }>, x: number, w: number, ctx: SeitenKontext) => {
    const tx = ctx.text;
    if (b.stelle === "saetze") {
      if (!tx || !tx.saetze.length) return ohneText(x, w);
      tx.saetze.forEach((s, i) => {
        schreib(String(i + 1), x, y - 8.8, 8.8, F.fett, akzent);
        laeufe(verweisLaeufe(s), x + 12, w - 12, 8.8, { nachher: 3 });
      });
      return;
    }
    absatz(tk.brief.anrede, x, w, 9.2, { nachher: 6 });
    if (!tx || !tx.briefErster) ohneText(x, w);
    else {
      laeufe(verweisLaeufe(tx.briefErster, { font: F.serif }), x, w, 11, { nachher: 6, zeilenhoehe: 1.3 });
      for (const a of tx.brief) laeufe(verweisLaeufe(a), x, w, 9.2, { nachher: 5, zeilenhoehe: 1.42 });
    }
    (b.gruss ?? []).forEach((g, i) => {
      if (i === 0) y -= 4;
      absatz(g, x, w, i >= 2 ? 7.6 : 9.2, { font: i === 1 ? F.kursiv : F.normal, farbe: i >= 2 ? C.grau : C.text, nachher: i === 0 ? 14 : 2 });
    });
  };

  interface SeitenKontext {
    text: ReturnType<typeof zerlegeKompaktText> | null;
    seitenNr: Map<string, number>;
  }

  const block = (b: Block, x: number, w: number, ctx: SeitenKontext): void => {
    switch (b.art) {
      case "band":
        return band(b);
      case "kacheln":
        return kacheln(b.kacheln, x, w);
      case "spalten":
        return spalten(b, x, w, ctx);
      case "kasten":
        return kasten(b, x, w, ctx);
      case "punkte":
        return punkte(b, x, w);
      case "textstelle":
        return textstelle(b, x, w, ctx);
      case "verzeichnis":
        return verzeichnis(b, x, w, ctx);
      case "fussnote":
        y -= 4;
        return absatz(b.text, x, w, 6.3, { farbe: C.grau });
      case "auflagen":
        return auflagen(b, x, w);
      case "termine":
        return termine(b, x, w);
      case "diagramm":
        return diagramm(b.diagramm, x, w);
      case "tabelle":
        return tabelle(b, x, w);
      case "text":
        return absatz(b.text, x, w, 8, { font: b.ton === "hinweis" ? F.kursiv : F.normal, farbe: b.ton === "warnung" ? C.rot : b.ton === "hinweis" ? C.grau : C.text, nachher: 5 });
      case "angaben":
        return tabelle({ art: "tabelle", spalten: [{ titel: "" }, { titel: "" }], zeilen: b.zeilen.map((z) => [{ text: z.label }, z.wert]) }, x, w);
    }
  };
  const bloecke = (liste: readonly Block[], x: number, w: number, ctx: SeitenKontext) => liste.forEach((b) => block(b, x, w, ctx));

  // ── Seiten ───────────────────────────────────────────────────────────
  const plan = inhalt.abschnitte.filter((a) => istKompaktSeite(a.id));
  const seitenNr = new Map(plan.map((a, i) => [a.id, i + 1]));
  const jahr = (inhalt.analyse?.zeitraum.bis ?? inhalt.stichtag).slice(0, 4);
  const halbjahr = inhalt.analyse?.art === "HALBJAHRESBERICHT";
  for (const a of plan) {
    const mitBand = a.bloecke.some((b) => b.art === "band");
    neueSeite(mitBand ? 0 : RAND);
    const roh = inhalt.texte?.[a.id]?.text ?? null;
    const ctx: SeitenKontext = { text: roh ? zerlegeKompaktText(a.id as KompaktSeite, roh, faktListe) : null, seitenNr };
    if (!mitBand) {
      // Seitenkopf: Thema (klein), Überschrift (KI, sonst Titel der Seite), Einleitung
      schreib(a.titel.toUpperCase(), RAND, y - 7.5, 7.5, F.fett, akzent);
      y -= 13;
      laeufe(ctx.text?.ueberschrift ? verweisLaeufe(ctx.text.ueberschrift, { font: F.serif }) : [{ text: a.titel, font: F.serif }], RAND, TB, 18, { nachher: 6, zeilenhoehe: 1.2 });
      if (ctx.text?.einleitung) laeufe(verweisLaeufe(ctx.text.einleitung), RAND, TB * 0.85, 9.5, { nachher: 10 });
      else y -= 6;
    }
    for (const b of a.bloecke) {
      // Passt ein Baustein nicht mehr auf die Seite, geht es auf einer Folgeseite weiter
      const h = messe(() => block(b, RAND, TB, ctx));
      if (y - h < UNTEN && y < A4.hoehe - RAND - 40) neueSeite();
      block(b, RAND, TB, ctx);
    }
  }
  if (!plan.length) {
    neueSeite();
    absatz(tk.ohneText, RAND, TB, 9);
  }

  // ── Fußzeile und Wasserzeichen ───────────────────────────────────────
  zeichnen = true;
  const umfang = inhalt.analyse?.gesellschaften.length === 1 ? inhalt.analyse.gesellschaften[0].name : inhalt.umfang;
  const links = fuelle(tk.fusszeile, { umfang, bericht: inhalt.titel, jahr: halbjahr ? fuelle(tk.halbjahrKurz, { jahr }) : jahr });
  seiten.forEach((p, i) => {
    seite = p;
    strich(RAND, RAND - 4, A4.breite - RAND, RAND - 4, 0.4, C.linie);
    schreib(einzeilig(links, TB * 0.7, F.normal, 7), RAND, RAND - 14, 7, F.normal, C.grau);
    rechtsbuendig(fuelle(tk.fusszeileSeite, { seite: i + 1, seiten: seiten.length }), A4.breite - RAND, RAND - 14, 7, F.normal, C.grau);
    if (status.status !== "FREIGEGEBEN") p.drawText(pdfText(tword.wasserzeichen), { x: 130, y: 280, size: 80, font: F.fett, color: rgb(0.75, 0.75, 0.75), opacity: 0.25, rotate: degrees(40) });
  });
  return doc.save();
}
