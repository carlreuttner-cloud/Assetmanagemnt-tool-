/**
 * One-Pager je Haus oder Gesellschaft als PDF (eine Seite A4): Foto, Kennzahlen, zwei
 * Verlaufsdiagramme, Kredite und Status. Der Inhalt wird vom Aufrufer aus der Auswertung
 * zusammengestellt; hier wird nur gezeichnet.
 */
import "server-only";
import { StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { einpassen, farbeAlsRgb } from "@/lib/branding";
import type { Marke } from "@/lib/daten/branding";
import type { IsoDatum } from "@/lib/datum";
import { BEDEUTUNG_FARBE_FEST as BEDEUTUNG_FARBE, DESIGN_STANDARD, achseFarbeFuer, linienStil, type LinienSymbol } from "@/lib/farben";
import { beschriftungenVerteilen, symbolPfad } from "@/lib/diagramm-linien";
import type { Decimal } from "@/lib/geld";
import { A4, DUNKEL, GRAU, RAND, fusszeilen, markenKopf, neuesPdf, pdfText } from "./schreiber";

export interface OnePagerDiagramm {
  titel: string;
  reihen: Array<{ name: string; farbe: string; symbol?: LinienSymbol; punkte: Array<{ x: IsoDatum; y: Decimal | null }> }>;
  format: (w: Decimal) => string;
  grenze?: { name: string; wert: Decimal } | null;
  ab0?: boolean;
}

export interface OnePagerInhalt {
  mandant: string;
  titel: string;
  untertitel: string;
  stand: string;
  foto: { daten: Uint8Array; mime: string } | null;
  keinFoto: string;
  kennzahlenTitel: string;
  kennzahlen: Array<{ name: string; wert: string; zusatz?: string }>;
  diagramme: OnePagerDiagramm[];
  keinDiagramm: string;
  krediteTitel: string;
  krediteSpalten: string[];
  kredite: string[][];
  keineKredite: string;
  statusTitel: string;
  status: { ampel: "rot" | "gelb" | "gruen"; text: string };
  warnungen: string[];
  quelle: string;
  fusszeile: (seite: number, seiten: number) => string;
}

const hex = (h: string) => {
  const { r, g, b } = farbeAlsRgb(h);
  return rgb(r, g, b);
};
const AMPEL = { rot: BEDEUTUNG_FARBE.negativ, gelb: BEDEUTUNG_FARBE.warnung, gruen: BEDEUTUNG_FARBE.gut };

function zeichneDiagramm(p: PDFPage, font: PDFFont, fett: PDFFont, d: OnePagerDiagramm, x0: number, yOben: number, breite: number, hoehe: number, keinDiagramm: string, ACHSE_FARBE: { raster: string }) {
  p.drawText(pdfText(d.titel), { x: x0, y: yOben - 9, size: 8.5, font: fett, color: DUNKEL });
  const links = x0 + 42;
  // rechts Platz für den letzten Wert am Linienende
  const rechts = x0 + breite - 46;
  const oben = yOben - 20;
  const unten = yOben - hoehe + 22;
  const alle = d.reihen.flatMap((r) => r.punkte).filter((q): q is { x: IsoDatum; y: Decimal } => q.y !== null);
  if (alle.length === 0) {
    p.drawText(pdfText(keinDiagramm), { x: x0, y: yOben - 40, size: 8, font, color: GRAU });
    return;
  }
  const zeit = (iso: IsoDatum) => Date.parse(`${iso}T00:00:00Z`);
  const xs = alle.map((q) => zeit(q.x));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const ys = [...alle.map((q) => q.y.toNumber()), ...(d.grenze ? [d.grenze.wert.toNumber()] : []), ...(d.ab0 ? [0] : [])];
  let yMin = Math.min(...ys);
  let yMax = Math.max(...ys);
  const luft = yMax === yMin ? Math.abs(yMax) * 0.1 + 1 : (yMax - yMin) * 0.08;
  yMax += luft;
  if (!(d.ab0 && yMin === 0)) yMin -= luft;
  const px = (t: number) => links + (xMax === xMin ? 0.5 : (t - xMin) / (xMax - xMin)) * (rechts - links);
  const py = (w: number) => unten + ((w - yMin) / (yMax - yMin)) * (oben - unten);
  const basis = alle[0].y;
  for (let i = 0; i <= 2; i++) {
    const w = yMin + ((yMax - yMin) * i) / 2;
    p.drawLine({ start: { x: links, y: py(w) }, end: { x: rechts, y: py(w) }, thickness: 0.4, color: hex(ACHSE_FARBE.raster) });
    const text = pdfText(d.format(basis.times(0).plus(w)));
    p.drawText(text, { x: links - 4 - font.widthOfTextAtSize(text, 6.5), y: py(w) - 2, size: 6.5, font, color: GRAU });
  }
  for (const iso of [alle.reduce((m, q) => (q.x < m ? q.x : m), alle[0].x), alle.reduce((m, q) => (q.x > m ? q.x : m), alle[0].x)]) {
    const text = `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    const w = font.widthOfTextAtSize(text, 6.5);
    p.drawText(text, { x: Math.min(rechts - w, Math.max(links, px(zeit(iso)) - w / 2)), y: unten - 9, size: 6.5, font, color: GRAU });
  }
  if (d.grenze) {
    const y = py(d.grenze.wert.toNumber());
    p.drawLine({ start: { x: links, y }, end: { x: rechts, y }, thickness: 0.8, color: hex(BEDEUTUNG_FARBE.negativ), dashArray: [4, 3] });
    const text = pdfText(`${d.grenze.name}: ${d.format(d.grenze.wert)}`);
    p.drawText(text, { x: rechts - font.widthOfTextAtSize(text, 6), y: y + 2, size: 6, font, color: hex(BEDEUTUNG_FARBE.negativ) });
  }
  let lx = x0;
  const enden: Array<{ y: number; text: string; farbe: ReturnType<typeof hex>; symbol: LinienSymbol }> = [];
  for (const [i, r] of d.reihen.entries()) {
    const farbe = hex(r.farbe);
    const symbol = r.symbol ?? linienStil(i).symbol;
    // Symbol als SVG-Pfad (y nach unten) an der PDF-Position (y nach oben)
    const zeichen = (x: number, y: number, groesse: number) => p.drawSvgPath(symbolPfad(symbol, 0, 0, groesse), { x, y, color: farbe });
    const sortiert = [...r.punkte].sort((a, b) => (a.x < b.x ? -1 : 1));
    let vorher: { x: number; y: number } | null = null;
    let letzter: { x: number; y: number; w: Decimal } | null = null;
    const jeder = Math.max(1, Math.ceil(sortiert.length / 6));
    for (const [k, q] of sortiert.entries()) {
      // unbekannte Werte unterbrechen die Linie
      if (q.y === null) {
        vorher = null;
        continue;
      }
      const punkt = { x: px(zeit(q.x)), y: py(q.y.toNumber()) };
      if (vorher) p.drawLine({ start: vorher, end: punkt, thickness: 1.3, color: farbe });
      if (k % jeder === 0) zeichen(punkt.x, punkt.y, 1.8);
      vorher = punkt;
      letzter = { ...punkt, w: q.y };
    }
    if (letzter) {
      zeichen(letzter.x, letzter.y, 2.4);
      enden.push({ y: letzter.y, text: pdfText(d.format(letzter.w)), farbe, symbol });
    }
    if (d.reihen.length > 1) {
      p.drawLine({ start: { x: lx, y: yOben - hoehe + 4.5 }, end: { x: lx + 12, y: yOben - hoehe + 4.5 }, thickness: 1.3, color: farbe });
      zeichen(lx + 6, yOben - hoehe + 4.5, 2);
      p.drawText(pdfText(r.name), { x: lx + 16, y: yOben - hoehe + 2, size: 6.5, font, color: GRAU });
      lx += 24 + font.widthOfTextAtSize(pdfText(r.name), 6.5);
    }
  }
  // Letzter Wert je Linie am rechten Ende, senkrecht auseinandergeschoben (PDF-y nach oben, daher gespiegelt)
  for (const e of beschriftungenVerteilen(
    enden.map((x) => ({ ...x, y: -x.y })),
    -oben,
    -unten,
    8,
  )) {
    p.drawSvgPath(symbolPfad(e.symbol, 0, 0, 2), { x: rechts + 5, y: -e.yText, color: e.farbe });
    p.drawText(e.text, { x: rechts + 9, y: -e.yText - 2.2, size: 6.2, font, color: DUNKEL });
  }
}

export async function onePagerPdf(inhalt: OnePagerInhalt, marke?: Marke | null): Promise<Uint8Array> {
  const { doc, s, normal } = await neuesPdf(`${inhalt.titel} ${inhalt.stand}`, new Date());
  const fett = await doc.embedFont(StandardFonts.HelveticaBold);
  await markenKopf(doc, s, marke);
  const ACHSE_FARBE = achseFarbeFuer(marke?.design ?? DESIGN_STANDARD);
  const p = s.seite;
  const breite = A4.breite - 2 * RAND;

  s.text(inhalt.mandant, { groesse: 8.5, farbe: GRAU });
  s.text(inhalt.titel, { groesse: 18, titel: true, farbe: s.akzent });
  s.text(`${inhalt.untertitel} · ${inhalt.stand}`, { groesse: 9.5, farbe: GRAU, abstand: 8 });

  // Foto links, Kennzahlen rechts
  const blockOben = s.y;
  const fotoBreite = 190;
  const fotoHoehe = 132;
  let fotoGezeichnet = false;
  if (inhalt.foto && (inhalt.foto.mime === "image/png" || inhalt.foto.mime === "image/jpeg")) {
    try {
      const bild = inhalt.foto.mime === "image/png" ? await doc.embedPng(inhalt.foto.daten) : await doc.embedJpg(inhalt.foto.daten);
      const g = einpassen(bild.width, bild.height, fotoBreite, fotoHoehe);
      p.drawImage(bild, { x: RAND, y: blockOben - g.hoehe, width: g.breite, height: g.hoehe });
      fotoGezeichnet = true;
    } catch {
      fotoGezeichnet = false;
    }
  }
  if (!fotoGezeichnet) {
    p.drawRectangle({ x: RAND, y: blockOben - fotoHoehe, width: fotoBreite, height: fotoHoehe, borderColor: hex(ACHSE_FARBE.raster), borderWidth: 1 });
    const text = pdfText(inhalt.keinFoto);
    p.drawText(text, { x: RAND + (fotoBreite - normal.widthOfTextAtSize(text, 8)) / 2, y: blockOben - fotoHoehe / 2, size: 8, font: normal, color: GRAU });
  }
  const kx = RAND + fotoBreite + 18;
  const kb = breite - fotoBreite - 18;
  p.drawText(pdfText(inhalt.kennzahlenTitel), { x: kx, y: blockOben - 9, size: 9.5, font: fett, color: s.akzent });
  let ky = blockOben - 24;
  for (const k of inhalt.kennzahlen) {
    p.drawText(pdfText(k.name), { x: kx, y: ky, size: 8.5, font: normal, color: GRAU });
    const wert = pdfText(k.wert);
    p.drawText(wert, { x: kx + kb - fett.widthOfTextAtSize(wert, 9), y: ky, size: 9, font: fett, color: DUNKEL });
    if (k.zusatz) {
      const z = pdfText(k.zusatz).slice(0, 70);
      p.drawText(z, { x: kx, y: ky - 7.5, size: 6, font: normal, color: GRAU });
    }
    ky -= k.zusatz ? 20 : 13;
    p.drawLine({ start: { x: kx, y: ky + 8 }, end: { x: kx + kb, y: ky + 8 }, thickness: 0.3, color: hex(ACHSE_FARBE.raster) });
  }
  s.y = Math.min(blockOben - fotoHoehe, ky) - 14;

  // Diagramme nebeneinander
  const dh = 128;
  const db = (breite - 16) / 2;
  inhalt.diagramme.slice(0, 2).forEach((d, i) => zeichneDiagramm(p, normal, fett, d, RAND + i * (db + 16), s.y, db, dh, inhalt.keinDiagramm, ACHSE_FARBE));
  s.y -= dh + 8;

  s.ueberschrift(inhalt.krediteTitel);
  if (inhalt.kredite.length === 0) s.text(inhalt.keineKredite, { groesse: 8.5, farbe: GRAU });
  else {
    s.tabelle(
      inhalt.krediteSpalten.map((titel, i) => ({ titel, breite: i === 0 ? 3 : i === 1 ? 2.2 : 1.5, rechts: i >= 2 })),
      inhalt.kredite.map((z) => z.map((text) => ({ text }))),
      { groesse: 7.5 },
    );
  }

  s.ueberschrift(inhalt.statusTitel);
  p.drawCircle({ x: RAND + 4, y: s.y - 6, size: 4, color: hex(AMPEL[inhalt.status.ampel]) });
  s.seite.drawText(pdfText(inhalt.status.text), { x: RAND + 14, y: s.y - 9.5, size: 9.5, font: fett, color: DUNKEL });
  s.y -= 16;
  for (const w of inhalt.warnungen) s.text(`• ${w}`, { groesse: 8, abstand: 0 });
  s.y -= 6;
  s.text(inhalt.quelle, { groesse: 7, farbe: GRAU });

  fusszeilen(s, normal, inhalt.fusszeile, undefined, marke);
  return doc.save();
}
