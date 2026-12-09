/**
 * Seiten-Export `exportAusschuettungen` (/ausschuettungen): je Monat die geplanten Ausschüttungen mit Betrag,
 * tiefstem Bestand danach, Untergrenze, „höchstens“ = max(0; Betrag − (Untergrenze − tiefster Bestand)) als
 * Formel, Prüfstatus und Ergebnis; Summe je Monat, Verteilung auf die Gesellschafter (Betrag × Beteiligung als
 * Formel), Spielraum je Gesellschaft (Formel) und Kennzahlen wie die Kacheln.
 */
import type { Texte } from "@/i18n";
import { formatMonat } from "@/lib/datum";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl, refAuf } from "./kreditlisten";
import { anteil, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type AusschuettungExportZeile = {
  monat: string;
  gesellschaft: string;
  bezeichnung: string;
  betrag: Decimal;
  /** null = Liquidität nicht prüfbar (Status steht in `liquiditaet`) */
  tiefster: { bestand: Decimal; monat: string } | null;
  untergrenze: Decimal;
  hoechstens: Decimal | null;
  liquiditaet: string;
  sperren: string;
  covenants: string;
  ergebnis: string;
  ergebnisArt: "moeglich" | "pruefen" | "blockiert";
  verteilung: Array<{ name: string; beteiligung: Decimal | null }>;
  verteilungHinweis: string | null;
};

export type SpielraumExportZeile = { gesellschaft: string; ab: string; mindest: Decimal | null; untergrenze: Decimal; tiefster: { bestand: Decimal; monat: string } | null; spielraum: Decimal | null; bedingungen: string; gesperrt: boolean };

export function exportAusschuettungen(g: { zeilen: AusschuettungExportZeile[]; spielraum: SpielraumExportZeile[]; stand: string }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.ausschuettungenExport;
  const ta = t.ausschuettung;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: [], bezeichnung: tx.ausschuettung });
  m.spalten = [
    { id: "gesellschaft", titel: tx.gesellschaft, typ: "text", breite: 18 },
    { id: "betrag", titel: tx.betrag, typ: "betrag", breite: 12 },
    { id: "tiefster", titel: tx.tiefster, typ: "betrag", breite: 12 },
    { id: "tiefsterMonat", titel: tx.tiefsterMonat, typ: "text", breite: 10 },
    { id: "untergrenze", titel: tx.untergrenze, typ: "betrag", breite: 13 },
    { id: "luecke", titel: tx.luecke, typ: "betrag", breite: 12 },
    { id: "hoechstens", titel: tx.hoechstens, typ: "betrag", breite: 14 },
    { id: "liquiditaet", titel: tx.liquiditaet, typ: "text", breite: 13 },
    { id: "sperren", titel: tx.sperren, typ: "text", breite: 12 },
    { id: "covenants", titel: tx.covenants, typ: "text", breite: 12 },
    { id: "ergebnis", titel: tx.ergebnis, typ: "text", breite: 10 },
  ];
  const monatText = (iso: string) => formatMonat(iso, f.sprache);
  const abschnitte: ExportAbschnitt[] = [];
  const zeileNr = new Map<AusschuettungExportZeile, string>();
  for (const [gi, gr] of gruppiere(g.zeilen, (z) => monatText(z.monat)).entries()) {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => {
      const nr = `${n}.${i + 1}`;
      zeileNr.set(z, nr);
      const tf = z.tiefster;
      return {
        nr,
        art: "detail",
        bezeichnung: z.bezeichnung,
        werte: {
          gesellschaft: { w: z.gesellschaft },
          betrag: wert(z.betrag),
          tiefster: tf ? wert(tf.bestand) : text("–"),
          tiefsterMonat: { w: tf ? monatText(tf.monat) : "" },
          untergrenze: tf ? wert(z.untergrenze) : text("–"),
          luecke: tf ? wert(z.untergrenze.minus(tf.bestand), { formel: { art: "differenz", von: "@untergrenze", minus: ["@tiefster"] } }) : text("–"),
          hoechstens: tf && z.hoechstens ? wert(z.hoechstens.isNegative() ? dezimal(0) : z.hoechstens, { formel: { art: "positiv", von: "@betrag", minus: ["@luecke"] } }) : text("–"),
          liquiditaet: { w: z.liquiditaet },
          sperren: { w: z.sperren },
          covenants: { w: z.covenants },
          ergebnis: { w: z.ergebnis },
        },
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(tx.summeMonat, { name: gr.name }), detail, ["betrag"], () => gr.liste.map((z) => z.betrag), t);
    abschnitte.push({ id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] });
  }
  const gesamt = abschnitte.length ? gesamtAus(abschnitte, ["betrag"], () => g.zeilen.map((z) => z.betrag), t) : null;
  const monate = abschnitte.map((a) => ({ name: a.titel, summe: a.zeilen.at(-1)!.werte!.betrag.w }));
  if (gesamt) abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });

  // Verteilung auf die Gesellschafter
  const mitVerteilung = g.zeilen.filter((z) => z.verteilung.length);
  if (mitVerteilung.length) {
    const n = String(abschnitte.length + 1);
    const zeilen: ExportZeile[] = [];
    let i = 0;
    for (const z of mitVerteilung) {
      const nrA = zeileNr.get(z)!;
      for (const v of z.verteilung) {
        i += 1;
        const betrag: ExportWert = v.beteiligung === null ? { w: null } : wert(z.betrag.times(v.beteiligung).dividedBy(100), { formel: { art: "produkt", faktoren: [`${nrA}@betrag`, "@beteiligung"] } });
        zeilen.push({
          nr: `${n}.${i}`,
          art: "detail",
          bezeichnung: v.name,
          werte: { ausschuettung: { w: fuelle(tx.verteilungVon, { gesellschaft: z.gesellschaft, monat: monatText(z.monat), betrag: f.betragGanz(z.betrag) }) }, beteiligung: anteil(v.beteiligung), anteil: betrag },
          herleitung: z.verteilungHinweis ?? "",
        });
      }
    }
    abschnitte.push({
      id: "aV",
      nr: n,
      titel: tx.verteilung,
      bezeichnung: tx.gesellschafter,
      spalten: [
        { id: "ausschuettung", titel: tx.ausschuettung, typ: "text", breite: 30 },
        { id: "beteiligung", titel: tx.beteiligung, typ: "prozent", stellen: 2, breite: 11 },
        { id: "anteil", titel: tx.anteil, typ: "betrag", breite: 14 },
      ],
      zeilen,
    });
  }

  // Spielraum je Gesellschaft
  if (g.spielraum.length) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aS",
      nr: n,
      titel: ta.spielraum,
      bezeichnung: tx.gesellschaft,
      spalten: [
        { id: "ab", titel: tx.tiefsterMonat.replace(/^im /, "ab "), typ: "text", breite: 12 },
        { id: "mindest", titel: tx.mindest, typ: "betrag", breite: 13 },
        { id: "untergrenze", titel: tx.untergrenze, typ: "betrag", breite: 13 },
        { id: "tiefster", titel: tx.tiefster.replace(/ danach$/, ""), typ: "betrag", breite: 13 },
        { id: "tiefsterMonat", titel: tx.tiefsterMonat, typ: "text", breite: 10 },
        { id: "spielraum", titel: tx.spielraumWert, typ: "betrag", breite: 15 },
        { id: "bedingungen", titel: ta.spaltenSpielraum.sperren, typ: "text", breite: 22 },
      ],
      zeilen: g.spielraum.map((s, i) => ({
        nr: `${n}.${i + 1}`,
        art: "detail" as const,
        bezeichnung: s.gesellschaft,
        werte: {
          ab: { w: monatText(s.ab) },
          mindest: s.mindest ? wert(s.mindest) : text(ta.keineMindest),
          untergrenze: wert(s.untergrenze),
          tiefster: s.tiefster ? wert(s.tiefster.bestand) : { w: null },
          tiefsterMonat: { w: s.tiefster ? monatText(s.tiefster.monat) : "" },
          spielraum: s.spielraum === null ? { w: null } : wert(s.spielraum, { formel: { art: "differenz", von: "@tiefster", minus: ["@untergrenze"] } }),
          bedingungen: { w: s.bedingungen },
        },
        herleitung: s.gesperrt ? tx.gesperrt : "",
      })),
    });
  }

  const nK = String(abschnitte.length + 1);
  const anzahl = (x: AusschuettungExportZeile["ergebnisArt"]) => ({ w: String(g.zeilen.filter((z) => z.ergebnisArt === x).length), typ: "zahl" as const });
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, ta.kacheln.summe, gesamt ? refAuf(gesamt, "betrag") : { w: "0", typ: "betrag" }, fuelle(ta.anzahl, { anzahl: g.zeilen.length })),
    kennzahl(`${nK}.2`, ta.kacheln.moeglich, anzahl("moeglich")),
    kennzahl(`${nK}.3`, ta.kacheln.pruefen, anzahl("pruefen")),
    kennzahl(`${nK}.4`, ta.kacheln.blockiert, anzahl("blockiert")),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  if (monate.length) m.diagramme = [{ titel: tx.diagramm, einheit: "€", art: "saeulen", x: monate.map((x) => x.name ?? ""), reihen: [{ name: tx.betrag, werte: monate.map((x) => x.summe ?? null) }] }];
  m.hinweise = [{ text: g.stand }, { text: tx.hHoechstens }, { text: ta.herleitungLiquiditaet }, { text: ta.spielraumHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
