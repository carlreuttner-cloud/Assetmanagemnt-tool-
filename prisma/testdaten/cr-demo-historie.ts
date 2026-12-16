/**
 * Historien des Demo-Mandanten „CR Demo Immobilien GmbH“ aus dem Kern (cr-demo.ts), reine Funktionen:
 * monatliche Mieterlisten über die ganze Haltedauer, Gutachten mit Boden- und Gebäudewert, Investitionen,
 * Kapitalkonten (Einlagen und Ausschüttungen), Kontostände und Planpositionen, Geschäftsjahre (GuV und
 * Bilanz), Covenants und die Dokumente des Datenraums mit der Checkliste.
 *
 * Die Covenants werden mit den Rechenfunktionen der App aus den erzeugten Ausgangsdaten festgelegt:
 * gesunde Kredite mit Puffer, die Problemfälle mit verletzter Bedingung (Kennzahl, Schwelle, Grund).
 * Herleitungen:
 * - Einlage je Ankauf = Kaufpreis × 1,08 (Erwerbsnebenkosten) − Ankaufsdarlehen, nach Beteiligung verteilt.
 * - Umsatzerlöse = Ist-Nettokaltmieten der Monate + umgelegte Nebenkosten; Zinsaufwand = Zinsbuchungen.
 * - Verbindlichkeiten gegenüber Kreditinstituten = Kreditsalden zum 31.12.; Eigenkapital = Rest der Bilanz.
 */
import { aufCent, dezimal, type Decimal } from "../../src/lib/geld";
import { covenantKennzahlen, type HausDaten } from "../../src/lib/kennzahlen";
import type { KreditDaten, ReferenzWert } from "../../src/lib/kredit";
import {
  CR_BANKEN, CR_HEUTE, CR_ORTE_BAYERN, rundeAuf,
  type CrBeteiligung, type CrCovenant, type CrDemo, type CrHaus, type CrKredit, type CrVertrag,
} from "./cr-demo";
import { euribor, monatsanfang, monatsende, monatsNummer, zufall, type Zufall } from "./hilfen";

const HEUTE_NR = monatsNummer(CR_HEUTE);
const NULL = dezimal(0);
const jahrVon = (d: string) => Number(d.slice(0, 4));
const zwei = (n: number) => String(n).padStart(2, "0");
const tagIm = (z: Zufall, jahr: number, vonMonat: number, bisMonat: number) => `${jahr}-${zwei(z.ganz(vonMonat, bisMonat))}-${zwei(z.ganz(2, 27))}`;
const summe = (liste: Decimal[]) => liste.reduce((s, x) => s.plus(x), NULL);

// ---------------------------------------------------------------------------
// Typen
// ---------------------------------------------------------------------------

export interface CrStandZeile {
  einheit: string;
  bezeichnung: string;
  art: "WOHNUNG" | "GEWERBE" | "STELLPLATZ";
  flaeche: Decimal | null;
  leer: boolean;
  mieter: string | null;
  beginn: string | null;
  ende: string | null;
  sollMiete: Decimal | null;
  istMiete: Decimal | null;
  nebenkosten: Decimal | null;
  erwarteteMiete: Decimal | null;
  /** Rückstand laut Liste; null = Liste ohne Rückstandsspalte (unbekannt) */
  rueckstand: Decimal | null;
}

export interface CrMieterstand {
  haus: string;
  stichtag: string;
  zeilen: CrStandZeile[];
}

export interface CrGutachten {
  erstelltAm: string;
  gutachter: string;
  anlass: string;
  rohertragJahr: Decimal;
  bewirtschaftungskosten: Decimal;
  reinertragJahr: Decimal;
  liegenschaftszins: Decimal;
  restnutzungsdauer: number;
  gesamtnutzungsdauer: number;
  barwertfaktor: Decimal;
  bodenwert: Decimal;
  gebaeudewert: Decimal;
  ertragswert: Decimal;
  baujahr: number;
  wohnflaeche: Decimal | null;
  gewerbeflaeche: Decimal | null;
  grundstuecksflaeche: Decimal;
  einheiten: number;
  zustand: string;
  energieklasse: string;
  lage: string;
  staerken: string;
  schwaechen: string;
  chancen: string;
  risiken: string;
}

/** Verkehrswert mit Stichtag und Quelle; bei Quelle „Gutachten“ mit den Angaben des Gutachtens */
export interface CrBewertung {
  haus: string;
  stichtag: string;
  wert: Decimal;
  quelle: "Gutachten" | "Bankbewertung";
  gutachten: CrGutachten | null;
}

export interface CrInvestition {
  haus: string;
  einheit: string | null;
  datum: string;
  betrag: Decimal;
  kategorie: string;
  beschreibung: string;
}

export interface CrKapitalbewegung {
  /** Index in `beteiligungen` */
  beteiligung: number;
  art: "EINLAGE" | "AUSSCHUETTUNG";
  datum: string;
  betrag: Decimal;
  quelle: string;
}

export interface CrKontostand {
  gesellschaft: string;
  konto: string;
  stichtag: string;
  betrag: Decimal;
  quelle: string;
}

export interface CrPlanposition {
  gesellschaft: string;
  art: "AUSSCHUETTUNG" | "AUSGABE";
  monat: string;
  betrag: Decimal;
  bezeichnung: string;
  quelle: string;
}

export interface CrGeschaeftsjahr {
  gesellschaft: string;
  jahr: number;
  beginn: string;
  status: "ENDGUELTIG" | "ENTWURF";
  quelleText: string;
  werte: Record<string, Decimal | null>;
}

export interface CrDokument {
  titel: string;
  kategorie: string;
  jahr: number | null;
  dokumentDatum: string;
  dateiname: string;
  gesellschaft: string | null;
  haus: string | null;
  kredit: string | null;
  vertrag: string | null;
  /** Textzeilen des PDFs (ohne DEMO-Kopf) */
  zeilen: string[];
}

export type CrVorgabe =
  | "gesellschaftsvertrag" | "handelsregister" | "gesellschafterliste" | "jahresabschluss"
  | "grundbuch" | "kaufvertrag" | "gutachten" | "energieausweis" | "versicherung" | "baulasten"
  | "darlehensvertrag" | "sicherheiten" | "saldenbestaetigung";

export interface CrNachweis {
  vorgabe: CrVorgabe;
  gesellschaft: string | null;
  haus: string | null;
  kredit: string | null;
  vorhanden: boolean;
  nichtErforderlich: boolean;
  dokumentDatum: string | null;
  notiz: string | null;
}

export interface CrHistorie {
  mieterstaende: CrMieterstand[];
  bewertungen: CrBewertung[];
  investitionen: CrInvestition[];
  kapitalbewegungen: CrKapitalbewegung[];
  kontostaende: CrKontostand[];
  planpositionen: CrPlanposition[];
  mindestliquiditaet: Map<string, Decimal>;
  geschaeftsjahre: CrGeschaeftsjahr[];
  dokumente: CrDokument[];
  nachweise: CrNachweis[];
}

// ---------------------------------------------------------------------------
// Mieten zu einem Stichtag
// ---------------------------------------------------------------------------

const aktiv = (v: CrVertrag, stichtag: string) => v.beginn <= stichtag && (v.ende === null || v.ende >= stichtag);

/**
 * Soll-Miete am Stichtag: von der heutigen Miete aus jede spätere Mietstufe zurückgerechnet
 * (Erhöhung um p % → vorher Miete × 100 ÷ (100 + p); Senkung entsprechend höher).
 */
export function sollAm(v: CrVertrag, stichtag: string): Decimal {
  const stufen = v.stufen ?? (v.letzteMieterhoehung && v.erhoehungProzent ? [{ ab: v.letzteMieterhoehung, prozent: v.erhoehungProzent }] : []);
  const spaeter = stufen.filter((s) => stichtag < s.ab);
  if (spaeter.length === 0) return v.sollMiete;
  return aufCent(spaeter.reduce((m, s) => m.times(100).dividedBy(100 + s.prozent), v.sollMiete));
}

/**
 * Rückstand je Monat (Monatsnummer → Betrag) für die Mieterlisten, passend zum heutigen Rückstand des
 * Mietverhältnisses (Stand CR_HEUTE). Eigener Zufall je Vertrag, damit die übrigen Demo-Zahlen gleich bleiben.
 * Fälle zum Vormonat: gestiegen, gesunken, unverändert, neu und (bei heute 0) ausgeglichen.
 * Monate ohne Eintrag: kein Rückstand (0).
 */
export function rueckstandsVerlauf(v: CrVertrag, problem: boolean): Map<number, Decimal> {
  const verlauf = new Map<number, Decimal>();
  const z = zufall(`cr-rueckstand-${v.schluessel}`);
  const soll = v.sollMiete;
  const r = v.rueckstand;
  if (v.ende !== null && v.ende < CR_HEUTE) return verlauf;
  let vormonat: Decimal;
  if (r.greaterThan(0)) {
    verlauf.set(HEUTE_NR, r);
    const monate = r.dividedBy(soll).toNumber();
    const wurf = z.ganz(1, 100);
    if (monate <= 2 && wurf <= 25) vormonat = NULL; // neu im Rückstand
    else if (wurf <= 55) vormonat = monate >= 2 ? r.minus(soll) : aufCent(r.times(z.ganz(30, 70)).dividedBy(100)); // gestiegen
    else if (wurf <= 75) vormonat = r; // unverändert
    else vormonat = r.plus(aufCent(soll.times(z.ganz(50, 150)).dividedBy(100))); // gesunken (Teilzahlung)
  } else {
    // ausgeglichen: im Vormonat noch Rückstand, inzwischen bezahlt
    if (!z.chance(problem ? 12 : 1)) return verlauf;
    vormonat = soll.times(z.ganz(1, 2));
  }
  // Rückwärts: der Rückstand ist über die Monate aufgelaufen (je Monat höchstens eine Miete, manchmal gleich)
  let wert = vormonat;
  const beginnNr = monatsNummer(v.beginn);
  for (let m = HEUTE_NR - 1; m >= beginnNr && wert.greaterThan(0); m--) {
    verlauf.set(m, wert);
    if (!z.chance(35)) wert = wert.minus(soll).greaterThan(0) ? wert.minus(soll) : NULL;
  }
  return verlauf;
}

/** Ist-Miete am Stichtag: vor Beginn einer Minderung gleich der Soll-Miete */
export function istAm(v: CrVertrag, stichtag: string): Decimal {
  if (v.minderungAb && stichtag >= v.minderungAb) return v.istMiete;
  return sollAm(v, stichtag);
}

// ---------------------------------------------------------------------------
// Rechengrundlage wie in der App (für Covenants und Tests)
// ---------------------------------------------------------------------------

export function referenzwerte(): ReferenzWert[] {
  const liste: ReferenzWert[] = [];
  for (let m = monatsNummer("2015-01-01"); m <= HEUTE_NR; m++) liste.push({ referenz: "3M-EURIBOR", stichtag: monatsanfang(m), satz: euribor("3M-EURIBOR", m) });
  return liste;
}

export function rechendaten(d: CrDemo, bewertungen: CrBewertung[]): { haeuser: HausDaten[]; kredite: KreditDaten[]; referenzwerte: ReferenzWert[] } {
  const haeuser: HausDaten[] = d.haeuser.map((h) => ({
    id: h.schluessel,
    gesellschaftId: h.gesellschaft,
    kaufpreis: h.kaufpreis,
    verkehrswerte: bewertungen.filter((b) => b.haus === h.schluessel).map((b) => ({ stichtag: b.stichtag, wert: b.wert })),
    einheiten: h.einheiten.map((e) => ({
      id: e.schluessel, art: e.art, flaeche: e.flaeche, erwarteteMiete: e.erwarteteMiete,
      mietverhaeltnisse: e.vertraege.map((v) => ({ beginn: v.beginn, ende: v.ende, istMiete: v.istMiete, sollMiete: v.sollMiete, rueckstand: v.rueckstand })),
    })),
  }));
  const kredite: KreditDaten[] = d.kredite.map((k) => ({
    id: k.schluessel, gesellschaftId: k.gesellschaft, bezeichnung: k.bezeichnung, zinsArt: k.zinsArt, sollzins: k.sollzins,
    referenzzins: k.referenzzins, marge: k.marge, ursprungsbetrag: k.ursprungsbetrag, auszahlungsdatum: k.auszahlungsdatum,
    zinsbindungBis: k.zinsbindungBis, laufzeitBis: k.laufzeitBis, zahlweise: "MONATLICH", tilgungsart: k.tilgungsart,
    anfaenglicheTilgung: k.anfaenglicheTilgung, ratenbetrag: k.ratenbetrag,
    haeuser: k.haeuser.map((x) => ({ hausId: x.haus, anteilProzent: x.anteilProzent })),
    buchungen: k.buchungen.map((b) => ({ datum: b.datum, art: b.art, betrag: b.betrag, saldoNach: b.saldoNach })),
    salden: k.salden.map((s) => ({ stichtag: s.stichtag, art: "DARLEHEN", betrag: s.betrag, quelle: "BANKBESTAETIGUNG", quelleText: s.quelleText, status: "BELEGT" })),
    tilgungsplaene: k.tilgungsplan ? [{ version: 1, gueltigAb: k.auszahlungsdatum, zeilen: k.tilgungsplan }] : [],
    sicherungen: k.zinssicherung ? [{ id: `${k.schluessel}-cap`, art: "CAP", satz: k.zinssicherung.satz, nominal: k.zinssicherung.nominal, beginn: k.zinssicherung.beginn, ende: k.zinssicherung.ende }] : [],
  }));
  return { haeuser, kredite, referenzwerte: referenzwerte() };
}

// ---------------------------------------------------------------------------
// Texte (frei erfunden)
// ---------------------------------------------------------------------------

const GUTACHTER = [
  "Sachverständigenbüro Ellwangen-Kraus (Demo)",
  "Dipl.-Ing. Marten Kühnhold, ö. b. u. v. Sachverständiger (Demo)",
  "Wertkontor Gutachter GmbH (Demo)",
  "Immobilienbewertung Seegrund (Demo)",
];
const NOTARE = ["Notar Dr. Konrad Wiesenhöfer (Demo)", "Notarin Helene Brückmann-Saal (Demo)", "Notariat am Lindenplatz, Notar Ruben Esch (Demo)"];
const VERSICHERER = ["Hanseatische Gebäudeversicherung VVaG (Demo)", "Südkreis Sachversicherung AG (Demo)"];
const INVESTITIONEN = [
  { kategorie: "Dach", beschreibung: "Dachsanierung mit Dämmung", min: 120_000, max: 380_000 },
  { kategorie: "Heizung", beschreibung: "Austausch Gaskessel gegen Wärmepumpe", min: 80_000, max: 240_000 },
  { kategorie: "Fenster", beschreibung: "Austausch Fenster Straßenseite", min: 50_000, max: 140_000 },
  { kategorie: "Fassade", beschreibung: "Fassadenanstrich und Ausbesserung", min: 35_000, max: 110_000 },
  { kategorie: "Modernisierung Wohnung", beschreibung: "Bad und Böden nach Mieterwechsel", min: 18_000, max: 45_000 },
  { kategorie: "Aufzug", beschreibung: "Modernisierung Aufzugsanlage", min: 60_000, max: 130_000 },
];

export const euro = (d: Decimal) => {
  const [ganz, nach] = d.toFixed(2).split(".");
  const negativ = ganz.startsWith("-");
  const ziffern = negativ ? ganz.slice(1) : ganz;
  return `${negativ ? "-" : ""}${ziffern.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${nach} EUR`;
};
export const datumDe = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const prozentDe = (d: Decimal, stellen = 2) => `${d.toFixed(stellen).replace(".", ",")} %`;
const dateiTeil = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

export function erzeugeCrHistorie(d: CrDemo): CrHistorie {
  const gesellschaftVon = new Map(d.gesellschaften.map((g) => [g.schluessel, g]));
  const haeuserVon = (g: string) => d.haeuser.filter((h) => h.gesellschaft === g);
  const krediteVon = (g: string) => d.kredite.filter((k) => k.gesellschaft === g);
  const krediteFuerHaus = (h: string) => d.kredite.filter((k) => k.haeuser.some((x) => x.haus === h));
  const name = (i: number) => d.mieter[i].name;

  // --- Monatliche Mieterlisten und Mieteinnahmen je Monat -------------------------
  const mieterstaende: CrMieterstand[] = [];
  // Rückstände je Vertrag; in einem Haus der Rückstands-Gesellschaft fehlt in der Liste des Vormonats die
  // Rückstandsspalte (Fall „Vormonat unbekannt“).
  const rueckstandG = d.gesellschaften.find((g) => g.problem === "rueckstand")?.schluessel;
  // Haus mit laufenden Rückständen unter zwei Monatsmieten, aber ohne Fall für den Fristen-Kalender (dort soll die Entwicklung sichtbar sein)
  const laufendeRueckstaende = (h: CrHaus) => h.einheiten.flatMap((e) => e.vertraege).filter((v) => v.ende === null && v.rueckstand.greaterThan(0));
  const passtFuerLuecke = (h: CrHaus) => laufendeRueckstaende(h).length >= 2 && laufendeRueckstaende(h).every((v) => v.rueckstand.lessThanOrEqualTo(v.sollMiete.times(2)));
  const ohneRueckstandsspalte = {
    haus: (d.haeuser.find((h) => h.gesellschaft === rueckstandG && passtFuerLuecke(h)) ?? d.haeuser.find(passtFuerLuecke))?.schluessel,
    monat: HEUTE_NR - 1,
  };
  const verlaeufe = new Map<string, Map<number, Decimal>>();
  const rueckstandAm = (v: CrVertrag, haus: CrHaus, m: number): Decimal | null => {
    if (haus.schluessel === ohneRueckstandsspalte.haus && m === ohneRueckstandsspalte.monat) return null;
    let verlauf = verlaeufe.get(v.schluessel);
    if (!verlauf) verlaeufe.set(v.schluessel, (verlauf = rueckstandsVerlauf(v, haus.gesellschaft === rueckstandG)));
    return verlauf.get(m) ?? NULL;
  };
  /** Ist-Kaltmiete und Nebenkosten je Haus und Monat (auch in Monaten ohne Mieterliste) */
  const einnahmen = new Map<string, Map<number, { kalt: Decimal; nk: Decimal }>>();
  for (const h of d.haeuser) {
    const z = zufall(`cr-stand-${h.schluessel}`);
    const nkSatz = dezimal(z.ganz(240, 320)).dividedBy(100);
    const kaufNr = monatsNummer(h.kaufdatum);
    const jeMonat = new Map<number, { kalt: Decimal; nk: Decimal }>();
    for (let m = kaufNr; m <= HEUTE_NR; m++) {
      const stichtag = monatsende(m);
      let kalt = NULL;
      let nk = NULL;
      const zeilen: CrStandZeile[] = h.einheiten.map((e) => {
        const v = e.vertraege.find((x) => aktiv(x, stichtag)) ?? null;
        // Stellplätze: keine Nebenkosten (bewusste 0, nicht „unbekannt“)
        const nebenkosten = e.art === "STELLPLATZ" ? dezimal(0) : aufCent(e.flaeche.times(e.art === "GEWERBE" ? "3.8" : nkSatz));
        if (v) {
          const ist = istAm(v, stichtag);
          kalt = kalt.plus(ist);
          nk = nk.plus(nebenkosten);
          return {
            einheit: e.schluessel, bezeichnung: e.bezeichnung, art: e.art, flaeche: e.flaeche,
            leer: false, mieter: name(v.mieter), beginn: v.beginn, ende: v.ende, sollMiete: sollAm(v, stichtag), istMiete: ist, nebenkosten, erwarteteMiete: null,
            rueckstand: rueckstandAm(v, h, m),
          };
        }
        return {
          einheit: e.schluessel, bezeichnung: e.bezeichnung, art: e.art, flaeche: e.flaeche,
          leer: true, mieter: null, beginn: null, ende: null, sollMiete: null, istMiete: null, nebenkosten: null,
          erwarteteMiete: e.marktmiete,
          rueckstand: null,
        };
      });
      jeMonat.set(m, { kalt, nk });
      mieterstaende.push({ haus: h.schluessel, stichtag, zeilen });
    }
    einnahmen.set(h.schluessel, jeMonat);
  }

  // --- Gutachten und Verkehrswerte ---------------------------------------------------
  const bewertungen: CrBewertung[] = [];
  for (const h of d.haeuser) {
    const z = zufall(`cr-gutachten-${h.schluessel}`);
    const g = gesellschaftVon.get(h.gesellschaft)!;
    const kaufNr = monatsNummer(h.kaufdatum);
    const ankauf = monatsende(kaufNr - 2);
    // Lücke „gutachten“: Das Gutachten zum 31.12.2025 liegt noch nicht vor, das letzte ist vom 31.12.2024.
    // Der Verkehrswert bleibt bekannt (mit älterem Stichtag), damit Summen und LTV auf Gesellschafts- und
    // Portfolioebene Werte zeigen (Carl 30.11.: Lücken nur bei einzelnen Dokumenten, oben immer Werte).
    const letztesJahr = h.luecken.includes("gutachten") ? 2024 : 2025;
    const termine: Array<{ stichtag: string; wert: Decimal; anlass: string; bodenAnteil: number }> = [];
    if (h.neu) termine.push({ stichtag: h.marktwertStichtag, wert: h.marktwert, anlass: "Ankauf und Beleihung", bodenAnteil: h.bodenwertAnteil });
    else {
      const ankaufWert = rundeAuf(h.kaufpreis.times(z.ganz(101, 104)).dividedBy(100), 10_000);
      // Jahresbewertungen zum 31.12. ab dem Ankaufsjahr bis 2025: Wert wächst gleichmäßig (mit kleinen Schwankungen) vom
      // Ankaufswert zum heutigen Marktwert; im LTV-Fall bis 2024 zum früheren Wert, 2025 Wertverlust um 22 %.
      // Der Bodenwertanteil steigt um ca. 0,4 Prozentpunkte je Jahr (Boden gewinnt, Gebäude altert).
      const jahre: number[] = [];
      for (let j = jahrVon(ankauf); j <= letztesJahr; j++) if (`${j}-12-31` > ankauf) jahre.push(j);
      const ziel = (j: number) => (g.problem === "ltv" && j < 2025 ? h.marktwert.dividedBy("0.78") : h.marktwert);
      const anteilBoden = (j: number) => Math.max(10, h.bodenwertAnteil - Math.round((2025 - j) * 0.4));
      termine.push({ stichtag: ankauf, wert: ankaufWert, anlass: "Ankauf und Beleihung", bodenAnteil: anteilBoden(jahrVon(ankauf)) });
      const n = jahre.length;
      jahre.forEach((j, i) => {
        const letzte = j === 2025;
        const anteil = dezimal(i + 1).dividedBy(g.problem === "ltv" ? Math.max(1, n - 1) : n);
        const basis = letzte ? h.marktwert : ankaufWert.plus(ziel(j).minus(ankaufWert).times(anteil.greaterThan(1) ? dezimal(1) : anteil));
        const wert = letzte ? h.marktwert : rundeAuf(basis.times(dezimal(1000 + z.ganz(-15, 15)).dividedBy(1000)), 10_000);
        termine.push({
          stichtag: `${j}-12-31`, wert, bodenAnteil: anteilBoden(j),
          anlass: letzte && g.problem === "ltv" ? "Neubewertung nach Mieterauszügen und Instandhaltungsstau" : "Jahresbewertung zum Bilanzstichtag",
        });
      });
    }
    const wohnflaeche = summe(h.einheiten.filter((e) => e.art === "WOHNUNG").map((e) => e.flaeche));
    const gewerbeflaeche = summe(h.einheiten.filter((e) => e.art === "GEWERBE").map((e) => e.flaeche));
    for (const t of termine) {
      const nr = monatsNummer(t.stichtag);
      const roh = summe(h.einheiten.map((e) => {
        const v = e.vertraege.find((x) => aktiv(x, t.stichtag));
        return v ? sollAm(v, t.stichtag) : e.marktmiete;
      })).times(12);
      const bwk = aufCent(roh.times(z.ganz(18, 23)).dividedBy(100));
      const rein = roh.minus(bwk);
      const lz = dezimal(z.ganz(h.portfolio === "P1" ? 200 : 260, h.portfolio === "P1" ? 300 : 380)).dividedBy(100);
      const gnd = 80;
      const alter = jahrVon(t.stichtag) - h.baujahr;
      const rnd = Math.max(25, Math.min(65, gnd - alter + (h.baujahr < 1950 ? 45 : 15)));
      const q = lz.dividedBy(100);
      const barwertfaktor = dezimal(1).minus(q.plus(1).pow(-rnd)).dividedBy(q).toDecimalPlaces(4);
      const bodenwert = rundeAuf(t.wert.times(t.bodenAnteil).dividedBy(100), 1000);
      const fallLtv = g.problem === "ltv" && t.stichtag === "2025-12-31";
      bewertungen.push({
        haus: h.schluessel, stichtag: t.stichtag, wert: t.wert, quelle: "Gutachten",
        gutachten: {
          erstelltAm: monatsende(nr + 1).slice(0, 8) + zwei(z.ganz(5, 25)), gutachter: z.waehle(GUTACHTER), anlass: t.anlass,
          rohertragJahr: aufCent(roh), bewirtschaftungskosten: bwk, reinertragJahr: aufCent(rein), liegenschaftszins: lz,
          restnutzungsdauer: rnd, gesamtnutzungsdauer: gnd, barwertfaktor, bodenwert, gebaeudewert: t.wert.minus(bodenwert), ertragswert: t.wert,
          baujahr: h.baujahr, wohnflaeche, gewerbeflaeche: gewerbeflaeche.isZero() ? null : gewerbeflaeche,
          grundstuecksflaeche: h.grundstueck, einheiten: h.einheiten.length,
          zustand: fallLtv ? "Instandhaltungsstau (Dach, Leitungen), mehrere Wohnungen sanierungsbedürftig" : z.waehle(["gut", "gut, laufend instand gehalten", "mittel, normale Abnutzung"]),
          energieklasse: z.waehle(h.baujahr > 1990 ? ["B", "C"] : ["D", "E", "F"]),
          lage: z.waehle(["gute Wohnlage, Nahversorgung fußläufig", "mittlere Wohnlage, gute ÖPNV-Anbindung", "zentrale Innenstadtlage"]),
          staerken: "stabile Vermietung, gefragte Wohnungsgrößen (Demo)",
          schwaechen: fallLtv ? "Instandhaltungsstau, sinkende Nachfrage im Teilmarkt, Mieterauszüge (Demo)" : "teilweise ältere Haustechnik (Demo)",
          chancen: "Mietanpassung bei Neuvermietung (Demo)",
          risiken: fallLtv ? "weiterer Wertverlust ohne Sanierung, Finanzierungskosten (Demo)" : "Zinsniveau bei Anschlussfinanzierung (Demo)",
        },
      });
    }
  }

  // --- Investitionen -----------------------------------------------------------------
  const investitionen: CrInvestition[] = [];
  for (const h of d.haeuser) {
    const z = zufall(`cr-invest-${h.schluessel}`);
    const anzahl = h.neu ? z.ganz(0, 1) : z.ganz(1, 3);
    const kaufNr = monatsNummer(h.kaufdatum);
    const skala = h.portfolio === "P1" ? 1 : 0.6;
    for (const art of z.mische(INVESTITIONEN).slice(0, anzahl)) {
      const datum = monatsende(z.ganz(Math.min(kaufNr + 6, HEUTE_NR - 1), HEUTE_NR - 1));
      const einheit = art.kategorie === "Modernisierung Wohnung" ? z.waehle(h.einheiten.filter((e) => e.art === "WOHNUNG")).schluessel : null;
      investitionen.push({
        haus: h.schluessel, einheit, datum, kategorie: art.kategorie, beschreibung: `${art.beschreibung} (Demo)`,
        betrag: rundeAuf(dezimal(Math.round(z.ganz(art.min, art.max) * skala)), 100),
      });
    }
  }

  // --- Kapitalkonten: Einlagen je Ankauf, jährliche Ausschüttungen -----------------
  const kapitalbewegungen: CrKapitalbewegung[] = [];
  const ankaufsdarlehen = (h: CrHaus) =>
    summe(krediteFuerHaus(h.schluessel).filter((k) => k.auszahlungsdatum === h.kaufdatum).map((k) => k.ursprungsbetrag.times(k.haeuser.find((x) => x.haus === h.schluessel)!.anteilProzent).dividedBy(100)));
  const verteileAuf = (g: string, betrag: Decimal, art: CrKapitalbewegung["art"], datum: string, quelle: string) => {
    const anteile = d.beteiligungen.map((b, i) => ({ b, i })).filter((x) => x.b.gesellschaft === g);
    let rest = betrag;
    anteile.forEach(({ b, i }, n) => {
      const teil = n === anteile.length - 1 ? rest : aufCent(betrag.times(b.prozent).dividedBy(100));
      rest = rest.minus(teil);
      kapitalbewegungen.push({ beteiligung: i, art, datum, betrag: teil, quelle });
    });
  };
  const einlagenSumme = new Map<string, Decimal>();
  const ersterKauf = (g: string) => haeuserVon(g).map((h) => h.kaufdatum).sort()[0];
  // Ausschüttungen: jede gut laufende Gesellschaft ohne neu gekauftes Haus schüttet jährlich im Mai aus,
  // erstmals im zweiten Jahr nach dem ersten Ankauf (frühestens 2022). Schwach laufende Gesellschaften
  // (Problemfälle) schütten nicht aus. So zeigen Kapitalkonten, Investorenrenditen und das Portal Rückflüsse.
  const ausschuetter = new Map(
    d.gesellschaften
      .filter((g) => !g.problem && !haeuserVon(g.schluessel).some((h) => h.neu))
      .map((g) => {
        const start = Math.max(2022, jahrVon(ersterKauf(g.schluessel)) + 2);
        const jahre: number[] = [];
        for (let j = start; j <= 2026; j++) jahre.push(j);
        return [g.schluessel, jahre] as const;
      }),
  );
  for (const g of d.gesellschaften) {
    const z = zufall(`cr-kapital-${g.schluessel}`);
    const hs = haeuserVon(g.schluessel);
    const tage = [...new Set(hs.map((h) => h.kaufdatum))].sort();
    let gesamt = NULL;
    for (const tag of tage) {
      const betrag = rundeAuf(summe(hs.filter((h) => h.kaufdatum === tag).map((h) => h.kaufpreis.times("1.08").minus(ankaufsdarlehen(h)))), 1000);
      const datum = monatsende(monatsNummer(tag) - 1).slice(0, 8) + "20";
      verteileAuf(g.schluessel, betrag, "EINLAGE", datum, "Kontoauszug Geschäftskonto, Einzahlung Gesellschafter (Demo)");
      gesamt = gesamt.plus(betrag);
    }
    einlagenSumme.set(g.schluessel, gesamt);
    // 2,0 bis 3,5 % der Einlagen je Jahr (frei verfügbarer Überschuss nach Kapitaldienst und Bewirtschaftung)
    const satz = dezimal(z.ganz(20, 35)).dividedBy(1000);
    const jahre = ausschuetter.get(g.schluessel) ?? [];
    for (const jahr of jahre) {
      const stichtag = `${jahr}-05-15`;
      const basis = summe(hs.filter((h) => monatsNummer(h.kaufdatum) <= monatsNummer(stichtag) - 12).map((h) => h.kaufpreis.times("1.08").minus(ankaufsdarlehen(h))));
      if (basis.isZero()) continue;
      verteileAuf(g.schluessel, rundeAuf(basis.times(satz), 1000), "AUSSCHUETTUNG", stichtag, `Ausschüttungsbeschluss ${jahr} und Kontoauszug (Demo)`);
    }
  }

  // --- Liquidität: Kontostände, Mindestliquidität, Planpositionen -------------------
  const kontostaende: CrKontostand[] = [];
  const planpositionen: CrPlanposition[] = [];
  const mindestliquiditaet = new Map<string, Decimal>();
  for (const g of d.gesellschaften) {
    const z = zufall(`cr-liquiditaet-${g.schluessel}`);
    const hs = haeuserVon(g.schluessel);
    const ks = krediteVon(g.schluessel);
    const miete = summe(hs.map((h) => einnahmen.get(h.schluessel)!.get(HEUTE_NR)!.kalt));
    const letzteRate = (k: CrKredit) => summe(k.buchungen.filter((b) => b.datum === CR_HEUTE && b.art !== "AUSZAHLUNG").map((b) => b.betrag));
    const dienst = summe(ks.map((k) => (k.buchungen.some((b) => b.datum === CR_HEUTE) ? letzteRate(k) : k.ratenbetrag.plus(aufCent(k.ursprungsbetrag.times("0.003"))))));
    // Überschuss je Monat ohne Bewirtschaftung (wie die Liquiditätsplanung der App), vorsichtig mit 90 %
    const ueberschuss = miete.times("0.9").minus(dienst);
    const bank = CR_BANKEN.find((b) => b.name === ks[0]?.bank) ?? CR_BANKEN[0];
    const konto = `Geschäftskonto ${bank.name}`;
    let mindest = groesser(rundeAuf(dienst.times(3).plus(5000), 10_000), dezimal(25_000));
    let ende: Decimal;
    if (g.problem === "liquiditaet") {
      mindest = dezimal(150_000);
      ende = dezimal(46_380);
    } else {
      const reserve = ueberschuss.lessThan(0) ? ueberschuss.negated().times(12) : NULL;
      ende = rundeAuf(mindest.plus(reserve).plus(miete.times(z.ganz(15, 30)).dividedBy(10)).plus(z.ganz(10, 40) * 1000), 10);
    }
    mindestliquiditaet.set(g.schluessel, mindest);
    // 12 Monatsend-Stände bis heute (älteste zuerst), Endwert = heutiger Stand
    const anfang = g.problem === "liquiditaet" ? dezimal(162_000) : ende.times(dezimal(z.ganz(80, 105)).dividedBy(100));
    for (let i = 0; i < 12; i++) {
      const m = HEUTE_NR - 11 + i;
      const anteil = dezimal(i).dividedBy(11);
      const schwankung = i === 11 ? NULL : dezimal(z.ganz(-30, 30)).times(miete).dividedBy(100);
      const betrag = aufCent(anfang.plus(ende.minus(anfang).times(anteil)).plus(schwankung));
      kontostaende.push({ gesellschaft: g.schluessel, konto, stichtag: monatsende(m), betrag, quelle: `Kontoauszug ${monatsende(m).slice(5, 7)}/${monatsende(m).slice(0, 4)} (Demo)` });
    }
    if (g.problem === "liquiditaet") {
      planpositionen.push({ gesellschaft: g.schluessel, art: "AUSGABE", monat: "2027-02-01", betrag: dezimal(380_000), bezeichnung: "Dachsanierung (Angebot Dachdecker, Demo)", quelle: "Angebot vom 12.10.2026 (Demo)" });
    } else if (!g.problem && ueberschuss.greaterThan(0) && einlagenSumme.has(g.schluessel)) {
      // geplante Ausschüttung im Mai 2027, so dass der Bestand über der Mindestliquidität bleibt
      const moeglich = kleiner(ueberschuss.times(6), ende.plus(ueberschuss.times(6)).minus(mindest).minus(20_000));
      const betrag = rundeAuf(moeglich, 1000);
      if (betrag.greaterThanOrEqualTo(10_000)) {
        planpositionen.push({ gesellschaft: g.schluessel, art: "AUSSCHUETTUNG", monat: "2027-05-01", betrag, bezeichnung: "Ausschüttung 2027 (Planung, Demo)", quelle: "Liquiditätsplanung Asset Management (Demo)" });
      }
    }
  }

  // --- Geschäftsjahre --------------------------------------------------------------
  const geschaeftsjahre: CrGeschaeftsjahr[] = [];
  const saldoAm = (k: CrKredit, stichtag: string) => {
    if (k.auszahlungsdatum > stichtag) return NULL;
    // simulierter Stand aus dem Zahlungsplan (auch wenn Kontoauszüge fehlen): letzte Buchung oder Planzeile bis zum Stichtag
    const b = [...k.buchungen].filter((x) => x.datum <= stichtag).at(-1);
    const p = k.tilgungsplan?.filter((x) => x.faelligAm <= stichtag).at(-1);
    if (p && (!b || p.faelligAm > b.datum)) return p.restschuld;
    return b?.saldoNach ?? k.ursprungsbetrag;
  };
  for (const g of d.gesellschaften) {
    const z = zufall(`cr-abschluss-${g.schluessel}`);
    const hs = haeuserVon(g.schluessel);
    const ks = krediteVon(g.schluessel);
    const lueckeJa = hs.some((h) => h.luecken.includes("jahresabschluss"));
    const kg = g.rechtsform.includes("KG");
    let liquideVorjahr = NULL;
    const kontoEnde2025 = kontostaende.find((k) => k.gesellschaft === g.schluessel && k.stichtag === "2025-12-31")?.betrag ?? NULL;
    for (let jahr = jahrVon(g.gruendung); jahr <= 2025; jahr++) {
      const ende = `${jahr}-12-31`;
      const bestand = hs.filter((h) => h.kaufdatum <= ende);
      if (bestand.length === 0) continue;
      const monate = (h: CrHaus) => {
        const liste: number[] = [];
        for (let m = Math.max(monatsNummer(h.kaufdatum), jahr * 12); m <= jahr * 12 + 11; m++) liste.push(m);
        return liste;
      };
      const kalt = aufCent(summe(bestand.flatMap((h) => monate(h).map((m) => einnahmen.get(h.schluessel)!.get(m)?.kalt ?? NULL))));
      const umlagen = aufCent(summe(bestand.flatMap((h) => monate(h).map((m) => einnahmen.get(h.schluessel)!.get(m)?.nk ?? NULL))));
      const umsatz = kalt.plus(umlagen);
      const sonstigeErtraege = dezimal(z.ganz(0, 12)).times(1000);
      const materialaufwand = aufCent(umlagen.times(dezimal(z.ganz(102, 108)).dividedBy(100)));
      const sonstigeAufwendungen = aufCent(kalt.times(dezimal(z.ganz(10, 15)).dividedBy(100)));
      const afaJahr = (h: CrHaus) => h.kaufpreis.times(100 - h.bodenwertAnteil).dividedBy(100).times("0.02");
      const abschreibungen = aufCent(summe(bestand.map((h) => afaJahr(h).times(monate(h).length).dividedBy(12))));
      const zinsertraege = dezimal(z.ganz(0, 8)).times(250);
      const zinsaufwendungen = summe(ks.flatMap((k) => k.buchungen.filter((b) => b.art === "ZINS" && b.datum.startsWith(String(jahr))).map((b) => b.betrag)));
      const ebt = umsatz.plus(sonstigeErtraege).minus(materialaufwand).minus(sonstigeAufwendungen).minus(abschreibungen).plus(zinsertraege).minus(zinsaufwendungen);
      // KG mit erweiterter Kürzung: keine Gewerbesteuer; GmbH: Körperschaftsteuer mit Solidaritätszuschlag
      const steuern = !kg && ebt.greaterThan(0) ? aufCent(ebt.times("0.15825")) : NULL;
      const jahresergebnis = ebt.minus(steuern);

      const kaeufeBis = summe(bestand.map((h) => h.kaufpreis.times("1.08")));
      const investBis = summe(investitionen.filter((i) => bestand.some((h) => h.schluessel === i.haus) && i.datum <= ende).map((i) => i.betrag));
      const afaKumuliert = summe(bestand.map((h) => {
        let m = 0;
        for (let x = monatsNummer(h.kaufdatum); x <= jahr * 12 + 11; x++) m++;
        return afaJahr(h).times(m).dividedBy(12);
      }));
      const anlagevermoegen = aufCent(kaeufeBis.plus(investBis).minus(afaKumuliert));
      const liquideMittel = jahr === 2025 ? kontoEnde2025 : rundeAuf(kalt.times(dezimal(z.ganz(18, 35)).dividedBy(100)), 100);
      const umlaufvermoegen = aufCent(kalt.times(dezimal(z.ganz(1, 4)).dividedBy(100)));
      const rueckstellungen = dezimal(z.ganz(12, 45)).times(1000);
      const sonstigeVerbindlichkeiten = aufCent(kalt.dividedBy(12).times(3).times("0.6"));
      const verbindlichkeitenBanken = summe(ks.map((k) => saldoAm(k, ende)));
      const eigenkapital = anlagevermoegen.plus(umlaufvermoegen).plus(liquideMittel).minus(rueckstellungen).minus(verbindlichkeitenBanken).minus(sonstigeVerbindlichkeiten);
      const cashflowLaufend = aufCent(jahresergebnis.plus(abschreibungen));
      const kaeufeJahr = summe(bestand.filter((h) => h.kaufdatum.startsWith(String(jahr))).map((h) => h.kaufpreis.times("1.08")));
      const investJahr = summe(investitionen.filter((i) => bestand.some((h) => h.schluessel === i.haus) && i.datum.startsWith(String(jahr))).map((i) => i.betrag));
      const cashflowInvestition = aufCent(kaeufeJahr.plus(investJahr).negated());
      const cashflowFinanzierung = liquideMittel.minus(liquideVorjahr).minus(cashflowLaufend).minus(cashflowInvestition);
      liquideVorjahr = liquideMittel;

      // Lücke „jahresabschluss“: 2025 liegt nur als Entwurf vor
      const entwurf = lueckeJa && jahr === 2025;
      geschaeftsjahre.push({
        gesellschaft: g.schluessel, jahr, beginn: `${jahr}-01-01`, status: entwurf ? "ENTWURF" : "ENDGUELTIG",
        quelleText: entwurf ? `Jahresabschluss ${jahr}, Entwurf des Steuerbüros (Demo)` : `Festgestellter Jahresabschluss ${jahr} (Demo)`,
        werte: {
          umsatzerloese: umsatz, sonstigeErtraege, materialaufwand, personalaufwand: NULL, sonstigeAufwendungen, abschreibungen,
          zinsertraege, zinsaufwendungen, steuern, jahresergebnis: aufCent(jahresergebnis),
          anlagevermoegen, umlaufvermoegen, liquideMittel, eigenkapital: aufCent(eigenkapital), rueckstellungen, verbindlichkeitenBanken, sonstigeVerbindlichkeiten,
          cashflowLaufend, cashflowInvestition, cashflowFinanzierung: aufCent(cashflowFinanzierung),
        },
      });
    }
  }

  // --- Covenants mit den Rechenfunktionen der App ---------------------------------
  festlegenCovenants(d, bewertungen);

  // --- Dokumente und Checkliste -------------------------------------------------------
  const { dokumente, nachweise } = baueDokumente(d, { mieterstaende, bewertungen, geschaeftsjahre });

  return { mieterstaende, bewertungen, investitionen, kapitalbewegungen, kontostaende, planpositionen, mindestliquiditaet, geschaeftsjahre, dokumente, nachweise };
}

function groesser(a: Decimal, b: Decimal) {
  return a.greaterThan(b) ? a : b;
}
function kleiner(a: Decimal, b: Decimal) {
  return a.lessThan(b) ? a : b;
}

/** Rundet auf 0,05 ab bzw. auf (Faktor-Schwellen) */
const ab005 = (d: Decimal) => d.times(20).floor().dividedBy(20);
const auf005 = (d: Decimal) => d.times(20).ceil().dividedBy(20);
const auf5 = (d: Decimal) => d.dividedBy(5).ceil().times(5);

/**
 * Covenants je Kredit: gesund mit Puffer (LTV höchstens max(70, LTV + 8) %, DSCR mindestens min(1,20; DSCR − 0,15)),
 * die Problemfälle so, dass die Bedingung heute verletzt ist (Kennzahl wie die App sie rechnet).
 */
export function festlegenCovenants(d: CrDemo, bewertungen: CrBewertung[]) {
  const r = rechendaten(d, bewertungen);
  const problem = new Map(d.gesellschaften.map((g) => [g.schluessel, g.problem]));
  for (const k of d.kredite) {
    const kd = r.kredite.find((x) => x.id === k.schluessel)!;
    const kz = covenantKennzahlen(kd, r.haeuser, r.kredite, r.referenzwerte, CR_HEUTE);
    const p = problem.get(k.gesellschaft);
    const liste: CrCovenant[] = [];
    const text = (kennzahl: string, vergleich: string, wert: Decimal, folge = "Covenant") =>
      `${folge} laut Darlehensvertrag (Demo): ${kennzahl} ${vergleich} ${wert.toFixed(2).replace(".", ",")}${kennzahl === "LTV" ? " %" : ""}, Prüfung jährlich zum 31.12.`;
    const ltvGesund = () => {
      if (!kz.ltv) return;
      const x = groesser(dezimal(70), auf5(kz.ltv.plus(8)));
      if (x.lessThanOrEqualTo(85)) liste.push({ kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("LTV", "höchstens", x) });
    };
    const dscrGesund = () => {
      if (!kz.dscr) return;
      const x = kleiner(dezimal("1.2"), ab005(kz.dscr.minus("0.15")));
      if (x.greaterThanOrEqualTo("1.05")) liste.push({ kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("DSCR", "mindestens", x) });
    };
    if (p === "dscr" && kz.dscr) {
      const x = groesser(dezimal("1.25"), auf005(kz.dscr.plus("0.08")));
      liste.push({ kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("DSCR", "mindestens", x) });
      const sperre = x.plus("0.05");
      liste.push({ kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: sperre, folge: "AUSSCHUETTUNGSSPERRE", beschreibung: text("DSCR", "mindestens", sperre, "Ausschüttungssperre") });
      ltvGesund();
    } else if (p === "ltv" && kz.ltv) {
      const x = kz.ltv.greaterThan(67) ? dezimal(65) : auf5(kz.ltv).minus(5);
      liste.push({ kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("LTV", "höchstens", x) });
      dscrGesund();
    } else if (p === "istmiete" && kz.dscr) {
      const x = groesser(dezimal("1.2"), auf005(kz.dscr.plus("0.05")));
      liste.push({ kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("DSCR", "mindestens", x) });
      ltvGesund();
    } else if (p === "zinsrisiko" && kz.icr) {
      const x = groesser(dezimal("2"), auf005(kz.icr.plus("0.2")));
      liste.push({ kennzahl: "ICR", vergleich: "MINDESTENS", schwellenwert: x, folge: "COVENANT", beschreibung: text("ICR", "mindestens", x) });
      ltvGesund();
    } else {
      ltvGesund();
      dscrGesund();
    }
    k.covenants = liste;
  }
}

// ---------------------------------------------------------------------------
// Dokumente des Datenraums und Checkliste
// ---------------------------------------------------------------------------

function baueDokumente(
  d: CrDemo,
  h: { mieterstaende: CrMieterstand[]; bewertungen: CrBewertung[]; geschaeftsjahre: CrGeschaeftsjahr[] },
): { dokumente: CrDokument[]; nachweise: CrNachweis[] } {
  const dokumente: CrDokument[] = [];
  const nachweise: CrNachweis[] = [];
  const investorName = new Map(d.investoren.map((i) => [i.schluessel, i.name]));
  const beteiligte = (g: string) => d.beteiligungen.filter((b: CrBeteiligung) => b.gesellschaft === g);
  const gesellschaftVon = new Map(d.gesellschaften.map((g) => [g.schluessel, g]));
  const hausVon = new Map(d.haeuser.map((x) => [x.schluessel, x]));
  const doc = (x: Omit<CrDokument, "gesellschaft" | "haus" | "kredit" | "vertrag"> & Partial<Pick<CrDokument, "gesellschaft" | "haus" | "kredit" | "vertrag">>) =>
    dokumente.push({ gesellschaft: null, haus: null, kredit: null, vertrag: null, ...x });
  const nachweis = (vorgabe: CrVorgabe, bezug: { gesellschaft?: string; haus?: string; kredit?: string }, dokumentDatum: string | null, extra: Partial<CrNachweis> = {}) =>
    nachweise.push({ vorgabe, gesellschaft: bezug.gesellschaft ?? null, haus: bezug.haus ?? null, kredit: bezug.kredit ?? null, vorhanden: true, nichtErforderlich: false, dokumentDatum, notiz: null, ...extra });

  // Gesellschaften
  for (const g of d.gesellschaften) {
    const z = zufall(`cr-dok-g-${g.schluessel}`);
    const hs = d.haeuser.filter((x) => x.gesellschaft === g.schluessel);
    const luecken = new Set(hs.flatMap((x) => x.luecken));
    const kurz = dateiTeil(g.name.replace(/^CR /, ""));
    const anteile = beteiligte(g.schluessel).map((b) => `- ${investorName.get(b.investor)}: ${b.prozent.toFixed(1).replace(".", ",")} %`);
    const gv = g.gruendung;
    doc({
      titel: `Gesellschaftsvertrag ${g.name}`, kategorie: "Gesellschaftsvertrag", jahr: null, dokumentDatum: gv, dateiname: `Gesellschaftsvertrag_${kurz}.pdf`, gesellschaft: g.schluessel,
      zeilen: [
        "GESELLSCHAFTSVERTRAG", "", `der ${g.name}`, `Sitz: ${hs[0].ort}`, `Datum: ${datumDe(gv)}, beurkundet durch ${z.waehle(NOTARE)}`, "",
        "§ 1 Firma und Sitz", `Die Gesellschaft führt die Firma ${g.name}.`, "§ 2 Gegenstand",
        "Erwerb, Halten, Verwalten und Vermieten von Wohn- und Geschäftsimmobilien.", "§ 3 Kapital und Beteiligungen",
        `${g.rechtsform === "GmbH" ? "Stammkapital" : "Kommanditkapital"} 25.000,00 EUR, beteiligt sind:`, ...anteile, "",
        "§ 4 Geschäftsjahr", "Das Geschäftsjahr ist das Kalenderjahr.", "§ 5 Gewinnverteilung", "Nach dem Verhältnis der Beteiligungen.",
      ],
    });
    nachweis("gesellschaftsvertrag", { gesellschaft: g.schluessel }, gv);
    // Handelsregisterauszug: aktuell, bei der Lücke im Jahresabschluss veraltet (2024)
    const hrAlt = luecken.has("jahresabschluss");
    const hrDatum = hrAlt ? `2024-${zwei(z.ganz(2, 10))}-${zwei(z.ganz(2, 27))}` : tagIm(z, 2026, 2, 10);
    doc({
      titel: `Handelsregisterauszug ${g.registernummer.replace(" (Demo)", "")}`, kategorie: "Handelsregisterauszug", jahr: null, dokumentDatum: hrDatum,
      dateiname: `HR_Auszug_${kurz}_${hrDatum.slice(0, 4)}.pdf`, gesellschaft: g.schluessel,
      zeilen: [
        "HANDELSREGISTER - Aktueller Ausdruck", `Abruf vom ${datumDe(hrDatum)}`, `Amtsgericht Musterstadt (Demo), ${g.registernummer}`, "",
        `1. Firma: ${g.name}`, `2. Sitz: ${hs[0].ort}`, "3. Gegenstand: Erwerb und Verwaltung von Immobilien",
        g.rechtsform === "GmbH" ? "4. Geschäftsführer: Dr. Lennart Vosshage (Demo), einzelvertretungsberechtigt" : "4. Persönlich haftende Gesellschafterin: CR Verwaltungs GmbH (Demo)",
        `5. Tag der ersten Eintragung: ${datumDe(gv)}`,
      ],
    });
    nachweis("handelsregister", { gesellschaft: g.schluessel }, hrDatum);
    {
      const glDatum = tagIm(z, 2026, 1, 9);
      doc({
        titel: `Gesellschafterliste ${g.name}`, kategorie: "Gesellschafterliste", jahr: null, dokumentDatum: glDatum, dateiname: `Gesellschafterliste_${kurz}_${glDatum.slice(0, 4)}.pdf`, gesellschaft: g.schluessel,
        zeilen: [g.rechtsform === "GmbH" ? "GESELLSCHAFTERLISTE" : "KOMMANDITISTENLISTE", `${g.name}, ${g.registernummer}`, `Stand: ${datumDe(glDatum)}`, "", ...anteile, "", "Summe: 100,0 %"],
      });
      nachweis("gesellschafterliste", { gesellschaft: g.schluessel }, glDatum);
    }
    // Jahresabschlüsse der letzten drei Jahre (Entwürfe gekennzeichnet)
    for (const j of h.geschaeftsjahre.filter((x) => x.gesellschaft === g.schluessel && x.jahr >= 2023)) {
      const entwurf = j.status === "ENTWURF";
      const datum = `${j.jahr + 1}-${zwei(z.ganz(4, 7))}-${zwei(z.ganz(2, 27))}`;
      const w = j.werte;
      const bilanzsumme = w.anlagevermoegen!.plus(w.umlaufvermoegen!).plus(w.liquideMittel!);
      doc({
        titel: `Jahresabschluss ${j.jahr} ${g.name}${entwurf ? " (Entwurf)" : ""}`, kategorie: "Jahresabschluss", jahr: j.jahr, dokumentDatum: datum,
        dateiname: `JA_${j.jahr}_${kurz}${entwurf ? "_Entwurf" : ""}.pdf`, gesellschaft: g.schluessel,
        zeilen: [
          `JAHRESABSCHLUSS ZUM 31.12.${j.jahr}${entwurf ? " - ENTWURF" : ""}`, g.name, "", "Gewinn- und Verlustrechnung",
          `Umsatzerlöse: ${euro(w.umsatzerloese!)}`, `Materialaufwand (Betriebskosten): ${euro(w.materialaufwand!)}`, `Sonstige Aufwendungen: ${euro(w.sonstigeAufwendungen!)}`,
          `Abschreibungen: ${euro(w.abschreibungen!)}`, `Zinsaufwendungen: ${euro(w.zinsaufwendungen!)}`, `Steuern: ${euro(w.steuern!)}`, `Jahresergebnis: ${euro(w.jahresergebnis!)}`, "",
          "Bilanz", `Anlagevermögen: ${euro(w.anlagevermoegen!)}`, `Liquide Mittel: ${euro(w.liquideMittel!)}`, `Bilanzsumme: ${euro(bilanzsumme)}`,
          `Eigenkapital: ${euro(w.eigenkapital!)}`, `Verbindlichkeiten gegenüber Kreditinstituten: ${euro(w.verbindlichkeitenBanken!)}`,
          entwurf ? "Entwurf des Steuerbüros, noch nicht festgestellt." : `Festgestellt durch Gesellschafterbeschluss vom ${datumDe(datum)}.`,
        ],
      });
    }
    // erstes Geschäftsjahr noch nicht abgeschlossen: Abschluss nicht erforderlich
    if (!h.geschaeftsjahre.some((x) => x.gesellschaft === g.schluessel)) {
      nachweis("jahresabschluss", { gesellschaft: g.schluessel }, null, { vorhanden: false, nichtErforderlich: true, notiz: `Gesellschaft ${g.gruendung.slice(0, 4)} gegründet, erster Jahresabschluss zum 31.12.${g.gruendung.slice(0, 4)} folgt (Demo).` });
    }
  }

  // Häuser
  for (const x of d.haeuser) {
    const z = zufall(`cr-dok-h-${x.schluessel}`);
    const g = gesellschaftVon.get(x.gesellschaft)!;
    const kurz = dateiTeil(x.strasse) + "_" + dateiTeil(x.ort);
    const l = new Set(x.luecken);
    const kv = monatsende(monatsNummer(x.kaufdatum) - 2).slice(0, 8) + zwei(z.ganz(5, 25));
    doc({
      titel: `Kaufvertrag ${x.bezeichnung}`, kategorie: "Kaufvertrag", jahr: null, dokumentDatum: kv, dateiname: `Kaufvertrag_${kurz}.pdf`, haus: x.schluessel,
      zeilen: [
        "GRUNDSTÜCKSKAUFVERTRAG", `UR-Nr. ${z.ganz(100, 2400)}/${kv.slice(0, 4)}, ${z.waehle(NOTARE)}`, `Datum: ${datumDe(kv)}`, "",
        `Verkäufer: Grundbesitz ${dateiTeil(x.strasse).replace(/_/g, " ")} Verwaltungs GmbH (Demo)`, `Käufer: ${g.name}`,
        `Objekt: ${x.strasse}, ${x.plz} ${x.ort}, Grundstück ${x.grundstueck.toFixed(0)} m²`, `Einheiten: ${x.einheiten.length}`,
        `Kaufpreis: ${euro(x.kaufpreis)}`, `Übergang von Besitz, Nutzen und Lasten: ${datumDe(x.kaufdatum)}`,
        "Die bestehenden Mietverhältnisse gehen auf den Käufer über.",
      ],
    });
    nachweis("kaufvertrag", { haus: x.schluessel }, kv);
    const gbDatum = tagIm(z, 2026, 1, 10);
    doc({
      titel: `Grundbuchauszug ${x.bezeichnung}`, kategorie: "Grundbuchauszug", jahr: null, dokumentDatum: gbDatum, dateiname: `Grundbuch_${kurz}_${gbDatum.slice(0, 4)}.pdf`, haus: x.schluessel,
      zeilen: [
        "GRUNDBUCHAUSZUG (amtlicher Ausdruck)", `Amtsgericht ${x.ort} (Demo), Grundbuch von ${x.ort}, Blatt ${z.ganz(1000, 9999)}`, `Abruf vom ${datumDe(gbDatum)}`, "",
        `Bestandsverzeichnis: Flurstück ${z.ganz(10, 999)}/${z.ganz(1, 30)}, ${x.strasse}, ${x.grundstueck.toFixed(0)} m²`,
        `Abteilung I (Eigentümer): ${g.name}`, "Abteilung II: keine Eintragungen",
        `Abteilung III: Grundschulden zugunsten ${[...new Set(d.kredite.filter((k) => k.haeuser.some((y) => y.haus === x.schluessel)).map((k) => k.bank))].join(", ")}`,
      ],
    });
    nachweis("grundbuch", { haus: x.schluessel }, gbDatum);
    for (const b of h.bewertungen.filter((y) => y.haus === x.schluessel && y.gutachten)) {
      const ga = b.gutachten!;
      doc({
        titel: `Verkehrswertgutachten ${x.bezeichnung} (Stichtag ${datumDe(b.stichtag)})`, kategorie: "Verkehrswertgutachten", jahr: jahrVon(b.stichtag), dokumentDatum: ga.erstelltAm,
        dateiname: `Gutachten_${kurz}_${b.stichtag.slice(0, 4)}.pdf`, haus: x.schluessel,
        zeilen: [
          "VERKEHRSWERTGUTACHTEN nach § 194 BauGB", ga.gutachter, `Objekt: ${x.bezeichnung}`, `Wertermittlungsstichtag: ${datumDe(b.stichtag)}`, `Anlass: ${ga.anlass}`, "",
          `Rohertrag p. a.: ${euro(ga.rohertragJahr)}`, `Bewirtschaftungskosten: ${euro(ga.bewirtschaftungskosten)}`, `Reinertrag p. a.: ${euro(ga.reinertragJahr)}`,
          `Liegenschaftszins: ${prozentDe(ga.liegenschaftszins)}`, `Restnutzungsdauer: ${ga.restnutzungsdauer} Jahre`, `Bodenwert: ${euro(ga.bodenwert)}`,
          `Gebäudewert: ${euro(ga.gebaeudewert)}`, `Ertragswert: ${euro(ga.ertragswert)}`, "", `Verkehrswert: ${euro(b.wert)}`, `Zustand: ${ga.zustand}`,
        ],
      });
    }
    if (!l.has("energieausweis")) {
      const ea = `${z.ganz(2017, 2024)}-${zwei(z.ganz(1, 12))}-${zwei(z.ganz(2, 27))}`;
      doc({
        titel: `Energieausweis ${x.bezeichnung}`, kategorie: "Energieausweis", jahr: null, dokumentDatum: ea, dateiname: `Energieausweis_${kurz}.pdf`, haus: x.schluessel,
        zeilen: [
          "ENERGIEAUSWEIS für Wohngebäude (Verbrauchsausweis)", `Gebäude: ${x.bezeichnung}, Baujahr ${x.baujahr}`, `Ausgestellt am ${datumDe(ea)}, gültig bis ${datumDe(`${jahrVon(ea) + 10}${ea.slice(4)}`)}`,
          `Endenergieverbrauch: ${z.ganz(x.baujahr > 1990 ? 60 : 110, x.baujahr > 1990 ? 110 : 210)} kWh/(m²·a)`,
        ],
      });
      nachweis("energieausweis", { haus: x.schluessel }, ea);
    }
    // Versicherungsnachweis: aktuell 2026; bei der Lücke „versicherung“ nur der Nachweis 2025 (veraltet)
    const vn = l.has("versicherung") ? tagIm(z, 2025, 1, 2) : tagIm(z, 2026, 1, 2);
    doc({
      titel: `Nachweis Gebäudeversicherung ${vn.slice(0, 4)} ${x.bezeichnung}`, kategorie: "Nachweis Gebäudeversicherung", jahr: jahrVon(vn), dokumentDatum: vn,
      dateiname: `Versicherung_${vn.slice(0, 4)}_${kurz}.pdf`, haus: x.schluessel,
      zeilen: [
        "VERSICHERUNGSBESTÄTIGUNG Gebäudeversicherung", z.waehle(VERSICHERER), `Versicherungsnummer: GV-${z.ganz(100000, 999999)}`, `Versicherungsnehmer: ${g.name}`,
        `Objekt: ${x.bezeichnung}`, `Versicherungsjahr: ${vn.slice(0, 4)}`, "Gleitender Neuwert, Feuer, Leitungswasser, Sturm/Hagel, Elementar",
      ],
    });
    nachweis("versicherung", { haus: x.schluessel }, vn);
    if (CR_ORTE_BAYERN.has(x.ort)) {
      nachweis("baulasten", { haus: x.schluessel }, null, { vorhanden: false, nichtErforderlich: true, notiz: "In Bayern gibt es kein Baulastenverzeichnis." });
    } else {
      const bl = kv;
      doc({
        titel: `Auskunft Baulastenverzeichnis ${x.bezeichnung}`, kategorie: "Baulastenauskunft", jahr: null, dokumentDatum: bl, dateiname: `Baulasten_${kurz}.pdf`, haus: x.schluessel,
        zeilen: ["AUSKUNFT AUS DEM BAULASTENVERZEICHNIS", `Stadt ${x.ort}, Bauordnungsamt (Demo)`, `Grundstück: ${x.strasse}`, `Stand: ${datumDe(bl)}`, "Es sind keine Baulasten eingetragen."],
      });
      nachweis("baulasten", { haus: x.schluessel }, bl);
    }
    // Mieterlisten: Dezember-Stände ab 2023 und der aktuelle Stand
    const staende = h.mieterstaende.filter((s) => s.haus === x.schluessel && (s.stichtag === CR_HEUTE || (s.stichtag.endsWith("-12-31") && s.stichtag >= "2023-12-31")));
    for (const s of staende) {
      const vermietet = s.zeilen.filter((y) => !y.leer);
      doc({
        titel: `Mieterliste ${x.bezeichnung} Stand ${datumDe(s.stichtag)}`, kategorie: "Mieterliste", jahr: jahrVon(s.stichtag), dokumentDatum: s.stichtag,
        dateiname: `Mieterliste_${kurz}_${s.stichtag.slice(0, 7)}.pdf`, haus: x.schluessel,
        zeilen: [
          `MIETERLISTE Stand ${datumDe(s.stichtag)}`, x.bezeichnung, `Einheiten: ${s.zeilen.length}, davon leer: ${s.zeilen.length - vermietet.length}`,
          `Soll-Nettokaltmiete Monat: ${euro(summe(vermietet.map((y) => y.sollMiete!)))}`, "",
          ...s.zeilen.map((y) => `${y.bezeichnung} | ${y.flaeche ? y.flaeche.toFixed(1).replace(".", ",") + " m²" : "-"} | ${y.leer ? "LEER" : y.mieter} | ${y.sollMiete ? euro(y.sollMiete) : "-"}`),
        ],
      });
    }
    // Mietverträge der laufenden Gewerbemietverhältnisse
    for (const e of x.einheiten.filter((y) => y.art === "GEWERBE")) {
      const v = e.vertraege.find((y) => y.ende === null);
      if (!v) continue;
      const datum = monatsende(monatsNummer(v.beginn) - 2).slice(0, 8) + "15";
      doc({
        titel: `Gewerbemietvertrag ${e.bezeichnung} ${x.bezeichnung}`, kategorie: "Mietvertrag", jahr: null, dokumentDatum: datum,
        dateiname: `Mietvertrag_${dateiTeil(e.bezeichnung)}_${kurz}.pdf`, haus: x.schluessel, vertrag: v.schluessel,
        zeilen: [
          "GEWERBEMIETVERTRAG", `Vermieter: ${g.name}`, `Mieter: ${d.mieter[v.mieter].name}`, `Mietsache: ${e.bezeichnung}, ${e.lage}, ${e.flaeche.toFixed(0)} m², ${x.bezeichnung}`,
          `Mietbeginn: ${datumDe(v.beginn)}`, `Nettokaltmiete monatlich: ${euro(sollAm(v, v.beginn))}`, "Wertsicherung: Indexierung nach VPI, Schwelle 5 %", "Mietsicherheit: drei Monatsmieten",
        ],
      });
    }
  }

  // Kredite
  for (const k of d.kredite) {
    const z = zufall(`cr-dok-k-${k.schluessel}`);
    const g = gesellschaftVon.get(k.gesellschaft)!;
    const kurz = dateiTeil(k.kreditnummer);
    const hs = k.haeuser.map((x) => hausVon.get(x.haus)!.bezeichnung);
    const dv = monatsende(monatsNummer(k.auszahlungsdatum) - 2).slice(0, 8) + zwei(z.ganz(5, 25));
    doc({
      titel: `Darlehensvertrag ${k.kreditnummer}`, kategorie: "Darlehensvertrag", jahr: null, dokumentDatum: dv, dateiname: `Darlehensvertrag_${kurz}.pdf`, kredit: k.schluessel, gesellschaft: k.gesellschaft,
      zeilen: [
        "DARLEHENSVERTRAG", `Darlehensgeber: ${k.bank}, Ansprechpartner ${k.ansprechpartner} (Demo)`, `Darlehensnehmer: ${g.name}`, `Datum: ${datumDe(dv)}`, "",
        `Darlehensbetrag: ${euro(k.ursprungsbetrag)}`, `Auszahlung: ${datumDe(k.auszahlungsdatum)}`,
        k.zinsArt === "FEST" ? `Sollzins: ${prozentDe(k.sollzins!, 3)} p. a. fest bis ${datumDe(k.zinsbindungBis!)}` : `Sollzins: 3M-EURIBOR (mindestens 0 %) zuzüglich ${prozentDe(k.marge!, 2)} Marge, Anpassung vierteljährlich`,
        `Tilgung: ${prozentDe(k.anfaenglicheTilgung)} anfänglich, Rate monatlich ${euro(k.ratenbetrag)}`, `Laufzeit bis: ${datumDe(k.laufzeitBis)}`,
        `Sicherheiten: Grundschulden auf ${hs.join("; ")}`, "", "Finanzkennzahlen (Covenants):",
        ...(k.covenants.length > 0 ? k.covenants.map((c) => `- ${c.beschreibung}`) : ["- keine"]),
      ],
    });
    nachweis("darlehensvertrag", { kredit: k.schluessel }, dv);
    const sv = monatsende(monatsNummer(k.auszahlungsdatum) - 1).slice(0, 8) + zwei(z.ganz(2, 20));
    doc({
      titel: `Grundschuldbestellung ${k.kreditnummer}`, kategorie: "Grundschuldbestellung", jahr: null, dokumentDatum: sv, dateiname: `Grundschuld_${kurz}.pdf`, kredit: k.schluessel, gesellschaft: k.gesellschaft,
      zeilen: [
        "GRUNDSCHULDBESTELLUNGSURKUNDE", z.waehle(NOTARE), `Gläubigerin: ${k.bank}`, `Eigentümerin: ${g.name}`,
        `Grundschuld: ${euro(rundeAuf(k.ursprungsbetrag.times("1.1"), 1000))} nebst 15 % Zinsen`, ...hs.map((x) => `Belastetes Objekt: ${x}`),
      ],
    });
    nachweis("sicherheiten", { kredit: k.schluessel }, sv);
    if (k.tilgungsplan) {
      const p = k.tilgungsplan;
      doc({
        titel: `Tilgungsplan ${k.kreditnummer}`, kategorie: "Tilgungsplan", jahr: null, dokumentDatum: dv, dateiname: `Tilgungsplan_${kurz}.pdf`, kredit: k.schluessel, gesellschaft: k.gesellschaft,
        zeilen: [
          "TILGUNGSPLAN", `${k.bank}, Darlehen ${k.kreditnummer}`, `Betrag ${euro(k.ursprungsbetrag)}, Sollzins ${prozentDe(k.sollzins!, 3)}, Rate ${euro(k.ratenbetrag)}`, "",
          "Fällig | Zins | Tilgung | Restschuld",
          ...p.filter((_, i) => i < 12 || i % 12 === 11).map((r) => `${datumDe(r.faelligAm)} | ${euro(r.zins)} | ${euro(r.tilgung)} | ${euro(r.restschuld)}`),
        ],
      });
    }
    for (const s of k.salden.filter((x) => x.stichtag >= "2024-12-31")) {
      const datum = `${jahrVon(s.stichtag) + 1}-01-${zwei(z.ganz(8, 28))}`;
      doc({
        titel: `Saldenbestätigung ${k.kreditnummer} zum ${datumDe(s.stichtag)}`, kategorie: "Saldenbestätigung", jahr: jahrVon(s.stichtag), dokumentDatum: datum,
        dateiname: `Saldenbestaetigung_${kurz}_${s.stichtag.slice(0, 4)}.pdf`, kredit: k.schluessel, gesellschaft: k.gesellschaft,
        zeilen: ["SALDENBESTÄTIGUNG", k.bank, `Darlehensnehmer: ${g.name}`, `Darlehen ${k.kreditnummer}`, `Saldo zum ${datumDe(s.stichtag)}: ${euro(s.betrag)} (Soll)`],
      });
    }
    // im laufenden Jahr ausgezahlt: erste Saldenbestätigung folgt zum Jahresende
    if (k.auszahlungsdatum > "2025-12-31") {
      nachweis("saldenbestaetigung", { kredit: k.schluessel }, null, { vorhanden: false, nichtErforderlich: true, notiz: `Darlehen ${datumDe(k.auszahlungsdatum)} ausgezahlt, erste Saldenbestätigung zum 31.12.${k.auszahlungsdatum.slice(0, 4)} (Demo).` });
    }
  }
  return { dokumente, nachweise };
}
