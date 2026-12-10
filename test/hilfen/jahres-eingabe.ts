import { vorperiode } from "@/lib/analyse/arten";
import type { JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { AnalyseAngaben } from "@/lib/bericht";
import { ALLE_POSTEN, type Posten } from "@/lib/finanzen";
import { dezimal, type Decimal } from "@/lib/geld";
import { kennzahlenAus, leereSummen, type Kennzahlen } from "@/lib/kennzahlen";

/** Eingabe für Jahres- und Gesellschafterbericht (Tests): eine Gesellschaft, ein Haus, ein Kredit, Jahr 2025. */
const voll = { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 };

export function k(ist = 10000, o: { restschuldFehlt?: number; noi?: boolean } = {}): Kennzahlen {
  const s = leereSummen();
  Object.assign(s, { haeuser: 1, einheiten: 10, flaeche: dezimal(800), leerFlaeche: dezimal(40), istMonat: dezimal(ist), sollMonat: dezimal(ist + 200), verkehrswert: dezimal(3_000_000), restschuld: dezimal(1_500_000), zinsenJahr: dezimal(45000), tilgungJahr: dezimal(30000) });
  s.luecken = { ...s.luecken, miete: voll, verkehrswert: voll, kapitaldienst: voll, restschuld: { ...voll, fehlend: o.restschuldFehlt ?? 0 }, bewirtschaftung: o.noi ? voll : { ...voll, bekannt: 0, fehlend: 1 } };
  if (o.noi) Object.assign(s, { bewirtschaftungJahr: dezimal(12000), noiTeilJahr: dezimal(ist * 12 - 12000) });
  return kennzahlenAus(s);
}

export const werte = (o: Partial<Record<Posten, number>>) => Object.fromEntries(ALLE_POSTEN.map((p) => [p, o[p] === undefined ? null : dezimal(o[p]!)])) as Record<Posten, Decimal | null>;

export function eingabe(o: Partial<JahresEingabe> & { art?: AnalyseAngaben["art"] } = {}): JahresEingabe {
  const halbjahr = o.art === "HALBJAHRESBERICHT";
  const zeitraum = halbjahr ? { von: "2025-01-01", bis: "2025-06-30" } : { von: "2025-01-01", bis: "2025-12-31" };
  const angaben: AnalyseAngaben = { art: o.art ?? "JAHRESBERICHT", empfaenger: "INTERN", vergleich: "VORPERIODE", zeitraum, vorperiode: vorperiode(zeitraum), gesellschaften: [{ id: "g1", name: "Muster GmbH" }], gliederung: [], wuensche: null, mieternamen: false };
  const monate = (n: number, ist: number) => Array.from({ length: n }, (_, i) => ({ ende: `2025-${String(i + 1).padStart(2, "0")}-28`, k: k(ist, { noi: true }) }));
  return {
    angaben,
    halbjahr,
    vergleichStichtag: halbjahr ? "2024-12-31" : "2024-12-31",
    ist: k(10000),
    vor: k(9000),
    monate: monate(halbjahr ? 6 : 12, 10000),
    monateVor: monate(halbjahr ? 6 : 12, 9000),
    walt: dezimal("4.2"),
    waltVor: dezimal("4.8"),
    gesellschaften: [{ id: "g1", name: "Muster GmbH", rechtsform: "GmbH", registernummer: "HRB 1" }],
    haeuser: [{ gesellschaftId: "g1", name: "Haus A", kaufdatum: "2020-01-01", kaufpreis: dezimal(2_500_000), wohnen: 9, gewerbe: 1, stellplaetze: 0, flaeche: dezimal(800), verkehrswert: { stichtag: "2025-06-30", wert: dezimal(3_000_000) }, verkehrswertVor: null, istJahr: dezimal(120000), mieteUnvollstaendig: false, leerstand: dezimal(5) }],
    kredite: [{ name: "Darlehen 1", restschuld: { betrag: dezimal(1_500_000), stichtag: "2025-12-31", herkunft: "saldo", quelle: "KONTOAUSZUG", quelleText: null }, restschuldVor: null, zinssatz: dezimal(3), zinsbindungBis: "2028-12-31", zinsen: dezimal(45000), tilgung: dezimal(30000), sondertilgung: dezimal(0) }],
    kapitaldienst: { zinsen: dezimal(45000), tilgung: dezimal(30000), zinsenVor: dezimal(46000), tilgungVor: dezimal(29000), fehlendeBuchungen: 0 },
    liquiditaet: { wert: dezimal(100000), stichtag: "2025-12-31", vor: null, vorStichtag: null, fehlen: [] },
    abschluss: null,
    abschlussVor: null,
    plan: null,
    gesellschafter: [{ id: "p1", gesellschaftId: "g1", mitgliedschaftId: null, bewegungen: [], name: "Anna Muster", gesellschaft: "Muster GmbH", beteiligung: dezimal(100), eingezahlt: dezimal(500000), einlagen: dezimal(0), ausschuettungen: dezimal(20000) }],
    investitionen: [{ haus: "Haus A", datum: "2025-05-01", kategorie: "Dach", beschreibung: "Dachsanierung", betrag: dezimal(40000) }],
    investitionenVor: dezimal(10000),
    massnahmen: [],
    instandhaltung: halbjahr ? null : { jahr: 2025, wert: dezimal(8000), fehlend: 0 },
    rueckstand: { wert: null, fehlt: "alt" },
    mietbeginne: 2,
    mietenden: 1,
    topGewerbe: null,
    ...o,
  };
}

