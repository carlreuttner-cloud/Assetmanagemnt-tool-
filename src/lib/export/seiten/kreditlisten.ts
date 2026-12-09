/**
 * Seiten-Exporte Paket „Finanzierung II“ (Priorität 2):
 * - `exportKreditspiegel` (/kreditspiegel): je Gesellschaft Bank gegen Tilgungsplan im gewählten Monat.
 * - `exportTilgungsplaene` (/tilgungsplaene): nächste Rate je Kredit; `exportTilgungsplan` der gewählte Plan
 *   mit Jahressummen und Diagramm „Restschuld laut Plan je Jahresende“.
 * - `exportSicherheiten` (/sicherheiten): Grundpfandrechte je Haus mit Belastung, Deckung je
 *   Sicherungsverbund (freie Grundschuld) und weitere Sicherheiten.
 * Werte wie auf der Seite; Differenzen, Quoten und Summen als Formeln, solange alle Teile bekannt sind.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { formatMonat, monatsende, type IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { SpiegelZeile } from "@/lib/kreditspiegel";
import { gruppiere, zwischensumme } from "./finanzierung";
import { datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);

/** Gesamtzeile aus den Zwischensummen der Abschnitte (nur Spalten, die dort Zahlen haben). */
export function gesamtAus(abschnitte: ExportAbschnitt[], spalten: string[], werte: (sid: string) => Array<Decimal | null>, t: Texte): ExportZeile {
  const ts = t.export.seiten;
  const teileS = abschnitte.map((a) => `${a.nr}.S`);
  const g: ExportZeile = { id: "G", art: "ergebnis", bezeichnung: ts.gesamt, werte: {}, herleitung: fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") }) };
  let luecken = 0;
  for (const sid of spalten) {
    const w = werte(sid);
    if (!w.length) {
      g.werte![sid] = text("–");
      continue;
    }
    const r = summe(w, NULL);
    const bekannt = r.luecken < w.length;
    luecken += bekannt ? r.luecken : 0;
    g.werte![sid] = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile: teileS } } : {});
  }
  if (luecken) g.bezeichnung += ` ${ts.unvollstaendig}`;
  return g;
}

export const kennzahl = (nr: string, bezeichnung: string, w: ExportWert, herleitung?: string): ExportZeile => ({ nr, art: "kennzahl", bezeichnung, wert: w, herleitung });
export const refAuf = (z: ExportZeile, sid: string, typ: ExportWert["typ"] = "betrag"): ExportWert => {
  const w = z.werte![sid];
  return w.w !== null && w.text == null ? { w: w.w, typ, formel: { art: "ref", ref: `${z.id ?? z.nr}@${sid}` } } : { w: null, typ };
};

// ---------------------------------------------------------------------------
// Kreditspiegel
// ---------------------------------------------------------------------------

export type KreditspiegelGrundlage = {
  monat: number;
  vergleich: number;
  zeilen: Array<{ kredit: string; gesellschaft: string; bank: string | null; zinsbindungBis: IsoDatum | null; z: SpiegelZeile }>;
  filter: string[];
};

const SPIEGEL_ZAHLEN = ["vergleich", "aktuell", "veraenderung", "bankZins", "bankTilgung", "sondertilgung", "planZins", "planTilgung", "planRest", "abwZins", "abwTilgung", "abwRest"] as const;
type SpiegelSpalte = (typeof SPIEGEL_ZAHLEN)[number];

function spiegelWert(z: SpiegelZeile, sid: SpiegelSpalte): Decimal | null {
  switch (sid) {
    case "vergleich":
      return z.vergleich?.betrag ?? null;
    case "aktuell":
      return z.restschuld?.betrag ?? null;
    case "veraenderung":
      return z.veraenderung;
    case "bankZins":
      return z.bank.zins;
    case "bankTilgung":
      return z.bank.tilgung;
    case "sondertilgung":
      return z.bank.sondertilgung;
    case "planZins":
      return z.plan?.zins ?? null;
    case "planTilgung":
      return z.plan?.tilgung ?? null;
    case "planRest":
      return z.plan?.restschuld ?? null;
    case "abwZins":
      return z.abweichung.zins;
    case "abwTilgung":
      return z.abweichung.tilgung;
    case "abwRest":
      return z.abweichung.restschuld;
  }
}

export function exportKreditspiegel(g: KreditspiegelGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.kreditspiegel;
  const name = (m: number) => formatMonat(monatsende(m), f.sprache);
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { monat: name(g.monat) }), filter: g.filter, bezeichnung: tx.kredit });
  const b = (id: SpiegelSpalte, titel: string, breite = 12): ExportSpalte => ({ id, titel, typ: "betrag", stellen: 2, breite });
  m.spalten = [
    { id: "bank", titel: tx.bank, typ: "text", breite: 16 },
    b("vergleich", fuelle(tx.vergleich, { monat: name(g.vergleich) }), 13),
    b("aktuell", fuelle(tx.aktuell, { monat: name(g.monat) }), 13),
    b("veraenderung", tx.veraenderung),
    b("bankZins", tx.bankZins),
    b("bankTilgung", tx.bankTilgung),
    b("sondertilgung", tx.sondertilgung),
    b("planZins", tx.planZins),
    b("planTilgung", tx.planTilgung),
    b("planRest", tx.planRest, 13),
    b("abwZins", tx.abwZins),
    b("abwTilgung", tx.abwTilgung),
    b("abwRest", tx.abwRest),
    { id: "zinsbindung", titel: tx.zinsbindung, typ: "datum", breite: 11 },
    { id: "markierungen", titel: tx.markierungen, typ: "text", breite: 22 },
  ];
  const FORMEL: Partial<Record<SpiegelSpalte, [SpiegelSpalte, SpiegelSpalte]>> = {
    veraenderung: ["aktuell", "vergleich"],
    abwZins: ["bankZins", "planZins"],
    abwTilgung: ["bankTilgung", "planTilgung"],
    abwRest: ["aktuell", "planRest"],
  };
  const gruppen = gruppiere(g.zeilen, (x) => x.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((x, i) => {
      const werte: Record<string, ExportWert> = { bank: { w: x.bank }, zinsbindung: datum(x.zinsbindungBis), markierungen: { w: x.z.markierungen.map((mk) => t.kreditspiegel.markierungen[mk]).join(", ") || null } };
      if (!x.z.markierungen.length) werte.markierungen = text("–");
      for (const sid of SPIEGEL_ZAHLEN) {
        const v = spiegelWert(x.z, sid);
        const fo = FORMEL[sid];
        werte[sid] = wert(v, fo && v !== null ? { formel: { art: "differenz", von: `@${fo[0]}`, minus: [`@${fo[1]}`] } } : {});
      }
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: x.kredit,
        werte,
        herleitung: [x.z.restschuld ? fuelle(tx.hStand, { datum: f.datum(x.z.restschuld.stichtag) }) : "", x.z.plan ? fuelle(tx.hPlan, { version: x.z.plan.version }) : ""].filter(Boolean).join(" · "),
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SPIEGEL_ZAHLEN], (sid) => gr.liste.map((x) => spiegelWert(x.z, sid as SpiegelSpalte)), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  if (g.zeilen.length) {
    const gesamt = gesamtAus(abschnitte, [...SPIEGEL_ZAHLEN], (sid) => g.zeilen.map((x) => spiegelWert(x.z, sid as SpiegelSpalte)), t);
    const nG = String(abschnitte.length + 1);
    abschnitte.push({ id: "aG", nr: nG, titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
    const nK = String(abschnitte.length + 1);
    const anzahl = (mk: string) => g.zeilen.filter((x) => x.z.markierungen.includes(mk as SpiegelZeile["markierungen"][number])).length;
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tx.kennzahlen,
      zeilen: [
        kennzahl(`${nK}.1`, tx.kKredite, { w: String(g.zeilen.length), typ: "zahl" }),
        kennzahl(`${nK}.2`, tx.kAbweichung, { w: String(anzahl("abweichung")), typ: "zahl" }),
        kennzahl(`${nK}.3`, tx.kFehlt, { w: String(anzahl("buchungFehlt")), typ: "zahl" }),
        kennzahl(`${nK}.4`, fuelle(tx.kRestschuld, { monat: name(g.monat) }), refAuf(gesamt, "aktuell"), fuelle(ts.ausZeile, { nr: ts.gesamt.replace(/^= /, "") })),
        kennzahl(`${nK}.5`, fuelle(tx.kVeraenderung, { monat: name(g.vergleich) }), refAuf(gesamt, "veraenderung"), fuelle(ts.ausZeile, { nr: ts.gesamt.replace(/^= /, "") })),
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: fuelle(tx.kRestschuld, { monat: name(g.monat) }), ref: `${nK}.4` },
      { bezeichnung: tx.kAbweichung, ref: `${nK}.2` },
      { bezeichnung: tx.kFehlt, ref: `${nK}.3` },
    ];
  }
  m.abschnitte = abschnitte;
  m.hinweise = [{ text: tx.nAbweichung }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Tilgungspläne
// ---------------------------------------------------------------------------

export type PlanRate = { faelligAm: IsoDatum; rate: Decimal; zins: Decimal; tilgung: Decimal; restschuld: Decimal };

export type TilgungsplaeneGrundlage = {
  plaene: Array<{ kredit: string; gesellschaft: string; bank: string | null; bezeichnung: string | null; version: number; gueltigAb: IsoDatum; von: IsoDatum | null; bis: IsoDatum | null; zeilen: number; naechste: PlanRate | null }>;
  ohne: string[];
  filter: string[];
};

export function exportTilgungsplaene(g: TilgungsplaeneGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.tilgungsplaene;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.kredit });
  m.spalten = [
    { id: "version", titel: tx.version, typ: "zahl", breite: 8 },
    { id: "gueltigAb", titel: tx.gueltigAb, typ: "datum", breite: 11 },
    { id: "von", titel: tx.von, typ: "datum", breite: 11 },
    { id: "bis", titel: tx.bis, typ: "datum", breite: 11 },
    { id: "zeilen", titel: tx.zeilen, typ: "zahl", breite: 7 },
    { id: "naechste", titel: tx.naechste, typ: "datum", breite: 11 },
    { id: "rate", titel: tx.rate, typ: "betrag", stellen: 2, breite: 12 },
    { id: "zins", titel: tx.zins, typ: "betrag", stellen: 2, breite: 12 },
    { id: "tilgung", titel: tx.tilgung, typ: "betrag", stellen: 2, breite: 12 },
  ];
  const BETRAEGE = ["rate", "zins", "tilgung"] as const;
  const gruppen = gruppiere(g.plaene, (p) => p.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((p, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: p.kredit,
      werte: {
        version: wert(dezimal(p.version)),
        gueltigAb: datum(p.gueltigAb),
        von: datum(p.von),
        bis: datum(p.bis),
        zeilen: wert(dezimal(p.zeilen)),
        naechste: p.naechste ? datum(p.naechste.faelligAm) : text(t.listen.keineWeitere),
        ...Object.fromEntries(BETRAEGE.map((sid) => [sid, p.naechste ? wert(p.naechste[sid]) : text("–")])),
      },
      herleitung: [p.bank, p.bezeichnung].filter(Boolean).join(" · "),
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...BETRAEGE], (sid) => gr.liste.filter((p) => p.naechste).map((p) => p.naechste![sid as (typeof BETRAEGE)[number]]), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  if (g.plaene.length) {
    const gesamt = gesamtAus(abschnitte, [...BETRAEGE], (sid) => g.plaene.filter((p) => p.naechste).map((p) => p.naechste![sid as (typeof BETRAEGE)[number]]), t);
    const nG = String(abschnitte.length + 1);
    abschnitte.push({ id: "aG", nr: nG, titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
    const nK = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tx.kennzahlen,
      zeilen: [
        kennzahl(`${nK}.1`, tx.kPlaene, { w: String(g.plaene.length), typ: "zahl" }),
        kennzahl(`${nK}.2`, tx.kOhne, { w: String(g.ohne.length), typ: "zahl" }),
        kennzahl(`${nK}.3`, tx.kRate, refAuf(gesamt, "rate"), fuelle(ts.ausZeile, { nr: ts.gesamt.replace(/^= /, "") })),
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: tx.kPlaene, ref: `${nK}.1` },
      { bezeichnung: tx.kRate, ref: `${nK}.3` },
    ];
  }
  m.abschnitte = abschnitte;
  m.hinweise = [...(g.ohne.length ? [{ text: fuelle(tx.ohne, { liste: g.ohne.join(", ") }), luecke: true }] : []), { text: t.listen.planHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

/** Der gewählte Tilgungsplan: je Jahr die Raten mit Jahressumme und Restschuld zum Jahresende. */
export function exportTilgungsplan(g: { kredit: string; gesellschaft: string; version: number; gueltigAb: IsoDatum; zeilen: PlanRate[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.tilgungsplaene;
  const m = rahmen(t, f, kopf, { blatt: tx.planBlatt, titel: fuelle(tx.planTitel, { kredit: g.kredit, version: g.version }), wer: [g.gesellschaft, g.kredit], bezeichnung: tx.faellig });
  m.spalten = [
    { id: "rate", titel: tx.rate, typ: "betrag", stellen: 2, breite: 13 },
    { id: "zins", titel: tx.zins, typ: "betrag", stellen: 2, breite: 13 },
    { id: "tilgung", titel: tx.tilgung, typ: "betrag", stellen: 2, breite: 13 },
    { id: "restschuld", titel: tx.restschuld, typ: "betrag", stellen: 2, breite: 15 },
  ];
  const jahre = gruppiere(g.zeilen, (z) => z.faelligAm.slice(0, 4));
  const abschnitte: ExportAbschnitt[] = jahre.map((j, ji) => {
    const n = String(ji + 1);
    const detail: ExportZeile[] = j.liste.map((z, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: f.datum(z.faelligAm),
      werte: { rate: wert(z.rate), zins: wert(z.zins), tilgung: wert(z.tilgung), restschuld: wert(z.restschuld) },
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(tx.jahrSumme, { jahr: j.name }), detail, ["rate", "zins", "tilgung"], (sid) => j.liste.map((z) => z[sid as "rate" | "zins" | "tilgung"]), t);
    const letzte = detail.at(-1)!;
    zs.werte!.restschuld = wert(j.liste.at(-1)!.restschuld, { formel: { art: "ref", ref: `${letzte.nr}@restschuld` } });
    zs.herleitung += ` · ${fuelle(tx.restschuldEnde, { jahr: j.name })}: ${fuelle(ts.ausZeile, { nr: letzte.nr! })}`;
    return { id: `a${n}`, nr: n, titel: fuelle(tx.jahr, { jahr: j.name }), zeilen: [...detail, zs] };
  });
  if (g.zeilen.length) {
    const summeAlle = (sid: "zins" | "tilgung") => g.zeilen.reduce((s, z) => s.plus(z[sid]), NULL);
    const teileS = abschnitte.map((a) => `${a.nr}.S`);
    const nK = String(abschnitte.length + 1);
    const letzte = abschnitte.at(-1)!.zeilen.at(-1)!;
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tx.kennzahlen,
      zeilen: [
        kennzahl(`${nK}.1`, tx.kZins, { w: summeAlle("zins").toString(), typ: "betrag", stellen: 2, formel: { art: "summe", teile: teileS.map((x) => `${x}@zins`) } }, fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") })),
        kennzahl(`${nK}.2`, tx.kTilgung, { w: summeAlle("tilgung").toString(), typ: "betrag", stellen: 2, formel: { art: "summe", teile: teileS.map((x) => `${x}@tilgung`) } }, fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") })),
        kennzahl(`${nK}.3`, tx.kRestEnde, refAuf(letzte, "restschuld"), fuelle(ts.ausZeile, { nr: letzte.id! })),
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: tx.kZins, ref: `${nK}.1` },
      { bezeichnung: tx.kTilgung, ref: `${nK}.2` },
      { bezeichnung: tx.kRestEnde, ref: `${nK}.3` },
    ];
    m.diagramme = [{ titel: tx.diagramm, einheit: "€", art: "saeulen", x: jahre.map((j) => j.name), reihen: [{ name: tx.reihe, werte: jahre.map((j) => j.liste.at(-1)!.restschuld.toString()) }] }];
  }
  m.abschnitte = abschnitte;
  m.hinweise = [{ text: tx.nPlan }, { text: `${t.listen.gueltigAb} ${f.datum(g.gueltigAb)}` }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Sicherheiten
// ---------------------------------------------------------------------------

export type SicherheitenGrundlage = {
  haeuser: Array<{
    name: string;
    verkehrswert: { wert: Decimal; stichtag: IsoDatum } | null;
    /** wie belastungHaus: null, wenn ein Betrag fehlt */
    summe: Decimal | null;
    rechte: Array<{ art: string; rang: string | null; glaeubiger: string; betrag: Decimal | null; kredite: string; fundstelle: string | null; quelle: string; gesamtrecht: boolean }>;
  }>;
  verbuende: Array<{ kredite: string; mitKredit: boolean; restschuld: Decimal | null; grundpfandrechte: Decimal | null; frei: Decimal | null; luecken: string }>;
  weitere: Array<{ art: string; glaeubiger: string; sicherungsgeber: string; betrag: Decimal | null; kredite: string; quelle: string }>;
  aktiv: number;
  grundpfandGesamt: Decimal | null;
  frei: Decimal | null;
};

export function exportSicherheiten(g: SicherheitenGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.sicherheitenExport;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, bezeichnung: tx.bezeichnung });
  const spaltenHaus: ExportSpalte[] = [
    { id: "rang", titel: tx.rang, typ: "text", breite: 7 },
    { id: "glaeubiger", titel: tx.glaeubiger, typ: "text", breite: 22 },
    { id: "betrag", titel: tx.betrag, typ: "betrag", breite: 14 },
    { id: "kredite", titel: tx.kredite, typ: "text", breite: 26 },
    { id: "fundstelle", titel: tx.fundstelle, typ: "text", breite: 16 },
    { id: "quelle", titel: tx.quelle, typ: "text", breite: 20 },
  ];
  const abschnitte: ExportAbschnitt[] = g.haeuser.map((h, hi) => {
    const n = String(hi + 1);
    const detail: ExportZeile[] = h.rechte.map((r, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: r.art,
      werte: { rang: r.rang ? { w: r.rang } : text("–"), glaeubiger: { w: r.glaeubiger }, betrag: wert(r.betrag), kredite: r.kredite ? { w: r.kredite } : text("–"), fundstelle: r.fundstelle ? { w: r.fundstelle } : text("–"), quelle: { w: r.quelle } },
      herleitung: r.gesamtrecht ? tx.hGesamtrecht : undefined,
    }));
    const teile = detail.map((z) => z.nr!);
    const zs: ExportZeile = {
      id: `${n}.S`,
      art: "zwischensumme",
      bezeichnung: fuelle(tx.summeHaus, { name: h.name }),
      werte: { betrag: wert(h.summe, h.summe !== null ? { formel: { art: "summe", teile } } : {}) },
      herleitung: h.summe !== null ? fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }) : tx.hSummeUnbekannt,
    };
    const vw: ExportZeile = { id: `${n}.V`, art: "detail", bezeichnung: tx.verkehrswert, werte: { betrag: wert(h.verkehrswert?.wert ?? null) }, herleitung: h.verkehrswert ? `${t.allgemein.stand} ${f.datum(h.verkehrswert.stichtag)}` : undefined };
    const quote = h.summe !== null && h.verkehrswert && h.verkehrswert.wert.greaterThan(0) ? h.summe.dividedBy(h.verkehrswert.wert) : null;
    const belastung = kennzahl(`${n}.B`, tx.belastung, { w: quote?.toString() ?? null, typ: "prozent", ...(quote !== null ? { formel: { art: "quotient", zaehler: `${n}.S@betrag`, nenner: `${n}.V@betrag` } } : {}) }, fuelle(ts.quotient, { zaehler: `${n}.S`, nenner: `${n}.V` }));
    return { id: `a${n}`, nr: n, titel: h.name, spalten: spaltenHaus, bezeichnung: tx.bezeichnung, zeilen: [...detail, zs, vw, belastung] };
  });

  // Sicherungsverbünde
  const nV = String(abschnitte.length + 1);
  if (g.verbuende.length) {
    const detail: ExportZeile[] = g.verbuende.map((v, i) => ({
      nr: `${nV}.${i + 1}`,
      art: "detail",
      bezeichnung: v.kredite,
      werte: {
        restschuld: wert(v.restschuld),
        grundpfandrechte: wert(v.grundpfandrechte),
        frei: wert(v.frei, v.frei !== null && v.restschuld !== null && v.grundpfandrechte !== null ? { formel: { art: "differenz", von: "@grundpfandrechte", minus: ["@restschuld"] } } : {}),
      },
      herleitung: v.luecken || undefined,
    }));
    const mit = detail.filter((_, i) => g.verbuende[i].mitKredit).map((z) => z.nr!);
    detail.push({
      id: `${nV}.G`,
      art: "ergebnis",
      bezeichnung: tx.freiGesamt,
      werte: { frei: wert(g.frei, g.frei !== null && mit.length ? { formel: { art: "summe", teile: mit } } : {}) },
      herleitung: mit.length ? `${fuelle(ts.summeAbschnitte, { liste: mit.join(" + ") })}` : undefined,
    });
    abschnitte.push({
      id: "aV",
      nr: nV,
      titel: tx.verbuende,
      bezeichnung: tx.verbund,
      spalten: [
        { id: "restschuld", titel: tx.restschuld, typ: "betrag", breite: 14 },
        { id: "grundpfandrechte", titel: tx.grundpfandrechte, typ: "betrag", breite: 14 },
        { id: "frei", titel: tx.frei, typ: "betrag", breite: 14 },
      ],
      zeilen: detail,
    });
  }
  if (g.weitere.length) {
    const nW = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aW",
      nr: nW,
      titel: tx.weitere,
      bezeichnung: tx.bezeichnung,
      spalten: [
        { id: "glaeubiger", titel: tx.glaeubiger, typ: "text", breite: 22 },
        { id: "sicherungsgeber", titel: tx.sicherungsgeber, typ: "text", breite: 20 },
        { id: "betrag", titel: tx.betrag, typ: "betrag", breite: 14 },
        { id: "kredite", titel: tx.kredite, typ: "text", breite: 26 },
        { id: "quelle", titel: tx.quelle, typ: "text", breite: 20 },
      ],
      zeilen: g.weitere.map((w, i) => ({
        nr: `${nW}.${i + 1}`,
        art: "detail",
        bezeichnung: w.art,
        werte: { glaeubiger: { w: w.glaeubiger }, sicherungsgeber: { w: w.sicherungsgeber }, betrag: w.betrag === null ? text("–") : wert(w.betrag), kredite: w.kredite ? { w: w.kredite } : text("–"), quelle: { w: w.quelle } },
      })),
    });
  }
  const nK = String(abschnitte.length + 1);
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kAktiv, { w: String(g.aktiv), typ: "zahl" }),
      kennzahl(`${nK}.2`, tx.kGrundpfand, { w: g.grundpfandGesamt?.toString() ?? null, typ: "betrag" }, g.grundpfandGesamt === null ? tx.hSummeUnbekannt : tx.hGrundpfand),
      kennzahl(`${nK}.3`, tx.kFrei, { w: g.frei?.toString() ?? null, typ: "betrag", ...(g.frei !== null && g.verbuende.length ? { formel: { art: "ref", ref: `${nV}.G@frei` } } : {}) }),
    ],
  });
  m.aufEinenBlick = [
    { bezeichnung: tx.kAktiv, ref: `${nK}.1` },
    { bezeichnung: tx.kGrundpfand, ref: `${nK}.2` },
    { bezeichnung: tx.kFrei, ref: `${nK}.3` },
  ];
  m.abschnitte = abschnitte;
  m.hinweise = [{ text: tx.nGesamtrechte }, { text: t.sicherheiten.verbuendeHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
