/**
 * Seiten-Exporte Paket „Vermietung II“ (Priorität 2):
 * - `exportFristen` (/fristen): fällige Fristen und je Monat die kommenden Fristen, Mietrückstände über
 *   zwei Monatsmieten mit Summe, nicht berechenbare Fristen und die Anzahlen wie die Kacheln.
 * - `exportVersicherungen` (/versicherungen): je Gesellschaft die Policen mit Prämie der aktiven Policen
 *   (SUMMEWENNS), je Haus Pflichtdeckung, Deckungsquote und Prämie je m² als Formeln.
 * Werte wie auf der Seite; Summen und Quoten als Formeln, solange alle Teile bekannt sind.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { FRIST_GRUPPEN, type Frist, type FristArt, type FristLuecke } from "@/lib/fristen";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppiere, zwischensumme } from "./finanzierung";
import { kennzahl, refAuf } from "./kreditlisten";
import { datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);

// ---------------------------------------------------------------------------
// Fristen
// ---------------------------------------------------------------------------

export type FristenGrundlage = {
  stichtag: IsoDatum;
  zeitraum: string;
  filter: string[];
  /** fällig (Datum vor dem Stichtag) und je Monat („2026-12“), schon nach Wichtigkeit sortiert */
  faellig: Frist[];
  monate: ReadonlyArray<readonly [string, Frist[]]>;
  /** Anzahl je Art ab Stichtag (wie die Kacheln) */
  anzahl: Record<FristArt, number>;
  rueckstaende: Array<{ mieter: string; einheit: string; haus: string; stand: IsoDatum; betrag: Decimal; monatsmieten: string }>;
  luecken: FristLuecke[];
  monatsName: (monat: string) => string;
};

export function exportFristen(g: FristenGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.fristenExport;
  const tf = t.fristen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: [g.zeitraum, ...g.filter], bezeichnung: tx.objekt });
  m.spalten = [
    { id: "datum", titel: tx.datum, typ: "datum", breite: 11 },
    { id: "art", titel: tx.art, typ: "text", breite: 26 },
    { id: "unter", titel: tx.unter, typ: "text", breite: 34 },
  ];
  const zeilen = (n: string, liste: Frist[]): ExportZeile[] =>
    liste.map((x, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: x.titel,
      werte: { datum: datum(x.datum), art: { w: tf.arten[x.art] }, unter: { w: [x.unter, x.minderung ?? ""].filter(Boolean).join(" · ") } },
      herleitung: x.grundlage,
    }));
  const abschnitte: ExportAbschnitt[] = [];
  const neu = (titel: string, liste: Frist[]) => {
    const n = String(abschnitte.length + 1);
    abschnitte.push({ id: `a${n}`, nr: n, titel: `${titel} (${liste.length})`, zeilen: zeilen(n, liste) });
  };
  if (g.faellig.length) neu(tx.faellig, g.faellig);
  for (const [monat, liste] of g.monate) neu(g.monatsName(monat), liste);

  // Mietrückstände über zwei Monatsmieten
  let rueckstandZeile: ExportZeile | null = null;
  if (g.rueckstaende.length) {
    const n = String(abschnitte.length + 1);
    const spalten: ExportSpalte[] = [
      { id: "einheit", titel: tx.einheit, typ: "text", breite: 11 },
      { id: "haus", titel: tx.haus, typ: "text", breite: 26 },
      { id: "betrag", titel: tx.betrag, typ: "betrag", stellen: 2, breite: 34 },
      { id: "monatsmieten", titel: tx.monatsmieten, typ: "text", breite: 12 },
      { id: "stand", titel: tx.stand, typ: "datum", breite: 11 },
    ];
    const detail: ExportZeile[] = g.rueckstaende.map((r, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: r.mieter,
      werte: { einheit: { w: r.einheit }, haus: { w: r.haus }, betrag: wert(r.betrag), monatsmieten: { w: r.monatsmieten }, stand: datum(r.stand) },
    }));
    rueckstandZeile = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: tx.rueckstand }), detail, ["betrag"], () => g.rueckstaende.map((r) => r.betrag), t);
    abschnitte.push({ id: `a${n}`, nr: n, titel: tx.rueckstand, spalten, bezeichnung: tx.mieter, zeilen: [...detail, rueckstandZeile] });
  }

  // Nicht berechenbar (Datenlücken)
  if (g.luecken.length) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: `a${n}`,
      nr: n,
      titel: tx.luecken,
      spalten: [
        { id: "art", titel: tx.art, typ: "text", breite: 11 },
        { id: "unter", titel: tx.unter, typ: "text", breite: 26 },
        { id: "grund", titel: tx.grund, typ: "text", breite: 46 },
      ],
      zeilen: g.luecken.map((l, i) => ({ nr: `${n}.${i + 1}`, art: "detail", bezeichnung: l.titel, werte: { art: { w: tf.arten[l.art] }, unter: { w: l.unter }, grund: { w: l.grund } } })),
    });
  }

  // Kennzahlen wie die Kacheln
  const nK = String(abschnitte.length + 1);
  const kz: ExportZeile[] = [];
  for (const [gruppe, arten] of Object.entries(FRIST_GRUPPEN) as Array<[keyof typeof FRIST_GRUPPEN, readonly FristArt[]]>)
    for (const a of arten) kz.push(kennzahl(`${nK}.${kz.length + 1}`, fuelle(tx.kAnzahl, { art: tf.arten[a], gruppe: tf.gruppen[gruppe] }), { w: String(g.anzahl[a]), typ: "zahl" }, kz.length ? undefined : tx.hAnzahl));
  kz.push(kennzahl(`${nK}.${kz.length + 1}`, tx.kFaellig, { w: String(g.faellig.length), typ: "zahl" }));
  if (rueckstandZeile) kz.push(kennzahl(`${nK}.${kz.length + 1}`, tx.kRueckstand, { ...refAuf(rueckstandZeile, "betrag"), stellen: 2 }));
  kz.push(kennzahl(`${nK}.${kz.length + 1}`, tx.kLuecken, { w: String(g.luecken.length), typ: "zahl" }));
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  const ref = (bezeichnung: string) => kz.find((z) => z.bezeichnung === bezeichnung)?.nr;
  m.aufEinenBlick = [
    { bezeichnung: tx.kFaellig, ref: ref(tx.kFaellig) },
    ...(rueckstandZeile ? [{ bezeichnung: tx.kRueckstand, ref: ref(tx.kRueckstand) }] : []),
    { bezeichnung: tx.kLuecken, ref: ref(tx.kLuecken) },
  ];
  m.hinweise = [...(g.luecken.length ? [{ text: fuelle(tx.nLuecken, { anzahl: g.luecken.length }), luecke: true }] : []), { text: tf.faelligHinweis }, { text: `${tf.regeln}: ${tf.regelText}` }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Versicherungen
// ---------------------------------------------------------------------------

export type PoliceExportZeile = {
  gesellschaft: string;
  haus: string | null;
  art: string;
  policennummer: string | null;
  versicherer: string;
  summe: Decimal | null;
  praemie: Decimal | null;
  /** aktiv wie die Kachel: alles außer „sicher nicht aktiv“ (Ablauf unbekannt zählt als aktiv) */
  aktiv: boolean;
  aktivUnbekannt: boolean;
  ablauf: IsoDatum | null;
  ablaufText: string | null;
  kuendigung: { datum: IsoDatum } | { text: string } | null;
  status: string;
  sicherungsschein: string;
  quelle: string | null;
  bald: boolean;
  ohneNachfolger: boolean;
  ohneSchein: boolean;
};

export type HausVersicherungExport = {
  haus: string;
  gesellschaft: string;
  deckung: string;
  luecke: boolean;
  summe: Decimal | null;
  vergleich: Decimal | null;
  vergleichHerleitung: string;
  praemie: { summe: Decimal; bekannt: number; gesamt: number };
  flaeche: Decimal | null;
};

export function exportVersicherungen(g: { policen: PoliceExportZeile[]; haeuser: HausVersicherungExport[]; filter: string[] }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.versicherungenExport;
  const tv = t.versicherungen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.filter, bezeichnung: tx.police });
  m.spalten = [
    { id: "haus", titel: tx.haus, typ: "text", breite: 24 },
    { id: "versicherer", titel: tx.versicherer, typ: "text", breite: 18 },
    { id: "summe", titel: tx.summe, typ: "betrag", breite: 14 },
    { id: "praemie", titel: tx.praemie, typ: "betrag", stellen: 2, breite: 12 },
    { id: "aktiv", titel: tx.aktiv, typ: "text", breite: 6 },
    { id: "ablauf", titel: tx.ablauf, typ: "datum", breite: 11 },
    { id: "kuendigung", titel: tx.kuendigung, typ: "datum", breite: 12 },
    { id: "status", titel: tx.status, typ: "text", breite: 24 },
    { id: "sicherungsschein", titel: tx.sicherungsschein, typ: "text", breite: 18 },
  ];
  const gruppen = gruppiere(g.policen, (p) => p.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((p, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: p.policennummer ? `${p.art} (${p.policennummer})` : p.art,
      werte: {
        haus: { w: p.haus ?? tx.gesellschaftspolice },
        versicherer: { w: p.versicherer },
        summe: wert(p.summe),
        praemie: wert(p.praemie),
        aktiv: { w: p.aktiv ? tx.ja : tx.nein },
        ablauf: p.ablauf ? datum(p.ablauf) : { w: null },
        kuendigung: p.kuendigung === null ? { w: null } : "datum" in p.kuendigung ? datum(p.kuendigung.datum) : text(p.kuendigung.text),
        status: { w: p.status },
        sicherungsschein: { w: p.sicherungsschein },
      },
      herleitung: [p.quelle ?? "", p.ablaufText ?? ""].filter(Boolean).join(" · "),
    }));
    const aktiv = gr.liste.filter((p) => p.aktiv);
    const r = summe(
      aktiv.map((p) => p.praemie),
      NULL,
    );
    const bekannt = r.luecken < aktiv.length;
    const zs: ExportZeile = {
      id: `${n}.S`,
      art: "zwischensumme",
      bezeichnung: fuelle(tx.summePraemie, { name: gr.name }) + (r.luecken && bekannt ? ` ${ts.unvollstaendig}` : ""),
      werte: {
        praemie: !aktiv.length
          ? text("–")
          : wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summeWenn", von: detail[0].nr!, bis: detail.at(-1)!.nr!, spalte: "praemie", kriterien: [{ spalte: "aktiv", gleich: tx.ja }] } } : {}),
      },
      herleitung: tx.hPraemie,
    };
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  // Gesamt: Summe der Zwischensummen
  const aktive = g.policen.filter((p) => p.aktiv);
  const ohnePraemie = aktive.filter((p) => !p.praemie).length;
  const mitZahl = abschnitte.filter((a) => a.zeilen.at(-1)!.werte!.praemie.w !== null);
  const gesamt: ExportZeile = {
    id: "G",
    art: "ergebnis",
    bezeichnung: ts.gesamt + (ohnePraemie && mitZahl.length ? ` ${ts.unvollstaendig}` : ""),
    werte: {
      praemie: mitZahl.length
        ? wert(
            mitZahl.reduce((s, a) => s.plus(a.zeilen.at(-1)!.werte!.praemie.w!), NULL),
            { formel: { art: "summe", teile: mitZahl.map((a) => `${a.nr}.S`) } },
          )
        : aktive.length
          ? { w: null }
          : text("–"),
    },
    herleitung: fuelle(ts.summeAbschnitte, { liste: abschnitte.map((a) => `${a.nr}.S`).join(" + ") }),
  };
  if (abschnitte.length) abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });

  // Häuser: Pflichtdeckung, Deckungsquote, Prämie je m²
  if (g.haeuser.length) {
    const n = String(abschnitte.length + 1);
    const spalten: ExportSpalte[] = [
      { id: "gesellschaft", titel: t.versicherungen.spalten.gesellschaft, typ: "text", breite: 24 },
      { id: "deckung", titel: tx.deckung, typ: "text", breite: 18 },
      { id: "summe", titel: tx.summeGebaeude, typ: "betrag", breite: 14 },
      { id: "vergleich", titel: tx.vergleichswert, typ: "betrag", breite: 12 },
      { id: "quote", titel: tx.quote, typ: "prozent", stellen: 0, breite: 6 },
      { id: "praemie", titel: tx.praemieHaus, typ: "betrag", stellen: 2, breite: 11 },
      { id: "flaeche", titel: tx.flaeche, typ: "flaeche", breite: 12 },
      { id: "jeQm", titel: tx.jeQm, typ: "eurQm", breite: 24 },
    ];
    const zeilen: ExportZeile[] = g.haeuser.map((h, i) => {
      const quote = h.summe && h.vergleich && !h.vergleich.isZero() ? h.summe.dividedBy(h.vergleich) : null;
      const voll = h.praemie.gesamt > 0 && h.praemie.bekannt === h.praemie.gesamt;
      const jeQm = voll && h.flaeche && !h.flaeche.isZero() ? h.praemie.summe.dividedBy(h.flaeche) : null;
      const praemie: ExportWert = h.praemie.gesamt === 0 ? text("–") : h.praemie.bekannt === 0 ? { w: null } : wert(h.praemie.summe);
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: h.haus,
        werte: {
          gesellschaft: { w: h.gesellschaft },
          deckung: { w: h.deckung },
          summe: wert(h.summe),
          vergleich: wert(h.vergleich),
          quote: quote ? wert(quote, { formel: { art: "quotient", zaehler: "@summe", nenner: "@vergleich" } }) : { w: null },
          praemie,
          flaeche: wert(h.flaeche),
          jeQm: jeQm ? wert(jeQm, { formel: { art: "quotient", zaehler: "@praemie", nenner: "@flaeche" } }) : h.praemie.gesamt === 0 ? text("–") : { w: null },
        },
        herleitung: [h.vergleichHerleitung, h.praemie.gesamt > 0 && !voll ? fuelle(tx.teilsumme, { bekannt: h.praemie.bekannt, gesamt: h.praemie.gesamt }) : ""].filter(Boolean).join(" · "),
      };
    });
    abschnitte.push({ id: `a${n}`, nr: n, titel: tx.haeuser, spalten, bezeichnung: tx.haus, zeilen });
  }

  // Kennzahlen wie die Kacheln
  const nK = String(abschnitte.length + 1);
  const praemieKz: ExportWert = !aktive.length
    ? text("–")
    : gesamt.werte!.praemie.w !== null && gesamt.werte!.praemie.text == null
      ? { w: gesamt.werte!.praemie.w, typ: "betrag", stellen: 2, formel: { art: "ref", ref: "G@praemie" } }
      : { w: null, typ: "betrag" };
  const kPraemie = tx.kPraemie + (ohnePraemie ? ` ${ts.unvollstaendig}` : "");
  abschnitte.push({
    id: "aK",
    nr: nK,
    titel: tx.kennzahlen,
    zeilen: [
      kennzahl(`${nK}.1`, tx.kAktiv, { w: String(aktive.length), typ: "zahl" }, fuelle(tv.kacheln.policenUnter, { gesamt: g.policen.length })),
      kennzahl(`${nK}.2`, kPraemie, praemieKz, tv.formelPraemieSumme),
      kennzahl(`${nK}.3`, tx.kBald, { w: String(g.policen.filter((p) => p.bald).length), typ: "zahl" }),
      kennzahl(`${nK}.4`, tx.kOhneNachfolger, { w: String(g.policen.filter((p) => p.ohneNachfolger).length), typ: "zahl" }),
      kennzahl(`${nK}.5`, tx.kLuecken, { w: String(g.haeuser.filter((h) => h.luecke).length), typ: "zahl" }),
      kennzahl(`${nK}.6`, tx.kOhneSchein, { w: String(g.policen.filter((p) => p.ohneSchein && p.aktiv).length), typ: "zahl" }),
    ],
  });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = [
    { bezeichnung: tx.kAktiv, ref: `${nK}.1` },
    { bezeichnung: kPraemie, ref: `${nK}.2` },
    { bezeichnung: tx.kBald, ref: `${nK}.3` },
    { bezeichnung: tx.kLuecken, ref: `${nK}.5` },
  ];
  const aktivUnbekannt = g.policen.filter((p) => p.aktivUnbekannt).length;
  m.hinweise = [
    ...(ohnePraemie ? [{ text: fuelle(tx.nPraemie, { anzahl: ohnePraemie }), luecke: true }] : []),
    ...(aktivUnbekannt ? [{ text: fuelle(tx.nAktivUnbekannt, { anzahl: aktivUnbekannt }), luecke: true }] : []),
    { text: tv.formelQuote },
    { text: `${tx.jeQm.replace(/^= /, "")}: ${tv.formelJeQm}` },
    { text: tx.nAuflagen },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
