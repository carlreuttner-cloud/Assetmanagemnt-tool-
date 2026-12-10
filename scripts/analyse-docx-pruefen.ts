/**
 * Rauchtest für Word-Berichte (Analysen, Prompt 10): prüft Struktur (Relationen, Inhaltstypen,
 * Kommentare), parst alle XML-Teile mit xmllint und wandelt die Datei mit LibreOffice (falls
 * installiert) in PDF um. Ersetzt nicht das Öffnen in echtem Word.
 *
 * Aufruf: npx tsx scripts/analyse-docx-pruefen.ts <datei.docx> [weitere.docx …]
 * Das PDF liegt danach neben der Word-Datei.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pruefeDocxStruktur } from "../src/lib/docx/pruefen";

function vorhanden(befehl: string): boolean {
  try {
    execFileSync(befehl, ["--version"], { stdio: "ignore", timeout: 30000 });
    return true;
  } catch {
    return false;
  }
}

const dateien = process.argv.slice(2);
if (!dateien.length) {
  console.error("Aufruf: npx tsx scripts/analyse-docx-pruefen.ts <datei.docx> …");
  process.exit(2);
}
const xmllint = vorhanden("xmllint");
const soffice = vorhanden("soffice");
let fehlerGesamt = 0;
for (const pfad of dateien.map((d) => resolve(d))) {
  const { teile, fehler } = pruefeDocxStruktur(new Uint8Array(readFileSync(pfad)));
  if (xmllint)
    for (const [p, d] of teile) {
      if (!p.endsWith(".xml") && !p.endsWith(".rels")) continue;
      try {
        execFileSync("xmllint", ["--noout", "--nonet", "-"], { input: Buffer.from(d), stdio: ["pipe", "ignore", "pipe"] });
      } catch (e) {
        fehler.push(`${p}: ${String((e as { stderr?: Buffer }).stderr ?? e).slice(0, 300)}`);
      }
    }
  let pdf = "";
  if (soffice) {
    const profil = mkdtempSync(join(tmpdir(), "lo-"));
    try {
      execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${profil}`, "--convert-to", "pdf", "--outdir", dirname(pfad), pfad], { stdio: "ignore", timeout: 180000 });
      pdf = join(dirname(pfad), basename(pfad).replace(/\.docx$/i, ".pdf"));
    } catch (e) {
      fehler.push(`LibreOffice: ${String(e).slice(0, 300)}`);
    }
  }
  fehlerGesamt += fehler.length;
  console.log(`${basename(pfad)}: ${teile.size} Teile, ${fehler.length ? `${fehler.length} Fehler` : "in Ordnung"}${xmllint ? "" : " (ohne xmllint)"}${pdf ? ` · PDF: ${pdf}` : soffice ? "" : " (ohne LibreOffice)"}`);
  for (const f of fehler) console.log(`  - ${f}`);
}
process.exit(fehlerGesamt ? 1 : 0);
