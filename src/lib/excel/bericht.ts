/**
 * Excel-Datei eines Berichts aus dem eingefrorenen `BerichtInhalt`: Blatt „Inhalt“ mit Deckblatt
 * und Inhaltsverzeichnis (Links auf die Blätter), je Abschnitt ein Blatt, dazu „Datenlücken“ und
 * „Quellen“. Zahlen als echte Excel-Zahlen mit Format; „unbekannt“ bleibt Text (nie 0).
 * Erzeugt mit exceljs (MIT-Lizenz, als Abhängigkeit); Aufbau ist eigener Code.
 */
import "server-only";
import ExcelJS from "exceljs";
import { fuelle, type Texte } from "@/i18n";
import { ohneDiagramme, type BerichtInhalt, type BerichtStatusAngabe, type Zelle } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { DESIGN_PALETTE, DESIGN_STANDARD, type Design } from "@/lib/farben";
import { dezimal } from "@/lib/geld";
import { DATEV_SPALTEN, datevBelegdatum } from "@/lib/jahresabschluss";

const FORMAT: Record<string, string> = {
  betrag: '#,##0.00 "€"',
  prozent: "0.00%",
  faktor: "0.00",
  flaeche: '#,##0.00 "m²"',
  zahl: "0",
};

const ROT = "FFB91C1C";
const GRUEN = "FF047857";
const GELB = "FFB45309";

/** Blattnamen: höchstens 31 Zeichen, ohne []:*?/\ und eindeutig. */
export function blattName(name: string, vergeben: Set<string>): string {
  const basis = name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Blatt";
  let n = basis;
  for (let i = 2; vergeben.has(n.toLowerCase()); i++) n = `${basis.slice(0, 27)} ${i}`;
  vergeben.add(n.toLowerCase());
  return n;
}

function setze(zelle: ExcelJS.Cell, z: Zelle) {
  if (z.unbekannt || z.roh == null || !z.typ || z.typ === "text") {
    zelle.value = z.text;
  } else if (z.typ === "datum") {
    zelle.value = new Date(`${z.roh}T00:00:00Z`);
    zelle.numFmt = "dd.mm.yyyy";
  } else {
    // erst die Excel-Zelle ist eine Gleitkommazahl; Prozent als Anteil (Prozentpunkte ÷ 100)
    const d = dezimal(z.roh);
    zelle.value = (z.typ === "prozent" ? d.dividedBy(100) : d).toNumber();
    zelle.numFmt = FORMAT[z.typ];
  }
  const farbe = z.unbekannt || z.ton === "schlecht" ? ROT : z.ton === "gut" ? GRUEN : z.ton === "warnung" ? GELB : undefined;
  if (farbe || z.fett) zelle.font = { ...(farbe ? { color: { argb: farbe } } : {}), bold: !!z.fett };
  if (z.pruefen || z.hinweis) zelle.note = [z.hinweis, z.pruefen].filter(Boolean).join("\n");
}

/** Excel-Farbe (ARGB) aus „#rrggbb“. */
const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;

/** `design`: Aussehen des Benutzers (Akzent für Titel, Kopfzeilen der Tabellen); Werte und Formate bleiben gleich. */
export async function berichtExcel(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, design: Design = DESIGN_STANDARD): Promise<Uint8Array> {
  const farben = DESIGN_PALETTE[design].export;
  const kopfFuellung: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(farben.kopfHintergrund) } };
  const tw = t.berichtswesen;
  const mappe = new ExcelJS.Workbook();
  mappe.creator = inhalt.erstelltVon;
  mappe.created = new Date(inhalt.erstelltAm);
  const vergeben = new Set<string>();
  const kopf = { bold: true };

  const info = mappe.addWorksheet(blattName(tw.blatt.inhalt, vergeben));
  info.addRow([inhalt.titel]).font = { bold: true, size: 16, color: { argb: argb(farben.akzent) } };
  info.addRow([inhalt.untertitel]);
  if (inhalt.kennzeichnung) info.addRow([inhalt.kennzeichnung]).font = { bold: true, color: { argb: ROT } };
  if (status.status !== "FREIGEGEBEN") info.addRow([tw.entwurfHinweis]).font = { bold: true, color: { argb: ROT } };
  info.addRow([]);
  info.addRow([tw.deckblatt.mandant, inhalt.mandant]);
  info.addRow([tw.deckblatt.umfang, inhalt.umfang]);
  const st = info.addRow([tw.deckblatt.stichtag, new Date(`${inhalt.stichtag}T00:00:00Z`)]);
  st.getCell(2).numFmt = "dd.mm.yyyy";
  info.addRow([tw.deckblatt.erstellt, fuelle(tw.erstelltText, { datum: f.datumZeit(new Date(inhalt.erstelltAm)), name: inhalt.erstelltVon })]);
  info.addRow([tw.deckblatt.freigabe, status.status === "FREIGEGEBEN" && status.freigegebenAm ? fuelle(tw.freigabeText, { datum: f.datumZeit(status.freigegebenAm), name: status.freigegebenVon ?? "" }) : tw.entwurfHinweis]);
  info.addRow([]);
  info.addRow([tw.inhaltsverzeichnis]).font = kopf;

  const namen: string[] = [];
  for (const a of inhalt.abschnitte) {
    const name = blattName(a.titel, vergeben);
    namen.push(name);
    const blatt = mappe.addWorksheet(name);
    blatt.addRow([a.titel]).font = { bold: true, size: 13, color: { argb: argb(farben.akzent) } };
    const breiten: number[] = [];
    const breite = (i: number, w: number) => (breiten[i] = Math.min(60, Math.max(breiten[i] ?? 10, w)));
    for (const b of ohneDiagramme(a.bloecke, f, t.berichtswesen.unbekanntWert)) {
      blatt.addRow([]);
      if (b.art === "text") {
        blatt.addRow([b.text]).font = { italic: true, color: { argb: b.ton === "warnung" ? GELB : "FF475569" } };
      } else if (b.art === "angaben") {
        for (const z of b.zeilen) {
          const zeile = blatt.addRow([z.label]);
          setze(zeile.getCell(2), z.wert);
          zeile.getCell(3).value = [z.wert.stichtag ? fuelle(tw.stand, { datum: f.datum(z.wert.stichtag) }) : null, z.wert.quelle, z.wert.hinweis, z.wert.pruefen].filter(Boolean).join(" · ");
          breite(0, z.label.length);
          breite(1, z.wert.text.length + 2);
          breite(2, 50);
        }
      } else {
        if (b.titel) blatt.addRow([b.titel]).font = kopf;
        const kopfzeile = blatt.addRow(b.spalten.map((s) => s.titel));
        kopfzeile.font = { bold: true, color: { argb: argb(farben.kopfText) } };
        b.spalten.forEach((_, i) => (kopfzeile.getCell(i + 1).fill = kopfFuellung));
        b.spalten.forEach((s, i) => breite(i, s.titel.length + 2));
        for (const zeile of [...b.zeilen, ...(b.summe ? [b.summe] : [])]) {
          const r = blatt.addRow([]);
          zeile.forEach((z, i) => {
            setze(r.getCell(i + 1), z);
            breite(i, z.text.length + 2);
          });
          if (zeile === b.summe) r.font = kopf;
        }
      }
    }
    breiten.forEach((w, i) => (blatt.getColumn(i + 1).width = w));
  }

  const lueckenName = blattName(tw.blatt.luecken, vergeben);
  const luecken = mappe.addWorksheet(lueckenName);
  luecken.addRow([tw.datenluecken]).font = { bold: true, size: 13 };
  luecken.addRow([inhalt.luecken.length === 0 ? tw.keineLuecken : tw.lueckenHinweis]);
  luecken.addRow([]);
  for (const l of inhalt.luecken) luecken.addRow([l.abschnitt, l.text]).getCell(2).font = { color: { argb: ROT } };
  luecken.getColumn(1).width = 40;
  luecken.getColumn(2).width = 90;

  const quellenName = blattName(tw.blatt.quellen, vergeben);
  const quellen = mappe.addWorksheet(quellenName);
  quellen.addRow([tw.quellen]).font = { bold: true, size: 13 };
  for (const q of inhalt.quellen) quellen.addRow([q]);
  quellen.getColumn(1).width = 120;

  // DATEV-Buchungsstapel: Spaltenaufbau wie beim DATEV-Import (Kopfzeile EXTF ergänzt die Kanzlei mit Berater- und Mandantennummer)
  const datevName = inhalt.datev ? blattName(t.jahresabschluss.datevBlatt, vergeben) : null;
  if (inhalt.datev && datevName) {
    const d = mappe.addWorksheet(datevName);
    d.addRow([...DATEV_SPALTEN]).font = kopf;
    for (const z of inhalt.datev.zeilen) {
      const r = d.addRow([dezimal(z.umsatz).toNumber(), z.sh, "EUR", z.konto, z.gegenkonto, "", datevBelegdatum(z.belegdatum), z.beleg, z.text]);
      r.getCell(1).numFmt = "0.00";
      r.getCell(4).numFmt = "@";
      r.getCell(5).numFmt = "@";
      r.getCell(7).numFmt = "@";
    }
    DATEV_SPALTEN.forEach((_, i) => (d.getColumn(i + 1).width = i === 8 ? 60 : 18));
  }

  [...namen, lueckenName, quellenName, ...(datevName ? [datevName] : [])].forEach((n, i) => {
    const zeile = info.addRow([`${i + 1}.`, n]);
    zeile.getCell(2).value = { text: n, hyperlink: `#'${n.replace(/'/g, "''")}'!A1` };
    zeile.getCell(2).font = { color: { argb: "FF0369A1" }, underline: true };
  });
  info.getColumn(1).width = 22;
  info.getColumn(2).width = 80;

  return new Uint8Array(await mappe.xlsx.writeBuffer());
}
