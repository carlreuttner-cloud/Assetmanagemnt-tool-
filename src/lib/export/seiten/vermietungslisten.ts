/**
 * Seiten-Exporte Paket „Vermietung I“ (Priorität 2):
 * - `exportRueckstaende` (/rueckstaende): je Haus die Mieter mit Rückstand aktuell, im Vergleichsmonat,
 *   Veränderung und Rückstand in Monatsmieten.
 * - `exportLeerstaende` (/leerstaende, Reiter „aktuell“): je Haus die leeren Einheiten mit Soll-Miete,
 *   Vormiete, Hausdurchschnitt und entgangener Miete; `exportEhemaligeLeerstaende` (Reiter „ehemalig“).
 * - `exportIndexmieten` (/indexmieten): je Haus die Indexmietverträge mit möglicher Anpassung.
 * Werte wie auf der Seite; Differenzen, Quoten und Summen als Formeln, solange alle Teile bekannt sind.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { formatMonat, type IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { IndexErgebnis, IndexRegel } from "@/lib/indexmiete";
import type { Nutzungsart } from "@/lib/nutzungsart";
import { inFlaeche } from "@/lib/nutzungsart";
import { ENTWICKLUNGEN, type RueckstandEntwicklung } from "@/lib/rueckstand";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl, refAuf } from "./kreditlisten";
import { anteil, datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);
const ZWOELF = { zahl: "12" };

/** Kennzahl „Gesamt“-Wert als Verweis auf die Gesamtzeile (unbekannt bleibt unbekannt). */
const ausGesamt = (g: ExportZeile | null, sid: string, typ: ExportWert["typ"] = "betrag", stellen?: number): ExportWert => {
  const w = g ? refAuf(g, sid, typ) : { w: "0", typ };
  return stellen === undefined ? w : { ...w, stellen };
};

/** Gesamt-Abschnitt und Kennzahlen hinten anhängen; liefert die Gesamtzeile (null ohne Gruppen). */
function mitGesamt(abschnitte: ExportAbschnitt[], spalten: string[], werte: (sid: string) => Array<Decimal | null>, t: Texte): ExportZeile | null {
  if (!abschnitte.length) return null;
  const g = gesamtAus(abschnitte, spalten, werte, t);
  abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: t.export.seiten.gesamt.replace(/^= /, ""), zeilen: [g] });
  return g;
}

// ---------------------------------------------------------------------------
// Mietrückstände
// ---------------------------------------------------------------------------

export type RueckstandExportZeile = Pick<RueckstandEntwicklung, "aktuell" | "vergleich" | "veraenderung" | "monatsmiete" | "monatsmieteBasis" | "monatsmieten" | "entwicklung" | "seit" | "vergleichMonat"> & {
  mieter: string;
  haus: string;
  einheit: string;
};

export function exportRueckstaende(g: { vergleichName: string; zeilen: RueckstandExportZeile[]; filter: string[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.rueckstaendeExport;
  const tr = t.rueckstaende;
  const vergleichTitel = fuelle(tx.vergleich, { vergleich: g.vergleichName });
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: [g.vergleichName, ...g.filter], bezeichnung: tx.mieter });
  m.spalten = [
    { id: "einheit", titel: tx.einheit, typ: "text", breite: 18 },
    { id: "aktuell", titel: tx.aktuell, typ: "betrag", stellen: 2, breite: 13 },
    { id: "stichtag", titel: tx.stichtag, typ: "datum", breite: 11 },
    { id: "vergleich", titel: vergleichTitel, typ: "betrag", stellen: 2, breite: 13 },
    { id: "veraenderung", titel: tx.veraenderung, typ: "betrag", stellen: 2, breite: 13 },
    { id: "monatsmiete", titel: tx.monatsmiete, typ: "betrag", stellen: 2, breite: 12 },
    { id: "monatsmieten", titel: tx.monatsmieten, typ: "faktor", stellen: 1, breite: 11 },
    { id: "seit", titel: tx.seit, typ: "text", breite: 16 },
    { id: "entwicklung", titel: tx.entwicklung, typ: "text", breite: 13 },
  ];
  const SUMMEN = ["aktuell", "vergleich", "veraenderung"] as const;
  const zahl = (z: RueckstandExportZeile, sid: string): Decimal | null => (sid === "aktuell" ? z.aktuell.betrag : sid === "vergleich" ? z.vergleich.betrag : z.veraenderung);
  const gruppen = gruppiere(g.zeilen, (z) => z.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => {
      const beide = z.aktuell.betrag !== null && z.vergleich.betrag !== null;
      const quote = z.monatsmieten !== null && z.aktuell.betrag !== null && z.monatsmiete !== null;
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: z.mieter,
        werte: {
          einheit: { w: z.einheit },
          aktuell: wert(z.aktuell.betrag),
          stichtag: datum(z.aktuell.stichtag),
          vergleich: wert(z.vergleich.betrag),
          veraenderung: beide && z.veraenderung !== null ? wert(z.veraenderung, { formel: { art: "differenz", von: "@aktuell", minus: ["@vergleich"] } }) : wert(z.veraenderung),
          monatsmiete: wert(z.monatsmiete),
          monatsmieten: quote ? wert(z.monatsmieten, { formel: { art: "quotient", zaehler: "@aktuell", nenner: "@monatsmiete" } }) : wert(z.monatsmieten),
          seit: { w: z.seit ? (z.seit.sicher ? formatMonat(z.seit.monat, f.sprache) : fuelle(tr.seitSpaetestens, { monat: formatMonat(z.seit.monat, f.sprache) })) : "–" },
          entwicklung: { w: tr.entwicklungen[z.entwicklung] },
        },
        herleitung: [
          z.aktuell.quelle ?? "",
          z.vergleich.stichtag ? `${vergleichTitel}: ${f.datum(z.vergleich.stichtag)}${z.vergleich.quelle ? ` ${z.vergleich.quelle}` : ""}` : z.vergleichMonat ? `${vergleichTitel}: ${formatMonat(z.vergleichMonat, f.sprache)}` : "",
          quote ? fuelle(tx.hMonatsmieten, { basis: z.monatsmieteBasis === "soll" ? tr.sollMieteBasis : tr.istMiete }) : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => gr.liste.map((z) => zahl(z, sid)), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = mitGesamt(abschnitte, [...SUMMEN], (sid) => g.zeilen.map((z) => zahl(z, sid)), t);
  const nK = String(abschnitte.length + 1);
  const anzahl = Object.fromEntries(ENTWICKLUNGEN.map((e) => [e, g.zeilen.filter((z) => z.entwicklung === e).length]));
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kAktuell, ausGesamt(gesamt, "aktuell", "betrag", 2)),
    kennzahl(`${nK}.2`, fuelle(tx.kVergleich, { vergleich: g.vergleichName }), ausGesamt(gesamt, "vergleich", "betrag", 2)),
    kennzahl(`${nK}.3`, tx.kVeraenderung, ausGesamt(gesamt, "veraenderung", "betrag", 2)),
    kennzahl(`${nK}.4`, tx.kMieter, { w: String(g.zeilen.length), typ: "zahl" }),
    ...ENTWICKLUNGEN.filter((e) => anzahl[e] > 0).map((e, i) => kennzahl(`${nK}.${5 + i}`, fuelle(tx.kAnzahl, { entwicklung: tr.entwicklungen[e] }), { w: String(anzahl[e]), typ: "zahl" })),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kAktuell, ref: `${nK}.1` },
    { bezeichnung: fuelle(tx.kVergleich, { vergleich: g.vergleichName }), ref: `${nK}.2` },
    { bezeichnung: tx.kVeraenderung, ref: `${nK}.3` },
    { bezeichnung: tx.kMieter, ref: `${nK}.4` },
  ];
  if (gruppen.length > 1 && gruppen.length <= 20) {
    const zs = (gi: number, sid: string) => abschnitte[gi].zeilen.at(-1)!.werte![sid].w;
    m.diagramme = [
      {
        titel: tr.titel,
        einheit: "€",
        art: "balken",
        x: gruppen.map((gr) => gr.name),
        reihen: [
          { name: tx.aktuell, werte: gruppen.map((_, gi) => zs(gi, "aktuell")) },
          { name: vergleichTitel, werte: gruppen.map((_, gi) => zs(gi, "vergleich")) },
        ],
      },
    ];
  }
  const unbekannt = g.zeilen.filter((z) => z.aktuell.betrag === null).length;
  m.hinweise = [...(unbekannt ? [{ text: fuelle(tx.nUnbekannt, { anzahl: unbekannt }), luecke: true }] : []), { text: tr.formelVeraenderung }, { text: `${tr.monatsmieten}: ${tr.formelMonatsmieten}. ${tr.hinweisMonatsmieten}` }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Leerstände
// ---------------------------------------------------------------------------

export type LeerstandExportZeile = {
  einheit: string;
  haus: string;
  art: Nutzungsart;
  flaeche: Decimal;
  leerSeit: { datum: IsoDatum; spaetestens: boolean } | null;
  tageLeer: number | null;
  status: string | null;
  freigegebenSeit: IsoDatum | null;
  entgangen: Decimal | null;
  soll: Decimal | null;
  sollJeM2: Decimal | null;
  vormiete: Decimal | null;
  vormieteQuelle: string;
  gegenVormiete: Decimal | null;
  hausJeM2: Decimal | null;
  gegenHaus: Decimal | null;
  investitionen: Decimal | null;
};

export function exportLeerstaende(g: { zeilen: LeerstandExportZeile[]; filter: string[]; stichtag: IsoDatum }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.leerstaendeExport;
  const tl = t.leerstaende;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.einheit });
  m.spalten = [
    { id: "nutzung", titel: tx.nutzung, typ: "text", breite: 10 },
    { id: "flaeche", titel: tx.flaeche, typ: "flaeche", breite: 9 },
    { id: "zaehlt", titel: tx.zaehlt, typ: "text", breite: 8 },
    { id: "leerSeit", titel: tx.leerSeit, typ: "datum", breite: 11 },
    { id: "tage", titel: tx.tage, typ: "zahl", breite: 7 },
    { id: "status", titel: tx.status, typ: "text", breite: 16 },
    { id: "freigegeben", titel: tx.freigegeben, typ: "datum", breite: 11 },
    { id: "entgangen", titel: tx.entgangen, typ: "betrag", breite: 12 },
    { id: "soll", titel: tx.soll, typ: "betrag", stellen: 2, breite: 12 },
    { id: "sollJahr", titel: tx.sollJahr, typ: "betrag", breite: 12 },
    { id: "sollJeM2", titel: tx.sollJeM2, typ: "eurQm", breite: 9 },
    { id: "vormiete", titel: tx.vormiete, typ: "betrag", stellen: 2, breite: 12 },
    { id: "gegenVormiete", titel: tx.gegenVormiete, typ: "prozent", breite: 9 },
    { id: "hausJeM2", titel: tx.hausJeM2, typ: "eurQm", breite: 10 },
    { id: "gegenHaus", titel: tx.gegenHaus, typ: "prozent", breite: 9 },
    { id: "investitionen", titel: tx.investitionen, typ: "betrag", breite: 11 },
  ];
  const SUMMEN = ["entgangen", "soll", "sollJahr", "vormiete", "investitionen"] as const;
  const zahl = (z: LeerstandExportZeile, sid: string): Decimal | null =>
    sid === "entgangen" ? z.entgangen : sid === "soll" ? z.soll : sid === "sollJahr" ? (z.soll ? z.soll.times(12) : null) : sid === "vormiete" ? z.vormiete : z.investitionen;
  const flaecheSumme = (liste: LeerstandExportZeile[]) => liste.filter((z) => inFlaeche(z.art)).reduce((s, z) => s.plus(z.flaeche), NULL);
  const gruppen = gruppiere(g.zeilen, (z) => z.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.einheit,
      werte: {
        nutzung: { w: t.nutzungsarten[z.art] },
        flaeche: wert(z.flaeche),
        zaehlt: { w: inFlaeche(z.art) ? tx.ja : tx.nein },
        leerSeit: datum(z.leerSeit?.datum),
        tage: wert(z.tageLeer === null ? null : dezimal(z.tageLeer)),
        status: { w: z.status ?? tx.ohneStatus },
        freigegeben: z.freigegebenSeit ? datum(z.freigegebenSeit) : text("–"),
        entgangen: wert(z.entgangen),
        soll: wert(z.soll),
        sollJahr: z.soll ? wert(z.soll.times(12), { formel: { art: "produkt", faktoren: ["@soll", ZWOELF] } }) : wert(null),
        sollJeM2: z.sollJeM2 ? wert(z.sollJeM2, { formel: { art: "quotient", zaehler: "@soll", nenner: "@flaeche" } }) : wert(null),
        vormiete: wert(z.vormiete),
        gegenVormiete: anteil(z.gegenVormiete),
        hausJeM2: wert(z.hausJeM2),
        gegenHaus: anteil(z.gegenHaus),
        investitionen: z.investitionen === null ? text("–") : wert(z.investitionen),
      },
      herleitung: [z.leerSeit?.spaetestens ? `${tx.leerSeit} ${tx.spaetestens}` : "", z.vormieteQuelle, z.entgangen ? tl.formelEntgangen : ""].filter(Boolean).join(" · "),
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => gr.liste.map((z) => zahl(z, sid)).filter((w, i) => sid !== "investitionen" || gr.liste[i].investitionen !== null), t);
    zs.werte!.flaeche = wert(flaecheSumme(gr.liste), { formel: { art: "summeWenn", von: detail[0].nr!, bis: detail.at(-1)!.nr!, spalte: "flaeche", kriterien: [{ spalte: "zaehlt", gleich: tx.ja }] } });
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = mitGesamt(abschnitte, ["flaeche", ...SUMMEN], (sid) => (sid === "flaeche" ? [flaecheSumme(g.zeilen)] : g.zeilen.map((z) => zahl(z, sid)).filter((w, i) => sid !== "investitionen" || g.zeilen[i].investitionen !== null)), t);
  const nK = String(abschnitte.length + 1);
  const freigegeben = g.zeilen.filter((z) => z.freigegebenSeit).length;
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kAnzahl, { w: String(g.zeilen.length), typ: "zahl" }),
      kennzahl(`${nK}.2`, tx.kFlaeche, ausGesamt(gesamt, "flaeche", "flaeche")),
      kennzahl(`${nK}.3`, tx.kSoll, ausGesamt(gesamt, "soll", "betrag", 2)),
      kennzahl(`${nK}.4`, tx.kSollJahr, ausGesamt(gesamt, "sollJahr")),
      kennzahl(`${nK}.5`, tx.kVormiete, ausGesamt(gesamt, "vormiete", "betrag", 2)),
      kennzahl(`${nK}.6`, tx.kEntgangen, ausGesamt(gesamt, "entgangen"), tl.formelEntgangen),
      kennzahl(`${nK}.7`, tx.kFreigegeben, { w: String(freigegeben), typ: "zahl" }),
    ],
  });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kAnzahl, ref: `${nK}.1` },
    { bezeichnung: tx.kFlaeche, ref: `${nK}.2` },
    { bezeichnung: tx.kSollJahr, ref: `${nK}.4` },
    { bezeichnung: tx.kEntgangen, ref: `${nK}.6` },
  ];
  const ohne = (n: number, vorlage: string) => (n ? [{ text: fuelle(vorlage, { anzahl: n }), luecke: true }] : []);
  m.hinweise = [
    ...ohne(g.zeilen.filter((z) => !z.soll).length, tx.nSoll),
    ...ohne(g.zeilen.filter((z) => !z.vormiete).length, tx.nVormiete),
    ...ohne(g.zeilen.filter((z) => !z.entgangen).length, tx.nEntgangen),
    { text: tx.hSollJahr },
    { text: `${tl.entgangen}: ${tl.formelEntgangen}` },
    { text: `${tl.hausDurchschnitt}: ${tl.formelHaus}` },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

export type EhemaligerLeerstandExportZeile = {
  einheit: string;
  haus: string;
  art: Nutzungsart;
  flaeche: Decimal;
  von: IsoDatum;
  vonSpaetestens: boolean;
  bis: IsoDatum;
  monate: number;
  quelle: string;
  vormiete: Decimal | null;
  neu: Decimal;
  neuArt: string;
  veraenderung: Decimal | null;
  imLeerstand: Decimal | null;
};

export function exportEhemaligeLeerstaende(g: { zeilen: EhemaligerLeerstandExportZeile[]; filter: string[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.leerstaendeExport;
  const m = rahmen(t, f, kopf, { blatt: tx.blattEhemalig, titel: tx.titelEhemalig, filter: g.filter, bezeichnung: tx.einheit });
  m.spalten = [
    { id: "nutzung", titel: tx.nutzung, typ: "text", breite: 10 },
    { id: "flaeche", titel: tx.flaeche, typ: "flaeche", breite: 9 },
    { id: "von", titel: tx.von, typ: "datum", breite: 11 },
    { id: "bis", titel: tx.bis, typ: "datum", breite: 11 },
    { id: "monate", titel: tx.monate, typ: "zahl", breite: 8 },
    { id: "vormiete", titel: tx.vormiete, typ: "betrag", stellen: 2, breite: 12 },
    { id: "neu", titel: tx.neuvermietung, typ: "betrag", stellen: 2, breite: 13 },
    { id: "veraenderung", titel: tx.veraenderung, typ: "prozent", breite: 10 },
    { id: "imLeerstand", titel: tx.imLeerstand, typ: "betrag", breite: 12 },
  ];
  const SUMMEN = ["monate", "vormiete", "neu", "imLeerstand"] as const;
  const zahl = (z: EhemaligerLeerstandExportZeile, sid: string): Decimal | null => (sid === "monate" ? dezimal(z.monate) : sid === "vormiete" ? z.vormiete : sid === "neu" ? z.neu : z.imLeerstand);
  const gruppen = gruppiere(g.zeilen, (z) => z.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.einheit,
      werte: {
        nutzung: { w: t.nutzungsarten[z.art] },
        flaeche: wert(z.flaeche),
        von: datum(z.von),
        bis: datum(z.bis),
        monate: wert(dezimal(z.monate)),
        vormiete: wert(z.vormiete),
        neu: wert(z.neu),
        veraenderung: anteil(z.veraenderung),
        imLeerstand: z.imLeerstand === null ? text("–") : wert(z.imLeerstand),
      },
      herleitung: [z.vonSpaetestens ? `${tx.von} ${tx.spaetestens}` : "", z.quelle, z.neuArt].filter(Boolean).join(" · "),
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => gr.liste.filter((z) => sid !== "imLeerstand" || z.imLeerstand !== null).map((z) => zahl(z, sid)), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = mitGesamt(abschnitte, [...SUMMEN], (sid) => g.zeilen.filter((z) => sid !== "imLeerstand" || z.imLeerstand !== null).map((z) => zahl(z, sid)), t);
  const nK = String(abschnitte.length + 1);
  const anzahl = g.zeilen.length;
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kEhemalig, { w: String(anzahl), typ: "zahl" }),
      kennzahl(`${nK}.2`, tx.kMonate, ausGesamt(gesamt, "monate", "zahl")),
      {
        ...kennzahl(
          `${nK}.3`,
          tx.kDauer,
          anzahl ? { w: dezimal(g.zeilen.reduce((s, z) => s + z.monate, 0)).dividedBy(anzahl).toString(), typ: "faktor", stellen: 1, formel: { art: "quotient", zaehler: `${nK}.2`, nenner: `${nK}.1` } } : { w: null, typ: "faktor" },
          t.leerstaende.dauerFormel,
        ),
        berechnet: true,
      },
    ],
  });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kEhemalig, ref: `${nK}.1` },
    { bezeichnung: tx.kDauer, ref: `${nK}.3` },
  ];
  const ohneVormiete = g.zeilen.filter((z) => !z.vormiete).length;
  m.hinweise = [...(ohneVormiete ? [{ text: fuelle(tx.nVormiete, { anzahl: ohneVormiete }), luecke: true }] : []), { text: `${t.leerstaende.dauer}: ${t.leerstaende.dauerFormel}` }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Indexmieten
// ---------------------------------------------------------------------------

export type IndexmieteExportZeile = { mieter: string; haus: string; einheit: string; regel: IndexRegel; ergebnis: IndexErgebnis };

export function exportIndexmieten(zeilen: IndexmieteExportZeile[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.indexmietenExport;
  const ti = t.indexmieten;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, bezeichnung: tx.vertrag });
  m.spalten = [
    { id: "einheit", titel: tx.einheit, typ: "text", breite: 16 },
    { id: "miete", titel: tx.miete, typ: "betrag", stellen: 2, breite: 12 },
    { id: "basisMonat", titel: tx.basisMonat, typ: "text", breite: 10 },
    { id: "basis", titel: tx.basis, typ: "faktor", stellen: 1, breite: 9 },
    { id: "aktuellMonat", titel: tx.aktuellMonat, typ: "text", breite: 10 },
    { id: "aktuell", titel: tx.aktuell, typ: "faktor", stellen: 1, breite: 9 },
    { id: "aenderung", titel: tx.aenderung, typ: "prozent", stellen: 2, breite: 9 },
    { id: "schwelle", titel: tx.schwelle, typ: "text", breite: 14 },
    { id: "neueMiete", titel: tx.neueMiete, typ: "betrag", stellen: 2, breite: 12 },
    { id: "differenz", titel: tx.differenz, typ: "betrag", stellen: 2, breite: 12 },
    { id: "neueJahresmiete", titel: tx.neueJahresmiete, typ: "betrag", breite: 12 },
    { id: "mehrJahr", titel: tx.mehrJahr, typ: "betrag", breite: 12 },
    { id: "status", titel: tx.status, typ: "text", breite: 18 },
    { id: "wirksam", titel: tx.wirksam, typ: "datum", breite: 11 },
  ];
  const berechnet = (z: IndexmieteExportZeile) => (z.ergebnis.art === "berechnet" ? z.ergebnis : null);
  const SUMMEN = ["miete", "neueMiete", "differenz", "neueJahresmiete", "mehrJahr"] as const;
  const zahl = (z: IndexmieteExportZeile, sid: string): Decimal | null => {
    if (sid === "miete") return z.regel.miete;
    const e = berechnet(z);
    if (!e) return null;
    return sid === "neueMiete" ? e.neueMiete : sid === "differenz" ? e.differenz : sid === "neueJahresmiete" ? e.neueMiete.times(12) : e.differenz.times(12);
  };
  const gruppen = gruppiere(zeilen, (z) => z.haus);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => {
      const e = berechnet(z);
      const r = z.regel;
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: z.mieter,
        werte: {
          einheit: { w: z.einheit },
          miete: wert(r.miete),
          basisMonat: { w: r.basisMonat ? formatMonat(r.basisMonat, f.sprache) : null },
          basis: e ? wert(e.basis.wert) : wert(null),
          aktuellMonat: { w: e ? formatMonat(e.aktuell.monat, f.sprache) : null },
          aktuell: e ? wert(e.aktuell.wert) : wert(null),
          aenderung: e ? anteil(e.aenderungProzent) : wert(null),
          schwelle: r.schwelle === null ? text("–") : { w: `${f.zahl(r.schwelle, 1)} ${r.schwelleArt ? ti.schwelleArten[r.schwelleArt] : ""}`.trim() },
          neueMiete: e ? wert(e.neueMiete) : wert(null),
          differenz: e ? wert(e.differenz, { formel: { art: "differenz", von: "@neueMiete", minus: ["@miete"] } }) : wert(null),
          neueJahresmiete: e ? wert(e.neueMiete.times(12), { formel: { art: "produkt", faktoren: ["@neueMiete", ZWOELF] } }) : wert(null),
          mehrJahr: e ? wert(e.differenz.times(12), { formel: { art: "produkt", faktoren: ["@differenz", ZWOELF] } }) : wert(null),
          status: { w: ti.stati[e ? e.status : "unbekannt"] },
          wirksam: e ? datum(e.wirksamAb) : text("–"),
        },
        herleitung: e ? tx.hNeu : z.ergebnis.art === "unbekannt" ? z.ergebnis.luecken.map((l) => ti.luecken[l]).join("; ") : "",
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => gr.liste.map((z) => zahl(z, sid)), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  mitGesamt(abschnitte, [...SUMMEN], (sid) => zeilen.map((z) => zahl(z, sid)), t);
  const nK = String(abschnitte.length + 1);
  const faellig = zeilen.filter((z) => berechnet(z)?.status === "faellig");
  const unbekannt = zeilen.filter((z) => z.ergebnis.art === "unbekannt");
  const mehrFaellig = faellig.reduce((s, z) => s.plus(berechnet(z)!.differenz.times(12)), NULL);
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kVertraege, { w: String(zeilen.length), typ: "zahl" }),
    kennzahl(`${nK}.2`, tx.kFaellig, { w: String(faellig.length), typ: "zahl" }),
    kennzahl(`${nK}.3`, tx.kMehrJahr, {
      w: mehrFaellig.toString(),
      typ: "betrag",
      ...(abschnitte.length > 1 ? { formel: { art: "summeWenn" as const, von: "1.1", bis: abschnitte.at(-2)!.zeilen.at(-2)!.nr!, spalte: "mehrJahr", kriterien: [{ spalte: "status", gleich: ti.stati.faellig }] } } : {}),
    }),
    kennzahl(`${nK}.4`, tx.kUnbekannt, { w: String(unbekannt.length), typ: "zahl" }),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kVertraege, ref: `${nK}.1` },
    { bezeichnung: tx.kFaellig, ref: `${nK}.2` },
    { bezeichnung: tx.kMehrJahr, ref: `${nK}.3` },
  ];
  const gruende = [...new Set(unbekannt.flatMap((z) => (z.ergebnis.art === "unbekannt" ? z.ergebnis.luecken.map((l) => ti.luecken[l]) : [])))];
  m.hinweise = [...(unbekannt.length ? [{ text: fuelle(tx.nUnbekannt, { anzahl: unbekannt.length, grund: gruende.join("; ") }), luecke: true }] : []), { text: tx.hNeu }, { text: ti.vpiHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
