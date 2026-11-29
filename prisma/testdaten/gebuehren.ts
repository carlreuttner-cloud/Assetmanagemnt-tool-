/**
 * Frei erfundene Gebührenregeln (Asset-Management-Fee, Promote) für die Seite „Gebühren und NAV“.
 * G1: 0,5 % p. a. auf die Verkehrswerte, vierteljährlich. G2: Festbetrag 36.000 € p. a., monatlich.
 * G3: 1,0 % p. a. auf das eingezahlte Kapital, halbjährlich, dazu Promote 15 % der Gewinnstufe.
 * G4 und G5 ohne Regeln.
 */
export interface TestGebuehrenregel {
  gesellschaft: string;
  bezeichnung: string;
  art: "VERWALTUNG" | "PROMOTE";
  bemessung: "VERKEHRSWERT" | "NAV" | "EINGEZAHLTES_KAPITAL" | "SOLLMIETE_JAHR" | "FESTBETRAG" | "WATERFALL_GEWINN";
  satzProzent: string | null;
  festbetragJahr: string | null;
  gueltigAb: string;
  abrechnung: "MONATLICH" | "QUARTALSWEISE" | "HALBJAEHRLICH" | "JAEHRLICH";
  empfaenger: string;
  quelle: string;
}

export const GEBUEHRENREGELN: TestGebuehrenregel[] = [
  {
    gesellschaft: "G1", bezeichnung: "Asset-Management-Fee", art: "VERWALTUNG", bemessung: "VERKEHRSWERT", satzProzent: "0.5", festbetragJahr: null,
    gueltigAb: "2020-01-01", abrechnung: "QUARTALSWEISE", empfaenger: "Demo Asset Management GmbH (Testdaten)", quelle: "Asset-Management-Vertrag vom 15.12.2019, § 4 (Testdaten)",
  },
  {
    gesellschaft: "G2", bezeichnung: "Verwaltungspauschale", art: "VERWALTUNG", bemessung: "FESTBETRAG", satzProzent: null, festbetragJahr: "36000",
    gueltigAb: "2026-04-01", abrechnung: "MONATLICH", empfaenger: "Demo Asset Management GmbH (Testdaten)", quelle: "Geschäftsbesorgungsvertrag vom 20.03.2026, § 3 (Testdaten)",
  },
  {
    gesellschaft: "G3", bezeichnung: "Asset-Management-Fee", art: "VERWALTUNG", bemessung: "EINGEZAHLTES_KAPITAL", satzProzent: "1", festbetragJahr: null,
    gueltigAb: "2021-01-01", abrechnung: "HALBJAEHRLICH", empfaenger: "Elbufer Asset GmbH (Testdaten)", quelle: "Asset-Management-Vertrag vom 01.12.2020, § 6 Abs. 1 (Testdaten)",
  },
  {
    gesellschaft: "G3", bezeichnung: "Promote", art: "PROMOTE", bemessung: "WATERFALL_GEWINN", satzProzent: "15", festbetragJahr: null,
    gueltigAb: "2021-01-01", abrechnung: "JAEHRLICH", empfaenger: "Elbufer Asset GmbH (Testdaten)", quelle: "Asset-Management-Vertrag vom 01.12.2020, § 6 Abs. 3 (Testdaten)",
  },
];
