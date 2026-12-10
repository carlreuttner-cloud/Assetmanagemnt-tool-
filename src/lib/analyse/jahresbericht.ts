/**
 * Fachabschnitte von Jahres- und Halbjahresbericht (Prompt 10, Abschnitte 5.2 und 5.3): Grundlagen,
 * Vermietung, Ertragslage, Finanzlage, Vermögenslage, Plan-Ist, Kapital und Gesellschafter,
 * Instandhaltung und Investitionen. Rechnet nichts Neues: Kennzahlen kommen aus `kennzahlenAus`,
 * Restschulden nur aus Belegen (`restschuldNachweis`), GuV und Bilanz nur aus erfassten Abschlüssen,
 * Plan-Ist über `planIst`. Vergleiche rechnet der Faktensammler. Reine Funktionen.
 *
 * Halbjahr: Bestandsgrößen zum Halbjahresende gegen den Vergleichsstichtag (31.12. Vorjahr),
 * Zeitraumgrößen gegen das Halbjahr des Vorjahrs; keine GuV für das Halbjahr, kein Hochrechnen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, AnalyseAngaben, Block, BerichtDiagramm, Zelle } from "../bericht";
import type { IsoDatum } from "../datum";
import { GUV_POSTEN, BILANZ_POSTEN, rechne, type Posten } from "../finanzen";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import type { Kennzahlen } from "../kennzahlen";
import type { Bewegung } from "../kapitalkonto";
import type { RestschuldNachweis } from "../kredit";
import { planIst, type PlanWerte, type PlanZeile } from "../plan-ist";
import type { Fakt, FaktenSammler } from "./fakten";

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((s, x) => s.plus(x), NULL);

export interface AbschlussSumme {
  /** Summe je Posten über die Gesellschaften; null, sobald einer Gesellschaft der Posten fehlt */
  werte: Record<Posten, Decimal | null>;
  jahr: number;
  ende: IsoDatum;
  entwurf: boolean;
  quelle: string;
  /** Gesellschaften ohne erfassten Abschluss */
  fehlen: string[];
}

export interface JahresEingabe {
  angaben: AnalyseAngaben;
  halbjahr: boolean;
  /** Stichtag des Bestandsvergleichs (Jahr: Ende Vorjahr; Halbjahr: 31.12. Vorjahr); null ohne Vergleich */
  vergleichStichtag: IsoDatum | null;
  ist: Kennzahlen;
  vor: Kennzahlen | null;
  /** Kennzahlen je Monatsende im Zeitraum und in der Vorperiode (für Zeitraumgrößen) */
  monate: Array<{ ende: IsoDatum; k: Kennzahlen }>;
  monateVor: Array<{ ende: IsoDatum; k: Kennzahlen }> | null;
  walt: Decimal | null;
  waltVor: Decimal | null;
  gesellschaften: Array<{ id: string; name: string; rechtsform: string | null; registernummer: string | null }>;
  haeuser: Array<{
    gesellschaftId: string;
    name: string;
    kaufdatum: IsoDatum | null;
    kaufpreis: Decimal | null;
    wohnen: number;
    gewerbe: number;
    stellplaetze: number;
    flaeche: Decimal;
    verkehrswert: { stichtag: IsoDatum; wert: Decimal } | null;
    verkehrswertVor: { stichtag: IsoDatum; wert: Decimal } | null;
    /** Ist-Jahresnettokaltmiete des Hauses zum Stichtag; null, wenn keine Miete bekannt ist */
    istJahr: Decimal | null;
    /** Mieten einzelner Einheiten fehlen (Summe unvollständig) */
    mieteUnvollstaendig: boolean;
    leerstand: Decimal | null;
  }>;
  kredite: Array<{
    name: string;
    restschuld: RestschuldNachweis | null;
    restschuldVor: RestschuldNachweis | null;
    zinssatz: Decimal | null;
    zinsbindungBis: IsoDatum | null;
    zinsen: Decimal;
    tilgung: Decimal;
    sondertilgung: Decimal;
  }>;
  /** Kapitaldienst im Zeitraum laut Bankbuchungen; Vorperiode ebenso */
  kapitaldienst: { zinsen: Decimal; tilgung: Decimal; zinsenVor: Decimal | null; tilgungVor: Decimal | null; fehlendeBuchungen: number };
  /** Belegter Kontostand der Gesellschaft(en) zum Stichtag und Vergleichsstichtag */
  liquiditaet: { wert: Decimal | null; stichtag: IsoDatum | null; vor: Decimal | null; vorStichtag: IsoDatum | null; fehlen: string[] };
  abschluss: AbschlussSumme | null;
  abschlussVor: AbschlussSumme | null;
  plan: { werte: PlanWerte; erklaerungen: Partial<Record<PlanZeile, string>>; quelle: string; entwurf: boolean; fehlen: string[] } | null;
  gesellschafter: Array<{
    id: string;
    name: string;
    gesellschaftId: string;
    gesellschaft: string;
    /** Investoren-Mitgliedschaft, die dieses Kapitalkonto im Portal sieht */
    mitgliedschaftId: string | null;
    beteiligung: Decimal | null;
    eingezahlt: Decimal | null;
    einlagen: Decimal;
    ausschuettungen: Decimal;
    /** alle Bewegungen des Kapitalkontos (Datum null = unbekannt) */
    bewegungen: Bewegung[];
  }>;
  investitionen: Array<{ haus: string; datum: IsoDatum; kategorie: string | null; beschreibung: string; betrag: Decimal }>;
  investitionenVor: Decimal | null;
  massnahmen: Array<{ haus: string; bezeichnung: string; status: string; budget: Decimal | null; ist: Decimal; ende: IsoDatum | null }>;
  /** Instandhaltungskosten des Kalenderjahrs (Bewirtschaftungskosten Art Instandhaltung), nur Jahresbericht */
  instandhaltung: { jahr: number; wert: Decimal | null; fehlend: number } | null;
  rueckstand: { wert: Decimal | null; fehlt: string | null };
  mietbeginne: number;
  mietenden: number;
  /** Größte Gewerbemieter (nur, wenn Mieternamen gewählt sind) */
  topGewerbe: Array<{ name: string; flaeche: Decimal; jnkm: Decimal; ende: IsoDatum | null }> | null;
}

type Luecken = Array<{ abschnitt: string; text: string }>;

const zelleAus = (x: Fakt | undefined, o: Partial<Zelle> = {}): Zelle =>
  x
    ? {
        text: x.text,
        typ: x.typ === "prozentpunkte" ? "zahl" : x.typ,
        roh: x.roh,
        ...(x.roh === null ? { unbekannt: true } : {}),
        hinweis: [x.id, x.herleitung, x.roh === null ? x.fehlt : null].filter(Boolean).join(": "),
        ...(x.stichtag ? { stichtag: x.stichtag } : {}),
        ...(x.quelle ? { quelle: x.quelle } : {}),
        ...o,
      }
    : { text: "–" };

/** Summe über Monate; null, wenn ein Monat unbekannt ist oder keiner da ist. */
const ueberMonate = (m: Array<{ k: Kennzahlen }> | null, w: (k: Kennzahlen) => Decimal | null): Decimal | null => {
  if (!m || m.length === 0) return null;
  const werte = m.map((x) => w(x.k));
  return werte.some((x) => x === null) ? null : summe(werte as Decimal[]);
};

/**
 * Vergleichszeilen und -tabellen für Fachabschnitte: Bestandsgrößen gegen den Vergleichsstichtag,
 * Zeitraumgrößen gegen die Vorperiode (auch vom Gesellschafterbericht genutzt).
 */
export function vergleichsHelfer(e: Pick<JahresEingabe, "angaben" | "vergleichStichtag">, s: FaktenSammler, t: Texte, f: Formatierer) {
  const tj = t.analysen.jahresbericht;
  const a = e.angaben;
  const { von, bis } = a.zeitraum;
  const zeitraum = `${f.datum(von)} – ${f.datum(bis)}`;
  const vp = a.vergleich !== "PLAN" ? a.vorperiode : null;
  const vpText = vp ? `${f.datum(vp.von)} – ${f.datum(vp.bis)}` : null;
  const vs = a.vergleich !== "PLAN" ? e.vergleichStichtag : null;
  const nachtragen = "/fehlende-daten";

  /** Zeile mit optionalem Vergleich; `art` bestimmt, ob Stichtag (Bestand) oder Zeitraum gilt. */
  const zeile = (id: string, name: string, ist: Decimal | null, vor: Decimal | null | undefined, typ: Fakt["typ"], art: "bestand" | "zeitraum", o: { quelle?: string; herleitung?: string; fehlt?: string; stellen?: number; stern?: boolean } = {}) => {
    const basis = { ...o, nachtragen, ...(art === "bestand" ? { stichtag: bis } : { zeitraum }) };
    delete (basis as { stern?: boolean }).stern;
    const vergleich = art === "bestand" ? vs : vp;
    const r =
      vergleich && vor !== undefined
        ? s.vergleich(id, name, { ist, vorperiode: vor }, typ, { ...basis, ...(art === "bestand" ? { vorperiodeStichtag: vs! } : { vorperiodeZeitraum: vpText! }) })
        : { ist: s.wert(id, name, ist, typ, basis) };
    if (o.stern && ist !== null) r.ist.text = `${r.ist.text}*`;
    const rv = r as { ist: Fakt; vorperiode?: Fakt; delta?: Fakt; deltaProzent?: Fakt };
    return { name, ist: rv.ist, vor: rv.vorperiode, delta: rv.delta, deltaProzent: rv.deltaProzent, mitVergleich: !!(vergleich && vor !== undefined) };
  };
  type Zeile = ReturnType<typeof zeile>;
  /** Vergleichstabelle: Kennzahl | Wert | Vergleich | Δ | Δ % */
  const tabelle = (zeilen: Zeile[], kopfWert: string, kopfVor: string | null, titelText?: string): Block => {
    const mit = kopfVor !== null && zeilen.some((z) => z.mitVergleich);
    const spalten = [{ titel: tj.spalten.kennzahl }, { titel: kopfWert, typ: "betrag" as const }];
    if (mit) spalten.push({ titel: kopfVor!, typ: "betrag" }, { titel: t.analysen.fakten.delta, typ: "betrag" }, { titel: t.analysen.fakten.deltaProzent, typ: "betrag" });
    return {
      art: "tabelle",
      ...(titelText ? { titel: titelText } : {}),
      spalten,
      zeilen: zeilen.map((z) => [{ text: z.name }, zelleAus(z.ist), ...(mit ? [zelleAus(z.vor), zelleAus(z.delta), zelleAus(z.deltaProzent)] : [])]),
    };
  };
  const kopfStichtag = (d: IsoDatum) => fuelle(tj.spalten.stichtag, { datum: f.datum(d) });
  return { zeile, tabelle, kopfStichtag, zeitraum, vp, vpText, vs };
}

export type VergleichsZeile = ReturnType<ReturnType<typeof vergleichsHelfer>["zeile"]>;

export function baueJahresbericht(e: JahresEingabe, s: FaktenSammler, t: Texte, f: Formatierer): { abschnitte: Map<string, Abschnitt>; luecken: Luecken } {
  const tj = t.analysen.jahresbericht;
  const titel = t.analysen.abschnitte;
  const a = e.angaben;
  const { von, bis } = a.zeitraum;
  const zeitraum = `${f.datum(von)} – ${f.datum(bis)}`;
  const vp = a.vergleich !== "PLAN" ? a.vorperiode : null;
  const vpText = vp ? `${f.datum(vp.von)} – ${f.datum(vp.bis)}` : null;
  const vs = a.vergleich !== "PLAN" ? e.vergleichStichtag : null;
  const luecken: Luecken = [];
  const abschnitte = new Map<string, Abschnitt>();
  const nachtragen = "/fehlende-daten";

  const { zeile, tabelle, kopfStichtag } = vergleichsHelfer(e, s, t, f);
  const unbekanntLuecke = (abschnitt: string, x: Fakt) => {
    if (x.roh === null) luecken.push({ abschnitt, text: `${x.bezeichnung}: ${x.fehlt ?? t.analysen.fakten.unbekannt}` });
  };

  // ── Grundlagen ────────────────────────────────────────────────────────
  {
    const id = "grundlagen";
    const T = titel[id];
    const zahlen = [
      s.wert(id, tj.zeilen.gesellschaften, dezimal(e.gesellschaften.length), "zahl", { stichtag: bis, quelle: tj.quellen.stamm }),
      s.wert(id, tj.zeilen.haeuser, dezimal(e.haeuser.length), "zahl", { stichtag: bis, quelle: tj.quellen.stamm }),
      s.wert(id, tj.zeilen.einheiten, dezimal(e.ist.einheiten), "zahl", { stichtag: bis, quelle: tj.quellen.stamm }),
      s.wert(id, tj.zeilen.flaeche, e.ist.flaeche, "flaeche", { stichtag: bis, quelle: tj.quellen.stamm, herleitung: tj.herleitungen.flaeche }),
    ];
    const bloecke: Block[] = [
      { art: "angaben", zeilen: zahlen.map((x) => ({ label: x.bezeichnung, wert: zelleAus(x) })) },
      {
        art: "tabelle",
        titel: tj.gesellschaftenTitel,
        spalten: [{ titel: tj.spalten.gesellschaft }, { titel: tj.spalten.rechtsform }, { titel: tj.spalten.register }, { titel: tj.spalten.haeuser, typ: "zahl" }],
        zeilen: e.gesellschaften.map((g) => [
          { text: g.name },
          g.rechtsform ? { text: g.rechtsform } : { text: t.analysen.fakten.unbekannt, unbekannt: true },
          { text: g.registernummer ?? "–" },
          { text: String(e.haeuser.filter((h) => h.gesellschaftId === g.id).length), typ: "zahl", roh: String(e.haeuser.filter((h) => h.gesellschaftId === g.id).length) },
        ]),
      },
    ];
    if (e.haeuser.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.haeuserTitel,
        spalten: [{ titel: tj.spalten.haus }, { titel: tj.spalten.kaufdatum, typ: "datum" }, { titel: tj.spalten.wohnen, typ: "zahl" }, { titel: tj.spalten.gewerbe, typ: "zahl" }, { titel: tj.spalten.stellplaetze, typ: "zahl" }, { titel: tj.spalten.flaeche, typ: "flaeche" }],
        zeilen: e.haeuser.map((h) => [
          { text: h.name },
          h.kaufdatum ? { text: f.datum(h.kaufdatum), typ: "datum" as const, roh: h.kaufdatum } : { text: t.analysen.fakten.unbekannt, typ: "datum" as const, roh: null, unbekannt: true },
          { text: String(h.wohnen), typ: "zahl" as const, roh: String(h.wohnen) },
          { text: String(h.gewerbe), typ: "zahl" as const, roh: String(h.gewerbe) },
          { text: String(h.stellplaetze), typ: "zahl" as const, roh: String(h.stellplaetze) },
          { text: f.flaeche(h.flaeche), typ: "flaeche" as const, roh: h.flaeche.toFixed(2) },
        ]),
      });
    for (const g of e.gesellschaften.filter((g) => !g.rechtsform)) luecken.push({ abschnitt: T, text: fuelle(tj.rechtsformFehlt, { gesellschaft: g.name }) });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Vermietung ────────────────────────────────────────────────────────
  {
    const id = "vermietung";
    const T = titel[id];
    const mieteStern = e.ist.luecken.miete.fehlend > 0;
    const best = [
      zeile(id, tj.zeilen.istJnkm, e.ist.istJahr, e.vor ? e.vor.istJahr : undefined, "betrag", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.istJnkm, fehlt: tj.fehlt.miete, stern: mieteStern }),
      zeile(id, tj.zeilen.sollJnkm, e.ist.sollJahr, e.vor ? e.vor.sollJahr : undefined, "betrag", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.sollJnkm, fehlt: tj.fehlt.miete, stern: mieteStern }),
      zeile(id, tj.zeilen.leerstand, e.ist.leerstandQuote, e.vor ? e.vor.leerstandQuote : undefined, "prozent", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.leerstand, fehlt: tj.fehlt.flaeche }),
      zeile(id, tj.zeilen.leereEinheiten, dezimal(e.ist.leereEinheiten), e.vor ? dezimal(e.vor.leereEinheiten) : undefined, "zahl", "bestand", { quelle: tj.quellen.miete }),
      zeile(id, tj.zeilen.sollProM2, e.ist.sollProM2, e.vor ? e.vor.sollProM2 : undefined, "betrag", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.sollProM2, fehlt: tj.fehlt.flaeche }),
      zeile(id, tj.zeilen.walt, e.walt, e.vor ? e.waltVor : undefined, "zahl", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.walt, fehlt: tj.fehlt.walt, stellen: 1 }),
    ];
    if (mieteStern) luecken.push({ abschnitt: T, text: tj.mieteUnvollstaendig });
    const istZeitraum = ueberMonate(e.monate, (k) => k.istMonat);
    const istZeitraumVor = ueberMonate(e.monateVor, (k) => k.istMonat);
    const zr = [
      zeile(id, tj.zeilen.istNkmZeitraum, istZeitraum, e.monateVor ? istZeitraumVor : undefined, "betrag", "zeitraum", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.istNkmZeitraum, fehlt: tj.fehlt.miete, stern: e.monate.some((m) => m.k.luecken.miete.fehlend > 0) }),
      zeile(id, tj.zeilen.mietbeginne, dezimal(e.mietbeginne), undefined, "zahl", "zeitraum", { quelle: tj.quellen.vertraege }),
      zeile(id, tj.zeilen.mietenden, dezimal(e.mietenden), undefined, "zahl", "zeitraum", { quelle: tj.quellen.vertraege }),
      zeile(id, tj.zeilen.rueckstand, e.rueckstand.wert, undefined, "betrag", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.rueckstand, fehlt: e.rueckstand.fehlt ?? tj.fehlt.miete }),
    ];
    const bloecke: Block[] = [
      tabelle(best, kopfStichtag(bis), vs ? kopfStichtag(vs) : null, tj.bestandTitel),
      tabelle(zr, fuelle(tj.spalten.zeitraum, { zeitraum }), vpText ? fuelle(tj.spalten.zeitraum, { zeitraum: vpText }) : null, tj.zeitraumTitel),
    ];
    // Diagramm: Ist-Nettokaltmiete je Monat
    const x = e.monate.map((m) => f.datum(m.ende).slice(3));
    const diagramm: BerichtDiagramm = {
      titel: tj.diagrammMiete,
      einheit: "€",
      art: "saeulen",
      typ: "betrag",
      x,
      reihen: [{ name: tj.zeilen.istNkmMonat, werte: e.monate.map((m) => (m.k.luecken.miete.fehlend > 0 && m.k.luecken.miete.bekannt === 0 ? null : m.k.istMonat.toFixed(2))) }],
      quelle: tj.quellen.miete,
      stand: bis,
    };
    if (x.length > 1) bloecke.push({ art: "diagramm", diagramm });
    if (e.topGewerbe && e.topGewerbe.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.topGewerbe,
        spalten: [{ titel: tj.spalten.mieter }, { titel: tj.spalten.flaeche, typ: "flaeche" }, { titel: tj.spalten.jnkm, typ: "betrag" }, { titel: tj.spalten.mietende, typ: "datum" }],
        zeilen: e.topGewerbe.map((m) => [
          { text: m.name },
          { text: f.flaeche(m.flaeche), typ: "flaeche" as const, roh: m.flaeche.toFixed(2) },
          { text: f.betrag(m.jnkm), typ: "betrag" as const, roh: m.jnkm.toFixed(2) },
          m.ende ? { text: f.datum(m.ende), typ: "datum" as const, roh: m.ende } : { text: tj.unbefristet },
        ]),
      });
    bloecke.push({ art: "text", text: tj.vermietungHinweis, ton: "hinweis" });
    for (const z of [...best, ...zr]) unbekanntLuecke(T, z.ist);
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Ertragslage ───────────────────────────────────────────────────────
  {
    const id = "ertragslage";
    const T = titel[id];
    const bloecke: Block[] = [];
    if (e.halbjahr) bloecke.push({ art: "text", text: tj.halbjahrHinweis, ton: "hinweis" });
    // GuV nur aus erfasstem Abschluss (nur Jahresbericht)
    if (!e.halbjahr) {
      if (e.abschluss) {
        const ab = e.abschluss;
        const vor = e.abschlussVor;
        const posten = GUV_POSTEN.map((p) =>
          zeile(id, t.finanzen.posten[p], ab.werte[p], a.vergleich !== "PLAN" ? (vor ? vor.werte[p] : null) : undefined, "betrag", "zeitraum", { quelle: ab.quelle, fehlt: tj.fehlt.posten }),
        );
        bloecke.push(tabelle(posten, fuelle(tj.spalten.gj, { jahr: ab.jahr }), vp ? fuelle(tj.spalten.gj, { jahr: ab.jahr - 1 }) : null, fuelle(tj.guvTitel, { quelle: ab.quelle })));
        if (ab.entwurf) bloecke.push({ art: "text", text: tj.abschlussEntwurf, ton: "warnung" });
        for (const g of ab.fehlen) luecken.push({ abschnitt: T, text: fuelle(tj.abschlussFehltFuer, { gesellschaft: g }) });
      } else {
        bloecke.push({ art: "text", text: tj.ohneAbschluss, ton: "hinweis" });
        luecken.push({ abschnitt: T, text: tj.ohneAbschluss });
      }
    }
    // Aus Bestandsdaten: Vertragsmieten, Bewirtschaftung, NOI, Kapitaldienst laut Bankbuchungen
    const ist = ueberMonate(e.monate, (k) => k.istMonat);
    const istVor = ueberMonate(e.monateVor, (k) => k.istMonat);
    const noi = ueberMonate(e.monate, (k) => (k.noi === null ? null : k.noi.dividedBy(12)));
    const noiVor = ueberMonate(e.monateVor, (k) => (k.noi === null ? null : k.noi.dividedBy(12)));
    const kd = e.kapitaldienst;
    const stern = kd.fehlendeBuchungen > 0;
    const cf = noi === null ? null : noi.minus(kd.zinsen).minus(kd.tilgung);
    const cfVor = noiVor === null || kd.zinsenVor === null || kd.tilgungVor === null ? null : noiVor.minus(kd.zinsenVor).minus(kd.tilgungVor);
    const mitVor = e.monateVor ? true : false;
    const zeilen = [
      zeile(id, tj.zeilen.istNkmZeitraum, ist, mitVor ? istVor : undefined, "betrag", "zeitraum", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.istNkmZeitraum, fehlt: tj.fehlt.miete }),
      zeile(id, tj.zeilen.bewirtschaftung, ist !== null && noi !== null ? noi.minus(ist) : null, mitVor ? (istVor !== null && noiVor !== null ? noiVor.minus(istVor) : null) : undefined, "betrag", "zeitraum", { quelle: tj.quellen.kosten, herleitung: tj.herleitungen.bewirtschaftung, fehlt: tj.fehlt.bewirtschaftung }),
      zeile(id, tj.zeilen.noiZeitraum, noi, mitVor ? noiVor : undefined, "betrag", "zeitraum", { quelle: tj.quellen.kosten, herleitung: tj.herleitungen.noiZeitraum, fehlt: tj.fehlt.bewirtschaftung }),
      zeile(id, tj.zeilen.zinsen, kd.zinsen.negated(), mitVor ? (kd.zinsenVor === null ? null : kd.zinsenVor.negated()) : undefined, "betrag", "zeitraum", { quelle: tj.quellen.buchungen, herleitung: tj.herleitungen.buchungen, stern }),
      zeile(id, tj.zeilen.tilgung, kd.tilgung.negated(), mitVor ? (kd.tilgungVor === null ? null : kd.tilgungVor.negated()) : undefined, "betrag", "zeitraum", { quelle: tj.quellen.buchungen, herleitung: tj.herleitungen.buchungen, stern }),
      zeile(id, tj.zeilen.cashflow, cf, mitVor ? cfVor : undefined, "betrag", "zeitraum", { quelle: tj.quellen.kosten, herleitung: tj.herleitungen.cashflow, fehlt: tj.fehlt.bewirtschaftung, stern }),
    ];
    if (stern) luecken.push({ abschnitt: T, text: fuelle(tj.buchungenFehlen, { anzahl: kd.fehlendeBuchungen }) });
    for (const z of zeilen) unbekanntLuecke(T, z.ist);
    bloecke.push(tabelle(zeilen, fuelle(tj.spalten.zeitraum, { zeitraum }), vpText ? fuelle(tj.spalten.zeitraum, { zeitraum: vpText }) : null, tj.bestandsdatenTitel));
    if (mitVor && ist !== null && istVor !== null && noi !== null && noiVor !== null)
      bloecke.push({
        art: "diagramm",
        diagramm: { titel: tj.diagrammErtrag, einheit: "€", art: "saeulen", typ: "betrag", x: [tj.zeilen.istNkmZeitraum, tj.zeilen.noiZeitraum], reihen: [{ name: vpText!, werte: [istVor.toFixed(2), noiVor.toFixed(2)] }, { name: zeitraum, werte: [ist.toFixed(2), noi.toFixed(2)] }], quelle: tj.quellen.kosten, stand: bis },
      });
    bloecke.push({ art: "text", text: tj.bestandsdatenHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Finanzlage ────────────────────────────────────────────────────────
  {
    const id = "finanzlage";
    const T = titel[id];
    const restStern = e.ist.luecken.restschuld.fehlend > 0;
    const kennz = [
      zeile(id, tj.zeilen.restschuld, e.ist.luecken.restschuld.bekannt === 0 && e.ist.luecken.restschuld.fehlend > 0 ? null : e.ist.restschuld, e.vor ? (e.vor.luecken.restschuld.bekannt === 0 && e.vor.luecken.restschuld.fehlend > 0 ? null : e.vor.restschuld) : undefined, "betrag", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.restschuld, fehlt: tj.fehlt.restschuld, stern: restStern }),
      zeile(id, "LTV", e.ist.ltv, e.vor ? e.vor.ltv : undefined, "prozent", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.ltv, fehlt: tj.fehlt.restschuld }),
      zeile(id, "DSCR", e.ist.dscr, e.vor ? e.vor.dscr : undefined, "faktor", "bestand", { quelle: tj.quellen.buchungen, herleitung: t.analysen.rahmen.herleitungen.dscr, fehlt: t.analysen.rahmen.fehlt.kapitaldienst }),
      zeile(id, "ICR", e.ist.icr, e.vor ? e.vor.icr : undefined, "faktor", "bestand", { quelle: tj.quellen.buchungen, herleitung: tj.herleitungen.icr, fehlt: t.analysen.rahmen.fehlt.kapitaldienst }),
      zeile(id, tj.zeilen.liquiditaet, e.liquiditaet.wert, vs ? e.liquiditaet.vor : undefined, "betrag", "bestand", { quelle: tj.quellen.kontoauszug, fehlt: fuelle(tj.fehlt.kontostand, { gesellschaften: e.liquiditaet.fehlen.join(", ") || "–" }) }),
    ];
    if (restStern) luecken.push({ abschnitt: T, text: fuelle(tj.restschuldUnvollstaendig, { fehlend: e.ist.luecken.restschuld.fehlend }) });
    for (const z of kennz) unbekanntLuecke(T, z.ist);
    const bloecke: Block[] = [tabelle(kennz, kopfStichtag(bis), vs ? kopfStichtag(vs) : null)];
    // Kredite: Restschuld je Kredit nur aus Belegen, mit Stichtag des Belegs
    const rs = (n: RestschuldNachweis | null): Zelle =>
      n ? { text: f.betrag(n.betrag), typ: "betrag", roh: n.betrag.toFixed(2), stichtag: n.stichtag, hinweis: fuelle(tj.belegVom, { datum: f.datum(n.stichtag) }) } : { text: t.analysen.fakten.unbekannt, typ: "betrag", roh: null, unbekannt: true, hinweis: tj.fehlt.restschuld };
    if (e.kredite.length) {
      const spalten: Array<{ titel: string; typ?: Zelle["typ"] }> = [{ titel: tj.spalten.kredit }];
      if (vs) spalten.push({ titel: fuelle(tj.spalten.restschuldAm, { datum: f.datum(vs) }), typ: "betrag" });
      spalten.push({ titel: fuelle(tj.spalten.restschuldAm, { datum: f.datum(bis) }), typ: "betrag" }, { titel: tj.spalten.zinssatz, typ: "prozent" }, { titel: tj.spalten.zinsbindung, typ: "datum" }, { titel: tj.spalten.zinsen, typ: "betrag" }, { titel: tj.spalten.tilgung, typ: "betrag" });
      bloecke.push({
        art: "tabelle",
        titel: tj.krediteTitel,
        spalten,
        zeilen: e.kredite.map((k) => [
          { text: k.name },
          ...(vs ? [rs(k.restschuldVor)] : []),
          rs(k.restschuld),
          k.zinssatz === null ? { text: t.analysen.fakten.unbekannt, typ: "prozent" as const, roh: null, unbekannt: true } : { text: f.prozent(k.zinssatz, 2), typ: "prozent" as const, roh: k.zinssatz.toString() },
          k.zinsbindungBis ? { text: f.datum(k.zinsbindungBis), typ: "datum" as const, roh: k.zinsbindungBis } : { text: "–" },
          { text: f.betrag(k.zinsen), typ: "betrag" as const, roh: k.zinsen.toFixed(2) },
          { text: f.betrag(k.tilgung.plus(k.sondertilgung)), typ: "betrag" as const, roh: k.tilgung.plus(k.sondertilgung).toFixed(2), ...(k.sondertilgung.isZero() ? {} : { hinweis: fuelle(tj.mitSondertilgung, { betrag: f.betrag(k.sondertilgung) }) }) },
        ]),
      });
      // Diagramm: belegte Restschuld je Kredit im Jahresvergleich (Lücken bleiben leer, nie 0)
      const reihen: BerichtDiagramm["reihen"] = [];
      if (vs) reihen.push({ name: f.datum(vs), werte: e.kredite.map((k) => (k.restschuldVor ? k.restschuldVor.betrag.toFixed(2) : null)) });
      reihen.push({ name: f.datum(bis), werte: e.kredite.map((k) => (k.restschuld ? k.restschuld.betrag.toFixed(2) : null)) });
      bloecke.push({ art: "diagramm", diagramm: { titel: tj.diagrammRestschuld, einheit: "€", art: "balken", typ: "betrag", x: e.kredite.map((k) => k.name), reihen, quelle: tj.quellen.salden, stand: bis } });
    }
    bloecke.push({ art: "text", text: tj.finanzlageHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Vermögenslage ─────────────────────────────────────────────────────
  {
    const id = "vermoegenslage";
    const T = titel[id];
    const vwLeer = (k: Kennzahlen) => k.luecken.verkehrswert.bekannt === 0 && k.luecken.verkehrswert.fehlend > 0;
    const vw = vwLeer(e.ist) ? null : e.ist.verkehrswert;
    const vwVor = e.vor ? (vwLeer(e.vor) ? null : e.vor.verkehrswert) : undefined;
    const spanne = e.ist.luecken.verkehrswert;
    const herleitungVw = [tj.herleitungen.verkehrswert, spanne.von && spanne.bis && spanne.von !== spanne.bis ? fuelle(tj.stichtageVon, { von: f.datum(spanne.von), bis: f.datum(spanne.bis) }) : null].filter(Boolean).join(" · ");
    const rest = e.ist.luecken.restschuld.bekannt === 0 && e.ist.luecken.restschuld.fehlend > 0 ? null : e.ist.restschuld;
    const vollstaendig = e.ist.luecken.verkehrswert.fehlend === 0 && e.ist.luecken.restschuld.fehlend === 0;
    const netto = vw !== null && rest !== null && vollstaendig ? vw.minus(rest) : null;
    const zeilen = [
      zeile(id, tj.zeilen.verkehrswert, vw, vwVor, "betrag", "bestand", { quelle: tj.quellen.verkehrswert, herleitung: herleitungVw, fehlt: tj.fehlt.verkehrswert, stern: e.ist.luecken.verkehrswert.fehlend > 0 }),
      zeile(id, tj.zeilen.kaufpreis, e.ist.luecken.kaufpreis.fehlend > 0 ? null : e.ist.kaufpreis, undefined, "betrag", "bestand", { quelle: tj.quellen.stamm, fehlt: tj.fehlt.kaufpreis }),
      zeile(id, tj.zeilen.nettoImmobilien, netto, undefined, "betrag", "bestand", { herleitung: tj.herleitungen.netto, fehlt: tj.fehlt.netto }),
    ];
    if (e.ist.luecken.verkehrswert.fehlend > 0) luecken.push({ abschnitt: T, text: fuelle(tj.verkehrswertUnvollstaendig, { fehlend: e.ist.luecken.verkehrswert.fehlend }) });
    for (const z of zeilen) unbekanntLuecke(T, z.ist);
    const bloecke: Block[] = [tabelle(zeilen, kopfStichtag(bis), vs ? kopfStichtag(vs) : null)];
    // Verkehrswert je Haus mit Stichtag des Werts (Stichtage nicht vermischen)
    const vwZelle = (v: { stichtag: IsoDatum; wert: Decimal } | null): Zelle =>
      v ? { text: f.betrag(v.wert), typ: "betrag", roh: v.wert.toFixed(2), stichtag: v.stichtag, hinweis: fuelle(tj.wertVom, { datum: f.datum(v.stichtag) }) } : { text: t.analysen.fakten.unbekannt, typ: "betrag", roh: null, unbekannt: true };
    if (e.haeuser.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.verkehrswerteTitel,
        spalten: [{ titel: tj.spalten.haus }, ...(vs ? [{ titel: kopfStichtag(vs), typ: "betrag" as const }] : []), { titel: kopfStichtag(bis), typ: "betrag" }, { titel: tj.spalten.wertStichtag, typ: "datum" }, { titel: tj.spalten.kaufpreis, typ: "betrag" }],
        zeilen: e.haeuser.map((h) => [
          { text: h.name },
          ...(vs ? [vwZelle(h.verkehrswertVor)] : []),
          vwZelle(h.verkehrswert),
          h.verkehrswert ? { text: f.datum(h.verkehrswert.stichtag), typ: "datum" as const, roh: h.verkehrswert.stichtag } : { text: "–" },
          h.kaufpreis ? { text: f.betrag(h.kaufpreis), typ: "betrag" as const, roh: h.kaufpreis.toFixed(2) } : { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true },
        ]),
      });
    // Bilanz laut Abschluss (nur Jahresbericht)
    if (!e.halbjahr && e.abschluss) {
      const ab = e.abschluss;
      const posten = BILANZ_POSTEN.map((p) =>
        zeile(id, t.finanzen.posten[p], ab.werte[p], a.vergleich !== "PLAN" ? (e.abschlussVor ? e.abschlussVor.werte[p] : null) : undefined, "betrag", "bestand", { quelle: ab.quelle, fehlt: tj.fehlt.posten }),
      );
      bloecke.push(tabelle(posten, kopfStichtag(ab.ende), vp ? (e.abschlussVor ? kopfStichtag(e.abschlussVor.ende) : fuelle(tj.spalten.gj, { jahr: ab.jahr - 1 })) : null, fuelle(tj.bilanzTitel, { quelle: ab.quelle })));
    }
    bloecke.push({ art: "text", text: tj.vermoegenHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Plan-Ist ──────────────────────────────────────────────────────────
  {
    const id = "planIst";
    const T = titel[id];
    const bloecke: Block[] = [];
    if (!e.plan) {
      bloecke.push({ art: "text", text: tj.planFehlt });
      luecken.push({ abschnitt: T, text: tj.planFehlt });
    } else {
      const anteil = e.halbjahr ? dezimal(6).dividedBy(12) : dezimal(1);
      const planWerte = Object.fromEntries(Object.entries(e.plan.werte).map(([k, v]) => [k, v === null ? null : v.times(anteil).toDecimalPlaces(2)])) as PlanWerte;
      const istWerte = !e.halbjahr && e.abschluss ? (Object.fromEntries(GUV_POSTEN.map((p) => [p, e.abschluss!.werte[p]])) as PlanWerte) : null;
      const pi = planIst(planWerte, istWerte, e.plan.erklaerungen);
      const name = (z: PlanZeile) => (z === "ebitda" || z === "ebit" || z === "ebt" ? t.finanzen[z] : t.finanzen.posten[z]);
      const zeilen: Zelle[][] = [];
      const art: Array<"zwischensumme" | "ergebnis" | null> = [];
      for (const z of pi.zeilen) {
        const basis = { zeitraum, quelle: e.plan.quelle };
        const p = s.wert(id, `${name(z.zeile)} – ${tj.plan}`, z.plan, "betrag", { ...basis, herleitung: e.halbjahr ? tj.herleitungen.planAnteilig : undefined, fehlt: tj.fehlt.plan });
        const i = s.wert(id, `${name(z.zeile)} – ${tj.ist}`, z.ist, "betrag", { zeitraum, quelle: e.abschluss?.quelle, fehlt: e.halbjahr ? tj.fehlt.keineHalbjahresGuv : tj.fehlt.abschluss });
        const d = s.wert(id, `${name(z.zeile)} – ${tj.abweichung}`, z.betrag, "betrag", { zeitraum, herleitung: fuelle(t.analysen.fakten.differenz, { a: i.id, b: p.id }) });
        const dp = s.wert(id, `${name(z.zeile)} – ${tj.abweichungProzent}`, z.prozent, "prozent", { zeitraum, stellen: 1, herleitung: fuelle(t.analysen.fakten.veraenderung, { a: i.id, b: p.id }) });
        const ton = z.wirkung === "guenstig" ? ("gut" as const) : z.wirkung === "unguenstig" && z.wesentlich ? ("schlecht" as const) : undefined;
        zeilen.push([{ text: name(z.zeile) }, zelleAus(p), zelleAus(i), zelleAus(d, ton ? { ton } : {}), zelleAus(dp), z.erklaerung ? { text: z.erklaerung } : z.erklaerungFehlt ? { text: tj.erklaerungFehlt, pruefen: tj.erklaerungFehlt } : { text: "" }]);
        art.push(z.zeile === "jahresergebnis" ? "ergebnis" : z.zeile === "ebitda" || z.zeile === "ebit" || z.zeile === "ebt" ? "zwischensumme" : null);
        if (z.erklaerung) s.notiz(id, `${name(z.zeile)}: ${z.erklaerung}`, tj.quellen.planerklaerung, null);
      }
      bloecke.push({
        art: "tabelle",
        spalten: [{ titel: tj.spalten.posten }, { titel: e.halbjahr ? tj.planAnteilig : tj.plan, typ: "betrag" }, { titel: tj.ist, typ: "betrag" }, { titel: tj.abweichung, typ: "betrag" }, { titel: tj.abweichungProzent, typ: "prozent" }, { titel: tj.spalten.erklaerung }],
        zeilen,
        zeilenArt: art,
      });
      if (e.plan.entwurf) bloecke.push({ art: "text", text: tj.planEntwurf, ton: "warnung" });
      for (const g of e.plan.fehlen) luecken.push({ abschnitt: T, text: fuelle(tj.planFehltFuer, { gesellschaft: g }) });
      if (e.halbjahr) bloecke.push({ art: "text", text: tj.planHalbjahr, ton: "hinweis" });
      else if (!e.abschluss) luecken.push({ abschnitt: T, text: tj.planOhneIst });
      if (pi.ohneErklaerung) luecken.push({ abschnitt: T, text: fuelle(tj.erklaerungenFehlen, { anzahl: pi.ohneErklaerung }) });
      bloecke.push({ art: "text", text: tj.planHinweis, ton: "hinweis" });
    }
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Kapital und Gesellschafter ────────────────────────────────────────
  {
    const id = "kapital";
    const T = titel[id];
    const g = e.gesellschafter;
    const eingezahlt = g.length && g.every((x) => x.eingezahlt !== null) ? summe(g.map((x) => x.eingezahlt!)) : null;
    const werte = [
      s.wert(id, tj.zeilen.gesellschafterAnzahl, dezimal(g.length), "zahl", { stichtag: bis, quelle: tj.quellen.kapital }),
      s.wert(id, tj.zeilen.eingezahlt, eingezahlt, "betrag", { stichtag: bis, quelle: tj.quellen.kapital, herleitung: tj.herleitungen.eingezahlt, fehlt: tj.fehlt.kapital, nachtragen: "/kapitalkonten" }),
      s.wert(id, tj.zeilen.einlagenZeitraum, summe(g.map((x) => x.einlagen)), "betrag", { zeitraum, quelle: tj.quellen.kapital }),
      s.wert(id, tj.zeilen.ausschuettungenZeitraum, summe(g.map((x) => x.ausschuettungen)), "betrag", { zeitraum, quelle: tj.quellen.kapital, herleitung: tj.herleitungen.ausschuettungen }),
    ];
    if (g.length === 0) luecken.push({ abschnitt: T, text: tj.keineGesellschafter });
    else unbekanntLuecke(T, werte[1]);
    const bloecke: Block[] = [{ art: "angaben", zeilen: werte.map((x) => ({ label: x.bezeichnung, wert: zelleAus(x) })) }];
    // Namen nur in der Tabelle (gehen nicht an die KI)
    if (g.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.gesellschafterTitel,
        spalten: [{ titel: tj.spalten.gesellschafter }, ...(e.gesellschaften.length > 1 ? [{ titel: tj.spalten.gesellschaft }] : []), { titel: tj.spalten.beteiligung, typ: "prozent" }, { titel: tj.spalten.eingezahlt, typ: "betrag" }, { titel: tj.spalten.einlagen, typ: "betrag" }, { titel: tj.spalten.ausschuettungen, typ: "betrag" }],
        zeilen: g.map((x) => [
          { text: x.name },
          ...(e.gesellschaften.length > 1 ? [{ text: x.gesellschaft }] : []),
          x.beteiligung === null ? { text: "–" } : { text: f.prozent(x.beteiligung, 2), typ: "prozent" as const, roh: x.beteiligung.toString() },
          x.eingezahlt === null ? { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true } : { text: f.betrag(x.eingezahlt), typ: "betrag" as const, roh: x.eingezahlt.toFixed(2) },
          { text: f.betrag(x.einlagen), typ: "betrag" as const, roh: x.einlagen.toFixed(2) },
          { text: f.betrag(x.ausschuettungen), typ: "betrag" as const, roh: x.ausschuettungen.toFixed(2) },
        ]),
      });
    bloecke.push({ art: "text", text: tj.kapitalHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Instandhaltung und Investitionen ──────────────────────────────────
  {
    const id = "instandhaltung";
    const T = titel[id];
    const inv = summe(e.investitionen.map((x) => x.betrag));
    const z = [zeile(id, tj.zeilen.investitionen, inv, vp ? e.investitionenVor : undefined, "betrag", "zeitraum", { quelle: tj.quellen.investitionen, herleitung: tj.herleitungen.investitionen })];
    const bloecke: Block[] = [tabelle(z, fuelle(tj.spalten.zeitraum, { zeitraum }), vpText ? fuelle(tj.spalten.zeitraum, { zeitraum: vpText }) : null)];
    if (e.instandhaltung) {
      const ih = s.wert(id, fuelle(tj.zeilen.instandhaltungJahr, { jahr: e.instandhaltung.jahr }), e.instandhaltung.wert, "betrag", { zeitraum: String(e.instandhaltung.jahr), quelle: tj.quellen.kosten, herleitung: tj.herleitungen.instandhaltung, fehlt: tj.fehlt.instandhaltung, nachtragen });
      if (e.instandhaltung.fehlend > 0 && ih.roh !== null) {
        ih.text = `${ih.text}*`;
        luecken.push({ abschnitt: T, text: fuelle(tj.instandhaltungUnvollstaendig, { fehlend: e.instandhaltung.fehlend }) });
      }
      unbekanntLuecke(T, ih);
      bloecke.push({ art: "angaben", zeilen: [{ label: ih.bezeichnung, wert: zelleAus(ih) }] });
    }
    const groesste = [...e.investitionen].sort((x, y) => y.betrag.comparedTo(x.betrag)).slice(0, 10);
    if (groesste.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.investitionenTitel,
        spalten: [{ titel: tj.spalten.datum, typ: "datum" }, { titel: tj.spalten.haus }, { titel: tj.spalten.kategorie }, { titel: tj.spalten.beschreibung }, { titel: tj.spalten.betrag, typ: "betrag" }],
        zeilen: groesste.map((x) => [{ text: f.datum(x.datum), typ: "datum" as const, roh: x.datum }, { text: x.haus }, { text: x.kategorie ?? "–" }, { text: x.beschreibung }, { text: f.betrag(x.betrag), typ: "betrag" as const, roh: x.betrag.toFixed(2) }]),
      });
    if (e.massnahmen.length) {
      const anzahl = s.wert(id, tj.zeilen.massnahmen, dezimal(e.massnahmen.length), "zahl", { zeitraum, quelle: tj.quellen.massnahmen });
      bloecke.push({
        art: "tabelle",
        titel: fuelle(tj.massnahmenTitel, { anzahl: anzahl.text }),
        spalten: [{ titel: tj.spalten.haus }, { titel: tj.spalten.massnahme }, { titel: tj.spalten.status }, { titel: tj.spalten.budget, typ: "betrag" }, { titel: tj.spalten.istKosten, typ: "betrag" }, { titel: tj.spalten.abweichung, typ: "betrag" }],
        zeilen: e.massnahmen.map((m) => {
          const abw = m.budget === null ? null : m.ist.minus(m.budget);
          return [
            { text: m.haus },
            { text: m.bezeichnung },
            { text: m.status },
            m.budget === null ? { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true } : { text: f.betrag(m.budget), typ: "betrag" as const, roh: m.budget.toFixed(2) },
            { text: f.betrag(m.ist), typ: "betrag" as const, roh: m.ist.toFixed(2) },
            abw === null ? { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true } : { text: f.betrag(abw), typ: "betrag" as const, roh: abw.toFixed(2), ...(abw.greaterThan(0) ? { ton: "schlecht" as const } : {}) },
          ];
        }),
      });
    }
    if (!groesste.length && !e.massnahmen.length) bloecke.push({ art: "text", text: tj.keineInvestitionen });
    bloecke.push({ art: "text", text: tj.instandhaltungHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  return { abschnitte, luecken };
}

/** Abschlusswerte mehrerer Gesellschaften summieren: je Posten null, sobald einer Gesellschaft der Wert fehlt. */
export function summiereAbschluesse(
  liste: Array<{ gesellschaft: string; jahr: number; ende: IsoDatum; entwurf: boolean; quelle: string; werte: Record<Posten, Decimal | null> }>,
  gesellschaften: string[],
  jahr: number,
): AbschlussSumme | null {
  const imJahr = liste.filter((x) => x.jahr === jahr);
  if (imJahr.length === 0) return null;
  const fehlen = gesellschaften.filter((g) => !imJahr.some((x) => x.gesellschaft === g));
  const posten = Object.keys(imJahr[0].werte) as Posten[];
  const werte = Object.fromEntries(posten.map((p) => [p, fehlen.length ? null : rechne(imJahr.map((x) => [1, x.werte[p]] as [1, Decimal | null]))])) as Record<Posten, Decimal | null>;
  return {
    werte,
    jahr,
    ende: imJahr.map((x) => x.ende).sort().at(-1)!,
    entwurf: imJahr.some((x) => x.entwurf),
    quelle: [...new Set(imJahr.map((x) => x.quelle))].join(", "),
    fehlen,
  };
}
