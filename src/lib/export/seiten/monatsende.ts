/**
 * Seiten-Export „Monatsübersicht: Deckung Zins & Tilgung“ (/monatsende, Art 4: Rechenweg): je Gesellschaft
 * 1 Gesellschaftskonto → 2 Fällig (Zinsen + Tilgung) → 3 Stufe 1 Deckung → 4 Stufe 2 Übertrag vom HV-Konto →
 * 5 Stufe 3 Einzahlung → 6 Ergebnis, wie Vorlage A „Monatsübersicht“.
 *
 * Die Werte kommen fertig aus `rechneDeckung` (wie die Seite). Die Stufen stehen als Formeln:
 * Über-/Unterdeckung = G − F, Übertrag nötig = max(0; F − G), Übertrag möglich = min(H; nötig),
 * Einzahlung = nötig − möglich. Das ergibt genau die Beträge der App (Fehlbetrag bei „Übertrag nötig“,
 * Betrag bei „Einzahlung nötig“). Fehlt ein Teil, bleibt die Zelle „unbekannt“ ohne Formel.
 *
 * Bis 6 Gesellschaften stehen sie wie in der Vorlage als Spalten nebeneinander (mit Summe); bei mehr
 * Gesellschaften als Zeilen, gruppiert nach Ergebnis (Einzahlung, Übertrag, unbekannt, reicht), damit das
 * Blatt druckbar bleibt.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { formatMonat, monatsanfang, monatsende } from "@/lib/datum";
import type { Deckung, DeckungStufe, ZeitraumWahl } from "@/lib/deckung";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { datum, mitAbkuerzungen, rahmen, summe, text, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);
/** Bis zu dieser Zahl Gesellschaften: Spalten wie die Vorlage */
export const MAX_SPALTEN = 6;

export type MonatsendeGrundlage = {
  monat: number;
  wahl: ZeitraumWahl;
  /** in der Reihenfolge der Seite (dringendste zuerst) */
  zeilen: Array<{ name: string; d: Deckung }>;
  filter: string[];
};

/** Beträge je Gesellschaft (null = unbekannt). */
export function deckungsWerte(d: Deckung) {
  const konto = d.konto?.betrag ?? null;
  const faellig = d.faellig;
  const zins = faellig !== null ? d.zins : null;
  const tilgung = faellig !== null ? d.tilgung.plus(d.schlusszahlung) : null;
  const ueberdeckung = d.ueberdeckung;
  const hv = d.hv.length && d.hvFehlt.length === d.hv.length ? null : d.hvSumme;
  const noetig = ueberdeckung !== null ? (ueberdeckung.isNegative() ? ueberdeckung.negated() : NULL) : null;
  const bekannt = d.ergebnis.stufe !== "unbekannt";
  // nichts nötig → nichts zu übertragen, auch wenn ein HV-Stand fehlt
  const moeglich = bekannt && noetig !== null ? (noetig.isZero() ? NULL : hv !== null ? (hv.lessThan(noetig) ? hv : noetig) : null) : null;
  const einzahlung = moeglich !== null && noetig !== null ? noetig.minus(moeglich) : null;
  return { konto, zins, tilgung, faellig, ueberdeckung, hv, noetig, moeglich, einzahlung };
}

type Werte = ReturnType<typeof deckungsWerte>;
type Feld = keyof Werte;

/** Formel je Rechenschritt; `r(feld)` liefert den Verweis auf die Zelle desselben Feldes. */
const FORMELN: Partial<Record<Feld, (r: (f: Feld) => string) => Formel>> = {
  faellig: (r) => ({ art: "summe", teile: [r("zins"), r("tilgung")] }),
  ueberdeckung: (r) => ({ art: "differenz", von: r("konto"), minus: [r("faellig")] }),
  noetig: (r) => ({ art: "positiv", von: r("faellig"), minus: [r("konto")] }),
  moeglich: (r) => ({ art: "min", teile: [r("hv"), r("noetig")] }),
  einzahlung: (r) => ({ art: "differenz", von: r("noetig"), minus: [r("moeglich")] }),
};

const SUMMIERT: Feld[] = ["konto", "zins", "tilgung", "faellig", "ueberdeckung", "hv", "noetig", "moeglich", "einzahlung"];

export function exportMonatsende(g: MonatsendeGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tm = ts.monatsende;
  const td = t.monatsende.deckung;
  const monatText = formatMonat(monatsende(g.monat), f.sprache);
  const m = rahmen(t, f, kopf, {
    blatt: tm.blatt,
    titel: fuelle(tm.titel, { monat: monatText }),
    wer: [fuelle(tm.alle, { anzahl: g.zeilen.length })],
    filter: g.filter,
    bezeichnung: g.zeilen.length <= MAX_SPALTEN ? tm.pruefschritt : tm.gesellschaft,
  });
  const liste = g.zeilen.map((z) => ({ ...z, w: deckungsWerte(z.d) }));
  const stufe = (d: Deckung) => td.stufen[d.ergebnis.stufe];
  /** Kurze Herleitung je Gesellschaft: Konto, Lücken, Vorschlag, Mindestliquidität */
  const hinweisJe = (d: Deckung) => {
    const e = d.ergebnis;
    const vorschlag = e.stufe === "uebertrag" || e.stufe === "einzahlung" || e.stufe === "unbekannt" ? e.uebertraege : [];
    return [
      d.konto ? fuelle(d.konto.art === "belegt" ? tm.hKontoBelegt : tm.hKontoBerechnet, { datum: f.datum(d.konto.stichtag) }) : "",
      d.kredite.some((k) => k.fehlt.length) ? fuelle(tm.hRateFehlt, { kredite: d.kredite.filter((k) => k.fehlt.length).map((k) => k.bezeichnung).join(", ") }) : "",
      d.hvFehlt.length ? fuelle(tm.hHvFehlt, { haeuser: d.hvFehlt.join(", ") }) : "",
      vorschlag.length ? `${tm.vorschlag}: ${vorschlag.map((u) => fuelle(td.uebertragZeile, { betrag: f.betrag(u.betrag), haus: u.haus })).join(", ")}` : "",
      d.unterMindest ? tm.hUnterMindest : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const anzahl = (s: DeckungStufe) => liste.filter((x) => x.d.ergebnis.stufe === s).length;

  if (liste.length <= MAX_SPALTEN) spaltenWieVorlage();
  else zeilenJeGesellschaft();

  m.hinweise = [
    ...(anzahl("unbekannt") ? [{ text: fuelle(tm.nUnbekannt, { anzahl: anzahl("unbekannt") }), luecke: true }] : []),
    { text: tm.nZufluss },
    { text: g.wahl === "quartal" ? tm.nQuartal : tm.nZeitraum },
  ];
  m.quellen = [tm.quellen];
  return mitAbkuerzungen(m, t);

  // ---------------------------------------------------------------------------
  // bis 6 Gesellschaften: Prüfschritte als Zeilen, Gesellschaften als Spalten (Vorlage)
  function spaltenWieVorlage() {
    const sid = (i: number) => `g${i}`;
    m.spalten = [...liste.map((x, i) => ({ id: sid(i), titel: x.name, typ: "betrag" as const, breite: 16 })), ...(liste.length > 1 ? [{ id: "summe", titel: tm.summe, typ: "betrag" as const, breite: 14 }] : [])];
    const nr: Partial<Record<Feld, string>> = { konto: "1.1", zins: "2.1", tilgung: "2.2", faellig: "2.3", ueberdeckung: "3.1", hv: "4.1", noetig: "4.2", moeglich: "4.3", einzahlung: "5.1" };
    const titel: Record<Feld, string> = { konto: tm.kontostand, zins: tm.zins, tilgung: tm.tilgung, faellig: tm.faelligGesamt, ueberdeckung: tm.ueberdeckung, hv: tm.hv, noetig: tm.noetig, moeglich: tm.moeglich, einzahlung: tm.einzahlung };
    const herleitung: Record<Feld, string> = {
      konto: tm.hKonto,
      zins: fuelle(tm.hFaellig, { von: f.datum(monatsanfang(g.monat + 1)) }),
      tilgung: fuelle(tm.hFaellig, { von: f.datum(monatsanfang(g.monat + 1)) }),
      faellig: fuelle(ts.summeFormel, { a: "2.1", b: "2.2" }),
      ueberdeckung: fuelle(ts.differenz, { von: "1.1", minus: "2.3" }),
      hv: tm.hHv,
      noetig: fuelle(tm.hNoetig, { faellig: "2.3", konto: "1.1", stufe1: "3.1" }),
      moeglich: fuelle(tm.hMoeglich, { hv: "4.1", noetig: "4.2" }),
      einzahlung: fuelle(tm.hEinzahlung, { noetig: "4.2", moeglich: "4.3" }),
    };
    const zeile = (feld: Feld): ExportZeile => {
      const formel = FORMELN[feld];
      const werte: Record<string, ExportWert> = {};
      liste.forEach((x, i) => {
        const v = x.w[feld];
        werte[sid(i)] = wert(v, formel && v !== null && (feld !== "moeglich" || x.w.hv !== null) ? { formel: formel((ff) => nr[ff]!) } : {});
      });
      let fehlt = 0;
      if (liste.length > 1) {
        const r = summe(liste.map((x) => x.w[feld]), NULL);
        fehlt = r.luecken;
        const bekannt = r.luecken < liste.length;
        werte.summe = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile: liste.map((_, i) => `@${sid(i)}`) } } : {});
      }
      return { nr: nr[feld], art: formel ? "zwischensumme" : "detail", bezeichnung: titel[feld], werte, herleitung: [herleitung[feld], fehlt ? fuelle(ts.ohneUnbekannte, { anzahl: fehlt }) : ""].filter(Boolean).join(" · ") };
    };
    const jeG = (nrText: string, bezeichnung: string, w: (x: (typeof liste)[number]) => ExportWert, herl?: string): ExportZeile => ({
      nr: nrText,
      art: "detail",
      bezeichnung,
      werte: Object.fromEntries(liste.map((x, i) => [sid(i), w(x)])),
      herleitung: herl,
    });
    const termin = (d: Deckung): ExportWert => (d.zeitraum.zahltermin === null ? text(td.keinTermin) : { ...datum(monatsende(d.zeitraum.zahltermin)), typ: "datum" });
    m.abschnitte = [
      { id: "a1", nr: "1", titel: tm.konto, zeilen: [zeile("konto"), jeG("1.2", tm.mindestliquiditaet, (x) => (x.d.mindestliquiditaet ? wert(x.d.mindestliquiditaet) : text("–")))] },
      {
        id: "a2",
        nr: "2",
        titel: tm.faellig,
        zeilen: [
          zeile("zins"),
          zeile("tilgung"),
          zeile("faellig"),
          jeG("2.4", tm.zahltermin, (x) => termin(x.d)),
          jeG("2.5", tm.zeitraumBis, (x) => (x.d.zeitraum.zahltermin === null ? text("–") : { ...datum(monatsende(x.d.zeitraum.bisMonat)), typ: "datum" })),
        ],
      },
      { id: "a3", nr: "3", titel: tm.stufe1, zeilen: [zeile("ueberdeckung")] },
      { id: "a4", nr: "4", titel: tm.stufe2, zeilen: [zeile("hv"), zeile("noetig"), zeile("moeglich")] },
      { id: "a5", nr: "5", titel: tm.stufe3, zeilen: [zeile("einzahlung")] },
      {
        id: "a6",
        nr: "6",
        titel: tm.ergebnis,
        zeilen: [
          { ...jeG("6.1", tm.ergebnisZeile, (x) => text(stufe(x.d)), tm.hErgebnis), art: "ergebnis" },
          ...liste.map((x, i) => ({ nr: `6.${i + 2}`, art: "text" as const, bezeichnung: x.name, herleitung: hinweisJe(x.d) || "–" })),
        ],
      },
    ];
    const ref = (nrText: string) => (liste.length > 1 ? `${nrText}@summe` : `${nrText}@g0`);
    m.aufEinenBlick = [
      { bezeichnung: tm.kFaellig, ref: ref("2.3"), zusatz: tm.zZinsTilgung },
      { bezeichnung: tm.kUebertrag, ref: ref("4.3"), zusatz: tm.zStufe },
      { bezeichnung: tm.kEinzahlung, ref: ref("5.1"), zusatz: tm.zStufe3 },
    ];
  }

  // ---------------------------------------------------------------------------
  // mehr als 6 Gesellschaften: je Gesellschaft eine Zeile, gruppiert nach Ergebnis
  function zeilenJeGesellschaft() {
    const sp = tm.spalten;
    m.spalten = [
      { id: "zahltermin", titel: sp.zahltermin, typ: "datum", breite: 11 },
      { id: "konto", titel: sp.konto, typ: "betrag", breite: 13 },
      { id: "zins", titel: sp.zins, typ: "betrag", breite: 12 },
      { id: "tilgung", titel: sp.tilgung, typ: "betrag", breite: 12 },
      { id: "faellig", titel: sp.faellig, typ: "betrag", breite: 12 },
      { id: "ueberdeckung", titel: sp.ueberdeckung, typ: "betrag", breite: 12 },
      { id: "hv", titel: sp.hv, typ: "betrag", breite: 12 },
      { id: "noetig", titel: sp.noetig, typ: "betrag", breite: 12 },
      { id: "moeglich", titel: sp.moeglich, typ: "betrag", breite: 12 },
      { id: "einzahlung", titel: sp.einzahlung, typ: "betrag", breite: 12 },
      { id: "ergebnis", titel: sp.ergebnis, typ: "text", breite: 16 },
    ];
    const reihenfolge: DeckungStufe[] = ["einzahlung", "uebertrag", "unbekannt", "reicht", "keineRate"];
    const gruppen = reihenfolge.map((s) => ({ s, liste: liste.filter((x) => x.d.ergebnis.stufe === s) })).filter((x) => x.liste.length);
    const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
      const n = String(gi + 1);
      const zeilen: ExportZeile[] = gr.liste.map((x, i) => {
        const werte: Record<string, ExportWert> = {
          zahltermin: x.d.zeitraum.zahltermin === null ? text(td.keinTermin) : datum(monatsende(x.d.zeitraum.zahltermin)),
          ergebnis: { w: stufe(x.d) },
        };
        for (const feld of SUMMIERT) {
          const v = x.w[feld];
          const formel = FORMELN[feld];
          werte[feld] = wert(v, formel && v !== null && (feld !== "moeglich" || x.w.hv !== null) ? { formel: formel((ff) => `@${ff}`) } : {});
        }
        return { nr: `${n}.${i + 1}`, art: "detail", bezeichnung: x.name, werte, herleitung: hinweisJe(x.d) };
      });
      const teile = zeilen.map((z) => z.nr!);
      const zs: ExportZeile = { id: `${n}.S`, art: "zwischensumme", bezeichnung: fuelle(ts.summe, { name: td.stufen[gr.s] }), werte: {}, herleitung: fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }) };
      let luecken = 0;
      for (const feld of SUMMIERT) {
        const r = summe(gr.liste.map((x) => x.w[feld]), NULL);
        const bekannt = r.luecken < gr.liste.length;
        luecken += bekannt ? r.luecken : 0;
        zs.werte![feld] = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile } } : {});
      }
      if (luecken) zs.bezeichnung += ` ${ts.unvollstaendig}`;
      zeilen.push(zs);
      return { id: `a${n}`, nr: n, titel: td.stufen[gr.s], zeilen };
    });
    // Gesamt aus den Zwischensummen
    const teileS = abschnitte.map((a) => `${a.nr}.S`);
    const gesamt: ExportZeile = { id: "G", art: "ergebnis", bezeichnung: ts.gesamt, werte: {}, herleitung: fuelle(ts.summeAbschnitte, { liste: teileS.join(" + ") }) };
    let luecken = 0;
    for (const feld of SUMMIERT) {
      const r = summe(liste.map((x) => x.w[feld]), NULL);
      const bekannt = r.luecken < liste.length;
      luecken += bekannt ? r.luecken : 0;
      gesamt.werte![feld] = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile: teileS } } : {});
    }
    if (luecken) gesamt.bezeichnung += ` ${ts.unvollstaendig}`;
    const nG = String(abschnitte.length + 1);
    abschnitte.push({ id: "aG", nr: nG, titel: tm.ergebnis, zeilen: [gesamt] });
    const nK = String(abschnitte.length + 1);
    const k = (i: number, bezeichnung: string, feld: Feld): ExportZeile => {
      const w = gesamt.werte![feld].w;
      return { nr: `${nK}.${i}`, art: "kennzahl", bezeichnung, wert: { w, typ: "betrag", ...(w !== null ? { formel: { art: "ref", ref: `G@${feld}` } } : {}) }, herleitung: fuelle(ts.ausZeile, { nr: ts.gesamt.replace(/^= /, "") }) };
    };
    abschnitte.push({
      id: "aK",
      nr: nK,
      titel: tm.kennzahlen,
      zeilen: [
        k(1, tm.kFaellig, "faellig"),
        k(2, tm.kUebertrag, "moeglich"),
        k(3, tm.kEinzahlung, "einzahlung"),
        { nr: `${nK}.4`, art: "kennzahl", bezeichnung: tm.kUnbekannt, wert: { w: String(anzahl("unbekannt")), typ: "zahl" } },
      ],
    });
    m.abschnitte = abschnitte;
    m.aufEinenBlick = [
      { bezeichnung: tm.kFaellig, ref: `${nK}.1`, zusatz: tm.zZinsTilgung },
      { bezeichnung: tm.kUebertrag, ref: `${nK}.2`, zusatz: tm.zStufe },
      { bezeichnung: tm.kEinzahlung, ref: `${nK}.3`, zusatz: tm.zStufe3 },
    ];
  }
}

