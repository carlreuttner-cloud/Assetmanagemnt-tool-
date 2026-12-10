/**
 * Gemeinsamer Tabellenleser für alle Importe: CSV, Excel (.xlsx) und – mit klarer Ablehnung – das alte
 * Excel-Format .xls. Ergebnis ist immer dieselbe Form: Blattname, alle Blätter und die Zeilen als Text,
 * wobei Zeile n der Tabelle genau Zeile n in der Datei ist (für Fundstellen „Blatt …, Zeile …“ bzw. Zelladressen).
 *
 * Die Fachparser (Mieterliste, Kreditbuchungen, Leerstandsliste, DATEV) lesen weiter CSV-Text; `alsCsv`
 * macht aus jeder Tabelle diesen Text. Zahlen aus Excel werden dabei nur als Text dargestellt (Komma als
 * Dezimaltrenner), nicht gerundet oder umgerechnet; leere Zellen bleiben leer.
 */
import ExcelJS from "exceljs";
import { Decimal } from "../geld";
import { dekodiere, leseCsv } from "./csv";

export type TabellenFormat = "csv" | "xlsx";

export interface GeleseneTabelle {
  format: TabellenFormat;
  /** Gelesenes Blatt (nur Excel) */
  blatt: string | null;
  /** Alle Blätter der Datei (nur Excel, sonst leer) */
  blaetter: string[];
  /** Zeilen als Text; Index 0 = Zeile 1 der Datei */
  zeilen: string[][];
}

export type TabellenFehler = "xls" | "keineTabelle" | "zuVieleZeilen" | "leer";

export type TabellenErgebnis = { ok: true; tabelle: GeleseneTabelle } | { ok: false; fehler: TabellenFehler; maxZeilen?: number };

/** Höchstzahl Zeilen je Tabelle; größere Dateien bitte teilen (klare Meldung statt Zeitüberschreitung). */
export const MAX_TABELLEN_ZEILEN = 50_000;

const istXlsx = (d: Uint8Array) => d[0] === 0x50 && d[1] === 0x4b && d[2] === 0x03 && d[3] === 0x04;
const istXls = (d: Uint8Array) => d[0] === 0xd0 && d[1] === 0xcf && d[2] === 0x11 && d[3] === 0xe0;

/** Ist die Datei eine Tabelle (CSV/Text, .xlsx, .xls)? Entscheidet am Inhalt, bei Text an der Endung. */
export function istTabellenDatei(daten: Uint8Array, dateiname: string): boolean {
  if (istXlsx(daten) || istXls(daten)) return true;
  return /\.(csv|tsv|txt)$/i.test(dateiname);
}

/** Spaltenbuchstaben wie in Excel: 0 → A, 25 → Z, 26 → AA. */
export function spaltenName(spalte: number): string {
  let s = "";
  let n = spalte + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Zelladresse wie „B12“ (Zeile ab 1, Spalte ab 0). */
export function zellAdresse(zeile: number, spalte: number): string {
  return `${spaltenName(spalte)}${zeile}`;
}

const zweistellig = (n: number) => String(n).padStart(2, "0");

/** Text einer Zahl ohne Tausendertrennzeichen, mit Komma (wie in einer deutschen CSV). Keine Rundung. */
function zahlText(n: number, prozent: boolean): string {
  if (!Number.isFinite(n)) return "";
  // Wie Excel auf 15 gültige Stellen (keine Gleitkomma-Reste wie 0,30000000000000004), sonst unverändert.
  const d = new Decimal(String(Number(n.toPrecision(15))));
  return (prozent ? `${d.times(100).toFixed()} %` : d.toFixed()).replace(".", ",");
}

function zellText(wert: ExcelJS.CellValue, format: string | undefined): string {
  if (wert === null || wert === undefined) return "";
  if (typeof wert === "string") return wert.replace(/\r?\n/g, " ").trim();
  if (typeof wert === "number") return zahlText(wert, !!format && /%/.test(format));
  if (typeof wert === "boolean") return wert ? "ja" : "nein";
  if (wert instanceof Date) {
    // exceljs liefert Datumszellen als UTC-Mitternacht des Kalendertags
    return `${zweistellig(wert.getUTCDate())}.${zweistellig(wert.getUTCMonth() + 1)}.${wert.getUTCFullYear()}`;
  }
  if (typeof wert === "object") {
    if ("result" in wert) return zellText(wert.result as ExcelJS.CellValue, format);
    if ("richText" in wert) return wert.richText.map((r) => r.text).join("").trim();
    if ("text" in wert) return String(wert.text).trim();
    if ("error" in wert) return "";
  }
  return "";
}

/** Liest alle Zeilen eines Excel-Blatts als Text (Zeile n = Index n−1). */
function leseBlatt(blatt: ExcelJS.Worksheet): string[][] {
  const zeilen: string[][] = [];
  blatt.eachRow({ includeEmpty: true }, (zeile, nr) => {
    const werte: string[] = [];
    zeile.eachCell({ includeEmpty: true }, (zelle, spalte) => {
      werte[spalte - 1] = zellText(zelle.value, zelle.numFmt);
    });
    zeilen[nr - 1] = Array.from(werte, (w) => w ?? "");
  });
  return Array.from(zeilen, (z) => z ?? []);
}

/**
 * Liest eine Tabellendatei. Bei Excel wird das gewünschte Blatt gelesen, sonst das erste mit Inhalt.
 * Das alte Format .xls wird abgelehnt (es gibt dafür keine gepflegte Bibliothek ohne bekannte Sicherheitslücken).
 */
export async function leseTabelle(daten: Uint8Array, optionen: { blatt?: string | null; maxZeilen?: number } = {}): Promise<TabellenErgebnis> {
  const max = optionen.maxZeilen ?? MAX_TABELLEN_ZEILEN;
  if (daten.length === 0) return { ok: false, fehler: "leer" };
  if (istXls(daten)) return { ok: false, fehler: "xls" };
  if (istXlsx(daten)) {
    const mappe = new ExcelJS.Workbook();
    try {
      await mappe.xlsx.load(daten.buffer.slice(daten.byteOffset, daten.byteOffset + daten.byteLength) as ArrayBuffer);
    } catch {
      return { ok: false, fehler: "keineTabelle" };
    }
    const blaetter = mappe.worksheets.filter((b) => b.state !== "veryHidden").map((b) => b.name);
    const gewuenscht = optionen.blatt ? mappe.worksheets.find((b) => b.name === optionen.blatt) : undefined;
    const blatt = gewuenscht ?? mappe.worksheets.find((b) => b.state === "visible" && b.actualRowCount > 0) ?? mappe.worksheets[0];
    if (!blatt) return { ok: false, fehler: "leer" };
    if (blatt.rowCount > max) return { ok: false, fehler: "zuVieleZeilen", maxZeilen: max };
    return { ok: true, tabelle: { format: "xlsx", blatt: blatt.name, blaetter, zeilen: leseBlatt(blatt) } };
  }
  const zeilen = leseCsvZeilen(dekodiere(daten));
  if (zeilen.length > max) return { ok: false, fehler: "zuVieleZeilen", maxZeilen: max };
  if (zeilen.every((z) => z.every((f) => f === ""))) return { ok: false, fehler: "leer" };
  return { ok: true, tabelle: { format: "csv", blatt: null, blaetter: [], zeilen } };
}

/**
 * CSV-Zeilen so, dass Index n−1 der Zeile n der Datei entspricht. Felder mit Zeilenumbruch in Anführungszeichen
 * (selten) werden dabei zu einem Feld mit Leerzeichen zusammengezogen; die folgenden Zeilennummern bleiben richtig.
 */
function leseCsvZeilen(text: string): string[][] {
  const zeilen = leseCsv(text);
  // Ohne Umbrüche in Feldern stimmen die Nummern bereits.
  if (!/"[^"]*\n[^"]*"/.test(text)) return zeilen;
  const aus: string[][] = [];
  for (const z of zeilen) {
    aus.push(z.map((f) => f.replace(/\n/g, " ")));
    const umbrueche = z.reduce((n, f) => n + (f.match(/\n/g)?.length ?? 0), 0);
    for (let i = 0; i < umbrueche; i++) aus.push([]);
  }
  return aus;
}

/** Schreibt Zeilen als CSV mit Semikolon; Zeile n bleibt Zeile n. */
export function alsCsv(zeilen: string[][]): string {
  const feld = (f: string) => (/[;"\n\r]/.test(f) ? `"${f.replace(/"/g, '""')}"` : f);
  return zeilen.map((z) => z.map(feld).join(";")).join("\n");
}
