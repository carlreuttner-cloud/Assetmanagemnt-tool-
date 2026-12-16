/**
 * CR Demo: vier früher gekaufte und bereits verkaufte Häuser für den Reiter „Verkaufte Häuser“. Sie zählen
 * heute nicht mehr zum Bestand (Verkaufsdatum liegt in der Vergangenheit), daher ändern sich die heutigen
 * Kennzahlen nicht. In der Stichtags-Ansicht vor dem Verkauf sind sie mit Mieterlisten, Verkehrswerten,
 * Bewirtschaftungskosten und Investitionen ganz normal dabei. Ein Haus hat bewusst eine Lücke (Kreditablöse
 * unbekannt), damit „unbekannt“ mit Link zum Nachtragen zu sehen ist.
 *
 * Läuft als letzter Schritt des CR-Seeds, damit keine früheren Schritte (z. B. Kosten je Haus nach Index)
 * andere Häuser wählen. Deterministisch, ohne Zufall.
 */
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { demoBewirtschaftung } from "./ertrag";

const tag = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const geld = (x: number) => x.toFixed(2);
const runde = (x: number, auf: number) => Math.round(x / auf) * auf;

interface Verkauf {
  bezeichnung: string;
  strasse: string;
  plz: string;
  ort: string;
  /** Index der Gesellschaft in der nach Namen sortierten Liste (ohne Demo-Szenarien) */
  gesellschaft: number;
  wohnungen: number;
  gewerbe: number;
  /** Nettokaltmiete je m² und Monat beim Kauf (Wohnen) */
  qmMiete: number;
  steigerung: number;
  kaufdatum: string;
  kauffaktor: number;
  /** Grunderwerbsteuer + Notar/Grundbuch in Prozent */
  nebenkostenProzent: number;
  verkaufsdatum: string;
  verkaufsfaktor: number;
  /** Bewertung zum letzten 31.12. vor dem Verkauf als Faktor auf die Jahresmiete */
  bewertungsfaktor: number;
  verkaufskostenProzent: number;
  /** Anteil des Kaufpreises, der finanziert war (null = Ablöse unbekannt) */
  beleihung: number | null;
  vorfaelligkeit: number;
  kaeufer: string;
  urNr: string;
  bank: string;
}

const VERKAEUFE: Verkauf[] = [
  {
    bezeichnung: "Wandsbeker Chaussee 212", strasse: "Wandsbeker Chaussee 212", plz: "22089", ort: "Hamburg", gesellschaft: 0,
    wohnungen: 12, gewerbe: 1, qmMiete: 10.4, steigerung: 0.024, kaufdatum: "2016-04-01", kauffaktor: 21.5, nebenkostenProzent: 6.0,
    verkaufsdatum: "2023-07-01", verkaufsfaktor: 25.0, bewertungsfaktor: 24.0, verkaufskostenProzent: 3.6, beleihung: 0.62, vorfaelligkeit: 41_800,
    kaeufer: "Hanseatische Wohnwerte GmbH", urNr: "UR-Nr. 1187/2023 Notar Dr. Brandt, Hamburg", bank: "Hamburger Sparkasse",
  },
  {
    bezeichnung: "Georg-Schwarz-Straße 88", strasse: "Georg-Schwarz-Straße 88", plz: "04177", ort: "Leipzig", gesellschaft: 3,
    wohnungen: 9, gewerbe: 1, qmMiete: 6.2, steigerung: 0.028, kaufdatum: "2018-10-01", kauffaktor: 19.0, nebenkostenProzent: 5.0,
    verkaufsdatum: "2024-12-31", verkaufsfaktor: 20.5, bewertungsfaktor: 21.0, verkaufskostenProzent: 3.0, beleihung: 0.55, vorfaelligkeit: 0,
    kaeufer: "Mitteldeutsche Bestandsimmobilien AG", urNr: "UR-Nr. 2210/2024 Notarin Köhler, Leipzig", bank: "Sparkasse Leipzig",
  },
  {
    bezeichnung: "Holtenauer Straße 41", strasse: "Holtenauer Straße 41", plz: "24105", ort: "Kiel", gesellschaft: 6,
    wohnungen: 8, gewerbe: 0, qmMiete: 9.1, steigerung: 0.019, kaufdatum: "2020-07-01", kauffaktor: 24.5, nebenkostenProzent: 8.0,
    verkaufsdatum: "2025-10-01", verkaufsfaktor: 20.0, bewertungsfaktor: 21.5, verkaufskostenProzent: 3.2, beleihung: 0.65, vorfaelligkeit: 23_600,
    kaeufer: "Familie Petersen (privat)", urNr: "UR-Nr. 940/2025 Notar Jessen, Kiel", bank: "Förde Sparkasse",
  },
  {
    bezeichnung: "Am Dobben 7", strasse: "Am Dobben 7", plz: "28203", ort: "Bremen", gesellschaft: 9,
    wohnungen: 6, gewerbe: 0, qmMiete: 7.8, steigerung: 0.021, kaufdatum: "2017-02-01", kauffaktor: 20.0, nebenkostenProzent: 6.5,
    verkaufsdatum: "2025-04-01", verkaufsfaktor: 22.0, bewertungsfaktor: 22.5, verkaufskostenProzent: 3.4, beleihung: null, vorfaelligkeit: 0,
    kaeufer: "Weserland Immobilien GmbH & Co. KG", urNr: "UR-Nr. 412/2025 Notar Dr. Hagedorn, Bremen", bank: "Bremer Landesbank",
  },
];

const NAMEN = ["Albers", "Brandt", "Claussen", "Dietrich", "Ehlers", "Friedrichs", "Gerdes", "Hansen", "Iversen", "Jürgens", "Kröger", "Lorenzen", "Meyer", "Nissen", "Ohlsen", "Paulsen", "Quast", "Rehder"];

/** Monatsenden ab dem Monat des Kaufs bis vor den Verkauf. */
function monatsenden(von: string, bis: string): string[] {
  const aus: string[] = [];
  let j = Number(von.slice(0, 4));
  let m = Number(von.slice(5, 7));
  for (;;) {
    const ende = new Date(Date.UTC(j, m, 0)).toISOString().slice(0, 10);
    if (ende >= bis) break;
    aus.push(ende);
    m++;
    if (m > 12) {
      m = 1;
      j++;
    }
  }
  return aus;
}

const jahreSeit = (von: string, bis: string) => (Date.parse(bis) - Date.parse(von)) / (365.25 * 86_400_000);

export async function ergaenzeCrVerkaeufe(db: PrismaClient, mandantId: string): Promise<number> {
  const gesellschaften = (await db.gesellschaft.findMany({ where: { mandantId }, orderBy: { name: "asc" }, select: { id: true, notiz: true } })).filter(
    (g) => !g.notiz?.startsWith("Demo-Szenario"),
  );
  for (const [nr, v] of VERKAEUFE.entries()) {
    const hausId = randomUUID();
    // Einheiten mit fester Fläche; Wohnungen 52–86 m², Gewerbe im Erdgeschoss 95 m² mit 15 % Aufschlag
    const einheiten = [
      ...Array.from({ length: v.gewerbe }, (_, i) => ({ id: randomUUID(), bezeichnung: `EG Laden ${i + 1}`, art: "GEWERBE" as const, flaeche: 95, faktor: 1.15 })),
      ...Array.from({ length: v.wohnungen }, (_, i) => ({ id: randomUUID(), bezeichnung: `WE ${String(i + 1).padStart(2, "0")}`, art: "WOHNUNG" as const, flaeche: 52 + ((i * 11 + nr * 5) % 35), faktor: 1 })),
    ];
    // Miete je Einheit zu einem Tag: jährliche Erhöhungen ab Kauf, einzelne Einheiten mit Mieterwechsel (kurzer Leerstand)
    const miete = (e: (typeof einheiten)[number], tagIso: string) => {
      const jahre = Math.floor(jahreSeit(v.kaufdatum, tagIso));
      return runde(e.flaeche * v.qmMiete * e.faktor * Math.pow(1 + v.steigerung, jahre), 1);
    };
    const leerIm = (i: number, monat: string) => i % 4 === nr % 4 && monat.slice(5, 7) === String(((i * 3 + nr) % 12) + 1).padStart(2, "0") && Number(monat.slice(0, 4)) % 2 === i % 2;
    const sollJahrKauf = einheiten.reduce((s, e) => s + miete(e, v.kaufdatum) * 12, 0);
    const vortag = new Date(Date.parse(v.verkaufsdatum) - 86_400_000).toISOString().slice(0, 10);
    const sollJahrVerkauf = einheiten.reduce((s, e) => s + miete(e, vortag) * 12, 0);
    const kaufpreis = runde(sollJahrKauf * v.kauffaktor, 5000);
    const verkaufspreis = runde(sollJahrVerkauf * v.verkaufsfaktor, 5000);
    const verkaufsjahr = Number(v.verkaufsdatum.slice(0, 4));
    const verkaufQuelle = `Kaufvertrag ${v.urNr}${v.beleihung !== null ? `; Ablösebestätigung ${v.bank}` : ""}`;

    await db.haus.create({
      data: {
        id: hausId, mandantId, gesellschaftId: gesellschaften[v.gesellschaft % gesellschaften.length].id, bezeichnung: v.bezeichnung, strasse: v.strasse, plz: v.plz, ort: v.ort,
        kaufdatum: tag(v.kaufdatum), kaufpreis: geld(kaufpreis), kaufnebenkosten: geld(runde((kaufpreis * v.nebenkostenProzent) / 100, 100)),
        kaufnebenkostenQuelle: `Grunderwerbsteuerbescheid und Notarrechnung ${v.kaufdatum.slice(0, 4)} (Demo)`,
        verkaufsdatum: tag(v.verkaufsdatum), verkaufspreis: geld(verkaufspreis), verkaufskosten: geld(runde((verkaufspreis * v.verkaufskostenProzent) / 100, 100)),
        kreditabloese: v.beleihung === null ? null : geld(runde(kaufpreis * v.beleihung * (1 - 0.02 * jahreSeit(v.kaufdatum, v.verkaufsdatum)), 100)),
        vorfaelligkeit: v.beleihung === null ? null : geld(v.vorfaelligkeit), kaeufer: v.kaeufer, verkaufQuelle,
        notiz: "Demo: verkauftes Haus (zählt ab dem Verkaufsdatum nicht mehr zum Bestand)",
      },
    });
    await db.einheit.createMany({ data: einheiten.map((e) => ({ id: e.id, mandantId, hausId, bezeichnung: e.bezeichnung, art: e.art, flaeche: geld(e.flaeche), erwarteteMiete: geld(miete(e, vortag)) })) });

    // Mieter und Mietverträge mit dem Stand beim Verkauf (gehen mit dem Haus auf den Käufer über)
    const mieter = einheiten.map((e, i) => ({ id: randomUUID(), mandantId, name: e.art === "GEWERBE" ? `${v.ort}er Feinkost ${NAMEN[(i + nr) % NAMEN.length]} e. K.` : `${NAMEN[(i * 5 + nr * 3) % NAMEN.length]}, Demo`, istFirma: e.art === "GEWERBE" }));
    await db.mieter.createMany({ data: mieter });
    await db.mietverhaeltnis.createMany({
      data: einheiten.map((e, i) => ({
        mandantId, einheitId: e.id, mieterId: mieter[i].id, beginn: tag(i % 3 === 0 ? v.kaufdatum.slice(0, 4) + "-01-01" : `${2008 + ((i * 3) % 8)}-0${(i % 9) + 1}-01`),
        sollMiete: geld(miete(e, vortag)), istMiete: geld(miete(e, vortag)), rueckstand: "0.00", kaution: geld(miete(e, v.kaufdatum) * 3),
      })),
    });

    // Monatliche Mieterlisten der Hausverwaltung bis vor den Verkauf
    const staende: Prisma.MieterstandCreateManyInput[] = [];
    const zeilen: Prisma.MieterstandZeileCreateManyInput[] = [];
    for (const stichtag of monatsenden(v.kaufdatum, v.verkaufsdatum)) {
      const standId = randomUUID();
      staende.push({ id: standId, mandantId, hausId, stichtag: tag(stichtag), art: "VOLLSTAENDIG", quelle: `Mieterliste ${stichtag.slice(5, 7)}/${stichtag.slice(0, 4)} der Hausverwaltung (Demo)` });
      einheiten.forEach((e, i) => {
        const leer = leerIm(i, stichtag);
        const m = miete(e, stichtag);
        zeilen.push({
          mandantId, standId, einheitId: e.id, einheit: e.bezeichnung, art: e.art, flaeche: geld(e.flaeche), leer, mieter: leer ? null : mieter[i].name,
          sollMiete: leer ? null : geld(m), istMiete: leer ? null : geld(m), nebenkosten: leer ? null : geld(runde(e.flaeche * 2.6, 1)), erwarteteMiete: geld(m), rueckstand: leer ? null : "0.00",
        });
      });
    }
    await db.mieterstand.createMany({ data: staende });
    await db.mieterstandZeile.createMany({ data: zeilen });

    // Verkehrswerte zum 31.12. jedes vollen Jahres (Bewertung für den Jahresabschluss), ansteigend bis zur Bewertung vor dem Verkauf
    const jahre: number[] = [];
    for (let j = Number(v.kaufdatum.slice(0, 4)); j < verkaufsjahr || (j === verkaufsjahr && `${j}-12-31` < v.verkaufsdatum); j++) jahre.push(j);
    await db.verkehrswert.createMany({
      data: jahre.map((j, i) => {
        const stichtag = `${j}-12-31`;
        const soll = einheiten.reduce((s, e) => s + miete(e, stichtag) * 12, 0);
        const faktor = v.kauffaktor + ((v.bewertungsfaktor - v.kauffaktor) * (i + 1)) / jahre.length;
        return { mandantId, hausId, stichtag: tag(stichtag), wert: geld(runde(soll * faktor, 10_000)), quelle: i === jahre.length - 1 ? `Gutachten zum ${j}-12-31 (Demo)` : `Bewertung Jahresabschluss ${j} (Demo)`, notiz: "Demo-Daten" };
      }),
    });

    // Bewirtschaftungskosten je Jahr bis vor dem Verkaufsjahr, eine Investition in der Haltedauer
    const kosten = demoBewirtschaftung(100 + nr, sollJahrKauf, v.kaufdatum, v.verkaufsdatum);
    if (kosten.length) await db.bewirtschaftungskosten.createMany({ data: kosten.map((z) => ({ mandantId, hausId, ...z })) });
    const invJahr = Number(v.kaufdatum.slice(0, 4)) + 2;
    await db.investition.create({
      data: { mandantId, hausId, datum: tag(`${invJahr}-09-15`), betrag: geld(runde(kaufpreis * 0.035, 500)), kategorie: "Fassade/Dach", beschreibung: "Fassadensanierung und Dachdämmung (Demo)" },
    });
  }
  return VERKAEUFE.length;
}
