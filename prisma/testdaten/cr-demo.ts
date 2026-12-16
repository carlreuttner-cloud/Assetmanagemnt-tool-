/**
 * Demo-Mandant „CR Demo Immobilien GmbH“: frei erfundener, größerer Datensatz (ca. 1.200 Einheiten)
 * zum Ausprobieren von Listen, Filtern und Kennzahlen bei realistischem Umfang. Alle Namen (Mieter,
 * Investoren, Stiftungen, GmbHs, Banken, Ansprechpartner, Gutachter) sind erfunden.
 *
 * Reproduzierbar: fester Zufalls-Startwert, gleicher Code = gleiche Daten. Gespeichert werden nur
 * Ausgangsdaten (Grundregel 1); Kennzahlen rechnet die App.
 *
 * Aufbau (Kern, diese Datei):
 * - Portfolio 1: 7 Gesellschaften mit 1 bis 4 großen Häusern (Marktwert 5 bis 12 Mio. €). Eine
 *   Gesellschaft hat einen Kreditvertrag über 3 Häuser, einige Häuser haben 2 Kreditverträge.
 * - Portfolio 2: 38 Gesellschaften (27 × 1 Haus, 8 × 2, 3 × 3), kleine Häuser (2 bis 5 Mio. €,
 *   zwei Ausreißer um 8 Mio. €), 1 Kredit je Haus, einige Häuser mit 2.
 * - 1.200 Einheiten: 36 Gewerbe (3 %), 240 Stellplätze (20 %), 924 Wohnungen.
 * - Haltedauer: die meisten Häuser seit 5 bis 8 Jahren, 4 Häuser (ca. 5 %) seit weniger als 2 Jahren.
 * - Mietverträge mit Vormietern, Mieterhöhungen und Minderungen (Grundlage der monatlichen Mieterlisten).
 * - Kredite mit monatlichen Buchungen (Kontoauszug), Saldenbestätigungen zum 31.12. und Tilgungsplan.
 * - 8 Gesellschaften mit Problemen (siehe `PROBLEME`), wenige Häuser mit kleinen Datenlücken (`CrLuecke`).
 * - Beteiligungen je Gesellschaft summieren sich auf 100 % (Schritte von 2,5 %); Pool-Investoren
 *   sind an höchstens 2 Gesellschaften beteiligt.
 *
 * Historien (Mieterlisten, Gutachten, Kapitalkonten, Abschlüsse, Dokumente …): cr-demo-historie.ts.
 */
import { aufCent, dezimal, type Decimal } from "../../src/lib/geld";
import { ergaenzeMietentwicklung, type CrMietstufe } from "./cr-demo-mietentwicklung";
import { euribor, monatsende, monatsNummer, testIban, zufall, type Zufall } from "./hilfen";

/** Heute in den Demo-Daten (letzter Mieterlisten-Stand, Rückstände, Buchungen) */
export const CR_HEUTE = "2026-11-30";
export const CR_STICHTAG_MARKTWERT = "2025-12-31";
export const CR_STICHTAG_RUECKSTAND = CR_HEUTE;

export const CR_ZIEL = { einheiten: 1200, gewerbe: 36, stellplaetze: 240 } as const;

export type CrInvestorArt = "PERSON" | "STIFTUNG" | "UNTERNEHMEN";

/** Warum eine Gesellschaft nicht gut läuft (je Gesellschaft ein Grund, damit verschiedene Warnsignale sichtbar sind). */
export type CrProblem = "dscr" | "ltv" | "leerstand" | "zinsbindung" | "rueckstand" | "liquiditaet" | "istmiete" | "zinsrisiko";

/**
 * Vereinzelte, realistische Datenlücken (5 von 69 Häusern, ca. 7 %), damit „Fehlende Daten“ etwas zeigt.
 * Immer vorhanden sind Mieterlisten, die ursprünglichen Kreditverträge und die Gesellschafteranteile.
 * gutachten = das Gutachten zum 31.12.2025 fehlt noch (letzter Verkehrswert vom 31.12.2024, Stichtag wird angezeigt);
 * tilgungsplan = neuer Tilgungsplan zum zweiten Kreditvertrag fehlt noch; jahresabschluss = 2025 nur als Entwurf;
 * kontoauszuege = Kreditbuchungen der letzten Monate (ab 09/2026) fehlen; energieausweis = Energieausweis fehlt;
 * versicherung = Versicherungsnachweis nur vom Vorjahr.
 */
export type CrLuecke = "gutachten" | "tilgungsplan" | "jahresabschluss" | "kontoauszuege" | "energieausweis" | "versicherung";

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
  /** Gründung (kurz vor dem ersten Ankauf) */
  gruendung: string;
  problem: CrProblem | null;
  /** Kurzbeschreibung des Demo-Szenarios (Notiz der Gesellschaft) */
  notiz: string | null;
}

export interface CrVertrag {
  schluessel: string;
  /** Index in `mieter` */
  mieter: number;
  beginn: string;
  ende: string | null;
  sollMiete: Decimal;
  istMiete: Decimal;
  letzteMieterhoehung: string | null;
  /** Erhöhung bei `letzteMieterhoehung` in Prozent (für die Mieterlisten davor) */
  erhoehungProzent: number | null;
  /** Mietstufen vor heute (Erhöhungen, Staffel, Index, Senkungen), siehe cr-demo-mietentwicklung.ts */
  stufen?: CrMietstufe[];
  /** Ist-Miete gemindert ab (vorher Ist = Soll) */
  minderungAb: string | null;
  rueckstand: Decimal;
  rueckstandStichtag: string | null;
  notiz: string | null;
}

export interface CrEinheit {
  schluessel: string;
  bezeichnung: string;
  art: "WOHNUNG" | "GEWERBE" | "STELLPLATZ";
  flaeche: Decimal;
  lage: string;
  /** Marktmiete bei Neuvermietung (Monat) */
  marktmiete: Decimal;
  /** erwartete Monats-Nettokaltmiete bei Neuvermietung, nur bei leeren Einheiten (null bei Lücke „flaechen“) */
  erwarteteMiete: Decimal | null;
  vertraege: CrVertrag[];
}

export interface CrHaus {
  schluessel: string;
  gesellschaft: string;
  portfolio: "P1" | "P2";
  bezeichnung: string;
  strasse: string;
  plz: string;
  ort: string;
  kaufpreis: Decimal;
  kaufdatum: string;
  /** gekauft in den letzten 2 Jahren (kürzere Historie ist normal) */
  neu: boolean;
  /** heutiger Marktwert (letztes Gutachten bzw. Bankbewertung) */
  marktwert: Decimal;
  marktwertStichtag: string;
  baujahr: number;
  grundstueck: Decimal;
  /** Bodenwertanteil am Verkehrswert in Prozent */
  bodenwertAnteil: number;
  luecken: CrLuecke[];
  einheiten: CrEinheit[];
}

export interface CrBuchung {
  datum: string;
  art: "AUSZAHLUNG" | "ZINS" | "TILGUNG" | "SONDERTILGUNG";
  betrag: Decimal;
  saldoNach: Decimal;
}

export interface CrPlanZeile {
  faelligAm: string;
  zins: Decimal;
  tilgung: Decimal;
  rate: Decimal;
  restschuld: Decimal;
}

export interface CrCovenant {
  kennzahl: "LTV" | "DSCR" | "ICR";
  vergleich: "HOECHSTENS" | "MINDESTENS";
  schwellenwert: Decimal;
  folge: "COVENANT" | "AUSSCHUETTUNGSSPERRE";
  beschreibung: string;
}

export interface CrKredit {
  schluessel: string;
  gesellschaft: string;
  bezeichnung: string;
  bank: string;
  ansprechpartner: string;
  kreditnummer: string;
  iban: string;
  ursprungsbetrag: Decimal;
  auszahlungsdatum: string;
  zinsArt: "FEST" | "VARIABEL";
  sollzins: Decimal | null;
  referenzzins: string | null;
  marge: Decimal | null;
  zinsbindungBis: string | null;
  laufzeitBis: string;
  tilgungsart: "ANNUITAET" | "RATENTILGUNG";
  anfaenglicheTilgung: Decimal;
  ratenbetrag: Decimal;
  notiz: string | null;
  haeuser: Array<{ haus: string; anteilProzent: Decimal }>;
  /** monatliche Buchungen laut Kontoauszug (Zins mit Saldo davor, Tilgung mit Saldo danach) */
  buchungen: CrBuchung[];
  /** belegte Salden laut Saldenbestätigung der Bank zum 31.12. */
  salden: Array<{ stichtag: string; betrag: Decimal; quelleText: string }>;
  /** Tilgungsplan laut Vertrag (nur Festzins, bis Ende der Zinsbindung); null = keiner */
  tilgungsplan: CrPlanZeile[] | null;
  zinssicherung: { art: "CAP"; satz: Decimal; nominal: Decimal; beginn: string; ende: string; praemie: Decimal } | null;
  /** werden in cr-demo-historie.ts aus den berechneten Kennzahlen festgelegt */
  covenants: CrCovenant[];
  /** Sondertilgungsrecht laut Vertrag (Prozent des Ursprungsbetrags je Kalenderjahr); KEINES = vertraglich ausgeschlossen */
  sondertilgung: { recht: "PROZENT"; prozent: Decimal } | { recht: "KEINES" };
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

interface Ort {
  ort: string;
  plz: string[];
  /** Stellplatzmiete in €/Monat */
  stellplatz: [number, number];
  bayern?: boolean;
}
const ORTE_GROSS: Ort[] = [
  { ort: "Berlin", plz: ["10243", "10437", "10827", "12047", "13187"], stellplatz: [90, 150] },
  { ort: "Hamburg", plz: ["20249", "22083", "22301", "22765"], stellplatz: [90, 140] },
  { ort: "München", plz: ["80469", "80797", "81369", "81667"], stellplatz: [120, 180], bayern: true },
  { ort: "Frankfurt am Main", plz: ["60316", "60389", "60487", "60596"], stellplatz: [100, 160] },
  { ort: "Köln", plz: ["50672", "50733", "50823", "50937"], stellplatz: [80, 130] },
  { ort: "Düsseldorf", plz: ["40210", "40477", "40545"], stellplatz: [80, 130] },
  { ort: "Stuttgart", plz: ["70178", "70190", "70372"], stellplatz: [90, 140] },
  { ort: "Leipzig", plz: ["04105", "04155", "04275", "04317"], stellplatz: [50, 90] },
];
const ORTE_KLEIN: Ort[] = [
  { ort: "Hannover", plz: ["30159", "30161", "30173"], stellplatz: [55, 90] },
  { ort: "Nürnberg", plz: ["90402", "90408", "90461"], stellplatz: [60, 95], bayern: true },
  { ort: "Dresden", plz: ["01067", "01099", "01307"], stellplatz: [45, 80] },
  { ort: "Bremen", plz: ["28195", "28203", "28209"], stellplatz: [50, 85] },
  { ort: "Bonn", plz: ["53111", "53113", "53175"], stellplatz: [60, 95] },
  { ort: "Münster", plz: ["48143", "48145", "48151"], stellplatz: [55, 90] },
  { ort: "Karlsruhe", plz: ["76131", "76133", "76137"], stellplatz: [60, 95] },
  { ort: "Mannheim", plz: ["68159", "68165", "68167"], stellplatz: [55, 90] },
  { ort: "Augsburg", plz: ["86150", "86152", "86159"], stellplatz: [60, 95], bayern: true },
  { ort: "Freiburg im Breisgau", plz: ["79098", "79102", "79104"], stellplatz: [70, 110] },
  { ort: "Potsdam", plz: ["14467", "14469", "14482"], stellplatz: [60, 95] },
  { ort: "Kiel", plz: ["24103", "24105", "24114"], stellplatz: [45, 80] },
  { ort: "Erfurt", plz: ["99084", "99085", "99096"], stellplatz: [40, 70] },
  { ort: "Regensburg", plz: ["93047", "93049", "93053"], stellplatz: [60, 95], bayern: true },
  { ort: "Wiesbaden", plz: ["65183", "65185", "65193"], stellplatz: [70, 110] },
  { ort: "Mainz", plz: ["55116", "55118", "55122"], stellplatz: [65, 100] },
  { ort: "Braunschweig", plz: ["38100", "38102", "38106"], stellplatz: [45, 80] },
  { ort: "Darmstadt", plz: ["64283", "64285", "64289"], stellplatz: [60, 95] },
];
/** Orte in Bayern (kein Baulastenverzeichnis) */
export const CR_ORTE_BAYERN = new Set([...ORTE_GROSS, ...ORTE_KLEIN].filter((o) => o.bayern).map((o) => o.ort));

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
/** Erfundene Nachnamen für Gewerbemieter, damit kein Name eine echte Firma trifft */
const FIRMEN_NAMEN = [
  "Brakelmann", "Hollerbeck", "Querfeld", "Sandkühler", "Tiedenberg", "Wollrath", "Ostermeyer", "Kranzbühler",
  "Lindqvist-Ober", "Morgenrother", "Feldkampf", "Grünwedel", "Hasselbring", "Ilsenkamp", "Jorkmann", "Kesselwang",
];
const GEWERBE_ARTEN = [
  "Bäckerei", "Apotheke am", "Physiotherapie", "Zahnarztpraxis Dr.", "Steuerkanzlei", "Café", "Blumenladen", "Optik",
  "Friseursalon", "Feinkost", "Hausarztpraxis Dr.", "Kita Kleine Strolche", "Weinhandlung", "Fahrradladen", "Reisebüro",
  "Versicherungsbüro", "Bio-Markt", "Eisdiele", "Yogastudio", "Schuhmacherei",
];
const RECHTSFORM_FIRMA = ["GmbH", "e. K.", "GbR", "UG (haftungsbeschränkt)", ""];
/** Fiktive Banken (Bankleitzahlen 9999…, nicht vergeben) */
export const CR_BANKEN = [
  { name: "Nordbank Hamburg AG (Demo)", kuerzel: "NBH", blz: "99990110", ansprechpartner: "Jasper Wendeborn" },
  { name: "Sparkasse Talgrund (Demo)", kuerzel: "SKT", blz: "99990120", ansprechpartner: "Miriam Ohlendorf" },
  { name: "Volksbank Mittelfeld eG (Demo)", kuerzel: "VBM", blz: "99990130", ansprechpartner: "Bernd Kalthoff" },
  { name: "Landesbank Südkreis (Demo)", kuerzel: "LBS", blz: "99990140", ansprechpartner: "Dr. Sonja Hirschberger" },
  { name: "Pfandbriefbank Elbtal AG (Demo)", kuerzel: "PBE", blz: "99990150", ansprechpartner: "Oskar Tremmel" },
  { name: "Genossenschaftsbank Hanseland eG (Demo)", kuerzel: "GBH", blz: "99990160", ansprechpartner: "Lene Fahrenkrog" },
];

/** Investoren (frei erfunden). Drei feste Großinvestoren, dazu ein gemischter Pool (je höchstens 2 Beteiligungen). */
export const CR_GMBH: CrInvestor = { schluessel: "I-CR", name: "CR GmbH", art: "UNTERNEHMEN", ort: "Hamburg" };
export const GROSSINVESTOR_P1: CrInvestor = { schluessel: "I-NORDVELT", name: "Nordvelt Immobilien Invest GmbH", art: "UNTERNEHMEN", ort: "Hamburg" };
export const HAUPTINVESTOR_P2: CrInvestor = { schluessel: "I-VELMAR", name: "Velmar Vermögensverwaltung GmbH", art: "UNTERNEHMEN", ort: "Düsseldorf" };
export const AUSNAHME_INVESTOREN = new Set([CR_GMBH.schluessel, GROSSINVESTOR_P1.schluessel, HAUPTINVESTOR_P2.schluessel]);
const POOL: Array<Omit<CrInvestor, "schluessel">> = [
  { name: "Dr. Henrike Albertsen", art: "PERSON", ort: "München" },
  { name: "Matthias Quernheim", art: "PERSON", ort: "Hamburg" },
  { name: "Sabine Tiedgen", art: "PERSON", ort: "Köln" },
  { name: "Thomas Brenneisen", art: "PERSON", ort: "Stuttgart" },
  { name: "Prof. Dr. Andreas Wolfrath", art: "PERSON", ort: "Heidelberg" },
  { name: "Katharina Oltmanns-Seidel", art: "PERSON", ort: "Dresden" },
  { name: "Michael Ellerbrock", art: "PERSON", ort: "Frankfurt am Main" },
  { name: "Ursula Dannemeyer", art: "PERSON", ort: "Bremen" },
  { name: "Florian Hackenbroich", art: "PERSON", ort: "Berlin" },
  { name: "Dr. Mehmet Karaçelik", art: "PERSON", ort: "Düsseldorf" },
  { name: "Petra Lünenbürger", art: "PERSON", ort: "Leipzig" },
  { name: "Christian Vosskötter", art: "PERSON", ort: "Nürnberg" },
  { name: "Johanna Esterhold", art: "PERSON", ort: "Münster" },
  { name: "Klaus-Dieter Hambrock", art: "PERSON", ort: "Hannover" },
  { name: "Elif Sarıkaya-Brandes", art: "PERSON", ort: "Mannheim" },
  { name: "Henrik Thorvaldsen-Kühl", art: "PERSON", ort: "Kiel" },
  { name: "Dr. Monika Rautenstrauch", art: "PERSON", ort: "Freiburg im Breisgau" },
  { name: "Stefan Overkamp", art: "PERSON", ort: "Bonn" },
  { name: "Andrea und Jürgen Sommerfeldt", art: "PERSON", ort: "Wiesbaden" },
  { name: "Lea Fuchsberger", art: "PERSON", ort: "Augsburg" },
  { name: "Dr. Tobias Wendrich", art: "PERSON", ort: "Potsdam" },
  { name: "Gisela Marquardsen", art: "PERSON", ort: "Lübeck" },
  { name: "Can Özkaraman", art: "PERSON", ort: "Darmstadt" },
  { name: "Ida Lindhorst", art: "PERSON", ort: "Erfurt" },
  { name: "Stiftung Lindenhain", art: "STIFTUNG", ort: "München" },
  { name: "Familienstiftung Ellerbrock", art: "STIFTUNG", ort: "Frankfurt am Main" },
  { name: "Ostwind-Stiftung für Wohnen", art: "STIFTUNG", ort: "Rostock" },
  { name: "Stiftung Hafenlicht", art: "STIFTUNG", ort: "Hamburg" },
  { name: "Bürgerstiftung Talgrund", art: "STIFTUNG", ort: "Würzburg" },
  { name: "Marlene-Overbeck-Stiftung", art: "STIFTUNG", ort: "Köln" },
  { name: "Stiftung Brückenschlag Wohnen", art: "STIFTUNG", ort: "Kassel" },
  { name: "Sonnenfeld-Stiftung", art: "STIFTUNG", ort: "Stuttgart" },
  { name: "Familienstiftung Wolfrath", art: "STIFTUNG", ort: "Heidelberg" },
  { name: "Stiftung Altes Zollhaus", art: "STIFTUNG", ort: "Bremen" },
  { name: "Klarwasser-Stiftung", art: "STIFTUNG", ort: "Konstanz" },
  { name: "Stiftung Feldrain", art: "STIFTUNG", ort: "Münster" },
  { name: "Kesselbach Family Office GmbH", art: "UNTERNEHMEN", ort: "Frankfurt am Main" },
  { name: "Wendlinger Beteiligungs-GmbH", art: "UNTERNEHMEN", ort: "München" },
  { name: "Hafenkante Kapital GmbH", art: "UNTERNEHMEN", ort: "Hamburg" },
  { name: "Rheinfelder Vermögens-GmbH", art: "UNTERNEHMEN", ort: "Köln" },
  { name: "Altmühltal Real Estate GmbH", art: "UNTERNEHMEN", ort: "Ingolstadt" },
  { name: "Brennholt Holding GmbH", art: "UNTERNEHMEN", ort: "Bremen" },
  { name: "Isarkiesel Invest GmbH", art: "UNTERNEHMEN", ort: "München" },
  { name: "Elbwiese Wohnwert GmbH", art: "UNTERNEHMEN", ort: "Dresden" },
  { name: "Lorenhof Beteiligungen GmbH", art: "UNTERNEHMEN", ort: "Stuttgart" },
  { name: "Sternwarte Kapital GmbH", art: "UNTERNEHMEN", ort: "Berlin" },
  { name: "Mainbogen Asset GmbH", art: "UNTERNEHMEN", ort: "Würzburg" },
  { name: "Tannberg Holding GmbH", art: "UNTERNEHMEN", ort: "Freiburg im Breisgau" },
  { name: "Grünkamp Invest GmbH", art: "UNTERNEHMEN", ort: "Hannover" },
  { name: "Seewind Partners GmbH", art: "UNTERNEHMEN", ort: "Kiel" },
  { name: "Feldmark Vermögensverwaltung GmbH", art: "UNTERNEHMEN", ort: "Braunschweig" },
  { name: "Ostkap Immobilienbeteiligung GmbH", art: "UNTERNEHMEN", ort: "Leipzig" },
  { name: "Weißdorn Capital GmbH", art: "UNTERNEHMEN", ort: "Düsseldorf" },
  { name: "Kranichfelder Holding GmbH", art: "UNTERNEHMEN", ort: "Potsdam" },
];

const HAUSVERWALTUNGEN = [
  { name: "Hausverwaltung Nordhaus GmbH (Demo)", ansprechpartner: "Birgit Nordhaus" },
  { name: "Immobilienservice Rhein-Main GmbH (Demo)", ansprechpartner: "Jan Kellermeier" },
  { name: "Süd Hausverwaltung KG (Demo)", ansprechpartner: "Rita Obermaier" },
  { name: "Ost-Immobilienbetreuung GmbH (Demo)", ansprechpartner: "Sven Lindenau" },
];

/** Problem-Gesellschaften: Portfolio 1 nach Schlüssel, Portfolio 2 nach Rang unter den Gesellschaften mit 1 Haus. */
export const PROBLEME: Array<{ portfolio: "P1" | "P2"; wahl: string | number; problem: CrProblem; notiz: string }> = [
  { portfolio: "P1", wahl: "CR1-G02", problem: "dscr", notiz: "Demo-Szenario: hohe Tilgung und schwache Mieten, DSCR unter dem Covenant der Bank; Ausschüttungen ausgesetzt." },
  { portfolio: "P1", wahl: "CR1-G03", problem: "ltv", notiz: "Demo-Szenario: Gutachten 2025 mit 22 % Wertverlust (Instandhaltungsstau), LTV über dem Covenant." },
  { portfolio: "P1", wahl: "CR1-G05", problem: "leerstand", notiz: "Demo-Szenario: hoher und steigender Leerstand seit 2025 (Auszüge ohne Neuvermietung, Sanierungsbedarf)." },
  { portfolio: "P1", wahl: "CR1-G06", problem: "zinsbindung", notiz: "Demo-Szenario: Zinsbindung läuft 2027 aus, Anschlussangebot nur variabel (3M-EURIBOR + Marge)." },
  { portfolio: "P2", wahl: 2, problem: "rueckstand", notiz: "Demo-Szenario: hohe Mietrückstände, ein Viertel der Mieter mit 2 bis 5 Monatsmieten im Rückstand." },
  { portfolio: "P2", wahl: 9, problem: "liquiditaet", notiz: "Demo-Szenario: niedriger Kontostand und Dachsanierung im Februar 2027, Liquiditätsengpass in der Planung." },
  { portfolio: "P2", wahl: 17, problem: "istmiete", notiz: "Demo-Szenario: sinkende Ist-Miete durch Mietminderungen seit 2025 (Feuchtigkeit, Heizung), DSCR unter Covenant." },
  { portfolio: "P2", wahl: 26, problem: "zinsrisiko", notiz: "Demo-Szenario: variabler Kredit ohne Zinssicherung, Zinsdeckung (ICR) unter dem Covenant." },
];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------

const zwei = (n: number) => String(n).padStart(2, "0");
const datum = (jahr: number, monat: number, tag = 1) => `${jahr}-${zwei(monat)}-${zwei(tag)}`;
/** Monatserster zwischen zwei Monatsnummern (beide eingeschlossen) */
const zufallsMonat = (z: Zufall, von: number, bis: number) => {
  const m = z.ganz(von, Math.max(von, bis));
  return datum(Math.floor(m / 12), (m % 12) + 1);
};
const plusJahreGenau = (d: string, jahre: number) => `${Number(d.slice(0, 4)) + jahre}${d.slice(4)}`;
/** Rundet auf ein Vielfaches von `schritt` (z. B. 10.000 €) */
export const rundeAuf = (d: Decimal, schritt: number) => d.dividedBy(schritt).toDecimalPlaces(0).times(schritt);
const monatsNr = monatsNummer;
const HEUTE_NR = monatsNr(CR_HEUTE);
const jahrVon = (d: string) => Number(d.slice(0, 4));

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

/** Festzins (in Basispunkten) zum Abschlussmonat, Näherung an das damalige Zinsniveau */
function festzinsBp(z: Zufall, auszahlung: string): number {
  const m = auszahlung.slice(0, 7);
  if (m < "2017-01") return z.ganz(150, 215);
  if (m < "2020-01") return z.ganz(115, 175);
  if (m < "2022-01") return z.ganz(80, 130);
  if (m < "2022-07") return z.ganz(150, 240);
  if (m < "2023-01") return z.ganz(320, 380);
  if (m < "2024-01") return z.ganz(360, 420);
  return z.ganz(330, 390);
}

/** Variabler Satz eines Monats: 3M-EURIBOR (nicht unter 0, übliche Vertragsklausel) plus Marge */
export function variablerSatz(marge: Decimal, monat: number): Decimal {
  const e = euribor("3M-EURIBOR", monat);
  return (e.lessThan(0) ? dezimal(0) : e).plus(marge);
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

export function erzeugeCrDemo(): CrDemo {
  const z = zufall("cr-demo-immobilien-2026-v2");

  const portfolios: CrPortfolio[] = [
    { schluessel: "P1", name: "CR Portfolio 1", beschreibung: "Große Wohn- und Geschäftshäuser in A-Städten (Demo)" },
    { schluessel: "P2", name: "CR Portfolio 2", beschreibung: "Kleinere Mehrfamilienhäuser in B-Städten (Demo)" },
  ];

  // --- Gesellschaften und Häuser je Gesellschaft ---------------------------------
  const haeuserP1 = [3, 4, 2, 1, 3, 2, 2];
  const haeuserP2 = z.mische([...Array(27).fill(1), ...Array(8).fill(2), ...Array(3).fill(3)] as number[]);

  const gesellschaften: CrGesellschaft[] = [];
  const hausAnzahl = new Map<string, number>();
  haeuserP1.forEach((n, i) => {
    const schluessel = `CR1-G${zwei(i + 1)}`;
    gesellschaften.push({
      schluessel, portfolio: "P1", name: `CR ${GESELLSCHAFT_NAMEN_P1[i]} GmbH & Co. KG`, rechtsform: "GmbH & Co. KG",
      registernummer: `HRA ${71000 + i * 37} (Demo)`, gruendung: "", problem: null, notiz: null,
    });
    hausAnzahl.set(schluessel, n);
  });
  haeuserP2.forEach((n, i) => {
    const schluessel = `CR2-G${zwei(i + 1)}`;
    const gmbh = z.chance(40);
    gesellschaften.push({
      schluessel, portfolio: "P2", name: `CR ${GESELLSCHAFT_NAMEN_P2[i]} ${gmbh ? "GmbH" : "GmbH & Co. KG"}`,
      rechtsform: gmbh ? "GmbH" : "GmbH & Co. KG", registernummer: `${gmbh ? "HRB" : "HRA"} ${82000 + i * 53} (Demo)`,
      gruendung: "", problem: null, notiz: null,
    });
    hausAnzahl.set(schluessel, n);
  });
  // Problem-Gesellschaften festlegen
  const einzelP2 = gesellschaften.filter((g) => g.portfolio === "P2" && hausAnzahl.get(g.schluessel) === 1);
  for (const p of PROBLEME) {
    const g = p.portfolio === "P1" ? gesellschaften.find((x) => x.schluessel === p.wahl)! : einzelP2[p.wahl as number];
    g.problem = p.problem;
    g.notiz = p.notiz;
  }
  const problemVon = new Map(gesellschaften.map((g) => [g.schluessel, g.problem]));

  // --- Häuser: Marktwert, Lage, Kaufdatum ----------------------------------------
  interface HausRoh {
    schluessel: string; gesellschaft: string; portfolio: "P1" | "P2"; ort: Ort; marktwert: Decimal; faktor: Decimal;
    kaufdatum: string; neu: boolean;
  }
  const roh: HausRoh[] = [];
  let nr = 0;
  // Neu gekaufte Häuser (letzte 2 Jahre): ein zweites Haus in P1 (CR1-G07), zwei Einzelhäuser und ein Zukauf in P2
  const p2Einzel = einzelP2.filter((g) => !g.problem).map((g) => g.schluessel);
  const p2Mehr = gesellschaften.filter((g) => g.portfolio === "P2" && hausAnzahl.get(g.schluessel) === 2 && !g.problem).map((g) => g.schluessel);
  const neuKauf = new Map<string, string>([
    [`CR1-G07#1`, "2025-01-15"],
    [`${p2Einzel[4]}#0`, "2025-04-01"],
    [`${p2Einzel[12]}#0`, "2026-02-01"],
    [`${p2Mehr[3]}#1`, "2025-09-01"],
  ]);
  /** Kaufdatum: ca. 80 % vor 5 bis 8 Jahren, sonst 8 bis 11 oder 3 bis 5 Jahre */
  const kaufBand = (g: CrGesellschaft): [number, number] => {
    const w = g.problem ? 0 : z.ganz(1, 100);
    if (w <= 84) return [monatsNr("2018-12-01"), monatsNr("2021-11-01")];
    if (w <= 92) return [monatsNr("2015-06-01"), monatsNr("2018-11-01")];
    return [monatsNr("2021-12-01"), monatsNr("2023-11-01")];
  };
  for (const g of gesellschaften) {
    const ortListe = g.portfolio === "P1" ? ORTE_GROSS : ORTE_KLEIN;
    const ort = z.waehle(ortListe);
    const band = kaufBand(g);
    const erster = zufallsMonat(z, band[0], band[1]);
    for (let i = 0; i < hausAnzahl.get(g.schluessel)!; i++) {
      nr++;
      const schritte = g.portfolio === "P1" ? z.ganz(100, 240) : z.ganz(40, 100);
      const neu = neuKauf.get(`${g.schluessel}#${i}`);
      // Portfoliokauf in CR1-G01 (3 Häuser an einem Tag), sonst weitere Häuser bis 2 Jahre nach dem ersten
      const kaufdatum = neu ?? (i === 0 || g.schluessel === "CR1-G01" ? erster : zufallsMonat(z, monatsNr(erster), Math.min(band[1] + 6, monatsNr(erster) + 24)));
      const spaet = kaufdatum >= "2022-01-01";
      roh.push({
        schluessel: `CR-H${String(nr).padStart(3, "0")}`, gesellschaft: g.schluessel, portfolio: g.portfolio,
        ort: i > 0 && z.chance(30) ? z.waehle(ortListe) : ort,
        marktwert: dezimal(schritte).times(50_000),
        // Kaufpreisfaktor (Marktwert ÷ Jahres-Soll-Nettokaltmiete); seit 2022 niedriger (höhere Mietrendite)
        faktor: dezimal(g.problem === "dscr" ? z.ganz(285, 295) : spaet ? z.ganz(200, 230) : z.ganz(220, 270)).dividedBy(10),
        kaufdatum, neu: !!neu,
      });
    }
  }
  const p2 = roh.filter((h) => h.portfolio === "P2");
  p2[5].marktwert = dezimal(7_850_000);
  p2[31].marktwert = dezimal(8_200_000);
  for (const g of gesellschaften) {
    const erster = roh.filter((h) => h.gesellschaft === g.schluessel).map((h) => h.kaufdatum).sort()[0];
    // Gründung 2 bis 5 Monate vor dem ersten Ankauf, frühestens am 1.1. des Ankaufsjahres
    const gruendung = monatsende(monatsNr(erster) - z.ganz(2, 5)).slice(0, 8) + "01";
    g.gruendung = gruendung < `${erster.slice(0, 4)}-01-01` ? `${erster.slice(0, 4)}-01-01` : gruendung;
  }

  // --- Datenlücken: wenige Häuser mit kleinen Lücken (nur gesunde, nicht neu gekaufte) --
  // dazu kommen unten 3 Häuser, deren neuer Tilgungsplan zum zweiten Kreditvertrag noch fehlt
  const kandidaten = z.mische(roh.filter((h) => !problemVon.get(h.gesellschaft) && !h.neu && h.gesellschaft !== "CR1-G01"));
  const LUECKEN_REIHE: CrLuecke[][] = [["jahresabschluss"], ["kontoauszuege"], ["energieausweis", "versicherung"]];
  const lueckenVon = new Map<string, CrLuecke[]>();
  LUECKEN_REIHE.forEach((l, i) => lueckenVon.set(kandidaten[i].schluessel, l));
  // ein Haus ohne Gutachten: in einer Gesellschaft mit mehreren Häusern, damit die Gesellschaft trotzdem Werte zeigt
  const ohneGutachten = kandidaten.slice(LUECKEN_REIHE.length).find((h) => (hausAnzahl.get(h.gesellschaft) ?? 1) > 1 && h.portfolio === "P2");
  if (ohneGutachten) lueckenVon.set(ohneGutachten.schluessel, ["gutachten"]);

  // --- Einheiten je Haus verteilen -------------------------------------------------
  const wohnenZiel = CR_ZIEL.einheiten - CR_ZIEL.gewerbe - CR_ZIEL.stellplaetze;
  const wert = (h: HausRoh) => h.marktwert.dividedBy(100_000).toNumber();
  const wohnen = verteile(wohnenZiel, roh.map((h) => wert(h) * z.ganz(85, 115) * (h.portfolio === "P1" ? 8 : 12)));
  const gewerbe = verteile(CR_ZIEL.gewerbe, roh.map((h) => (h.portfolio === "P1" ? z.ganz(1, 3) : z.chance(25) ? 1 : 0)));
  const stellplaetze = verteile(CR_ZIEL.stellplaetze, roh.map((h) => (h.portfolio === "P1" || z.chance(65) ? wert(h) * z.ganz(80, 120) : 0)));

  const mieter: CrDemo["mieter"] = [];
  const neuerMieter = (name: string, istFirma: boolean) => mieter.push({ name, istFirma }) - 1;
  const personName = () => `${z.waehle(VORNAMEN)} ${z.waehle(NACHNAMEN)}`;
  const firmenName = (strasse: string) => {
    const art = z.waehle(GEWERBE_ARTEN);
    const name = art.endsWith(" am") ? `${art} ${strasse.replace(/^Am /, "").replace(/ \d+\w?$/, "")}` : `${art} ${z.waehle(FIRMEN_NAMEN)}`;
    const form = z.waehle(RECHTSFORM_FIRMA);
    return form ? `${name} ${form}` : name;
  };
  const strassenBelegt = new Set<string>();
  let vertragNr = 0;

  const haeuser: CrHaus[] = roh.map((h, n) => {
    let strasse = "";
    do strasse = `${z.waehle(STRASSEN)} ${z.ganz(1, 120)}${z.chance(10) ? z.waehle(["a", "b"]) : ""}`;
    while (strassenBelegt.has(`${h.ort.ort}|${strasse}`));
    strassenBelegt.add(`${h.ort.ort}|${strasse}`);
    const problem = problemVon.get(h.gesellschaft) ?? null;
    const kaufNr = monatsNr(h.kaufdatum);
    const jahreSeitKauf = (HEUTE_NR - kaufNr) / 12;

    // Kaufpreis im Verhältnis zum heutigen Marktwert: ältere Käufe mit Wertzuwachs, Käufe 2022/2023 zum Höchststand
    const kaufVerhaeltnis =
      h.neu ? z.ganz(96, 100)
      : h.kaufdatum >= "2022-01-01" ? z.ganz(100, 106)
      : h.kaufdatum < "2018-12-01" ? z.ganz(76, 84)
      : z.ganz(88, 96);
    // LTV-Fall: Wert ist 2025 um 22 % gefallen; Kaufpreis bezogen auf den früheren Wert
    const bezug = problem === "ltv" ? h.marktwert.dividedBy("0.78") : h.marktwert;
    const kaufpreis = rundeAuf(bezug.times(kaufVerhaeltnis).dividedBy(100), 10_000);

    // Flächen
    type Roh = Omit<CrEinheit, "vertraege" | "erwarteteMiete" | "marktmiete">;
    const einheitenRoh: Roh[] = [];
    const neueEinheit = (e: Omit<Roh, "schluessel">) => einheitenRoh.push({ ...e, schluessel: `${h.schluessel}-E${String(einheitenRoh.length + 1).padStart(3, "0")}` });
    for (let i = 0; i < gewerbe[n]; i++) {
      neueEinheit({
        bezeichnung: `GE ${zwei(i + 1)}`, art: "GEWERBE",
        flaeche: dezimal(h.portfolio === "P1" ? z.ganz(90, 420) : z.ganz(60, 180)), lage: i === 0 ? "EG" : `EG ${i % 2 ? "rechts" : "links"}`,
      });
    }
    const proEtage = h.portfolio === "P1" ? z.ganz(3, 6) : z.ganz(2, 3);
    for (let i = 0; i < wohnen[n]; i++) {
      const etage = Math.floor((i + (gewerbe[n] > 0 ? proEtage : 0)) / proEtage);
      neueEinheit({
        bezeichnung: `WE ${zwei(i + 1)}`, art: "WOHNUNG",
        flaeche: dezimal(z.ganz(84, 250)).dividedBy(2),
        lage: `${etage === 0 ? "EG" : `${etage}. OG`} ${["links", "rechts", "Mitte", "Mitte links", "Mitte rechts", "hinten"][i % proEtage]}`,
      });
    }
    const tiefgarage = h.portfolio === "P1" || z.chance(50);
    for (let i = 0; i < stellplaetze[n]; i++) {
      const garage = !tiefgarage && z.chance(30);
      neueEinheit({
        bezeichnung: `${tiefgarage ? "TG" : "SP"} ${zwei(i + 1)}`, art: "STELLPLATZ",
        flaeche: dezimal(garage ? "18" : "12.5"), lage: tiefgarage ? "Tiefgarage" : garage ? "Garage Hof" : "Außenstellplatz",
      });
    }

    // Mietniveau aus Marktwert und Kaufpreisfaktor: Jahres-Soll = Marktwert ÷ Faktor
    const stellplatzMiete = () => dezimal(z.ganz(h.ort.stellplatz[0], h.ort.stellplatz[1])).toDecimalPlaces(0);
    const sp = einheitenRoh.filter((e) => e.art === "STELLPLATZ").map(() => stellplatzMiete());
    const flaecheGewichtet = einheitenRoh.reduce((s, e) => (e.art === "WOHNUNG" ? s.plus(e.flaeche) : e.art === "GEWERBE" ? s.plus(e.flaeche.times("1.15")) : s), dezimal(0));
    const jahresSoll = bezug.dividedBy(h.faktor);
    const spSumme = sp.reduce((s, x) => s.plus(x), dezimal(0));
    const proM2 = flaecheGewichtet.isZero() ? dezimal(0) : jahresSoll.dividedBy(12).minus(spSumme).dividedBy(flaecheGewichtet);
    let spIndex = 0;
    const marktmieten = einheitenRoh.map((e) => (e.art === "STELLPLATZ" ? sp[spIndex++] : aufCent(e.flaeche.times(proM2).times(e.art === "GEWERBE" ? "1.15" : 1))));

    // Leerstand heute: gesund unter 9 % der Fläche, verteilt auf viele Häuser; Leerstandsfall ca. 18 bis 22 % (steigend seit 2025)
    const leer = einheitenRoh.map((e) => z.chance(e.art === "WOHNUNG" ? 4 : e.art === "GEWERBE" ? 8 : 7));
    const flaecheVon = (i: number) => (einheitenRoh[i].art === "STELLPLATZ" ? dezimal(0) : einheitenRoh[i].flaeche);
    const gesamtFlaeche = einheitenRoh.reduce((s, _, i) => s.plus(flaecheVon(i)), dezimal(0));
    const leerQuote = () => leer.reduce((s, l, i) => (l ? s.plus(flaecheVon(i)) : s), dezimal(0)).dividedBy(gesamtFlaeche).times(100);
    const leerSeit: Array<string | null> = einheitenRoh.map(() => null);
    if (problem === "leerstand") {
      for (const i of z.mische(einheitenRoh.map((_, i) => i).filter((i) => einheitenRoh[i].art !== "STELLPLATZ" && !leer[i]))) {
        if (leerQuote().greaterThanOrEqualTo(z.ganz(16, 19))) break;
        leer[i] = true;
        leerSeit[i] = monatsende(z.ganz(monatsNr("2025-01-01"), monatsNr("2026-10-01")));
      }
    } else {
      // größte leere Einheiten zuerst wieder vermieten, bis die Quote unter 9 % liegt
      const leere = einheitenRoh.map((_, i) => i).filter((i) => leer[i] && einheitenRoh[i].art !== "STELLPLATZ").sort((a, b) => flaecheVon(b).comparedTo(flaecheVon(a)));
      for (const i of leere) {
        if (leerQuote().lessThan(9)) break;
        leer[i] = false;
      }
      // Leerstand auf viele Häuser verteilen: oft eine einzelne leere Wohnung (Mieterwechsel), solange unter 9 %
      const wohnungen = einheitenRoh.map((_, i) => i).filter((i) => einheitenRoh[i].art === "WOHNUNG" && !leer[i]);
      if (!leer.some((l, i) => l && einheitenRoh[i].art !== "STELLPLATZ") && wohnungen.length > 0 && z.chance(60)) {
        const i = z.waehle(wohnungen);
        leer[i] = true;
        if (leerQuote().greaterThanOrEqualTo(9)) leer[i] = false;
      }
    }

    let wohnungsMieter: number[] = [];
    const einheiten: CrEinheit[] = einheitenRoh.map((e, i) => {
      const marktmiete = marktmieten[i];
      const vertraege: CrVertrag[] = [];
      const vertrag = (beginn: string, ende: string | null): CrVertrag => {
        // ältere Verträge liegen unter der heutigen Marktmiete (ca. 0,8 % je Jahr, höchstens 15 %)
        const jahre = 2026 - jahrVon(beginn);
        const abschlag = e.art === "STELLPLATZ" ? 0 : Math.min(15, Math.round(jahre * 0.8));
        const soll = e.art === "STELLPLATZ" ? marktmiete : aufCent(marktmiete.times(100 - abschlag + z.ganz(-4, 4)).dividedBy(100));
        const laufend = ende === null;
        // Minderungen: gesund selten (10 %), im Fall „sinkende Ist-Miete“ bei ca. 30 % der Mieter seit 2025 (15 bis 30 %)
        let minderung = 0;
        let minderungAb: string | null = null;
        let notiz: string | null = null;
        if (laufend && e.art !== "STELLPLATZ" && beginn < "2026-05-01") {
          if (problem === "istmiete" && z.chance(30)) {
            minderung = z.waehle([15, 20, 25, 30]);
            minderungAb = zufallsMonat(z, Math.max(monatsNr("2025-01-01"), monatsNr(beginn) + 1), monatsNr("2026-06-01"));
            notiz = `Mietminderung ${minderung} % seit ${minderungAb.slice(5, 7)}/${minderungAb.slice(0, 4)} (${z.waehle(["Feuchtigkeit im Mauerwerk", "Heizungsausfall", "Schimmel im Bad", "defekte Fenster"])}, Demo)`;
          } else if (z.chance(3)) {
            minderung = 10;
            minderungAb = zufallsMonat(z, Math.max(monatsNr("2025-03-01"), monatsNr(beginn) + 1), monatsNr("2026-09-01"));
            notiz = "Mietminderung 10 % (Feuchtigkeitsschaden, Demo)";
          }
        }
        // Rückstände: gesund höchstens eine Monatsmiete; im Rückstandsfall ca. 25 % mit 2 bis 5 Monatsmieten
        const monateRueckstand = !laufend ? 0 : problem === "rueckstand" ? (z.chance(25) ? z.ganz(2, 5) : z.chance(10) ? 1 : 0) : z.chance(3) ? 1 : 0;
        const rueckstand = soll.times(monateRueckstand);
        const erhoehungMoeglich = laufend && e.art === "WOHNUNG" && beginn < "2023-06-01" && z.chance(60);
        const erhoehung = erhoehungMoeglich ? zufallsMonat(z, Math.max(monatsNr("2023-01-01"), monatsNr(beginn) + 15), monatsNr("2026-10-01")) : null;
        const ist = minderung ? aufCent(soll.times(100 - minderung).dividedBy(100)) : soll;
        return {
          schluessel: `${h.schluessel}-V${String(++vertragNr).padStart(5, "0")}`,
          mieter: -1, beginn, ende, sollMiete: soll, istMiete: ist,
          letzteMieterhoehung: erhoehung && erhoehung <= CR_HEUTE ? erhoehung : null,
          erhoehungProzent: erhoehung && erhoehung <= CR_HEUTE ? z.ganz(5, 10) : null,
          minderungAb, rueckstand, rueckstandStichtag: rueckstand.isZero() ? null : CR_STICHTAG_RUECKSTAND, notiz,
        };
      };
      const neuer = () => (e.art === "GEWERBE" ? neuerMieter(firmenName(strasse), true) : neuerMieter(personName(), false));
      const vorKauf = (bisNr: number) => zufallsMonat(z, Math.max(monatsNr("2004-01-01"), kaufNr - 180), Math.min(bisNr, kaufNr - 1));
      if (leer[i]) {
        // letzter Mieter ausgezogen nach dem Kauf (Leerstandsfall: 2025/2026), selten schon länger leer
        const ende = leerSeit[i] ?? monatsende(z.ganz(Math.max(kaufNr + 2, monatsNr("2024-06-01")), HEUTE_NR - 1));
        const v = vertrag(vorKauf(monatsNr(ende) - 24), ende);
        v.mieter = neuer();
        vertraege.push(v);
      } else {
        // Übernommene Mieter (Beginn vor dem Kauf) werden mit der Haltedauer seltener
        const uebernommen = z.chance(Math.max(25, 100 - Math.round(jahreSeitKauf * 9)));
        const beginn = uebernommen ? vorKauf(kaufNr - 1) : zufallsMonat(z, kaufNr + 1, HEUTE_NR);
        if (!uebernommen) {
          // Vormieter bis kurz vor dem Einzug (0 bis 2 Monate Leerstand dazwischen)
          const ende = monatsende(monatsNr(beginn) - 1 - z.ganz(0, 2));
          const v = vertrag(vorKauf(monatsNr(ende) - 12), ende);
          v.mieter = neuer();
          vertraege.push(v);
        }
        const v = vertrag(beginn, null);
        v.mieter = e.art === "STELLPLATZ" && wohnungsMieter.length > 0 && z.chance(55) ? z.waehle(wohnungsMieter) : neuer();
        if (e.art === "WOHNUNG") wohnungsMieter.push(v.mieter);
        vertraege.push(v);
      }
      return { ...e, marktmiete, erwarteteMiete: leer[i] ? marktmiete : null, vertraege };
    });
    wohnungsMieter = [];

    const baujahr = z.chance(60) ? z.ganz(1890, 1938) : z.chance(60) ? z.ganz(1955, 1979) : z.ganz(1990, 2015);
    return {
      schluessel: h.schluessel, gesellschaft: h.gesellschaft, portfolio: h.portfolio, bezeichnung: `${strasse}, ${h.ort.ort}`, strasse,
      plz: z.waehle(h.ort.plz), ort: h.ort.ort, kaufpreis, kaufdatum: h.kaufdatum, neu: h.neu,
      marktwert: h.marktwert,
      // neu gekaufte Häuser: Wert aus dem Ankaufsgutachten
      marktwertStichtag: h.neu ? monatsende(kaufNr - 2) : CR_STICHTAG_MARKTWERT,
      baujahr, grundstueck: dezimal(Math.round(gesamtFlaeche.toNumber() * z.ganz(35, 70) / 100)),
      bodenwertAnteil: h.portfolio === "P1" ? z.ganz(26, 35) : z.ganz(20, 30),
      luecken: lueckenVon.get(h.schluessel) ?? [],
      einheiten,
    };
  });

  // --- Kredite ---------------------------------------------------------------------
  const kredite: CrKredit[] = [];
  const kontoNr = new Map<string, number>();
  const neuerKredit = (k: {
    gesellschaft: string; bezeichnung: string; haeuser: Array<{ haus: string; anteilProzent: Decimal }>;
    betrag: Decimal; auszahlung: string; variabel?: boolean; tilgungBp?: number; zinsbindungBis?: string; laufzeitJahre?: number;
    notiz?: string; ohneSicherung?: boolean; ohneTilgungsplan?: boolean; luecken: CrLuecke[];
  }) => {
    const bank = z.waehle(CR_BANKEN);
    const lfd = (kontoNr.get(bank.kuerzel) ?? 0) + 1;
    kontoNr.set(bank.kuerzel, lfd);
    const jahr = jahrVon(k.auszahlung);
    const variabel = k.variabel ?? (k.auszahlung >= "2018-01-01" && k.auszahlung < "2024-01-01" && z.chance(12));
    const sollzins = variabel ? null : dezimal(festzinsBp(z, k.auszahlung)).dividedBy(100);
    const marge = variabel ? dezimal(z.ganz(165, 205)).dividedBy(100) : null;
    const tilgung = dezimal(k.tilgungBp ?? (k.auszahlung >= "2022-01-01" ? z.waehle([100, 125, 150]) : z.waehle([150, 175, 200, 225, 250]))).dividedBy(100);
    // Zinsbindung 10 oder 15 Jahre, bei Bedarf verlängert bis mindestens 2029 (keine Warnung bei gesunden Häusern)
    let zinsbindungBis: string | null = null;
    if (!variabel) {
      if (k.zinsbindungBis) zinsbindungBis = k.zinsbindungBis;
      else {
        let bindung = z.waehle([10, 10, 15]);
        while (plusJahreGenau(k.auszahlung, bindung) < "2029-01-01") bindung += 5;
        zinsbindungBis = monatsende(monatsNr(plusJahreGenau(k.auszahlung, bindung)) - 1);
      }
    }
    const laufzeitBis = variabel ? monatsende(monatsNr(plusJahreGenau(k.auszahlung, 10)) - 1) : k.laufzeitJahre ? monatsende(monatsNr(plusJahreGenau(k.auszahlung, k.laufzeitJahre)) - 1) : zinsbindungBis!;
    const ratenbetrag = variabel ? aufCent(k.betrag.times(tilgung).dividedBy(1200)) : aufCent(k.betrag.times(sollzins!.plus(tilgung)).dividedBy(1200));

    // Monatliche Zahlungen am Monatsende ab dem Folgemonat der Auszahlung
    const buchungen: CrBuchung[] = [{ datum: k.auszahlung, art: "AUSZAHLUNG", betrag: k.betrag, saldoNach: k.betrag }];
    const salden: CrKredit["salden"] = [];
    const plan: CrPlanZeile[] = [];
    const ohneAuszuege = k.luecken.includes("kontoauszuege");
    // Sondertilgungsrecht bei etwa einem Drittel der Festzinskredite (eigener Zufall, damit die übrigen Daten gleich bleiben):
    // meist 5 % p. a., teils 10 %; genutzt wird es teilweise (2 bis 4 % im Dezember einzelner Jahre)
    const zs = zufall(`cr-sondertilgung-${k.gesellschaft}-${k.bezeichnung}-${k.auszahlung}`);
    const mitRecht = !variabel && !k.ohneSicherung && k.auszahlung < "2024-01-01" && zs.chance(45);
    const sondertilgung: CrKredit["sondertilgung"] = mitRecht ? { recht: "PROZENT", prozent: dezimal(zs.chance(80) ? 5 : 10) } : { recht: "KEINES" };
    const sonderJahre = new Set(mitRecht ? zs.mische([2022, 2023, 2024, 2025].filter((j) => j > jahrVon(k.auszahlung))).slice(0, zs.ganz(1, 2)) : []);
    let rest = k.betrag;
    const start = monatsNr(k.auszahlung) + 1;
    const planEnde = zinsbindungBis ? monatsNr(zinsbindungBis) : start - 1;
    for (let m = start; m <= Math.max(HEUTE_NR, planEnde); m++) {
      const satz = variabel ? variablerSatz(marge!, m) : sollzins!;
      const zins = aufCent(rest.times(satz).dividedBy(1200));
      const tilg = variabel ? ratenbetrag : ratenbetrag.minus(zins);
      const vorher = rest;
      rest = rest.minus(tilg);
      const tag = monatsende(m);
      if (!variabel && m <= planEnde) plan.push({ faelligAm: tag, zins, tilgung: tilg, rate: zins.plus(tilg), restschuld: rest });
      if (m > HEUTE_NR) continue;
      if (!(ohneAuszuege && tag > "2026-08-31")) {
        buchungen.push({ datum: tag, art: "ZINS", betrag: zins, saldoNach: vorher });
        buchungen.push({ datum: tag, art: "TILGUNG", betrag: tilg, saldoNach: rest });
      }
      if (m % 12 === 11 && sonderJahre.has(Math.floor(m / 12))) {
        const sonder = rundeAuf(k.betrag.times(zs.ganz(2, 4)).dividedBy(100), 1000);
        rest = rest.minus(sonder);
        buchungen.push({ datum: tag, art: "SONDERTILGUNG", betrag: sonder, saldoNach: rest });
      }
      if (m % 12 === 11 && tag <= "2025-12-31") {
        salden.push({ stichtag: tag, betrag: rest, quelleText: `Saldenbestätigung ${bank.name} zum 31.12.${tag.slice(0, 4)}` });
      }
    }
    // Zinssicherung: Cap für gesunde variable Kredite
    const zinssicherung = variabel && !k.ohneSicherung
      ? { art: "CAP" as const, satz: dezimal("3.00"), nominal: k.betrag, beginn: k.auszahlung, ende: monatsende(monatsNr(plusJahreGenau(k.auszahlung, 10)) - 1), praemie: rundeAuf(k.betrag.times(z.ganz(80, 160)).dividedBy(10_000), 100) }
      : null;
    kredite.push({
      schluessel: `CR-K${String(kredite.length + 1).padStart(3, "0")}`, gesellschaft: k.gesellschaft, bezeichnung: k.bezeichnung,
      bank: bank.name, ansprechpartner: bank.ansprechpartner, kreditnummer: `${bank.kuerzel}-${jahr}-${String(1000 + lfd * 7).padStart(5, "0")}`,
      iban: testIban(bank.blz, `${jahr}${String(lfd).padStart(5, "0")}`),
      ursprungsbetrag: k.betrag, auszahlungsdatum: k.auszahlung, zinsArt: variabel ? "VARIABEL" : "FEST", sollzins,
      referenzzins: variabel ? "3M-EURIBOR" : null, marge, zinsbindungBis, laufzeitBis,
      tilgungsart: variabel ? "RATENTILGUNG" : "ANNUITAET", anfaenglicheTilgung: tilgung, ratenbetrag, notiz: k.notiz ?? null,
      haeuser: k.haeuser, buchungen, salden,
      tilgungsplan: variabel || k.ohneTilgungsplan ? null : plan,
      zinssicherung, covenants: [], sondertilgung,
    });
  };
  const runde = (d: Decimal) => rundeAuf(d, 10_000);
  const portfolioVon = (h: CrHaus) => h.portfolio;
  const zweiKandidaten = (p: "P1" | "P2") => haeuser.filter((h) => portfolioVon(h) === p && h.gesellschaft !== "CR1-G01" && !h.neu && !problemVon.get(h.gesellschaft) && h.kaufdatum < "2022-01-01");
  const zweiKredite = new Set([
    ...z.mische(zweiKandidaten("P1")).slice(0, 3).map((h) => h.schluessel),
    ...z.mische(zweiKandidaten("P2")).slice(0, 7).map((h) => h.schluessel),
  ]);

  let ohnePlan = 0;
  for (const g of gesellschaften) {
    const hs = haeuser.filter((h) => h.gesellschaft === g.schluessel);
    if (g.schluessel === "CR1-G01") {
      // ein Portfoliodarlehen über alle 3 Häuser; Anteile nach Marktwert, Summe 100 %
      const summe = hs.reduce((s, h) => s.plus(h.marktwert), dezimal(0));
      const anteile = hs.map((h) => h.marktwert.dividedBy(summe).times(100).toDecimalPlaces(2));
      anteile[0] = dezimal(100).minus(anteile.slice(1).reduce((s, a) => s.plus(a), dezimal(0)));
      const kaufpreise = hs.reduce((s, h) => s.plus(h.kaufpreis), dezimal(0));
      neuerKredit({
        gesellschaft: g.schluessel, bezeichnung: "Portfoliodarlehen (3 Häuser)", haeuser: hs.map((h, i) => ({ haus: h.schluessel, anteilProzent: anteile[i] })),
        betrag: runde(kaufpreise.times(z.ganz(64, 68)).dividedBy(100)), auszahlung: hs[0].kaufdatum, variabel: false, luecken: [],
      });
      continue;
    }
    hs.forEach((h, i) => {
      const zwei = zweiKredite.has(h.schluessel);
      const ltv = g.problem === "dscr" || g.problem === "istmiete" ? 78 : g.problem === "zinsrisiko" ? 75 : g.problem === "ltv" ? z.ganz(68, 72) : h.kaufdatum >= "2022-01-01" ? z.ganz(60, 65) : zwei ? z.ganz(60, 64) : z.ganz(66, 75);
      const basis = {
        gesellschaft: g.schluessel, bezeichnung: `Ankaufsfinanzierung ${h.strasse}`, haeuser: [{ haus: h.schluessel, anteilProzent: dezimal(100) }],
        betrag: runde(h.kaufpreis.times(ltv).dividedBy(100)), auszahlung: h.kaufdatum, luecken: h.luecken,
      };
      if (g.problem === "dscr" || g.problem === "istmiete") neuerKredit({ ...basis, variabel: false, tilgungBp: 300 });
      else if (g.problem === "zinsrisiko") neuerKredit({ ...basis, variabel: true, ohneSicherung: true, tilgungBp: 100 });
      else if (g.problem === "zinsbindung") {
        neuerKredit({
          ...basis, variabel: false, zinsbindungBis: i === 0 ? "2027-03-31" : "2027-06-30", laufzeitJahre: 25,
          notiz: `Zinsbindung endet ${i === 0 ? "31.03.2027" : "30.06.2027"}. Anschlussangebot der Bank vom 10.11.2026: nur variabel, 3M-EURIBOR + 1,95 % (Demo).`,
        });
      } else neuerKredit({ ...basis, variabel: g.problem ? false : undefined });
      if (zwei) {
        // zweiter Kreditvertrag: Modernisierungs- oder Nachfinanzierungsdarlehen bei einer anderen Bank;
        // beim ersten (ohne andere Lücke) liegt der neue Tilgungsplan noch nicht vor
        const ohneTilgungsplan = h.luecken.length === 0 && ohnePlan < 1;
        if (ohneTilgungsplan) {
          ohnePlan++;
          h.luecken.push("tilgungsplan");
        }
        const datumZwei = zufallsMonat(z, Math.max(monatsNr("2021-01-01"), monatsNr(h.kaufdatum) + 18), monatsNr("2024-10-01"));
        neuerKredit({
          gesellschaft: g.schluessel, bezeichnung: `${z.waehle(["Modernisierungsdarlehen", "Nachfinanzierung"])} ${h.strasse}`,
          haeuser: [{ haus: h.schluessel, anteilProzent: dezimal(100) }], betrag: runde(h.marktwert.times(z.ganz(8, 12)).dividedBy(100)),
          auszahlung: datumZwei, variabel: false, ohneTilgungsplan, luecken: h.luecken,
          notiz: ohneTilgungsplan ? "Neuer Tilgungsplan bei der Bank angefordert, liegt noch nicht vor (Demo)." : undefined,
        });
      }
    });
  }

  // --- Investoren und Beteiligungen (je Gesellschaft 100 %) ------------------------
  const investoren: CrInvestor[] = [CR_GMBH, GROSSINVESTOR_P1, HAUPTINVESTOR_P2];
  const pool: CrInvestor[] = POOL.map((p, i) => ({ ...p, schluessel: `I-${String(i + 1).padStart(2, "0")}` }));
  const beteiligungen: CrBeteiligung[] = [];
  const schritt = dezimal("2.5");
  const crAnteil = () => schritt.times(z.ganz(1, 4)); // 2,5 / 5 / 7,5 / 10 %
  const beteilige = (gesellschaft: string, investor: CrInvestor, prozent: Decimal) => beteiligungen.push({ gesellschaft, investor: investor.schluessel, prozent });
  const anzahlBei = (s: string) => beteiligungen.filter((b) => b.investor === s).length;
  /** Pool-Investor mit höchstens einer bisherigen Beteiligung und anderem Prozentsatz als dort */
  const ziehe = (ausser: Set<string>, prozent: Decimal) => {
    const frei = pool.filter((p) => !ausser.has(p.schluessel) && anzahlBei(p.schluessel) < 2 && !beteiligungen.some((b) => b.investor === p.schluessel && b.prozent.equals(prozent)));
    const unbenutzt = frei.filter((p) => anzahlBei(p.schluessel) === 0);
    const i = unbenutzt.length > 0 && !z.chance(30) ? z.waehle(unbenutzt) : z.waehle(frei.length > 0 ? frei : unbenutzt);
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
      // Gruppe aus 4 bis 5 Investoren (mit CR GmbH bis zu 6 Beteiligte)
      const schon = new Set<string>();
      for (const a of teile(z, rest, z.ganz(4, 5), schritt)) beteilige(g.schluessel, ziehe(schon, a), a);
    } else {
      // Einzelinvestor mit 80 bis 87,5 %, Rest an 1 bis 3 kleinere Investoren
      const schon = new Set<string>();
      const haupt = dezimal(z.waehle(["80", "82.5", "85", "87.5"]));
      const uebrig = rest.minus(haupt);
      beteilige(g.schluessel, ziehe(schon, haupt), haupt);
      if (uebrig.greaterThan(0)) {
        const moeglich = uebrig.dividedBy(schritt).toNumber();
        const anzahl = Math.min(moeglich, z.ganz(1, 3));
        for (const a of teile(z, uebrig, anzahl, schritt)) beteilige(g.schluessel, ziehe(schon, a), a);
      }
    }
  }
  investoren.push(...pool.filter((p) => anzahlBei(p.schluessel) > 0));

  // --- Hausverwaltungen ------------------------------------------------------------
  const hausverwaltungen: CrHausverwaltung[] = HAUSVERWALTUNGEN.map((h) => ({ ...h, haeuser: [] }));
  haeuser.forEach((h, i) => {
    const hv = hausverwaltungen[["Hamburg", "Bremen", "Kiel", "Hannover", "Berlin", "Potsdam", "Braunschweig", "Münster"].includes(h.ort) ? 0
      : ["Frankfurt am Main", "Wiesbaden", "Mainz", "Darmstadt", "Köln", "Bonn", "Düsseldorf"].includes(h.ort) ? 1
      : ["München", "Stuttgart", "Nürnberg", "Augsburg", "Regensburg", "Karlsruhe", "Mannheim", "Freiburg im Breisgau"].includes(h.ort) ? 2 : 3];
    // jedes 15. Haus ohne Hausverwaltung (Selbstverwaltung)
    if (i % 15 !== 14) hv.haeuser.push({ haus: h.schluessel, von: h.kaufdatum });
  });

  // Mietentwicklung vor heute (eigener Zufall je Vertrag, heutige Mieten bleiben gleich)
  ergaenzeMietentwicklung(haeuser);

  return { portfolios, gesellschaften, haeuser, mieter, kredite, investoren, beteiligungen, hausverwaltungen };
}
