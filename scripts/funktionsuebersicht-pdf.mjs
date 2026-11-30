// Erzeugt docs/Funktionsuebersicht.pdf aus docs/funktionsuebersicht.md.
// Aufruf: node scripts/funktionsuebersicht-pdf.mjs   (braucht Playwright mit Chromium; ist in der
// Entwicklungsumgebung vorhanden, sonst: npx playwright install chromium)
// Eigener kleiner Umsetzer für genau die Markdown-Teile, die die Übersicht nutzt:
// Überschriften, Absätze, Listen, Tabellen, Bilder, Trennlinien, fett, kursiv, Code.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const wurzel = join(dirname(fileURLToPath(import.meta.url)), "..");
const quelle = readFileSync(join(wurzel, "docs/funktionsuebersicht.md"), "utf8");

const maskiere = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const zeile = (t) =>
  maskiere(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
const status = (t) => {
  const m = /^(fertig|teilweise|geplant)\b/.exec(t.trim());
  return m ? `<span class="status ${m[1]}">${m[1]}</span>${zeile(t.trim().slice(m[1].length))}` : zeile(t);
};
const bild = (pfad) => {
  const daten = readFileSync(join(wurzel, "docs", pfad));
  return `data:image/${pfad.endsWith(".png") ? "png" : "jpeg"};base64,${daten.toString("base64")}`;
};

const zeilen = quelle.split("\n");
const html = [];
let i = 0;
let abschnitt = 0;
while (i < zeilen.length) {
  const z = zeilen[i];
  if (!z.trim()) {
    i++;
  } else if (/^---+$/.test(z.trim())) {
    i++;
  } else if (/^#{1,3} /.test(z)) {
    const stufe = z.match(/^#+/)[0].length;
    if (stufe === 2) abschnitt++;
    html.push(`<h${stufe}${stufe === 2 && abschnitt > 1 ? ' class="neu"' : ""}>${zeile(z.replace(/^#+ /, ""))}</h${stufe}>`);
    i++;
  } else if (/^!\[/.test(z)) {
    const m = /^!\[([^\]]*)\]\(([^)]+)\)/.exec(z);
    html.push(`<figure><img src="${bild(m[2])}" alt=""><figcaption>${zeile(m[1])}</figcaption></figure>`);
    i++;
  } else if (z.startsWith("|")) {
    const block = [];
    while (i < zeilen.length && zeilen[i].startsWith("|")) block.push(zeilen[i++]);
    const zellen = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    const kopf = zellen(block[0]);
    const istStatus = kopf.map((k) => k === "Status");
    html.push(
      `<table><thead><tr>${kopf.map((k) => `<th>${zeile(k)}</th>`).join("")}</tr></thead><tbody>${block
        .slice(2)
        .map((r) => `<tr>${zellen(r).map((c, n) => `<td>${istStatus[n] ? status(c) : zeile(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`,
    );
  } else if (/^(\d+\.|-) /.test(z)) {
    const geordnet = /^\d+\./.test(z);
    const punkte = [];
    while (i < zeilen.length && /^(\d+\.|-) /.test(zeilen[i])) punkte.push(zeilen[i++].replace(/^(\d+\.|-) /, ""));
    html.push(`<${geordnet ? "ol" : "ul"}>${punkte.map((p) => `<li>${zeile(p)}</li>`).join("")}</${geordnet ? "ol" : "ul"}>`);
  } else {
    const absatz = [];
    while (i < zeilen.length && zeilen[i].trim() && !/^(#|\||!\[|---|\d+\. |- )/.test(zeilen[i])) absatz.push(zeilen[i++]);
    html.push(`<p>${zeile(absatz.join(" "))}</p>`);
  }
}

const seite = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Funktionsübersicht</title><style>
  @page { size: A4 landscape; margin: 14mm 14mm 16mm; }
  body { font-family: Helvetica, Arial, sans-serif; font-size: 10pt; line-height: 1.4; color: #1e293b; }
  h1 { font-size: 24pt; margin: 0 0 4pt; color: #0f172a; }
  h2 { font-size: 16pt; margin: 14pt 0 6pt; color: #0f766e; }
  h2.neu { break-before: page; }
  h3 { font-size: 12pt; margin: 12pt 0 4pt; color: #0f172a; break-after: avoid; }
  p { margin: 4pt 0; }
  ol, ul { margin: 4pt 0 4pt 16pt; padding: 0; }
  li { margin: 2pt 0; }
  code { font-family: Menlo, Consolas, monospace; font-size: 8.5pt; background: #f1f5f9; padding: 0 2pt; border-radius: 2pt; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 8.5pt; }
  th { text-align: left; background: #f1f5f9; color: #475569; padding: 4pt 5pt; border-bottom: 1pt solid #cbd5e1; }
  td { padding: 3.5pt 5pt; border-bottom: 0.5pt solid #e2e8f0; vertical-align: top; }
  tr { break-inside: avoid; }
  thead { display: table-header-group; }
  figure { margin: 8pt 0 12pt; break-inside: avoid; text-align: center; }
  img { max-width: 78%; max-height: 118mm; border: 0.5pt solid #cbd5e1; border-radius: 3pt; }
  figcaption { font-size: 8pt; color: #64748b; margin-top: 3pt; }
  .status { display: inline-block; padding: 0 5pt; border-radius: 8pt; font-size: 8pt; font-weight: bold; }
  .status.fertig { background: #d1fae5; color: #065f46; }
  .status.teilweise { background: #fef3c7; color: #92400e; }
  .status.geplant { background: #e2e8f0; color: #334155; }
</style></head><body>${html.join("\n")}</body></html>`;

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = createRequire("/")("playwright"));
}
const browser = await chromium.launch();
const p = await browser.newPage();
await p.setContent(seite, { waitUntil: "load" });
const pdf = await p.pdf({
  format: "A4",
  landscape: true,
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: '<div style="font-size:7pt;color:#64748b;width:100%;padding:0 14mm;display:flex;justify-content:space-between"><span>Immobilien-Portfolio · Funktionsübersicht</span><span>Seite <span class="pageNumber"></span> von <span class="totalPages"></span></span></div>',
});
await browser.close();
writeFileSync(join(wurzel, "docs/Funktionsuebersicht.pdf"), pdf);
console.log(`docs/Funktionsuebersicht.pdf geschrieben (${Math.round(pdf.length / 1024)} KB)`);
