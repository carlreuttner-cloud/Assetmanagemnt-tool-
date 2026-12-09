/**
 * Rechnet die Formeln einer Excel-Datei mit LibreOffice (headless) neu und vergleicht sie mit den
 * Ergebnissen, die der Renderer als App-Wert mitgeschrieben hat. Ohne LibreOffice: `null`.
 */
import ExcelJS from "exceljs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function hatLibreOffice(): boolean {
  try {
    execFileSync("soffice", ["--version"], { stdio: "ignore", timeout: 20000 });
    return true;
  } catch {
    return false;
  }
}

/** Liefert je Formelzelle: App-Wert und von LibreOffice neu gerechneter Wert. */
export async function neuGerechnet(xlsx: ArrayBuffer): Promise<Array<{ zelle: string; app: number; neu: unknown }>> {
  const mappe = new ExcelJS.Workbook();
  await mappe.xlsx.load(xlsx);
  const erwartet: Array<{ zelle: string; app: number }> = [];
  mappe.worksheets[0].eachRow((r) =>
    r.eachCell((c) => {
      const v = c.value as { formula?: string; result?: unknown } | null;
      if (v && typeof v === "object" && "formula" in v && typeof v.result === "number") {
        erwartet.push({ zelle: c.address, app: v.result });
        // Ergebnis entfernen: LibreOffice muss selbst rechnen
        c.value = { formula: v.formula! } as ExcelJS.CellFormulaValue;
      }
    }),
  );
  const ordner = mkdtempSync(join(tmpdir(), "lo-"));
  writeFileSync(join(ordner, "ein.xlsx"), Buffer.from(await mappe.xlsx.writeBuffer()));
  execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${ordner}/profil`, "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", join(ordner, "aus"), join(ordner, "ein.xlsx")], { stdio: "ignore", timeout: 120000 });
  const neu = new ExcelJS.Workbook();
  const datei = readFileSync(join(ordner, "aus", "ein.xlsx"));
  await neu.xlsx.load(datei.buffer.slice(datei.byteOffset, datei.byteOffset + datei.byteLength) as ArrayBuffer);
  const blatt = neu.worksheets[0];
  return erwartet.map((e) => {
    const v = blatt.getCell(e.zelle).value as { result?: unknown } | number | null;
    return { ...e, neu: v && typeof v === "object" ? v.result : v };
  });
}
