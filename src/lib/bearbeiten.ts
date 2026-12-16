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
      kaufnebenkosten: { typ: "betrag", label: (t) => t.kennzahlen.kaufnebenkosten },
      kaufnebenkostenQuelle: { typ: "text", label: (t) => t.ertrag.kaufnebenkostenQuelle },
      wiederaufbauwert: { typ: "betrag", label: (t) => t.versicherungen.wiederaufbauwert },
      verkaufsdatum: { typ: "datum", label: (t) => t.verkauf.felder.verkaufsdatum },
      verkaufspreis: { typ: "betrag", label: (t) => t.verkauf.felder.verkaufspreis },
      verkaufskosten: { typ: "betrag", label: (t) => t.verkauf.felder.verkaufskosten },
      kreditabloese: { typ: "betrag", label: (t) => t.verkauf.felder.kreditabloese },
      vorfaelligkeit: { typ: "betrag", label: (t) => t.verkauf.felder.vorfaelligkeit },
      kaeufer: { typ: "text", label: (t) => t.verkauf.felder.kaeufer },
      verkaufQuelle: { typ: "text", label: (t) => t.verkauf.felder.verkaufQuelle },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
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
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
    },
  },
  Mietverhaeltnis: {
    bereich: "mieter",
    felder: {
      istMiete: { typ: "betrag", pflicht: true, label: (t) => t.mieter.istMiete },
      sollMiete: { typ: "betrag", pflicht: true, label: (t) => t.mieter.sollMiete },
      beginn: { typ: "datum", pflicht: true, label: (t) => t.mieter.beginn },
      ende: { typ: "datum", label: (t) => t.mieter.ende },
      optionEnde: { typ: "datum", label: (t) => t.mieter.optionEnde },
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
      mindestbestand: { typ: "betrag", label: (t) => t.hvKonten.mindestbestand },
      mindestbestandQuelle: { typ: "text", label: (t) => t.hvKonten.mindestbestandQuelle },
    },
  },
  Mieter: {
    bereich: "mieter",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.mieter.name },
      email: { typ: "text", label: (t) => t.mieter.email },
      telefon: { typ: "text", label: (t) => t.mieter.telefon },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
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
      auszahlungsdatum: { typ: "datum", label: (t) => t.kredite.auszahlungsdatum },
      iban: { typ: "text", label: (t) => t.kredite.iban },
    },
  },
  Gesellschaft: {
    bereich: "gesellschaften",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.gesellschaften.name },
      rechtsform: { typ: "text", label: (t) => t.gesellschaften.rechtsform },
      registernummer: { typ: "text", label: (t) => t.gesellschaften.registernummer },
      steuernummer: { typ: "text", label: (t) => t.gesellschaften.steuernummer },
      vertretung: { typ: "text", label: (t) => t.gesellschaften.vertretung },
      mindestliquiditaet: { typ: "betrag", label: (t) => t.liquiditaet.mindestliquiditaet },
      zuflussJeQuartal: { typ: "betrag", label: (t) => t.monatsende.zuflussLabel },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
    },
  },
  Portfolio: {
    bereich: "gesellschaften",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.portfolios.name },
      beschreibung: { typ: "text", label: (t) => t.portfolios.beschreibung },
    },
  },
  Gesellschafter: {
    bereich: "gesellschaften",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.waterfall.name },
      beteiligungProzent: { typ: "prozent", label: (t) => t.waterfall.beteiligung },
      gewinnanteilProzent: { typ: "prozent", label: (t) => t.waterfall.gewinnanteil },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
    },
  },
  Investor: {
    bereich: "investoren",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.investoren.name },
      strasse: { typ: "text", label: (t) => t.investoren.strasse },
      plz: { typ: "text", label: (t) => t.investoren.plz },
      ort: { typ: "text", label: (t) => t.investoren.ort },
      email: { typ: "text", label: (t) => t.investoren.email },
      telefon: { typ: "text", label: (t) => t.investoren.telefon },
      notiz: { typ: "text", label: (t) => t.investoren.notiz },
    },
  },
  Hausverwaltung: {
    bereich: "haeuser",
    felder: {
      name: { typ: "text", pflicht: true, label: (t) => t.hausverwaltungen.name },
      ansprechpartner: { typ: "text", label: (t) => t.hausverwaltungen.ansprechpartner },
      email: { typ: "text", label: (t) => t.hausverwaltungen.email },
      telefon: { typ: "text", label: (t) => t.hausverwaltungen.telefon },
      notiz: { typ: "text", label: (t) => t.hausverwaltungen.notiz },
    },
  },
  Gutachten: {
    bereich: "bewertung",
    felder: {
      stichtag: { typ: "datum", pflicht: true, label: (t) => t.gutachten.stichtag },
      erstelltAm: { typ: "datum", label: (t) => t.gutachten.erstelltAm },
      gutachter: { typ: "text", label: (t) => t.gutachten.gutachter },
      anlass: { typ: "text", label: (t) => t.gutachten.anlass },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
    },
  },
  Kreditsaldo: {
    bereich: "gesellschaften",
    felder: {
      stichtag: { typ: "datum", label: (t) => t.bearbeiten.felder.stichtag },
      betrag: { typ: "betrag", pflicht: true, label: (t) => t.bearbeiten.felder.saldo },
      notiz: { typ: "text", label: (t) => t.bearbeiten.felder.notiz },
    },
  },
  Bewirtschaftungskosten: {
    bereich: "haeuser",
    felder: {
      betrag: { typ: "betrag", pflicht: true, label: (t) => t.ertrag.betrag },
      quelle: { typ: "text", label: (t) => t.ertrag.quelle },
      stichtag: { typ: "datum", label: (t) => t.ertrag.stichtag },
    },
  },
  Bankkontostand: {
    bereich: "gesellschaften",
    felder: {
      konto: { typ: "text", pflicht: true, label: (t) => t.bearbeiten.felder.konto },
      stichtag: { typ: "datum", pflicht: true, label: (t) => t.bearbeiten.felder.stichtag },
      betrag: { typ: "betrag", pflicht: true, label: (t) => t.bearbeiten.felder.kontostand },
    },
  },
} as const satisfies Record<string, { bereich: Bereich; felder: Record<string, FeldDefinition> }>;

export type BearbeitbareTabelle = keyof typeof BEARBEITBAR;

/** Bereiche, in denen der Bearbeiten-Modus Werte ändern kann (für die Sichtbarkeit des Schalters). */
export const BEARBEITEN_BEREICHE: Bereich[] = [...new Set<Bereich>(Object.values(BEARBEITBAR).map((x) => x.bereich))];

/** Cookie für den globalen Bearbeiten-Schalter (wie „Stichtage und Quellen“). */
export const BEARBEITEN_COOKIE = "bearbeiten_modus";

/** Feldtypen, deren negativer Wert unzulässig ist. Prozent-Felder dürfen negativ sein (z. B. Marge), Beträge/Flächen nicht – außer Kontostände. */
export const NEGATIV_ERLAUBT: ReadonlySet<string> = new Set(["Bankkontostand.betrag"]);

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
  /** Rückgängig eines eben angelegten Verkehrswerts (nur kurz nach dem Anlegen, nur eigene Eingabe) */
  | { art: "verkehrswertZurueck"; hausId: string; verkehrswertId: string }
  | { art: "ueberschreiben"; bezug: UeberschreibBezug; bezugId: string; kennzahl: string; wert: string }
  | { art: "berechnung"; bezug: UeberschreibBezug; bezugId: string; kennzahl: string };

/** Eindeutiger Schlüssel einer Änderung: mehrere Änderungen am selben Wert ersetzen sich. */
export function aenderungsSchluessel(a: Aenderung): string {
  switch (a.art) {
    case "feld":
      return `feld:${a.tabelle}:${a.id}:${a.feld}`;
    case "verkehrswert":
    case "verkehrswertZurueck":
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
