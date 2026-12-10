import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

/**
 * Einfacher Dateispeicher im Verzeichnis UPLOAD_DIR (Docker-Volume). Dateien liegen je Mandant
 * getrennt und werden nur über die App ausgeliefert (Route mit Rechteprüfung), nie direkt.
 * Im Produktionsaufbau sichert das Backup dieses Volume mit (docs/betrieb/server-einrichten.md).
 */

export const BILD_TYPEN: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_BILD_MB = 10;

function basis() {
  // Kommentar verhindert, dass Turbopack beim Build das ganze Projekt als Dateizugriff mitnimmt.
  return resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR ?? "./uploads");
}

function vollerPfad(relativ: string) {
  const voll = resolve(/* turbopackIgnore: true */ basis(), relativ);
  if (!voll.startsWith(basis() + sep)) throw new Error("Ungültiger Speicherpfad");
  return voll;
}

/** Prüft die ersten Bytes, damit kein anderer Dateityp als Bild durchgeht. */
export function bildTypAusInhalt(daten: Uint8Array): string | null {
  if (daten[0] === 0xff && daten[1] === 0xd8 && daten[2] === 0xff) return "image/jpeg";
  if (daten[0] === 0x89 && daten[1] === 0x50 && daten[2] === 0x4e && daten[3] === 0x47) return "image/png";
  const text = new TextDecoder("latin1").decode(daten.slice(0, 12));
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function speichere(mandantId: string, ordner: string, endung: string, daten: Uint8Array): Promise<string> {
  const relativ = join(/* turbopackIgnore: true */ mandantId, ordner, `${randomUUID()}.${endung}`);
  const voll = vollerPfad(relativ);
  await mkdir(dirname(voll), { recursive: true });
  await writeFile(voll, daten);
  return relativ;
}

/** Absoluter Pfad einer gespeicherten Datei, z. B. für Texterkennung mit externen Programmen. */
export function pfadAufDisk(relativ: string): string {
  return vollerPfad(relativ);
}

/** Dokumenttypen für den Upload (PDF und Bilder für die Texterkennung). */
export const DOKUMENT_TYPEN: Record<string, string> = { "application/pdf": "pdf", ...BILD_TYPEN };
export const MAX_DOKUMENT_MB = 30;

/** Prüft die ersten Bytes: PDF oder eines der Bildformate. */
export function dokumentTypAusInhalt(daten: Uint8Array): string | null {
  if (new TextDecoder("latin1").decode(daten.slice(0, 5)) === "%PDF-") return "application/pdf";
  return bildTypAusInhalt(daten);
}

export async function lese(relativ: string): Promise<Buffer> {
  return readFile(vollerPfad(relativ));
}

export async function entferne(relativ: string): Promise<void> {
  await unlink(vollerPfad(relativ)).catch(() => undefined);
}

/** Tabellen und Kontoauszüge, die als Originaldatei eines Imports aufbewahrt werden (nur Ablage und Download, keine Texterkennung). */
export const TABELLEN_TYPEN: Record<string, string> = {
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "text/csv": "csv",
  "application/xml": "xml",
  "text/plain": "txt",
};

/** Typen, die der Browser direkt anzeigen darf; alles andere wird als Download ausgeliefert. */
export const INLINE_TYPEN = new Set(Object.keys(DOKUMENT_TYPEN));

/**
 * Typ einer Importdatei am Inhalt (PDF, Bilder, Excel) bzw. – bei Text – an der Endung. Gibt null zurück,
 * wenn die Datei weder Dokument noch Tabelle ist (z. B. ausführbare Datei).
 */
export function importTypAusInhalt(daten: Uint8Array, dateiname: string): { mimeType: string; endung: string } | null {
  const dokument = dokumentTypAusInhalt(daten);
  if (dokument) return { mimeType: dokument, endung: DOKUMENT_TYPEN[dokument] };
  const endung = dateiname.toLowerCase().split(".").pop() ?? "";
  // Excel-Arbeitsmappe: ZIP mit „xl/workbook.xml“ (die Endung allein genügt nicht, sie muss aber auch nicht stimmen)
  if (daten[0] === 0x50 && daten[1] === 0x4b && daten[2] === 0x03 && daten[3] === 0x04 && Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength).includes("xl/workbook.xml"))
    return { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", endung: "xlsx" };
  if (daten[0] === 0xd0 && daten[1] === 0xcf && daten[2] === 0x11 && daten[3] === 0xe0) return { mimeType: "application/vnd.ms-excel", endung: "xls" };
  // Text: keine Steuerzeichen außer Zeilenumbruch und Tabulator in den ersten 4 KB
  const probe = daten.slice(0, 4096);
  if (probe.some((b) => b < 9 || (b > 13 && b < 32 && b !== 27))) return null;
  const anfang = new TextDecoder("latin1").decode(probe).trimStart();
  if (anfang.startsWith("<?xml") || anfang.startsWith("<Document")) return { mimeType: "application/xml", endung: "xml" };
  if (endung === "csv" || endung === "tsv") return { mimeType: "text/csv", endung: "csv" };
  return { mimeType: "text/plain", endung: "txt" };
}
