/**
 * Schreibt die Testdateien für den KI-Import nach testdaten/ki-import/ (nicht im Seed verwendet).
 * Alle Dokumente sind als DEMO gekennzeichnet; Namen, Firmen, Banken und Zahlen sind erfunden.
 *
 * Fall: Die neue Gesellschaft „CR Lindenquartier GmbH & Co. KG“ kauft das Haus „Am Lindengarten 12“
 * in Augsburg und finanziert es bei der Nordbank Hamburg AG (Demo). Die Zahlen passen zueinander:
 * Kaufpreis 9.450.000 €, Darlehen 6.300.000 € (LTV 66,7 %), Jahresnettokaltmiete 378.000 € (Faktor 25).
 *
 * Start: `npm run testdaten:ki-import`
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { aufCent, Decimal, dezimal } from "../src/lib/geld";
import { zipPuffer } from "../src/lib/zip";
import { demoPdf } from "../prisma/testdaten/demo-pdf";
import { testIban } from "../prisma/testdaten/hilfen";
import { EINSCHLEUS_MAIL, EINSCHLEUS_PDF, EINSPIEL_BEISPIELE } from "../prisma/testdaten/einspiel-beispiele";

const ZIEL = path.join(process.cwd(), "testdaten", "ki-import");
const DATUM = new Date("2026-11-30T09:00:00Z");

const euro = (d: Decimal) =>
  `${d.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, "#").replace(".", ",").replace(/#/g, ".")} €`;
const prozent = (text: string) => `${text.replace(".", ",")} %`;

const GESELLSCHAFT = "CR Lindenquartier GmbH & Co. KG";
const KOMPLEMENTAER = "CR Lindenquartier Verwaltungs GmbH";
const REGISTER = "HRA 48213";
const GERICHT = "Amtsgericht Musterstadt (Demo)";
const SITZ = "Augsburg";
const HAUS = "Am Lindengarten 12, 86150 Augsburg";
const BANK = "Nordbank Hamburg AG (Demo)";
const NOTAR = "Dr. Reinhold Fichtner (Demo), Notar in Augsburg";

/** Kommanditisten mit Pflichteinlage; Summe genau 100 % */
const KOMMANDITISTEN: { name: string; art: string; anschrift: string; prozent: string }[] = [
  { name: "CR GmbH", art: "Unternehmen", anschrift: "Hamburg", prozent: "10" },
  { name: "Stiftung Lerchenfeld (Demo)", art: "Stiftung", anschrift: "Regensburg", prozent: "40" },
  { name: "Dr. Ilka Sommerfeld", art: "Privatperson", anschrift: "Augsburg", prozent: "25" },
  { name: "Bergkamm Beteiligungs GmbH (Demo)", art: "Unternehmen", anschrift: "München", prozent: "25" },
];
const EIGENKAPITAL = dezimal("3600000");

const KAUFPREIS = dezimal("9450000");
const DARLEHEN = dezimal("6300000");
const ZINS = dezimal("3.45");
const TILGUNG = dezimal("2.00");
const AUSZAHLUNG = "15.01.2027";
const ZINSBINDUNG_BIS = "31.01.2037";

function gesellschaftsvertrag(): string[] {
  const summe = KOMMANDITISTEN.reduce((s, k) => s.plus(k.prozent), dezimal(0));
  if (!summe.equals(100)) throw new Error("Beteiligungen ergeben nicht 100 %");
  return [
    `Gesellschaftsvertrag der ${GESELLSCHAFT}`,
    `Urkundenrolle Nr. 2214/2026 vom 02.11.2026, ${NOTAR}`,
    "",
    "§ 1 Firma, Sitz",
    `(1) Die Firma der Gesellschaft lautet ${GESELLSCHAFT}.`,
    `(2) Sitz der Gesellschaft ist ${SITZ}.`,
    "",
    "§ 2 Gegenstand",
    "Gegenstand des Unternehmens ist der Erwerb, das Halten, die Vermietung und die Verwaltung von Wohn- und Gewerbeimmobilien, insbesondere des Grundbesitzes Am Lindengarten 12 in Augsburg.",
    "",
    "§ 3 Gesellschafter, Kapital",
    `(1) Persönlich haftende Gesellschafterin ist die ${KOMPLEMENTAER} mit Sitz in ${SITZ}. Sie ist am Kapital nicht beteiligt und leistet keine Einlage.`,
    `(2) Kommanditisten sind (Pflichteinlage insgesamt ${euro(EIGENKAPITAL)}):`,
    ...KOMMANDITISTEN.map((k) => {
      const einlage = aufCent(EIGENKAPITAL.times(k.prozent).dividedBy(100));
      const haft = aufCent(einlage.dividedBy(100));
      return `    - ${k.name} (${k.art}, ${k.anschrift}): Beteiligung ${prozent(k.prozent)}, Pflichteinlage ${euro(einlage)}, Hafteinlage ${euro(haft)}`;
    }),
    `    Summe der Beteiligungen: ${prozent(summe.toFixed(0))}`,
    "(3) Die Pflichteinlagen sind zu 50 % bis zum 20.12.2026 und zu 50 % bis zum 10.01.2027 auf das Konto der Gesellschaft einzuzahlen.",
    `    Konto der Gesellschaft: ${testIban("99990110", "4821300")} bei der ${BANK}`,
    "",
    "§ 4 Geschäftsjahr",
    "Das Geschäftsjahr ist das Kalenderjahr. Das erste Geschäftsjahr ist ein Rumpfgeschäftsjahr bis zum 31.12.2026.",
    "",
    "§ 5 Geschäftsführung und Vertretung",
    `Zur Geschäftsführung und Vertretung ist allein die ${KOMPLEMENTAER} berechtigt und verpflichtet. Geschäftsführerin der Komplementärin ist Frau Annika Feldtmann (Demo).`,
    "",
    "§ 6 Gesellschafterbeschlüsse",
    "Beschlüsse werden mit einfacher Mehrheit der abgegebenen Stimmen gefasst. Je volle 1.000 € Pflichteinlage gewähren eine Stimme. Änderungen dieses Vertrags, der Verkauf des Grundbesitzes und die Aufnahme neuer Darlehen über 500.000 € bedürfen einer Mehrheit von 75 %.",
    "",
    "§ 7 Ergebnisverteilung und Entnahmen",
    "Gewinn und Verlust werden im Verhältnis der Beteiligungen nach § 3 Abs. 2 verteilt. Ausschüttungen beschließt die Gesellschafterversammlung, soweit Liquidität und Darlehensauflagen (Covenants) es zulassen.",
    "",
    "§ 8 Verfügungen über Gesellschaftsanteile",
    "Verfügungen über Gesellschaftsanteile bedürfen der Zustimmung der Komplementärin. Den übrigen Kommanditisten steht ein Vorkaufsrecht im Verhältnis ihrer Beteiligungen zu.",
    "",
    "§ 9 Dauer, Kündigung",
    "Die Gesellschaft ist auf unbestimmte Zeit errichtet. Eine ordentliche Kündigung ist frühestens zum 31.12.2036 mit einer Frist von 12 Monaten möglich.",
    "",
    "Augsburg, 02.11.2026",
    "Unterschriften: CR Lindenquartier Verwaltungs GmbH, CR GmbH, Stiftung Lerchenfeld (Demo), Dr. Ilka Sommerfeld, Bergkamm Beteiligungs GmbH (Demo)",
  ];
}

function handelsregisterauszug(): string[] {
  return [
    `${GERICHT}, Handelsregister Abteilung A, ${REGISTER}`,
    "Wiedergabe des aktuellen Registerinhalts, Abruf vom 30.11.2026",
    "",
    "1. Anzahl der bisherigen Eintragungen: 1",
    `2. a) Firma: ${GESELLSCHAFT}`,
    `   b) Sitz: ${SITZ}`,
    "   c) Gegenstand: Erwerb, Halten, Vermietung und Verwaltung von Wohn- und Gewerbeimmobilien",
    "3. Allgemeine Vertretungsregelung: Jeder persönlich haftende Gesellschafter vertritt die Gesellschaft allein.",
    `   Persönlich haftende Gesellschafterin: ${KOMPLEMENTAER}, ${SITZ} (${GERICHT}, HRB 77105)`,
    "   Befreit von den Beschränkungen des § 181 BGB.",
    "4. Prokura: keine",
    "5. a) Rechtsform: Kommanditgesellschaft",
    "   b) Kommanditisten mit Hafteinlage:",
    ...KOMMANDITISTEN.map((k) => {
      const haft = aufCent(EIGENKAPITAL.times(k.prozent).dividedBy(100).dividedBy(100));
      return `      - ${k.name}, ${k.anschrift}: ${euro(haft)}`;
    }),
    "6. Tag der Eintragung: 16.11.2026",
    "",
    "Hinweis: Die Beteiligungsquoten stehen im Gesellschaftsvertrag, nicht im Handelsregister. Die Hafteinlage beträgt je Kommanditist 1 % der Pflichteinlage.",
  ];
}

/** Monatliche Annuität mit Zins und Tilgung in % p. a. auf den Ursprungsbetrag */
function tilgungsplan(): { zeilen: string[]; rate: Decimal; restschuldEnde: Decimal } {
  const rate = aufCent(DARLEHEN.times(ZINS.plus(TILGUNG)).dividedBy(1200));
  let saldo = DARLEHEN;
  const zeilen = ["Jahr | Zinsen | Tilgung | Restschuld 31.12. (Ende Zinsbindung: 31.01.2037)"];
  // Erste Rate am 28.02.2027, letzte in der Zinsbindung am 31.01.2037
  let jahr = 2027;
  let zinsJahr = dezimal(0);
  let tilgungJahr = dezimal(0);
  for (let monat = 2; ; monat++) {
    const aktJahr = 2027 + Math.floor((monat - 1) / 12);
    const aktMonat = ((monat - 1) % 12) + 1;
    if (aktJahr !== jahr) {
      zeilen.push(`${jahr} | ${euro(zinsJahr)} | ${euro(tilgungJahr)} | ${euro(saldo)}`);
      jahr = aktJahr;
      zinsJahr = dezimal(0);
      tilgungJahr = dezimal(0);
    }
    const zins = aufCent(saldo.times(ZINS).dividedBy(1200));
    const tilgung = rate.minus(zins);
    saldo = saldo.minus(tilgung);
    zinsJahr = zinsJahr.plus(zins);
    tilgungJahr = tilgungJahr.plus(tilgung);
    if (aktJahr === 2037 && aktMonat === 1) {
      zeilen.push(`${jahr} (bis 31.01.) | ${euro(zinsJahr)} | ${euro(tilgungJahr)} | ${euro(saldo)}`);
      break;
    }
  }
  return { zeilen, rate, restschuldEnde: saldo };
}

function kreditvertrag(): string[] {
  const plan = tilgungsplan();
  return [
    `Darlehensvertrag Nr. NBH-2026-04821 zwischen der ${BANK}, Fleetufer 90 (Demo), Hamburg (Darlehensgeberin), und der ${GESELLSCHAFT}, ${SITZ} (Darlehensnehmerin)`,
    "Ansprechpartner der Bank: Jasper Wendeborn (Demo), Firmenkunden Immobilien",
    "",
    "1. Darlehensbetrag und Zweck",
    `Darlehensbetrag: ${euro(DARLEHEN)} (Annuitätendarlehen) zur Finanzierung des Erwerbs des Grundbesitzes ${HAUS}, Kaufpreis ${euro(KAUFPREIS)}.`,
    `Beleihungsauslauf bei Auszahlung (LTV): ${prozent("66.7")} des Kaufpreises.`,
    "",
    "2. Auszahlung",
    `Auszahlung voraussichtlich am ${AUSZAHLUNG} direkt an den Verkäufer bzw. das Notaranderkonto, nach Eintragung der Grundschuld und Nachweis des Eigenkapitals von 3.600.000,00 €.`,
    `Darlehenskonto: ${testIban("99990110", "4821301")}`,
    "",
    "3. Zins",
    `Sollzins fest ${prozent(ZINS.toFixed(2))} p. a. bis zum ${ZINSBINDUNG_BIS} (Zinsbindung 10 Jahre). Effektiver Jahreszins: 3,51 %.`,
    "Bereitstellungszins 0,25 % pro Monat ab dem 4. Monat nach Vertragsschluss für nicht abgerufene Beträge.",
    "Nach Ende der Zinsbindung macht die Bank ein Angebot für eine Anschlussfinanzierung; ohne Einigung ist die Restschuld fällig.",
    "",
    "4. Tilgung und Rate",
    `Anfängliche Tilgung ${prozent(TILGUNG.toFixed(2))} p. a. zuzüglich ersparter Zinsen. Monatliche Rate (Zins und Tilgung): ${euro(plan.rate)}, erstmals am 28.02.2027, jeweils zum Monatsende.`,
    "Sondertilgungen bis 5 % des Darlehensbetrags je Kalenderjahr sind kostenfrei möglich.",
    "",
    "5. Gebühren",
    "Bearbeitungsentgelt: 0,30 % des Darlehensbetrags (18.900,00 €), fällig bei Auszahlung. Kontoführung: 25,00 € je Quartal.",
    "",
    "6. Sicherheiten",
    `a) Buchgrundschuld über ${euro(DARLEHEN)} nebst 15 % Jahreszinsen und 10 % einmaliger Nebenleistung im ersten Rang am Grundbesitz ${HAUS}, Grundbuch von Augsburg Blatt 31544 (Demo), Flurstück 2271/4`,
    "b) Abtretung sämtlicher Miet- und Pachtforderungen aus dem Beleihungsobjekt (stille Zession)",
    "c) Abtretung der Ansprüche aus der Gebäudeversicherung, Sicherungsschein zugunsten der Bank",
    "d) Verpfändung des Mietkautionskontos ist nicht vereinbart",
    "",
    "7. Auflagen (Covenants)",
    "a) Beleihungsauslauf (LTV = Darlehensstand ÷ Marktwert laut aktuellem Gutachten) höchstens 70 %, Prüfung jährlich zum 31.12., erstmals 31.12.2027",
    "b) Schuldendienstdeckungsgrad (DSCR = Jahresnettokaltmiete ÷ Kapitaldienst der letzten 12 Monate) mindestens 1,20, Prüfung jährlich zum 31.12., erstmals 31.12.2027",
    "c) Ausschüttungssperre: Ausschüttungen nur bei DSCR mindestens 1,30 und ohne Zahlungsrückstand",
    "d) Berichtspflichten: Jahresabschluss bis 30.06. des Folgejahres, Mieterliste halbjährlich, Gutachten mindestens alle 3 Jahre",
    "Bei Verletzung kann die Bank zusätzliche Sicherheiten oder eine Sondertilgung verlangen (Heilungsfrist 3 Monate).",
    "",
    "8. Tilgungsplan (Anlage 1, Jahresübersicht)",
    ...plan.zeilen,
    `Restschuld zum Ende der Zinsbindung: ${euro(plan.restschuldEnde)}`,
    "",
    "Hamburg/Augsburg, 20.11.2026",
    `Unterschriften: ${BANK}; ${GESELLSCHAFT}, vertreten durch die ${KOMPLEMENTAER}`,
  ];
}

const KAUF_EINHEITEN = [
  { art: "Wohnungen", anzahl: 32, flaeche: "2380", miete: "26250" },
  { art: "Gewerbeeinheiten (Laden, Praxis)", anzahl: 2, flaeche: "260", miete: "3600" },
  { art: "Tiefgaragenstellplätze", anzahl: 18, flaeche: null, miete: "1650" },
];

function kaufvertrag(): string[] {
  const monat = KAUF_EINHEITEN.reduce((s, e) => s.plus(e.miete), dezimal(0));
  const jahr = monat.times(12);
  const faktor = KAUFPREIS.dividedBy(jahr);
  if (!jahr.equals(378000)) throw new Error("Jahresnettokaltmiete passt nicht zum Kaufpreisfaktor");
  return [
    "Kaufvertrag über Grundbesitz (Wohn- und Geschäftshaus)",
    `Urkundenrolle Nr. 2398/2026 vom 25.11.2026, ${NOTAR}`,
    "",
    "Erschienen sind:",
    "1. Brunnwald Grundbesitz GmbH (Demo), Nürnberg, vertreten durch den Geschäftsführer Herrn Tobias Ranzinger (Demo) – Verkäuferin –",
    `2. ${GESELLSCHAFT}, ${SITZ}, ${GERICHT} ${REGISTER}, vertreten durch die ${KOMPLEMENTAER} – Käuferin –`,
    "",
    "§ 1 Grundbuchstand",
    "Grundbuch von Augsburg Blatt 31544 (Demo), Gemarkung Augsburg, Flurstück 2271/4, Gebäude- und Freifläche, Am Lindengarten 12, Grundstücksgröße 1.650 m².",
    "Abteilung II: lastenfrei. Abteilung III: Grundschuld über 4.000.000 € der Verkäuferin, wird aus dem Kaufpreis abgelöst.",
    "",
    "§ 2 Kaufgegenstand",
    `Wohn- und Geschäftshaus ${HAUS}, Baujahr 1994, Modernisierung Heizung 2019, Energieausweis vorhanden (Endenergiebedarf 112 kWh/(m²·a)).`,
    "Vermietungsstand laut Mieterliste vom 31.10.2026 (Anlage 2):",
    ...KAUF_EINHEITEN.map((e) => `    - ${e.anzahl} ${e.art}${e.flaeche ? `, ${e.flaeche} m²` : ""}, Nettokaltmiete monatlich ${euro(dezimal(e.miete))}`),
    `    Nettokaltmiete monatlich gesamt ${euro(monat)}, Jahresnettokaltmiete ${euro(jahr)}; Leerstand: 1 Wohnung (58 m²) seit 01.09.2026`,
    "",
    "§ 3 Kaufpreis",
    `(1) Der Kaufpreis beträgt ${euro(KAUFPREIS)} (Kaufpreisfaktor ${faktor.toFixed(1).replace(".", ",")}-fach der Jahresnettokaltmiete).`,
    "(2) Davon entfallen 2.050.000 € auf Grund und Boden und 7.400.000 € auf das Gebäude.",
    "(3) Fälligkeit: 14 Tage nach Mitteilung des Notars über Vormerkung, Lastenfreistellung und Verzicht auf das gemeindliche Vorkaufsrecht, frühestens am 15.01.2027.",
    "",
    "§ 4 Besitzübergang",
    "Besitz, Nutzen und Lasten gehen am Ersten des Monats nach Kaufpreiszahlung über, voraussichtlich am 01.02.2027. Ab diesem Tag stehen die Mieten der Käuferin zu.",
    "Die Käuferin tritt in alle bestehenden Mietverträge ein. Mietsicherheiten (Kautionen insgesamt 71.400 €) werden übertragen.",
    "",
    "§ 5 Sachmängel, Garantien",
    "Verkauf wie besichtigt unter Ausschluss der Sachmängelhaftung, außer bei Vorsatz. Die Verkäuferin garantiert die Richtigkeit der Mieterliste und dass keine Mietrückstände über einer Monatsmiete bestehen.",
    "",
    "§ 6 Finanzierungsvollmacht",
    `Die Verkäuferin bevollmächtigt die Käuferin, den Grundbesitz bereits vor Eigentumsumschreibung mit einer Grundschuld bis ${euro(DARLEHEN)} zugunsten der ${BANK} zu belasten.`,
    "",
    "§ 7 Kosten",
    "Notar- und Grundbuchkosten sowie die Grunderwerbsteuer (3,5 % in Bayern, 330.750,00 €) trägt die Käuferin. Maklerprovision fällt nicht an.",
    "",
    "Vorgelesen, genehmigt und unterschrieben.",
  ];
}

function mieterlisteCsv(): string {
  const zeilen = ["Einheit;Art;Mieter;Fläche m²;Nettokaltmiete;Mietbeginn"];
  const namen = ["Leonie Brandauer", "Malte Ostendorf", "Selin Karabulut", "Henrik Waldmeyer", "Paula Riedinger", "Jonas Kettler", "Mira Lindqvist", "Felix Ambrosius"];
  for (let i = 0; i < 8; i++) {
    const flaeche = 58 + i * 7;
    zeilen.push(`WE ${String(i + 1).padStart(2, "0")};Wohnung;${i === 3 ? "leer" : namen[i]};${flaeche};${i === 3 ? "" : (flaeche * 11.2).toFixed(2).replace(".", ",")};${i === 3 ? "" : `01.0${(i % 9) + 1}.20${16 + i}`}`);
  }
  zeilen.push("…;;;;;", "Summe (Auszug, vollständige Liste als Anlage 2 zum Kaufvertrag);;;;;");
  return zeilen.join("\r\n") + "\r\n";
}

async function main() {
  await mkdir(ZIEL, { recursive: true });
  const dateien: { name: string; titel: string; zeilen: string[] }[] = [
    { name: "gruendung-gesellschaftsvertrag-cr-lindenquartier.pdf", titel: `Gesellschaftsvertrag ${GESELLSCHAFT}`, zeilen: gesellschaftsvertrag() },
    { name: "gruendung-handelsregisterauszug-cr-lindenquartier.pdf", titel: `Handelsregisterauszug ${REGISTER} ${GESELLSCHAFT}`, zeilen: handelsregisterauszug() },
    { name: "kreditvertrag-nordbank-cr-lindenquartier.pdf", titel: "Darlehensvertrag NBH-2026-04821", zeilen: kreditvertrag() },
    { name: "kaufvertrag-am-lindengarten-12.pdf", titel: "Kaufvertrag Am Lindengarten 12, Augsburg", zeilen: kaufvertrag() },
  ];
  const pdfs = new Map<string, Uint8Array>();
  for (const d of dateien) {
    const { bytes } = await demoPdf(d.titel, d.zeilen);
    pdfs.set(d.name, bytes);
    await writeFile(path.join(ZIEL, d.name), bytes);
  }

  // Gemischte ZIP-Datei: PDFs verschiedener Art, eine CSV, eine Textnotiz, ein Unterordner und eine doppelte Datei
  const energie = await demoPdf("Energieausweis Am Lindengarten 12", [
    "Energieausweis für Wohngebäude gemäß GEG (Demo), gültig bis 14.03.2031",
    "Gebäude: Am Lindengarten 12, 86150 Augsburg, Baujahr 1994, 32 Wohnungen",
    "Endenergiebedarf: 112 kWh/(m²·a), Primärenergiebedarf: 124 kWh/(m²·a), Effizienzklasse D",
    "Wesentlicher Energieträger: Erdgas (Brennwertkessel 2019)",
  ]);
  const versicherung = await demoPdf("Versicherungsschein Gebäudeversicherung 2027", [
    "Versicherungsschein Nr. GV-7781-2027 (Demo), Weidenau Versicherung AG (Demo)",
    `Versicherungsnehmerin: ${GESELLSCHAFT}`,
    "Versichertes Gebäude: Am Lindengarten 12, 86150 Augsburg",
    "Gebäudeversicherung (Feuer, Leitungswasser, Sturm/Hagel, Elementar), Versicherungssumme gleitender Neuwert",
    "Jahresbeitrag 2027: 14.820,00 €, Versicherungsjahr 01.02.2027 bis 31.01.2028",
    `Sicherungsschein zugunsten der ${BANK} ausgestellt`,
  ]);
  const grundbuch = await demoPdf("Grundbuchauszug Augsburg Blatt 31544", [
    "Amtsgericht Musterstadt (Demo) – Grundbuchamt, Grundbuch von Augsburg Blatt 31544 (Demo)",
    "Bestandsverzeichnis: Gemarkung Augsburg, Flurstück 2271/4, Gebäude- und Freifläche, Am Lindengarten 12, 1.650 m²",
    "Abteilung I: Brunnwald Grundbesitz GmbH (Demo), Nürnberg",
    "Abteilung II: keine Eintragungen; Auflassungsvormerkung für CR Lindenquartier GmbH & Co. KG beantragt",
    "Abteilung III: Grundschuld 4.000.000 € für Volksbank Mittelfeld eG (Demo) – Löschung bewilligt",
  ]);
  const notiz = [
    "Notiz zum Ankauf Am Lindengarten 12 (DEMO, alle Angaben erfunden)",
    "",
    "- Besichtigung am 14.10.2026 mit Hausverwaltung Lechtal (Demo)",
    "- Dach 2011 erneuert, Fenster teilweise 1994 (Austausch einplanen, ca. 180.000 €)",
    "- Gutachten der Bank steht noch aus, Termin Gutachter Ende Dezember",
    "- Leerstehende Wohnung WE 04 renovieren, danach Neuvermietung zu ca. 12,50 €/m²",
    "",
  ].join("\n");
  const enc = new TextEncoder();
  const eintraege: [string, Uint8Array, boolean][] = [
    ["Ankauf Lindenquartier/Kaufvertrag Am Lindengarten 12.pdf", pdfs.get("kaufvertrag-am-lindengarten-12.pdf")!, false],
    ["Ankauf Lindenquartier/Grundbuchauszug Blatt 31544.pdf", grundbuch.bytes, false],
    ["Ankauf Lindenquartier/Energieausweis.pdf", energie.bytes, false],
    ["Ankauf Lindenquartier/Mieterliste 10-2026 (Auszug).csv", enc.encode(mieterlisteCsv()), true],
    ["Ankauf Lindenquartier/Notiz Besichtigung.txt", enc.encode(notiz), true],
    ["Finanzierung/Darlehensvertrag NBH-2026-04821.pdf", pdfs.get("kreditvertrag-nordbank-cr-lindenquartier.pdf")!, false],
    ["Finanzierung/Versicherungsschein 2027.pdf", versicherung.bytes, false],
    ["Gesellschaft/Gesellschaftsvertrag.pdf", pdfs.get("gruendung-gesellschaftsvertrag-cr-lindenquartier.pdf")!, false],
    ["Gesellschaft/HR-Auszug HRA 48213.pdf", pdfs.get("gruendung-handelsregisterauszug-cr-lindenquartier.pdf")!, false],
    // doppelt (gleicher Inhalt, anderer Name): Der Import soll das Duplikat erkennen
    ["Gesellschaft/Kopie von Gesellschaftsvertrag.pdf", pdfs.get("gruendung-gesellschaftsvertrag-cr-lindenquartier.pdf")!, false],
  ];
  const zip = await zipPuffer(eintraege.map(([pfad, inhalt, komprimieren]) => ({ pfad, datum: DATUM, komprimieren, inhalt: async () => inhalt })));
  await writeFile(path.join(ZIEL, "gemischt-unterlagen-lindenquartier.zip"), zip);
  // Beispieldateien je Art für „Daten einspielen“ (dieselben, an denen test/einspielen.test.ts die Erkennung prüft)
  const einspielen = path.join(ZIEL, "einspielen");
  await mkdir(einspielen, { recursive: true });
  for (const b of EINSPIEL_BEISPIELE) {
    const i = b.inhalt;
    let bytes: Uint8Array;
    if (i.typ === "pdf") bytes = (await demoPdf(i.titel, i.zeilen)).bytes;
    else if (i.typ === "xlsx") {
      const { default: ExcelJS } = await import("exceljs");
      const mappe = new ExcelJS.Workbook();
      for (const [name, zeilen] of Object.entries(i.blaetter)) {
        const blatt = mappe.addWorksheet(name);
        for (const z of zeilen) blatt.addRow(z);
      }
      bytes = new Uint8Array(await mappe.xlsx.writeBuffer());
    } else bytes = enc.encode(i.text);
    await writeFile(path.join(einspielen, b.datei), bytes);
  }
  await writeFile(path.join(einspielen, EINSCHLEUS_PDF.datei), (await demoPdf(EINSCHLEUS_PDF.titel, EINSCHLEUS_PDF.zeilen)).bytes);
  await writeFile(path.join(einspielen, "mail-mit-einschleusung.eml"), enc.encode(EINSCHLEUS_MAIL));
  console.log(`${EINSPIEL_BEISPIELE.length + 2} Beispieldateien für „Daten einspielen“ in ${path.relative(process.cwd(), einspielen)} geschrieben.`);
  console.log(`${dateien.length} PDFs und 1 ZIP-Datei (${eintraege.length} Dateien) in ${path.relative(process.cwd(), ZIEL)} geschrieben.`);
}

main().catch((fehler) => {
  console.error(fehler);
  process.exit(1);
});
