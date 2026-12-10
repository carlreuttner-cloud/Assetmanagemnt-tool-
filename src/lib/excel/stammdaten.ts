/**
 * Excel-Vorlage für die Stammdaten-Ersteinrichtung: je Objektart ein Blatt mit Überschriften (Pflichtfelder mit *),
 * Auswahllisten und einer Beispielzeile („Beispiel: …“, wird beim Einspielen übersprungen). Die Vorlage läuft durch
 * das Fenster „Daten einspielen“ (Art „Stammdaten“); gelesen wird sie von `src/lib/import/stammdaten.ts`.
 */
import "server-only";
import ExcelJS from "exceljs";
import { fuelle, type Texte } from "@/i18n";
import { STAMM_BLAETTER, STAMM_FELDER, type StammBlatt } from "@/lib/import/stammdaten";

/** Zeilen je Blatt, für die die Auswahllisten gelten */
const MAX_ZEILEN = 1000;

export async function stammdatenVorlage(t: Texte): Promise<Uint8Array> {
  const ts = t.stammdaten;
  const mappe = new ExcelJS.Workbook();
  for (const b of STAMM_BLAETTER) {
    const blatt = mappe.addWorksheet(ts.blaetter[b]);
    const felder = STAMM_FELDER[b];
    const namen = ts.felder[b] as Record<string, string>;
    const hinweise = ts.feldHinweise[b] as Record<string, string | undefined>;
    const kopf = blatt.addRow(felder.map((d) => `${namen[d.feld]}${d.pflicht ? " *" : ""}`));
    kopf.font = { bold: true };
    felder.forEach((d, i) => {
      blatt.getColumn(i + 1).width = Math.max(16, namen[d.feld].length + 6);
      const auswahl = d.auswahl ? Object.keys(d.auswahl).map((k) => (ts.auswahl as Record<string, string>)[k]) : null;
      const teile = [d.pflicht ? ts.vorlage.pflicht : null, hinweise[d.feld], d.verweis ? fuelle(ts.vorlage.verweis, { blatt: ts.blaetter[d.verweis] }) : null, auswahl ? `${ts.vorlage.erlaubt} ${auswahl.join(", ")}` : null].filter(Boolean);
      if (teile.length > 0) kopf.getCell(i + 1).note = teile.join(" ");
      if (auswahl) {
        for (let z = 2; z <= MAX_ZEILEN; z++) blatt.getCell(z, i + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${auswahl.join(",")}"`], showErrorMessage: true, error: `${ts.vorlage.erlaubt} ${auswahl.join(", ")}` };
      }
    });
    const beispiel = ts.beispiele[b] as readonly string[];
    const zeile = blatt.addRow(felder.map((_, i) => (i === 0 ? `${ts.vorlage.beispiel} ${beispiel[i] ?? ""}` : (beispiel[i] ?? ""))));
    zeile.font = { italic: true, color: { argb: "FF808080" } };
    blatt.views = [{ state: "frozen", ySplit: 1 }];
  }
  const a = mappe.addWorksheet(ts.vorlage.blattAnleitung);
  a.getColumn(1).width = 120;
  a.addRow([ts.vorlage.titel]).font = { bold: true, size: 14 };
  a.addRow([]);
  for (const z of ts.vorlage.anleitung) a.addRow([z]).alignment = { wrapText: true, vertical: "top" };
  return new Uint8Array(await mappe.xlsx.writeBuffer());
}

/** Überschriften eines Blatts wie in der Vorlage (für Tests und Beispieldateien). */
export const vorlageKopf = (t: Texte, b: StammBlatt): string[] => STAMM_FELDER[b].map((d) => `${(t.stammdaten.felder[b] as Record<string, string>)[d.feld]}${d.pflicht ? " *" : ""}`);
