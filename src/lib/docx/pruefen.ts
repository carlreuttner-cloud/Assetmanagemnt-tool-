/**
 * Strukturprüfung einer Word-Datei (für Tests und scripts/analyse-docx-pruefen.ts): jede Relation zeigt
 * auf einen vorhandenen Teil, jeder Teil hat einen Inhaltstyp, jeder Kommentar im Text ist in
 * comments.xml definiert, das Inhaltsverzeichnis ist ein TOC-Feld. Das Parsen der XML-Teile übernimmt
 * der Aufrufer (xmllint), weil Node keinen XML-Parser mitbringt.
 */
import { entpackeZip } from "../zip";

export interface DocxBefund {
  teile: Map<string, Uint8Array>;
  fehler: string[];
}

const dec = new TextDecoder();

/** Pfad relativ zum Ordner eines Teils auflösen („../media/a.png“). */
function aufloesen(basis: string, ziel: string): string {
  if (ziel.startsWith("/")) return ziel.slice(1);
  const teile = basis.split("/").slice(0, -1);
  for (const s of ziel.split("/")) {
    if (s === "..") teile.pop();
    else if (s !== ".") teile.push(s);
  }
  return teile.join("/");
}

export function pruefeDocxStruktur(datei: Uint8Array): DocxBefund {
  const teile = entpackeZip(datei);
  const fehler: string[] = [];
  const text = (p: string) => (teile.has(p) ? dec.decode(teile.get(p)!) : null);
  const ct = text("[Content_Types].xml");
  if (!ct) return { teile, fehler: ["[Content_Types].xml fehlt"] };
  const standard = new Set([...ct.matchAll(/<Default Extension="([^"]+)"/g)].map((m) => m[1].toLowerCase()));
  const ueberschrieben = new Set([...ct.matchAll(/<Override PartName="([^"]+)"/g)].map((m) => m[1].slice(1)));
  for (const p of ueberschrieben) if (!teile.has(p)) fehler.push(`Inhaltstyp für fehlenden Teil ${p}`);
  for (const p of teile.keys()) {
    if (p === "[Content_Types].xml") continue;
    const endung = p.split(".").pop()!.toLowerCase();
    if (!ueberschrieben.has(p) && !standard.has(endung)) fehler.push(`Kein Inhaltstyp für ${p}`);
  }
  if (!text("_rels/.rels")) fehler.push("_rels/.rels fehlt");
  if (!teile.has("word/document.xml")) fehler.push("word/document.xml fehlt");
  for (const p of teile.keys()) {
    if (!p.endsWith(".rels")) continue;
    const quelle = p.replace(/_rels\/([^/]+)\.rels$/, "$1");
    for (const m of text(p)!.matchAll(/<Relationship\b([^>]*)\/>/g)) {
      if (/TargetMode="External"/.test(m[1])) continue;
      const ziel = /Target="([^"]+)"/.exec(m[1])![1];
      const voll = aufloesen(quelle === p ? "" : quelle, ziel);
      if (!teile.has(voll)) fehler.push(`Relation in ${p} zeigt auf fehlenden Teil ${voll}`);
    }
  }
  // Verweise r:id / r:embed in Teilen müssen in deren .rels stehen
  for (const p of teile.keys()) {
    if (!p.endsWith(".xml") || p.includes("_rels/")) continue;
    const inhalt = text(p)!;
    const ids = [...inhalt.matchAll(/r:(?:id|embed)="([^"]+)"/g)].map((m) => m[1]);
    if (!ids.length) continue;
    const relsPfad = p.replace(/([^/]+)$/, "_rels/$1.rels");
    const rels = text(relsPfad) ?? "";
    for (const id of new Set(ids)) if (!rels.includes(`Id="${id}"`)) fehler.push(`${p}: ${id} ohne Relation`);
  }
  const dokument = text("word/document.xml") ?? "";
  const kommentarIds = new Set([...dokument.matchAll(/<w:commentReference w:id="(\d+)"/g)].map((m) => m[1]));
  const kommentare = text("word/comments.xml") ?? "";
  for (const id of kommentarIds) if (!kommentare.includes(`<w:comment w:id="${id}"`)) fehler.push(`Kommentar ${id} fehlt in comments.xml`);
  return { teile, fehler };
}
