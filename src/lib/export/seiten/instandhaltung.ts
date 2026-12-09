/**
 * Seiten-Export `exportInstandhaltung` (/instandhaltung): je Haus die Bauteile mit Zyklus, letzter und nächster
 * Erneuerung, Status und geplanten Kosten (Summe je Haus und gesamt), danach „Geplante Kosten je Jahr“ mit
 * Säulen-Diagramm und die Kennzahlen wie die Kacheln. Werte wie auf der Seite; Kosten ohne Angabe bleiben
 * unbekannt und machen die Summen unvollständig.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl } from "./kreditlisten";
import { mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type BauteilExportZeile = {
  bauteil: string;
  art: string;
  haus: string;
  zyklus: number | null;
  letzte: number | null;
  naechste: number | null;
  status: string;
  kosten: Decimal | null;
  quelle: string;
  uebernommen: boolean;
};

export type InstandhaltungGrundlage = {
  zeilen: BauteilExportZeile[];
  jahre: Array<{ jahr: number; summe: Decimal; anzahl: number; ohneKosten: number }>;
  kacheln: { bauteile: number; ueberfaellig: number; unbekannt: number; bisJahr: number; bald: { anzahl: number; summe: Decimal; ohneKosten: number } };
  filter: string[];
};

export function exportInstandhaltung(g: InstandhaltungGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.instandhaltungExport;
  const ti = t.instandhaltung;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.bauteil });
  m.spalten = [
    { id: "art", titel: tx.art, typ: "text", breite: 16 },
    { id: "zyklus", titel: tx.zyklus, typ: "zahl", breite: 10 },
    { id: "letzte", titel: tx.letzte, typ: "text", breite: 11 },
    { id: "naechste", titel: tx.naechste, typ: "text", breite: 11 },
    { id: "status", titel: tx.status, typ: "text", breite: 13 },
    { id: "kosten", titel: tx.kosten, typ: "betrag", breite: 13 },
    { id: "liquiditaet", titel: tx.liquiditaet, typ: "text", breite: 13 },
  ];
  const gruppen = gruppiere(g.zeilen, (z) => z.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.bauteil,
      werte: {
        art: { w: z.art },
        zyklus: wert(z.zyklus === null ? null : dezimal(z.zyklus)),
        letzte: { w: z.letzte === null ? null : String(z.letzte) },
        naechste: { w: z.naechste === null ? null : String(z.naechste) },
        status: { w: z.status },
        kosten: wert(z.kosten),
        liquiditaet: z.uebernommen ? { w: ti.uebernommen } : text("–"),
      },
      herleitung: [z.naechste !== null ? ti.naechsteHerleitung : "", z.quelle].filter(Boolean).join(" · "),
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, ["kosten"], () => gr.liste.map((z) => z.kosten), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  if (abschnitte.length) {
    const gesamt = gesamtAus(abschnitte, ["kosten"], () => g.zeilen.map((z) => z.kosten), t);
    abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
  }
  // Geplante Kosten je Jahr (nächste Erneuerung je Bauteil, überfällige im laufenden Jahr)
  if (g.jahre.length) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aJ",
      nr: n,
      titel: tx.jahre,
      bezeichnung: tx.jahr,
      spalten: [
        { id: "anzahl", titel: tx.anzahl, typ: "zahl", breite: 16 },
        { id: "ohneKosten", titel: tx.ohneKosten, typ: "zahl", breite: 10 },
        { id: "kosten", titel: tx.kosten, typ: "betrag", breite: 11 },
      ],
      zeilen: g.jahre.map((j, i) => ({
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: String(j.jahr),
        werte: { anzahl: wert(dezimal(j.anzahl)), ohneKosten: wert(dezimal(j.ohneKosten)), kosten: j.anzahl === 0 ? text("–") : wert(j.summe) },
        herleitung: j.ohneKosten ? fuelle(ti.jahrUnvollstaendig, { anzahl: j.ohneKosten }) : "",
      })),
    });
    m.diagramme = [
      {
        titel: ti.kostenDiagramm.replace(/ \(€\)$/, ""),
        einheit: "€",
        art: "saeulen",
        x: g.jahre.map((j) => String(j.jahr)),
        reihen: [{ name: ti.legendeKosten, werte: g.jahre.map((j) => (j.anzahl === 0 ? null : j.summe.toString())) }],
      },
    ];
  }
  const k = g.kacheln;
  const nK = String(abschnitte.length + 1);
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kBauteile, { w: String(k.bauteile), typ: "zahl" }),
    kennzahl(`${nK}.2`, tx.kUeberfaellig, { w: String(k.ueberfaellig), typ: "zahl" }),
    kennzahl(`${nK}.3`, fuelle(tx.kBald, { jahr: k.bisJahr }), { w: String(k.bald.anzahl), typ: "zahl" }),
    kennzahl(`${nK}.4`, fuelle(tx.kBaldSumme, { jahr: k.bisJahr }) + (k.bald.ohneKosten ? ` ${ts.unvollstaendig}` : ""), { w: k.bald.summe.toString(), typ: "betrag" }, k.bald.ohneKosten ? fuelle(ti.kostenUnvollstaendig, { anzahl: k.bald.ohneKosten }) : undefined),
    kennzahl(`${nK}.5`, tx.kUnbekannt, { w: String(k.unbekannt), typ: "zahl" }),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  const ohne = g.zeilen.filter((z) => z.kosten === null).length;
  m.hinweise = [...(ohne ? [{ text: fuelle(tx.nOhneKosten, { anzahl: ohne }), luecke: true }] : []), { text: ti.naechsteHerleitung }, { text: ti.kostenDiagrammHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
