/**
 * Seiten 3–6 der Kompaktform (Prompt 11): Vermietung, Finanzierung, Ergebnis und Liquidität,
 * Kapital und Ausblick. Rechnet nichts Neues außer dem, was die Seiten zeigen müssen und hier
 * nachvollziehbar steht (Summen von Bausteinen, Anschluss-Szenarien); alle Werte, die die KI nennen
 * darf, sind Fakten der jeweiligen Seite. Unbekannt bleibt unbekannt; Listen werden gekürzt, nicht
 * umbrochen („Weitere (n)“). Reine Funktionen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, Ampel, Block, Kachel, Zelle } from "../bericht";
import { monateZwischen, plusMonate, plusTage, type IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import { kontosummen } from "../kapitalkonto";
import { istProzentKennzahl } from "../kredit";
import { BEWIRTSCHAFTUNG_ARTEN } from "../bewirtschaftung";
import { ampelMitSchwelle } from "../schwellen";
import type { KompaktSeite } from "./arten";
import type { Fakt, FaktenSammler } from "./fakten";
import { vergleichsHelfer } from "./jahresbericht";
import { kompaktHelfer, type KompaktEingabe, type KompaktZusatz } from "./kompakt";

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((x, y) => x.plus(y), NULL);
type Luecken = Array<{ abschnitt: string; text: string }>;

/** Zinsbindung in der Kredittabelle rot unter so vielen Monaten */
export const ZINSBINDUNG_ROT_MONATE = 24;
/** Höchstzahlen der Seiten (Platzregeln) */
export const KOMPAKT_MAX = { haeuser: 10, kredite: 8, gesellschafter: 8, termine: 6, risiken: 3, chancen: 3, luecken: 4, gewerbeTop: 3 } as const;

/** Liste auf `max` Einträge kürzen; der Rest kommt als eine Zeile „Weitere (n)“ dazu (11 Häuser → 10 + Weitere). */
export function kuerze<T>(liste: readonly T[], max: number): { zeilen: T[]; rest: T[] } {
  return { zeilen: liste.slice(0, max), rest: liste.slice(max) };
}

/** Monat 1–12 nach dem Stichtag, in den ein Datum fällt (null außerhalb der zwölf Monate). */
export function monatImBand(stichtag: IsoDatum, datum: IsoDatum): number | null {
  if (datum <= stichtag) return null;
  const n = Number(datum.slice(0, 4)) * 12 + Number(datum.slice(5, 7)) - (Number(stichtag.slice(0, 4)) * 12 + Number(stichtag.slice(5, 7)));
  return n >= 1 && n <= 12 ? n : null;
}

/** Monatskürzel des Bands (Monat nach dem Stichtag zuerst) */
export function bandMonate(stichtag: IsoDatum, kuerzel: readonly string[]): string[] {
  return Array.from({ length: 12 }, (_, i) => kuerzel[Number(plusMonate(stichtag.slice(0, 8) + "01", i + 1).slice(5, 7)) - 1]);
}

/** Gewerbemietverträge nach Endjahr: die nächsten vier Jahre, „ab …“ und unbefristet (JNKM je Gruppe). */
export function gewerbeEnden(gewerbe: KompaktZusatz["gewerbe"], stichtag: IsoDatum): { jahre: number[]; werte: Decimal[]; ab: Decimal; unbefristet: Decimal } {
  const start = Number(stichtag.slice(0, 4)) + 1;
  const jahre = [0, 1, 2, 3].map((i) => start + i);
  const werte = jahre.map(() => NULL);
  let ab = NULL;
  let unbefristet = NULL;
  for (const g of gewerbe) {
    if (!g.ende) unbefristet = unbefristet.plus(g.jnkm);
    else {
      const j = Math.max(start, Number(g.ende.slice(0, 4)));
      const i = j - start;
      if (i < 4) werte[i] = werte[i].plus(g.jnkm);
      else ab = ab.plus(g.jnkm);
    }
  }
  return { jahre, werte, ab, unbefristet };
}

/**
 * Anschlussfinanzierung: drei Szenarien (Referenz − 0,6 Pp., heute, + 0,6 Pp.) je Kredit, dessen
 * Zinsbindung bald endet. Mehrzins = Restschuld zum Bindungsende × (neuer Satz − alter Satz);
 * DSCR danach = Ist-JNKM / (Kapitaldienst + Mehrzins). Ohne Referenz, Marge, Satz oder Restschuld
 * laut Plan: unbekannt.
 */
export const SZENARIO_PP = dezimal("0.6");
export function anschlussSzenarien(
  kredite: KompaktZusatz["kredite"],
  ist: { istJahr: Decimal; kapitaldienstJahr: Decimal },
): Array<{ szenario: "tiefer" | "heute" | "hoeher"; saetze: Array<Decimal | null>; mehrzins: Decimal | null; dscr: Decimal | null }> {
  const bald = kredite.filter((k) => k.anschluss);
  return (["tiefer", "heute", "hoeher"] as const).map((sz) => {
    const versatz = sz === "tiefer" ? SZENARIO_PP.negated() : sz === "hoeher" ? SZENARIO_PP : NULL;
    const saetze = bald.map((k) => (k.anschluss!.referenz && k.anschluss!.marge !== null ? k.anschluss!.referenz.satz.plus(versatz).plus(k.anschluss!.marge) : null));
    const teile = bald.map((k, i) => (saetze[i] === null || k.satz === null || k.anschluss!.restEnde === null ? null : k.anschluss!.restEnde.times(saetze[i]!.minus(k.satz)).dividedBy(100)));
    const mehrzins = teile.length && teile.every((x) => x !== null) ? summe(teile as Decimal[]) : null;
    const kd = mehrzins === null ? null : ist.kapitaldienstJahr.plus(mehrzins);
    const dscr = kd === null || kd.lessThanOrEqualTo(0) ? null : ist.istJahr.dividedBy(kd);
    return { szenario: sz, saetze, mehrzins, dscr };
  });
}

/** Balken der Bankauflagen: Ist und Grenze als Anteil einer gemeinsamen Länge (größerer Wert × 1,25). */
export function auflageBalken(ist: Decimal, grenze: Decimal): { ist: number; grenze: number } {
  const max = Decimal_max(ist, grenze).times("1.25");
  if (max.lessThanOrEqualTo(0)) return { ist: 0, grenze: 0 };
  return { ist: Math.min(1, ist.dividedBy(max).toNumber()), grenze: Math.min(1, grenze.dividedBy(max).toNumber()) };
}
const Decimal_max = (a: Decimal, b: Decimal) => (a.greaterThan(b) ? a : b);

export interface KompaktZeitraum {
  cashflow: Decimal | null;
  cashflowVor: Decimal | null;
  ausschuettung: Decimal | null;
  ausschuettungVor: Decimal | null;
  /** Kacheln der ersten Seite (Chancen) */
  kacheln: Kachel[];
  /** „Vorjahr“ bzw. Vergleichsstichtag */
  vergleich: string;
  /** Bezeichnung des Vergleichs für Zeitraumgrößen („Vorjahr“ bzw. „1. Hj. 2025“) */
  vergleichZeitraum?: string;
}

export function baueKompaktSeiten(
  e: KompaktEingabe,
  z: KompaktZusatz,
  seiten: readonly KompaktSeite[],
  s: FaktenSammler,
  t: Texte,
  f: Formatierer,
  zr: KompaktZeitraum,
  luecken: Luecken,
  /** Kürzungen nach den Platzregeln (Hinweise für die Prüfleiste, sperren die Freigabe nicht) */
  platz: Luecken = [],
): Map<string, Abschnitt> {
  const tk = t.analysen.kompakt;
  const tj = t.analysen.jahresbericht;
  const tp = tk.platz;
  const u = t.analysen.fakten.unbekannt;
  const titel = t.analysen.abschnitte;
  const j = e.jahr;
  const gekuerzt = (abschnitt: string, vorlage: string, gezeigt: number, gesamt: number, mehr: Record<string, string | number> = {}) => {
    if (gesamt > gezeigt) platz.push({ abschnitt, text: fuelle(vorlage, { gezeigt, gesamt, rest: gesamt - gezeigt, ...mehr }) });
  };
  const a = j.angaben;
  const { von, bis } = a.zeitraum;
  const zeitraumText = `${f.datum(von)} – ${f.datum(bis)}`;
  const h = kompaktHelfer(f, t);
  const { zeile } = vergleichsHelfer(j, s, t, f);
  const gewaehlt = new Set<string>(seiten);
  const aus = new Map<string, Abschnitt>();
  const ist = j.ist;
  const vor = j.vor;
  const luecke = (abschnitt: string, x: Fakt | null | undefined) => {
    if (x && x.roh === null) luecken.push({ abschnitt, text: `${x.bezeichnung}: ${x.fehlt ?? u}` });
  };
  const kachel = (titelText: string, x: { ist: Fakt; vor?: Fakt; delta?: Fakt }, kurz: string, richtung: "hoeher" | "niedriger", zusatz?: string | null, ampel?: Ampel | null): Kachel => {
    const d = x.delta;
    const ton = !d || d.roh === null || dezimal(d.roh).isZero() ? "neutral" : dezimal(d.roh).isPositive() === (richtung === "hoeher") ? "gut" : "schlecht";
    return {
      titel: titelText,
      wert: h.zelle(x.ist, kurz),
      vorjahr: x.vor ? `${zr.vergleich} ${x.vor.roh === null ? u : x.vor.text}` : null,
      delta: d && d.roh !== null ? { text: d.text, ton } : null,
      zusatz: zusatz ?? null,
      ampel: ampel ?? null,
    };
  };

  // ── Seite 3 · Vermietung ───────────────────────────────────────────
  if (gewaehlt.has("kompaktVermietung")) {
    const id = "kompaktVermietung";
    const T = titel[id];
    const tv = tk.vermietung;
    const bloecke: Block[] = [];
    const leer = zeile(id, tv.leerstand, ist.leerstandQuote, vor ? vor.leerstandQuote : undefined, "prozent", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.leerstand, fehlt: tj.fehlt.flaeche });
    s.wert(id, `${tv.leerstand} (m²)`, ist.leerFlaeche, "flaeche", { stichtag: bis, quelle: tj.quellen.miete });
    const mitGewerbe = z.gewerbe.length > 0;
    const walt = zeile(id, tv.walt, z.waltGewerbe, j.vergleichStichtag ? z.waltGewerbeVor : undefined, "zahl", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.walt, fehlt: tj.fehlt.walt, stellen: 1 });
    const rueck = s.wert(id, tv.rueckstand, j.rueckstand.wert, "betrag", { stichtag: bis, quelle: tj.quellen.miete, fehlt: j.rueckstand.fehlt ?? undefined });
    const ampelLeer = ampelMitSchwelle(ist.leerstandQuote, "leerstand");
    bloecke.push({
      art: "kacheln",
      kacheln: [
        kachel(tv.leerstand, leer, leer.ist.roh === null ? u : f.prozent(dezimal(leer.ist.roh), 1), "niedriger", fuelle(tv.leerstandZusatz, { flaeche: `${f.zahl(ist.leerFlaeche, 0)} m²` }), ampelLeer ? ampelLeer.ampel : null),
        mitGewerbe ? kachel(tv.walt, walt, walt.ist.roh === null ? u : fuelle(tk.jahre, { wert: f.zahl(dezimal(walt.ist.roh), 1) }), "hoeher") : { titel: tv.walt, wert: { text: tv.keinGewerbe }, vorjahr: null, delta: null },
        { titel: tv.rueckstand, wert: h.zelle(rueck, rueck.roh === null ? u : f.betragKurz(dezimal(rueck.roh))), vorjahr: null, delta: null },
      ],
    });
    luecke(T, leer.ist);
    if (mitGewerbe) luecke(T, walt.ist);
    luecke(T, rueck);

    // Häuser: höchstens zehn Zeilen, Rest als „Weitere (n Häuser)“
    const hs = [...j.haeuser].sort((x, y) => (y.istJahr ?? NULL).comparedTo(x.istJahr ?? NULL));
    const k = kuerze(hs, KOMPAKT_MAX.haeuser);
    gekuerzt(T, tp.haeuser, k.zeilen.length, hs.length);
    const quote = (l: Decimal | null) => (l === null ? { text: u, unbekannt: true } : { text: f.prozent(l, 1), typ: "prozent" as const, roh: l.toFixed(4) });
    const zeilen: Zelle[][] = k.zeilen.map((x) => [
      { text: x.name },
      { text: `${f.zahl(x.flaeche, 0)} m²`, typ: "flaeche", roh: x.flaeche.toFixed(2) },
      x.istJahr === null ? { text: u, unbekannt: true } : { text: `${h.betrag(x.istJahr)}${x.mieteUnvollstaendig ? "*" : ""}`, typ: "betrag", roh: x.istJahr.toFixed(2) },
      quote(x.leerstand),
    ]);
    if (k.rest.length) {
      const jnkm = k.rest.some((x) => x.istJahr === null) ? null : summe(k.rest.map((x) => x.istJahr!));
      zeilen.push([{ text: fuelle(tv.weitereHaeuser, { anzahl: k.rest.length }) }, { text: `${f.zahl(summe(k.rest.map((x) => x.flaeche)), 0)} m²`, typ: "flaeche" }, jnkm === null ? { text: u, unbekannt: true } : { text: h.betrag(jnkm), typ: "betrag" }, { text: "–" }]);
    }
    const sumJnkm = hs.some((x) => x.istJahr === null) ? null : summe(hs.map((x) => x.istJahr!));
    const tab: Block = {
      art: "tabelle",
      titel: tv.haeuser,
      titelZusatz: fuelle(tj.spalten.stichtag, { datum: f.datum(bis) }),
      spalten: [{ titel: tv.haus }, { titel: tv.flaeche, typ: "flaeche" }, { titel: tv.jnkm, typ: "betrag" }, { titel: tv.leerQuote, typ: "prozent" }],
      zeilen,
      summe: [{ text: tk.summe }, { text: `${f.zahl(ist.flaeche, 0)} m²`, typ: "flaeche" }, sumJnkm === null ? { text: u, unbekannt: true } : { text: h.betrag(sumJnkm), typ: "betrag" }, quote(ist.leerstandQuote)],
    };

    // Gewerbe: Vertragsenden und größte Mieter
    const rechts: Block[] = [];
    if (z.gewerbe.length) {
      const g = gewerbeEnden(z.gewerbe, bis);
      const x = [...g.jahre.map(String), fuelle(tv.ab, { jahr: g.jahre[3] + 1 }), ...(g.unbefristet.isZero() ? [] : [tv.unbefristet])];
      const werte = [...g.werte, g.ab, ...(g.unbefristet.isZero() ? [] : [g.unbefristet])];
      rechts.push({
        art: "diagramm",
        diagramm: {
          titel: tv.enden,
          einheit: "€",
          art: "saeulen",
          typ: "betrag",
          x,
          reihen: [{ name: tv.endenReihe, werte: werte.map((w) => w.toFixed(2)) }],
          punktTon: x.map((_, i) => (i === 0 ? "warnung" : "akzent")),
          werteZeigen: true,
          ohneLegende: true,
          quelle: tv.quelleEnden,
          stand: bis,
        },
      });
      // Top-3: mit Namen nur, wenn „Mieternamen“ gewählt ist (topGewerbe), sonst Nutzungsart und Haus
      const top = j.topGewerbe && a.mieternamen ? j.topGewerbe.map((m) => ({ name: m.name, flaeche: m.flaeche, jnkm: m.jnkm, ende: m.ende })) : [...z.gewerbe].sort((p, q) => q.jnkm.comparedTo(p.jnkm)).map((m) => ({ name: fuelle(tv.gewerbeIn, { haus: m.haus }), flaeche: m.flaeche, jnkm: m.jnkm, ende: m.ende }));
      rechts.push({
        art: "tabelle",
        titel: tv.top,
        spalten: [{ titel: tv.mieter }, { titel: tv.jnkm, typ: "betrag" }, { titel: tv.ende, typ: "datum" }],
        zeilen: top.slice(0, KOMPAKT_MAX.gewerbeTop).map((m) => {
          const bald = m.ende !== null && monateZwischen(bis, m.ende) < 12;
          return [{ text: m.name }, { text: h.betrag(m.jnkm), typ: "betrag", roh: m.jnkm.toFixed(2) }, m.ende ? { text: f.datum(m.ende), typ: "datum", ...(bald ? { ton: "warnung" as const } : {}) } : { text: tv.unbefristet }];
        }),
      });
    }
    bloecke.push(rechts.length ? { art: "spalten", verhaeltnis: "halb", links: [tab], rechts } : tab);
    const leerSumme = z.leer.reduce((x, y) => x + y.anzahl, 0);
    if (leerSumme > 0) gekuerzt(T, tp.leer, 4, z.leer.length);
    bloecke.push({
      art: "text",
      text: leerSumme === 0 ? tv.leerKeine : fuelle(tv.leerSatz, { anzahl: leerSumme, flaeche: `${f.zahl(ist.leerFlaeche, 0)} m²`, liste: z.leer.slice(0, 4).map((x) => fuelle(tv.leerEinheit, { haus: x.haus, anzahl: x.anzahl })).join(", ") + (z.leer.length > 4 ? " …" : "") }),
    });
    aus.set(id, { id, titel: T, bloecke });
  }

  // ── Seite 4 · Finanzierung ─────────────────────────────────────────
  if (gewaehlt.has("kompaktFinanzierung") && z.kredite.length) {
    const id = "kompaktFinanzierung";
    const T = titel[id];
    const tf = tk.finanzierung;
    const bloecke: Block[] = [];
    const betragZ = (d: Decimal | null, o: Partial<Zelle> = {}): Zelle => (d === null ? { text: u, unbekannt: true, ...o } : { text: h.betrag(d), typ: "betrag", roh: d.toFixed(2), ...o });
    const satzZ = (d: Decimal | null): Zelle => (d === null ? { text: u, unbekannt: true } : { text: f.prozent(d, 2), typ: "prozent", roh: d.toFixed(4) });
    const bindungZ = (d: IsoDatum | null): Zelle => {
      if (!d) return { text: "–" };
      const monate = monateZwischen(bis, d);
      // Prompt 11: Zinsbindung unter 24 Monaten rot (Anschlussfinanzierung steht an)
      return { text: f.datum(d), typ: "datum", ...(monate < ZINSBINDUNG_ROT_MONATE ? { ton: "schlecht" as const } : {}) };
    };
    // Über acht Kredite: je Bank zusammengefasst
    type Zeile = { bank: string; sicherheit: string; satz: Decimal | null; bindung: IsoDatum | null; tilgung: Decimal; restVor: Decimal | null; rest: Decimal | null };
    let zeilen: Zeile[] = z.kredite.map((k) => ({ bank: k.bank, sicherheit: k.sicherheit, satz: k.satz, bindung: k.zinsbindungBis, tilgung: k.tilgung, restVor: k.restVor?.betrag ?? null, rest: k.rest?.betrag ?? null }));
    const gewichtet = (l: Array<{ satz: Decimal | null; rest: Decimal | null }>) => {
      if (l.some((x) => x.satz === null || x.rest === null)) return null;
      const r = summe(l.map((x) => x.rest!));
      return r.isZero() ? null : summe(l.map((x) => x.satz!.times(x.rest!))).dividedBy(r);
    };
    const mitSumme = (l: Array<Decimal | null>) => (l.some((x) => x === null) ? null : summe(l as Decimal[]));
    if (zeilen.length > KOMPAKT_MAX.kredite) {
      const banken = [...new Set(zeilen.map((x) => x.bank))];
      platz.push({ abschnitt: T, text: fuelle(tp.kredite, { gesamt: zeilen.length, zeilen: banken.length }) });
      zeilen = banken.map((b) => {
        const l = zeilen.filter((x) => x.bank === b);
        const bindungen = l.map((x) => x.bindung).filter((x): x is IsoDatum => !!x).sort();
        return { bank: b, sicherheit: fuelle(tf.kredite_n, { anzahl: l.length }), satz: gewichtet(l), bindung: bindungen[0] ?? null, tilgung: summe(l.map((x) => x.tilgung)), restVor: mitSumme(l.map((x) => x.restVor)), rest: mitSumme(l.map((x) => x.rest)) };
      });
    }
    const restSumme = s.wert(id, `${tf.rest} ${tk.gesamt}`, mitSumme(z.kredite.map((k) => k.rest?.betrag ?? null)), "betrag", { stichtag: bis, quelle: tj.quellen.salden, herleitung: tj.herleitungen.restschuld, fehlt: tj.fehlt.restschuld });
    const zins = s.wert(id, tf.summe, gewichtet(z.kredite.map((k) => ({ satz: k.satz, rest: k.rest?.betrag ?? null }))), "prozent", { stichtag: bis, quelle: tj.quellen.salden, herleitung: tf.summe, stellen: 2 });
    luecke(T, restSumme);
    const mitVor = !!j.vergleichStichtag;
    bloecke.push({
      art: "tabelle",
      titel: tf.kredite,
      titelZusatz: fuelle(tj.spalten.stichtag, { datum: f.datum(bis) }),
      spalten: [
        { titel: tf.bank },
        { titel: tf.sicherheit },
        { titel: tf.zins, typ: "prozent" },
        { titel: tf.zinsbindung, typ: "datum" },
        { titel: tf.tilgung, typ: "betrag" },
        ...(mitVor ? [{ titel: j.halbjahr ? `${tf.rest} ${zr.vergleich}` : tf.restVor, typ: "betrag" as const }] : []),
        { titel: tf.rest, typ: "betrag" },
      ],
      zeilen: zeilen.map((x) => [{ text: x.bank }, { text: x.sicherheit }, satzZ(x.satz), bindungZ(x.bindung), betragZ(x.tilgung), ...(mitVor ? [betragZ(x.restVor)] : []), betragZ(x.rest)]),
      summe: [
        { text: tf.summe },
        { text: "" },
        h.zelle(zins, zins.roh === null ? u : f.prozent(dezimal(zins.roh), 2)),
        { text: "" },
        betragZ(summe(z.kredite.map((k) => k.tilgung))),
        ...(mitVor ? [betragZ(mitSumme(z.kredite.map((k) => k.restVor?.betrag ?? null)))] : []),
        h.betragZelle(restSumme),
      ],
    });

    // Bankauflagen als Balken mit Grenze und Puffer-Satz
    const mitPuffer = e.covenants.filter((c) => c.puffer && c.schwellenwert !== null);
    gekuerzt(T, tp.auflagen, 5, mitPuffer.length);
    const auflagen = mitPuffer
      .slice(0, 5)
      .map((c) => {
        const p = c.puffer!;
        const name = c.kennzahl.trim().toUpperCase();
        const prozent = istProzentKennzahl(name);
        const w = (d: Decimal) => (prozent ? f.prozent(d, 1) : f.faktor(d, 2));
        const art = name === "LTV" ? "ltv" : name === "DSCR" ? "dscr" : null;
        const am = art ? ampelMitSchwelle(p.wert, art, c.schwellenwert) : null;
        const sp = p.spielraum[0];
        const satz = !p.eingehalten ? tf.puffer.verletzt : sp ? fuelle(tf.puffer[sp.art], { prozent: f.prozent(sp.prozent, 0) }) : tf.puffer.ohne;
        const b = auflageBalken(p.wert, c.schwellenwert!);
        const fakt = s.wert(id, `${name} – ${c.kredit}`, p.wert, prozent ? "prozent" : "faktor", { stichtag: bis, quelle: tk.brief.quelleCovenant, herleitung: tk.brief.herleitungCovenant });
        return { name: `${name} · ${c.kredit}`, ist: h.zelle(fakt, w(p.wert)), grenze: { text: w(c.schwellenwert!) }, balkenIst: b.ist, balkenGrenze: b.grenze, ampel: am ? am.ampel : p.eingehalten ? ("gruen" as const) : ("rot" as const), satz };
      });
    if (auflagen.length) bloecke.push({ art: "auflagen", titel: tf.auflagen, zeilen: auflagen });

    // Anschlussfinanzierung (nur, wenn eine Zinsbindung in 36 Monaten endet)
    const bald = z.kredite.filter((k) => k.anschluss);
    if (bald.length) {
      const ohne = bald.filter((k) => !k.anschluss!.referenz || k.anschluss!.marge === null);
      if (ohne.length) bloecke.push({ art: "text", ton: "hinweis", text: fuelle(tf.anschlussOhneReferenz, { kredite: ohne.map((k) => k.name).join(", ") }) });
      else {
        const sz = anschlussSzenarien(bald, ist);
        const bis36 = bald.map((k) => k.anschluss!.bis).sort().at(-1)!;
        const ref = bald[0].anschluss!.referenz!;
        bloecke.push({
          art: "tabelle",
          titel: tf.anschluss,
          titelZusatz: fuelle(tf.anschlussZusatz, { datum: f.datum(bis36) }),
          spalten: [{ titel: tf.szenario }, { titel: tf.anschlusszins, typ: "prozent" }, { titel: tf.mehrzins, typ: "betrag" }, { titel: tf.dscrDanach, typ: "faktor" }],
          zeilen: sz.map((x) => {
            const mz = s.wert(id, `${tf.mehrzins} (${tf.szenarien[x.szenario]})`, x.mehrzins, "betrag", { quelle: tf.anschlussHinweis, herleitung: tf.anschlussHinweis, fehlt: tj.fehlt.restschuld });
            const ds = s.wert(id, `${tf.dscrDanach} (${tf.szenarien[x.szenario]})`, x.dscr, "faktor", { quelle: tf.anschlussHinweis });
            const am = x.dscr ? ampelMitSchwelle(x.dscr, "dscr") : null;
            return [
              { text: tf.szenarien[x.szenario], ...(x.szenario === "heute" ? { fett: true } : {}) },
              { text: x.saetze.map((d) => (d === null ? u : f.prozent(d, 2))).join(" / ") },
              h.betragZelle(mz),
              h.zelle(ds, x.dscr === null ? u : f.faktor(x.dscr, 2), am && am.ampel !== "gruen" ? { ton: am.ampel === "rot" ? "schlecht" : "warnung" } : {}),
            ];
          }),
        });
        bloecke.push({ art: "fussnote", text: fuelle(tf.anschlussHinweis, { referenz: ref.name, datum: f.datum(ref.stichtag) }) });
      }
    }

    // Restschuld je Kredit bis zum letzten Ende der Zinsbindung (gestapelt; Jahre ohne Plan leer)
    if (z.planJahre.length >= 2 && z.kredite.some((k) => k.plan.slice(1).some((x) => x !== null))) {
      // höchstens sechs Kredite einzeln, die übrigen als eine Reihe „Weitere“ (Jahr mit Lücke = unbekannt)
      const kr = z.kredite.length > 6 ? z.kredite.slice(0, 5) : z.kredite;
      const rest = z.kredite.slice(kr.length);
      gekuerzt(T, tp.restschuld, kr.length, z.kredite.length);
      const reihen = kr.map((k) => ({ name: k.bank === k.name ? k.name : `${k.bank} · ${k.name}`, werte: k.plan.map((x) => (x === null ? null : x.toFixed(2))) }));
      if (rest.length)
        reihen.push({
          name: fuelle(tk.weitere, { anzahl: rest.length }),
          werte: z.planJahre.map((_, i) => (rest.some((k) => k.plan[i] === null || k.plan[i] === undefined) ? null : summe(rest.map((k) => k.plan[i]!)).toFixed(2))),
        });
      bloecke.push({
        art: "diagramm",
        diagramm: {
          titel: tf.restschuldVerlauf,
          einheit: "€",
          art: "saeulen",
          typ: "betrag",
          gestapelt: true,
          x: z.planJahre.map(String),
          reihen,
          reihenTon: reihen.map((_, i) => (i === 0 ? "akzent" : i === 1 ? "dunkel" : i === 2 ? "grau" : null)),
          quelle: tf.quelleVerlauf,
          stand: bis,
        },
      });
    }
    aus.set(id, { id, titel: T, bloecke });
  }

  // ── Seite 5 · Ergebnis und Liquidität ──────────────────────────────
  if (gewaehlt.has("kompaktErgebnis")) {
    const id = "kompaktErgebnis";
    const T = titel[id];
    const te = tk.ergebnis;
    const ueber = (m: typeof j.monate | null, w: (k: (typeof j.monate)[number]["k"]) => Decimal | null): Decimal | null => {
      if (!m || !m.length) return null;
      const l = m.map((x) => w(x.k));
      return l.some((x) => x === null) ? null : summe(l as Decimal[]).dividedBy(12);
    };
    const soll = ueber(j.monate, (k) => k.sollJahr);
    const istM = ueber(j.monate, (k) => k.istJahr);
    const noi = ueber(j.monate, (k) => k.noi);
    const sollV = ueber(j.monateVor, (k) => k.sollJahr);
    const istV = ueber(j.monateVor, (k) => k.istJahr);
    const noiV = ueber(j.monateVor, (k) => k.noi);
    const kd = j.kapitaldienst;
    const minus = (x: Decimal | null, y: Decimal | null) => (x === null || y === null ? null : x.minus(y));
    const liqDelta = j.liquiditaet.wert !== null && j.liquiditaet.vor !== null ? j.liquiditaet.wert.minus(j.liquiditaet.vor) : null;
    const nachAus = minus(zr.cashflow, zr.ausschuettung);
    const uebrige = minus(liqDelta, nachAus);
    const opt = { quelle: te.quelle };
    const mitVor = !!j.monateVor;
    const posten: Array<{ name: string; ist: Decimal | null; vor: Decimal | null | undefined; summe: boolean }> = [
      { name: te.soll, ist: soll, vor: mitVor ? sollV : undefined, summe: true },
      { name: te.leerstand, ist: minus(istM, soll), vor: mitVor ? minus(istV, sollV) : undefined, summe: false },
      { name: te.istMiete, ist: istM, vor: mitVor ? istV : undefined, summe: true },
      { name: te.bewirtschaftung, ist: minus(noi, istM), vor: mitVor ? minus(noiV, istV) : undefined, summe: false },
      { name: te.noi, ist: noi, vor: mitVor ? noiV : undefined, summe: true },
      { name: te.zinsen, ist: kd.zinsen.negated(), vor: mitVor ? (kd.zinsenVor?.negated() ?? null) : undefined, summe: false },
      { name: te.tilgung, ist: kd.tilgung.negated(), vor: mitVor ? (kd.tilgungVor?.negated() ?? null) : undefined, summe: false },
      { name: te.cashflow, ist: zr.cashflow, vor: mitVor ? zr.cashflowVor : undefined, summe: true },
      { name: te.ausschuettungen, ist: zr.ausschuettung?.negated() ?? null, vor: mitVor ? (zr.ausschuettungVor?.negated() ?? null) : undefined, summe: false },
      ...(liqDelta !== null ? [{ name: te.uebrige, ist: uebrige, vor: undefined, summe: false }, { name: te.liquiditaet, ist: liqDelta, vor: undefined, summe: true }] : []),
    ];
    const fakten = posten.map((p) => zeile(id, p.name, p.ist, p.vor, "betrag", "zeitraum", opt));
    for (const x of fakten) luecke(T, x.ist);
    const bloecke: Block[] = [];
    // Wasserfall: Summen stehen auf 0, Veränderungen dazwischen; mit Lücke kein Diagramm
    // Laufender Stand darf nicht unter null fallen (sonst wäre der gestapelte Wasserfall falsch): dann nur bis zum
    // letzten darstellbaren Zwischenergebnis; die Tabelle darunter zeigt immer alle Posten
    const darstellbarBis = (() => {
      let laufend = NULL;
      let letzteSumme = -1;
      for (let i = 0; i < posten.length; i++) {
        const p = posten[i];
        if (p.ist === null) break;
        laufend = p.summe ? p.ist : laufend.plus(p.ist);
        if (laufend.isNegative()) break;
        if (p.summe) letzteSumme = i;
      }
      return letzteSumme;
    })();
    const letzteSumme = posten.reduce((x, p, i) => (p.summe ? i : x), -1);
    if (darstellbarBis < 2) platz.push({ abschnitt: T, text: tp.wasserfallOhne });
    else if (darstellbarBis < letzteSumme) platz.push({ abschnitt: T, text: fuelle(tp.wasserfall, { bis: posten[darstellbarBis].name }) });
    if (darstellbarBis >= 2) {
      const teil = posten.slice(0, darstellbarBis + 1);
      bloecke.push({
        art: "diagramm",
        diagramm: {
          titel: te.wasserfall,
          einheit: "€",
          art: "wasserfall",
          typ: "betrag",
          x: teil.map((p) => p.name),
          reihen: [{ name: te.wasserfall, werte: teil.map((p) => p.ist!.toFixed(2)) }],
          summen: teil.map((p, i) => (p.summe ? i : -1)).filter((i) => i >= 0),
          punktTon: teil.map((p, i) => (p.summe ? (i === teil.length - 1 ? "akzent" : "dunkel") : p.ist!.isNegative() ? "abzug" : "gut")),
          werteZeigen: true,
          ohneLegende: true,
          quelle: te.quelle,
          stand: bis,
        },
      });
    }
    bloecke.push({
      art: "tabelle",
      spalten: [{ titel: te.posten }, ...(mitVor ? [{ titel: zr.vergleichZeitraum ?? te.vorjahr, typ: "betrag" as const }] : []), { titel: te.ist, typ: "betrag" }, ...(mitVor ? [{ titel: te.delta, typ: "betrag" as const }] : [])],
      zeilen: fakten.map((x, i) => [{ text: posten[i].name, ...(posten[i].summe ? { fett: true } : {}) }, ...(mitVor ? [x.vor ? h.betragZelle(x.vor) : { text: "–" }] : []), h.betragZelle(x.ist, posten[i].summe ? { fett: true } : {}), ...(mitVor ? [x.delta ? h.betragZelle(x.delta) : { text: "–" }] : [])]),
      zeilenArt: posten.map((p) => (p.summe ? "zwischensumme" : null)),
    });
    // Kosten nach Kostenart und Konten nebeneinander
    const ta = t.ertrag.arten;
    const kostenFakten = BEWIRTSCHAFTUNG_ARTEN.map((art) =>
      zeile(id, `${te.kosten}: ${ta[art]}`, ist.kostenFehlend[art] > 0 && ist.kostenNachArt[art].isZero() ? null : ist.kostenNachArt[art], vor ? vor.kostenNachArt[art] : undefined, "betrag", "bestand", { quelle: tj.quellen.kosten, fehlt: tj.fehlt.bewirtschaftung, stern: ist.kostenFehlend[art] > 0 }),
    );
    const kosten: Block = {
      art: "tabelle",
      titel: te.kosten,
      spalten: [{ titel: te.kostenart }, ...(vor ? [{ titel: j.halbjahr ? zr.vergleich : te.vorjahr, typ: "betrag" as const }] : []), { titel: te.ist, typ: "betrag" }],
      zeilen: kostenFakten.map((x, i) => [{ text: ta[BEWIRTSCHAFTUNG_ARTEN[i]] }, ...(vor ? [x.vor ? h.betragZelle(x.vor) : { text: "–" }] : []), h.betragZelle(x.ist)]),
    };
    // höchstens sechs Konten einzeln, die übrigen als „Weitere“; die Summe zeigt immer alle
    const kontenZeilen = z.konten.length > 6 ? z.konten.slice(0, 5) : z.konten;
    const kontenRest = z.konten.slice(kontenZeilen.length);
    gekuerzt(T, tp.konten, kontenZeilen.length, z.konten.length);
    const restWert = (w: (k: (typeof z.konten)[number]) => Decimal | null) => (kontenRest.some((k) => w(k) === null) ? null : summe(kontenRest.map((k) => w(k)!)));
    const konten: Block = {
      art: "tabelle",
      titel: te.konten,
      spalten: [{ titel: te.konto }, ...(j.vergleichStichtag ? [{ titel: j.halbjahr ? zr.vergleich : te.vorjahr, typ: "betrag" as const }] : []), { titel: te.ist, typ: "betrag" }],
      zeilen: [
        ...kontenZeilen.map((k): Zelle[] => [{ text: k.name }, ...(j.vergleichStichtag ? [k.vor === null ? { text: u, unbekannt: true } : { text: h.betrag(k.vor), typ: "betrag" as const }] : []), k.wert === null ? { text: u, unbekannt: true } : { text: h.betrag(k.wert), typ: "betrag", stichtag: k.stichtag ?? undefined }]),
        ...(kontenRest.length
          ? [
              [
                { text: fuelle(tk.weitere, { anzahl: kontenRest.length }) },
                ...(j.vergleichStichtag ? [((v) => (v === null ? { text: u, unbekannt: true } : { text: h.betrag(v), typ: "betrag" as const }))(restWert((k) => k.vor))] : []),
                ((v) => (v === null ? { text: u, unbekannt: true } : { text: h.betrag(v), typ: "betrag" as const }))(restWert((k) => k.wert)),
              ] as Zelle[],
            ]
          : []),
      ],
      ...(z.konten.length ? { summe: [{ text: tk.summe }, ...(j.vergleichStichtag ? [j.liquiditaet.vor === null ? { text: u, unbekannt: true } : { text: h.betrag(j.liquiditaet.vor), typ: "betrag" as const }] : []), j.liquiditaet.wert === null ? { text: u, unbekannt: true } : { text: h.betrag(j.liquiditaet.wert), typ: "betrag" }] } : {}),
    };
    bloecke.push(z.konten.length ? { art: "spalten", verhaeltnis: "halb", links: [kosten], rechts: [konten] } : kosten);
    const ab = j.abschluss;
    const jue = ab?.werte.jahresergebnis ?? null;
    if (ab && jue !== null) {
      const x = s.wert(id, fuelle(te.jahresueberschuss, { jahr: ab.jahr, wert: "", entwurf: "" }).replace(/[: .]+$/, ""), jue, "betrag", { stichtag: ab.ende, quelle: ab.quelle });
      bloecke.push({ art: "text", text: fuelle(te.jahresueberschuss, { jahr: ab.jahr, wert: x.text, entwurf: ab.entwurf ? te.entwurf : "" }) });
    }
    aus.set(id, { id, titel: T, bloecke });
  }

  // ── Seite 6 · Kapital und Ausblick ─────────────────────────────────
  if (gewaehlt.has("kompaktKapital")) {
    const id = "kompaktKapital";
    const T = titel[id];
    const tc = tk.kapital;
    const bloecke: Block[] = [];
    if (j.gesellschafter.length) {
      const vorTag = plusTage(von, -1);
      const zeilen = j.gesellschafter.map((g) => {
        const anfang = kontosummen(g.bewegungen, vorTag);
        const ende = kontosummen(g.bewegungen, bis);
        return { name: g.name, anfang: anfang.saldo, einlagen: ende.einlagen.minus(anfang.einlagen), entnahmen: ende.ausschuettungen.plus(ende.rueckzahlungen).minus(anfang.ausschuettungen).minus(anfang.rueckzahlungen), ende: ende.saldo, ohneDatum: ende.ohneDatum };
      });
      const k = kuerze(zeilen, KOMPAKT_MAX.gesellschafter);
      gekuerzt(T, tp.gesellschafter, k.zeilen.length, zeilen.length);
      const zelle = (d: Decimal, unvollst: boolean): Zelle => ({ text: `${h.betrag(d)}${unvollst ? "*" : ""}`, typ: "betrag", roh: d.toFixed(2) });
      const rest = k.rest.length ? [[{ text: fuelle(tk.weitere, { anzahl: k.rest.length }) }, zelle(summe(k.rest.map((x) => x.anfang)), false), zelle(summe(k.rest.map((x) => x.einlagen)), false), zelle(summe(k.rest.map((x) => x.entnahmen)), false), zelle(summe(k.rest.map((x) => x.ende)), false)]] : [];
      const gesamtEnde = s.wert(id, `${tc.konten}: ${tc.ende}`, summe(zeilen.map((x) => x.ende)), "betrag", { stichtag: bis, quelle: tj.quellen.kapital, herleitung: tj.herleitungen.ausschuettungen });
      if (zeilen.some((x) => x.ohneDatum > 0)) luecken.push({ abschnitt: T, text: tj.keineGesellschafter });
      bloecke.push({
        art: "tabelle",
        titel: tc.konten,
        titelZusatz: zeitraumText,
        spalten: [{ titel: tc.gesellschafter }, { titel: tc.anfang, typ: "betrag" }, { titel: tc.einlagen, typ: "betrag" }, { titel: tc.entnahmen, typ: "betrag" }, { titel: tc.ende, typ: "betrag" }],
        zeilen: [...k.zeilen.map((x) => [{ text: x.name }, zelle(x.anfang, x.ohneDatum > 0), zelle(x.einlagen, false), zelle(x.entnahmen, false), zelle(x.ende, x.ohneDatum > 0)]), ...rest],
        summe: [{ text: tk.summe }, zelle(summe(zeilen.map((x) => x.anfang)), false), zelle(summe(zeilen.map((x) => x.einlagen)), false), zelle(summe(zeilen.map((x) => x.entnahmen)), false), h.betragZelle(gesamtEnde)],
      });
    }
    // Termine der nächsten zwölf Monate mit Monatsband
    const termine = [...z.termine].sort((x, y) => x.datum.localeCompare(y.datum)).filter((x) => monatImBand(bis, x.datum) !== null);
    gekuerzt(T, tp.termine, KOMPAKT_MAX.termine, termine.length);
    if (termine.length) {
      for (const x of termine.slice(0, KOMPAKT_MAX.termine)) s.ereignis(id, `${x.art}: ${x.objekt}`, x.datum, x.grundlage);
      bloecke.push({
        art: "termine",
        titel: tc.termine,
        monate: bandMonate(bis, tk.monate),
        zeilen: termine.slice(0, KOMPAKT_MAX.termine).map((x) => ({ wann: f.datum(x.datum), text: `${x.art} · ${x.objekt}`, monate: [monatImBand(bis, x.datum)!] })),
      });
    }
    // Risiken (hoch zuerst) und Chancen (Verbesserungen der ersten Seite), je höchstens drei
    const risiken = [...z.risiken].sort((x, y) => (x.stufe === y.stufe ? 0 : x.stufe === "hoch" ? -1 : 1)).slice(0, KOMPAKT_MAX.risiken);
    const alleChancen = zr.kacheln.filter((k) => k.delta?.ton === "gut");
    const chancen = alleChancen.slice(0, KOMPAKT_MAX.chancen);
    gekuerzt(T, tp.risiken, KOMPAKT_MAX.risiken, z.risiken.length);
    gekuerzt(T, tp.chancen, KOMPAKT_MAX.chancen, alleChancen.length);
    bloecke.push({
      art: "spalten",
      verhaeltnis: "halb",
      links: [{ art: "punkte", titel: tc.risiken, punkte: risiken.length ? risiken.map((r) => ({ ampel: r.stufe === "hoch" ? ("rot" as const) : ("gelb" as const), fett: r.objekt || r.art, text: r.text })) : [{ text: tc.keineRisiken }] }],
      rechts: [{ art: "punkte", titel: tc.chancen, punkte: chancen.length ? chancen.map((k) => ({ ampel: "gruen" as const, text: fuelle(tc.chance, { name: k.titel, delta: k.delta!.text, vergleich: zr.vergleich }) })) : [{ text: tc.keineChancen }] }],
    });
    // Was im Tool noch fehlt: Datenlücken des ganzen Berichts, höchstens vier
    const alle = [...new Map(luecken.map((l) => [l.text, l])).values()];
    gekuerzt(T, tp.luecken, KOMPAKT_MAX.luecken, alle.length);
    if (alle.length) {
      bloecke.push({
        art: "kasten",
        ton: "luecke",
        titel: tc.fehlt,
        bloecke: [{ art: "punkte", punkte: [...alle.slice(0, KOMPAKT_MAX.luecken).map((l) => ({ text: l.text })), ...(alle.length > KOMPAKT_MAX.luecken ? [{ text: fuelle(tc.weitere, { anzahl: alle.length - KOMPAKT_MAX.luecken }) }] : [])] }],
      });
    }
    bloecke.push({ art: "fussnote", text: fuelle(tc.fussnote, { datum: f.datum(bis) }) });
    aus.set(id, { id, titel: T, bloecke });
  }
  return aus;
}
