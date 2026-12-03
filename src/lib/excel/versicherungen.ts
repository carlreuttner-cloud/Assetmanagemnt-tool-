/**
 * Excel-Vorlage für viele Policen auf einmal und Lesen der ausgefüllten Datei. Die Vorlage enthält
 * nur Überschriften (keine Beispielwerte), ein Blatt mit erlaubten Werten und die Häuser des Mandanten.
 */
import "server-only";
import ExcelJS from "exceljs";
import type { Texte } from "@/i18n";
import { IMPORT_SPALTEN, type ImportBestand, type ImportSpalte, type ImportTexte } from "@/lib/import/versicherungen";
import { RISIKEN, VERSICHERUNG_ARTEN, VERSICHERUNG_ZAHLWEISEN } from "@/lib/versicherung";

export function importTexte(t: Texte): ImportTexte {
  const tv = t.versicherungen;
  const spalten = Object.fromEntries(
    IMPORT_SPALTEN.map((s) => [s, (RISIKEN as readonly string[]).includes(s) ? tv.risiken[s as (typeof RISIKEN)[number]] : tv.felder[s as Exclude<ImportSpalte, (typeof RISIKEN)[number]>]]),
  ) as Record<ImportSpalte, string>;
  return { spalten, arten: tv.arten, artenKurz: tv.artenKurz, zahlweisen: tv.zahlweisen, ja: t.allgemein.ja, nein: t.allgemein.nein };
}

export async function versicherungVorlage(t: Texte, bestand: ImportBestand): Promise<Uint8Array> {
  const tv = t.versicherungen;
  const ti = tv.import;
  const it = importTexte(t);
  const mappe = new ExcelJS.Workbook();
  const blatt = mappe.addWorksheet(ti.blattPolicen);
  const kopf = blatt.addRow(IMPORT_SPALTEN.map((s) => it.spalten[s]));
  kopf.font = { bold: true };
  IMPORT_SPALTEN.forEach((s, i) => {
    blatt.getColumn(i + 1).width = Math.max(14, it.spalten[s].length + 2);
    const hinweis = ti.spaltenHinweise[s as keyof typeof ti.spaltenHinweise];
    if (hinweis) kopf.getCell(i + 1).note = hinweis;
  });
  blatt.views = [{ state: "frozen", ySplit: 1 }];

  const w = mappe.addWorksheet(ti.blattWerte);
  w.addRow([ti.hinweisZeile]).font = { italic: true };
  w.addRow([]);
  w.addRow([tv.felder.art, tv.felder.zahlweise, `${t.allgemein.ja}/${t.allgemein.nein}`]).font = { bold: true };
  const n = Math.max(VERSICHERUNG_ARTEN.length, VERSICHERUNG_ZAHLWEISEN.length, 2);
  for (let i = 0; i < n; i++) {
    w.addRow([VERSICHERUNG_ARTEN[i] ? tv.arten[VERSICHERUNG_ARTEN[i]] : null, VERSICHERUNG_ZAHLWEISEN[i] ? tv.zahlweisen[VERSICHERUNG_ZAHLWEISEN[i]] : null, i === 0 ? t.allgemein.ja : i === 1 ? t.allgemein.nein : null]);
  }
  [34, 18, 10].forEach((b, i) => (w.getColumn(i + 1).width = b));

  const h = mappe.addWorksheet(ti.blattHaeuser);
  h.addRow([tv.felder.haus, tv.felder.gesellschaft]).font = { bold: true };
  const gesName = new Map(bestand.gesellschaften.map((g) => [g.id, g.name]));
  for (const x of bestand.haeuser) h.addRow([x.bezeichnung, gesName.get(x.gesellschaftId) ?? ""]);
  [40, 44].forEach((b, i) => (h.getColumn(i + 1).width = b));

  return new Uint8Array(await mappe.xlsx.writeBuffer());
}

type Zelle = string | number | boolean | Date | null;

/** Erstes Blatt als Tabelle (Formeln mit ihrem Ergebnis, Rich-Text als Text). */
export async function leseExcelTabelle(daten: Uint8Array): Promise<Zelle[][]> {
  const mappe = new ExcelJS.Workbook();
  await mappe.xlsx.load(daten.buffer.slice(daten.byteOffset, daten.byteOffset + daten.byteLength) as ArrayBuffer);
  const blatt = mappe.worksheets[0];
  if (!blatt) return [];
  const zeilen: Zelle[][] = [];
  blatt.eachRow({ includeEmpty: true }, (zeile, nr) => {
    const werte: Zelle[] = [];
    zeile.eachCell({ includeEmpty: true }, (zelle, spalte) => {
      werte[spalte - 1] = zellwert(zelle.value);
    });
    zeilen[nr - 1] = werte;
  });
  return Array.from(zeilen, (z) => z ?? []);
}

function zellwert(v: ExcelJS.CellValue): Zelle {
  if (v == null) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v) return zellwert(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
  }
  return null;
}
