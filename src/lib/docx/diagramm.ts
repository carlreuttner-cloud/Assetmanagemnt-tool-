/**
 * Echte Word-Diagramme (Analysen, Prompt 10): je Diagramm word/charts/chartN.xml mit der gemeinsamen
 * DrawingML aus src/lib/drawingml.ts und eine eingebettete Arbeitsmappe
 * word/embeddings/Microsoft_Excel_Worksheet{N}.xlsx (exceljs), auf die die Reihen verweisen. So kann man
 * in Word „Daten bearbeiten“. Die Werte stehen zusätzlich im Zwischenspeicher des Diagramms, damit
 * Word und LibreOffice es ohne Neuberechnung zeigen.
 *
 * Arten: Linie, Säulen, Balken, Wasserfall (gestapelt mit unsichtbarer Basis), Ring (Nutzungsmix).
 * Titel mit Einheit, Farben aus WORD_ANALYSE.diagramm, Legende unten, keine 3D-Effekte. Unbekannte
 * Werte bleiben leere Zellen (Lücke, nie 0).
 */
import "server-only";
import ExcelJS from "exceljs";
import type { BerichtDiagramm, DiagrammTon } from "@/lib/bericht";
import { diagrammXml, type DiagrammTeil } from "@/lib/drawingml";
import { wasserfall } from "@/lib/excel/klassisch";
import { WORD_ANALYSE } from "@/lib/farben";
import { dezimal } from "@/lib/geld";

export const BLATT = "Tabelle1";

/** Spaltenbuchstabe (1 = A). */
const spalte = (n: number): string => (n <= 26 ? String.fromCharCode(64 + n) : spalte(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26)));

/** Reihen, wie sie im Diagramm stehen (Wasserfall: Basis + Veränderung). */
export function diagrammReihen(d: BerichtDiagramm, texte: { basis: string; veraenderung: string }): Array<{ name: string; werte: Array<string | null>; gestrichelt?: boolean; art?: "linie" | "saeulen"; unsichtbar?: boolean }> {
  if (d.art !== "wasserfall") return d.reihen;
  const w = wasserfall(d.reihen[0]?.werte ?? [], d.summen ?? []);
  return [
    { name: texte.basis, werte: w.basis, unsichtbar: true },
    { name: d.reihen[0]?.name ?? texte.veraenderung, werte: w.hoehe },
  ];
}

const achsenFormat = (typ: BerichtDiagramm["typ"]) => (typ === "prozent" ? '0.0" %"' : typ === "faktor" ? '0.00" x"' : "#,##0");

/** Zahlenformat der Datenbeschriftung: Beträge in Mio. bzw. Tsd. (nur Darstellung, die Daten bleiben genau) */
function beschriftungsFormat(d: BerichtDiagramm): string {
  if (d.typ === "prozent") return '0.0" %"';
  if (d.typ === "faktor") return "0.00";
  if (d.typ !== "betrag" && d.typ !== undefined) return "#,##0";
  const max = Math.max(0, ...d.reihen.flatMap((r) => r.werte.map((w) => (w == null ? 0 : Math.abs(dezimal(w).toNumber())))));
  return max >= 1_000_000 ? '#,##0.0,," Mio."' : '#,##0," Tsd."';
}

/** Titel mit Einheit („Restschuld je Jahr in €“) */
export const diagrammTitel = (d: Pick<BerichtDiagramm, "titel" | "einheit">) => (d.einheit ? `${d.titel} in ${d.einheit}` : d.titel);

/** Farbe einer Farbrolle (Kompaktform): Akzent aus Branding bzw. WORD_ANALYSE, sonst feste Farben. */
export function tonFarbe(ton: DiagrammTon, akzent: string): string {
  switch (ton) {
    case "akzent":
      return akzent;
    case "grau":
      return WORD_ANALYSE.diagrammGrau;
    case "dunkel":
      return WORD_ANALYSE.text;
    case "warnung":
      return WORD_ANALYSE.warnung;
    case "abzug":
      return WORD_ANALYSE.unbekannt;
    case "gut":
      return WORD_ANALYSE.gut;
  }
}

/** Diagramm-XML (mit Verweis auf die Arbeitsmappe `rIdMappe`) und die eingebettete Arbeitsmappe. `akzent` ohne # (Kompaktform: Farbrollen). */
export async function wordDiagramm(d: BerichtDiagramm, texte: { basis: string; veraenderung: string }, o: { akzent?: string; ohneTitel?: boolean; kurzeAchse?: boolean } = {}): Promise<{ xml: string; mappe: Uint8Array }> {
  const reihen = diagrammReihen(d, texte);
  const n = d.x.length;
  const mappe = new ExcelJS.Workbook();
  const blatt = mappe.addWorksheet(BLATT);
  blatt.getCell(1, 1).value = "";
  reihen.forEach((r, j) => (blatt.getCell(1, 2 + j).value = r.name));
  d.x.forEach((x, i) => {
    blatt.getCell(2 + i, 1).value = x;
    reihen.forEach((r, j) => {
      const w = r.werte[i];
      // Diagrammdaten für Excel: Zahl nur als Darstellungswert; unbekannt bleibt eine leere Zelle
      if (w != null) blatt.getCell(2 + i, 2 + j).value = dezimal(w).toNumber();
    });
  });
  blatt.getColumn(1).width = 28;
  const ref = (s: number, von: number, bis = von) => `${BLATT}!$${spalte(s)}$${von}${bis !== von ? `:$${spalte(s)}$${bis}` : ""}`;
  const farben = WORD_ANALYSE.diagramm;
  const akzent = o.akzent ?? WORD_ANALYSE.akzent;
  const reihenFarbe = (j: number) => {
    const ton = d.reihenTon?.[j];
    return ton ? tonFarbe(ton, akzent) : farben[d.art === "wasserfall" ? 0 : j % farben.length];
  };
  const punktFarben = d.punktTon ? d.punktTon.map((x) => (x ? tonFarbe(x, akzent) : null)) : undefined;
  const teil: DiagrammTeil = {
    titel: diagrammTitel(d),
    richtung: d.art === "balken" ? "bar" : "col",
    gestapelt: d.art === "wasserfall" || !!d.gestapelt,
    kategorien: ref(1, 2, 1 + n),
    reihen: reihen.map((r, j) => ({
      name: r.name,
      nameRef: ref(2 + j, 1),
      werte: ref(2 + j, 2, 1 + n),
      farbe: reihenFarbe(j),
      art: d.art === "linie" ? (r.art ?? "linie") : (r.art ?? "saeulen"),
      gestrichelt: r.gestrichelt,
      unsichtbar: r.unsichtbar,
      ...(d.art === "ring" ? { punktFarben: d.x.map((_, i) => farben[i % farben.length]) } : punktFarben && !r.unsichtbar ? { punktFarben } : {}),
    })),
    // Kompaktform: Beträge auf der Achse kurz („3,0 Mio.“); nur die Schreibweise, die Daten bleiben exakt
    achsenFormat: o.kurzeAchse && (d.typ === "betrag" || d.typ === undefined) ? beschriftungsFormat(d) : achsenFormat(d.typ),
    abNull: d.art === "wasserfall" || (d.art !== "linie" && reihen.every((r) => r.werte.every((w) => w == null || !dezimal(w).isNegative()))),
    ring: d.art === "ring",
    cache: { kategorien: d.x, namen: reihen.map((r) => r.name), werte: reihen.map((r) => r.werte) },
    extern: "rIdMappe",
    ...(d.werteZeigen ? { werteZeigen: { format: beschriftungsFormat(d) } } : {}),
    ...(d.ohneLegende ? { ohneLegende: true } : {}),
    ...(o.ohneTitel ? { ohneTitel: true } : {}),
  };
  return { xml: diagrammXml(teil), mappe: new Uint8Array(await mappe.xlsx.writeBuffer()) };
}
