/**
 * Arten, die das Fenster „Daten einspielen“ erkennt. Jede Art zeigt auf einen vorhandenen Importweg
 * (reine Daten, ohne Datenbank und ohne KI).
 */
import type { ImportArt } from "@/generated/prisma/enums";

export const EINSPIEL_ARTEN = [
  "MIETERLISTE",
  "KREDITBUCHUNGEN",
  "KONTOAUSZUG",
  "LEERSTANDSLISTE",
  "DATEV",
  "VERSICHERUNGSLISTE",
  "HV_BERICHT",
  "MIETVERTRAG",
  "KREDITVERTRAG",
  "GUTACHTEN",
  "POLICE",
  "BANKANGEBOT",
  "SALDENBESTAETIGUNG",
  "JAHRESABSCHLUSS",
  "STAMMDATEN",
  "SONSTIGES",
] as const;
export type EinspielArt = (typeof EINSPIEL_ARTEN)[number];

export const istEinspielArt = (wert: unknown): wert is EinspielArt => typeof wert === "string" && (EINSPIEL_ARTEN as readonly string[]).includes(wert);

/** Wozu eine Datei dieser Art gehören muss, damit sie übernommen werden kann. */
export type ZielArt = "gesellschaft" | "haus" | "kredit" | "mietverhaeltnis" | "versicherung";

export interface ArtInfo {
  /** Art des Importvorgangs im Importprotokoll */
  importArt: ImportArt;
  /** "tabelle": CSV/Excel über den Fachparser; "auszug": CAMT/MT940; "dokument": PDF/Bild mit Text je Seite */
  form: "tabelle" | "auszug" | "dokument";
  /** Nötige Zuordnung; leer = die Datei nennt ihre Objekte selbst (z. B. Kontoauszug über IBAN) oder braucht keine */
  ziel: ZielArt[];
  /**
   * Wie die Art im Fenster übernommen wird:
   * - "werte": Werte mit Vorschau im Fenster, Übernahme als ein Importvorgang
   * - "seite": erkannt und zugeordnet; die Übernahme läuft auf der genannten Seite (eigene Eingaben nötig)
   * - "ablage": nur als Dokument ablegen
   */
  weg: "werte" | "seite" | "ablage";
  /** Werte dieser Art bilden eine Zeitreihe (Aktualitätsregel Fall 5): weiterer Punkt statt Ablösung */
  zeitreihe: boolean;
  /** Dokumentkategorie beim Ablegen (Namen wie in DOKUMENT_KATEGORIEN) */
  kategorie: string | null;
  /** Braucht vor dem Auslesen einen Stichtag der Quelle (HV-Bericht und Saldenbestätigung lesen ihn mit Beleg selbst aus) */
  stichtagNoetig: boolean;
}

export const ART_INFO: Record<EinspielArt, ArtInfo> = {
  MIETERLISTE: { importArt: "MIETERLISTE", form: "tabelle", ziel: ["haus"], weg: "werte", zeitreihe: true, kategorie: null, stichtagNoetig: true },
  KREDITBUCHUNGEN: { importArt: "KREDITBUCHUNGEN", form: "tabelle", ziel: ["kredit"], weg: "werte", zeitreihe: true, kategorie: null, stichtagNoetig: false },
  KONTOAUSZUG: { importArt: "KONTOAUSZUG", form: "auszug", ziel: [], weg: "werte", zeitreihe: true, kategorie: "Kontoauszug", stichtagNoetig: false },
  LEERSTANDSLISTE: { importArt: "LEERSTANDSLISTE", form: "tabelle", ziel: [], weg: "seite", zeitreihe: true, kategorie: null, stichtagNoetig: true },
  DATEV: { importArt: "DATEV", form: "tabelle", ziel: ["gesellschaft"], weg: "seite", zeitreihe: true, kategorie: null, stichtagNoetig: false },
  VERSICHERUNGSLISTE: { importArt: "VERSICHERUNGEN", form: "tabelle", ziel: [], weg: "seite", zeitreihe: false, kategorie: null, stichtagNoetig: false },
  HV_BERICHT: { importArt: "HV_BERICHT", form: "dokument", ziel: ["haus"], weg: "werte", zeitreihe: true, kategorie: "HV-Bericht", stichtagNoetig: false },
  MIETVERTRAG: { importArt: "VERTRAG", form: "dokument", ziel: ["mietverhaeltnis"], weg: "werte", zeitreihe: false, kategorie: "Mietvertrag", stichtagNoetig: true },
  KREDITVERTRAG: { importArt: "VERTRAG", form: "dokument", ziel: ["kredit"], weg: "werte", zeitreihe: false, kategorie: "Darlehensvertrag", stichtagNoetig: true },
  GUTACHTEN: { importArt: "VERTRAG", form: "dokument", ziel: ["haus"], weg: "seite", zeitreihe: true, kategorie: "Verkehrswertgutachten", stichtagNoetig: true },
  POLICE: { importArt: "VERTRAG", form: "dokument", ziel: ["versicherung"], weg: "werte", zeitreihe: false, kategorie: "Nachweis Gebäudeversicherung", stichtagNoetig: true },
  BANKANGEBOT: { importArt: "BANKANGEBOT", form: "dokument", ziel: ["gesellschaft"], weg: "seite", zeitreihe: false, kategorie: null, stichtagNoetig: false },
  SALDENBESTAETIGUNG: { importArt: "EINZELWERT", form: "dokument", ziel: ["kredit"], weg: "werte", zeitreihe: true, kategorie: "Saldenbestätigung", stichtagNoetig: false },
  JAHRESABSCHLUSS: { importArt: "DOKUMENT", form: "dokument", ziel: ["gesellschaft"], weg: "ablage", zeitreihe: true, kategorie: "Jahresabschluss", stichtagNoetig: false },
  STAMMDATEN: { importArt: "STAMMDATEN", form: "tabelle", ziel: [], weg: "seite", zeitreihe: false, kategorie: null, stichtagNoetig: false },
  SONSTIGES: { importArt: "DOKUMENT", form: "dokument", ziel: [], weg: "ablage", zeitreihe: false, kategorie: null, stichtagNoetig: false },
};

/** Seite, auf der eine Art mit eigenem Formular übernommen wird (für Arten mit `weg: "seite"`). */
export const ART_SEITE: Partial<Record<EinspielArt, string>> = {
  LEERSTANDSLISTE: "/import?art=leerstand",
  DATEV: "/import?art=datev",
  VERSICHERUNGSLISTE: "/versicherungen/import",
  BANKANGEBOT: "/kredite/angebote",
};

export type Sicherheit = "hoch" | "mittel" | "niedrig";
