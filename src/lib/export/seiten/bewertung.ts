/**
 * Seiten-Export Paket „Bewertung“: `exportBewertung` (/bewertung).
 * 1 … n je Gesellschaft die Häuser mit aktuellem Wert, letztem Gutachten (Verkehrs-, Boden-, Gebäudewert),
 * Vorgutachten und Veränderung (Formel); danach Gesamt, „Wert je Jahresende“ (Zeitreihe mit Δ gleicher
 * Bestand und Diagramm), „Je Portfolio“ und die Kennzahlen wie die Kacheln.
 * Werte wie auf der Seite (`bewerteHaus`, `portfolioStand`, `portfolioJahre`); nichts geschätzt.
 * Außerdem `exportRefinanzierung` (/refinanzierung): Maturity Wall je Jahr mit Diagramm und Kredite im Vorlauf je Phase.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { HausBewertung, PortfolioJahr, PortfolioStand, Teilsumme } from "@/lib/bewertung";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppiere, zwischensumme } from "./finanzierung";
import { gesamtAus, kennzahl } from "./kreditlisten";
import { anteil, datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type BewertungExportHaus = { haus: string; gesellschaft: string; b: HausBewertung };

export type BewertungGrundlage = {
  haeuser: BewertungExportHaus[];
  stand: PortfolioStand;
  jahre: PortfolioJahr[];
  portfolios: Array<{ name: string; stand: PortfolioStand }>;
  /** letztes abgeschlossenes Jahr mit Vorjahresvergleich (Kachel) */
  letztesJahr: PortfolioJahr | null;
};

/** Teilsumme als Zelle: Summe der bekannten Werte; ohne Wert unbekannt. */
const teil = (s: Teilsumme): ExportWert => wert(s.summe);
const zaehlung = (s: Teilsumme, t: Texte) => fuelle(t.bewertung.vonHaeusern, { bekannt: s.bekannt, gesamt: s.gesamt });

export function exportBewertung(g: BewertungGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.bewertungExport;
  const tb = t.bewertung;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, bezeichnung: tx.haus });
  m.spalten = [
    { id: "aktuell", titel: tx.aktuell, typ: "betrag", breite: 14 },
    { id: "aktuellStichtag", titel: tx.aktuellStichtag, typ: "datum", breite: 11 },
    { id: "gutachten", titel: tx.gutachten, typ: "betrag", breite: 14 },
    { id: "gutachtenStichtag", titel: tx.gutachtenStichtag, typ: "datum", breite: 11 },
    { id: "boden", titel: tx.boden, typ: "betrag", breite: 13 },
    { id: "gebaeude", titel: tx.gebaeude, typ: "betrag", breite: 13 },
    { id: "vorgutachten", titel: tx.vorgutachten, typ: "betrag", breite: 14 },
    { id: "veraenderung", titel: tx.veraenderung, typ: "betrag", breite: 13 },
    { id: "veraenderungProzent", titel: tx.veraenderungProzent, typ: "prozent", breite: 10 },
    { id: "marktwert", titel: tx.marktwert, typ: "betrag", breite: 13 },
  ];
  const SUMMEN = ["aktuell", "gutachten", "boden", "gebaeude", "vorgutachten", "veraenderung", "marktwert"] as const;
  const zahl = (b: HausBewertung, sid: string): Decimal | null => {
    switch (sid) {
      case "aktuell":
        return b.aktuell?.wert ?? null;
      case "gutachten":
        return b.letztes?.verkehrswert ?? null;
      case "boden":
        return b.letztes ? b.letztes.bodenwert : null;
      case "gebaeude":
        return b.letztes ? b.gebaeude.wert : null;
      case "vorgutachten":
        return b.vorher?.verkehrswert ?? null;
      case "veraenderung":
        return b.veraenderung;
      default:
        return b.marktwert?.wert ?? null;
    }
  };
  // Häuser ohne Gutachten, Vorgutachten oder Marktwert zeigen auf der Seite „–“ in den abhängigen Spalten:
  // kein Wert und keine Lücke. Lücke ist nur ein fehlender aktueller Wert, ein fehlendes Gutachten oder ein
  // fehlender Boden-/Gebäudewert im vorhandenen Gutachten.
  const teilDerSumme = (b: HausBewertung, sid: string) =>
    sid === "aktuell" || sid === "gutachten" ? true : sid === "boden" || sid === "gebaeude" ? !!b.letztes : sid === "marktwert" ? !!b.marktwert : !!b.vorher;
  const werte = (liste: BewertungExportHaus[], sid: string) => liste.filter((h) => teilDerSumme(h.b, sid)).map((h) => zahl(h.b, sid));

  const gruppen = gruppiere(g.haeuser, (h) => h.gesellschaft);
  const abschnitte: ExportAbschnitt[] = gruppen.map((gr, gi) => {
    const n = String(gi + 1);
    const detail: ExportZeile[] = gr.liste.map((h, i) => {
      const b = h.b;
      const leer = text("–");
      return {
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: h.haus,
        werte: {
          aktuell: wert(b.aktuell?.wert),
          aktuellStichtag: b.aktuell ? datum(b.aktuell.stichtag) : leer,
          gutachten: b.letztes ? wert(b.letztes.verkehrswert) : text(tb.keinGutachten),
          gutachtenStichtag: b.letztes ? datum(b.letztes.stichtag) : leer,
          boden: b.letztes ? wert(b.letztes.bodenwert) : leer,
          gebaeude: b.letztes ? wert(b.gebaeude.wert) : leer,
          vorgutachten: b.vorher ? wert(b.vorher.verkehrswert) : text(tb.keinVorgutachten),
          veraenderung: b.veraenderung && b.letztes && b.vorher ? wert(b.veraenderung, { formel: { art: "differenz", von: "@gutachten", minus: ["@vorgutachten"] } }) : leer,
          veraenderungProzent: b.veraenderungProzent && b.vorher ? anteil(b.veraenderungProzent, { formel: { art: "quotient", zaehler: "@veraenderung", nenner: "@vorgutachten" } }) : leer,
          marktwert: b.marktwert ? wert(b.marktwert.wert) : leer,
        },
        herleitung: [
          b.aktuell ? `${b.aktuell.art === "gutachten" ? t.gutachten.titel : tb.marktwert}: ${b.aktuell.quelle ?? t.allgemein.unbekannt}` : "",
          b.gebaeude.art === "abgeleitet" ? tx.abgeleitet : "",
          b.marktwert ? `${tb.marktwert} ${f.datum(b.marktwert.stichtag)}${b.marktwert.quelle ? ` ${b.marktwert.quelle}` : ""}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, [...SUMMEN], (sid) => werte(gr.liste, sid), t);
    return { id: `a${n}`, nr: n, titel: gr.name, zeilen: [...detail, zs] };
  });
  if (abschnitte.length) {
    const gesamt = gesamtAus(abschnitte, [...SUMMEN], (sid) => werte(g.haeuser, sid), t);
    abschnitte.push({ id: "aG", nr: String(abschnitte.length + 1), titel: ts.gesamt.replace(/^= /, ""), zeilen: [gesamt] });
  }

  // Wert je Jahresende (Zeitreihe; Δ gleicher Bestand wie die Seite, daher ohne Formel)
  const spaltenJahre: ExportSpalte[] = [
    { id: "wert", titel: tx.wert, typ: "betrag", breite: 14 },
    { id: "dWert", titel: tx.dWert, typ: "betrag", breite: 11 },
    { id: "boden", titel: tx.boden, typ: "betrag", breite: 14 },
    { id: "dBoden", titel: tx.dBoden, typ: "betrag", breite: 11 },
    { id: "gebaeude", titel: tx.gebaeude, typ: "betrag", breite: 13 },
    { id: "dGebaeude", titel: tx.dGebaeude, typ: "betrag", breite: 13 },
    { id: "haeuser", titel: tx.haeuser, typ: "text", breite: 14 },
    { id: "stichtage", titel: tx.stichtage, typ: "text", breite: 13 },
  ];
  const spanne = (s: PortfolioStand) => (s.stichtageVon && s.stichtageBis ? (s.stichtageVon === s.stichtageBis ? f.datum(s.stichtageVon) : fuelle(tb.stichtage, { von: f.datum(s.stichtageVon), bis: f.datum(s.stichtageBis) })) : "–");
  if (g.jahre.length) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aJ",
      nr: n,
      titel: tx.jahre,
      spalten: spaltenJahre,
      bezeichnung: tx.jahr,
      zeilen: g.jahre.map((j, i) => ({
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: f.datum(j.stichtag),
        werte: {
          wert: teil(j.wert),
          dWert: wert(j.vorjahr?.wert?.differenz),
          boden: teil(j.bodenwert),
          dBoden: wert(j.vorjahr?.bodenwert?.differenz),
          gebaeude: teil(j.gebaeudewert),
          dGebaeude: wert(j.vorjahr?.gebaeudewert?.differenz),
          haeuser: { w: zaehlung(j.wert, t) },
          stichtage: { w: spanne(j) },
        },
        herleitung: [!j.wert.vollstaendig || !j.bodenwert.vollstaendig || !j.gebaeudewert.vollstaendig ? tb.unvollstaendig : "", j.vorjahr?.wert ? fuelle(tb.vorjahrHaeuser, { anzahl: j.vorjahr.wert.haeuser }) : ""].filter(Boolean).join(" · "),
      })),
    });
    m.diagramme = [
      {
        titel: tb.diagrammJahre.replace(/ \(€\)$/, ""),
        einheit: "€",
        art: "linie",
        x: g.jahre.map((j) => String(j.jahr)),
        reihen: [
          { name: tb.diagrammSumme, werte: g.jahre.map((j) => j.wert.summe?.toString() ?? null) },
          { name: tb.diagrammBoden, werte: g.jahre.map((j) => j.bodenwert.summe?.toString() ?? null), gestrichelt: true },
          { name: tb.diagrammGebaeude, werte: g.jahre.map((j) => j.gebaeudewert.summe?.toString() ?? null), gestrichelt: true },
        ],
      },
    ];
  }

  // Je Portfolio
  if (g.portfolios.length > 1) {
    const n = String(abschnitte.length + 1);
    abschnitte.push({
      id: "aP",
      nr: n,
      titel: tx.portfolios,
      spalten: [
        { id: "wert", titel: tx.wert, typ: "betrag", breite: 14 },
        { id: "boden", titel: tx.boden, typ: "betrag", breite: 11 },
        { id: "gebaeude", titel: tx.gebaeude, typ: "betrag", breite: 14 },
        { id: "haeuser", titel: tx.haeuser, typ: "text", breite: 11 },
        { id: "stichtage", titel: tx.stichtage, typ: "text", breite: 13 },
      ],
      bezeichnung: tb.portfolio,
      zeilen: g.portfolios.map((p, i) => ({
        nr: `${n}.${i + 1}`,
        art: "detail",
        bezeichnung: p.name,
        werte: { wert: teil(p.stand.wert), boden: teil(p.stand.bodenwert), gebaeude: teil(p.stand.gebaeudewert), haeuser: { w: zaehlung(p.stand.wert, t) }, stichtage: { w: spanne(p.stand) } },
      })),
    });
  }

  // Kennzahlen wie die Kacheln (Stand bis zum Stichtag, Häuser ab Kaufdatum)
  const nK = String(abschnitte.length + 1);
  const unv = (s: Teilsumme) => (s.vollstaendig ? "" : ` ${ts.unvollstaendig}`);
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kWert + unv(g.stand.wert), { ...teil(g.stand.wert), typ: "betrag" }, `${tx.hStand} · ${zaehlung(g.stand.wert, t)} · ${spanne(g.stand)}`),
    kennzahl(`${nK}.2`, tx.kBoden + unv(g.stand.bodenwert), { ...teil(g.stand.bodenwert), typ: "betrag" }, zaehlung(g.stand.bodenwert, t)),
    kennzahl(`${nK}.3`, tx.kGebaeude + unv(g.stand.gebaeudewert), { ...teil(g.stand.gebaeudewert), typ: "betrag" }, [zaehlung(g.stand.gebaeudewert, t), g.stand.gebaeudewert.abgeleitet ? fuelle(tb.abgeleitetAnzahl, { anzahl: g.stand.gebaeudewert.abgeleitet }) : ""].filter(Boolean).join(" · ")),
    kennzahl(`${nK}.4`, tx.kGutachten, { w: zaehlung(g.stand.verkehrswertGutachten, t), typ: "text" }),
  ];
  const lj = g.letztesJahr;
  if (lj?.vorjahr?.wert) kz.push(kennzahl(`${nK}.5`, fuelle(tx.kVorjahr, { vorjahr: String(lj.jahr - 1), jahr: String(lj.jahr) }), { ...wert(lj.vorjahr.wert.differenz), typ: "betrag" }, fuelle(tb.vorjahrHaeuser, { anzahl: lj.vorjahr.wert.haeuser })));
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.filter((z) => z.wert!.typ !== "text").map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  const ohne = g.stand.wert.gesamt - g.stand.wert.bekannt;
  m.hinweise = [
    ...(ohne ? [{ text: fuelle(tx.nLuecke, { anzahl: ohne }), luecke: true }] : []),
    { text: tb.stichtageHinweis },
    { text: tb.jahreHinweis },
    { text: `${tb.kachelGebaeude}: ${tb.gebaeudeFormel}` },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

// ---------------------------------------------------------------------------
// Refinanzierung (/refinanzierung)
// ---------------------------------------------------------------------------

export type RefinanzierungFallExport = {
  kredit: string;
  unter: string;
  phase: string;
  ereignis: string;
  datum: IsoDatum;
  monate: number;
  /** belegte Restschuld; null ohne Beleg, „nicht ausgezahlt“ als Text */
  restschuld: Decimal | null;
  nichtAusgezahlt: boolean;
  saldoVom: IsoDatum | null;
  quelle: string | null;
  /** Zinssatz in % (App), null = unbekannt */
  zinssatz: Decimal | null;
  unterlagenOffen: number | null;
  faellig24: boolean;
  dringend: boolean;
  ueber: boolean;
};

export type RefinanzierungWandExport = { jahr: string; name: string; anzahl: number; zinsbindung: number; kreditende: number; restschuld: Decimal; ohneBeleg: number };

export function exportRefinanzierung(g: { wand: RefinanzierungWandExport[]; faelle: RefinanzierungFallExport[]; unterlagen: boolean }, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.refinanzierungExport;
  const tr = t.refinanzierung;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, bezeichnung: tx.bezeichnung });
  const spaltenFaelle: ExportSpalte[] = [
    { id: "unter", titel: tx.gesellschaft, typ: "text", breite: 26 },
    { id: "ereignis", titel: tx.ereignis, typ: "text", breite: 16 },
    { id: "datum", titel: tx.datum, typ: "datum", breite: 11 },
    { id: "monate", titel: tx.monate, typ: "zahl", breite: 8 },
    { id: "restschuld", titel: tx.restschuld, typ: "betrag", breite: 14 },
    { id: "saldoVom", titel: tx.saldoVom, typ: "datum", breite: 11 },
    { id: "zinssatz", titel: tx.zinssatz, typ: "zins", breite: 9 },
    ...(g.unterlagen ? [{ id: "unterlagen", titel: tx.unterlagen, typ: "zahl" as const, breite: 9 }] : []),
  ];
  const abschnitte: ExportAbschnitt[] = [];
  // 1 Maturity Wall
  const wand = g.wand.filter((w) => w.anzahl > 0);
  if (wand.length) {
    const detail: ExportZeile[] = wand.map((w, i) => ({
      nr: `1.${i + 1}`,
      art: "detail",
      bezeichnung: w.name,
      werte: { anzahl: wert(dezimal(w.anzahl)), zinsbindung: wert(dezimal(w.zinsbindung)), kreditende: wert(dezimal(w.kreditende)), restschuld: wert(w.restschuld), ohneBeleg: wert(dezimal(w.ohneBeleg)) },
      herleitung: w.ohneBeleg ? fuelle(tr.unvollstaendig, { anzahl: w.ohneBeleg }) : "",
    }));
    const zs = zwischensumme("1.S", fuelle(ts.summe, { name: tx.wand }), detail, ["anzahl", "zinsbindung", "kreditende", "restschuld", "ohneBeleg"], (sid) => wand.map((w) => (sid === "restschuld" ? w.restschuld : dezimal(w[sid as "anzahl"]))), t);
    if (wand.some((w) => w.ohneBeleg)) zs.bezeichnung += ` ${ts.unvollstaendig}`;
    abschnitte.push({
      id: "aW",
      nr: "1",
      titel: tx.wand,
      bezeichnung: tx.jahr,
      spalten: [
        { id: "anzahl", titel: tx.anzahl, typ: "zahl", breite: 26 },
        { id: "zinsbindung", titel: tx.zinsbindung, typ: "zahl", breite: 16 },
        { id: "kreditende", titel: tx.kreditende, typ: "zahl", breite: 11 },
        { id: "ohneBeleg", titel: tx.ohneBeleg, typ: "zahl", breite: 8 },
        { id: "restschuld", titel: tx.restschuld, typ: "betrag", breite: 14 },
      ],
      zeilen: [...detail, zs],
    });
    const kalender = g.wand.filter((w) => /^\d{4}$/.test(w.jahr));
    m.diagramme = [{ titel: tr.wand.replace(/ \(.*\)$/, ""), einheit: "€", art: "saeulen", x: kalender.map((w) => w.jahr), reihen: [{ name: tx.restschuld, werte: kalender.map((w) => w.restschuld.toString()) }] }];
  }
  // 2 … Fälle je Phase
  const gruppen = gruppiere(g.faelle, (x) => x.phase);
  for (const gr of gruppen) {
    const n = String(abschnitte.length + 1);
    const detail: ExportZeile[] = gr.liste.map((x, i) => ({
      nr: `${n}.${i + 1}`,
      art: "detail",
      bezeichnung: x.kredit,
      werte: {
        unter: { w: x.unter },
        ereignis: { w: x.ereignis },
        datum: datum(x.datum),
        monate: wert(dezimal(x.monate)),
        restschuld: x.nichtAusgezahlt ? text(ts.kredite.nichtAusgezahlt) : wert(x.restschuld),
        saldoVom: x.saldoVom ? datum(x.saldoVom) : text("–"),
        zinssatz: anteil(x.zinssatz),
        ...(g.unterlagen ? { unterlagen: x.unterlagenOffen === null ? text("–") : wert(dezimal(x.unterlagenOffen)) } : {}),
      },
      herleitung: x.quelle ?? (x.restschuld === null && !x.nichtAusgezahlt ? t.herleitung.restschuldUnbekannt : ""),
    }));
    const zs = zwischensumme(`${n}.S`, fuelle(ts.summe, { name: gr.name }), detail, ["restschuld"], () => gr.liste.filter((x) => !x.nichtAusgezahlt).map((x) => x.restschuld), t);
    abschnitte.push({ id: `a${n}`, nr: n, titel: `${tx.faelle}: ${gr.name}`, spalten: spaltenFaelle, bezeichnung: tx.bezeichnung, zeilen: [...detail, zs] });
  }
  // Kennzahlen wie die Kacheln
  const nK = String(abschnitte.length + 1);
  const belegt = (liste: RefinanzierungFallExport[]) => liste.reduce((s, x) => (x.restschuld && !x.nichtAusgezahlt ? s.plus(x.restschuld) : s), dezimal(0));
  const f24 = g.faelle.filter((x) => x.faellig24);
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tx.kFaellig, { w: String(f24.length), typ: "zahl" }),
    kennzahl(`${nK}.2`, tx.kFaelligSumme, { w: belegt(f24).toString(), typ: "betrag" }, fuelle(tr.summeUnter, { betrag: f.betragGanz(belegt(f24)) })),
    kennzahl(`${nK}.3`, tx.kDringend, { w: String(g.faelle.filter((x) => x.dringend).length), typ: "zahl" }),
    kennzahl(`${nK}.4`, tx.kUeber, { w: String(g.faelle.filter((x) => x.ueber).length), typ: "zahl" }),
    ...(g.unterlagen ? [kennzahl(`${nK}.5`, tx.kUnterlagen, { w: String(g.faelle.reduce((s, x) => s + (x.unterlagenOffen ?? 0), 0)), typ: "zahl" })] : []),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.slice(0, 4).map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  const ohne = g.faelle.filter((x) => x.restschuld === null && !x.nichtAusgezahlt).length;
  m.hinweise = [...(ohne ? [{ text: fuelle(tx.nOhneBeleg, { anzahl: ohne }), luecke: true }] : []), { text: tr.wandHinweis }, { text: tr.faelleHinweis }];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
