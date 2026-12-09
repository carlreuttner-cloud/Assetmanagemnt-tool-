/**
 * Seiten-Exporte Paket „Gesellschaft/Investoren“ (Priorität 2):
 * - `exportInvestoren` (/investoren): je Art (Person, Stiftung, Unternehmen) die Investoren mit Beteiligungen und
 *   Netto-Einlagen, Summe und Kennzahlen wie die Kacheln.
 * - `exportKapitalabrufe` (/kapitalabrufe): je Gesellschaft die Abrufe mit Betrag, Eingang, Eingangsquote und Offen.
 * (Portfolios nutzen `exportPortfolios` aus bestand.ts.)
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl, refAuf } from "./kreditlisten";
import { datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

// ---------------------------------------------------------------------------
// Investoren
// ---------------------------------------------------------------------------

export type InvestorExportZeile = {
  name: string;
  art: string;
  beteiligungen: string[];
  /** null ohne Beteiligung (Seite: „–“) */
  netto: Decimal | null;
  hauptkontakt: string | null;
  letzterKontakt: { datum: IsoDatum; betreff: string } | null;
  wiedervorlage: IsoDatum | null;
};

export function exportInvestoren(
  g: { zeilen: InvestorExportZeile[]; empfaenger: number; wiedervorlagen: number; ohneInvestor: number; filter: string[] },
  kopf: ExportKopf,
  t: Texte,
  f: Formatierer,
): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.investorenExport;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.investor });
  m.spalten = [
    { id: "beteiligungen", titel: tx.beteiligungen, typ: "text", breite: 34 },
    { id: "anzahl", titel: tx.anzahl, typ: "zahl", breite: 11 },
    { id: "netto", titel: tx.netto, typ: "betrag", breite: 14 },
    { id: "hauptkontakt", titel: tx.hauptkontakt, typ: "text", breite: 22 },
    { id: "letzterKontakt", titel: tx.letzterKontakt, typ: "datum", breite: 11 },
    { id: "betreff", titel: tx.betreff, typ: "text", breite: 24 },
    { id: "wiedervorlage", titel: tx.wiedervorlage, typ: "datum", breite: 11 },
  ];
  const zahl = (z: InvestorExportZeile, sid: string): Decimal | null => (sid === "anzahl" ? dezimal(z.beteiligungen.length) : z.netto);
  const mitNetto = (liste: InvestorExportZeile[], sid: string) => liste.filter((z) => sid === "anzahl" || z.netto !== null).map((z) => zahl(z, sid));
  const gruppen = gruppiere(g.zeilen, (z) => z.art);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.name,
      werte: {
        beteiligungen: { w: z.beteiligungen.join(", ") || "–" },
        anzahl: wert(dezimal(z.beteiligungen.length)),
        netto: z.netto === null ? text("–") : wert(z.netto),
        hauptkontakt: { w: z.hauptkontakt ?? "–" },
        letzterKontakt: z.letzterKontakt ? datum(z.letzterKontakt.datum) : text("–"),
        betreff: { w: z.letzterKontakt?.betreff ?? "" },
        wiedervorlage: z.wiedervorlage ? datum(z.wiedervorlage) : text("–"),
      },
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, ["anzahl", "netto"], (sid) => mitNetto(gr.liste, sid), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = abschnitte.length ? gesamtAus(abschnitte, ["anzahl", "netto"], (sid) => mitNetto(g.zeilen, sid), t) : null;
  if (gesamt) abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
  const nK = String(abschnitte.length + 1);
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kInvestoren, { w: String(g.zeilen.length), typ: "zahl" }),
      kennzahl(`${nK}.2`, tx.kBeteiligungen, gesamt ? refAuf(gesamt, "anzahl", "zahl") : { w: "0", typ: "zahl" }),
      kennzahl(`${nK}.3`, tx.kNetto, gesamt && gesamt.werte!.netto.text == null ? refAuf(gesamt, "netto") : text("–"), tx.hNetto),
      kennzahl(`${nK}.4`, tx.kEmpfaenger, { w: String(g.empfaenger), typ: "zahl" }),
      kennzahl(`${nK}.5`, tx.kWiedervorlagen, { w: String(g.wiedervorlagen), typ: "zahl" }),
      kennzahl(`${nK}.6`, tx.kOhneInvestor, { w: String(g.ohneInvestor), typ: "zahl" }),
    ],
  });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kInvestoren, ref: `${nK}.1` },
    { bezeichnung: tx.kBeteiligungen, ref: `${nK}.2` },
    { bezeichnung: tx.kNetto, ref: `${nK}.3` },
    { bezeichnung: tx.kWiedervorlagen, ref: `${nK}.5` },
  ];
  m.hinweise = [...(g.ohneInvestor ? [{ text: fuelle(tx.nOhneInvestor, { anzahl: g.ohneInvestor }), luecke: true }] : []), { text: tx.hNetto }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Kapitalabrufe
// ---------------------------------------------------------------------------

export type KapitalabrufExportZeile = {
  bezeichnung: string;
  gesellschaft: string;
  abrufAm: IsoDatum;
  faelligAm: IsoDatum;
  betrag: Decimal;
  eingegangen: Decimal;
  offen: Decimal;
  status: string;
  ueberfaellig: number;
};

export function exportKapitalabrufe(zeilen: KapitalabrufExportZeile[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.kapitalabrufeExport;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, bezeichnung: tx.abruf });
  m.spalten = [
    { id: "abrufAm", titel: tx.abrufAm, typ: "datum", breite: 11 },
    { id: "faellig", titel: tx.faellig, typ: "datum", breite: 11 },
    { id: "betrag", titel: tx.betrag, typ: "betrag", breite: 13 },
    { id: "eingegangen", titel: tx.eingegangen, typ: "betrag", breite: 13 },
    { id: "quote", titel: tx.quote, typ: "prozent", stellen: 0, breite: 9 },
    { id: "offen", titel: tx.offen, typ: "betrag", breite: 13 },
    { id: "status", titel: tx.status, typ: "text", breite: 16 },
    { id: "ueberfaellig", titel: tx.ueberfaellig, typ: "zahl", breite: 10 },
  ];
  const SUMMEN = ["betrag", "eingegangen", "offen", "ueberfaellig"] as const;
  const zahl = (z: KapitalabrufExportZeile, sid: string): Decimal => (sid === "betrag" ? z.betrag : sid === "eingegangen" ? z.eingegangen : sid === "offen" ? z.offen : dezimal(z.ueberfaellig));
  const quote = (betrag: Decimal, eingegangen: Decimal, zaehler: string, nenner: string) =>
    betrag.isZero() ? text("–") : wert(eingegangen.dividedBy(betrag), { formel: { art: "quotient", zaehler, nenner } });
  const gruppen = gruppiere(zeilen, (z) => z.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.bezeichnung,
      werte: {
        abrufAm: datum(z.abrufAm),
        faellig: datum(z.faelligAm),
        betrag: wert(z.betrag),
        eingegangen: wert(z.eingegangen),
        quote: quote(z.betrag, z.eingegangen, "@eingegangen", "@betrag"),
        offen: wert(z.offen),
        status: { w: z.status },
        ueberfaellig: wert(dezimal(z.ueberfaellig)),
      },
      herleitung: tx.hOffen,
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => gr.liste.map((z) => zahl(z, sid)), t);
    const b = gr.liste.reduce((s, z) => s.plus(z.betrag), dezimal(0));
    const e = gr.liste.reduce((s, z) => s.plus(z.eingegangen), dezimal(0));
    zs.werte!.quote = quote(b, e, "@eingegangen", "@betrag");
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = abschnitte.length ? gesamtAus(abschnitte, [...SUMMEN], (sid) => zeilen.map((z) => zahl(z, sid)), t) : null;
  const B = zeilen.reduce((s, z) => s.plus(z.betrag), dezimal(0));
  const E = zeilen.reduce((s, z) => s.plus(z.eingegangen), dezimal(0));
  if (gesamt) {
    gesamt.werte!.quote = quote(B, E, "@eingegangen", "@betrag");
    abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
  }
  const nK = String(abschnitte.length + 1);
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kOffen, gesamt ? refAuf(gesamt, "offen") : { w: "0", typ: "betrag" }),
      kennzahl(`${nK}.2`, tx.kEingegangen, gesamt ? refAuf(gesamt, "eingegangen") : { w: "0", typ: "betrag" }),
      { ...kennzahl(`${nK}.3`, tx.kQuote, gesamt && !B.isZero() ? { w: E.dividedBy(B).toString(), typ: "prozent", stellen: 0, formel: { art: "ref", ref: "G@quote" } } : { ...text("–"), typ: "prozent" }), berechnet: true },
      kennzahl(`${nK}.4`, tx.kUeberfaellig, gesamt ? refAuf(gesamt, "ueberfaellig", "zahl") : { w: "0", typ: "zahl" }),
      kennzahl(`${nK}.5`, tx.kAbrufe, { w: String(zeilen.length), typ: "zahl" }),
    ],
  });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kOffen, ref: `${nK}.1` },
    { bezeichnung: tx.kEingegangen, ref: `${nK}.2` },
    { bezeichnung: tx.kUeberfaellig, ref: `${nK}.4` },
    { bezeichnung: tx.kAbrufe, ref: `${nK}.5` },
  ];
  m.hinweise = [{ text: tx.hOffen }, { text: t.kapitalabrufe.kapitalkonto }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
