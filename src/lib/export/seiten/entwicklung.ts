/**
 * Seiten-Exporte „Entwicklung“ (Art 3, Zeitreihen) für die Jahresnettokaltmiete:
 * - `exportHvJnkm`: /hausverwaltungen, JNKM je Hausverwaltung je Monat (letzte 13 Monate) mit Δ zum
 *   Vorjahresmonat, Veränderung in % (seit Beginn, zum Vorjahr) und Leerstand zum Stichtag.
 * - `exportMietverlauf`: /haeuser/[id], JNKM je Mieterliste des Hauses (wie das Diagramm „Mietverlauf“).
 * - `exportAuswertungVerlauf`: /auswertungen (Ansicht Verlauf), Kennzahlen je Quartalsende.
 * Die Werte kommen fertig aus denselben Funktionen wie auf der Seite (`hvMietentwicklung`, `mietverlauf`,
 * `verlauf`); Summen, Differenzen und Quoten stehen als Formeln, solange alle Teile bekannt sind.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { VerlaufPunkt as AuswertungPunkt } from "@/lib/auswertung";
import { formatMonat, monatsNummer, type IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { HvMonat } from "@/lib/hv-mietentwicklung";
import type { VerlaufPunkt as MietPunkt } from "@/lib/mietverlauf";
import { anteil, mitAbkuerzungen, rahmen, summe, wert, type ExportKopf } from "./rahmen";

const NULL = dezimal(0);

// ---------------------------------------------------------------------------
// JNKM je Hausverwaltung
// ---------------------------------------------------------------------------

export type HvJnkmGrundlage = {
  stichtag: IsoDatum;
  /** Monatstage der Seite (Monatsenden, im letzten Monat der Stichtag) */
  monate: IsoDatum[];
  verwaltungen: Array<{
    name: string;
    verlauf: HvMonat[];
    einheiten: number;
    leere: number;
    flaeche: Decimal;
    leerFlaeche: Decimal;
    /** Leerstandsquote in % wie auf der Seite (null = Fläche 0) */
    quote: Decimal | null;
    entgangen: Decimal;
    ohneErwartet: number;
  }>;
};

export function exportHvJnkm(g: HvJnkmGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const th = ts.hvJnkm;
  const m = rahmen(t, f, kopf, { blatt: th.blatt, titel: th.titel, wer: [th.alle], bezeichnung: th.hausverwaltung });
  // Zeitraum: Vorjahresmonat bis aktueller Monat (13 Spalten), wie die Vergleichstabelle der Seite
  const aktuell = monatsNummer(g.stichtag);
  const monate = g.monate.filter((tag) => monatsNummer(tag) >= aktuell - 12);
  const sid = (tag: IsoDatum) => `m${monatsNummer(tag)}`;
  const monat = (tag: IsoDatum) => formatMonat(tag, f.sprache);
  m.spalten = [
    ...monate.map((tag) => ({ id: sid(tag), titel: monat(tag), typ: "betrag" as const, breite: 12 })),
    { id: "delta", titel: th.aenderung, typ: "betrag" as const, breite: 13 },
    { id: "deltaP", titel: th.aenderungProzent, typ: "prozent" as const, breite: 9 },
  ];
  if (!monate.length || !g.verwaltungen.length) {
    m.hinweise = [{ text: t.hausverwaltungen.jnkm.keineDaten, luecke: true }];
    m.quellen = [th.quellen];
    return mitAbkuerzungen(m, t);
  }
  const erster = sid(monate[0]);
  const letzter = sid(monate.at(-1)!);
  const vorher = monatsNummer(monate[0]) === aktuell - 12;
  const punkt = (v: HvJnkmGrundlage["verwaltungen"][number], tag: IsoDatum) => v.verlauf.find((p) => monatsNummer(p.tag) === monatsNummer(tag)) ?? null;
  const delta = (zeile: ExportZeile, a: Decimal | null, b: Decimal | null) => {
    const d = vorher && a !== null && b !== null ? b.minus(a) : null;
    zeile.werte!.delta = wert(d, d !== null ? { formel: { art: "differenz", von: `@${letzter}`, minus: [`@${erster}`] } } : {});
    const q = d !== null && !a!.isZero() ? d.dividedBy(a!) : null;
    zeile.werte!.deltaP = wert(q, q !== null ? { formel: { art: "quotient", zaehler: "@delta", nenner: `@${erster}` } } : {});
  };

  // ---- 1 JNKM je Monat ----
  const luckenMonate = new Set<string>();
  const zeilen1: ExportZeile[] = g.verwaltungen.map((v, i) => {
    const zeile: ExportZeile = { nr: `1.${i + 1}`, art: "detail", bezeichnung: v.name, werte: {} };
    const unvollstaendig: string[] = [];
    for (const tag of monate) {
      const p = punkt(v, tag);
      zeile.werte![sid(tag)] = wert(p?.jnkm ?? null);
      if (p?.unvollstaendig) {
        unvollstaendig.push(monat(tag));
        luckenMonate.add(sid(tag));
      }
    }
    const a = punkt(v, monate[0])?.jnkm ?? null;
    const b = punkt(v, monate.at(-1)!)?.jnkm ?? null;
    delta(zeile, a, b);
    const jetzt = punkt(v, monate.at(-1)!);
    zeile.herleitung = [
      jetzt ? fuelle(th.hHaeuser, { mit: jetzt.haeuserMitWert, gesamt: jetzt.haeuser, monat: monat(jetzt.tag) }) : "",
      jetzt?.stichtagVon ? fuelle(th.hQuelle, { von: f.datum(jetzt.stichtagVon), bis: f.datum(jetzt.stichtagBis!) }) : "",
      unvollstaendig.length ? fuelle(th.hUnvollstaendig, { liste: unvollstaendig.join(", ") }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return zeile;
  });
  const teile = zeilen1.map((z) => z.nr!);
  const gesamt: ExportZeile = { id: "1.G", art: "ergebnis", bezeichnung: ts.gesamt, werte: {}, herleitung: fuelle(ts.summeVonBis, { von: teile[0], bis: teile.at(-1)! }) };
  let luecken = 0;
  const gesamtWert = new Map<string, Decimal | null>();
  for (const tag of monate) {
    const werte = g.verwaltungen.map((v) => punkt(v, tag)?.jnkm ?? null);
    const r = summe(werte, NULL);
    const bekannt = r.luecken < werte.length;
    luecken += bekannt ? r.luecken : 0;
    gesamtWert.set(sid(tag), bekannt ? r.wert : null);
    gesamt.werte![sid(tag)] = wert(bekannt ? r.wert : null, bekannt ? { formel: { art: "summe", teile } } : {});
  }
  delta(gesamt, gesamtWert.get(erster) ?? null, gesamtWert.get(letzter) ?? null);
  if (luecken || luckenMonate.size) gesamt.bezeichnung += ` ${ts.unvollstaendig}`;
  if (luecken) gesamt.herleitung += ` · ${fuelle(ts.ohneUnbekannte, { anzahl: luecken })}`;
  zeilen1.push(gesamt);

  // ---- 2 und 3 Veränderung in % (Werte der Seite; Basis liegt teils vor dem Zeitraum) ----
  const prozente = (nr: string, titel: string, wertVon: (p: HvMonat) => Decimal | null, herleitung: string): ExportAbschnitt => ({
    id: `a${nr}`,
    nr,
    titel,
    zeilen: g.verwaltungen.map((v, i) => ({
      nr: `${nr}.${i + 1}`,
      art: "detail",
      bezeichnung: v.name,
      werte: Object.fromEntries(
        monate.map((tag) => {
          const p = punkt(v, tag);
          return [sid(tag), anteil(p ? wertVon(p) : null, { typ: "prozent" })];
        }),
      ),
      herleitung,
    })),
  });

  // ---- 4 Leerstand zum Stichtag (eigene Spalten) ----
  const spalten4: ExportSpalte[] = [
    { id: "einheiten", titel: th.einheiten, typ: "zahl" },
    { id: "leer", titel: th.leer, typ: "zahl" },
    { id: "flaeche", titel: th.flaeche, typ: "flaeche" },
    { id: "leerFlaeche", titel: th.leerFlaeche, typ: "flaeche" },
    { id: "quote", titel: th.quote, typ: "prozent" },
    { id: "entgangen", titel: th.entgangenMonat, typ: "betrag" },
    { id: "entgangenJahr", titel: th.entgangenJahr, typ: "betrag" },
  ];
  const zeilen4: ExportZeile[] = g.verwaltungen.map((v, i) => ({
    nr: `4.${i + 1}`,
    art: "detail",
    bezeichnung: v.name,
    werte: {
      einheiten: wert(dezimal(v.einheiten)),
      leer: wert(dezimal(v.leere)),
      flaeche: wert(v.flaeche),
      leerFlaeche: wert(v.leerFlaeche),
      quote: anteil(v.quote, v.quote !== null ? { formel: { art: "quotient", zaehler: "@leerFlaeche", nenner: "@flaeche" } } : {}),
      entgangen: wert(v.entgangen),
      entgangenJahr: wert(v.entgangen.times(12), { formel: { art: "produkt", faktoren: ["@entgangen", { zahl: "12" }] } }),
    },
    herleitung: [fuelle(ts.quotient, { zaehler: th.leerFlaeche, nenner: th.flaeche }), v.ohneErwartet ? fuelle(th.hOhneErwartet, { anzahl: v.ohneErwartet }) : ""].filter(Boolean).join(" · "),
  }));
  const teile4 = zeilen4.map((z) => z.nr!);
  const summe4 = (feld: "flaeche" | "leerFlaeche" | "entgangen") => g.verwaltungen.reduce((s, v) => s.plus(v[feld]), NULL);
  const flaeche4 = summe4("flaeche");
  const quote4 = flaeche4.isZero() ? null : summe4("leerFlaeche").dividedBy(flaeche4);
  const ohneErwartet = g.verwaltungen.reduce((s, v) => s + v.ohneErwartet, 0);
  zeilen4.push({
    id: "4.G",
    art: "ergebnis",
    bezeichnung: ts.gesamt + (ohneErwartet ? ` ${ts.unvollstaendig}` : ""),
    werte: {
      einheiten: wert(dezimal(g.verwaltungen.reduce((s, v) => s + v.einheiten, 0)), { formel: { art: "summe", teile: teile4 } }),
      leer: wert(dezimal(g.verwaltungen.reduce((s, v) => s + v.leere, 0)), { formel: { art: "summe", teile: teile4 } }),
      flaeche: wert(flaeche4, { formel: { art: "summe", teile: teile4 } }),
      leerFlaeche: wert(summe4("leerFlaeche"), { formel: { art: "summe", teile: teile4 } }),
      quote: wert(quote4, quote4 !== null ? { formel: { art: "quotient", zaehler: "@leerFlaeche", nenner: "@flaeche" } } : {}),
      entgangen: wert(summe4("entgangen"), { formel: { art: "summe", teile: teile4 } }),
      entgangenJahr: wert(summe4("entgangen").times(12), { formel: { art: "produkt", faktoren: ["@entgangen", { zahl: "12" }] } }),
    },
    herleitung: fuelle(ts.summeVonBis, { von: teile4[0], bis: teile4.at(-1)! }),
  });

  // ---- 5 Kennzahlen ----
  const gA = gesamtWert.get(erster) ?? null;
  const gB = gesamtWert.get(letzter) ?? null;
  const d = gesamt.werte!.delta.w;
  const dp = gesamt.werte!.deltaP.w;
  const kennzahlen: ExportZeile[] = [
    { nr: "5.1", art: "kennzahl", bezeichnung: fuelle(th.kJnkmAktuell, { monat: monat(monate.at(-1)!) }), wert: wert(gB, { typ: "betrag", ...(gB !== null ? { formel: { art: "ref", ref: `1.G@${letzter}` } } : {}) }), herleitung: fuelle(ts.ausZeile, { nr: "1.G" }) },
    ...(vorher
      ? [
          { nr: "5.2", art: "kennzahl" as const, bezeichnung: fuelle(th.kJnkmVorher, { monat: monat(monate[0]) }), wert: wert(gA, { typ: "betrag", ...(gA !== null ? { formel: { art: "ref" as const, ref: `1.G@${erster}` } } : {}) }), herleitung: fuelle(ts.ausZeile, { nr: "1.G" }) },
          { nr: "5.3", art: "kennzahl" as const, bezeichnung: th.kAenderung, berechnet: true, wert: { w: d, typ: "betrag" as const, ...(d !== null ? { formel: { art: "differenz" as const, von: "5.1", minus: ["5.2"] } } : {}) }, herleitung: fuelle(ts.differenz, { von: "5.1", minus: "5.2" }) },
          { nr: "5.4", art: "kennzahl" as const, bezeichnung: th.kAenderungProzent, berechnet: true, wert: { w: dp, typ: "prozent" as const, ...(dp !== null ? { formel: { art: "quotient" as const, zaehler: "5.3", nenner: "5.2" } } : {}) }, herleitung: fuelle(ts.quotient, { zaehler: "5.3", nenner: "5.2" }) },
        ]
      : []),
    { nr: "5.5", art: "kennzahl", bezeichnung: th.kLeerQuote, berechnet: true, wert: wert(quote4, { typ: "prozent", ...(quote4 !== null ? { formel: { art: "ref", ref: "4.G@quote" } } : {}) }), herleitung: fuelle(ts.ausZeile, { nr: "4.G" }) },
  ];

  m.abschnitte = [
    { id: "a1", nr: "1", titel: th.jnkm, zeilen: zeilen1 },
    prozente("2", th.seitBeginn, (p) => p.zumStart["12m"], th.hSeitBeginn),
    prozente("3", th.zumVorjahr, (p) => p.zumVorjahr, th.hZumVorjahr),
    { id: "a4", nr: "4", titel: th.leerstand, spalten: spalten4, bezeichnung: th.hausverwaltung, zeilen: zeilen4 },
    { id: "a5", nr: "5", titel: th.kennzahlen, zeilen: kennzahlen },
  ];
  m.aufEinenBlick = [
    { bezeichnung: fuelle(th.kJnkmAktuell, { monat: monat(monate.at(-1)!) }), ref: "5.1" },
    ...(vorher ? [{ bezeichnung: th.kAenderungProzent.replace(/^= /, ""), ref: "5.4" }] : []),
    { bezeichnung: th.kLeerQuote.replace(/^= /, ""), ref: "5.5" },
  ];
  m.diagramme = [
    {
      titel: th.diagramm,
      einheit: "€",
      art: "linie",
      x: monate.map(monat),
      reihen: g.verwaltungen.map((v) => ({ name: v.name, werte: monate.map((tag) => punkt(v, tag)?.jnkm?.toString() ?? null) })),
      bezug: { zeilen: teile, spalten: monate.map(sid) },
    },
  ];
  m.hinweise = [
    ...(luckenMonate.size ? [{ text: fuelle(th.nLuecken, { anzahl: luckenMonate.size }), luecke: true }] : []),
    ...(ohneErwartet ? [{ text: fuelle(th.hOhneErwartet, { anzahl: ohneErwartet }), luecke: true }] : []),
    { text: fuelle(th.nMonate, { datum: f.datum(g.stichtag) }) },
  ];
  m.quellen = [th.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Mietverlauf eines Hauses
// ---------------------------------------------------------------------------

export type MietverlaufGrundlage = { name: string; gesellschaft: string; verlauf: MietPunkt[]; stichtag: IsoDatum };

export function exportMietverlauf(g: MietverlaufGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tm = ts.mietverlauf;
  const m = rahmen(t, f, kopf, { blatt: tm.blatt, titel: fuelle(tm.titel, { name: g.name }), wer: [g.gesellschaft, g.name], bezeichnung: tm.stand });
  m.spalten = [
    { id: "soll", titel: tm.soll, typ: "betrag", breite: 14 },
    { id: "ist", titel: tm.ist, typ: "betrag", breite: 14 },
    { id: "delta", titel: tm.aenderung, typ: "betrag", breite: 14 },
  ];
  const zeilen: ExportZeile[] = g.verlauf.map((p, i) => {
    const vor = i > 0 ? g.verlauf[i - 1] : null;
    const d = vor && vor.sollJahr && p.sollJahr ? p.sollJahr.minus(vor.sollJahr) : null;
    return {
      nr: `1.${i + 1}`,
      art: "detail",
      bezeichnung: f.datum(p.stichtag),
      werte: {
        soll: wert(p.sollJahr),
        ist: wert(p.istJahr),
        delta: wert(d, d !== null ? { formel: { art: "differenz", von: "@soll", minus: [`1.${i}@soll`] } } : {}),
      },
      herleitung: [p.quelle, p.luecke ? tm.hLuecke : "", p.sollUnvollstaendig ? tm.hSollUnvollstaendig : "", p.istUnvollstaendig ? tm.hIstUnvollstaendig : ""].filter(Boolean).join(" · "),
    };
  });
  const mitSoll = g.verlauf.map((p, i) => ({ p, nr: `1.${i + 1}` })).filter((x) => x.p.sollJahr !== null);
  const a = mitSoll[0];
  const b = mitSoll.at(-1);
  const kennzahlen: ExportZeile[] = [];
  if (a && b && a !== b) {
    const d = b.p.sollJahr!.minus(a.p.sollJahr!);
    const q = a.p.sollJahr!.isZero() ? null : d.dividedBy(a.p.sollJahr!);
    kennzahlen.push(
      { nr: "2.1", art: "kennzahl", bezeichnung: fuelle(tm.kErster, { datum: f.datum(a.p.stichtag) }), wert: wert(a.p.sollJahr, { typ: "betrag", formel: { art: "ref", ref: `${a.nr}@soll` } }), herleitung: fuelle(ts.ausZeile, { nr: a.nr }) },
      { nr: "2.2", art: "kennzahl", bezeichnung: fuelle(tm.kLetzter, { datum: f.datum(b.p.stichtag) }), wert: wert(b.p.sollJahr, { typ: "betrag", formel: { art: "ref", ref: `${b.nr}@soll` } }), herleitung: fuelle(ts.ausZeile, { nr: b.nr }) },
      { nr: "2.3", art: "kennzahl", bezeichnung: tm.kAenderung, berechnet: true, wert: wert(d, { typ: "betrag", formel: { art: "differenz", von: "2.2", minus: ["2.1"] } }), herleitung: fuelle(ts.differenz, { von: "2.2", minus: "2.1" }) },
      { nr: "2.4", art: "kennzahl", bezeichnung: tm.kAenderungProzent, berechnet: true, wert: wert(q, { typ: "prozent", ...(q !== null ? { formel: { art: "quotient", zaehler: "2.3", nenner: "2.1" } } : {}) }), herleitung: fuelle(ts.quotient, { zaehler: "2.3", nenner: "2.1" }) },
    );
    m.aufEinenBlick = [
      { bezeichnung: fuelle(tm.kLetzter, { datum: f.datum(b.p.stichtag) }), ref: "2.2" },
      { bezeichnung: tm.kAenderungProzent.replace(/^= /, ""), ref: "2.4" },
    ];
  }
  m.abschnitte = [{ id: "a1", nr: "1", titel: tm.verlauf, zeilen }, ...(kennzahlen.length ? [{ id: "a2", nr: "2", titel: tm.kennzahlen, zeilen: kennzahlen }] : [])];
  if (g.verlauf.length > 1) {
    m.diagramme = [
      {
        titel: tm.diagramm,
        einheit: "€",
        art: "linie",
        x: g.verlauf.map((p) => f.datum(p.stichtag)),
        reihen: [
          { name: tm.soll, werte: g.verlauf.map((p) => p.sollJahr?.toString() ?? null) },
          { name: tm.ist, werte: g.verlauf.map((p) => p.istJahr?.toString() ?? null), gestrichelt: true },
        ],
      },
    ];
  }
  m.hinweise = [
    ...(g.verlauf.some((p) => p.luecke || p.sollJahr === null) ? [{ text: tm.hLuecke, luecke: true }] : []),
    { text: fuelle(tm.nVerlauf, { anzahl: g.verlauf.length, datum: f.datum(g.stichtag) }) },
  ];
  m.quellen = [tm.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Auswertungen: Verlauf der Kennzahlen
// ---------------------------------------------------------------------------

export type AuswertungVerlaufGrundlage = { ebene: string; punkte: AuswertungPunkt[]; stichtag: IsoDatum; filter: string[] };

export function exportAuswertungVerlauf(g: AuswertungVerlaufGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const ta = ts.auswertungVerlauf;
  const m = rahmen(t, f, kopf, { blatt: ta.blatt, titel: fuelle(ta.titel, { ebene: g.ebene }), wer: [g.ebene], filter: g.filter, bezeichnung: ta.stichtag });
  m.spalten = [
    { id: "haeuser", titel: ta.haeuser, typ: "zahl", breite: 8 },
    { id: "verkehrswert", titel: ta.verkehrswert, typ: "betrag", breite: 14 },
    { id: "restschuld", titel: ta.restschuld, typ: "betrag", breite: 14 },
    { id: "ltv", titel: ta.ltv, typ: "prozent", breite: 9 },
    { id: "dscr", titel: ta.dscr, typ: "faktor", breite: 8 },
    { id: "soll", titel: ta.soll, typ: "betrag", breite: 14 },
    { id: "ist", titel: ta.ist, typ: "betrag", breite: 14 },
    { id: "leerstand", titel: ta.leerstand, typ: "prozent", breite: 10 },
  ];
  const zeilen: ExportZeile[] = g.punkte.map((p, i) => ({
    nr: `1.${i + 1}`,
    art: "detail",
    bezeichnung: f.datum(p.datum),
    werte: {
      haeuser: wert(dezimal(p.haeuser)),
      verkehrswert: wert(p.verkehrswert),
      restschuld: wert(p.restschuld),
      ltv: anteil(p.ltv, p.ltv !== null && p.verkehrswert !== null && p.restschuld !== null ? { formel: { art: "quotient", zaehler: "@restschuld", nenner: "@verkehrswert" } } : {}),
      dscr: wert(p.dscr),
      soll: wert(p.sollJahr),
      ist: wert(p.istJahr),
      leerstand: anteil(p.leerstandQuote),
    },
  }));
  const mitSoll = g.punkte.map((p, i) => ({ p, nr: `1.${i + 1}` })).filter((x) => x.p.sollJahr !== null);
  const a = mitSoll[0];
  const b = mitSoll.at(-1);
  const letzter = g.punkte.at(-1);
  const letzteNr = `1.${g.punkte.length}`;
  const kennzahlen: ExportZeile[] = [];
  if (a && b && a !== b) {
    const d = b.p.sollJahr!.minus(a.p.sollJahr!);
    const q = a.p.sollJahr!.isZero() ? null : d.dividedBy(a.p.sollJahr!);
    kennzahlen.push(
      { nr: "2.1", art: "kennzahl", bezeichnung: fuelle(ta.kErster, { datum: f.datum(a.p.datum) }), wert: wert(a.p.sollJahr, { typ: "betrag", formel: { art: "ref", ref: `${a.nr}@soll` } }), herleitung: fuelle(ts.ausZeile, { nr: a.nr }) },
      { nr: "2.2", art: "kennzahl", bezeichnung: fuelle(ta.kLetzter, { datum: f.datum(b.p.datum) }), wert: wert(b.p.sollJahr, { typ: "betrag", formel: { art: "ref", ref: `${b.nr}@soll` } }), herleitung: fuelle(ts.ausZeile, { nr: b.nr }) },
      { nr: "2.3", art: "kennzahl", bezeichnung: ta.kAenderung, berechnet: true, wert: wert(d, { typ: "betrag", formel: { art: "differenz", von: "2.2", minus: ["2.1"] } }), herleitung: fuelle(ts.differenz, { von: "2.2", minus: "2.1" }) },
      { nr: "2.4", art: "kennzahl", bezeichnung: ta.kAenderungProzent, berechnet: true, wert: wert(q, { typ: "prozent", ...(q !== null ? { formel: { art: "quotient", zaehler: "2.3", nenner: "2.1" } } : {}) }), herleitung: fuelle(ts.quotient, { zaehler: "2.3", nenner: "2.1" }) },
    );
  }
  if (letzter) {
    kennzahlen.push(
      { nr: "2.5", art: "kennzahl", bezeichnung: fuelle(ta.kLtv, { datum: f.datum(letzter.datum) }), wert: anteil(letzter.ltv, { typ: "prozent", ...(letzter.ltv !== null ? { formel: { art: "ref", ref: `${letzteNr}@ltv` } } : {}) }), herleitung: fuelle(ts.ausZeile, { nr: letzteNr }) },
      { nr: "2.6", art: "kennzahl", bezeichnung: fuelle(ta.kDscr, { datum: f.datum(letzter.datum) }), wert: wert(letzter.dscr, { typ: "faktor", ...(letzter.dscr !== null ? { formel: { art: "ref", ref: `${letzteNr}@dscr` } } : {}) }), herleitung: fuelle(ts.ausZeile, { nr: letzteNr }) },
    );
    m.aufEinenBlick = [
      ...(b ? [{ bezeichnung: fuelle(ta.kLetzter, { datum: f.datum(b.p.datum) }), ref: "2.2" }] : []),
      { bezeichnung: fuelle(ta.kLtv, { datum: f.datum(letzter.datum) }), ref: "2.5" },
      { bezeichnung: fuelle(ta.kDscr, { datum: f.datum(letzter.datum) }), ref: "2.6" },
    ];
  }
  m.abschnitte = [{ id: "a1", nr: "1", titel: ta.verlauf, zeilen }, ...(kennzahlen.length ? [{ id: "a2", nr: "2", titel: ta.kennzahlen, zeilen: kennzahlen }] : [])];
  if (g.punkte.length > 1) {
    m.diagramme = [
      {
        titel: ta.diagramm,
        einheit: "€",
        art: "linie",
        x: g.punkte.map((p) => f.datum(p.datum)),
        reihen: [
          { name: ta.soll, werte: g.punkte.map((p) => p.sollJahr?.toString() ?? null) },
          { name: ta.ist, werte: g.punkte.map((p) => p.istJahr?.toString() ?? null), gestrichelt: true },
        ],
      },
    ];
  }
  m.hinweise = [{ text: ta.nVerlauf }];
  m.quellen = [ta.quellen];
  return mitAbkuerzungen(m, t);
}
