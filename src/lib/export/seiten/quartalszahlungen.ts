/**
 * Seiten-Export `exportQuartalszahlungen` (/quartalszahlungen): je Quartal des gewählten Zeitraums die Kredite mit
 * Art (Ist/Plan), Zinsen, Tilgung, Zinsen + Tilgung (Formel), Sondertilgung und Schlusszahlung; Summe je Quartal
 * wie die Seite (Kredite mit unbekanntem Wert nicht als 0, „unvollständig“), Übersicht je Quartal mit Diagramm
 * und Kennzahlen wie die Kacheln.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { QuartalKredit, QuartalSumme } from "@/lib/quartalszahlungen";
import { zwischensumme } from "./finanzierung";
import { kennzahl, refAuf } from "./kreditlisten";
import { mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type QuartalExport = { name: string; ende: string; summe: QuartalSumme; kredite: Array<{ kredit: string; gesellschaft: string; bank: string | null; z: QuartalKredit }> };

const BETRAEGE = ["zins", "tilgung", "summe", "sondertilgung", "schlusszahlung"] as const;

export function exportQuartalszahlungen(
  g: { quartale: QuartalExport[]; kacheln: Array<{ titel: string; quartal: string | null }>; mitLuecken: number; filter: string[] },
  kopf: ExportKopf,
  t: Texte,
  f: Formatierer,
): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.quartalszahlungenExport;
  const tq = t.quartalszahlungen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.kredit });
  m.spalten = [
    { id: "gesellschaft", titel: tx.gesellschaft, typ: "text", breite: 18 },
    { id: "art", titel: tq.art, typ: "text", breite: 9 },
    { id: "zins", titel: tq.zins, typ: "betrag", stellen: 2, breite: 12 },
    { id: "tilgung", titel: tq.tilgung, typ: "betrag", stellen: 2, breite: 12 },
    { id: "summe", titel: `= ${tq.summe}`, typ: "betrag", stellen: 2, breite: 13 },
    { id: "sondertilgung", titel: tq.sondertilgung, typ: "betrag", stellen: 2, breite: 12 },
    { id: "schlusszahlung", titel: tq.schlusszahlung, typ: "betrag", stellen: 2, breite: 12 },
  ];
  const zahl = (z: QuartalKredit, sid: (typeof BETRAEGE)[number]): Decimal | null => z[sid];
  const abschnitte: ExportAbschnitt[] = [];
  const summenZeile = new Map<string, ExportZeile>();
  for (const [qi, q] of g.quartale.entries()) {
    const n = String(qi + 1);
    const detail: ExportZeile[] = q.kredite.map(({ kredit, gesellschaft, bank, z }, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: kredit + (bank ? ` · ${bank}` : ""),
      werte: {
        gesellschaft: { w: gesellschaft },
        art: { w: tq.arten[z.art] },
        zins: wert(z.zins, { stellen: 2 }),
        tilgung: wert(z.tilgung, { stellen: 2 }),
        summe: wert(z.summe, { stellen: 2, ...(z.summe ? { formel: { art: "summe" as const, teile: ["@zins", "@tilgung"] } } : {}) }),
        sondertilgung: z.sondertilgung.isZero() ? text("–") : wert(z.sondertilgung, { stellen: 2 }),
        schlusszahlung: z.schlusszahlung.isZero() ? text("–") : wert(z.schlusszahlung, { stellen: 2 }),
      },
      herleitung: z.unvollstaendig ? fuelle(tx.luecke, { monate: [...z.fehlendeIst, ...z.fehlendePlan].map((d) => f.datum(d)).join(", ") }) : "",
    }));
    const zs = zwischensumme(
      `${n}.S`,
      fuelle(tx.summeQuartal, { name: q.name }),
      detail,
      [...BETRAEGE],
      (sid) => {
        const liste = sid === "sondertilgung" || sid === "schlusszahlung" ? q.kredite.filter(({ z }) => !zahl(z, sid as (typeof BETRAEGE)[number])!.isZero()) : q.kredite;
        return liste.map(({ z }) => zahl(z, sid as (typeof BETRAEGE)[number]));
      },
      t,
    );
    if (q.summe.unvollstaendig && !zs.bezeichnung.endsWith(ts.unvollstaendig)) zs.bezeichnung += ` ${ts.unvollstaendig}`;
    zs.herleitung = [zs.herleitung, q.summe.unvollstaendig ? fuelle(tq.unvollstaendigKredite, { anzahl: q.summe.unvollstaendig, gesamt: q.summe.kredite }) : ""].filter(Boolean).join(" · ");
    summenZeile.set(q.name, zs);
    abschnitte.push({ id: `a${n}`, nr: n, titel: `${q.name} · ${tq.quartalsende} ${f.datum(q.ende)} · ${tq.arten[q.summe.art]}`, zeilen: [...detail, zs] });
  }

  // Übersicht je Quartal (Verweise auf die Summen)
  const nU = String(abschnitte.length + 1);
  const uebersicht: ExportZeile[] = g.quartale.map((q, i) => {
    const zs = summenZeile.get(q.name)!;
    const ref = (sid: string) => (zs.werte![sid].text === "–" ? text("–") : { ...refAuf(zs, sid), stellen: 2 });
    return {
      nr: `${nU}.${i + 1}`,
      art: "detail",
      bezeichnung: q.name + (q.summe.unvollstaendig ? ` ${ts.unvollstaendig}` : ""),
      werte: { ende: { w: q.ende }, art: { w: tq.arten[q.summe.art] }, zins: ref("zins"), tilgung: ref("tilgung"), summe: ref("summe"), sondertilgung: ref("sondertilgung"), schlusszahlung: ref("schlusszahlung") },
    };
  });
  abschnitte.push({
    id: "aU",
    nr: nU,
    titel: tx.uebersicht,
    bezeichnung: tx.quartal,
    spalten: [
      { id: "ende", titel: tx.quartalsende, typ: "datum", breite: 18 },
      { id: "art", titel: tq.art, typ: "text", breite: 9 },
      { id: "zins", titel: tq.zins, typ: "betrag", stellen: 2, breite: 12 },
      { id: "tilgung", titel: tq.tilgung, typ: "betrag", stellen: 2, breite: 12 },
      { id: "summe", titel: tq.summe, typ: "betrag", stellen: 2, breite: 13 },
      { id: "sondertilgung", titel: tq.sondertilgung, typ: "betrag", stellen: 2, breite: 12 },
      { id: "schlusszahlung", titel: tq.schlusszahlung, typ: "betrag", stellen: 2, breite: 12 },
    ],
    zeilen: uebersicht,
  });
  m.diagramme = [
    {
      titel: tq.diagramm.replace(/ \(€\)$/, ""),
      einheit: "€",
      art: "saeulen",
      x: g.quartale.map((q) => q.name),
      reihen: [{ name: tq.summe, werte: g.quartale.map((q) => q.summe.summe?.toString() ?? null) }],
    },
  ];

  const nK = String(abschnitte.length + 1);
  const kz: ExportZeile[] = g.kacheln.map((k, i) => {
    const zs = k.quartal ? summenZeile.get(k.quartal) : undefined;
    return kennzahl(`${nK}.${i + 1}`, k.titel + (zs?.bezeichnung.endsWith(ts.unvollstaendig) ? ` ${ts.unvollstaendig}` : ""), zs ? { ...refAuf(zs, "summe"), stellen: 2 } : { ...text("–"), typ: "betrag" });
  });
  kz.push(kennzahl(`${nK}.${kz.length + 1}`, tq.kacheln.luecken, { w: String(g.mitLuecken), typ: "zahl" }, tq.kacheln.lueckenUnter));
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  m.hinweise = [
    ...(g.mitLuecken ? [{ text: `${tq.kacheln.luecken}: ${g.mitLuecken}`, luecke: true }] : []),
    { text: tq.hinweis },
    { text: tq.herleitung.formelKredit },
    { text: tq.herleitung.formelSumme },
    { text: tq.diagrammHinweis },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
