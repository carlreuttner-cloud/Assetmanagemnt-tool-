/**
 * Gemeinsame Bausteine für PDF-Berichte: Text mit Umbruch, Überschriften, Tabellen, Seitenumbruch.
 * Erzeugt mit pdf-lib (MIT-Lizenz, als Abhängigkeit); Layout ist eigener Code.
 */
import "server-only";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { einpassen, farbeAlsRgb } from "@/lib/branding";
import { DESIGN_PALETTE, DESIGN_STANDARD, type Design } from "@/lib/farben";
import { markenAkzent } from "@/lib/design-marke";
import type { Marke } from "@/lib/daten/branding";

export const A4 = { breite: 595.28, hoehe: 841.89 };
export const RAND = 48;
export const GRAU = rgb(0.4, 0.45, 0.5);
export const DUNKEL = rgb(0.1, 0.12, 0.16);
export const ROT = rgb(0.7, 0.1, 0.1);
export const GRUEN = rgb(0.05, 0.45, 0.25);

/** Standardschriften kennen nur WinAnsi: Zeichen außerhalb ersetzen. */
export function pdfText(text: string): string {
  return text
    .replace(/[   ]/g, " ")
    .replace(/−/g, "-")
    .replace(/Δ/g, "+/-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/[^\n\x20-\x7e\xa0-\xff€–—‘’‚“”„†‡•…‰‹›ŒœŠšŸŽžƒˆ˜™]/g, "?");
}

export type Spalte = { titel: string; breite: number; rechts?: boolean };

export class Schreiber {
  seiten: PDFPage[] = [];
  seite!: PDFPage;
  y = 0;
  /** Farbe der Überschriften (Branding des Mandanten, sonst Akzent des Designs) */
  akzent = DUNKEL;
  /** Design (nur Aussehen): Tabellenlinien, Kopfzeile der Tabellen, Schrift der Überschriften */
  linie = rgb(0.8, 0.82, 0.85);
  kopfHintergrund: ReturnType<typeof rgb> | null = null;
  kopfText = GRAU;
  /** Schrift für Titel und Überschriften (Design „Warm“: Serifenschrift) */
  titelFett: PDFFont;
  /** Design „Warm“: feine Akzentlinie unter Abschnittstiteln (wie ein gedruckter Geschäftsbericht) */
  abschnittLinie = false;
  constructor(
    private doc: PDFDocument,
    private normal: PDFFont,
    private fett: PDFFont,
  ) {
    this.titelFett = fett;
    this.neueSeite();
  }
  neueSeite() {
    this.seite = this.doc.addPage([A4.breite, A4.hoehe]);
    this.seiten.push(this.seite);
    this.y = A4.hoehe - RAND;
  }
  platz(hoehe: number) {
    if (this.y - hoehe < RAND + 8) this.neueSeite();
  }
  zeilen(text: string, groesse: number, breite: number, font: PDFFont): string[] {
    const ergebnis: string[] = [];
    for (const absatz of pdfText(text).split("\n")) {
      let zeile = "";
      for (const wort of absatz.split(" ")) {
        const probe = zeile ? `${zeile} ${wort}` : wort;
        if (font.widthOfTextAtSize(probe, groesse) > breite && zeile) {
          ergebnis.push(zeile);
          zeile = wort;
        } else zeile = probe;
      }
      ergebnis.push(zeile);
    }
    return ergebnis;
  }
  text(text: string, o: { groesse?: number; fett?: boolean; titel?: boolean; farbe?: ReturnType<typeof rgb>; abstand?: number } = {}) {
    const groesse = o.groesse ?? 9.5;
    const font = o.titel ? this.titelFett : o.fett ? this.fett : this.normal;
    for (const z of this.zeilen(text, groesse, A4.breite - 2 * RAND, font)) {
      this.platz(groesse * 1.4);
      this.seite.drawText(z, { x: RAND, y: this.y - groesse, size: groesse, font, color: o.farbe ?? DUNKEL });
      this.y -= groesse * 1.4;
    }
    this.y -= o.abstand ?? 2;
  }
  ueberschrift(text: string) {
    this.platz(40);
    this.y -= 6;
    this.text(text, { groesse: 12, titel: true, abstand: 4, farbe: this.akzent });
    if (this.abschnittLinie) {
      this.seite.drawLine({ start: { x: RAND, y: this.y + 2 }, end: { x: RAND + 36, y: this.y + 2 }, thickness: 0.8, color: this.akzent });
      this.y -= 4;
    }
  }
  tabelle(spalten: Spalte[], zeilen: Array<Array<{ text: string; farbe?: ReturnType<typeof rgb>; fett?: boolean }>>, o: { groesse?: number } = {}) {
    const groesse = o.groesse ?? 8.5;
    const gesamt = spalten.reduce((s, c) => s + c.breite, 0);
    const faktor = (A4.breite - 2 * RAND) / gesamt;
    const breiten = spalten.map((c) => c.breite * faktor);
    const zeile = (zellen: Array<{ text: string; farbe?: ReturnType<typeof rgb>; fett?: boolean }>, kopf: boolean) => {
      const umbrochen = zellen.map((c, i) => this.zeilen(c.text, groesse, breiten[i] - 6, kopf || c.fett ? this.fett : this.normal));
      const hoehe = Math.max(...umbrochen.map((u) => u.length)) * groesse * 1.3 + 4;
      this.platz(hoehe);
      if (kopf && this.kopfHintergrund) this.seite.drawRectangle({ x: RAND, y: this.y - hoehe, width: A4.breite - 2 * RAND, height: hoehe, color: this.kopfHintergrund });
      let x = RAND;
      umbrochen.forEach((u, i) => {
        const font = kopf || zellen[i].fett ? this.fett : this.normal;
        u.forEach((t, j) => {
          const w = font.widthOfTextAtSize(t, groesse);
          const tx = spalten[i].rechts ? x + breiten[i] - 3 - w : x + 3;
          this.seite.drawText(t, { x: tx, y: this.y - groesse - 2 - j * groesse * 1.3, size: groesse, font, color: kopf ? this.kopfText : (zellen[i].farbe ?? DUNKEL) });
        });
        x += breiten[i];
      });
      this.y -= hoehe;
      this.seite.drawLine({ start: { x: RAND, y: this.y }, end: { x: A4.breite - RAND, y: this.y }, thickness: kopf ? 0.8 : 0.3, color: this.linie });
    };
    zeile(spalten.map((s) => ({ text: s.titel })), true);
    for (const z of zeilen) zeile(z, false);
    this.y -= 6;
  }
}

/** Neues Dokument mit Schreiber (Helvetica normal und fett). */
export async function neuesPdf(titel: string, erstellt: Date) {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfText(titel));
  doc.setCreator("Immobilien-Portfolio");
  doc.setCreationDate(erstellt);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const s = new Schreiber(doc, normal, await doc.embedFont(StandardFonts.HelveticaBold));
  return { doc, s, normal };
}

const LOGO_MAX = { breite: 160, hoehe: 36 };

const hexRgb = (h: string) => {
  const { r, g, b } = farbeAlsRgb(h);
  return rgb(r, g, b);
};

/**
 * Design des Benutzers auf den Bericht anwenden (nur Aussehen): Akzent der Überschriften, Linien,
 * Kopfzeile der Tabellen, im Design „Warm“ Serifenschrift für Titel. Zahlen und Inhalte bleiben gleich.
 */
export async function designAnwenden(doc: PDFDocument, s: Schreiber, design: Design = DESIGN_STANDARD) {
  const e = DESIGN_PALETTE[design].export;
  s.akzent = hexRgb(e.akzent);
  s.linie = hexRgb(e.linie);
  s.kopfHintergrund = hexRgb(e.kopfHintergrund);
  s.kopfText = hexRgb(e.kopfText);
  if (e.titelSerif) s.titelFett = await doc.embedFont(StandardFonts.TimesRomanBold);
  s.abschnittLinie = e.abschnittLinie;
}

/**
 * Branding am Anfang des Berichts: Design des Benutzers, Logo oben links (falls hinterlegt) und
 * Akzentfarbe der Marke für Überschriften (geht vor dem Akzent des Designs). Ohne Marke bleibt der Bericht neutral.
 */
export async function markenKopf(doc: PDFDocument, s: Schreiber, marke: Marke | null | undefined) {
  if (!marke) return;
  if (marke.design) await designAnwenden(doc, s, marke.design);
  if (marke.farbe) {
    // gleiche Regel wie in der Oberfläche: Farbe des Mandanten als Akzent, dunkler gerechnet, falls ein Kontrast nicht reicht
    const a = markenAkzent(marke.design ?? DESIGN_STANDARD, marke.farbe);
    const { r, g, b } = farbeAlsRgb(a?.farbe ?? marke.farbe);
    s.akzent = rgb(r, g, b);
    if (a) {
      s.kopfText = hexRgb(a.palette.akzent[800]);
      s.kopfHintergrund = hexRgb(a.palette.akzent[50]);
    }
  }
  if (marke.logo) {
    const bild = marke.logo.mime === "image/png" ? await doc.embedPng(marke.logo.daten) : await doc.embedJpg(marke.logo.daten);
    const g = einpassen(bild.width, bild.height, LOGO_MAX.breite, LOGO_MAX.hoehe);
    s.seite.drawImage(bild, { x: RAND, y: s.y - g.hoehe, width: g.breite, height: g.hoehe });
    s.y -= g.hoehe + 12;
  }
}

/** Fußzeile mit Seitenzahl auf jeder Seite; optional „Entwurf“ quer über jede Seite und die Fußzeile der Marke. */
export function fusszeilen(s: Schreiber, font: PDFFont, text: (seite: number, seiten: number) => string, wasserzeichen?: string, marke?: Marke | null) {
  s.seiten.forEach((p, i) => {
    if (marke?.farbe || marke?.design) p.drawLine({ start: { x: RAND, y: A4.hoehe - RAND + 14 }, end: { x: A4.breite - RAND, y: A4.hoehe - RAND + 14 }, thickness: marke?.farbe ? 2 : 0.8, color: s.akzent });
    if (marke?.fusszeile) p.drawText(pdfText(marke.fusszeile).slice(0, 160), { x: RAND, y: RAND - 30, size: 7, font, color: GRAU });
    p.drawText(pdfText(text(i + 1, s.seiten.length)), { x: RAND, y: RAND - 20, size: 7.5, font, color: GRAU });
    if (wasserzeichen) {
      p.drawText(pdfText(wasserzeichen), { x: 140, y: 300, size: 80, font, color: rgb(0.85, 0.3, 0.3), opacity: 0.18, rotate: degrees(35) });
    }
  });
}
