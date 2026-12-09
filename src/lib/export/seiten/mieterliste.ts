/**
 * Seiten-Export der Mieterliste (/mieter, Art 1): je Haus die Verträge der Ansicht und die leeren
 * Einheiten, Summen je Haus, Gesamt, Kennzahlen Vermietung (Fläche, Leerstand, JNKM je Nutzung, WALT,
 * Ø Miete je m², Rückstände). Kennzahlen zählen nur laufende Verträge (SUMIFS über die Spalte „Status“).
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { jahresNettokaltmiete } from "@/lib/miete";
import type { MietStatus } from "@/lib/mietverhaeltnis";
import { inFlaeche, NUTZUNGSARTEN, type Nutzungsart } from "@/lib/nutzungsart";
import { datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);
const TAGE_JE_JAHR = dezimal("365.25");
const tage = (von: IsoDatum, bis: IsoDatum) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);

export type MieterZeile = {
  hausId: string;
  haus: string;
  einheit: string;
  art: Nutzungsart;
  flaeche: Decimal;
  mieter: string;
  beginn: IsoDatum | null;
  ende: IsoDatum | null;
  soll: Decimal;
  rueckstand: Decimal;
  rueckstandStichtag: IsoDatum | null;
  kaution: Decimal | null;
  indexmiete: boolean;
  status: MietStatus;
};

export type LeerZeile = { hausId: string; haus: string; einheit: string; art: Nutzungsart; flaeche: Decimal; erwarteteMiete: Decimal | null; leerSeit: IsoDatum | null };

export type MieterGrundlage = {
  vertraege: MieterZeile[];
  /** leere Einheiten (nur in den Ansichten „laufend“, „alle“ und „Leerstand“) */
  leere: LeerZeile[];
  stichtag: IsoDatum;
  filter: string[];
};

export function exportMieterliste(g: MieterGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tm = ts.mieterliste;
  const sp = tm.spalten;
  const m = rahmen(t, f, kopf, { blatt: tm.blatt, titel: tm.titel, wer: g.filter.length ? g.filter : [tm.alleHaeuser], filter: g.filter, bezeichnung: tm.einheit });
  m.spalten = [
    { id: "mieter", titel: sp.mieter, typ: "text", breite: 26 },
    { id: "nutzung", titel: sp.nutzung, typ: "text", breite: 10 },
    { id: "status", titel: sp.status, typ: "text", breite: 11 },
    { id: "flaeche", titel: sp.flaeche, typ: "flaeche", breite: 10 },
    { id: "nkm", titel: sp.nkm, typ: "betrag", stellen: 2, breite: 12 },
    { id: "eurQm", titel: sp.eurQm, typ: "eurQm", breite: 11 },
    { id: "jnkm", titel: sp.jnkm, typ: "betrag", breite: 12 },
    { id: "beginn", titel: sp.beginn, typ: "datum", breite: 11 },
    { id: "ende", titel: sp.ende, typ: "datum", breite: 11 },
    { id: "rest", titel: sp.rest, typ: "jahre", breite: 8 },
    { id: "kaution", titel: sp.kaution, typ: "betrag", breite: 11 },
    { id: "index", titel: sp.index, typ: "text", breite: 7 },
    { id: "rueckstand", titel: sp.rueckstand, typ: "betrag", stellen: 2, breite: 11 },
  ];
  const aktivText = t.mieter.statusArten.aktiv;
  const summenSpalten = ["flaeche", "nkm", "jnkm", "kaution", "rueckstand"] as const;

  // Häuser in der Reihenfolge der Liste (nach Name), Verträge vor leeren Einheiten
  const haeuser = new Map<string, { name: string; vertraege: MieterZeile[]; leere: LeerZeile[] }>();
  const haus = (id: string, name: string) => haeuser.get(id) ?? haeuser.set(id, { name, vertraege: [], leere: [] }).get(id)!;
  for (const v of g.vertraege) haus(v.hausId, v.haus).vertraege.push(v);
  for (const l of g.leere) haus(l.hausId, l.haus).leere.push(l);
  const gruppen = [...haeuser.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));

  const abschnitte: ExportAbschnitt[] = [];
  const summenIds: string[] = [];
  const summenWerte = new Map<string, Decimal>();
  const walt: Array<{ nr: string; rest: Decimal; jahr: Decimal }> = [];
  const alleNr: string[] = [];

  gruppen.forEach((gr, gi) => {
    const nr = String(gi + 1);
    const zeilen: ExportZeile[] = [];
    const werteJe: Record<(typeof summenSpalten)[number], Array<Decimal | null>> = { flaeche: [], nkm: [], jnkm: [], kaution: [], rueckstand: [] };
    let i = 0;
    for (const v of gr.vertraege) {
      const znr = `${nr}.${++i}`;
      alleNr.push(znr);
      const jahr = jahresNettokaltmiete(v.soll);
      const aktiv = v.status === "aktiv";
      const befristet = aktiv && v.ende !== null;
      const rest = befristet ? dezimal(Math.max(0, tage(g.stichtag, v.ende!))).dividedBy(TAGE_JE_JAHR) : null;
      if (rest) walt.push({ nr: znr, rest, jahr });
      const proQm = inFlaeche(v.art) && !v.flaeche.isZero() ? v.soll.dividedBy(v.flaeche) : null;
      werteJe.flaeche.push(inFlaeche(v.art) ? v.flaeche : NULL);
      werteJe.nkm.push(v.soll);
      werteJe.jnkm.push(jahr);
      werteJe.kaution.push(v.kaution);
      werteJe.rueckstand.push(v.rueckstand);
      zeilen.push({
        nr: znr,
        art: "detail",
        bezeichnung: v.einheit,
        werte: {
          mieter: { w: v.mieter },
          nutzung: { w: t.nutzungsarten[v.art] },
          status: { w: t.mieter.statusArten[v.status] },
          // Stellplätze zählen nicht zur Fläche (0, wie in den Summen der App)
          flaeche: inFlaeche(v.art) ? wert(v.flaeche) : text("–"),
          nkm: wert(v.soll),
          eurQm: proQm ? wert(proQm, { formel: { art: "quotient", zaehler: "@nkm", nenner: "@flaeche" } }) : text("–"),
          jnkm: wert(jahr, { formel: { art: "produkt", faktoren: ["@nkm", { zahl: "12" }] } }),
          beginn: datum(v.beginn),
          ende: v.ende ? datum(v.ende) : text(tm.unbefristet),
          // Restlaufzeit nur bei laufenden, befristeten Verträgen (Grundlage des WALT)
          rest: rest ? wert(rest) : text("–"),
          kaution: wert(v.kaution),
          index: { w: v.indexmiete ? tm.ja : tm.nein },
          rueckstand: wert(v.rueckstand),
        },
        herleitung: [rest ? tm.hRest : "", v.rueckstandStichtag && v.rueckstand.greaterThan(0) ? fuelle(tm.hRueckstand, { datum: f.datum(v.rueckstandStichtag) }) : ""].filter(Boolean).join(" · "),
      });
    }
    for (const l of gr.leere) {
      const znr = `${nr}.${++i}`;
      alleNr.push(znr);
      werteJe.flaeche.push(inFlaeche(l.art) ? l.flaeche : NULL);
      zeilen.push({
        nr: znr,
        art: "detail",
        bezeichnung: l.einheit,
        werte: {
          mieter: text("–"),
          nutzung: { w: t.nutzungsarten[l.art] },
          status: { w: tm.leer },
          flaeche: inFlaeche(l.art) ? wert(l.flaeche) : text("–"),
          nkm: text("–"),
          eurQm: text("–"),
          jnkm: text("–"),
          beginn: text("–"),
          ende: text("–"),
          rest: text("–"),
          kaution: text("–"),
          index: text("–"),
          rueckstand: text("–"),
        },
        herleitung: l.erwarteteMiete ? fuelle(tm.hLeer, { datum: l.leerSeit ? f.datum(l.leerSeit) : "–", miete: f.betrag(l.erwarteteMiete) }) : tm.hLeerOhne,
      });
    }
    const id = `${nr}.S`;
    const teile = zeilen.map((z) => z.nr!);
    const werte = Object.fromEntries(
      summenSpalten.map((s) => {
        const r = summe(werteJe[s], NULL);
        summenWerte.set(`${id}@${s}`, r.wert);
        return [s, wert(r.wert, { formel: { art: "summe", teile } as Formel })];
      }),
    );
    const kautionLuecken = werteJe.kaution.filter((x) => x === null).length;
    summenIds.push(id);
    zeilen.push({
      id,
      art: "zwischensumme",
      bezeichnung: fuelle(ts.summe, { name: gr.name }),
      werte,
      herleitung: [fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }), kautionLuecken ? `${sp.kaution}: ${fuelle(ts.ohneUnbekannte, { anzahl: kautionLuecken })}` : ""].filter(Boolean).join(" · "),
    });
    abschnitte.push({ id: `h${nr}`, nr, titel: gr.name, zeilen });
  });

  if (abschnitte.length) {
    abschnitte.at(-1)!.zeilen.push({
      id: "G",
      art: "ergebnis",
      bezeichnung: ts.gesamt,
      werte: Object.fromEntries(summenSpalten.map((s) => [s, wert(summenIds.reduce((a, id) => a.plus(summenWerte.get(`${id}@${s}`)!), NULL), { formel: { art: "summe", teile: summenIds } })])),
      herleitung: fuelle(ts.summeAbschnitte, { liste: summenIds.map((x) => x.replace(".S", "")).join(" + ") }),
    });
  }

  // ---- Kennzahlen: SUMIFS über Nutzung und Status (nur laufende Verträge bzw. leere Einheiten) ----
  const kn = String(abschnitte.length + 1);
  const n = (i: number) => `${kn}.${i}`;
  const von = alleNr[0];
  const bis = alleNr.at(-1);
  const kennzahlen: ExportZeile[] = [];
  if (von && bis) {
    const vertraegeAktiv = g.vertraege.filter((v) => v.status === "aktiv");
    const summeWo = (spalte: string, kriterien: Array<{ spalte: string; gleich: string }>): Formel => ({ art: "summeWenn", von, bis, spalte, kriterien });
    const bedingung = (teile: string[]) => teile.join(", ");
    const art = (a: Nutzungsart) => t.nutzungsarten[a];
    let k = 0;
    const neu = (bezeichnung: string, w: ReturnType<typeof wert>, herleitung: string, berechnet = false) => {
      kennzahlen.push({ nr: n(++k), art: "kennzahl", bezeichnung, wert: w, herleitung, berechnet });
      return n(k);
    };
    // Fläche: laufende Verträge und leere Einheiten (Wohnen, Gewerbe)
    const flaecheVon = (a: Nutzungsart, status: string) =>
      [...g.vertraege.filter((v) => v.art === a && t.mieter.statusArten[v.status] === status).map((v) => v.flaeche), ...(status === tm.leer ? g.leere.filter((l) => l.art === a).map((l) => l.flaeche) : [])].reduce((s, x) => s.plus(x), NULL);
    const flaechen: string[] = [];
    const leerflaechen: string[] = [];
    const vermietet: Partial<Record<Nutzungsart, string>> = {};
    for (const a of NUTZUNGSARTEN.filter(inFlaeche)) {
      vermietet[a] = neu(fuelle(tm.vermietetArt, { art: art(a) }), wert(flaecheVon(a, aktivText), { typ: "flaeche", formel: summeWo("flaeche", [{ spalte: "nutzung", gleich: art(a) }, { spalte: "status", gleich: aktivText }]) }), fuelle(tm.hSummeWenn, { spalte: sp.flaeche, bedingung: bedingung([art(a), aktivText]) }));
      const leer = neu(fuelle(tm.leerArt, { art: art(a) }), wert(flaecheVon(a, tm.leer), { typ: "flaeche", formel: summeWo("flaeche", [{ spalte: "nutzung", gleich: art(a) }, { spalte: "status", gleich: tm.leer }]) }), fuelle(tm.hSummeWenn, { spalte: sp.flaeche, bedingung: bedingung([art(a), tm.leer]) }));
      flaechen.push(vermietet[a]!, leer);
      leerflaechen.push(leer);
    }
    const flaecheGesamt = NUTZUNGSARTEN.filter(inFlaeche).reduce((s, a) => s.plus(flaecheVon(a, aktivText)).plus(flaecheVon(a, tm.leer)), NULL);
    const leerGesamt = NUTZUNGSARTEN.filter(inFlaeche).reduce((s, a) => s.plus(flaecheVon(a, tm.leer)), NULL);
    const mf = neu(tm.mietflaeche, wert(flaecheGesamt, { typ: "flaeche", formel: { art: "summe", teile: flaechen } }), `= ${flaechen.join(" + ")}`, true);
    const lf = neu(tm.leerflaeche, wert(leerGesamt, { typ: "flaeche", formel: { art: "summe", teile: leerflaechen } }), `= ${leerflaechen.join(" + ")}`, true);
    const quote = flaecheGesamt.isZero() ? null : leerGesamt.dividedBy(flaecheGesamt);
    const lq = neu(tm.leerQuote, wert(quote, { typ: "prozent", ...(quote !== null ? { formel: { art: "quotient", zaehler: lf, nenner: mf } } : {}) }), fuelle(ts.quotient, { zaehler: lf, nenner: mf }), true);
    // JNKM je Nutzung (laufende Verträge)
    const jnkmNr: string[] = [];
    let jnkmGesamt = NULL;
    for (const a of NUTZUNGSARTEN) {
      const w = vertraegeAktiv.filter((v) => v.art === a).reduce((s, v) => s.plus(jahresNettokaltmiete(v.soll)), NULL);
      jnkmGesamt = jnkmGesamt.plus(w);
      jnkmNr.push(neu(fuelle(tm.jnkmArt, { art: art(a) }), wert(w, { typ: "betrag", formel: summeWo("jnkm", [{ spalte: "nutzung", gleich: art(a) }, { spalte: "status", gleich: aktivText }]) }), fuelle(tm.hSummeWenn, { spalte: sp.jnkm, bedingung: bedingung([art(a), aktivText]) })));
    }
    const jg = neu(tm.jnkmGesamt, wert(jnkmGesamt, { typ: "betrag", formel: { art: "summe", teile: jnkmNr } }), `= ${jnkmNr.join(" + ")}`, true);
    // WALT wie ertrag.ts: Σ (Restlaufzeit × Soll-JNKM) ÷ Σ Soll-JNKM der befristeten laufenden Verträge
    const gewicht = walt.reduce((s, x) => s.plus(x.jahr), NULL);
    const waltWert = gewicht.isZero() ? null : walt.reduce((s, x) => s.plus(x.rest.times(x.jahr)), NULL).dividedBy(gewicht);
    const wl = neu(tm.walt, wert(waltWert, { typ: "jahre", stellen: 1, ...(waltWert !== null ? { formel: { art: "gewichtet", werte: walt.map((x) => `${x.nr}@rest`), gewichte: walt.map((x) => `${x.nr}@jnkm`) } } : {}) }), tm.hWalt, true);
    // Ø NKM je m² Wohnen und Gewerbe (laufende Verträge)
    for (const a of NUTZUNGSARTEN.filter(inFlaeche)) {
      const nkm = vertraegeAktiv.filter((v) => v.art === a).reduce((s, v) => s.plus(v.soll), NULL);
      const fl = flaecheVon(a, aktivText);
      const nk = neu(fuelle(tm.nkmArt, { art: art(a) }), wert(nkm, { typ: "betrag", stellen: 2, formel: summeWo("nkm", [{ spalte: "nutzung", gleich: art(a) }, { spalte: "status", gleich: aktivText }]) }), fuelle(tm.hSummeWenn, { spalte: sp.nkm.replace("\n", " "), bedingung: bedingung([art(a), aktivText]) }));
      const q = fl.isZero() ? null : nkm.dividedBy(fl);
      neu(fuelle(tm.proQm, { art: art(a) }), wert(q, { typ: "eurQm", ...(q !== null ? { formel: { art: "quotient", zaehler: nk, nenner: vermietet[a]! } } : {}) }), fuelle(ts.quotient, { zaehler: nk, nenner: vermietet[a]! }), true);
    }
    const rueck = g.vertraege.reduce((s, v) => s.plus(v.rueckstand), NULL);
    const rs = neu(tm.rueckstaende, wert(rueck, { typ: "betrag", stellen: 2, formel: { art: "ref", ref: "G@rueckstand" } }), fuelle(ts.ausZeile, { nr: ts.gesamt.replace("= ", "") }));
    m.aufEinenBlick = [
      { bezeichnung: tm.blickJnkm, ref: jg },
      { bezeichnung: tm.blickLeer, ref: lq, zusatz: tm.blickLeerZusatz },
      { bezeichnung: tm.blickWalt, ref: wl, zusatz: tm.blickWaltZusatz },
      { bezeichnung: tm.blickRueckstand, ref: rs },
    ];
    abschnitte.push({ id: "kennzahlen", nr: kn, titel: tm.kennzahlen, zeilen: kennzahlen });
  }
  m.abschnitte = abschnitte;
  m.hinweise = [
    { text: fuelle(tm.nNurAktiv, { aktiv: aktivText }) },
    { text: tm.nStellplatz },
    ...(g.leere.length ? [] : [{ text: tm.nOhneLeer }]),
  ];
  m.quellen = [tm.quellen];
  return mitAbkuerzungen(m, t);
}
