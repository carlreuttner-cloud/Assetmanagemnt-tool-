/**
 * Bearbeiten-Modus (Grundregel 3): welche Ausgangsdaten direkt in der Ansicht geändert werden dürfen,
 * in welchem Bereich (Recht „schreiben“) und mit welchem Feldtyp. Reine Definitionen ohne Datenbank.
 *
 * Nur Ausgangsdaten sind hier aufgeführt (Grundregel 1). Berechnete Werte (LTV, DSCR, Jahresmiete …)
 * werden nie gespeichert; sie lassen sich nur bewusst überschreiben (`UEBERSCHREIBBAR`), dann bleibt
 * der berechnete Wert daneben sichtbar.
 */
import type { Texte } from "@/i18n";
import type { Bereich } from "./auth/rechte";

export type FeldTyp = "betrag" | "prozent" | "flaeche" | "text" | "datum";

export interface FeldDefinition {
  typ: FeldTyp;
  pflicht?: boolean;
  label: (t: Texte) => string;
}

export const BEARBEITBAR = {
  Haus: {
    bereich: "haeuser",
    felder: {
      bezeichnung: { typ: "text", pflicht: true, label: (t) => t.haeuser.bezeichnung },
      strasse: { typ: "text", label: (t) => t.haeuser.strasse },
      plz: { typ: "text", label: (t) => t.haeuser.plz },
      ort: { typ: "text", label: (t) => t.haeuser.ort },
      stadtteil: { typ: "text", label: (t) => t.haeuser.stadtteil },
      kaufpreis: { typ: "betrag", label: (t) => t.haeuser.kaufpreis },
      kaufdatum: { typ: "datum", label: (t) => t.haeuser.kaufdatum },
      wiederaufbauwert: { typ: "betrag", label: (t) => t.versicherungen.wiederaufbauwert },
    },
  },
  Versicherung: {
    bereich: "haeuser",
    felder: {
      versicherer: { typ: "text", pflicht: true, label: (t) => t.versicherungen.felder.versicherer },
      makler: { typ: "text", label: (t) => t.versicherungen.felder.makler },
      policennummer: { typ: "text", label: (t) => t.versicherungen.felder.policennummer },
      versicherungsnehmer: { typ: "text", label: (t) => t.versicherungen.felder.versicherungsnehmer },
      beginn: { typ: "datum", label: (t) => t.versicherungen.felder.beginn },
      ablauf: { typ: "datum", label: (t) => t.versicherungen.felder.ablauf },
      versicherungssumme: { typ: "betrag", label: (t) => t.versicherungen.felder.versicherungssumme },
      wert1914: { typ: "betrag", label: (t) => t.versicherungen.felder.wert1914 },
      selbstbehalt: { typ: "betrag", label: (t) => t.versicherungen.felder.selbstbehalt },
      jahrespraemie: { typ: "betrag", label: (t) => t.versicherungen.felder.jahrespraemie },
    },
  },
  Einheit: {
    bereich: "haeuser",
    felder: {
      bezeichnung: { typ: "text", pflicht: true, label: (t) => t.einheiten.bezeichnung },
      lage: { typ: "text", label: (t) => t.einheiten.lage },
      flaeche: { typ: "flaeche", pflicht: true, label: (t) => t.einheiten.flaeche },
      erwarteteMiete: { typ: "betrag", label: (t) => t.einheiten.erwarteteMiete },
    },
  },
  Mietverhaeltnis: {
    bereich: "mieter",
    felder: {
      istMiete: { typ: "betrag", pflicht: true, label: (t) => t.mieter.istMiete },
      sollMiete: { typ: "betrag", pflicht: true, label: (t) => t.mieter.sollMiete },
      beginn: { typ: "datum", pflicht: true, label: (t) => t.mieter.beginn },
      ende: { typ: "datum", label: (t) => t.mieter.ende },
      kaution: { typ: "betrag", label: (t) => t.mieter.kaution },
    },
  },
  Kontobewegung: {
    bereich: "gesellschaften",
    felder: {
      datum: { typ: "datum", pflicht: true, label: (t) => t.gesellschaftskonto.datum },
      betrag: { typ: "betrag", pflicht: true, label: (t) => t.gesellschaftskonto.betrag },
      bezeichnung: { typ: "text", label: (t) => t.gesellschaftskonto.text },
    },
  },
  HvKonto: {
    bereich: "haeuser",
    felder: {
      bezeichnung: { typ: "text", label: (t) => t.hvKonten.bezeichnung },
      bank: { typ: "text", label: (t) => t.hvKonten.bank },
      iban: { typ: "text", label: (t) => t.hvKonten.iban },
    },
  },
  Mieter: {
    bereich: "mieter",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.mieter.name },
      email: { typ: "text", label: (t) => t.mieter.email },
      telefon: { typ: "text", label: (t) => t.mieter.telefon },
    },
  },
  Kredit: {
    bereich: "gesellschaften",
    felder: {
      bezeichnung: { typ: "text", pflicht: true, label: (t) => t.kredite.bezeichnung },
      bank: { typ: "text", label: (t) => t.kredite.bank },
      kreditnummer: { typ: "text", label: (t) => t.kredite.kreditnummer },
      ursprungsbetrag: { typ: "betrag", pflicht: true, label: (t) => t.kredite.ursprungsbetrag },
      sollzins: { typ: "prozent", label: (t) => t.kredite.sollzins },
      marge: { typ: "prozent", label: (t) => t.kredite.marge },
      zinsFloor: { typ: "prozent", label: (t) => t.kredite.zinsFloor },
      zinsanpassungAb: { typ: "datum", label: (t) => t.kredite.zinsanpassungAb },
      anfaenglicheTilgung: { typ: "prozent", label: (t) => t.kredite.anfaenglicheTilgung },
      ratenbetrag: { typ: "betrag", label: (t) => t.kredite.ratenbetrag },
      zinsbindungBis: { typ: "datum", label: (t) => t.kredite.zinsbindungBis },
      laufzeitBis: { typ: "datum", label: (t) => t.kredite.laufzeitBis },
    },
  },
  Gesellschaft: {
    bereich: "gesellschaften",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.gesellschaften.name },
      rechtsform: { typ: "text", label: (t) => t.gesellschaften.rechtsform },
      registernummer: { typ: "text", label: (t) => t.gesellschaften.registernummer },
      steuernummer: { typ: "text", label: (t) => t.gesellschaften.steuernummer },
      mindestliquiditaet: { typ: "betrag", label: (t) => t.liquiditaet.mindestliquiditaet },
      zuflussJeQuartal: { typ: "betrag", label: (t) => t.monatsende.zuflussLabel },
    },
  },
} as const satisfies Record<string, { bereich: Bereich; felder: Record<string, FeldDefinition> }>;

export type BearbeitbareTabelle = keyof typeof BEARBEITBAR;

export function istBearbeitbar(tabelle: string, feld: string): tabelle is BearbeitbareTabelle {
  return tabelle in BEARBEITBAR && feld in (BEARBEITBAR as Record<string, { felder: Record<string, unknown> }>)[tabelle].felder;
}

export function feldDefinition(tabelle: BearbeitbareTabelle, feld: string): FeldDefinition {
  return (BEARBEITBAR[tabelle].felder as Record<string, FeldDefinition>)[feld];
}

/** Berechnete Kennzahlen, die bewusst manuell überschrieben werden dürfen (nur Anzeige an dieser Stelle). */
export const UEBERSCHREIBBAR = {
  Haus: { bereich: "haeuser", kennzahlen: ["ltv", "dscr", "icr", "leerstand", "mietrendite", "bruttoanfangsrendite", "kaufpreisfaktor"] },
  Gesellschaft: { bereich: "gesellschaften", kennzahlen: ["ltv", "dscr", "icr", "leerstand"] },
} as const satisfies Record<string, { bereich: Bereich; kennzahlen: readonly string[] }>;

export type UeberschreibBezug = keyof typeof UEBERSCHREIBBAR;
export type UeberschreibKennzahl = (typeof UEBERSCHREIBBAR)[UeberschreibBezug]["kennzahlen"][number];

/** Einheit der Kennzahl für Eingabe und Anzeige des überschriebenen Werts. */
export const KENNZAHL_EINHEIT: Record<UeberschreibKennzahl, "prozent" | "faktor"> = {
  ltv: "prozent",
  dscr: "faktor",
  icr: "faktor",
  leerstand: "prozent",
  mietrendite: "prozent",
  bruttoanfangsrendite: "prozent",
  kaufpreisfaktor: "faktor",
};

export function istUeberschreibbar(bezug: string, kennzahl: string): bezug is UeberschreibBezug {
  return bezug in UEBERSCHREIBBAR && (UEBERSCHREIBBAR as Record<string, { kennzahlen: readonly string[] }>)[bezug].kennzahlen.includes(kennzahl);
}

/** Eine noch nicht gespeicherte Änderung aus dem Bearbeiten-Modus (vom Browser an die Server-Aktion, alles als Text). */
export type Aenderung =
  | { art: "feld"; tabelle: BearbeitbareTabelle; id: string; feld: string; wert: string }
  | { art: "verkehrswert"; hausId: string; wert: string }
  | { art: "ueberschreiben"; bezug: UeberschreibBezug; bezugId: string; kennzahl: string; wert: string }
  | { art: "berechnung"; bezug: UeberschreibBezug; bezugId: string; kennzahl: string };

/** Eindeutiger Schlüssel einer Änderung: mehrere Änderungen am selben Wert ersetzen sich. */
export function aenderungsSchluessel(a: Aenderung): string {
  switch (a.art) {
    case "feld":
      return `feld:${a.tabelle}:${a.id}:${a.feld}`;
    case "verkehrswert":
      return `verkehrswert:${a.hausId}`;
    case "ueberschreiben":
    case "berechnung":
      return `kennzahl:${a.bezug}:${a.bezugId}:${a.kennzahl}`;
  }
}

/** Quellenangabe einer Eingabe im Bearbeiten-Modus: „Eingabe am 30.11.2026, 14:05 durch Carl“. */
export function eingabeQuelle(t: Texte, zeitpunkt: string, name: string): string {
  return t.bearbeiten.quelleEingabe.replace("{zeit}", zeitpunkt).replace("{name}", name);
}
