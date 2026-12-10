/**
 * Dateiformat am Inhalt erkennen (reine Funktion). Angenommen werden PDF, Bilder (JPG, PNG, WebP, HEIC),
 * Excel (.xlsx, .xls), CSV, Kontoauszüge (CAMT.053, MT940), Mails (.eml, .msg) und ZIP-Archive.
 * Alles andere wird mit Grund abgelehnt, nie still ignoriert.
 */

export type DateiFormat = "pdf" | "bild" | "heic" | "xlsx" | "xls" | "csv" | "camt" | "mt940" | "eml" | "msg" | "zip" | "text";

export type AblehnGrund = "leer" | "zuGross" | "ausfuehrbar" | "office" | "unbekannt";

export type FormatErgebnis = { ok: true; format: DateiFormat } | { ok: false; grund: AblehnGrund };

const latin = (daten: Uint8Array, von = 0, bis = daten.length) => new TextDecoder("latin1").decode(daten.subarray(von, bis));

function enthaelt(daten: Uint8Array, text: string, utf16 = false): boolean {
  const nadel = utf16 ? Buffer.from(text, "utf16le") : Buffer.from(text, "latin1");
  return Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength).includes(nadel);
}

const endungVon = (dateiname: string) => (dateiname.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1] ?? "");

/** Sieht der Text wie eine Tabelle aus? Mindestens zwei Zeilen mit demselben Trenner (; Tab , |). */
export function istTabellenText(text: string): boolean {
  const zeilen = text.split(/\r?\n/).filter((z) => z.trim()).slice(0, 30);
  if (zeilen.length < 2) return false;
  return [";", "\t", ",", "|"].some((trenner) => {
    const mit = zeilen.filter((z) => z.split(trenner).length >= 3).length;
    return mit >= 2 && mit >= zeilen.length * 0.6;
  });
}

const MAIL_KOPF = /^(received|from|to|subject|date|return-path|mime-version|message-id|delivered-to|content-type|x-[\w-]+):/im;

export function erkenneFormat(daten: Uint8Array, dateiname: string): FormatErgebnis {
  if (daten.length === 0) return { ok: false, grund: "leer" };
  const endung = endungVon(dateiname);
  const kopf = latin(daten, 0, 16);
  if (kopf.startsWith("%PDF-")) return { ok: true, format: "pdf" };
  if (daten[0] === 0xff && daten[1] === 0xd8 && daten[2] === 0xff) return { ok: true, format: "bild" };
  if (daten[0] === 0x89 && kopf.slice(1, 4) === "PNG") return { ok: true, format: "bild" };
  if (kopf.startsWith("RIFF") && kopf.slice(8, 12) === "WEBP") return { ok: true, format: "bild" };
  // HEIC/HEIF: ISO-Medien-Container mit Marke heic, heix, hevc, mif1 …
  if (kopf.slice(4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(kopf.slice(8, 12))) return { ok: true, format: "heic" };
  // ZIP: Excel-Arbeitsmappe, anderes Office-Dokument oder Archiv
  if (daten[0] === 0x50 && daten[1] === 0x4b && (daten[2] === 0x03 || daten[2] === 0x05) && (daten[3] === 0x04 || daten[3] === 0x06)) {
    if (enthaelt(daten, "xl/workbook.xml")) return { ok: true, format: "xlsx" };
    if (enthaelt(daten, "word/document.xml") || enthaelt(daten, "ppt/presentation.xml")) return { ok: false, grund: "office" };
    return { ok: true, format: "zip" };
  }
  // Altes Office-Format (Compound File): Outlook-Nachricht oder Excel 97–2003
  if (daten[0] === 0xd0 && daten[1] === 0xcf && daten[2] === 0x11 && daten[3] === 0xe0) {
    if (endung === "msg" || enthaelt(daten, "__substg1.0_", true)) return { ok: true, format: "msg" };
    if (endung === "xls" || enthaelt(daten, "Workbook", true)) return { ok: true, format: "xls" };
    return { ok: false, grund: "office" };
  }
  if (kopf.startsWith("MZ") || kopf.startsWith("\x7fELF") || kopf.startsWith("#!")) return { ok: false, grund: "ausfuehrbar" };
  // Text: keine Steuerzeichen außer Zeilenumbruch und Tabulator in den ersten 4 KB
  const probe = daten.subarray(0, 4096);
  if (probe.some((b) => b < 9 || (b > 13 && b < 32 && b !== 27))) return { ok: false, grund: "unbekannt" };
  const anfang = latin(daten, 0, 6000).replace(/^﻿|^\xEF\xBB\xBF/, "").trimStart();
  if (anfang.startsWith("<?xml") || anfang.startsWith("<Document")) {
    return /camt\.05\d|BkToCstmr/.test(latin(daten, 0, 20000)) ? { ok: true, format: "camt" } : { ok: false, grund: "unbekannt" };
  }
  if (/(^|\n):20:/.test(anfang) && /\n:6[01][FM]?:/.test(latin(daten, 0, 60000))) return { ok: true, format: "mt940" };
  if (endung === "eml" || (MAIL_KOPF.test(anfang.slice(0, 400)) && /\r?\n\r?\n/.test(anfang) && (anfang.match(new RegExp(MAIL_KOPF.source, "gim"))?.length ?? 0) >= 3)) return { ok: true, format: "eml" };
  if (endung === "csv" || endung === "tsv" || istTabellenText(anfang)) return { ok: true, format: "csv" };
  if (endung === "txt" || endung === "") return { ok: true, format: "text" };
  return { ok: false, grund: "unbekannt" };
}

/** Anhänge, die in Mails nur Beiwerk sind: sehr kleine eingebettete Bilder (Logos, Signaturen). */
export function istBeiwerk(a: { inline: boolean; groesse: number; format: DateiFormat }): boolean {
  return a.format === "bild" && (a.inline || a.groesse < 8 * 1024) && a.groesse < 40 * 1024;
}
