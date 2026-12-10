/**
 * Aktualitätsregel: Welcher Stand eines Einzelwerts gilt? Reine Funktionen (ohne Datenbank, ohne KI).
 *
 * 1. Neuerer Stichtag gewinnt: der neue Wert wird AKTUELL, der bisherige ABGELOEST.
 * 2. Älterer Stichtag als der Bestand: der Wert wird nur als ABGELOEST abgelegt und ändert keine Ansicht.
 * 3. Gleicher Stichtag, anderer Wert: Konflikt. Nie automatisch; der Benutzer entscheidet.
 * 4. Kein Stichtag erkennbar: der Benutzer gibt ihn an. Ohne Stichtag keine automatische Übernahme.
 * 5. Werte mit eigener Zeitreihe (Kontostände, Mieterstände, Salden, Verkehrswerte, Mietänderungen) werden nicht
 *    abgelöst, sondern als weiterer Punkt der Reihe gespeichert.
 *
 * Hat der Bestand einen Wert ohne bekannten Stichtag (z. B. von Hand eingegeben), lässt sich nicht sagen, was
 * neuer ist: Das zählt als Konflikt (Benutzer entscheidet), nie als automatische Ablösung.
 */
import type { IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";

export type FassungFall = "NEU" | "GLEICH" | "NEUER" | "AELTER" | "KONFLIKT" | "OHNE_STICHTAG" | "ZEITREIHE";

/** Was mit dem neuen Wert geschieht, wenn der Benutzer nichts anderes wählt. */
export type FassungWirkung = "uebernehmen" | "ablegen" | "entscheiden" | "nichts" | "reihe";

export type WertTyp = "datum" | "betrag" | "prozent" | "zahl" | "text";

export interface Beurteilung {
  fall: FassungFall;
  wirkung: FassungWirkung;
  /** Darf ohne Klick übernommen bzw. abgelegt werden (Import-Adresse, Team-Postfach)? Konflikt und fehlender Stichtag nie. */
  automatisch: boolean;
}

const istZahl = (typ: WertTyp) => typ === "betrag" || typ === "prozent" || typ === "zahl";

/** Gleichheit in Rohform: Zahlen als Decimal (1250 = 1250.00), Text ohne Rand und Groß/Klein. null/leer = kein Wert. */
export function gleicherWert(typ: WertTyp, a: string | null | undefined, b: string | null | undefined): boolean {
  const x = (a ?? "").trim();
  const y = (b ?? "").trim();
  if (!x || !y) return x === y;
  if (istZahl(typ)) {
    try {
      return dezimal(x).equals(dezimal(y));
    } catch {
      return x === y;
    }
  }
  if (typ === "datum") return x.slice(0, 10) === y.slice(0, 10);
  return x.replace(/\s+/g, " ").toLocaleLowerCase("de-DE") === y.replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
}

export function beurteile(e: {
  typ: WertTyp;
  /** Wert gehört zu einer Zeitreihe (Fall 5) */
  zeitreihe?: boolean;
  /** Geltender Wert im Bestand; `wert: null` = es gibt noch keinen */
  bestand: { wert: string | null; stichtag: IsoDatum | null };
  neu: { wert: string; stichtag: IsoDatum | null };
}): Beurteilung {
  if (e.zeitreihe) return { fall: "ZEITREIHE", wirkung: "reihe", automatisch: e.neu.stichtag !== null };
  const leer = e.bestand.wert === null || e.bestand.wert.trim() === "";
  if (!leer && gleicherWert(e.typ, e.bestand.wert, e.neu.wert)) return { fall: "GLEICH", wirkung: "nichts", automatisch: true };
  if (e.neu.stichtag === null) return { fall: "OHNE_STICHTAG", wirkung: "entscheiden", automatisch: false };
  if (leer) return { fall: "NEU", wirkung: "uebernehmen", automatisch: true };
  if (e.bestand.stichtag === null) return { fall: "KONFLIKT", wirkung: "entscheiden", automatisch: false };
  if (e.neu.stichtag > e.bestand.stichtag) return { fall: "NEUER", wirkung: "uebernehmen", automatisch: true };
  if (e.neu.stichtag < e.bestand.stichtag) return { fall: "AELTER", wirkung: "ablegen", automatisch: true };
  return { fall: "KONFLIKT", wirkung: "entscheiden", automatisch: false };
}

/** Entscheidung des Benutzers je Wert im Vorschlag. */
export type FassungEntscheidung = "uebernehmen" | "ablegen" | "verwerfen";

export type FassungStatus = "AKTUELL" | "ABGELOEST" | "VERWORFEN";

/**
 * Ergebnis einer Entscheidung: Status der neuen Fassung und ob der Wert im Datensatz geändert wird.
 * - Ohne Stichtag wird nie übernommen (Fall 4); „ablegen“ und „verwerfen“ gehen immer.
 * - Ein älterer Stand (Fall 2) ändert nie den Datensatz, auch nicht mit „übernehmen“.
 * - Gleiche Werte ändern nichts.
 */
export function wendeAn(b: Beurteilung, entscheidung: FassungEntscheidung): { status: FassungStatus; schreibt: boolean; loestAb: boolean } | null {
  if (b.fall === "GLEICH" || b.fall === "ZEITREIHE") return null;
  if (entscheidung === "verwerfen") return { status: "VERWORFEN", schreibt: false, loestAb: false };
  if (entscheidung === "ablegen" || b.fall === "AELTER") return { status: "ABGELOEST", schreibt: false, loestAb: false };
  if (b.fall === "OHNE_STICHTAG") return null;
  return { status: "AKTUELL", schreibt: true, loestAb: true };
}
