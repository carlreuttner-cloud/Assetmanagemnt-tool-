/**
 * Seiten-Export `exportInvestitionen` (/investitionen, Ansicht „Maßnahmen“): je Haus die Maßnahmen mit Budget,
 * Ist-Kosten, Abweichung, Mehrmiete, Kostenbasis, Rendite und Amortisation (Formeln, wenn alle Teile bekannt),
 * danach die Kostenpositionen ohne Maßnahme und die Kennzahlen wie die Kacheln (`summiereMassnahmen`).
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { MassnahmeAuswertung, MassnahmeDaten, MassnahmenSumme } from "@/lib/massnahme";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl, refAuf } from "./kreditlisten";
import { anteil, datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type MassnahmeExportZeile = { bezeichnung: string; haus: string; unter: string; status: string; m: MassnahmeDaten; a: MassnahmeAuswertung; budgetQuelle: string | null };
export type FreieKostenExport = { datum: IsoDatum; haus: string; einheit: string | null; kategorie: string | null; beschreibung: string; betrag: Decimal };

export function exportInvestitionen(g: { massnahmen: MassnahmeExportZeile[]; frei: FreieKostenExport[]; summe: MassnahmenSumme; filter: string[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.investitionenExport;
  const tm = t.massnahmen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.massnahme });
  m.spalten = [
    { id: "unter", titel: tx.kategorie, typ: "text", breite: 16 },
    { id: "status", titel: tx.status, typ: "text", breite: 12 },
    { id: "budget", titel: tx.budget, typ: "betrag", breite: 12 },
    { id: "ist", titel: tx.ist, typ: "betrag", breite: 12 },
    { id: "abweichung", titel: tx.abweichung, typ: "betrag", breite: 12 },
    { id: "mehrmieteMonat", titel: tx.mehrmieteMonat, typ: "betrag", stellen: 2, breite: 11 },
    { id: "mehrmieteJahr", titel: tx.mehrmieteJahr, typ: "betrag", breite: 11 },
    { id: "basis", titel: tx.basis, typ: "betrag", breite: 12 },
    { id: "rendite", titel: tx.rendite, typ: "prozent", breite: 9 },
    { id: "amortisation", titel: tx.amortisation, typ: "faktor", stellen: 1, breite: 11 },
  ];
  // Spalten der Summen und welche Maßnahmen dort zählen (wie summiereMassnahmen; „–“ zählt nicht)
  const SUMMEN = ["budget", "ist", "abweichung", "mehrmieteJahr"] as const;
  const zahl = (x: MassnahmeExportZeile, sid: string): Decimal | null => (sid === "budget" ? x.m.budget : sid === "ist" ? x.a.ist : sid === "abweichung" ? x.a.abweichung : x.a.mehrmieteJahr);
  const zaehlt = (x: MassnahmeExportZeile, sid: string) => (sid === "ist" ? x.a.ist !== null : sid === "abweichung" ? x.a.abweichung !== null : true);
  const werte = (liste: MassnahmeExportZeile[], sid: string) => liste.filter((x) => zaehlt(x, sid)).map((x) => zahl(x, sid));
  const gruppen = gruppiere(g.massnahmen, (x) => x.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((x, i) => {
      const a = x.a;
      const strich = text("–");
      const rendite: ExportWert = a.rendite ? anteil(a.rendite, { formel: { art: "quotient", zaehler: "@mehrmieteJahr", nenner: "@basis" } }) : { w: null };
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: x.bezeichnung,
        werte: {
          unter: { w: x.unter },
          status: { w: x.status },
          budget: wert(x.m.budget),
          ist: a.ist === null ? strich : wert(a.ist),
          abweichung: a.abweichung === null ? strich : wert(a.abweichung, { formel: { art: "differenz", von: "@ist", minus: ["@budget"] } }),
          mehrmieteMonat: wert(x.m.mehrmieteMonat),
          mehrmieteJahr: a.mehrmieteJahr === null ? { w: null } : wert(a.mehrmieteJahr, { formel: { art: "produkt", faktoren: ["@mehrmieteMonat", { zahl: "12" }] } }),
          basis: wert(a.basisWert),
          rendite,
          amortisation: a.amortisationJahre ? wert(a.amortisationJahre, { formel: { art: "quotient", zaehler: "@basis", nenner: "@mehrmieteJahr" } }) : { w: null },
        },
        herleitung: [a.basis === "ist" ? tx.basisIst : a.basis === "budget" ? tx.basisBudget : "", x.budgetQuelle ?? ""].filter(Boolean).join(" · "),
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => werte(gr.liste, sid), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = abschnitte.length ? gesamtAus(abschnitte, [...SUMMEN], (sid) => werte(g.massnahmen, sid), t) : null;
  if (gesamt) abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });

  // Kostenpositionen ohne Maßnahme
  let freiSumme: ExportZeile | null = null;
  if (g.frei.length) {
    const n = String(abschnitte.length + 1);
    const detail: ExportZeile[] = g.frei.map((x, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: x.beschreibung,
      werte: { datum: datum(x.datum), haus: { w: x.haus }, einheit: { w: x.einheit ?? "" }, kategorie: { w: x.kategorie ?? t.listen.ohneKategorie }, betrag: wert(x.betrag, { stellen: 2 }) },
    }));
    freiSumme = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: tx.frei }), detail, ["betrag"], () => g.frei.map((x) => x.betrag), t);
    abschnitte.push({
      id: "aF",
      nr: n,
      titel: tx.frei,
      bezeichnung: tx.beschreibung,
      spalten: [
        { id: "datum", titel: tx.datum, typ: "datum", breite: 16 },
        { id: "haus", titel: tx.haus, typ: "text", breite: 12 },
        { id: "einheit", titel: tx.einheit, typ: "text", breite: 12 },
        { id: "kategorie", titel: t.massnahmen.kategorie, typ: "text", breite: 12 },
        { id: "betrag", titel: tx.betrag, typ: "betrag", stellen: 2, breite: 12 },
      ],
      zeilen: [...detail, freiSumme],
    });
  }

  const s = g.summe;
  const nK = String(abschnitte.length + 1);
  const ausG = (sid: string, ersatz: Decimal | null): ExportWert => (gesamt && gesamt.werte![sid].w !== null && gesamt.werte![sid].text == null ? refAuf(gesamt, sid) : ersatz === null ? { ...text("–"), typ: "betrag" } : { w: ersatz.toString(), typ: "betrag" });
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kBudget + (s.budgetUnbekannt ? ` ${ts.unvollstaendig}` : ""), ausG("budget", s.budget)),
    kennzahl(`${nK}.2`, tx.kIst, ausG("ist", s.ist), tm.istFormel),
    kennzahl(`${nK}.3`, tx.kAbweichung, ausG("abweichung", s.abweichung), fuelle(tm.vergleichbar, { anzahl: s.vergleichbar })),
    kennzahl(`${nK}.4`, tx.kMehrmiete + (s.mehrmieteUnbekannt ? ` ${ts.unvollstaendig}` : ""), ausG("mehrmieteJahr", s.mehrmieteJahr)),
    ...(freiSumme ? [kennzahl(`${nK}.5`, tx.kFrei, { ...refAuf(freiSumme, "betrag"), stellen: 2 })] : []),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.slice(0, 4).map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  m.hinweise = [
    ...(s.budgetUnbekannt ? [{ text: fuelle(tx.nBudget, { anzahl: s.budgetUnbekannt }), luecke: true }] : []),
    ...(s.mehrmieteUnbekannt ? [{ text: fuelle(tx.nMehrmiete, { anzahl: s.mehrmieteUnbekannt }), luecke: true }] : []),
    { text: `${tm.abweichung}: ${tm.abweichungFormel}` },
    { text: `${tm.rendite}: ${fuelle(tm.renditeFormel, { basis: tx.basis })}` },
    { text: `${tm.amortisation}: ${fuelle(tm.amortisationFormel, { basis: tx.basis })}` },
    ...(g.frei.length ? [{ text: tm.ohneMassnahmeHinweis }] : []),
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
