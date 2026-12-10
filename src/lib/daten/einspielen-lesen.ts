import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import MsgReader from "@kenjiuno/msgreader";
import { simpleParser } from "mailparser";
import { erkenneFormat, istBeiwerk, type AblehnGrund, type DateiFormat } from "@/lib/einspielen/format";
import type { TabellenBlatt } from "@/lib/einspielen/erkennung";
import { dekodiere } from "@/lib/import/csv";
import { leseTabelle } from "@/lib/import/tabelle-lesen";
import { entpackeZip } from "@/lib/zip";

/**
 * Schritt 1 der Einspiel-Pipeline: Dateien auspacken (ZIP, .eml, .msg) und lesbar machen (HEIC → JPG,
 * Tabellen als Text). Links in Mails werden nie abgerufen; es zählen nur Mailtext und Anhänge.
 */

export const MAX_DATEIEN_JE_ABLAGE = 60;
const MAX_TIEFE = 2;

export type EinspielDatei = {
  daten: Uint8Array;
  dateiname: string;
  format: DateiFormat;
  /** Woraus die Datei stammt (Archiv oder Mail), für die Anzeige */
  aus: string | null;
  /** Text der Mail, aus der der Anhang stammt (Hinweis für die Erkennung, nie eine Anweisung) */
  mailtext: string | null;
};

export type Abgelehnt = { dateiname: string; grund: AblehnGrund | "xls" | "heic" | "zuTief" | "zuViele" | "archivLeer" | "nichtLesbar" };

const ausfuehren = promisify(execFile);

/** HEIC/HEIF in JPG umwandeln (heif-convert oder ImageMagick, falls auf dem Server vorhanden); sonst null. */
async function heicAlsJpg(daten: Uint8Array): Promise<Uint8Array | null> {
  const ordner = await mkdtemp(join(tmpdir(), "heic-"));
  const ein = join(ordner, "bild.heic");
  const aus = join(ordner, "bild.jpg");
  try {
    await writeFile(ein, daten);
    for (const [programm, argumente] of [
      ["heif-convert", ["-q", "90", ein, aus]],
      ["magick", [ein, aus]],
      ["convert", [ein, aus]],
    ] as Array<[string, string[]]>) {
      try {
        await ausfuehren(programm, argumente, { timeout: 60_000 });
        const jpg = await readFile(aus);
        if (jpg.length > 0 && jpg[0] === 0xff && jpg[1] === 0xd8) return new Uint8Array(jpg);
      } catch {
        // Programm fehlt oder kann die Datei nicht lesen: nächstes versuchen
      }
    }
    return null;
  } finally {
    await rm(ordner, { recursive: true, force: true });
  }
}

const basisName = (pfad: string) => pfad.split(/[\\/]/).pop() || pfad;

/**
 * Packt eine abgelegte Datei aus: ZIP → jede Datei einzeln, Mail → Anhänge (ohne Logos und Signaturbilder) mit dem
 * Mailtext als Hinweis; eine Mail ohne Anhang zählt mit ihrem Text. Unbekannte Formate kommen mit Grund zurück.
 */
export async function packeAus(daten: Uint8Array, dateiname: string, aus: string | null = null, mailtext: string | null = null, tiefe = 0): Promise<{ dateien: EinspielDatei[]; abgelehnt: Abgelehnt[] }> {
  const f = erkenneFormat(daten, dateiname);
  if (!f.ok) return { dateien: [], abgelehnt: [{ dateiname, grund: f.grund }] };
  const dateien: EinspielDatei[] = [];
  const abgelehnt: Abgelehnt[] = [];
  const weiter = async (inhalt: Uint8Array, name: string, herkunft: string, text: string | null) => {
    if (tiefe >= MAX_TIEFE) {
      abgelehnt.push({ dateiname: name, grund: "zuTief" });
      return;
    }
    const r = await packeAus(inhalt, name, herkunft, text, tiefe + 1);
    dateien.push(...r.dateien);
    abgelehnt.push(...r.abgelehnt);
  };

  if (f.format === "zip") {
    let eintraege: Map<string, Uint8Array>;
    try {
      eintraege = entpackeZip(daten, { dateien: 500, bytes: 200 * 1024 * 1024 });
    } catch {
      return { dateien: [], abgelehnt: [{ dateiname, grund: "nichtLesbar" }] };
    }
    const namen = [...eintraege.keys()].filter((n) => !n.endsWith("/") && !n.startsWith("__MACOSX/") && !basisName(n).startsWith(".") && eintraege.get(n)!.length > 0);
    if (namen.length === 0) return { dateien: [], abgelehnt: [{ dateiname, grund: "archivLeer" }] };
    for (const n of namen.sort()) await weiter(eintraege.get(n)!, basisName(n), dateiname, mailtext);
    return { dateien, abgelehnt };
  }

  if (f.format === "eml") {
    let mail;
    try {
      mail = await simpleParser(Buffer.from(daten), { skipHtmlToText: false, skipTextLinks: true });
    } catch {
      return { dateien: [], abgelehnt: [{ dateiname, grund: "nichtLesbar" }] };
    }
    const text = [mail.subject, mail.text].filter(Boolean).join("\n").slice(0, 20000) || null;
    let anhaenge = 0;
    for (const a of mail.attachments ?? []) {
      const inhalt = new Uint8Array(a.content);
      const name = a.filename || "Anhang";
      const format = erkenneFormat(inhalt, name);
      if (format.ok && istBeiwerk({ inline: a.contentDisposition === "inline" || !!a.cid, groesse: inhalt.length, format: format.format })) continue;
      anhaenge++;
      await weiter(inhalt, name, dateiname, text);
    }
    if (anhaenge === 0 && text) dateien.push({ daten: new TextEncoder().encode(text), dateiname: `${dateiname.replace(/\.eml$/i, "")}.txt`, format: "text", aus: dateiname, mailtext: null });
    return { dateien, abgelehnt };
  }

  if (f.format === "msg") {
    try {
      const leser = new MsgReader(daten.buffer.slice(daten.byteOffset, daten.byteOffset + daten.byteLength) as ArrayBuffer);
      const info = leser.getFileData();
      const text = [info.subject, info.body].filter(Boolean).join("\n").slice(0, 20000) || null;
      let anhaenge = 0;
      for (const a of info.attachments ?? []) {
        const x = leser.getAttachment(a);
        const inhalt = new Uint8Array(x.content);
        const name = x.fileName || a.fileName || "Anhang";
        const format = erkenneFormat(inhalt, name);
        if (format.ok && istBeiwerk({ inline: !!a.pidContentId, groesse: inhalt.length, format: format.format })) continue;
        anhaenge++;
        await weiter(inhalt, name, dateiname, text);
      }
      if (anhaenge === 0 && text) dateien.push({ daten: new TextEncoder().encode(text), dateiname: `${dateiname.replace(/\.msg$/i, "")}.txt`, format: "text", aus: dateiname, mailtext: null });
      return { dateien, abgelehnt };
    } catch {
      return { dateien: [], abgelehnt: [{ dateiname, grund: "nichtLesbar" }] };
    }
  }

  if (f.format === "xls") return { dateien: [], abgelehnt: [{ dateiname, grund: "xls" }] };
  if (f.format === "heic") {
    const jpg = await heicAlsJpg(daten);
    if (!jpg) return { dateien: [], abgelehnt: [{ dateiname, grund: "heic" }] };
    return { dateien: [{ daten: jpg, dateiname: dateiname.replace(/\.(heic|heif)$/i, "") + ".jpg", format: "bild", aus: aus ?? dateiname, mailtext }], abgelehnt: [] };
  }
  return { dateien: [{ daten, dateiname, format: f.format, aus, mailtext }], abgelehnt: [] };
}

/** MIME-Typ und Endung zum Speichern je Format. */
export const FORMAT_TYP: Record<Exclude<DateiFormat, "heic" | "xls" | "eml" | "msg" | "zip">, { mimeType: string; endung: string } | null> = {
  pdf: { mimeType: "application/pdf", endung: "pdf" },
  bild: null, // am Inhalt (JPG, PNG, WebP)
  xlsx: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", endung: "xlsx" },
  csv: { mimeType: "text/csv", endung: "csv" },
  camt: { mimeType: "application/xml", endung: "xml" },
  mt940: { mimeType: "text/plain", endung: "txt" },
  text: { mimeType: "text/plain", endung: "txt" },
};

const MAX_TEXT = 60_000;

/** Tabellen als Blätter (für die Erkennung der Art) und als Text (für Zuordnung und KI): je Blatt eine „Seite“. */
export async function leseTabellenText(daten: Uint8Array, format: "csv" | "xlsx"): Promise<{ blaetter: TabellenBlatt[]; seiten: string[] }> {
  const erste = await leseTabelle(daten, {});
  if (!erste.ok) return { blaetter: [], seiten: [] };
  const blaetter: TabellenBlatt[] = [{ blatt: erste.tabelle.blatt, zeilen: erste.tabelle.zeilen }];
  if (format === "xlsx") {
    for (const name of erste.tabelle.blaetter.slice(0, 12)) {
      if (name === erste.tabelle.blatt) continue;
      const b = await leseTabelle(daten, { blatt: name });
      if (b.ok) blaetter.push({ blatt: name, zeilen: b.tabelle.zeilen });
    }
  }
  const seiten = blaetter.map((b) => [b.blatt ? `Blatt ${b.blatt}` : "", ...b.zeilen.slice(0, 400).map((z) => z.filter((c) => c !== "").join("\t"))].filter(Boolean).join("\n").slice(0, MAX_TEXT));
  return { blaetter, seiten };
}

/** Text einer Textdatei bzw. eines Kontoauszugs als eine Seite (gekürzt). */
export const textSeite = (daten: Uint8Array) => [dekodiere(daten).replace(/\u0000/g, "").slice(0, MAX_TEXT)];
