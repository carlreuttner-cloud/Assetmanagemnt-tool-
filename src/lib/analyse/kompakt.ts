/**
 * Kompaktform von Jahres- und Halbjahresbericht (Prompt 11): etwa sechs Seiten A4 hoch, eine
 * Mischung aus Factsheet und Brief der Geschäftsführung. Jede Seite ist ein Abschnitt
 * (`JAHRESBERICHT_KOMPAKT_SEITEN`), aufgebaut aus den Bausteinen der Kompaktform (Band, Kacheln,
 * Spalten, Kästen …, siehe `KompaktBlock` in src/lib/bericht.ts).
 *
 * Rechnet nichts Neues: Kennzahlen kommen aus `kennzahlenAus` (Jahreseingabe und Verlauf),
 * Restschulden nur aus Belegen, Vergleiche (Vorjahr, Δ, Δ %) rechnet der Faktensammler über
 * `vergleichsHelfer`. Werte, die die KI nennen darf, sind Fakten der jeweiligen Seite. Die Kurzform
 * der Kacheln („1,84 Mio. €“) ist nur die Schreibweise desselben Werts. Reine Funktionen.
 *
 * Regeln: unbekannt bleibt „unbekannt“ (nie 0); Jahre ohne Daten bleiben im Diagramm Lücken;
 * Gesellschafternamen nur in Tabellen, nie in Fakten (Fakten gehen an die KI).
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, Ampel, Block, Kachel, Zelle } from "../bericht";
import type { IsoDatum } from "../datum";
import type { CovenantPuffer } from "../covenant";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import type { Kennzahlen } from "../kennzahlen";
import { istProzentKennzahl } from "../kredit";
import { ampelMitSchwelle, type AmpelStufe } from "../schwellen";
import type { KompaktSeite } from "./arten";
import type { Fakt, FaktenSammler } from "./fakten";
import { vergleichsHelfer, type JahresEingabe } from "./jahresbericht";
import { baueKompaktSeiten } from "./kompakt-seiten";
import type { RisikoEintrag, TerminEintrag } from "./rahmen";

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((x, y) => x.plus(y), NULL);

export interface KompaktCovenant {
  /** Bezeichnung des Kredits (Bank) */
  kredit: string;
  kennzahl: string;
  vergleich: "HOECHSTENS" | "MINDESTENS" | null;
  schwellenwert: Decimal | null;
  /** aus `covenantPuffer` (src/lib/covenant.ts); null = nicht automatisch prüfbar oder Grundlagen fehlen */
  puffer: CovenantPuffer | null;
}

export interface KompaktEingabe {
  jahr: JahresEingabe;
  /** Tag der Erstellung (Kopfband „Erstellt am“) */
  erstelltAm: IsoDatum;
  /**
   * Verlauf für die Diagramme der ersten Seite: Ende der letzten Geschäftsjahre und zuletzt der
   * Stichtag, älteste zuerst; `k` null, wenn an dem Tag noch kein Haus im Bestand war.
   */
  verlauf: Array<{ beschriftung: string; ende: IsoDatum; k: Kennzahlen | null }>;
  covenants: KompaktCovenant[];
  /** Komplementärin bzw. Geschäftsführung aus den Stammdaten (Gruß im Brief); null = nicht erfasst */
  absender: string | null;
  /** Grundlagen der Seiten 3–6; fehlt = Seiten 3–6 entfallen */
  zusatz?: KompaktZusatz;
}

/** Grundlagen der Seiten 3–6 (daten/analyse-kompakt.ts). Restschulden nur belegt, Plan nur aus Tilgungsplänen. */
export interface KompaktZusatz {
  /** laufende Gewerbemietverträge zum Stichtag (ohne Namen) */
  gewerbe: Array<{ haus: string; flaeche: Decimal; jnkm: Decimal; ende: IsoDatum | null }>;
  /** WALT nur der Gewerbeverträge (Jahre); null ohne Gewerbe oder ohne befristete Verträge */
  waltGewerbe: Decimal | null;
  waltGewerbeVor: Decimal | null;
  /** leere Einheiten (ohne Stellplätze) je Haus */
  leer: Array<{ haus: string; anzahl: number }>;
  kredite: Array<{
    name: string;
    bank: string;
    sicherheit: string;
    satz: Decimal | null;
    zinsbindungBis: IsoDatum | null;
    /** Tilgung und Sondertilgung im Zeitraum laut Buchungen */
    tilgung: Decimal;
    rest: { betrag: Decimal; stichtag: IsoDatum } | null;
    restVor: { betrag: Decimal; stichtag: IsoDatum } | null;
    /** nur, wenn die Zinsbindung in den 36 Monaten nach dem Stichtag endet */
    anschluss: { bis: IsoDatum; restEnde: Decimal | null; referenz: { name: string; satz: Decimal; stichtag: IsoDatum } | null; marge: Decimal | null } | null;
    /** Restschuld je Jahr in `planJahre` (erstes Jahr: belegter Saldo, danach Tilgungsplan; null = unbekannt) */
    plan: Array<Decimal | null>;
  }>;
  planJahre: number[];
  konten: Array<{ name: string; wert: Decimal | null; stichtag: IsoDatum | null; vor: Decimal | null }>;
  risiken: RisikoEintrag[];
  termine: TerminEintrag[];
}

type Luecken = Array<{ abschnitt: string; text: string }>;

/** Ton einer Veränderung: höher besser, niedriger besser oder ohne Wertung. */
type Richtung = "hoeher" | "niedriger" | "neutral";

/** Ampel aus `ampelMitSchwelle` als Bausteinwert */
const ampelAus = (a: { ampel: AmpelStufe } | null): Ampel | null => (a ? a.ampel : null);

/** Ton der Veränderung nach Vorzeichen des Δ und Richtung der Kennzahl */
function deltaTon(delta: Fakt | undefined, richtung: Richtung): "gut" | "schlecht" | "neutral" {
  if (!delta || delta.roh === null || richtung === "neutral") return "neutral";
  const d = dezimal(delta.roh);
  if (d.isZero()) return "neutral";
  return d.isPositive() === (richtung === "hoeher") ? "gut" : "schlecht";
}

/** Hilfen der Kompaktform: Kurzschreibweisen (nur Darstellung) und Zellen aus Fakten. */
export function kompaktHelfer(f: Formatierer, t: Texte) {
  const u = t.analysen.fakten.unbekannt;
  /** Kurzform eines Werts je Typ (Kacheln, Diagrammbeschriftung) */
  const kurz = (typ: Fakt["typ"], d: Decimal | null): string => {
    if (d === null) return u;
    switch (typ) {
      case "betrag":
        return f.betragKurz(d);
      case "prozent":
        return f.prozent(d, 1);
      case "faktor":
        return f.faktor(d, 2);
      case "flaeche":
        return `${f.zahl(d, 0)} m²`;
      case "zahl":
        return f.zahl(d, 1);
      default:
        return d.toString();
    }
  };
  /** Ganzer Betrag, Abzüge in Klammern (Tabellen der Kompaktform) */
  const betrag = (d: Decimal | null): string => (d === null ? u : d.isNegative() ? `(${f.betragGanz(d.abs())})` : f.betragGanz(d));
  /** Zelle aus einem Fakt mit Herleitung im Hinweis; Darstellung `text` (sonst Text des Fakts) */
  const zelle = (x: Fakt | undefined, text?: string, o: Partial<Zelle> = {}): Zelle =>
    x
      ? {
          text: x.roh === null ? x.text : (text ?? x.text),
          typ: x.typ === "prozentpunkte" ? "zahl" : x.typ,
          roh: x.roh,
          ...(x.roh === null ? { unbekannt: true } : {}),
          hinweis: [x.id, x.herleitung, x.roh === null ? x.fehlt : null].filter(Boolean).join(": "),
          ...(x.stichtag ? { stichtag: x.stichtag } : {}),
          ...(x.quelle ? { quelle: x.quelle } : {}),
          ...o,
        }
      : { text: "–" };
  /** Betragszelle aus einem Fakt: ganzer Betrag, Abzüge in Klammern */
  const betragZelle = (x: Fakt | undefined, o: Partial<Zelle> = {}) => zelle(x, x && x.roh !== null ? betrag(dezimal(x.roh)) : undefined, o);
  return { kurz, betrag, zelle, betragZelle };
}

/**
 * Baut die gewählten Seiten der Kompaktform. Fakten landen im Sammler (Kennungen über den ganzen
 * Bericht); zurück kommen die Seiten je ID und die Datenlücken.
 */
export function baueKompakt(e: KompaktEingabe, seiten: readonly KompaktSeite[], s: FaktenSammler, t: Texte, f: Formatierer): { abschnitte: Map<string, Abschnitt>; luecken: Luecken; platz: Luecken } {
  const tk = t.analysen.kompakt;
  const tj = t.analysen.jahresbericht;
  const tr = t.analysen.rahmen;
  const titel = t.analysen.abschnitte;
  const j = e.jahr;
  const a = j.angaben;
  const { von, bis } = a.zeitraum;
  const jahr = Number(bis.slice(0, 4));
  const halbjahr = j.halbjahr;
  const { zeile } = vergleichsHelfer(j, s, t, f);
  const h = kompaktHelfer(f, t);
  const luecken: Luecken = [];
  const platz: Luecken = [];
  const abschnitte = new Map<string, Abschnitt>();
  const gewaehlt = new Set<string>(seiten);
  const unbekanntLuecke = (abschnitt: string, x: Fakt) => {
    if (x.roh === null) luecken.push({ abschnitt, text: `${x.bezeichnung}: ${x.fehlt ?? t.analysen.fakten.unbekannt}` });
  };
  // Vergleichsbezeichnung: Jahr „Vorjahr“; Halbjahr Bestand „31.12.2025“, Zeitraum „1. Hj. 2025“
  const vergleichName = (art: "bestand" | "zeitraum") => (!halbjahr ? tk.vorjahr : art === "bestand" ? f.datum(j.vergleichStichtag ?? `${jahr - 1}-12-31`) : fuelle(tk.halbjahrKurz, { jahr: jahr - 1 }));
  const leer = (k: Kennzahlen | null, art: "miete" | "verkehrswert" | "restschuld") => !k || (k.luecken[art].bekannt === 0 && k.luecken[art].fehlend > 0);

  // Zeitraumgrößen: Cashflow nach Kapitaldienst (wie im Abschnitt „Ertragslage“) und Ausschüttung
  const ueberMonate = (m: JahresEingabe["monate"] | null, w: (k: Kennzahlen) => Decimal | null): Decimal | null => {
    if (!m || m.length === 0) return null;
    const werte = m.map((x) => w(x.k));
    return werte.some((x) => x === null) ? null : summe(werte as Decimal[]);
  };
  const noi = ueberMonate(j.monate, (k) => (k.noi === null ? null : k.noi.dividedBy(12)));
  const noiVor = ueberMonate(j.monateVor, (k) => (k.noi === null ? null : k.noi.dividedBy(12)));
  const kd = j.kapitaldienst;
  const cashflow = noi === null ? null : noi.minus(kd.zinsen).minus(kd.tilgung);
  const cashflowVor = noiVor === null || kd.zinsenVor === null || kd.tilgungVor === null ? null : noiVor.minus(kd.zinsenVor).minus(kd.tilgungVor);
  const vp = a.vergleich !== "PLAN" ? a.vorperiode : null;
  const ausschuettung = (z: { von: IsoDatum; bis: IsoDatum }) =>
    j.gesellschafter.length === 0 ? null : summe(j.gesellschafter.flatMap((g) => g.bewegungen.filter((b) => b.datum !== null && b.datum >= z.von && b.datum <= z.bis && (b.art === "AUSSCHUETTUNG" || b.art === "RUECKZAHLUNG")).map((b) => b.betrag)));

  // Kacheln der ersten Seite (Chancen auf Seite 6)
  let blickKacheln: Kachel[] = [];
  // ── Seite 1 · Auf einen Blick ─────────────────────────────────────────
  if (gewaehlt.has("kompaktBlick")) {
    const id = "kompaktBlick";
    const T = titel[id];
    const ltvGrenze = strengste(e.covenants, "LTV", "HOECHSTENS");
    const dscrGrenze = strengste(e.covenants, "DSCR", "MINDESTENS");
    const ist = j.ist;
    const vor = j.vor;
    const mieteStern = ist.luecken.miete.fehlend > 0;
    type Def = { name: string; z: ReturnType<typeof zeile>; typ: Fakt["typ"]; richtung: Richtung; ampel?: Ampel | null; art: "bestand" | "zeitraum" };
    const def = (name: string, istW: Decimal | null, vorW: Decimal | null | undefined, typ: Fakt["typ"], art: "bestand" | "zeitraum", richtung: Richtung, o: Parameters<typeof zeile>[6] = {}, ampel?: Ampel | null): Def => ({
      name,
      z: zeile(id, name, istW, vorW, typ, art, o),
      typ,
      richtung,
      ampel,
      art,
    });
    const restIst = leer(ist, "restschuld") ? null : ist.restschuld;
    const vwIst = leer(ist, "verkehrswert") ? null : ist.verkehrswert;
    const defs: Def[] = [
      def(tk.kacheln.sollJnkm, leer(ist, "miete") ? null : ist.sollJahr, vor ? (leer(vor, "miete") ? null : vor.sollJahr) : undefined, "betrag", "bestand", "hoeher", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.sollJnkm, fehlt: tj.fehlt.miete, stern: mieteStern }),
      def(tk.kacheln.leerstand, ist.leerstandQuote, vor ? vor.leerstandQuote : undefined, "prozent", "bestand", "niedriger", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.leerstand, fehlt: tj.fehlt.flaeche }, ampelAus(ampelMitSchwelle(ist.leerstandQuote, "leerstand"))),
      def(tk.kacheln.ltv, ist.ltv, vor ? vor.ltv : undefined, "prozent", "bestand", "niedriger", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.ltv, fehlt: tj.fehlt.restschuld }, ampelAus(ampelMitSchwelle(ist.ltv, "ltv", ltvGrenze))),
      def(tk.kacheln.dscr, ist.dscr, vor ? vor.dscr : undefined, "faktor", "bestand", "hoeher", { quelle: tj.quellen.buchungen, herleitung: tr.herleitungen.dscr, fehlt: tr.fehlt.kapitaldienst }, ampelAus(ampelMitSchwelle(ist.dscr, "dscr", dscrGrenze))),
      def(tk.kacheln.verkehrswert, vwIst, vor ? (leer(vor, "verkehrswert") ? null : vor.verkehrswert) : undefined, "betrag", "bestand", "hoeher", { quelle: tj.quellen.verkehrswert, herleitung: tj.herleitungen.verkehrswert, fehlt: tj.fehlt.verkehrswert, stern: ist.luecken.verkehrswert.fehlend > 0 }),
      def(tk.kacheln.restschuld, restIst, vor ? (leer(vor, "restschuld") ? null : vor.restschuld) : undefined, "betrag", "bestand", "niedriger", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.restschuld, fehlt: tj.fehlt.restschuld, stern: ist.luecken.restschuld.fehlend > 0 }),
      def(tk.kacheln.cashflow, cashflow, j.monateVor ? cashflowVor : undefined, "betrag", "zeitraum", "hoeher", { quelle: tj.quellen.kosten, herleitung: tj.herleitungen.cashflow, fehlt: tj.fehlt.bewirtschaftung, stern: kd.fehlendeBuchungen > 0 }),
      def(tk.kacheln.ausschuettung, ausschuettung({ von, bis }), vp ? ausschuettung(vp) : undefined, "betrag", "zeitraum", "hoeher", { quelle: tj.quellen.kapital, herleitung: tj.herleitungen.ausschuettungen, fehlt: tj.keineGesellschafter }),
    ];
    const kacheln: Kachel[] = defs.map((d) => {
      const x = d.z.ist;
      const roh = x.roh === null ? null : dezimal(x.roh);
      const stern = x.text.endsWith("*") ? "*" : "";
      const vorRoh = d.z.vor && d.z.vor.roh !== null ? dezimal(d.z.vor.roh) : null;
      // Δ: Beträge in Prozent, Prozentwerte in Prozentpunkten, Faktoren absolut (alles Fakten des Sammlers)
      const dFakt = d.typ === "betrag" ? d.z.deltaProzent : d.z.delta;
      return {
        titel: d.name,
        wert: h.zelle(x, `${h.kurz(d.typ, roh)}${stern}`),
        vorjahr: d.z.vor ? `${vergleichName(d.art)} ${h.kurz(d.typ, vorRoh)}` : null,
        delta: dFakt && dFakt.roh !== null ? { text: dFakt.text, ton: deltaTon(d.z.delta, d.richtung) } : null,
        ampel: d.ampel ?? null,
      };
    });
    blickKacheln = kacheln;
    for (const d of defs) unbekanntLuecke(T, d.z.ist);
    if (mieteStern) luecken.push({ abschnitt: T, text: tj.mieteUnvollstaendig });

    const g = j.gesellschaften;
    const zeileBand = [
      g.length === 1 ? g[0].name : fuelle(tk.band.gesellschaften, { anzahl: g.length }),
      fuelle(tk.band.haeuser, { anzahl: j.haeuser.length }),
      fuelle(tk.band.einheiten, { anzahl: ist.einheiten }),
      `${f.zahl(ist.flaeche, 0)} m²`,
    ].join(" · ");
    const bloecke: Block[] = [
      {
        art: "band",
        zeile: zeileBand,
        titel: fuelle(halbjahr ? tk.band.titelHalbjahr : tk.band.titel, { jahr }),
        untertitel: fuelle(halbjahr ? tk.band.untertitelHalbjahr : tk.band.untertitel, { stichtag: f.datum(bis) }),
        gross: halbjahr ? fuelle(tk.halbjahrKurz, { jahr }) : String(jahr),
        klein: fuelle(tk.band.erstellt, { datum: f.datum(e.erstelltAm) }),
      },
      { art: "kacheln", kacheln },
    ];

    // Zwei Diagramme: Soll-JNKM je Jahr und Verkehrswert/Restschuld (Lücken bleiben leer, nie 0)
    // Jahre vor dem ersten Haus im Bestand gehören nicht ins Diagramm (keine Lücke, sondern noch kein Bestand)
    const erstes = e.verlauf.findIndex((p) => p.k !== null);
    const punkte = erstes < 0 ? [] : e.verlauf.slice(erstes);
    const miete = punkte.map((p) => (leer(p.k, "miete") ? null : p.k!.sollJahr));
    const vw = punkte.map((p) => (leer(p.k, "verkehrswert") ? null : p.k!.verkehrswert));
    const rs = punkte.map((p) => (leer(p.k, "restschuld") ? null : p.k!.restschuld));
    const ltv = punkte.map((p) => (p.k && p.k.luecken.verkehrswert.fehlend === 0 && p.k.luecken.restschuld.fehlend === 0 ? p.k.ltv : null));
    const diagramme: Block[] = [];
    if (miete.filter((x) => x !== null).length >= 2)
      diagramme.push({
        art: "diagramm",
        diagramm: {
          titel: tk.diagramme.miete,
          einheit: "€",
          art: "saeulen",
          typ: "betrag",
          x: punkte.map((p) => p.beschriftung),
          reihen: [{ name: tk.kacheln.sollJnkm, werte: miete.map((x) => (x === null ? null : x.toFixed(2))) }],
          punktTon: punkte.map((_, i) => (i === punkte.length - 1 ? "akzent" : "grau")),
          werteZeigen: true,
          ohneLegende: true,
          quelle: tj.quellen.miete,
          stand: bis,
        },
      });
    if (vw.filter((x) => x !== null).length >= 2 || rs.filter((x) => x !== null).length >= 2)
      diagramme.push({
        art: "diagramm",
        diagramm: {
          titel: tk.diagramme.wertSchuld,
          einheit: "€",
          art: "linie",
          typ: "betrag",
          x: punkte.map((p, i) => (ltv[i] !== null ? fuelle(tk.diagramme.mitLtv, { x: p.beschriftung, ltv: f.prozent(ltv[i]!, 0) }) : p.beschriftung)),
          reihen: [
            { name: tk.kacheln.verkehrswert, werte: vw.map((x) => (x === null ? null : x.toFixed(2))) },
            { name: tk.kacheln.restschuld, werte: rs.map((x) => (x === null ? null : x.toFixed(2))) },
          ],
          reihenTon: ["akzent", "dunkel"],
          quelle: tk.diagramme.quelleWertSchuld,
          stand: bis,
        },
      });
    if (diagramme.length === 2) bloecke.push({ art: "spalten", verhaeltnis: "halb", links: [diagramme[0]], rechts: [diagramme[1]] });
    else bloecke.push(...diagramme);
    bloecke.push({ art: "kasten", ton: "akzent", titel: tk.fuenfSaetze, bloecke: [{ art: "textstelle", stelle: "saetze" }] });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Seite 2 · Brief der Geschäftsführung (nur Jahresbericht) ──────────
  if (gewaehlt.has("kompaktBrief") && !halbjahr) {
    const id = "kompaktBrief";
    const T = titel[id];
    const rechts: Block[] = [];
    // Ihre Ausschüttung: je Gesellschafter mit Anteil (Namen nur in der Tabelle, nicht in den Fakten)
    const gs = j.gesellschafter;
    if (gs.length) {
      const sum = s.wert(id, tk.brief.ausschuettungSumme, summe(gs.map((x) => x.ausschuettungen)), "betrag", { zeitraum: `${f.datum(von)} – ${f.datum(bis)}`, quelle: tj.quellen.kapital, herleitung: tj.herleitungen.ausschuettungen });
      const mehrere = j.gesellschaften.length > 1;
      if (gs.length > 8) platz.push({ abschnitt: T, text: fuelle(tk.platz.ausschuettung, { gezeigt: 8, gesamt: gs.length }) });
      rechts.push({
        art: "kasten",
        ton: "seite",
        titel: fuelle(tk.brief.ausschuettung, { jahr }),
        bloecke: [
          {
            art: "tabelle",
            spalten: [{ titel: tj.spalten.gesellschafter }, { titel: tk.brief.betrag, typ: "betrag" }],
            zeilen: [
              ...gs.slice(0, 8).map((x): Zelle[] => [
                { text: `${x.name}${x.beteiligung !== null ? ` (${f.prozent(x.beteiligung, x.beteiligung.isInteger() ? 0 : 2)})` : ""}${mehrere ? ` · ${x.gesellschaft}` : ""}` },
                { text: h.betrag(x.ausschuettungen), typ: "betrag", roh: x.ausschuettungen.toFixed(2) },
              ]),
              ...(gs.length > 8 ? [[{ text: fuelle(tk.weitere, { anzahl: gs.length - 8 }) }, { text: h.betrag(summe(gs.slice(8).map((x) => x.ausschuettungen))), typ: "betrag" as const }]] : []),
            ],
            summe: [{ text: tk.summe }, h.betragZelle(sum)],
          },
        ],
      });
    } else luecken.push({ abschnitt: T, text: tj.keineGesellschafter });
    // Bankauflagen: je Covenant Ampel und „LTV 54 %, erlaubt bis 65 %“
    if (e.covenants.length) {
      const punkte = e.covenants.slice(0, 5).map((c) => {
        const name = c.kennzahl.trim().toUpperCase();
        const prozent = istProzentKennzahl(name);
        const w = (d: Decimal | null) => (d === null ? t.analysen.fakten.unbekannt : prozent ? f.prozent(d, 1) : f.faktor(d, 2));
        const grenze = c.vergleich === "HOECHSTENS" ? fuelle(tk.brief.erlaubtBis, { wert: w(c.schwellenwert) }) : c.vergleich === "MINDESTENS" ? fuelle(tk.brief.mindestens, { wert: w(c.schwellenwert) }) : tk.brief.nichtPruefbar;
        const art = name === "LTV" ? "ltv" : name === "DSCR" ? "dscr" : null;
        const ampel: Ampel | null = !c.puffer ? null : art ? ampelAus(ampelMitSchwelle(c.puffer.wert, art, c.schwellenwert)) : c.puffer.eingehalten ? "gruen" : "rot";
        const fakt = s.wert(id, `${name} – ${c.kredit}`, c.puffer?.wert ?? null, prozent ? "prozent" : "faktor", { stichtag: bis, quelle: tk.brief.quelleCovenant, herleitung: tk.brief.herleitungCovenant, fehlt: tk.brief.nichtPruefbar });
        return { ampel, fett: c.kredit, text: `${name} ${c.puffer ? fakt.text : t.analysen.fakten.unbekannt}, ${grenze}` };
      });
      rechts.push({ art: "kasten", ton: "seite", titel: tk.brief.auflagen, bloecke: [{ art: "punkte", punkte }] });
    }
    rechts.push({ art: "verzeichnis", titel: tk.brief.inhalt, eintraege: seiten.map((x) => ({ id: x, titel: titel[x] })) });
    if (!e.absender) luecken.push({ abschnitt: T, text: tk.brief.absenderFehlt });
    const gruss = [tk.brief.gruss, tk.brief.geschaeftsfuehrung, ...(e.absender ? [e.absender] : [])];
    abschnitte.set(id, { id, titel: T, bloecke: [{ art: "spalten", verhaeltnis: "brief", links: [{ art: "textstelle", stelle: "brief", gruss }], rechts }] });
  }

  // ── Seiten 3–6 ────────────────────────────────────────────────────────
  if (e.zusatz) {
    const r = baueKompaktSeiten(e, e.zusatz, seiten, s, t, f, { cashflow, cashflowVor, ausschuettung: ausschuettung({ von, bis }), ausschuettungVor: vp ? ausschuettung(vp) : null, kacheln: blickKacheln, vergleich: vergleichName("bestand"), vergleichZeitraum: halbjahr ? vergleichName("zeitraum") : undefined }, luecken, platz);
    for (const [id, x] of r) abschnitte.set(id, x);
  }
  return { abschnitte, luecken, platz };
}

/** Strengste Grenze einer Kennzahl über alle Covenants (für die Ampel der Kachel). */
function strengste(covenants: readonly KompaktCovenant[], kennzahl: string, vergleich: "HOECHSTENS" | "MINDESTENS"): Decimal | null {
  const werte = covenants.filter((c) => c.kennzahl.trim().toUpperCase() === kennzahl && c.vergleich === vergleich && c.schwellenwert !== null).map((c) => c.schwellenwert!);
  if (!werte.length) return null;
  return werte.reduce((x, y) => (vergleich === "HOECHSTENS" ? (y.lessThan(x) ? y : x) : y.greaterThan(x) ? y : x));
}
