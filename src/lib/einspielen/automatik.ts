/**
 * „Automatisch übernehmen, wenn sicher“ für Import-Adresse und Team-Postfach (Entscheidung Carl, 10.12.2026).
 * Reine Prüfung ohne Datenbank: Ein Vorschlag wird nur dann ohne Klick übernommen, wenn ALLE Bedingungen
 * erfüllt sind. Jede einzelne Bedingung verhindert die Automatik für sich allein (Test je Bedingung);
 * alles andere bleibt als Vorschlag unter „Wartet auf Prüfung“. Das Fenster selbst übernimmt nie ohne Klick.
 */
import { ART_INFO, istEinspielArt, type EinspielArt } from "./arten";
import { legtStammdatenAn, zaehle, type Vorschlag } from "./vorschlag";

/** Arten, die ohne Klick übernommen werden dürfen, solange der Mandant nichts anderes einstellt. */
export const AUTOMATIK_ARTEN_STANDARD = ["MIETERLISTE", "KREDITBUCHUNGEN", "KONTOAUSZUG", "HV_BERICHT", "SALDENBESTAETIGUNG", "LEERSTANDSLISTE"] as const satisfies readonly EinspielArt[];

/** Arten, die sich überhaupt für die Automatik einstellen lassen (nie Verträge oder Stammdaten). */
export const AUTOMATIK_ARTEN_WAEHLBAR: readonly EinspielArt[] = AUTOMATIK_ARTEN_STANDARD;

export const automatikArtenAus = (roh: readonly string[] | null | undefined): EinspielArt[] => (roh ?? []).filter((a): a is EinspielArt => istEinspielArt(a) && AUTOMATIK_ARTEN_WAEHLBAR.includes(a));

export const AUTOMATIK_GRUENDE = [
  /** Mandant hat „Nur vorschlagen“ eingestellt */
  "modus",
  /** Art nicht mit Sicherheit „hoch“ erkannt */
  "artUnsicher",
  /** Art steht nicht in der erlaubten Liste */
  "artNichtErlaubt",
  /** Zuordnung nicht über ein eindeutiges Merkmal oder eine bestätigte Regel (z. B. nur über die KI) */
  "zuordnung",
  /** Kein Stichtag erkannt */
  "stichtag",
  /** Vorschlag braucht eine Rückfrage oder hat nichts Neues */
  "hindernis",
  /** Konflikt mit dem Bestand oder Wert ohne Stichtag */
  "konflikt",
  /** Die Übernahme würde etwas löschen bzw. Einheiten des Bestands fehlen in der Datei */
  "loeschung",
  /** Die Übernahme würde neue Stammdaten anlegen */
  "stammdaten",
  /** Mindestens ein Wert ohne Fundstelle oder ohne wörtliches Zitat */
  "beleg",
  /** Der Tabellenleser konnte nicht alle Zeilen fehlerfrei lesen */
  "zeilenfehler",
  /** Absender weder bekannt noch vertrauenswürdiger Weiterleiter */
  "absender",
  /** Dieselbe Datei wurde schon eingespielt (Prüfsumme) */
  "doppelt",
] as const;
export type AutomatikGrund = (typeof AUTOMATIK_GRUENDE)[number];

export type AutomatikEingabe = {
  modus: "NUR_VORSCHLAGEN" | "AUTOMATISCH";
  erlaubteArten: readonly EinspielArt[];
  vorschlag: Vorschlag;
  /** Absender bekannt (Liste der bekannten Absender) oder vertrauenswürdiger Weiterleiter, und Absenderprüfung unauffällig */
  absenderVertraut: boolean;
};

export type AutomatikErgebnis = { sicher: boolean; gruende: AutomatikGrund[] };

/** Prüft alle Bedingungen; `gruende` nennt jede, die nicht erfüllt ist (leer = sicher). */
export function pruefeAutomatik(e: AutomatikEingabe): AutomatikErgebnis {
  const v = e.vorschlag;
  const art = v.erkennung.art;
  const info = ART_INFO[art.art];
  const gruende: AutomatikGrund[] = [];
  if (e.modus !== "AUTOMATISCH") gruende.push("modus");
  if (art.sicherheit !== "hoch") gruende.push("artUnsicher");
  if (!e.erlaubteArten.includes(art.art) || !AUTOMATIK_ARTEN_WAEHLBAR.includes(art.art)) gruende.push("artNichtErlaubt");
  // Arten ohne nötiges Ziel nennen ihre Objekte selbst (IBAN im Kontoauszug, Haus je Zeile der Leerstandsliste):
  // dort zeigt eine nicht zuordenbare Zeile als Zeilenfehler, dass die Zuordnung nicht eindeutig war.
  const o = v.erkennung.objekt;
  if (info.ziel.length > 0 && !(o.objekt && o.sicherheit === "hoch" && (o.ueber === "merkmal" || o.ueber === "regel"))) gruende.push("zuordnung");
  if (!v.erkennung.stichtag) gruende.push("stichtag");
  if (v.hindernis) gruende.push("hindernis");
  const z = zaehle(v.zeilen);
  if (z.konflikt > 0 || z.ohneStichtag > 0) gruende.push("konflikt");
  if (v.zeilen.some((x) => x.wirkung === "loeschung") || !!v.angaben.fehlendeEinheiten) gruende.push("loeschung");
  if (legtStammdatenAn(v) || v.zeilen.some((x) => x.wirkung === "stammdaten")) gruende.push("stammdaten");
  const zuUebernehmen = v.zeilen.filter((x) => x.gruppe === "neu" || x.gruppe === "geaendert" || x.gruppe === "aelter");
  if (!v.hindernis && zuUebernehmen.length === 0) gruende.push("hindernis");
  if (zuUebernehmen.some((x) => !x.fundstelle?.trim() || !x.zitat?.trim())) gruende.push("beleg");
  if (z.fehler > 0) gruende.push("zeilenfehler");
  if (!e.absenderVertraut) gruende.push("absender");
  if (v.doppelt) gruende.push("doppelt");
  const eindeutig = [...new Set(gruende)];
  return { sicher: eindeutig.length === 0, gruende: eindeutig };
}

/** Auswahl der Automatik: alle wählbaren Zeilen; ältere Fassungen werden dabei nur abgelegt (siehe `entscheidungFuer`). */
export const automatikWahl = (v: Vorschlag): string[] => v.zeilen.filter((x) => x.waehlbar && (x.gruppe === "neu" || x.gruppe === "geaendert" || x.gruppe === "aelter")).map((x) => x.schluessel);
