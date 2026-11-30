/**
 * Erzeugt einfache, klar als DEMO gekennzeichnete PDFs mit Textebene (pdf-lib, Standardschrift).
 * Jede Seite trägt oben den Hinweis „DEMO – fiktives Beispieldokument“, ein großes Wasserzeichen
 * „DEMO“ und unten den Hinweis, dass alle Angaben erfunden sind. Lange Texte laufen auf Folgeseiten.
 * Genutzt vom CR-Seed (Datenraum) und von scripts/ki-import-testdateien.ts.
 */
import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";

export const DEMO_KOPF = "DEMO - fiktives Beispieldokument";
export const DEMO_FUSS = "DEMO: Alle Namen, Zahlen und Angaben sind frei erfunden und betreffen keine echten Personen oder Firmen.";

/** Zeichen, die die Standardschrift (WinAnsi) darstellen kann: Latin-1 und einige typografische Zeichen */
const WIN_ANSI_EXTRA = new Set("€‚„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

export function winAnsi(text: string): string {
  let ergebnis = "";
  for (const zeichen of text) {
    const code = zeichen.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(zeichen)) {
      ergebnis += zeichen;
      continue;
    }
    // z. B. ı, ş, ğ, ł: ohne Akzent, sonst Fragezeichen
    const ohne = zeichen === "ı" ? "i" : zeichen === "ł" ? "l" : zeichen === "Ł" ? "L" : zeichen.normalize("NFD").replace(/[̀-ͯ]/g, "");
    ergebnis += /^[\x20-\x7e]$/.test(ohne) ? ohne : "?";
  }
  return ergebnis;
}

/** Bricht eine Zeile an Wortgrenzen um (Zeichenzahl als Näherung der Breite). */
function umbrechen(zeile: string, breite: number): string[] {
  if (zeile.length <= breite) return [zeile];
  const teile: string[] = [];
  let rest = zeile;
  while (rest.length > breite) {
    let schnitt = rest.lastIndexOf(" ", breite);
    if (schnitt < breite / 2) schnitt = breite;
    teile.push(rest.slice(0, schnitt));
    rest = rest.slice(schnitt).trimStart();
  }
  if (rest) teile.push(rest);
  return teile;
}

const ZEILEN_JE_SEITE = 46;

/** PDF aus Titel und Textzeilen; liefert die Bytes und den Text je Seite (für die Volltextsuche). */
export async function demoPdf(titel: string, zeilen: string[]): Promise<{ bytes: Uint8Array; seiten: string[] }> {
  const doc = await PDFDocument.create();
  doc.setTitle(winAnsi(`${titel} (DEMO)`));
  doc.setProducer("CR Demo Immobilien - Testdaten");
  doc.setCreationDate(new Date("2026-11-30T00:00:00Z"));
  doc.setModificationDate(new Date("2026-11-30T00:00:00Z"));
  const schrift = await doc.embedFont(StandardFonts.Helvetica);
  const fett = await doc.embedFont(StandardFonts.HelveticaBold);
  const alle = zeilen.flatMap((z) => umbrechen(winAnsi(z), 95));
  const seitenText: string[] = [];
  for (let start = 0; start === 0 || start < alle.length; start += ZEILEN_JE_SEITE) {
    const seite = doc.addPage([595, 842]);
    const teil = alle.slice(start, start + ZEILEN_JE_SEITE);
    seite.drawText("DEMO", { x: 150, y: 300, size: 140, font: fett, color: rgb(0.93, 0.93, 0.93), rotate: degrees(40) });
    seite.drawText(DEMO_KOPF, { x: 50, y: 805, size: 10, font: fett, color: rgb(0.75, 0.1, 0.1) });
    seite.drawText(winAnsi(titel).slice(0, 80), { x: 50, y: 780, size: 13, font: fett });
    let y = 755;
    for (const z of teil) {
      seite.drawText(z, { x: 50, y, size: 9.5, font: schrift });
      y -= 15;
    }
    seite.drawText(winAnsi(DEMO_FUSS), { x: 50, y: 30, size: 7, font: schrift, color: rgb(0.45, 0.45, 0.45) });
    seitenText.push([DEMO_KOPF, winAnsi(titel), ...teil, winAnsi(DEMO_FUSS)].join("\n"));
  }
  return { bytes: await doc.save(), seiten: seitenText };
}
