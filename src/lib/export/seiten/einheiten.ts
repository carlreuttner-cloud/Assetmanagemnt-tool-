/**
 * Seiten-Export `exportEinheiten` (/einheiten, /gewerbe, /stellplaetze): je Haus die Einheiten der Tabelle mit
 * Fläche, Status, Mieter, Soll-Miete (vermietet) bzw. erwarteter Miete (leer) und Jahreswerten als Formel,
 * Summe je Haus und Gesamt wie die Summenzeile der Seite (Fläche ohne Nutzungsfilter nur Wohnen + Gewerbe,
 * per SUMMEWENNS), danach je Nutzungsart wie die Kacheln mit Leerstand als Formel und Diagramm, Kennzahlen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { ArtSummen } from "@/lib/kennzahlen";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl, refAuf } from "./kreditlisten";
import { mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type EinheitExportZeile = {
  einheit: string;
  haus: string;
  nutzung: string;
  inFlaeche: boolean;
  lage: string | null;
  flaeche: Decimal;
  leer: boolean;
  mieter: string;
  soll: Decimal;
  erwartet: Decimal | null;
};

export type EinheitenGrundlage = {
  name: string;
  zeilen: EinheitExportZeile[];
  /** Nutzungsart fest oder gewählt: dann zählt jede Fläche */
  artGewaehlt: boolean;
  jeArt: Array<{ name: string; inFlaeche: boolean; x: ArtSummen }>;
  stichtag: string;
  filter: string[];
};

const SUMMEN = ["sollMonat", "sollJahr", "erwartetMonat", "erwartetJahr"] as const;

export function exportEinheiten(g: EinheitenGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.einheitenExport;
  const m = rahmen(t, f, kopf, { blatt: g.name, titel: fuelle(tx.titel, { name: g.name }), filter: g.filter, bezeichnung: tx.einheit });
  m.spalten = [
    { id: "nutzung", titel: tx.nutzung, typ: "text", breite: 11 },
    { id: "lage", titel: tx.lage, typ: "text", breite: 10 },
    { id: "flaeche", titel: tx.flaeche, typ: "zahl", stellen: 1, breite: 10 },
    ...(g.artGewaehlt ? [] : [{ id: "zaehlt", titel: tx.zaehlt, typ: "text" as const, breite: 9 }]),
    { id: "status", titel: tx.status, typ: "text", breite: 10 },
    { id: "mieter", titel: tx.mieter, typ: "text", breite: 18 },
    { id: "sollMonat", titel: tx.sollMonat, typ: "betrag", stellen: 2, breite: 12 },
    { id: "sollJahr", titel: tx.sollJahr, typ: "betrag", stellen: 2, breite: 12 },
    { id: "erwartetMonat", titel: tx.erwartetMonat, typ: "betrag", stellen: 2, breite: 13 },
    { id: "erwartetJahr", titel: tx.erwartetJahr, typ: "betrag", stellen: 2, breite: 12 },
  ];
  const zaehlt = (z: EinheitExportZeile) => g.artGewaehlt || z.inFlaeche;
  const werte = (liste: EinheitExportZeile[], sid: string): Array<Decimal | null> =>
    sid.startsWith("soll") ? liste.filter((z) => !z.leer).map((z) => (sid === "sollMonat" ? z.soll : z.soll.times(12))) : liste.filter((z) => z.leer).map((z) => (z.erwartet === null ? null : sid === "erwartetMonat" ? z.erwartet : z.erwartet.times(12)));
  const strich = text("–");
  const abschnitte: ExportAbschnitt[] = gruppiere(g.zeilen, (z) => z.haus).map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: z.einheit,
      werte: {
        nutzung: { w: z.nutzung },
        lage: { w: z.lage ?? "" },
        flaeche: wert(z.flaeche, { stellen: 1 }),
        ...(g.artGewaehlt ? {} : { zaehlt: { w: z.inFlaeche ? tx.ja : tx.nein } }),
        status: { w: z.leer ? t.listen.leerstehend : t.haeuser.vermietet },
        mieter: { w: z.mieter },
        sollMonat: z.leer ? strich : wert(z.soll, { stellen: 2 }),
        sollJahr: z.leer ? strich : wert(z.soll.times(12), { stellen: 2, formel: { art: "produkt", faktoren: ["@sollMonat", { zahl: "12" }] } }),
        erwartetMonat: z.leer ? wert(z.erwartet, { stellen: 2 }) : strich,
        erwartetJahr: !z.leer ? strich : z.erwartet === null ? { w: null } : wert(z.erwartet.times(12), { stellen: 2, formel: { art: "produkt", faktoren: ["@erwartetMonat", { zahl: "12" }] } }),
      },
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => werte(gr.liste, sid), t);
    const fl = gr.liste.filter(zaehlt).reduce((s, z) => s.plus(z.flaeche), dezimal(0));
    zs.werte = {
      flaeche: wert(fl, {
        stellen: 1,
        formel: g.artGewaehlt ? { art: "summe", teile: detail.map((d) => d.nr!) } : { art: "summeWenn", von: detail[0].nr!, bis: detail.at(-1)!.nr!, spalte: "flaeche", kriterien: [{ spalte: "zaehlt", gleich: tx.ja }] },
      }),
      ...zs.werte,
    };
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  const gesamt = abschnitte.length ? gesamtAus(abschnitte, ["flaeche", ...SUMMEN], (sid) => (sid === "flaeche" ? g.zeilen.filter(zaehlt).map((z) => z.flaeche) : werte(g.zeilen, sid)), t) : null;
  if (gesamt) {
    gesamt.werte!.flaeche = { ...gesamt.werte!.flaeche, stellen: 1 };
    abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
  }

  // Je Nutzungsart wie die Kacheln
  if (g.jeArt.length) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aA",
      nr: n,
      titel: fuelle(tx.jeArt, { stichtag: f.datum(g.stichtag) }),
      bezeichnung: tx.art,
      spalten: [
        { id: "anzahl", titel: tx.anzahl, typ: "zahl", breite: 11 },
        { id: "leer", titel: tx.leer, typ: "zahl", breite: 10 },
        { id: "flaeche", titel: tx.flaeche, typ: "zahl", stellen: 1, breite: 10 },
        { id: "leerFlaeche", titel: tx.leerFlaeche, typ: "zahl", stellen: 1, breite: 10 },
        { id: "quote", titel: tx.quote, typ: "prozent", stellen: 1, breite: 10 },
        { id: "sollMonat", titel: tx.sollMonat, typ: "betrag", stellen: 2, breite: 18 },
        { id: "sollJahr", titel: tx.sollJahr, typ: "betrag", stellen: 2, breite: 12 },
      ],
      zeilen: g.jeArt.map((a, i) => {
        const x = a.x;
        const nachFlaeche = a.inFlaeche || !x.flaeche.isZero();
        const quote: ExportWert = nachFlaeche
          ? x.flaeche.isZero()
            ? { w: null }
            : wert(x.leerFlaeche.dividedBy(x.flaeche), { formel: { art: "quotient", zaehler: "@leerFlaeche", nenner: "@flaeche" } })
          : x.einheiten === 0
            ? { w: null }
            : wert(dezimal(x.leereEinheiten).dividedBy(x.einheiten), { formel: { art: "quotient", zaehler: "@leer", nenner: "@anzahl" } });
        return {
          nr: `${n}.${i + 1}`,
          art: "detail" as const,
          bezeichnung: a.name,
          werte: {
            anzahl: wert(dezimal(x.einheiten)),
            leer: wert(dezimal(x.leereEinheiten)),
            flaeche: wert(x.flaeche, { stellen: 1 }),
            leerFlaeche: wert(x.leerFlaeche, { stellen: 1 }),
            quote,
            sollMonat: wert(x.sollMonat, { stellen: 2 }),
            sollJahr: wert(x.sollMonat.times(12), { stellen: 2, formel: { art: "produkt", faktoren: ["@sollMonat", { zahl: "12" }] } }),
          },
          herleitung: nachFlaeche ? "" : tx.quoteNachStueck,
        };
      }),
    });
    const mitFlaeche = g.jeArt.filter((a) => a.inFlaeche || !a.x.flaeche.isZero());
    if (mitFlaeche.length) {
      m.diagramme = [
        {
          titel: tx.diagramm,
          einheit: "m²",
          art: "saeulen",
          typ: "zahl",
          x: mitFlaeche.map((a) => a.name),
          reihen: [
            { name: tx.reiheVermietet, werte: mitFlaeche.map((a) => a.x.flaeche.minus(a.x.leerFlaeche).toString()) },
            { name: tx.reiheLeer, werte: mitFlaeche.map((a) => a.x.leerFlaeche.toString()) },
          ],
        },
      ];
    }
  }

  const nK = String(abschnitte.length + 1);
  const leere = g.zeilen.filter((z) => z.leer);
  const ohneErwartet = leere.filter((z) => z.erwartet === null).length;
  const kz: ExportZeile[] = gesamt
    ? [
        kennzahl(`${nK}.1`, g.artGewaehlt ? tx.kFlaecheArt : tx.kFlaeche, { ...refAuf(gesamt, "flaeche", "zahl"), stellen: 1 }),
        kennzahl(`${nK}.2`, tx.kAnzahl, { w: String(g.zeilen.length), typ: "zahl" }),
        kennzahl(`${nK}.3`, tx.kLeer, { w: String(leere.length), typ: "zahl" }),
        kennzahl(`${nK}.4`, tx.kSoll, { ...refAuf(gesamt, "sollMonat"), stellen: 2 }),
        kennzahl(`${nK}.5`, tx.kSollJahr, { ...refAuf(gesamt, "sollJahr"), stellen: 2 }),
        ...(leere.length ? [kennzahl(`${nK}.6`, tx.kErwartet + (ohneErwartet ? ` ${ts.unvollstaendig}` : ""), { ...refAuf(gesamt, "erwartetMonat"), stellen: 2 })] : []),
      ]
    : [];
  if (kz.length) abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  m.hinweise = [
    ...(ohneErwartet ? [{ text: fuelle(t.listen.summeErwartetFehlt, { anzahl: ohneErwartet }), luecke: true }] : []),
    ...(g.artGewaehlt ? [] : [{ text: tx.hFlaeche }]),
    { text: tx.hJahr },
    { text: tx.hFilter },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
