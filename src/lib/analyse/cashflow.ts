/**
 * Cashflow-Analyse (Prompt 10, Abschnitt 5.4). Zwei Sichten, nichts wird geschätzt:
 *
 * Sicht A „Rechenweg“:
 *  1 Ertrag aus dem Bestand (Bestandsdaten je Monatsende, Monatswerte summiert): Soll-NKM bei
 *    Vollvermietung → − Leerstand → Soll-NKM vermietet → − Abweichung Ist → Ist-NKM → − Bewirtschaftung → NOI.
 *    Rückstände als Stand Anfang/Ende (Vertragsmiete ist kein Zahlungseingang).
 *  2 Zahlungen der Gesellschaft (Gesellschaftskonto, src/lib/gesellschaftskonto.ts): HV-Ausschüttungen
 *    + sonstige Einnahmen − Kosten der Gesellschaft = operativer Cashflow − Zinsen − Tilgung = Cashflow
 *    nach Kapitaldienst − Sondertilgung − Investitionen + Kreditauszahlungen + Einlagen − Ausschüttungen
 *    = Veränderung der Liquidität (rechnerisch); Abgleich mit den belegten Kontoständen, nicht erklärte
 *    Differenz getrennt.
 * Sicht B „Kapitalflussrechnung laut Abschluss“ (DRS 21) nur mit erfasstem Geschäftsjahr, nur Summen.
 * Dazu Monatstabelle, Vorschau zwölf Monate (Fortschreibung wie Monatsende-Übersicht), ausschüttungs-
 * fähiger Betrag (Hinweis) und Kennzahlen. Reine Funktionen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, AnalyseAngaben, Block, BerichtDiagramm, Zelle } from "../bericht";
import { monatsende, monatsNummer, type IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import {
  belegtImMonat,
  durchschnittJeArt,
  fehlendeKreditbuchungen,
  hvZufluss,
  kontoverlauf,
  projektion,
  type Bankstand,
  type Bewegung,
  type BewegungsArt,
  type HvAusschuettung,
  type PlanDaten,
} from "../gesellschaftskonto";
import type { Kennzahlen } from "../kennzahlen";
import type { KreditDaten, ReferenzWert } from "../kredit";
import type { Ereignis } from "./ereignisse";
import type { Fakt, FaktenSammler } from "./fakten";

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((s, x) => s.plus(x), NULL);

export interface CashflowGesellschaft {
  id: string;
  name: string;
  staende: Bankstand[];
  bewegungen: Bewegung[];
  ausschuettungen: HvAusschuettung[];
  positionen: PlanDaten[];
  kredite: KreditDaten[];
  mindestliquiditaet: Decimal | null;
  zuflussJeQuartal: Decimal | null;
}

export interface Abschlusszahlen {
  gesellschaft: string;
  jahr: number;
  ende: IsoDatum;
  entwurf: boolean;
  quelle: string;
  laufend: Decimal | null;
  investition: Decimal | null;
  finanzierung: Decimal | null;
  liquideMittel: Decimal | null;
}

export interface CashflowEingabe {
  angaben: AnalyseAngaben;
  /** Kennzahlen je Monatsende im Zeitraum (aufsteigend) und zum Monatsende davor */
  bestand: Array<{ ende: IsoDatum; k: Kennzahlen }>;
  /** Mietrückstände zum Stichtag: nur bekannt, wenn der Stichtag höchstens 45 Tage zurückliegt (keine Rückstandshistorie) */
  rueckstand: { wert: Decimal | null; fehlt: string | null };
  /** alle gewählten Gesellschaften (auch ohne Kontodaten) */
  gesellschaften: Array<{ id: string; name: string }>;
  konten: CashflowGesellschaft[];
  referenzwerte: ReferenzWert[];
  abschluesse: Abschlusszahlen[];
  ereignisse: Ereignis[];
  notizen: Array<{ text: string; quelle: string; datum: IsoDatum }>;
  /** eingezahltes Kapital (Einlagen − Rückzahlungen) bis zum Stichtag; null = keine Kapitalkonten */
  kapitalEingezahlt: Decimal | null;
  kennzahlen: Kennzahlen;
}

/** Zeilen-Arten im Rechenweg 2 und ihre Richtung */
const ZAHLUNGEN: Array<{ schluessel: string; arten: BewegungsArt[]; vorzeichen: 1 | -1 }> = [
  { schluessel: "hv", arten: ["HV_AUSSCHUETTUNG"], vorzeichen: 1 },
  { schluessel: "einnahmen", arten: ["SONSTIGE_EINNAHME"], vorzeichen: 1 },
  { schluessel: "kosten", arten: ["STEUER", "STEUERBERATER", "AM_FEE", "BANKGEBUEHR", "KREDITGEBUEHR", "SONSTIGE_AUSGABE"], vorzeichen: -1 },
  { schluessel: "zins", arten: ["ZINS"], vorzeichen: -1 },
  { schluessel: "tilgung", arten: ["TILGUNG"], vorzeichen: -1 },
  { schluessel: "sondertilgung", arten: ["SONDERTILGUNG"], vorzeichen: -1 },
  { schluessel: "capex", arten: ["INVESTITION"], vorzeichen: -1 },
  { schluessel: "auszahlung", arten: ["KREDIT_AUSZAHLUNG"], vorzeichen: 1 },
  { schluessel: "einlage", arten: ["EINLAGE"], vorzeichen: 1 },
  { schluessel: "ausschuettung", arten: ["AUSSCHUETTUNG"], vorzeichen: -1 },
];

/** Summe der Bewegungen der Arten im Zeitraum, mit Vorzeichen der Zeile. */
function fluss(konten: CashflowGesellschaft[], arten: BewegungsArt[], vorzeichen: 1 | -1, von: IsoDatum, bis: IsoDatum): Decimal {
  const s = summe(konten.flatMap((g) => g.bewegungen.filter((b) => arten.includes(b.art) && b.datum >= von && b.datum <= bis).map((b) => b.betrag)));
  return vorzeichen === 1 ? s : s.negated();
}

/** Belegter Kontostand aller Gesellschaften zum Ende des Monats m; null, sobald einer fehlt. */
export function kontostand(konten: Array<Pick<CashflowGesellschaft, "name" | "staende">>, m: number): { wert: Decimal | null; fehlen: string[]; stichtag: IsoDatum | null } {
  const teile = konten.map((g) => ({ g, s: belegtImMonat(g.staende, m).stand }));
  const fehlen = teile.filter((x) => !x.s).map((x) => x.g.name);
  if (konten.length === 0 || fehlen.length) return { wert: null, fehlen: konten.length ? fehlen : [], stichtag: null };
  return { wert: summe(teile.map((x) => x.s!.betrag)), fehlen: [], stichtag: teile.map((x) => x.s!.stichtag).sort().at(-1)! };
}

const anzahlMonate = (von: IsoDatum, bis: IsoDatum) => monatsNummer(bis) - monatsNummer(von) + 1;

/** Zelle aus einem Fakt (Text, Rohwert, Herleitung als ⓘ). */
const zelleAus = (x: Fakt, o: Partial<Zelle> = {}): Zelle => ({
  text: x.text,
  typ: x.typ === "prozentpunkte" ? "zahl" : x.typ,
  roh: x.roh,
  ...(x.roh === null ? { unbekannt: true } : {}),
  hinweis: [x.id, x.herleitung, x.roh === null ? x.fehlt : null].filter(Boolean).join(": "),
  ...(x.stichtag ? { stichtag: x.stichtag } : {}),
  ...(x.quelle ? { quelle: x.quelle } : {}),
  ...o,
});

/**
 * Baut die Abschnitte der Cashflow-Analyse; Fakten landen im Sammler, Lücken in der Rückgabe.
 */
/** Kernwerte des Cashflows für Kurzfassungen (Gesellschafterbericht): Fakten aus Rechenweg und ausschüttungsfähigem Betrag */
export interface CashflowKern {
  kontoAnfang: Fakt;
  nachKapitaldienst: Fakt;
  einlage: Fakt;
  ausschuettung: Fakt;
  veraenderung: Fakt;
  kontoEnde: Fakt;
  nichtErklaert: Fakt;
  ausschuettungsfaehig: Fakt;
}

export function baueCashflow(e: CashflowEingabe, s: FaktenSammler, t: Texte, f: Formatierer): { abschnitte: Map<string, Abschnitt>; luecken: Array<{ abschnitt: string; text: string }>; kern: CashflowKern } {
  const tc = t.analysen.cashflow;
  const titel = t.analysen.abschnitte;
  const { von, bis } = e.angaben.zeitraum;
  const zeitraum = `${f.datum(von)} – ${f.datum(bis)}`;
  const luecken: Array<{ abschnitt: string; text: string }> = [];
  const abschnitte = new Map<string, Abschnitt>();
  const ohneKonto = e.gesellschaften.filter((g) => !e.konten.some((k) => k.id === g.id));
  const mVon = monatsNummer(von);
  const mBis = monatsNummer(bis);
  const monate = anzahlMonate(von, bis);

  // ── Sicht A: Rechenweg ────────────────────────────────────────────────
  const rechenweg = (() => {
    const id = "cashflowRechenweg";
    const T = titel[id];
    const bloecke: Block[] = [{ art: "text", text: fuelle(tc.rechenwegHinweis, { zeitraum }), ton: "hinweis" }];

    // 1 Ertrag aus dem Bestand
    const sum = (w: (k: Kennzahlen) => Decimal | null) => {
      const werte = e.bestand.map((x) => w(x.k));
      return werte.some((x) => x === null) || werte.length === 0 ? null : summe(werte as Decimal[]);
    };
    const mieteVoll = e.bestand.every((x) => x.k.luecken.miete.fehlend === 0);
    const erwartetVoll = e.bestand.every((x) => x.k.luecken.erwarteteMiete.fehlend === 0);
    const sollVoll = sum((k) => k.sollMonat.plus(k.erwartetLeerMonat));
    const leer = sum((k) => k.erwartetLeerMonat);
    const sollVermietet = sum((k) => k.sollMonat);
    const ist = sum((k) => k.istMonat);
    const noi = sum((k) => (k.noi === null ? null : k.noi.dividedBy(12)));
    const bewirtschaftung = ist !== null && noi !== null ? ist.minus(noi) : null;
    const basis = { zeitraum, quelle: tc.quellen.bestand, nachtragen: "/fehlende-daten" };
    const a = [
      s.wert(id, tc.zeilen.sollVoll, sollVoll, "betrag", { ...basis, herleitung: tc.herleitungen.sollVoll }),
      s.wert(id, tc.zeilen.leerstand, leer === null ? null : leer.negated(), "betrag", { ...basis, herleitung: tc.herleitungen.leerstand, fehlt: tc.fehlt.erwarteteMiete }),
      s.wert(id, tc.zeilen.sollVermietet, sollVermietet, "betrag", { ...basis, herleitung: tc.herleitungen.sollVermietet }),
      s.wert(id, tc.zeilen.abweichungIst, sollVermietet !== null && ist !== null ? ist.minus(sollVermietet) : null, "betrag", { ...basis, herleitung: tc.herleitungen.abweichungIst }),
      s.wert(id, tc.zeilen.ist, ist, "betrag", { ...basis, herleitung: tc.herleitungen.ist, fehlt: tc.fehlt.miete }),
      s.wert(id, tc.zeilen.bewirtschaftung, bewirtschaftung === null ? null : bewirtschaftung.negated(), "betrag", { ...basis, herleitung: tc.herleitungen.bewirtschaftung, fehlt: tc.fehlt.bewirtschaftung }),
      s.wert(id, tc.zeilen.noi, noi, "betrag", { ...basis, herleitung: tc.herleitungen.noi, fehlt: tc.fehlt.bewirtschaftung }),
    ];
    if (!erwartetVoll) {
      for (const i of [0, 1]) a[i].text = `${a[i].text}*`;
      luecken.push({ abschnitt: T, text: `${tc.zeilen.leerstand}: ${tc.fehlt.erwarteteMiete}` });
    }
    if (!mieteVoll) {
      a[4].text = `${a[4].text}*`;
      luecken.push({ abschnitt: T, text: tc.mieteUnvollstaendig });
    }
    if (noi === null) luecken.push({ abschnitt: T, text: `${tc.zeilen.noi}: ${tc.fehlt.bewirtschaftung}` });
    const rueck = [
      s.wert(id, tc.zeilen.rueckstandEnde, e.rueckstand.wert, "betrag", { stichtag: bis, quelle: tc.quellen.miete, herleitung: tc.herleitungen.rueckstand, fehlt: e.rueckstand.fehlt ?? tc.fehlt.miete }),
    ];
    const zw = [2, 4, 6];
    bloecke.push({
      art: "tabelle",
      titel: tc.teil1,
      spalten: [{ titel: tc.spalten.position }, { titel: tc.spalten.betrag, typ: "betrag" }],
      zeilen: [...a, ...rueck].map((x) => [{ text: x.bezeichnung }, zelleAus(x)]),
      zeilenArt: [...a.map((_, i) => (i === 6 ? ("ergebnis" as const) : zw.includes(i) ? ("zwischensumme" as const) : null)), null],
    });
    bloecke.push({ art: "text", text: tc.vertragNichtZahlung, ton: "hinweis" });

    // 2 Zahlungen der Gesellschaft
    const w: Record<string, Fakt> = {};
    const zbasis = { zeitraum, quelle: tc.quellen.konto };
    // Kapitaldienst unvollständig, wenn fällige Raten ohne Bankbuchung sind
    const fehlendeBuchungen = e.konten.flatMap((g) => fehlendeKreditbuchungen(g.kredite, e.referenzwerte, bis, mVon, mBis));
    for (const z of ZAHLUNGEN) {
      const name = tc.zeilen[z.schluessel as keyof typeof tc.zeilen];
      w[z.schluessel] = s.wert(id, name, e.konten.length ? fluss(e.konten, z.arten, z.vorzeichen, von, bis) : null, "betrag", { ...zbasis, herleitung: fuelle(tc.herleitungen.fluss, { arten: z.arten.map((x) => tc.arten[x]).join(", ") }), fehlt: tc.fehlt.konto });
    }
    if (fehlendeBuchungen.length) {
      for (const k of ["zins", "tilgung"]) w[k].text = `${w[k].text}*`;
      luecken.push({ abschnitt: T, text: fuelle(tc.buchungenFehlen, { anzahl: fehlendeBuchungen.length, beispiele: [...new Set(fehlendeBuchungen.map((x) => x.bezeichnung))].slice(0, 3).join(", ") }) });
    }
    const roh = (k: string) => (w[k].roh === null ? null : dezimal(w[k].roh!));
    const plus = (...k: string[]) => (k.some((x) => roh(x) === null) ? null : summe(k.map((x) => roh(x)!)));
    const operativ = s.wert(id, tc.zeilen.operativ, plus("hv", "einnahmen", "kosten"), "betrag", { ...zbasis, herleitung: tc.herleitungen.operativ });
    const nachKd = s.wert(id, tc.zeilen.nachKapitaldienst, plus("hv", "einnahmen", "kosten", "zins", "tilgung"), "betrag", { ...zbasis, herleitung: tc.herleitungen.nachKapitaldienst });
    const veraenderung = s.wert(id, tc.zeilen.veraenderung, plus(...ZAHLUNGEN.map((z) => z.schluessel)), "betrag", { ...zbasis, herleitung: tc.herleitungen.veraenderung });
    const anfang = kontostand(e.konten, mVon - 1);
    const ende = kontostand(e.konten, mBis);
    const kAnfang = s.wert(id, tc.zeilen.kontoAnfang, anfang.wert, "betrag", { stichtag: anfang.stichtag ?? monatsende(mVon - 1), quelle: tc.quellen.kontoauszug, fehlt: fuelle(tc.fehlt.kontostand, { gesellschaften: anfang.fehlen.join(", ") || "–" }), nachtragen: "/gesellschaftskonten" });
    const kEnde = s.wert(id, tc.zeilen.kontoEnde, ende.wert, "betrag", { stichtag: ende.stichtag ?? bis, quelle: tc.quellen.kontoauszug, fehlt: fuelle(tc.fehlt.kontostand, { gesellschaften: ende.fehlen.join(", ") || "–" }), nachtragen: "/gesellschaftskonten" });
    const lautKonto = anfang.wert !== null && ende.wert !== null ? ende.wert.minus(anfang.wert) : null;
    const kVer = s.wert(id, tc.zeilen.veraenderungKonto, lautKonto, "betrag", { zeitraum, herleitung: fuelle(tc.herleitungen.differenz, { a: kEnde.id, b: kAnfang.id }) });
    const vRoh = veraenderung.roh === null ? null : dezimal(veraenderung.roh);
    const diff = s.wert(id, tc.zeilen.nichtErklaert, lautKonto !== null && vRoh !== null ? lautKonto.minus(vRoh) : null, "betrag", { zeitraum, herleitung: fuelle(tc.herleitungen.differenz, { a: kVer.id, b: veraenderung.id }) });
    if (anfang.wert === null || ende.wert === null) luecken.push({ abschnitt: T, text: tc.kontostandFehlt });
    for (const g of ohneKonto) luecken.push({ abschnitt: T, text: fuelle(tc.ohneKonto, { gesellschaft: g.name }) });
    const reihe: Fakt[] = [w.hv, w.einnahmen, w.kosten, operativ, w.zins, w.tilgung, nachKd, w.sondertilgung, w.capex, w.auszahlung, w.einlage, w.ausschuettung, veraenderung, kAnfang, kEnde, kVer, diff];
    const art = (x: Fakt) => (x === operativ || x === nachKd ? ("zwischensumme" as const) : x === veraenderung ? ("ergebnis" as const) : null);
    bloecke.push({
      art: "tabelle",
      titel: tc.teil2,
      spalten: [{ titel: tc.spalten.position }, { titel: tc.spalten.betrag, typ: "betrag" }],
      zeilen: reihe.map((x) => [{ text: x.bezeichnung }, zelleAus(x, x === diff && x.roh !== null && !dezimal(x.roh).abs().lessThan("0.01") ? { pruefen: tc.differenzPruefen } : {})]),
      zeilenArt: reihe.map(art),
    });
    // Wasserfall: von den HV-Ausschüttungen zur Veränderung der Liquidität
    const wf: Array<[string, Fakt]> = [
      [tc.wasserfall.hv, w.hv],
      [tc.wasserfall.einnahmen, w.einnahmen],
      [tc.wasserfall.kosten, w.kosten],
      [tc.wasserfall.zins, w.zins],
      [tc.wasserfall.tilgung, w.tilgung],
      [tc.wasserfall.investition, w.capex],
      [tc.wasserfall.sondertilgung, w.sondertilgung],
      [tc.wasserfall.kapital, w.einlage],
      [tc.wasserfall.ausschuettung, w.ausschuettung],
      [tc.wasserfall.auszahlung, w.auszahlung],
      [tc.wasserfall.veraenderung, veraenderung],
    ];
    const diagramm: BerichtDiagramm = {
      titel: tc.wasserfall.titel,
      einheit: "€",
      art: "wasserfall",
      typ: "betrag",
      x: wf.map(([x]) => x),
      reihen: [{ name: tc.wasserfall.reihe, werte: wf.map(([, x]) => x.roh) }],
      summen: [0, wf.length - 1],
      quelle: tc.quellen.konto,
      stand: bis,
    };
    bloecke.push({ art: "diagramm", diagramm });

    // Ereignisse und Erklärungen (nur aus Daten), damit Texte Ursachen nennen können
    if (e.ereignisse.length)
      bloecke.push({
        art: "tabelle",
        titel: tc.ereignisse,
        spalten: [{ titel: tc.spalten.datum, typ: "datum" }, { titel: tc.spalten.ereignis }, { titel: tc.spalten.quelle }],
        zeilen: e.ereignisse.map((x) => {
          const fakt = s.ereignis(id, x.text, x.datum, x.quelle);
          return [{ text: f.datum(x.datum), typ: "datum" as const, roh: x.datum, hinweis: fakt.id }, { text: x.text }, { text: x.quelle }];
        }),
      });
    if (e.notizen.length)
      bloecke.push({
        art: "tabelle",
        titel: tc.notizen,
        spalten: [{ titel: tc.spalten.datum, typ: "datum" }, { titel: tc.spalten.erklaerung }, { titel: tc.spalten.quelle }],
        zeilen: e.notizen.map((n) => {
          const fakt = s.notiz(id, n.text, n.quelle, n.datum);
          return [{ text: f.datum(n.datum), typ: "datum" as const, roh: n.datum, hinweis: fakt.id }, { text: n.text }, { text: n.quelle }];
        }),
      });
    return { id, abschnitt: { id, titel: T, bloecke }, w, nachKd, ende, kAnfang, kEnde, veraenderung, diff };
  })();
  abschnitte.set(rechenweg.id, rechenweg.abschnitt);

  // ── Monate ────────────────────────────────────────────────────────────
  {
    const id = "cashflowMonate";
    const zeilen: Zelle[][] = [];
    const balken: Array<string | null> = [];
    const x: string[] = [];
    const verlaeufe = e.konten.map((g) => kontoverlauf(g.staende, g.bewegungen, mBis));
    const betrag = (d: Decimal | null): Zelle => (d === null ? { text: t.analysen.fakten.unbekannt, typ: "betrag", roh: null, unbekannt: true } : { text: f.betrag(d), typ: "betrag", roh: d.toFixed(2) });
    for (let m = mVon; m <= mBis; m++) {
      const a = `${monatsende(m).slice(0, 8)}01`;
      const b = monatsende(m);
      const k = e.konten.length > 0;
      const hv = k ? fluss(e.konten, ["HV_AUSSCHUETTUNG", "SONSTIGE_EINNAHME"], 1, a, b) : null;
      const kosten = k ? fluss(e.konten, ZAHLUNGEN[2].arten, -1, a, b) : null;
      const kd = k ? fluss(e.konten, ["ZINS", "TILGUNG"], -1, a, b) : null;
      const capex = k ? fluss(e.konten, ["INVESTITION", "SONDERTILGUNG"], -1, a, b) : null;
      const kapital = k ? fluss(e.konten, ["KREDIT_AUSZAHLUNG", "EINLAGE"], 1, a, b).plus(fluss(e.konten, ["AUSSCHUETTUNG"], -1, a, b)) : null;
      const ver = hv && kosten && kd && capex && kapital ? hv.plus(kosten).plus(kd).plus(capex).plus(kapital) : null;
      const staende = verlaeufe.map((v) => v.find((z) => z.monat === m)?.stand ?? null);
      const stand = k && staende.every(Boolean) ? summe(staende.map((z) => z!.betrag)) : null;
      const berechnet = staende.some((z) => z?.art === "berechnet");
      const name = f.datum(b).slice(3);
      x.push(name);
      balken.push(hv && kosten && kd ? hv.plus(kosten).plus(kd).toFixed(2) : null);
      zeilen.push([{ text: name }, betrag(hv), betrag(kosten), betrag(kd), betrag(capex), betrag(kapital), betrag(ver), { ...betrag(stand), ...(berechnet && stand ? { hinweis: tc.standBerechnet } : {}) }]);
    }
    const bloecke: Block[] = [
      { art: "text", text: tc.monateHinweis, ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [{ titel: tc.spalten.monat }, { titel: tc.spalten.zufluss, typ: "betrag" }, { titel: tc.spalten.kosten, typ: "betrag" }, { titel: tc.spalten.kapitaldienst, typ: "betrag" }, { titel: tc.spalten.investition, typ: "betrag" }, { titel: tc.spalten.kapital, typ: "betrag" }, { titel: tc.spalten.veraenderung, typ: "betrag" }, { titel: tc.spalten.kontostand, typ: "betrag" }],
        zeilen,
      },
      { art: "diagramm", diagramm: { titel: tc.monateDiagramm, einheit: "€", art: "saeulen", typ: "betrag", x, reihen: [{ name: tc.zeilen.nachKapitaldienst, werte: balken }], quelle: tc.quellen.konto, stand: bis } },
    ];
    // Je Monat ein Fakt wäre zu viel: der Text nutzt Summen aus dem Rechenweg und die Extremwerte
    const bekannte = balken.map((v, i) => ({ v, i })).filter((z) => z.v !== null);
    if (bekannte.length) {
      const min = bekannte.reduce((a, b) => (dezimal(b.v!).lessThan(dezimal(a.v!)) ? b : a));
      const max = bekannte.reduce((a, b) => (dezimal(b.v!).greaterThan(dezimal(a.v!)) ? b : a));
      s.wert(id, fuelle(tc.monatMin, { monat: x[min.i] }), dezimal(min.v!), "betrag", { zeitraum: x[min.i], quelle: tc.quellen.konto, herleitung: tc.herleitungen.monat });
      s.wert(id, fuelle(tc.monatMax, { monat: x[max.i] }), dezimal(max.v!), "betrag", { zeitraum: x[max.i], quelle: tc.quellen.konto, herleitung: tc.herleitungen.monat });
    }
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  // ── Sicht B: Kapitalflussrechnung laut Abschluss ──────────────────────
  {
    const id = "cashflowDrs";
    const bloecke: Block[] = [{ art: "text", text: tc.drsHinweis, ton: "hinweis" }];
    if (e.abschluesse.length === 0) {
      bloecke.push({ art: "text", text: tc.drsFehlt });
      luecken.push({ abschnitt: titel[id], text: tc.drsFehlt });
    } else {
      bloecke.push({
        art: "tabelle",
        spalten: [{ titel: tc.spalten.gesellschaft }, { titel: tc.spalten.geschaeftsjahr }, { titel: tc.spalten.laufend, typ: "betrag" }, { titel: tc.spalten.investitionDrs, typ: "betrag" }, { titel: tc.spalten.finanzierung, typ: "betrag" }, { titel: tc.spalten.summe, typ: "betrag" }, { titel: tc.spalten.liquide, typ: "betrag" }],
        zeilen: e.abschluesse.map((x) => {
          const b = { stichtag: x.ende, quelle: x.quelle, fehlt: tc.fehlt.abschluss };
          const l = s.wert(id, `${tc.spalten.laufend} ${x.jahr}`, x.laufend, "betrag", b);
          const i = s.wert(id, `${tc.spalten.investitionDrs} ${x.jahr}`, x.investition, "betrag", b);
          const fi = s.wert(id, `${tc.spalten.finanzierung} ${x.jahr}`, x.finanzierung, "betrag", b);
          const su = s.wert(id, `${tc.spalten.summe} ${x.jahr}`, x.laufend && x.investition && x.finanzierung ? x.laufend.plus(x.investition).plus(x.finanzierung) : null, "betrag", { ...b, herleitung: `${l.id} + ${i.id} + ${fi.id}` });
          const li = s.wert(id, `${tc.spalten.liquide} ${x.jahr}`, x.liquideMittel, "betrag", b);
          const p = x.entwurf ? { pruefen: tc.abschlussEntwurf } : {};
          return [{ text: x.gesellschaft }, { text: String(x.jahr), ...p }, zelleAus(l), zelleAus(i), zelleAus(fi), zelleAus(su), zelleAus(li)];
        }),
      });
      for (const g of e.gesellschaften.filter((g) => !e.abschluesse.some((x) => x.gesellschaft === g.name))) luecken.push({ abschnitt: titel[id], text: fuelle(tc.drsFehltFuer, { gesellschaft: g.name }) });
    }
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  // ── Vorschau zwölf Monate ─────────────────────────────────────────────
  const vorschau = (() => {
    const id = "cashflowVorschau";
    const bis12 = mBis + 12;
    const teile: Array<{ g: CashflowGesellschaft; monate: ReturnType<typeof projektion> }> = [];
    const fehlen: string[] = [];
    for (const g of e.konten) {
      const verlauf = kontoverlauf(g.staende, g.bewegungen, mBis);
      const start = verlauf.find((z) => z.monat === mBis)?.stand ?? null;
      const hvJeQuartal = g.zuflussJeQuartal ?? hvZufluss(g.ausschuettungen, mBis).jeQuartal;
      if (!start || !hvJeQuartal) {
        fehlen.push(g.name);
        continue;
      }
      const ab = g.staende.length ? Math.min(...g.staende.map((x) => monatsNummer(x.stichtag))) : mBis - 11;
      teile.push({ g, monate: projektion({ start: start.betrag, startMonat: mBis, bisMonat: bis12, hvJeQuartal, kredite: g.kredite, referenzwerte: e.referenzwerte, positionen: g.positionen, durchschnitte: durchschnittJeArt(g.bewegungen, mBis, ab) }) });
    }
    for (const n of [...fehlen, ...ohneKonto.map((x) => x.name)]) luecken.push({ abschnitt: titel[id], text: fuelle(tc.vorschauFehlt, { gesellschaft: n }) });
    const unvollstaendig = fehlen.length + ohneKonto.length > 0;
    const zeilen: Zelle[][] = [];
    const werte: Array<string | null> = [];
    const x: string[] = [];
    let annahme = false;
    let luecke = false;
    for (let m = mBis + 1; m <= bis12; m++) {
      const jm = teile.map((t2) => t2.monate.find((z) => z.monat === m)!);
      const hv = summe(jm.map((z) => z.hv));
      const kd = summe(jm.map((z) => z.zins.plus(z.tilgung)));
      const aus = summe(jm.map((z) => summe([...z.ausgaben.values()].map((a) => a.betrag)).minus(z.einnahmen)));
      const saldo = summe(jm.map((z) => z.saldo));
      const bestand = summe(jm.map((z) => z.bestand));
      annahme ||= jm.some((z) => z.annahme);
      luecke ||= jm.some((z) => z.luecke);
      const name = f.datum(monatsende(m)).slice(3);
      x.push(name);
      werte.push(teile.length ? bestand.toFixed(2) : null);
      const z = (d: Decimal) => (teile.length ? { text: f.betrag(d), typ: "betrag" as const, roh: d.toFixed(2) } : { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true });
      zeilen.push([{ text: name }, z(hv), z(kd.negated()), z(aus.negated()), z(saldo), { ...z(bestand), ...(unvollstaendig && teile.length ? { pruefen: tc.vorschauTeilsumme } : {}) }]);
    }
    const tiefster = teile.length && !unvollstaendig ? werte.reduce<Decimal | null>((a, w) => (w === null ? a : a === null || dezimal(w).lessThan(a) ? dezimal(w) : a), null) : null;
    const tief = s.wert(id, tc.zeilen.tiefster, tiefster, "betrag", { zeitraum: `${x[0]} – ${x.at(-1)}`, quelle: tc.quellen.vorschau, herleitung: tc.herleitungen.tiefster, fehlt: tc.fehlt.vorschau });
    const bloecke: Block[] = [
      { art: "text", text: tc.vorschauHinweis, ton: "hinweis" },
      { art: "tabelle", spalten: [{ titel: tc.spalten.monat }, { titel: tc.spalten.hvErwartet, typ: "betrag" }, { titel: tc.spalten.kapitaldienst, typ: "betrag" }, { titel: tc.spalten.ausgaben, typ: "betrag" }, { titel: tc.spalten.saldo, typ: "betrag" }, { titel: tc.spalten.bestand, typ: "betrag" }], zeilen },
      { art: "diagramm", diagramm: { titel: tc.vorschauDiagramm, einheit: "€", art: "linie", typ: "betrag", x, reihen: [{ name: tc.spalten.bestand, werte, gestrichelt: true }], quelle: tc.quellen.vorschau, stand: bis } },
      { art: "angaben", zeilen: [{ label: tc.zeilen.tiefster, wert: zelleAus(tief) }] },
    ];
    if (annahme) bloecke.push({ art: "text", text: tc.vorschauAnnahme, ton: "warnung" });
    if (luecke) {
      bloecke.push({ art: "text", text: tc.vorschauLuecke, ton: "warnung" });
      luecken.push({ abschnitt: titel[id], text: tc.vorschauLuecke });
    }
    abschnitte.set(id, { id, titel: titel[id], bloecke });
    return { tief };
  })();

  // ── Ausschüttungsfähiger Betrag (Hinweis) ─────────────────────────────
  const ausschuettungsfaehig = (() => {
    const id = "ausschuettungsfaehig";
    const mindest = e.konten.length && e.konten.every((g) => g.mindestliquiditaet !== null) && ohneKonto.length === 0 ? summe(e.konten.map((g) => g.mindestliquiditaet!)) : null;
    const m = s.wert(id, tc.zeilen.mindest, mindest, "betrag", { quelle: tc.quellen.stamm, fehlt: tc.fehlt.mindest, nachtragen: "/gesellschaften" });
    const tief = vorschau.tief.roh === null ? null : dezimal(vorschau.tief.roh);
    const wert = tief !== null && mindest !== null ? tief.minus(mindest) : null;
    const a = s.wert(id, tc.zeilen.ausschuettungsfaehig, wert, "betrag", { stichtag: bis, herleitung: fuelle(tc.herleitungen.ausschuettungsfaehig, { a: vorschau.tief.id, b: m.id }), fehlt: [tief === null ? tc.fehlt.vorschau : null, mindest === null ? tc.fehlt.mindest : null].filter(Boolean).join("; ") });
    if (wert === null) luecken.push({ abschnitt: titel[id], text: `${tc.zeilen.ausschuettungsfaehig}: ${a.fehlt}` });
    const negativ = wert !== null && wert.isNegative();
    abschnitte.set(id, {
      id,
      titel: titel[id],
      bloecke: [
        { art: "angaben", zeilen: [{ label: tc.zeilen.tiefster, wert: zelleAus(vorschau.tief) }, { label: tc.zeilen.mindest, wert: zelleAus(m) }, { label: tc.zeilen.ausschuettungsfaehig, wert: zelleAus(a, { fett: true, ...(negativ ? { ton: "schlecht" as const } : {}) }) }] },
        { art: "text", text: negativ ? tc.keineAusschuettung : tc.ausschuettungHinweis, ton: negativ ? "warnung" : "hinweis" },
      ],
    });
    return a;
  })();

  // ── Kennzahlen zum Cashflow ───────────────────────────────────────────
  {
    const id = "cashflowKennzahlen";
    const voll = monate === 12;
    const kap = s.wert(id, tc.zeilen.kapital, e.kapitalEingezahlt, "betrag", { stichtag: bis, quelle: tc.quellen.kapital, herleitung: tc.herleitungen.kapital, fehlt: tc.fehlt.kapital, nachtragen: "/kapitalkonten" });
    const nk = rechenweg.nachKd.roh === null ? null : dezimal(rechenweg.nachKd.roh);
    const aus = rechenweg.w.ausschuettung.roh === null ? null : dezimal(rechenweg.w.ausschuettung.roh).negated();
    const quote = (z: Decimal | null) => (voll && z !== null && e.kapitalEingezahlt && e.kapitalEingezahlt.greaterThan(0) ? z.times(100).dividedBy(e.kapitalEingezahlt) : null);
    const fehltJahr = voll ? tc.fehlt.kapital : tc.fehlt.zwoelfMonate;
    const coc = s.wert(id, tc.zeilen.cashOnCash, quote(nk), "prozent", { zeitraum, herleitung: fuelle(tc.herleitungen.quote, { a: rechenweg.nachKd.id, b: kap.id }), fehlt: fehltJahr });
    const ar = s.wert(id, tc.zeilen.ausschuettungsrendite, quote(aus), "prozent", { zeitraum, herleitung: fuelle(tc.herleitungen.quote, { a: rechenweg.w.ausschuettung.id, b: kap.id }), fehlt: fehltJahr });
    const k = e.kennzahlen;
    const dscr = s.wert(id, "DSCR", k.dscr, "faktor", { stichtag: bis, quelle: tc.quellen.bestand, herleitung: t.analysen.rahmen.herleitungen.dscr, fehlt: t.analysen.rahmen.fehlt.kapitaldienst });
    const icr = s.wert(id, "ICR", k.icr, "faktor", { stichtag: bis, quelle: tc.quellen.bestand, herleitung: tc.herleitungen.icr, fehlt: t.analysen.rahmen.fehlt.kapitaldienst });
    abschnitte.set(id, {
      id,
      titel: titel[id],
      bloecke: [
        { art: "angaben", zeilen: [coc, ar, dscr, icr, kap].map((x) => ({ label: x.bezeichnung, wert: zelleAus(x) })) },
        { art: "text", text: voll ? tc.kennzahlenHinweis : tc.kennzahlenNurJahr, ton: "hinweis" },
      ],
    });
  }

  const kern: CashflowKern = {
    kontoAnfang: rechenweg.kAnfang,
    nachKapitaldienst: rechenweg.nachKd,
    einlage: rechenweg.w.einlage,
    ausschuettung: rechenweg.w.ausschuettung,
    veraenderung: rechenweg.veraenderung,
    kontoEnde: rechenweg.kEnde,
    nichtErklaert: rechenweg.diff,
    ausschuettungsfaehig,
  };
  return { abschnitte, luecken, kern };
}
