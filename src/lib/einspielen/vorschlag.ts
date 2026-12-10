/**
 * Der Vorschlag im Fenster „Daten einspielen“: eine Karte je Datei mit Kopf (Art, Zuordnung, Stichtag,
 * Sicherheit) und Zeilen in den Gruppen Neu, Geändert, Ältere Fassung, Konflikt, Unverändert.
 * Reine Datenformen und Funktionen; gespeichert als JSON an der Nachricht des Fensters.
 */
import type { IsoDatum } from "@/lib/datum";
import { ART_INFO, type EinspielArt, type Sicherheit } from "./arten";
import type { FassungEntscheidung, FassungFall, WertTyp } from "./aktualitaet";
import type { ArtErkennung, ObjektErkennung } from "./erkennung";
import type { DateiFormat } from "./format";

/** Ergebnis der Pipeline-Schritte 1 bis 3 (gespeichert am Eingang). */
export interface Erkennung {
  format: DateiFormat;
  art: ArtErkennung;
  objekt: ObjektErkennung;
  stichtag: { datum: IsoDatum; quelle: "inhalt" | "dateiname" | "hinweis" | "ki" | "benutzer" | "datei"; beleg: string } | null;
  /** Wie die KI beteiligt war */
  ki: "genutzt" | "nichtNoetig" | "nichtVerfuegbar" | "grenze" | "fehler" | "demo";
  kiModell: string | null;
  /** Hinweis des Benutzers, der bei der Erkennung mitgegeben wurde (nie ein Befehl) */
  hinweis: string | null;
}

export const ZEILEN_GRUPPEN = ["konflikt", "neu", "geaendert", "aelter", "ohneStichtag", "unveraendert", "fehler"] as const;
export type ZeilenGruppe = (typeof ZEILEN_GRUPPEN)[number];

export interface VorschlagZeile {
  /** Stabiler Schlüssel der Zeile innerhalb der Datei (z. B. „z12“, „f:sollzins“); die Auswahl kommt als Liste dieser Schlüssel zurück */
  schluessel: string;
  gruppe: ZeilenGruppe;
  /** Wozu die Zeile gehört, z. B. „WE 03 · Müller“ oder „Kredit Sparkasse“ */
  bezeichnung: string;
  /** Name des Werts, z. B. „Soll-Miete“ (schon übersetzt) */
  feld: string;
  typ: WertTyp;
  alt: string | null;
  neu: string | null;
  /** Stichtag des Bestandswerts, soweit bekannt */
  altStichtag?: IsoDatum | null;
  /** Seite bzw. Blatt und Zeile/Zelle in der Datei */
  fundstelle: string | null;
  seite?: number | null;
  /** wörtliches Zitat aus der Datei */
  zitat: string | null;
  hinweis?: string | null;
  fall?: FassungFall;
  /** Zeile lässt sich an- und abwählen */
  waehlbar: boolean;
  /** Vorauswahl: angehakt = wird bei „Übernehmen“ geschrieben bzw. abgelegt */
  gewaehlt: boolean;
  /** Besondere Wirkung der Zeile: legt Stammdaten an (z. B. neue Einheit) oder löscht etwas; solche Zeilen werden nie automatisch übernommen */
  wirkung?: "stammdaten" | "loeschung";
}

/** Was der Übernahme im Weg steht (i18n `t.einspielen.hindernisse`). */
export type Hindernis = "artUnklar" | "objektFehlt" | "stichtagFehlt" | "kiNichtVerfuegbar" | "kiGrenze" | "nichtLesbar" | "spaltenFehlen" | "seite" | "nurAblage" | "nichtsNeues" | "keinRecht" | "zielFehlt";

export interface Vorschlag {
  erkennung: Erkennung;
  zeilen: VorschlagZeile[];
  /** Zusatzangaben der Art, z. B. Auslese-ID, Blatt, Spaltenzuordnung, erkannte IBAN */
  angaben: Record<string, string | number | boolean | null>;
  hindernis: Hindernis | null;
  /** Text zum Hindernis (z. B. fehlende Spalten oder Seite der Übernahme) */
  hindernisWerte: Record<string, string>;
  /** Dieselbe Datei wurde schon eingespielt */
  doppelt: { importId: string; am: string } | null;
  /** Seite für Arten mit eigenem Formular */
  seite: string | null;
  /** Geprüftes Ergebnis einer KI-Auslese; bleibt auf dem Server und wird beim Übernehmen wieder verwendet */
  auslese?: unknown;
  /** Nur bei Import-Adresse und Team-Postfach: Ergebnis der Prüfung „Automatisch übernehmen, wenn sicher“ (Schlüssel der nicht erfüllten Bedingungen) */
  automatik?: { sicher: boolean; gruende: string[] } | null;
}

export type Zaehlung = Record<ZeilenGruppe, number>;

export function zaehle(zeilen: VorschlagZeile[]): Zaehlung {
  const z = Object.fromEntries(ZEILEN_GRUPPEN.map((g) => [g, 0])) as Zaehlung;
  for (const x of zeilen) z[x.gruppe]++;
  return z;
}

export type KartenLage = "bereit" | "konflikt" | "rueckfrage" | "nichtErkannt" | "ablage" | "seite" | "nichts";

/**
 * Lage einer Karte für die Sammelzeile: „bereit“ = kann ohne weitere Angabe übernommen werden und enthält keinen
 * Konflikt; Konflikte und Werte ohne Stichtag brauchen immer eine Entscheidung.
 */
export function kartenLage(v: Vorschlag): KartenLage {
  if (v.hindernis === "artUnklar" && v.erkennung.art.art === "SONSTIGES") return "nichtErkannt";
  if (v.hindernis === "nurAblage") return "ablage";
  if (v.hindernis === "seite") return "seite";
  if (v.hindernis === "nichtsNeues") return "nichts";
  if (v.hindernis) return "rueckfrage";
  const z = zaehle(v.zeilen);
  if (z.konflikt > 0 || z.ohneStichtag > 0) return "konflikt";
  return z.neu + z.geaendert + z.aelter > 0 ? "bereit" : "nichts";
}

/** Darf „Alle bereiten übernehmen“ diese Karte mitnehmen? Nie bei Konflikt, Rückfrage, schon eingespielter Datei oder neuen Stammdaten. */
export const istBereit = (v: Vorschlag) => kartenLage(v) === "bereit" && !v.doppelt && !legtStammdatenAn(v);

/** Neue Stammdaten (Vorlage, Liste oder neuer Kredit aus einem Vertrag) werden nie im Sammelklick angelegt, nur je Karte. */
export const legtStammdatenAn = (v: Vorschlag) => v.erkennung.art.art === "STAMMDATEN" || v.angaben.neuerKredit === true;

/** Standardentscheidung je Zeile aus ihrer Gruppe und dem Häkchen. */
export function entscheidungFuer(z: VorschlagZeile, gewaehlt: boolean, konfliktWahl?: FassungEntscheidung): FassungEntscheidung | null {
  if (z.gruppe === "unveraendert" || z.gruppe === "fehler") return null;
  if (z.gruppe === "konflikt") return konfliktWahl ?? null;
  if (z.gruppe === "ohneStichtag") return gewaehlt ? "ablegen" : "verwerfen";
  if (!gewaehlt) return "verwerfen";
  return z.gruppe === "aelter" ? "ablegen" : "uebernehmen";
}

/** Bedingungen, damit ein Vorschlag ohne Rückfrage übernommen werden kann (Kopf der Karte). */
export function hindernisAus(e: { art: EinspielArt; artSicherheit: Sicherheit; hatObjekt: boolean; hatStichtag: boolean }): Hindernis | null {
  const info = ART_INFO[e.art];
  if (e.artSicherheit === "niedrig") return "artUnklar";
  if (info.weg === "ablage") return "nurAblage";
  if (info.weg === "seite") return "seite";
  if (info.ziel.length > 0 && !e.hatObjekt) return "objektFehlt";
  if (info.stichtagNoetig && !e.hatStichtag) return "stichtagFehlt";
  return null;
}
