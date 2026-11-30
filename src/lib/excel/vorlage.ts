/**
 * Füllt eine Excel-Vorlage mit den Werten des eingefrorenen Berichts: Jede zugeordnete Position
 * wird in ihre Zelle geschrieben (Zahl als echte Zahl, sonst „unbekannt“ bzw. „keine Daten
 * vorhanden“ als Text, nie 0). Zahlen der Vorlage, die keiner Position zugeordnet sind, werden
 * gelb markiert und als „Wert der Vorlage“ gekennzeichnet. Ein Blatt „Abgleich Vorlage“ zeigt je
 * Position Wert, Vorjahreswert laut Vorlage, Quelle und Stichtag.
 */
import "server-only";
import ExcelJS from "exceljs";
import { fuelle, type Texte } from "@/i18n";
import type { BerichtInhalt, BerichtStatusAngabe } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { blattName } from "./bericht";

const ROT = "FFB91C1C";
const GELB = "FFFEF3C7";

export async function fuelleExcelVorlage(original: Uint8Array, inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer): Promise<Uint8Array> {
  const tv = t.vorlagen;
  const tw = t.berichtswesen;
  const v = inhalt.vorlage;
  if (!v) throw new Error("Bericht ohne Vorlage");
  const mappe = new ExcelJS.Workbook();
  await mappe.xlsx.load(original.buffer.slice(original.byteOffset, original.byteOffset + original.byteLength) as ArrayBuffer);
  mappe.calcProperties.fullCalcOnLoad = true;

  const gefuellt = new Set<string>();
  for (const w of v.werte) {
    if (!w.fundstelle) continue;
    const trenner = w.fundstelle.lastIndexOf("!");
    const blatt = mappe.getWorksheet(w.fundstelle.slice(0, trenner));
    if (!blatt) continue;
    const zelle = blatt.getCell(w.fundstelle.slice(trenner + 1));
    const z = w.wert;
    const istZahl = !z.unbekannt && z.roh != null && z.typ && z.typ !== "text" && z.typ !== "datum";
    if (istZahl) {
      const d = dezimal(z.roh!);
      // erst die Excel-Zelle ist eine Gleitkommazahl; Prozent als Anteil
      zelle.value = (z.typ === "prozent" ? d.dividedBy(100) : d).toNumber();
      if (z.typ === "prozent") zelle.numFmt = "0.00%";
    } else {
      zelle.value = z.text;
      zelle.font = { ...zelle.font, color: { argb: ROT } };
    }
    zelle.note = [z.hinweis, z.quelle, z.stichtag ? fuelle(tw.stand, { datum: f.datum(z.stichtag) }) : null, w.laut ? fuelle(tv.lautNotiz, { wert: w.laut }) : null].filter(Boolean).join("\n") || tv.ausDatenbank;
    gefuellt.add(`${blatt.name}!${zelle.address}`);
  }

  // Übrige feste Zahlen der Vorlage kennzeichnen (keine Formeln, keine Datumswerte).
  const fremd: string[] = [];
  mappe.eachSheet((blatt) =>
    blatt.eachRow((zeile) =>
      zeile.eachCell((zelle) => {
        if (typeof zelle.value !== "number" || gefuellt.has(`${blatt.name}!${zelle.address}`)) return;
        zelle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GELB } };
        zelle.note = tv.wertDerVorlage;
        fremd.push(`${blatt.name}!${zelle.address}`);
      }),
    ),
  );

  const vergeben = new Set(mappe.worksheets.map((b) => b.name.toLowerCase()));
  const a = mappe.addWorksheet(blattName(tv.abgleichBlatt, vergeben));
  a.addRow([`${inhalt.titel}: ${inhalt.umfang}`]).font = { bold: true, size: 14 };
  a.addRow([inhalt.untertitel]);
  if (inhalt.kennzeichnung) a.addRow([inhalt.kennzeichnung]).font = { bold: true, color: { argb: ROT } };
  a.addRow([fuelle(tw.erstelltText, { datum: f.datumZeit(new Date(inhalt.erstelltAm)), name: inhalt.erstelltVon })]);
  a.addRow([status.status === "FREIGEGEBEN" && status.freigegebenAm ? fuelle(tw.freigabeText, { datum: f.datumZeit(status.freigegebenAm), name: status.freigegebenVon ?? "" }) : tw.entwurf]);
  a.addRow([]);
  a.addRow([tv.spalten.abschnitt, tv.spalten.position, tv.spalten.zelle, tv.spalten.wert, tv.spalten.laut, tw.quelleStand]).font = { bold: true };
  for (const w of v.werte) {
    const r = a.addRow([w.abschnitt, w.bezeichnung, w.fundstelle ?? "–", w.wert.text, w.laut ?? "–", [w.wert.hinweis, w.wert.quelle, w.wert.stichtag ? fuelle(tw.stand, { datum: f.datum(w.wert.stichtag) }) : null].filter(Boolean).join(" · ")]);
    if (w.wert.unbekannt) r.getCell(4).font = { color: { argb: ROT } };
  }
  a.addRow([]);
  if (fremd.length) a.addRow([fuelle(tv.fremdeZellen, { anzahl: fremd.length, zellen: fremd.slice(0, 40).join(", ") })]).font = { color: { argb: ROT } };
  a.addRow([tw.quellen]).font = { bold: true };
  for (const q of inhalt.quellen) a.addRow([q]);
  [30, 44, 18, 22, 22, 80].forEach((b, i) => (a.getColumn(i + 1).width = b));

  return new Uint8Array(await mappe.xlsx.writeBuffer());
}

/** Zellen einer Excel-Vorlage als Text für die Strukturanalyse (Formeln mit ihrem letzten Ergebnis). */
export async function leseExcelVorlage(daten: Uint8Array): Promise<Array<{ name: string; zeilen: Array<Array<{ adresse: string; wert: string }>> }>> {
  const mappe = new ExcelJS.Workbook();
  await mappe.xlsx.load(daten.buffer.slice(daten.byteOffset, daten.byteOffset + daten.byteLength) as ArrayBuffer);
  const text = (w: ExcelJS.CellValue): string => {
    if (w == null) return "";
    if (typeof w === "number") return String(w);
    if (w instanceof Date) return w.toISOString().slice(0, 10);
    if (typeof w === "object") {
      if ("result" in w) return text(w.result as ExcelJS.CellValue);
      if ("richText" in w) return w.richText.map((x) => x.text).join("");
      if ("text" in w) return String(w.text);
      return "";
    }
    return String(w);
  };
  return mappe.worksheets.slice(0, 20).map((blatt) => {
    const zeilen: Array<Array<{ adresse: string; wert: string }>> = [];
    blatt.eachRow((zeile, nr) => {
      if (nr > 500) return;
      const zellen: Array<{ adresse: string; wert: string }> = [];
      zeile.eachCell((zelle, spalte) => {
        if (spalte <= 30) zellen.push({ adresse: zelle.address, wert: text(zelle.value).slice(0, 300) });
      });
      zeilen.push(zellen);
    });
    return { name: blatt.name, zeilen };
  });
}
