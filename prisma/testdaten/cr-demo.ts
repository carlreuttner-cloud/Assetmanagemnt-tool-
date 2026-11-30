/**
 * Demo-Mandant „CR Demo Immobilien GmbH“: frei erfundener, größerer Datensatz (ca. 1.200 Einheiten)
 * zum Ausprobieren von Listen, Filtern und Kennzahlen bei realistischem Umfang.
 *
 * Reproduzierbar: fester Zufalls-Startwert, gleicher Code = gleiche Daten. Gespeichert werden nur
 * Ausgangsdaten (Grundregel 1): Marktwert (Verkehrswert mit Stichtag und Quelle), Kaufpreis, Einheiten,
 * Mietverträge, Kreditverträge mit belegten Salden, Beteiligungen. Kennzahlen rechnet die App.
 *
 * Aufbau:
 * - Portfolio 1: 7 Gesellschaften mit 1 bis 4 großen Häusern (Marktwert 5 bis 12 Mio. €). Eine
 *   Gesellschaft hat einen Kreditvertrag über 3 Häuser, einige Häuser haben 2 Kreditverträge.
 * - Portfolio 2: 38 Gesellschaften (27 × 1 Haus, 8 × 2, 3 × 3), kleine Häuser (2 bis 5 Mio. €,
 *   zwei Ausreißer um 8 Mio. €), 1 Kredit je Haus, einige Häuser mit 2.
 * - 1.200 Einheiten: 36 Gewerbe (3 %), 240 Stellplätze (20 %, je 12,5 bis 18 m²), 924 Wohnungen.
 * - Beteiligungen je Gesellschaft summieren sich auf 100 % (Schritte von 2,5 %).
 */
import { aufCent, dezimal, type Decimal } from "../../src/lib/geld";
import { monatsende, testIban, zufall, type Zufall } from "./hilfen";

export const CR_STICHTAG_MARKTWERT = "2025-12-31";
export const CR_STICHTAG_RUECKSTAND = "2026-11-30";
/** Heute in den Demo-Daten (Mietbeginn, Leerstand) */
const HEUTE = "2026-11-30";

export const CR_ZIEL = { einheiten: 1200, gewerbe: 36, stellplaetze: 240 } as const;

export type CrInvestorArt = "PERSON" | "STIFTUNG" | "UNTERNEHMEN";

export interface CrPortfolio {
  schluessel: "P1" | "P2";
  name: string;
  beschreibung: string;
}

export interface CrGesellschaft {
  schluessel: string;
  portfolio: "P1" | "P2";
  name: string;
  rechtsform: string;
  registernummer: string;
}

export interface CrVertrag {
  /** Index in `mieter` */
  mieter: number;
  beginn: string;
  ende: string | null;
  sollMiete: Decimal;
  istMiete: Decimal;
  letzteMieterhoehung: string | null;
  rueckstand: Decimal;
  rueckstandStichtag: string | null;
  notiz: string | null;
}

export interface CrEinheit {
  bezeichnung: string;
  art: "WOHNUNG" | "GEWERBE" | "STELLPLATZ";
  flaeche: Decimal;
  lage: string;
  /** erwartete Monats-Nettokaltmiete bei Neuvermietung, nur bei leeren Einheiten */
  erwarteteMiete: Decimal | null;
  vertraege: CrVertrag[];
}

export interface CrHaus {
  schluessel: string;
  gesellschaft: string;
  bezeichnung: string;
  strasse: string;
  plz: string;
  ort: string;
  kaufpreis: Decimal;
  kaufdatum: string;
  marktwert: Decimal;
  marktwertQuelle: string;
  einheiten: CrEinheit[];
}

export interface CrKredit {
  schluessel: string;
  gesellschaft: string;
  bezeichnung: string;
  bank: string;
  kreditnummer: string;
  iban: string;
  ursprungsbetrag: Decimal;
  auszahlungsdatum: string;
  zinsArt: "FEST" | "VARIABEL";
  sollzins: Decimal | null;
  referenzzins: string | null;
  marge: Decimal | null;
  zinsbindungBis: string;
  laufzeitBis: string;
  tilgungsart: "ANNUITAET" | "RATENTILGUNG";
  anfaenglicheTilgung: Decimal;
  ratenbetrag: Decimal;
  haeuser: Array<{ haus: string; anteilProzent: Decimal }>;
  /** belegte Salden laut Saldenbestätigung der Bank */
  salden: Array<{ stichtag: string; betrag: Decimal; quelleText: string }>;
}

export interface CrInvestor {
  schluessel: string;
  name: string;
  art: CrInvestorArt;
  ort: string;
}

export interface CrBeteiligung {
  gesellschaft: string;
  investor: string;
  prozent: Decimal;
}

export interface CrHausverwaltung {
  name: string;
  ansprechpartner: string;
  haeuser: Array<{ haus: string; von: string }>;
}

export interface CrDemo {
  portfolios: CrPortfolio[];
  gesellschaften: CrGesellschaft[];
  haeuser: CrHaus[];
  mieter: Array<{ name: string; istFirma: boolean }>;
  kredite: CrKredit[];
  investoren: CrInvestor[];
  beteiligungen: CrBeteiligung[];
  hausverwaltungen: CrHausverwaltung[];
}

// ---------------------------------------------------------------------------
// Stammdaten-Listen (frei erfunden)
// ---------------------------------------------------------------------------

/** Mietniveau Wohnen in Cent je m² und Monat (Neuvermietung), Stellplatzmiete in €/Monat */
interface Ort {
  ort: string;
  plz: string[];
  stellplatz: [number, number];
}
const ORTE_GROSS: Ort[] = [
  { ort: "Berlin", plz: ["10243", "10437", "10827", "12047", "13187"], stellplatz: [90, 150] },
  { ort: "Hamburg", plz: ["20249", "22083", "22301", "22765"], stellplatz: [90, 140] },
  { ort: "München", plz: ["80469", "80797", "81369", "81667"], stellplatz: [120, 180] },
  { ort: "Frankfurt am Main", plz: ["60316", "60389", "60487", "60596"], stellplatz: [100, 160] },
  { ort: "Köln", plz: ["50672", "50733", "50823", "50937"], stellplatz: [80, 130] },
  { ort: "Düsseldorf", plz: ["40210", "40477", "40545"], stellplatz: [80, 130] },
  { ort: "Stuttgart", plz: ["70178", "70190", "70372"], stellplatz: [90, 140] },
  { ort: "Leipzig", plz: ["04105", "04155", "04275", "04317"], stellplatz: [50, 90] },
];
const ORTE_KLEIN: Ort[] = [
  { ort: "Hannover", plz: ["30159", "30161", "30173"], stellplatz: [55, 90] },
  { ort: "Nürnberg", plz: ["90402", "90408", "90461"], stellplatz: [60, 95] },
  { ort: "Dresden", plz: ["01067", "01099", "01307"], stellplatz: [45, 80] },
  { ort: "Bremen", plz: ["28195", "28203", "28209"], stellplatz: [50, 85] },
  { ort: "Bonn", plz: ["53111", "53113", "53175"], stellplatz: [60, 95] },
  { ort: "Münster", plz: ["48143", "48145", "48151"], stellplatz: [55, 90] },
  { ort: "Karlsruhe", plz: ["76131", "76133", "76137"], stellplatz: [60, 95] },
  { ort: "Mannheim", plz: ["68159", "68165", "68167"], stellplatz: [55, 90] },
  { ort: "Augsburg", plz: ["86150", "86152", "86159"], stellplatz: [60, 95] },
  { ort: "Freiburg im Breisgau", plz: ["79098", "79102", "79104"], stellplatz: [70, 110] },
  { ort: "Potsdam", plz: ["14467", "14469", "14482"], stellplatz: [60, 95] },
  { ort: "Kiel", plz: ["24103", "24105", "24114"], stellplatz: [45, 80] },
  { ort: "Erfurt", plz: ["99084", "99085", "99096"], stellplatz: [40, 70] },
  { ort: "Regensburg", plz: ["93047", "93049", "93053"], stellplatz: [60, 95] },
  { ort: "Wiesbaden", plz: ["65183", "65185", "65193"], stellplatz: [70, 110] },
  { ort: "Mainz", plz: ["55116", "55118", "55122"], stellplatz: [65, 100] },
  { ort: "Braunschweig", plz: ["38100", "38102", "38106"], stellplatz: [45, 80] },
  { ort: "Darmstadt", plz: ["64283", "64285", "64289"], stellplatz: [60, 95] },
];
const STRASSEN = [
  "Goethestraße", "Schillerstraße", "Lindenallee", "Ahornweg", "Bahnhofstraße", "Kastanienallee", "Am Stadtpark",
  "Parkstraße", "Mozartstraße", "Uhlandstraße", "Gartenstraße", "Rosenstraße", "Bergstraße", "Wilhelmstraße",
  "Friedrichstraße", "Luisenstraße", "Am Mühlbach", "Kirchplatz", "Eichendorffweg", "Hölderlinstraße", "Marktstraße",
  "Lessingstraße", "Herderstraße", "Am Wasserturm", "Fontanestraße", "Brahmsweg", "Beethovenstraße", "Theodor-Heuss-Ring",
  "Kantstraße", "Humboldtstraße", "Moltkestraße", "Weidenweg", "Am Schlossgarten", "Sophienstraße", "Kaiserstraße",
  "Hansaring", "Ulmenstraße", "Birkenhof", "Am Rosengarten", "Feldstraße",
];
const GESELLSCHAFT_NAMEN_P1 = ["Lindenpark", "Hafenquartier", "Isarhöfe", "Mainterrassen", "Rheinauhof", "Elbblick", "Neckarbogen"];
const GESELLSCHAFT_NAMEN_P2 = [
  "Ahornhof", "Birkenweg", "Kastanienhof", "Ulmenhain", "Eichenhaus", "Weidenhof", "Lärchenhof", "Buchenhain",
  "Fliederhof", "Rosenhaus", "Tulpenhof", "Mohnfeld", "Lavendelhof", "Kornblumenhof", "Sonnenhof", "Mondhaus",
  "Sternhof", "Wiesenhaus", "Bachhaus", "Mühlenhof", "Brunnenhof", "Gartenhaus", "Parkhaus", "Schlosshof",
  "Turmhaus", "Torhaus", "Brückenhof", "Hafenhaus", "Uferhof", "Hügelhaus", "Talblick", "Waldhof",
  "Feldhaus", "Auenhof", "Seeblick", "Lindenhaus", "Kirchhof", "Marktplatz",
];
const VORNAMEN = [
  "Anna", "Lukas", "Marie", "Jonas", "Sophie", "Felix", "Laura", "Paul", "Lea", "Tim", "Hannah", "Leon", "Julia", "Ben",
  "Emma", "Elias", "Mia", "Noah", "Lena", "Finn", "Clara", "Moritz", "Sarah", "David", "Katharina", "Tobias", "Nina",
  "Simon", "Johanna", "Matthias", "Petra", "Thomas", "Sabine", "Michael", "Ayşe", "Mehmet", "Olga", "Piotr", "Giulia",
  "Marco", "Fatima", "Ali", "Jana", "Henrik", "Ida", "Karl", "Ursula", "Klaus", "Monika", "Jürgen", "Gisela", "Horst",
  "Renate", "Dieter", "Helga", "Stefan", "Andrea", "Christian", "Daniela", "Florian", "Martina", "Alexander", "Nadine",
  "Sebastian", "Kerstin", "Markus", "Yvonne", "Oliver", "Melanie", "Patrick", "Svenja", "Can", "Elif", "Luca", "Amelie",
];
const NACHNAMEN = [
  "Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Meyer", "Wagner", "Becker", "Schulz", "Hoffmann", "Koch",
  "Bauer", "Richter", "Klein", "Wolf", "Schröder", "Neumann", "Schwarz", "Zimmermann", "Braun", "Krüger", "Hartmann",
  "Lange", "Schmitt", "Werner", "Krause", "Lehmann", "Yılmaz", "Kowalski", "Rossi", "Nowak", "Petrov", "Haddad",
  "Brandt", "Vogel", "Seidel", "Engel", "Frank", "Albrecht", "Kuhn", "Pohl", "Graf", "Busch", "Horn", "Sommer",
  "Winter", "Jung", "Roth", "Beck", "Lorenz", "Baumann", "Franke", "Ludwig", "Böhm", "Kaiser", "Fuchs", "Peters",
  "Scholz", "Möller", "Jansen", "Arslan", "Demir", "Schäfer", "Dietrich", "Kraus", "Schuster", "Ernst", "Otto",
];
const GEWERBE_ARTEN = [
  "Bäckerei", "Apotheke am", "Physiotherapie", "Zahnarztpraxis Dr.", "Steuerkanzlei", "Café", "Blumenladen", "Optik",
  "Friseursalon", "Feinkost", "Hausarztpraxis Dr.", "Kita Kleine Strolche", "Weinhandlung", "Fahrradladen", "Reisebüro",
  "Versicherungsbüro", "Bio-Markt", "Eisdiele", "Yogastudio", "Schuhmacherei",
];
const RECHTSFORM_FIRMA = ["GmbH", "e. K.", "GbR", "UG (haftungsbeschränkt)", ""];
const BANKEN = [
  { name: "Hypothekenbank Nordwest AG", kuerzel: "HNW", blz: "99990110" },
  { name: "Sparkasse Rhein-Ruhr", kuerzel: "SRR", blz: "99990120" },
  { name: "Volksbank Mittelland eG", kuerzel: "VBM", blz: "99990130" },
  { name: "Landesbank Süd", kuerzel: "LBS", blz: "99990140" },
  { name: "Pfandbriefbank Ost AG", kuerzel: "PBO", blz: "99990150" },
  { name: "Genossenschaftsbank Hanse eG", kuerzel: "GBH", blz: "99990160" },
];

/** Investoren (frei erfunden). Hauptinvestoren stehen fest, der Rest ist ein gemischter Pool. */
const CR_GMBH: CrInvestor = { schluessel: "I-CR", name: "CR GmbH", art: "UNTERNEHMEN", ort: "Hamburg" };
const GROSSINVESTOR_P1: CrInvestor = { schluessel: "I-NORDLICHT", name: "Nordlicht Immobilien Invest GmbH", art: "UNTERNEHMEN", ort: "Hamburg" };
const HAUPTINVESTOR_P2: CrInvestor = { schluessel: "I-ALBERS", name: "Albers Vermögensverwaltung GmbH", art: "UNTERNEHMEN", ort: "Düsseldorf" };
const POOL: Array<Omit<CrInvestor, "schluessel">> = [
  { name: "Dr. Clara Hoffmann", art: "PERSON", ort: "München" },
  { name: "Martin Elbers", art: "PERSON", ort: "Hamburg" },
  { name: "Sabine Krüger", art: "PERSON", ort: "Köln" },
  { name: "Thomas Brenner", art: "PERSON", ort: "Stuttgart" },
  { name: "Prof. Dr. Andreas Wolff", art: "PERSON", ort: "Heidelberg" },
  { name: "Katharina Seidel", art: "PERSON", ort: "Dresden" },
  { name: "Michael Graf", art: "PERSON", ort: "Frankfurt am Main" },
  { name: "Ursula Neumann", art: "PERSON", ort: "Bremen" },
  { name: "Florian Albrecht", art: "PERSON", ort: "Berlin" },
  { name: "Dr. Mehmet Arslan", art: "PERSON", ort: "Düsseldorf" },
  { name: "Petra Lorenz", art: "PERSON", ort: "Leipzig" },
  { name: "Christian Baumann", art: "PERSON", ort: "Nürnberg" },
  { name: "Johanna Kaiser", art: "PERSON", ort: "Münster" },
  { name: "Klaus Dietrich", art: "PERSON", ort: "Hannover" },
  { name: "Elif Demir", art: "PERSON", ort: "Mannheim" },
  { name: "Henrik Jansen", art: "PERSON", ort: "Kiel" },
  { name: "Dr. Monika Roth", art: "PERSON", ort: "Freiburg im Breisgau" },
  { name: "Stefan Peters", art: "PERSON", ort: "Bonn" },
  { name: "Andrea und Jürgen Sommer", art: "PERSON", ort: "Wiesbaden" },
  { name: "Lea Fuchs", art: "PERSON", ort: "Augsburg" },
  { name: "Clara-Hoffmann-Stiftung", art: "STIFTUNG", ort: "München" },
  { name: "Stiftung Lebensraum Elbe", art: "STIFTUNG", ort: "Hamburg" },
  { name: "Bürgerstiftung Mainfranken", art: "STIFTUNG", ort: "Würzburg" },
  { name: "Familienstiftung Brenner", art: "STIFTUNG", ort: "Stuttgart" },
  { name: "Stiftung Wohnen im Alter", art: "STIFTUNG", ort: "Köln" },
  { name: "Kessler Family Office GmbH", art: "UNTERNEHMEN", ort: "Frankfurt am Main" },
  { name: "Weidner Holding GmbH", art: "UNTERNEHMEN", ort: "München" },
  { name: "Hanse Capital Partners GmbH", art: "UNTERNEHMEN", ort: "Hamburg" },
  { name: "Rheinische Beteiligungen GmbH", art: "UNTERNEHMEN", ort: "Köln" },
  { name: "Südwest Real Estate GmbH", art: "UNTERNEHMEN", ort: "Stuttgart" },
  { name: "Brandt & Söhne Vermögens-GmbH", art: "UNTERNEHMEN", ort: "Bremen" },
  { name: "Isar Invest GmbH", art: "UNTERNEHMEN", ort: "München" },
  { name: "Elbe Wohnwert GmbH", art: "UNTERNEHMEN", ort: "Dresden" },
];

const HAUSVERWALTUNGEN = [
  { name: "Hausverwaltung Nordhaus GmbH", ansprechpartner: "Birgit Nordhaus" },
  { name: "Immobilienservice Rhein-Main GmbH", ansprechpartner: "Jan Keller" },
  { name: "Süd Hausverwaltung KG", ansprechpartner: "Rita Obermaier" },
  { name: "Ost-Immobilienbetreuung GmbH", ansprechpartner: "Sven Lindner" },
];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------

const zwei = (n: number) => String(n).padStart(2, "0");
const datum = (jahr: number, monat: number, tag = 1) => `${jahr}-${zwei(monat)}-${zwei(tag)}`;
const zufallsDatum = (z: Zufall, vonJahr: number, bisJahr: number, tag = 1) => datum(z.ganz(vonJahr, bisJahr), z.ganz(1, 12), tag);
const plusJahreGenau = (d: string, jahre: number) => `${Number(d.slice(0, 4)) + jahre}${d.slice(4)}`;
/** Rundet auf ein Vielfaches von `schritt` (z. B. 10.000 €) */
const rundeAuf = (d: Decimal, schritt: number) => d.dividedBy(schritt).toDecimalPlaces(0).times(schritt);
const monatsNr = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

/** Verteilt `summe` ganzzahlig nach Gewichten (Verfahren der größten Reste). */
export function verteile(summe: number, gewichte: number[]): number[] {
  const gesamt = gewichte.reduce((s, g) => s + g, 0);
  const roh = gewichte.map((g) => (gesamt === 0 ? 0 : (summe * g) / gesamt));
  const ganz = roh.map(Math.floor);
  let rest = summe - ganz.reduce((s, x) => s + x, 0);
  const nachRest = roh.map((r, i) => ({ i, r: r - Math.floor(r) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of nachRest) {
    if (rest <= 0) break;
    if (gewichte[i] === 0) continue;
    ganz[i]++;
    rest--;
  }
  return ganz;
}

/** Zufällige Aufteilung von `summe` (in Schritten von `schritt`) auf `anzahl` Teile, jeder mindestens `schritt`. */
function teile(z: Zufall, summe: Decimal, anzahl: number, schritt: Decimal): Decimal[] {
  const einheiten = summe.dividedBy(schritt).toNumber();
  const gewichte = Array.from({ length: anzahl }, () => z.ganz(1, 6));
  const verteilt = verteile(einheiten - anzahl, gewichte).map((x) => x + 1);
  return verteilt.sort((a, b) => b - a).map((x) => schritt.times(x));
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

export function erzeugeCrDemo(): CrDemo {
  const z = zufall("cr-demo-immobilien-2026");

  const portfolios: CrPortfolio[] = [
    { schluessel: "P1", name: "CR Portfolio 1", beschreibung: "Große Wohn- und Geschäftshäuser in A-Städten (Demo)" },
    { schluessel: "P2", name: "CR Portfolio 2", beschreibung: "Kleinere Mehrfamilienhäuser in B-Städten (Demo)" },
  ];

  // --- Gesellschaften und Häuser je Gesellschaft ---------------------------------
  // P1: G01 hat 3 Häuser (gemeinsamer Kredit), Rest 1 bis 4 Häuser
  const haeuserP1 = [3, 4, 2, 1, 3, 2, 2];
  // P2: 27 × 1, 8 × 2, 3 × 3 (≈ 71 % / 21 % / 8 %), gemischt
  const haeuserP2 = z.mische([...Array(27).fill(1), ...Array(8).fill(2), ...Array(3).fill(3)] as number[]);

  const gesellschaften: CrGesellschaft[] = [];
  const hausAnzahl = new Map<string, number>();
  haeuserP1.forEach((n, i) => {
    const schluessel = `CR1-G${zwei(i + 1)}`;
    gesellschaften.push({
      schluessel, portfolio: "P1", name: `CR ${GESELLSCHAFT_NAMEN_P1[i]} GmbH & Co. KG`, rechtsform: "GmbH & Co. KG",
      registernummer: `HRA ${71000 + i * 37} (Demo)`,
    });
    hausAnzahl.set(schluessel, n);
  });
  haeuserP2.forEach((n, i) => {
    const schluessel = `CR2-G${zwei(i + 1)}`;
    const gmbh = z.chance(40);
    gesellschaften.push({
      schluessel, portfolio: "P2", name: `CR ${GESELLSCHAFT_NAMEN_P2[i]} ${gmbh ? "GmbH" : "GmbH & Co. KG"}`,
      rechtsform: gmbh ? "GmbH" : "GmbH & Co. KG", registernummer: `${gmbh ? "HRB" : "HRA"} ${82000 + i * 53} (Demo)`,
    });
    hausAnzahl.set(schluessel, n);
  });

  // --- Häuser: Marktwert, Kaufpreis, Lage ------------------------------------------
  interface HausRoh { schluessel: string; gesellschaft: string; portfolio: "P1" | "P2"; ort: Ort; marktwert: Decimal; faktor: Decimal }
  const roh: HausRoh[] = [];
  let nr = 0;
  for (const g of gesellschaften) {
    // Häuser einer Gesellschaft liegen meist in einer Stadt
    const ortListe = g.portfolio === "P1" ? ORTE_GROSS : ORTE_KLEIN;
    const ort = z.waehle(ortListe);
    for (let i = 0; i < hausAnzahl.get(g.schluessel)!; i++) {
      nr++;
      // Marktwert in 50.000-€-Schritten
      const schritte = g.portfolio === "P1" ? z.ganz(100, 240) : z.ganz(40, 100);
      roh.push({
        schluessel: `CR-H${String(nr).padStart(3, "0")}`, gesellschaft: g.schluessel, portfolio: g.portfolio,
        ort: i > 0 && z.chance(30) ? z.waehle(ortListe) : ort,
        marktwert: dezimal(schritte).times(50_000),
        // Kaufpreisfaktor (Marktwert ÷ Jahres-Soll-Nettokaltmiete) 22,0 bis 28,0
        faktor: dezimal(z.ganz(220, 280)).dividedBy(10),
      });
    }
  }
  // Ausreißer in Portfolio 2: zwei Häuser um 8 Mio. €
  const p2 = roh.filter((h) => h.portfolio === "P2");
  p2[5].marktwert = dezimal(7_850_000);
  p2[31].marktwert = dezimal(8_200_000);

  // --- Einheiten je Haus verteilen -------------------------------------------------
  const wohnenZiel = CR_ZIEL.einheiten - CR_ZIEL.gewerbe - CR_ZIEL.stellplaetze;
  const wert = (h: HausRoh) => h.marktwert.dividedBy(100_000).toNumber();
  // große Häuser in A-Städten: höherer Wert je m², daher weniger Wohnungen je Mio. €
  const wohnen = verteile(wohnenZiel, roh.map((h) => wert(h) * z.ganz(85, 115) * (h.portfolio === "P1" ? 8 : 12)));
  const gewerbe = verteile(CR_ZIEL.gewerbe, roh.map((h) => (h.portfolio === "P1" ? z.ganz(1, 3) : z.chance(25) ? 1 : 0)));
  const stellplaetze = verteile(CR_ZIEL.stellplaetze, roh.map((h) => (h.portfolio === "P1" || z.chance(65) ? wert(h) * z.ganz(80, 120) : 0)));

  const mieter: CrDemo["mieter"] = [];
  const neuerMieter = (name: string, istFirma: boolean) => mieter.push({ name, istFirma }) - 1;
  const personName = () => `${z.waehle(VORNAMEN)} ${z.waehle(NACHNAMEN)}`;
  const firmenName = (strasse: string) => {
    const art = z.waehle(GEWERBE_ARTEN);
    const name = art.endsWith(" am") ? `${art} ${strasse.replace(/^Am /, "")}` : `${art} ${z.waehle(NACHNAMEN)}`;
    const form = z.waehle(RECHTSFORM_FIRMA);
    return form ? `${name} ${form}` : name;
  };
  const strassenBelegt = new Set<string>();

  const haeuser: CrHaus[] = roh.map((h, n) => {
    let strasse = "";
    do strasse = `${z.waehle(STRASSEN)} ${z.ganz(1, 120)}${z.chance(10) ? z.waehle(["a", "b"]) : ""}`;
    while (strassenBelegt.has(`${h.ort.ort}|${strasse}`));
    strassenBelegt.add(`${h.ort.ort}|${strasse}`);
    const kaufdatum = zufallsDatum(z, 2012, 2024, z.waehle([1, 15]));
    // ältere Käufe mit größerem Wertzuwachs: Kaufpreis 72 bis 96 % des heutigen Marktwerts
    const jahreSeitKauf = 2025 - Number(kaufdatum.slice(0, 4));
    const kaufpreis = rundeAuf(h.marktwert.times(dezimal(96 - jahreSeitKauf * 2 + z.ganz(-2, 2))).dividedBy(100), 10_000);

    // Flächen
    const einheitenRoh: Array<Omit<CrEinheit, "vertraege" | "erwarteteMiete">> = [];
    for (let i = 0; i < gewerbe[n]; i++) {
      einheitenRoh.push({
        bezeichnung: `GE ${zwei(i + 1)}`, art: "GEWERBE",
        flaeche: dezimal(h.portfolio === "P1" ? z.ganz(90, 420) : z.ganz(60, 180)), lage: i === 0 ? "EG" : `EG ${i % 2 ? "rechts" : "links"}`,
      });
    }
    const proEtage = h.portfolio === "P1" ? z.ganz(3, 6) : z.ganz(2, 3);
    for (let i = 0; i < wohnen[n]; i++) {
      const etage = Math.floor((i + (gewerbe[n] > 0 ? proEtage : 0)) / proEtage);
      einheitenRoh.push({
        bezeichnung: `WE ${zwei(i + 1)}`, art: "WOHNUNG",
        // 42 bis 125 m², halbe m²
        flaeche: dezimal(z.ganz(84, 250)).dividedBy(2),
        lage: `${etage === 0 ? "EG" : `${etage}. OG`} ${["links", "rechts", "Mitte", "Mitte links", "Mitte rechts", "hinten"][i % proEtage]}`,
      });
    }
    const tiefgarage = h.portfolio === "P1" || z.chance(50);
    for (let i = 0; i < stellplaetze[n]; i++) {
      const garage = !tiefgarage && z.chance(30);
      einheitenRoh.push({
        bezeichnung: `${tiefgarage ? "TG" : "SP"} ${zwei(i + 1)}`, art: "STELLPLATZ",
        flaeche: dezimal(garage ? "18" : "12.5"), lage: tiefgarage ? "Tiefgarage" : garage ? "Garage Hof" : "Außenstellplatz",
      });
    }

    // Mietniveau aus Marktwert und Kaufpreisfaktor: Jahres-Soll = Marktwert ÷ Faktor
    const stellplatzMiete = () => dezimal(z.ganz(h.ort.stellplatz[0], h.ort.stellplatz[1])).toDecimalPlaces(0);
    const sp = einheitenRoh.filter((e) => e.art === "STELLPLATZ").map(() => stellplatzMiete());
    const flaecheGewichtet = einheitenRoh.reduce((s, e) => (e.art === "WOHNUNG" ? s.plus(e.flaeche) : e.art === "GEWERBE" ? s.plus(e.flaeche.times("1.15")) : s), dezimal(0));
    const jahresSoll = h.marktwert.dividedBy(h.faktor);
    const spSumme = sp.reduce((s, x) => s.plus(x), dezimal(0));
    const proM2 = flaecheGewichtet.isZero() ? dezimal(0) : jahresSoll.dividedBy(12).minus(spSumme).dividedBy(flaecheGewichtet);

    let spIndex = 0;
    const wohnungsMieter: number[] = [];
    const einheiten: CrEinheit[] = einheitenRoh.map((e) => {
      const marktmiete =
        e.art === "STELLPLATZ" ? sp[spIndex++] : aufCent(e.flaeche.times(proM2).times(e.art === "GEWERBE" ? "1.15" : 1));
      const leerChance = e.art === "WOHNUNG" ? 4 : e.art === "GEWERBE" ? 8 : 7;
      const leer = z.chance(leerChance);
      const vertraege: CrVertrag[] = [];
      const fruehesterBeginn = Math.max(2004, Number(kaufdatum.slice(0, 4)) - 12);
      const vertrag = (beginn: string, ende: string | null): CrVertrag => {
        // ältere Verträge liegen unter der heutigen Marktmiete (ca. 0,8 % je Jahr, höchstens 15 %)
        const jahre = 2026 - Number(beginn.slice(0, 4));
        const abschlag = e.art === "STELLPLATZ" ? 0 : Math.min(15, Math.round(jahre * 0.8));
        const soll = e.art === "STELLPLATZ" ? marktmiete : aufCent(marktmiete.times(100 - abschlag + z.ganz(-4, 4)).dividedBy(100));
        const minderung = ende === null && e.art !== "STELLPLATZ" && z.chance(3);
        const rueckstand = ende === null && z.chance(3) ? soll.times(z.ganz(1, 3)) : dezimal(0);
        const erhoehung = ende === null && e.art === "WOHNUNG" && Number(beginn.slice(0, 4)) < 2023 && z.chance(60) ? zufallsDatum(z, 2023, 2026) : null;
        return {
          mieter: -1, beginn, ende, sollMiete: soll,
          istMiete: minderung ? aufCent(soll.times(90).dividedBy(100)) : soll,
          letzteMieterhoehung: erhoehung && erhoehung > beginn && erhoehung <= HEUTE ? erhoehung : null,
          rueckstand, rueckstandStichtag: rueckstand.isZero() ? null : CR_STICHTAG_RUECKSTAND,
          notiz: minderung ? "Mietminderung 10 % (Feuchtigkeitsschaden, Demo)" : null,
        };
      };
      const neuer = () => (e.art === "GEWERBE" ? neuerMieter(firmenName(strasse), true) : neuerMieter(personName(), false));
      if (leer) {
        // meist mit Vormieter (Auszug 2025/2026), sonst seit Längerem leer
        if (z.chance(70)) {
          const ende = zufallsDatum(z, 2025, 2026, 28);
          const v = vertrag(zufallsDatum(z, fruehesterBeginn, 2022), ende < HEUTE ? ende : "2026-09-30");
          v.mieter = neuer();
          vertraege.push(v);
        }
      } else {
        let beginn = zufallsDatum(z, fruehesterBeginn, 2026);
        if (beginn > "2026-11-01") beginn = "2026-11-01";
        // Vormieter bei einem Teil der Einheiten
        if (z.chance(8) && beginn > "2008-01-01") {
          const ende = monatsende(monatsNr(beginn) - 1);
          const v = vertrag(zufallsDatum(z, 2000, Math.max(2000, Number(beginn.slice(0, 4)) - 3)), ende);
          v.mieter = neuer();
          vertraege.push(v);
        }
        const v = vertrag(beginn, null);
        // Stellplätze oft an Mieter einer Wohnung im selben Haus
        v.mieter = e.art === "STELLPLATZ" && wohnungsMieter.length > 0 && z.chance(55) ? z.waehle(wohnungsMieter) : neuer();
        if (e.art === "WOHNUNG") wohnungsMieter.push(v.mieter);
        vertraege.push(v);
      }
      return { ...e, erwarteteMiete: leer ? marktmiete : null, vertraege };
    });

    return {
      schluessel: h.schluessel, gesellschaft: h.gesellschaft, bezeichnung: `${strasse}, ${h.ort.ort}`, strasse,
      plz: z.waehle(h.ort.plz), ort: h.ort.ort, kaufpreis, kaufdatum, marktwert: h.marktwert,
      marktwertQuelle: z.chance(70) ? "Gutachten" : "Bankbewertung", einheiten,
    };
  });

  // --- Kredite ---------------------------------------------------------------------
  const kredite: CrKredit[] = [];
  const kontoNr = new Map<string, number>();
  const neuerKredit = (k: {
    gesellschaft: string; bezeichnung: string; haeuser: Array<{ haus: string; anteilProzent: Decimal }>;
    betrag: Decimal; auszahlung: string; bank?: (typeof BANKEN)[number];
  }) => {
    const bank = k.bank ?? z.waehle(BANKEN);
    const lfd = (kontoNr.get(bank.kuerzel) ?? 0) + 1;
    kontoNr.set(bank.kuerzel, lfd);
    const jahr = Number(k.auszahlung.slice(0, 4));
    const variabel = jahr >= 2018 && z.chance(15);
    // Festzins nach Abschlussjahr (Näherung an das damalige Zinsniveau)
    const zinsBp = jahr <= 2015 ? z.ganz(170, 260) : jahr <= 2021 ? z.ganz(85, 175) : jahr === 2022 ? z.ganz(280, 360) : z.ganz(340, 430);
    const sollzins = variabel ? null : dezimal(zinsBp).dividedBy(100);
    const marge = variabel ? dezimal(z.ganz(135, 195)).dividedBy(100) : null;
    const tilgung = dezimal(z.waehle([150, 175, 200, 225, 250, 300])).dividedBy(100);
    // Zinsbindung 5, 10 oder 15 Jahre; abgelaufene Bindungen gäbe es ohne Prolongation nicht, daher mindestens bis Ende 2026
    let bindung = variabel ? 5 : z.waehle([10, 10, 10, 15, 5]);
    while (plusJahreGenau(k.auszahlung, bindung) < "2026-12-01") bindung += 5;
    const zinsbindungBis = plusJahreGenau(k.auszahlung, bindung);
    // Annuität: Rate = Betrag × (Zins + Tilgung) / 12; variabel: Ratentilgung mit festem Tilgungsbetrag
    const ratenbetrag = variabel
      ? aufCent(k.betrag.times(tilgung).dividedBy(1200))
      : aufCent(k.betrag.times(sollzins!.plus(tilgung)).dividedBy(1200));
    // Saldenbestätigungen der Bank zum 31.12. (simuliert aus dem Zahlungsplan)
    const salden: CrKredit["salden"] = [];
    let rest = k.betrag;
    const start = monatsNr(k.auszahlung) + 1;
    for (let m = start; m <= monatsNr("2025-12-01"); m++) {
      if (variabel) rest = rest.minus(ratenbetrag);
      else rest = rest.minus(ratenbetrag.minus(aufCent(rest.times(sollzins!).dividedBy(1200))));
      if (m % 12 === 11 && m >= monatsNr("2023-12-01")) {
        const stichtag = `${Math.floor(m / 12)}-12-31`;
        salden.push({ stichtag, betrag: aufCent(rest), quelleText: `Saldenbestätigung ${bank.name} zum ${stichtag.slice(8, 10)}.12.${stichtag.slice(0, 4)} (Demo)` });
      }
    }
    kredite.push({
      schluessel: `CR-K${String(kredite.length + 1).padStart(3, "0")}`, gesellschaft: k.gesellschaft, bezeichnung: k.bezeichnung,
      bank: bank.name, kreditnummer: `${bank.kuerzel}-${jahr}-${String(1000 + lfd * 7).padStart(5, "0")}`,
      iban: testIban(bank.blz, `${jahr}${String(lfd).padStart(5, "0")}`),
      ursprungsbetrag: k.betrag, auszahlungsdatum: k.auszahlung, zinsArt: variabel ? "VARIABEL" : "FEST", sollzins,
      referenzzins: variabel ? "3M-EURIBOR" : null, marge, zinsbindungBis, laufzeitBis: zinsbindungBis,
      tilgungsart: variabel ? "RATENTILGUNG" : "ANNUITAET", anfaenglicheTilgung: tilgung, ratenbetrag, haeuser: k.haeuser, salden,
    });
  };
  /** Auszahlung: zum Kauf; bei Käufen vor 2016 eine Anschlussfinanzierung 2020 bis 2024 */
  const auszahlungFuer = (h: CrHaus) =>
    h.kaufdatum < "2016-01-01" ? { datum: zufallsDatum(z, 2020, 2024), art: "Anschlussfinanzierung" } : { datum: h.kaufdatum, art: "Ankaufsfinanzierung" };
  const runde = (d: Decimal) => rundeAuf(d, 10_000);

  const zweiKrediteP1 = new Set(z.mische(haeuser.filter((h) => h.gesellschaft !== "CR1-G01" && gesellschaften.find((g) => g.schluessel === h.gesellschaft)!.portfolio === "P1")).slice(0, 4).map((h) => h.schluessel));
  const zweiKrediteP2 = new Set(z.mische(haeuser.filter((h) => gesellschaften.find((g) => g.schluessel === h.gesellschaft)!.portfolio === "P2")).slice(0, 7).map((h) => h.schluessel));

  for (const g of gesellschaften) {
    const hs = haeuser.filter((h) => h.gesellschaft === g.schluessel);
    if (g.schluessel === "CR1-G01") {
      // ein Portfoliodarlehen über alle 3 Häuser; Anteile nach Marktwert, Summe 100 %
      const summe = hs.reduce((s, h) => s.plus(h.marktwert), dezimal(0));
      const anteile = hs.map((h) => h.marktwert.dividedBy(summe).times(100).toDecimalPlaces(2));
      anteile[0] = dezimal(100).minus(anteile.slice(1).reduce((s, a) => s.plus(a), dezimal(0)));
      const kaufpreise = hs.reduce((s, h) => s.plus(h.kaufpreis), dezimal(0));
      const auszahlung = hs.map((h) => h.kaufdatum).sort().at(-1)!;
      neuerKredit({
        gesellschaft: g.schluessel, bezeichnung: "Portfoliodarlehen (3 Häuser)",
        haeuser: hs.map((h, i) => ({ haus: h.schluessel, anteilProzent: anteile[i] })),
        betrag: runde(kaufpreise.times(z.ganz(58, 64)).dividedBy(100)), auszahlung: auszahlung < "2016-01-01" ? "2021-07-01" : auszahlung,
      });
      continue;
    }
    for (const h of hs) {
      const a = auszahlungFuer(h);
      const zweiKredite = zweiKrediteP1.has(h.schluessel) || zweiKrediteP2.has(h.schluessel);
      const ltv = zweiKredite ? z.ganz(48, 55) : z.ganz(55, 68);
      neuerKredit({
        gesellschaft: g.schluessel, bezeichnung: `${a.art} ${h.strasse}`, haeuser: [{ haus: h.schluessel, anteilProzent: dezimal(100) }],
        betrag: runde(h.kaufpreis.times(ltv).dividedBy(100)), auszahlung: a.datum,
      });
      if (zweiKredite) {
        // zweiter Kreditvertrag: Modernisierungs- oder Nachfinanzierungsdarlehen bei einer anderen Bank
        const datumZwei = zufallsDatum(z, Math.max(2021, Number(a.datum.slice(0, 4)) + 1), 2025);
        neuerKredit({
          gesellschaft: g.schluessel, bezeichnung: `${z.waehle(["Modernisierungsdarlehen", "Nachfinanzierung"])} ${h.strasse}`,
          haeuser: [{ haus: h.schluessel, anteilProzent: dezimal(100) }],
          betrag: runde(h.marktwert.times(z.ganz(8, 14)).dividedBy(100)), auszahlung: datumZwei,
        });
      }
    }
  }

  // --- Investoren und Beteiligungen (je Gesellschaft 100 %) ------------------------
  const investoren: CrInvestor[] = [CR_GMBH, GROSSINVESTOR_P1, HAUPTINVESTOR_P2];
  const pool: CrInvestor[] = POOL.map((p, i) => ({ ...p, schluessel: `I-${String(i + 1).padStart(2, "0")}` }));
  const benutzt = new Set<string>();
  const beteiligungen: CrBeteiligung[] = [];
  const schritt = dezimal("2.5");
  const crAnteil = () => schritt.times(z.ganz(1, 4)); // 2,5 / 5 / 7,5 / 10 %
  const beteilige = (gesellschaft: string, investor: CrInvestor, prozent: Decimal) => {
    beteiligungen.push({ gesellschaft, investor: investor.schluessel, prozent });
    if (/^I-\d/.test(investor.schluessel)) benutzt.add(investor.schluessel);
  };
  const ziehe = (ausser: Set<string>) => {
    let i: CrInvestor;
    do i = z.waehle(pool);
    while (ausser.has(i.schluessel));
    ausser.add(i.schluessel);
    return i;
  };

  const p2Gesellschaften = gesellschaften.filter((g) => g.portfolio === "P2");
  // Hälfte von Portfolio 2 beim Hauptinvestor, der Rest gemischt (13 Einzelinvestor, 6 Gruppen)
  const reihenfolge = z.mische(p2Gesellschaften.map((g) => g.schluessel));
  const mitHaupt = new Set(reihenfolge.slice(0, 19));
  const gruppen = new Set(reihenfolge.slice(19, 25));

  for (const g of gesellschaften) {
    const cr = crAnteil();
    beteilige(g.schluessel, CR_GMBH, cr);
    const rest = dezimal(100).minus(cr);
    if (g.portfolio === "P1") {
      beteilige(g.schluessel, GROSSINVESTOR_P1, rest);
    } else if (mitHaupt.has(g.schluessel)) {
      beteilige(g.schluessel, HAUPTINVESTOR_P2, rest);
    } else if (gruppen.has(g.schluessel)) {
      // Gruppe aus 3 bis 5 Investoren (mit CR GmbH bis zu 6 Beteiligte)
      const anzahl = z.ganz(3, 5);
      const anteile = teile(z, rest, anzahl, schritt);
      const schon = new Set<string>();
      for (const a of anteile) beteilige(g.schluessel, ziehe(schon), a);
    } else {
      // Einzelinvestor mit 80 bis 90 %, Rest an 1 bis 2 kleinere Investoren
      const schon = new Set<string>();
      const haupt = dezimal(z.waehle(["80", "82.5", "85", "87.5", "90"]));
      const uebrig = rest.minus(haupt);
      beteilige(g.schluessel, ziehe(schon), haupt);
      if (uebrig.greaterThan(0)) {
        const anzahl = uebrig.greaterThanOrEqualTo(10) && z.chance(50) ? 2 : 1;
        for (const a of teile(z, uebrig, anzahl, schritt)) beteilige(g.schluessel, ziehe(schon), a);
      }
    }
  }
  // Nur Investoren aus dem Pool anlegen, die eine Beteiligung haben
  investoren.push(...pool.filter((p) => benutzt.has(p.schluessel)));

  // --- Hausverwaltungen ------------------------------------------------------------
  const hausverwaltungen: CrHausverwaltung[] = HAUSVERWALTUNGEN.map((h) => ({ ...h, haeuser: [] }));
  haeuser.forEach((h, i) => {
    const hv = hausverwaltungen[["Hamburg", "Bremen", "Kiel", "Hannover", "Berlin", "Potsdam", "Braunschweig", "Münster"].includes(h.ort) ? 0
      : ["Frankfurt am Main", "Wiesbaden", "Mainz", "Darmstadt", "Köln", "Bonn", "Düsseldorf"].includes(h.ort) ? 1
      : ["München", "Stuttgart", "Nürnberg", "Augsburg", "Regensburg", "Karlsruhe", "Mannheim", "Freiburg im Breisgau"].includes(h.ort) ? 2 : 3];
    // jedes 15. Haus ohne Hausverwaltung (Selbstverwaltung)
    if (i % 15 !== 14) hv.haeuser.push({ haus: h.schluessel, von: h.kaufdatum });
  });

  return { portfolios, gesellschaften, haeuser, mieter, kredite, investoren, beteiligungen, hausverwaltungen };
}
