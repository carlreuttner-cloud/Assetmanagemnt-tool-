/**
 * Seiten-Exporte Paket „Finanzierung“ (Priorität 2, Art 1 Liste mit Endzahl):
 * - `exportSondertilgungen` (/sondertilgungen): je Gesellschaft die Kredite mit Recht, genutzt und offen.
 * - `exportZinsanpassungen` (/zinsanpassungen): variable Kredite mit Prognose zur nächsten Anpassung.
 * - `exportBeleihungsreserve` (/beleihungsreserve): je Gesellschaft die Häuser mit Reserve bei Ziel-LTV.
 * Werte wie auf der Seite (`sondertilgung`, `zinsanpassungPrognose`, `hausReserve`/`gruppenReserve`);
 * Rechenschritte als Formeln, solange alle Teile bekannt sind.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { gruppenReserve, type HausReserve } from "@/lib/beleihung";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { SondertilgungErgebnis, SondertilgungJahr } from "@/lib/sondertilgung";
import type { ZinsanpassungPrognose } from "@/lib/zinsanpassung";
import { anteil, datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);

/** Gruppen in der Reihenfolge des ersten Auftretens. */
export function gruppiere<T>(liste: T[], schluessel: (x: T) => string): Array<{ name: string; liste: T[] }> {
  const map = new Map<string, T[]>();
  for (const x of liste) map.set(schluessel(x), [...(map.get(schluessel(x)) ?? []), x]);
  return [...map].map(([name, l]) => ({ name, liste: l }));
}

/** Zwischensumme über die Zeilen eines Abschnitts (unbekannte Teile fehlen, Bezeichnung „unvollständig“). */
export function zwischensumme(id: string, bezeichnung: string, zeilen: ExportZeile[], spalten: string[], werte: (sid: string) => Array<Decimal | null>, t: Texte): ExportZeile {
  const ts = t.export.seiten;
  const teile = zeilen.map((z) => z.nr!);
  const z: ExportZeile = { id, art: "zwischensumme", bezeichnung, werte: {}, herleitung: fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }) };
  let luecken = 0;
  for (const sid of spalten) {
    const w = werte(sid);
    if (!w.length) {
      z.werte![sid] = text("–");
      continue;
    }
    const r = summe(w, NULL);
    const bekannt = r.luecken < w.length;
    luecken += bekannt ? r.luecken : 0;
    z.werte![sid] = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile } } : {});
  }
  if (luecken) z.bezeichnung += ` ${ts.unvollstaendig}`;
  return z;
}

// ---------------------------------------------------------------------------
// Sondertilgungen
// ---------------------------------------------------------------------------

export type SondertilgungZeile = { kredit: string; gesellschaft: string; bank: string | null; regel: string; erg: SondertilgungErgebnis; jahr: SondertilgungJahr | null };

export function exportSondertilgungen(zeilen: SondertilgungZeile[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.sondertilgungen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, wer: [tx.alle], bezeichnung: tx.kredit });
  m.spalten = [
    { id: "regel", titel: tx.recht, typ: "text", breite: 34 },
    { id: "von", titel: tx.von, typ: "datum", breite: 11 },
    { id: "bis", titel: tx.bis, typ: "datum", breite: 11 },
    { id: "erlaubt", titel: t.sondertilgung.spaltenListe.erlaubt, typ: "betrag", breite: 13 },
    { id: "genutzt", titel: tx.genutzt, typ: "betrag", breite: 12 },
    { id: "offen", titel: tx.offen, typ: "betrag", breite: 12 },
  ];
  const BETRAEGE = ["erlaubt", "genutzt", "offen"] as const;
  const zahl = (z: SondertilgungZeile, sid: (typeof BETRAEGE)[number]): Decimal | null => {
    if (!z.jahr) return null;
    return sid === "erlaubt" ? z.jahr.erlaubt.plus(z.jahr.uebertrag) : sid === "genutzt" ? z.jahr.genutzt : z.jahr.offen;
  };
  const gruppen = gruppiere(zeilen, (z) => z.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((g, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = g.liste.map((z, i) => {
      const j = z.jahr;
      const unbekannt = z.erg.art === "unbekannt";
      const leer = (): ExportWert => (unbekannt ? { w: null } : text("–"));
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: z.kredit,
        werte: {
          regel: { w: z.regel },
          von: j ? datum(j.von) : text("–"),
          bis: j ? datum(j.bis) : text("–"),
          erlaubt: j ? wert(zahl(z, "erlaubt")) : leer(),
          genutzt: j ? wert(j.genutzt) : leer(),
          offen: j ? wert(j.offen, { formel: { art: "positiv", von: "@erlaubt", minus: ["@genutzt"] } }) : leer(),
        },
        herleitung: [
          z.bank ?? "",
          j ? `${t.sondertilgung.spalten.erlaubt} ${f.betragGanz(j.erlaubt)} + ${t.sondertilgung.spalten.uebertrag} ${f.betragGanz(j.uebertrag)}` : "",
          j ? tx.hOffen : z.erg.art === "recht" ? tx.hKeinLaufendes : "",
          j?.ueberschritten.greaterThan(0) ? fuelle(tx.hUeberschritten, { betrag: f.betragGanz(j.ueberschritten) }) : "",
          !j && z.erg.art !== "recht" && z.erg.genutzt.greaterThan(0) ? `${tx.genutzt} ${f.betragGanz(z.erg.genutzt)}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
    const unbekannte = g.liste.filter((z) => z.erg.art === "unbekannt").length;
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: g.name }), detail, [...BETRAEGE], (sid) => g.liste.filter((z) => z.jahr || z.erg.art === "unbekannt").map((z) => zahl(z, sid as (typeof BETRAEGE)[number])), t);
    if (unbekannte && !zs.bezeichnung.endsWith(ts.unvollstaendig)) zs.bezeichnung += ` ${ts.unvollstaendig}`;
    return { id: `a${n}`, nr: n, titel: g.name, zeilen: [...detail, zs] };
  });
  const teileS = abschnitte.map((a) => `${a.nr}.S`);
  const laufend = zeilen.filter((z) => z.jahr);
  const unbekannt = zeilen.filter((z) => z.erg.art === "unbekannt").length;
  const gesamt: ExportZeile = { id: "G", art: "ergebnis", bezeichnung: ts.gesamt + (unbekannt ? ` ${ts.unvollstaendig}` : ""), werte: {}, herleitung: fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") }) };
  for (const sid of BETRAEGE) {
    const s = laufend.reduce((a, z) => a.plus(zahl(z, sid)!), NULL);
    gesamt.werte![sid] = wert(s, { formel: { art: "summe", teile: teileS } });
  }
  const nG = String(abschnitte.length + 1);
  const nK = String(abschnitte.length + 2);
  if (zeilen.length) {
    abschnitte.push({ id: "aG", nr: nG, titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tx.kennzahlen,
      zeilen: [
        { nr: `${nK}.1`, art: "kennzahl", bezeichnung: tx.kOffen, wert: { ...gesamt.werte!.offen, typ: "betrag", ...(gesamt.werte!.offen.w !== null ? { formel: { art: "ref", ref: "G@offen" } } : {}) } },
        { nr: `${nK}.2`, art: "kennzahl", bezeichnung: tx.kGenutzt, wert: { ...gesamt.werte!.genutzt, typ: "betrag", ...(gesamt.werte!.genutzt.w !== null ? { formel: { art: "ref", ref: "G@genutzt" } } : {}) } },
        { nr: `${nK}.3`, art: "kennzahl", bezeichnung: tx.kKredite, wert: { w: String(laufend.length), typ: "zahl" } },
        { nr: `${nK}.4`, art: "kennzahl", bezeichnung: tx.kUnbekannt, wert: { w: String(unbekannt), typ: "zahl" } },
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: tx.kOffen, ref: `${nK}.1` },
      { bezeichnung: tx.kGenutzt, ref: `${nK}.2` },
      { bezeichnung: tx.kKredite, ref: `${nK}.3` },
    ];
  }
  m.abschnitte = abschnitte;
  m.hinweise = [...(unbekannt ? [{ text: fuelle(tx.nUnbekannt, { anzahl: unbekannt }), luecke: true }] : []), { text: t.sondertilgung.quelle }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Zinsanpassungen
// ---------------------------------------------------------------------------

export type ZinsanpassungZeile = { kredit: string; gesellschaft: string; bank: string | null; p: ZinsanpassungPrognose };

export function exportZinsanpassungen(zeilen: ZinsanpassungZeile[], g: { stichtag: IsoDatum; grenze: IsoDatum; filter: string[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.zinsanpassungen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.kredit });
  m.spalten = [
    { id: "gesellschaft", titel: tx.gesellschaft, typ: "text", breite: 22 },
    { id: "naechste", titel: tx.naechste, typ: "datum", breite: 11 },
    { id: "referenz", titel: tx.referenz, typ: "zins", stellen: 3, breite: 9 },
    { id: "marge", titel: tx.marge, typ: "zins", breite: 8 },
    { id: "floor", titel: tx.floor, typ: "zins", breite: 8 },
    { id: "satzAktuell", titel: tx.satzAktuell, typ: "zins", stellen: 3, breite: 9 },
    { id: "satzNeu", titel: tx.satzNeu, typ: "zins", stellen: 3, breite: 9 },
    { id: "restschuld", titel: tx.restschuld, typ: "betrag", breite: 13 },
    { id: "zinsAktuell", titel: tx.zinsAktuell, typ: "betrag", stellen: 2, breite: 11 },
    { id: "zinsNeu", titel: tx.zinsNeu, typ: "betrag", stellen: 2, breite: 11 },
    { id: "dZins", titel: tx.dZins, typ: "betrag", stellen: 2, breite: 11 },
    { id: "raten", titel: tx.raten, typ: "zahl", breite: 7 },
    { id: "jahr", titel: tx.jahr, typ: "betrag", stellen: 2, breite: 12 },
    { id: "rateAktuell", titel: tx.rateAktuell, typ: "betrag", stellen: 2, breite: 11 },
    { id: "rateNeu", titel: tx.rateNeu, typ: "betrag", stellen: 2, breite: 11 },
    { id: "dRate", titel: tx.dRate, typ: "betrag", stellen: 2, breite: 11 },
  ];
  const detail: ExportZeile[] = zeilen.map(({ kredit, gesellschaft, bank, p }, i) => {
    const dZins = p.zinsAktuell !== null && p.zinsNeu !== null ? p.zinsNeu.minus(p.zinsAktuell) : null;
    return {
      nr: `1.${i + 1}`,
      art: "detail",
      bezeichnung: kredit,
      werte: {
        gesellschaft: { w: gesellschaft },
        naechste: datum(p.termin?.naechste ?? null),
        referenz: anteil(p.referenzHeute?.satz ?? null),
        marge: anteil(p.marge),
        floor: anteil(p.floor),
        satzAktuell: anteil(p.satzAktuell?.satz ?? null),
        satzNeu: anteil(p.satzNeu?.satz ?? null),
        restschuld: wert(p.restschuld?.betrag ?? null),
        zinsAktuell: wert(p.zinsAktuell),
        zinsNeu: wert(p.zinsNeu),
        dZins: wert(dZins, dZins !== null ? { formel: { art: "differenz", von: "@zinsNeu", minus: ["@zinsAktuell"] } } : {}),
        raten: wert(dezimal(p.zahlungenJeJahr)),
        jahr: wert(p.veraenderungZinsJahr, p.veraenderungZinsJahr !== null ? { formel: { art: "produkt", faktoren: ["@dZins", "@raten"] } } : {}),
        rateAktuell: wert(p.rateAktuell),
        rateNeu: wert(p.rateNeu),
        dRate: wert(p.veraenderungRate, p.veraenderungRate !== null ? { formel: { art: "differenz", von: "@rateNeu", minus: ["@rateAktuell"] } } : {}),
      },
      herleitung: [
        bank ?? "",
        p.restschuld ? `${t.allgemein.stand} ${f.datum(p.restschuld.stichtag)}` : "",
        tx.hZins,
        p.fehlt.length ? fuelle(tx.hFehlt, { liste: p.fehlt.map((x) => t.zinsanpassungen.fehlt[x]).join(", ") }) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });
  const mitJahr = zeilen.filter((z) => z.p.veraenderungZinsJahr !== null);
  const luecken = zeilen.length - mitJahr.length;
  const teile = detail.map((z) => z.nr!);
  const gesamtJahr = mitJahr.reduce((s, z) => s.plus(z.p.veraenderungZinsJahr!), NULL);
  const gesamt: ExportZeile | null = zeilen.length
    ? {
        id: "1.G",
        art: "ergebnis",
        bezeichnung: ts.gesamt + (luecken ? ` ${ts.unvollstaendig}` : ""),
        werte: { jahr: wert(mitJahr.length ? gesamtJahr : null, mitJahr.length ? { formel: { art: "summe", teile } } : {}) },
        herleitung: [fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }), luecken ? fuelle(ts.ohneUnbekannte, { anzahl: luecken }) : ""].filter(Boolean).join(" · "),
      }
    : null;
  const bald = zeilen.filter((z) => z.p.termin && z.p.termin.naechste <= g.grenze).length;
  const naechste = zeilen.map((z) => z.p.termin?.naechste).filter((x): x is IsoDatum => !!x).sort()[0] ?? null;
  m.abschnitte = [{ id: "a1", nr: "1", titel: tx.liste, zeilen: [...detail, ...(gesamt ? [gesamt] : [])] }];
  if (zeilen.length) {
    const jw = gesamt!.werte!.jahr.w;
    m.abschnitte.push({
      id: "a2",
      nr: "2",
      titel: tx.kennzahlen,
      zeilen: [
        { nr: "2.1", art: "kennzahl", bezeichnung: tx.kAnzahl, wert: { w: String(zeilen.length), typ: "zahl" } },
        { nr: "2.2", art: "kennzahl", bezeichnung: tx.kBald, wert: { w: String(bald), typ: "zahl" } },
        { nr: "2.3", art: "kennzahl", bezeichnung: tx.kNaechste, wert: { w: naechste, typ: "datum" } },
        { nr: "2.4", art: "kennzahl", bezeichnung: tx.kJahr, wert: { w: jw, typ: "betrag", ...(jw !== null ? { formel: { art: "ref", ref: "1.G@jahr" } } : {}) } },
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: tx.kAnzahl, ref: "2.1" },
      { bezeichnung: tx.kNaechste, ref: "2.3" },
      { bezeichnung: tx.kJahr, ref: "2.4" },
    ];
  }
  const referenz = zeilen.find((z) => z.p.referenzHeute)?.p.referenzHeute ?? null;
  m.hinweise = [
    ...(luecken ? [{ text: fuelle(tx.nLuecken, { anzahl: luecken }), luecke: true }] : []),
    { text: referenz ? fuelle(tx.nPrognose, { referenz: referenz.referenz, datum: f.datum(referenz.stichtag) }) : tx.nPrognoseOhne },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Beleihungsreserve
// ---------------------------------------------------------------------------

export type BeleihungGrundlage = {
  /** Ziel-LTV in % (z. B. 60) */
  ziel: Decimal;
  gruppen: Array<{ name: string; haeuser: Array<{ name: string; r: HausReserve; kredite: string }> }>;
};

export function exportBeleihungsreserve(g: BeleihungGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.beleihung;
  const zielText = f.prozent(g.ziel, g.ziel.isInteger() ? 0 : 1);
  const faktor = g.ziel.dividedBy(100);
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { ltv: zielText }), bezeichnung: tx.haus });
  m.spalten = [
    { id: "vollstaendig", titel: tx.vollstaendig, typ: "text", breite: 10 },
    { id: "verkehrswert", titel: tx.verkehrswert, typ: "betrag", breite: 14 },
    { id: "stand", titel: tx.stand, typ: "datum", breite: 11 },
    { id: "restschuld", titel: tx.restschuld, typ: "betrag", breite: 14 },
    { id: "ltv", titel: tx.ltv, typ: "prozent", breite: 9 },
    { id: "zielBetrag", titel: tx.zielBetrag, typ: "betrag", breite: 14 },
    { id: "reserve", titel: tx.reserve, typ: "betrag", breite: 13 },
    { id: "positiv", titel: tx.positiv, typ: "betrag", breite: 13 },
  ];
  const ja = (r: HausReserve) => r.luecken.length === 0;
  const SUMMIERT = ["verkehrswert", "restschuld", "zielBetrag", "positiv"] as const;
  /** Zeile mit Gruppenwerten: Summen (Formel je nach Art), LTV und Reserve als Formel */
  const gruppenZeile = (id: string, bezeichnung: string, art: "zwischensumme" | "ergebnis", gr: ReturnType<typeof gruppenReserve>, summenFormel: (sid: string) => ExportWert["formel"], herleitung: string): ExportZeile => {
    const leer = gr.bekannt === 0;
    const zielBetrag = leer ? null : gr.verkehrswert!.times(faktor);
    const w: Record<(typeof SUMMIERT)[number], Decimal | null> = { verkehrswert: gr.verkehrswert, restschuld: gr.restschuld, zielBetrag, positiv: gr.reservePositiv };
    const werte: Record<string, ExportWert> = {};
    for (const sid of SUMMIERT) werte[sid] = wert(w[sid], leer ? {} : { formel: summenFormel(sid) });
    werte.ltv = anteil(gr.ltvIst, gr.ltvIst !== null ? { formel: { art: "quotient", zaehler: "@restschuld", nenner: "@verkehrswert" } } : {});
    werte.reserve = wert(gr.reserve, gr.reserve !== null ? { formel: { art: "differenz", von: "@zielBetrag", minus: ["@restschuld"] } } : {});
    return {
      id,
      art,
      bezeichnung: bezeichnung + (gr.vollstaendig ? "" : ` ${ts.unvollstaendig}`),
      werte,
      herleitung: [herleitung, gr.vollstaendig ? "" : fuelle(tx.hTeilweise, { bekannt: gr.bekannt, gesamt: gr.anzahl })].filter(Boolean).join(" · "),
    };
  };

  const abschnitte: ExportAbschnitt[] = g.gruppen.map((gruppe, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gruppe.haeuser.map(({ name, r, kredite }, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: name,
      werte: {
        vollstaendig: { w: ja(r) ? tx.ja : tx.nein },
        verkehrswert: wert(r.verkehrswert?.wert ?? null),
        stand: datum(r.verkehrswert?.stichtag ?? null),
        restschuld: wert(r.restschuld),
        ltv: anteil(r.ltvIst, r.ltvIst !== null ? { formel: { art: "quotient", zaehler: "@restschuld", nenner: "@verkehrswert" } } : {}),
        zielBetrag: wert(r.zielBetrag, r.zielBetrag !== null ? { formel: { art: "produkt", faktoren: ["@verkehrswert", { zahl: faktor.toString() }] } } : {}),
        reserve: wert(r.reserve, r.reserve !== null ? { formel: { art: "differenz", von: "@zielBetrag", minus: ["@restschuld"] } } : {}),
        positiv: wert(r.reserve === null ? null : r.reserve.isNegative() ? NULL : r.reserve, r.reserve !== null ? { formel: { art: "positiv", von: "@reserve", minus: [] } } : {}),
      },
      herleitung: [kredite, ...r.luecken.map((l) => t.beleihung.luecken[l as keyof typeof t.beleihung.luecken] ?? l), r.nichtAusgezahlt ? t.beleihung.nichtAusgezahlt : ""].filter(Boolean).join(" · "),
    }));
    const gr = gruppenReserve(gruppe.haeuser.map((h) => h.r), g.ziel);
    const von = detail[0].nr!;
    const bis = detail.at(-1)!.nr!;
    const zs = gruppenZeile(`${n}.S`, fuelle(tx.summe, { name: gruppe.name }), "zwischensumme", gr, (sid) => ({ art: "summeWenn", von, bis, spalte: sid, kriterien: [{ spalte: "vollstaendig", gleich: tx.ja }] }), tx.hSumme);
    return { id: `a${n}`, nr: n, titel: gruppe.name, zeilen: [...detail, zs] };
  });
  const alle = g.gruppen.flatMap((x) => x.haeuser.map((h) => h.r));
  if (alle.length) {
    const portfolio = gruppenReserve(alle, g.ziel);
    const teileS = abschnitte.map((a) => `${a.nr}.S`);
    const nG = String(abschnitte.length + 1);
    const gesamt = gruppenZeile("G", tx.gesamt, "ergebnis", portfolio, () => ({ art: "summe", teile: teileS }), fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") }));
    abschnitte.push({ id: "aG", nr: nG, titel: t.beleihung.portfolio, zeilen: [gesamt] });
    const nK = String(abschnitte.length + 1);
    const ref = (sid: string, typ: "betrag" | "prozent"): ExportWert => {
      const w = gesamt.werte![sid];
      return { ...w, typ, ...(w.w !== null ? { formel: { art: "ref", ref: `G@${sid}` } } : { formel: undefined }) };
    };
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tx.kennzahlen,
      zeilen: [
        { nr: `${nK}.1`, art: "kennzahl", bezeichnung: tx.kReserve, wert: ref("reserve", "betrag") },
        { nr: `${nK}.2`, art: "kennzahl", bezeichnung: tx.kPositiv, wert: ref("positiv", "betrag") },
        { nr: `${nK}.3`, art: "kennzahl", bezeichnung: tx.kLtv, wert: ref("ltv", "prozent") },
        { nr: `${nK}.4`, art: "kennzahl", bezeichnung: tx.kVollstaendig, wert: { w: null, text: fuelle(t.beleihung.vollstaendigWert, { bekannt: portfolio.bekannt, gesamt: portfolio.anzahl }) } },
      ],
    });
    m.aufEinenBlick = [
      { bezeichnung: tx.kReserve, ref: `${nK}.1`, zusatz: fuelle(t.beleihung.reserveUnter, { ltv: zielText }) },
      { bezeichnung: tx.kPositiv, ref: `${nK}.2` },
      { bezeichnung: tx.kLtv, ref: `${nK}.3` },
    ];
    m.hinweise = portfolio.vollstaendig ? [] : [{ text: fuelle(tx.nLuecken, { anzahl: portfolio.anzahl - portfolio.bekannt }), luecke: true }];
  }
  m.abschnitte = abschnitte;
  m.hinweise.push({ text: tx.nHinweis });
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
