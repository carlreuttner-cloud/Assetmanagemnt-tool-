/**
 * Seiten-Exporte der Kreditübersicht (/kredite): „Übersicht“ (Art 1, Bestandsliste je Gesellschaft mit
 * Kennzahlen) und „Entwicklung“ (Art 3, Zeitreihe je Kalenderjahr mit Diagramm).
 *
 * Alle Werte kommen aus denselben Funktionen wie die Seite (restschuldNachweis, zinssatz, zinsbindung,
 * kapitaldienstJahr, saldenJahresvergleich, gruppenKennzahlen); Summen und Kennzahlen sind Formeln.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { plusMonate, type IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppenKennzahlen, vollstaendig, type HausDaten } from "@/lib/kennzahlen";
import {
  kapitaldienstJahr,
  planRestschuld,
  referenzzinsAm,
  restschuldNachweis,
  saldenJahresvergleich,
  zinsbindung,
  zinssatz,
  type KreditDaten,
  type ReferenzWert,
} from "@/lib/kredit";
import { anteil, datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);

/** Ein Kredit, wie ihn die Seite listet (Stammdaten aus der Liste, Rechendaten aus der Rechengrundlage). */
export type KreditListenEintrag = {
  id: string;
  bezeichnung: string;
  bank: string | null;
  kreditnummer: string | null;
  zinsArt: "FEST" | "VARIABEL";
  ursprungsbetrag: Decimal;
  gesellschaft: { id: string; name: string };
  daten: KreditDaten | undefined;
};

export type KrediteGrundlage = {
  kredite: KreditListenEintrag[];
  haeuser: HausDaten[];
  referenzwerte: ReferenzWert[];
  stichtag: IsoDatum;
  /** Filter in Worten („Gesellschaft X“, „Festzins“) */
  filter: string[];
};

/** Kredite nach Gesellschaft gruppieren (Reihenfolge der Liste bleibt). */
function nachGesellschaft(kredite: KreditListenEintrag[]) {
  const gruppen = new Map<string, { name: string; kredite: KreditListenEintrag[] }>();
  for (const k of kredite) {
    const g = gruppen.get(k.gesellschaft.id) ?? { name: k.gesellschaft.name, kredite: [] };
    g.kredite.push(k);
    gruppen.set(k.gesellschaft.id, g);
  }
  return [...gruppen.values()];
}

const kurzListe = (nrn: string[], max = 12) => (nrn.length > max ? `${nrn.slice(0, max).join(", ")} …` : nrn.join(", "));

/** Kreditübersicht: je Gesellschaft ein Abschnitt, Gesamtzeile, Kennzahlen Finanzierung. */
export function exportKredite(g: KrediteGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tk = ts.kredite;
  const th = t.herleitung;
  const { stichtag, referenzwerte } = g;
  const m = rahmen(t, f, kopf, { blatt: tk.blatt, titel: tk.titel, wer: g.filter.length ? g.filter : [tk.alleGesellschaften], filter: g.filter, bezeichnung: tk.kredit });
  const sp = tk.spalten;
  m.spalten = [
    { id: "bank", titel: sp.bank, typ: "text", breite: 30 },
    { id: "zinsart", titel: sp.zinsart, typ: "text", breite: 11 },
    { id: "zins", titel: sp.zins, typ: "zins", stellen: 3, breite: 10 },
    { id: "bindung", titel: sp.bindung, typ: "datum", breite: 12 },
    { id: "ursprung", titel: sp.ursprung, typ: "betrag" },
    { id: "rest", titel: sp.rest, typ: "betrag" },
    { id: "saldoVom", titel: sp.saldoVom, typ: "datum", breite: 11 },
    { id: "zinsen", titel: sp.zinsen, typ: "betrag", breite: 12 },
    { id: "tilgung", titel: sp.tilgung, typ: "betrag", breite: 12 },
    { id: "kd", titel: sp.kd, typ: "betrag" },
  ];
  const summenSpalten = ["ursprung", "rest", "zinsen", "tilgung", "kd"] as const;

  const ohneBeleg: string[] = [];
  const kdUnbekannt: string[] = [];
  const kdSchaetzung: string[] = [];
  const saldoAlt: string[] = [];
  const bindungBald: string[] = [];
  const bindungBaldRest: Array<Decimal | null> = [];
  const detailNrn: string[] = [];
  const zinsGewicht: Array<{ satz: Decimal | null; rest: Decimal | null }> = [];
  const grenze24 = plusMonate(stichtag, 24);

  const gruppen = nachGesellschaft(g.kredite);
  const abschnitte: ExportAbschnitt[] = [];
  const summenIds: string[] = [];
  const summenWerte = new Map<string, Decimal>();
  const gruppenLuecken = new Map<string, number>();

  gruppen.forEach((gr, gi) => {
    const nr = String(gi + 1);
    const zeilen: ExportZeile[] = [];
    const spaltenWerte: Record<(typeof summenSpalten)[number], Array<Decimal | null>> = { ursprung: [], rest: [], zinsen: [], tilgung: [], kd: [] };
    gr.kredite.forEach((k, ki) => {
      const znr = `${nr}.${ki + 1}`;
      detailNrn.push(znr);
      const d = k.daten;
      const nachweis = d ? restschuldNachweis(d, stichtag) : null;
      const satz = d ? zinssatz(d, referenzwerte, stichtag) : null;
      const zb = d ? zinsbindung(d, stichtag) : { bis: null, stufe: "keine" as const, monate: null };
      const kd = d ? kapitaldienstJahr(d, referenzwerte, stichtag) : null;
      const rest = nachweis?.betrag ?? null;
      if (!nachweis) ohneBeleg.push(znr);
      if (!kd) kdUnbekannt.push(znr);
      else if (kd.quelle === "schaetzung") kdSchaetzung.push(znr);
      if (nachweis && nachweis.herkunft !== "nichtAusgezahlt" && nachweis.stichtag < plusMonate(stichtag, -6)) saldoAlt.push(znr);
      if (zb.bis && zb.bis <= grenze24) {
        bindungBald.push(znr);
        bindungBaldRest.push(rest);
      }
      zinsGewicht.push({ satz: satz === null ? null : satz.dividedBy(100), rest });
      spaltenWerte.ursprung.push(k.ursprungsbetrag);
      spaltenWerte.rest.push(rest);
      spaltenWerte.zinsen.push(kd?.zins ?? null);
      spaltenWerte.tilgung.push(kd?.tilgung ?? null);
      spaltenWerte.kd.push(kd?.summe ?? null);

      const ref = d && k.zinsArt === "VARIABEL" && d.referenzzins ? referenzzinsAm(referenzwerte, d.referenzzins, stichtag) : null;
      const herleitung = [
        k.kreditnummer ?? "",
        !nachweis
          ? fuelle(ts.unbekanntWeil, { grund: th.restschuldUnbekannt })
          : nachweis.herkunft === "nichtAusgezahlt"
            ? th.restschuldNichtAusgezahlt
            : `${nachweis.herkunft === "saldo" ? t.saldoQuellen[nachweis.quelle ?? "SONSTIGE"] : t.kredite.saldoHerkunftBuchung} ${f.datum(nachweis.stichtag)}${nachweis.quelleText ? ` (${nachweis.quelleText})` : ""}`,
        ref && d ? fuelle(th.zinssatzVariabel, { referenz: ref.referenz, datum: f.datum(ref.stichtag), satz: f.prozent(ref.satz, 3), marge: f.prozent(d.marge, 3) }) : "",
        !kd
          ? fuelle(ts.unbekanntWeil, { grund: th.kapitaldienstUnbekannt })
          : kd.quelle === "buchungen"
            ? fuelle(th.kapitaldienstBuchungen, { von: f.datum(kd.von ?? null), bis: f.datum(kd.bis ?? null) })
            : fuelle(th.kapitaldienstSchaetzung, { saldo: f.betrag(kd.saldo ?? null), satz: f.prozent(kd.zinssatz ?? null, 3) }),
      ]
        .filter(Boolean)
        .join(" · ");

      zeilen.push({
        nr: znr,
        art: "detail",
        bezeichnung: k.bezeichnung,
        werte: {
          bank: { w: k.bank ?? null, ...(k.bank ? {} : { text: tk.keine }) },
          zinsart: { w: t.zinsArten[k.zinsArt] },
          zins: wert(satz === null ? null : satz.dividedBy(100)),
          bindung: zb.bis ? datum(zb.bis) : text(k.zinsArt === "VARIABEL" ? tk.variabel : tk.keine),
          ursprung: wert(k.ursprungsbetrag),
          rest: nachweis?.herkunft === "nichtAusgezahlt" ? wert(NULL) : wert(rest),
          saldoVom: nachweis ? (nachweis.herkunft === "nichtAusgezahlt" ? text(tk.nichtAusgezahlt) : datum(nachweis.stichtag)) : text(tk.keine),
          zinsen: wert(kd?.zins ?? null),
          tilgung: wert(kd?.tilgung ?? null),
          kd: wert(kd?.summe ?? null, kd ? { formel: { art: "summe", teile: ["@zinsen", "@tilgung"] } } : {}),
        },
        herleitung,
      });
    });

    // Zwischensumme je Gesellschaft (SUMME der Kreditzeilen; unbekannte fehlen und machen sie „unvollständig“)
    const id = `${nr}.S`;
    const teile = gr.kredite.map((_, ki) => `${nr}.${ki + 1}`);
    let luecken = 0;
    const werte = Object.fromEntries(
      summenSpalten.map((s) => {
        const r = summe(spaltenWerte[s], NULL);
        if (s === "rest" || s === "kd") luecken += r.luecken;
        summenWerte.set(`${id}@${s}`, r.wert);
        return [s, wert(r.wert, { formel: { art: "summe", teile } as Formel })];
      }),
    );
    gruppenLuecken.set(id, luecken);
    summenIds.push(id);
    zeilen.push({
      id,
      art: "zwischensumme",
      bezeichnung: `${fuelle(ts.summe, { name: gr.name })}${luecken ? ` ${ts.unvollstaendig}` : ""}`,
      werte,
      herleitung: [fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }), luecken ? fuelle(ts.ohneUnbekannte, { anzahl: luecken }) : ""].filter(Boolean).join(" · "),
    });
    abschnitte.push({ id: `g${nr}`, nr, titel: gr.name, zeilen });
  });

  // Gesamtzeile über alle Gesellschaften (an den letzten Gesellschafts-Abschnitt angehängt)
  const gesamtLuecken = [...gruppenLuecken.values()].reduce((a, b) => a + b, 0);
  const gesamt = Object.fromEntries(
    summenSpalten.map((s) => {
      const w = summenIds.reduce((acc, id) => acc.plus(summenWerte.get(`${id}@${s}`)!), NULL);
      return [s, wert(w, { formel: { art: "summe", teile: summenIds } as Formel })];
    }),
  );
  if (abschnitte.length) {
    abschnitte.at(-1)!.zeilen.push({
      id: "G",
      art: "ergebnis",
      bezeichnung: `${ts.gesamt}${gesamtLuecken ? ` ${ts.unvollstaendig}` : ""}`,
      werte: gesamt,
      herleitung: [fuelle(ts.summeAbschnitte, { liste: summenIds.map((x) => x.replace(".S", "")).join(" + ") }), gesamtLuecken ? fuelle(ts.ohneUnbekannte, { anzahl: gesamtLuecken }) : ""].filter(Boolean).join(" · "),
    });
  }

  // ---- Kennzahlen: wie die App (gruppenKennzahlen) über die Häuser, die die gelisteten Kredite belasten ----
  const kn = String(abschnitte.length + 1);
  const kreditDaten = g.kredite.flatMap((k) => (k.daten ? [k.daten] : []));
  const belastet = new Set(kreditDaten.flatMap((k) => k.haeuser.map((h) => h.hausId)));
  const haeuser = g.haeuser.filter((h) => belastet.has(h.id));
  const kz = gruppenKennzahlen(haeuser, kreditDaten, referenzwerte, stichtag);
  const n = (i: number) => `${kn}.${i}`;
  const restBekannt = ohneBeleg.length === 0;
  const vwL = kz.luecken.verkehrswert;
  const mieteL = kz.luecken.miete;
  const kdBekannt = kdUnbekannt.length === 0;
  const gewichtet = zinsGewicht.filter((z) => z.satz !== null && z.rest !== null);
  const gewichtSumme = gewichtet.reduce((s, z) => s.plus(z.rest!), NULL);
  const zinsSchnitt = gewichtSumme.isZero() ? null : gewichtet.reduce((s, z) => s.plus(z.satz!.times(z.rest!)), NULL).dividedBy(gewichtSumme);
  const bald = summe(bindungBaldRest, NULL);

  const kennzahlen: ExportZeile[] = [
    {
      nr: n(1),
      art: "kennzahl",
      bezeichnung: `${tk.restschuldGesamt}${restBekannt ? "" : ` ${ts.unvollstaendig}`}`,
      wert: wert(kz.restschuld, { typ: "betrag", formel: { art: "ref", ref: "G@rest" } }),
      herleitung: [fuelle(ts.ausZeile, { nr: ts.gesamt.replace("= ", "") }), restBekannt ? "" : fuelle(tk.hRestLuecke, { anzahl: ohneBeleg.length })].filter(Boolean).join(" · "),
    },
    {
      nr: n(2),
      art: "kennzahl",
      bezeichnung: `${tk.verkehrswert}${vollstaendig(vwL) ? "" : ` ${ts.unvollstaendig}`}`,
      wert: wert(vwL.bekannt === 0 && vwL.fehlend > 0 ? null : kz.verkehrswert, { typ: "betrag" }),
      herleitung: [fuelle(tk.hVerkehrswert, { anzahl: haeuser.length }), vollstaendig(vwL) ? "" : fuelle(tk.hVerkehrswertLuecke, { fehlend: vwL.fehlend, anzahl: haeuser.length })].filter(Boolean).join(" · "),
    },
    {
      nr: n(3),
      art: "kennzahl",
      berechnet: true,
      bezeichnung: tk.ltv,
      wert: anteil(kz.ltv, { typ: "prozent", ...(kz.ltv !== null ? { formel: { art: "quotient", zaehler: n(1), nenner: n(2) } } : {}) }),
      herleitung: kz.ltv !== null ? fuelle(ts.quotient, { zaehler: n(1), nenner: n(2) }) : fuelle(ts.unbekanntWeil, { grund: [restBekannt ? "" : fuelle(tk.hRestLuecke, { anzahl: ohneBeleg.length }), vollstaendig(vwL) ? "" : fuelle(tk.hVerkehrswertLuecke, { fehlend: vwL.fehlend, anzahl: haeuser.length })].filter(Boolean).join(", ") }),
    },
    {
      nr: n(4),
      art: "kennzahl",
      bezeichnung: `${tk.jnkm}${vollstaendig(mieteL) ? "" : ` ${ts.unvollstaendig}`}`,
      wert: wert(mieteL.bekannt === 0 && mieteL.fehlend > 0 ? null : kz.istJahr, { typ: "betrag" }),
      herleitung: [fuelle(tk.hJnkm, { anzahl: haeuser.length }), vollstaendig(mieteL) ? "" : fuelle(tk.hMieteLuecke, { fehlend: mieteL.fehlend })].filter(Boolean).join(" · "),
    },
    {
      nr: n(5),
      art: "kennzahl",
      bezeichnung: `${tk.kapitaldienst}${kdBekannt ? "" : ` ${ts.unvollstaendig}`}`,
      wert: wert(kz.kapitaldienstJahr, { typ: "betrag", formel: { art: "ref", ref: "G@kd" } }),
      herleitung: [fuelle(ts.ausZeile, { nr: ts.gesamt.replace("= ", "") }), kdBekannt ? "" : fuelle(tk.hKdLuecke, { anzahl: kdUnbekannt.length })].filter(Boolean).join(" · "),
    },
    {
      nr: n(6),
      art: "kennzahl",
      berechnet: true,
      bezeichnung: tk.dscr,
      wert: wert(kz.dscr, { typ: "faktor", ...(kz.dscr !== null ? { formel: { art: "quotient", zaehler: n(4), nenner: n(5) } } : {}) }),
      herleitung: kz.dscr !== null ? fuelle(ts.quotient, { zaehler: n(4), nenner: n(5) }) : fuelle(ts.unbekanntWeil, { grund: [kdBekannt ? "" : fuelle(tk.hKdLuecke, { anzahl: kdUnbekannt.length }), vollstaendig(mieteL) ? "" : fuelle(tk.hMieteLuecke, { fehlend: mieteL.fehlend })].filter(Boolean).join(", ") }),
    },
    {
      nr: n(7),
      art: "kennzahl",
      berechnet: true,
      bezeichnung: tk.zinsGewichtet,
      wert: wert(zinsSchnitt, { typ: "zins", stellen: 3, ...(zinsSchnitt !== null ? { formel: { art: "gewichtet", werte: detailNrn.map((x) => `${x}@zins`), gewichte: detailNrn.map((x) => `${x}@rest`) } } : {}) }),
      herleitung: tk.hGewichtet,
    },
    {
      nr: n(8),
      art: "kennzahl",
      bezeichnung: `${tk.bindung24}${bald.luecken ? ` ${ts.unvollstaendig}` : ""}`,
      wert: wert(bald.wert, { typ: "betrag", ...(bindungBald.length ? { formel: { art: "summe", teile: bindungBald.map((x) => `${x}@rest`) } } : {}) }),
      herleitung: bindungBald.length ? fuelle(tk.hBindung, { datum: f.datum(grenze24), liste: kurzListe(bindungBald) }) : fuelle(tk.hBindungKeine, { datum: f.datum(grenze24) }),
    },
  ];
  const anteilBald = restBekannt && bald.luecken === 0 && !kz.restschuld.isZero() ? bald.wert.dividedBy(kz.restschuld) : null;
  kennzahlen.push({
    nr: n(9),
    art: "kennzahl",
    berechnet: true,
    bezeichnung: tk.bindungAnteil,
    wert: wert(anteilBald, { typ: "prozent", ...(anteilBald !== null ? { formel: { art: "quotient", zaehler: n(8), nenner: n(1) } } : {}) }),
    herleitung: anteilBald !== null ? fuelle(ts.quotient, { zaehler: n(8), nenner: n(1) }) : fuelle(ts.unbekanntWeil, { grund: fuelle(tk.hRestLuecke, { anzahl: ohneBeleg.length + bald.luecken }) }),
  });
  if (g.kredite.length) abschnitte.push({ id: "kennzahlen", nr: kn, titel: tk.kennzahlen, zeilen: kennzahlen });

  m.abschnitte = abschnitte;
  m.aufEinenBlick = g.kredite.length
    ? [
        { bezeichnung: tk.blickRest, ref: n(1), zusatz: ohneBeleg.length ? fuelle(tk.blickOhneBeleg, { anzahl: ohneBeleg.length }) : tk.blickAlleBelegt },
        { bezeichnung: tk.blickLtv, ref: n(3), zusatz: tk.blickLtvZusatz },
        { bezeichnung: tk.blickDscr, ref: n(6), zusatz: tk.blickDscrZusatz },
        { bezeichnung: tk.blickZins, ref: n(7), zusatz: tk.blickZinsZusatz },
      ]
    : [];
  m.hinweise = [
    ...(ohneBeleg.length ? [{ text: fuelle(tk.nOhneBeleg, { liste: kurzListe(ohneBeleg) }), luecke: true }] : []),
    ...(kdUnbekannt.length ? [{ text: fuelle(tk.nKdUnbekannt, { liste: kurzListe(kdUnbekannt) }), luecke: true }] : []),
    ...(kdSchaetzung.length ? [{ text: fuelle(tk.nKdSchaetzung, { liste: kurzListe(kdSchaetzung) }) }] : []),
    ...(saldoAlt.length ? [{ text: fuelle(tk.nSaldoAlt, { liste: kurzListe(saldoAlt) }) }] : []),
    { text: tk.nGrundlage },
  ];
  m.quellen = [tk.quellen];
  return mitAbkuerzungen(m, t);
}

/** Werte eines Kredits in einem Kalenderjahr (Jahresende bzw. Stichtag im laufenden Jahr). */
function jahresWerte(d: KreditDaten, jahr: number, stichtag: IsoDatum, referenzwerte: ReferenzWert[], salden: ReturnType<typeof saldenJahresvergleich>) {
  const ende = `${jahr}-12-31` > stichtag ? stichtag : `${jahr}-12-31`;
  const vorAuszahlung = !!d.auszahlungsdatum && d.auszahlungsdatum > ende;
  const sj = salden.jahre.find((j) => j.jahr === jahr);
  const belegt = vorAuszahlung ? NULL : sj && sj.saldo.status === "BELEGT" && sj.saldo.stichtag <= stichtag ? sj.saldo.betrag : null;
  const imJahr = d.buchungen.filter((b) => b.datum.startsWith(String(jahr)) && b.datum <= stichtag);
  const zinsB = imJahr.filter((b) => b.art === "ZINS");
  const tilgB = imJahr.filter((b) => b.art === "TILGUNG");
  const satz = vorAuszahlung ? null : zinssatz(d, referenzwerte, ende);
  return {
    vorAuszahlung,
    belegt,
    entwurf: sj && sj.saldo.status === "ENTWURF" ? sj.saldo : null,
    plan: vorAuszahlung ? NULL : planRestschuld(d, ende),
    // Jahr ohne Buchung: unbekannt (nie 0), außer der Kredit war noch nicht ausgezahlt
    zinsen: vorAuszahlung ? NULL : zinsB.length ? zinsB.reduce((s, b) => s.plus(b.betrag), NULL) : null,
    tilgung: vorAuszahlung ? NULL : tilgB.length ? tilgB.reduce((s, b) => s.plus(b.betrag), NULL) : imJahr.length && d.tilgungsart === "ENDFAELLIG" ? NULL : null,
    satz: satz === null ? null : satz.dividedBy(100),
  };
}

/** Höchstens so viele Jahre (die letzten bis zum Stichtag). */
const MAX_JAHRE = 8;

/** Kreditentwicklung: Restschuld belegt und Plan, Tilgung, Zinsen, Zinssatz je Kalenderjahr. */
export function exportKreditEntwicklung(g: KrediteGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const te = ts.kreditEntwicklung;
  const { stichtag, referenzwerte } = g;
  const m = rahmen(t, f, kopf, { blatt: te.blatt, titel: te.titel, wer: g.filter.length ? g.filter : [ts.kredite.alleGesellschaften], filter: g.filter, bezeichnung: ts.kredite.kredit });
  const kredite = g.kredite.filter((k) => k.daten);
  const salden = new Map(kredite.map((k) => [k.id, saldenJahresvergleich(k.daten!)]));

  // Jahre: vom ersten Jahr mit einem Saldo (sonst erste Buchung oder Auszahlung) bis zum Jahr des Stichtags,
  // höchstens 8; so beginnt die Reihe dort, wo es Belege gibt
  const bisJahr = Number(stichtag.slice(0, 4));
  const erstesJahr = (daten: string[]) => daten.filter((x) => x <= stichtag).reduce((min, x) => Math.min(min, Number(x.slice(0, 4))), bisJahr);
  const saldoTage = kredite.flatMap((k) => salden.get(k.id)?.jahre.map((j) => j.saldo.stichtag) ?? []);
  let vonJahr = saldoTage.length
    ? erstesJahr(saldoTage)
    : erstesJahr(kredite.flatMap((k) => [k.daten!.auszahlungsdatum, ...k.daten!.buchungen.map((b) => b.datum)].filter((x): x is string => !!x)));
  vonJahr = Math.max(vonJahr, bisJahr - MAX_JAHRE + 1);
  const jahre = Array.from({ length: bisJahr - vonJahr + 1 }, (_, i) => vonJahr + i);
  const sid = (j: number) => `j${j}`;
  m.spalten = [
    ...jahre.map((j) => ({ id: sid(j), titel: String(j), typ: "betrag" as const, breite: 13 })),
    { id: "delta", titel: te.aenderung, typ: "betrag" as const, breite: 13 },
    { id: "deltaP", titel: te.aenderungProzent, typ: "prozent" as const, breite: 9 },
  ];

  const werte = new Map(kredite.map((k) => [k.id, new Map(jahre.map((j) => [j, jahresWerte(k.daten!, j, stichtag, referenzwerte, salden.get(k.id)!)]))]));
  const erster = sid(jahre[0]);
  const letzter = sid(jahre.at(-1)!);
  type Art = "belegt" | "plan" | "tilgung" | "zinsen" | "satz";
  const luckenJahre = new Set<number>();

  const abschnitt = (nr: string, titel: string, art: Art): ExportAbschnitt => {
    const zeilen: ExportZeile[] = kredite.map((k, i) => {
      const jw = werte.get(k.id)!;
      const zeile: ExportZeile = { nr: `${nr}.${i + 1}`, art: "detail", bezeichnung: k.bezeichnung, werte: {} };
      for (const j of jahre) {
        const x = jw.get(j)!;
        const v = x[art];
        zeile.werte![sid(j)] = x.vorAuszahlung ? text(ts.kredite.keine) : art === "satz" ? wert(v, { typ: "zins", stellen: 3 }) : wert(v);
        if (art === "belegt" && v === null && !x.vorAuszahlung) luckenJahre.add(j);
      }
      if (art !== "satz") {
        // Δ vom ersten Jahr mit bekanntem Wert (Kredite beginnen verschieden) bis zum letzten Jahr
        const startJahr = jahre.slice(0, -1).find((j) => !jw.get(j)!.vorAuszahlung && jw.get(j)![art] !== null);
        const va = startJahr === undefined ? null : jw.get(startJahr)![art];
        const vb = jw.get(jahre.at(-1)!)![art];
        const delta = va !== null && vb !== null ? vb.minus(va) : null;
        const start = startJahr === undefined ? erster : sid(startJahr);
        zeile.werte!.delta = wert(delta, delta !== null ? { formel: { art: "differenz", von: `@${letzter}`, minus: [`@${start}`] } } : {});
        zeile.werte!.deltaP = wert(delta !== null && va !== null && !va.isZero() ? delta.dividedBy(va) : null, delta !== null && va !== null && !va.isZero() ? { formel: { art: "quotient", zaehler: "@delta", nenner: `@${start}` } } : {});
      }
      if (art === "belegt") {
        const s = salden.get(k.id)!;
        const liste = s.jahre.filter((x) => jahre.includes(x.jahr) && x.saldo.status === "BELEGT").map((x) => `${f.datum(x.saldo.stichtag)} ${x.saldo.herkunft === "buchung" ? t.kredite.saldoHerkunftBuchung : t.saldoQuellen[x.saldo.quelle]}`);
        const entwuerfe = jahre.flatMap((j) => {
          const e = jw.get(j)!.entwurf;
          return e ? [fuelle(te.hEntwurf, { jahr: String(j), betrag: f.betrag(e.betrag) })] : [];
        });
        zeile.herleitung = [liste.length ? fuelle(te.hSalden, { liste: liste.join(", ") }) : "", ...entwuerfe].filter(Boolean).join(" · ");
      } else if (art === "plan") zeile.herleitung = k.daten!.tilgungsplaene.length ? "" : te.hKeinPlan;
      return zeile;
    });
    if (art !== "satz") {
      const teile = zeilen.map((z) => z.nr!);
      const gesamt: ExportZeile = { id: `${nr}.G`, art: "ergebnis", bezeichnung: ts.gesamt, werte: {}, herleitung: fuelle(ts.summeVonBis, { von: teile[0] ?? "", bis: teile.at(-1) ?? "" }) };
      let luecken = 0;
      for (const j of jahre) {
        const r = summe(kredite.map((k) => {
          const x = werte.get(k.id)!.get(j)!;
          return x.vorAuszahlung ? NULL : x[art];
        }), NULL);
        luecken += r.luecken;
        gesamt.werte![sid(j)] = wert(r.wert, { formel: { art: "summe", teile } });
      }
      const ga = gesamt.werte![erster].w;
      const gb = gesamt.werte![letzter].w;
      const delta = ga !== null && gb !== null ? dezimal(gb).minus(ga) : null;
      gesamt.werte!.delta = wert(delta, { formel: { art: "differenz", von: `@${letzter}`, minus: [`@${erster}`] } });
      gesamt.werte!.deltaP = wert(delta !== null && ga !== null && !dezimal(ga).isZero() ? delta.dividedBy(ga) : null, ga !== null && !dezimal(ga).isZero() ? { formel: { art: "quotient", zaehler: "@delta", nenner: `@${erster}` } } : {});
      if (luecken) {
        gesamt.bezeichnung += ` ${ts.unvollstaendig}`;
        gesamt.herleitung += ` · ${fuelle(ts.ohneUnbekannte, { anzahl: luecken })}`;
      }
      zeilen.push(gesamt);
    } else {
      zeilen.forEach((z) => (z.herleitung = te.hZinssatz));
    }
    return { id: `a${nr}`, nr, titel, zeilen };
  };

  m.abschnitte = kredite.length
    ? [
        abschnitt("1", te.restschuld, "belegt"),
        abschnitt("2", te.plan, "plan"),
        abschnitt("3", te.tilgung, "tilgung"),
        abschnitt("4", te.zinsen, "zinsen"),
        abschnitt("5", te.zinssatz, "satz"),
      ]
    : [];
  for (const a of m.abschnitte.slice(2, 4)) a.zeilen.forEach((z) => z.art === "detail" && (z.herleitung = te.hBuchungen));

  // Diagramm: Säulen Restschuld belegt (Lücke, wo ein Saldo fehlt), Linie Plan gestrichelt
  if (kredite.length) {
    const gesamtBelegt = m.abschnitte[0].zeilen.at(-1)!.werte!;
    const gesamtPlan = m.abschnitte[1].zeilen.at(-1)!.werte!;
    const planLuecke = (j: number) => kredite.some((k) => werte.get(k.id)!.get(j)!.plan === null);
    m.diagramme = [
      {
        titel: te.diagramm,
        einheit: "€",
        art: "saeulen",
        x: jahre.map(String),
        reihen: [
          { name: te.reiheBelegt, werte: jahre.map((j) => (luckenJahre.has(j) ? null : gesamtBelegt[sid(j)].w)) },
          { name: te.reihePlan, werte: jahre.map((j) => (planLuecke(j) ? null : gesamtPlan[sid(j)].w)), art: "linie", gestrichelt: true },
        ],
      },
    ];
    m.aufEinenBlick = [
      { bezeichnung: `${te.restschuld} ${jahre.at(-1)}`, ref: `1.G@${letzter}` },
      { bezeichnung: `${te.tilgung} ${jahre.at(-1)}`, ref: `3.G@${letzter}` },
      { bezeichnung: `${te.zinsen} ${jahre.at(-1)}`, ref: `4.G@${letzter}` },
    ];
  }
  m.hinweise = [
    ...(luckenJahre.size ? [{ text: fuelle(te.nLuecken, { anzahl: luckenJahre.size }), luecke: true }] : []),
    { text: fuelle(te.nJahr, { jahr: String(bisJahr), datum: f.datum(stichtag) }) },
  ];
  m.quellen = [te.quellen];
  return mitAbkuerzungen(m, t);
}
