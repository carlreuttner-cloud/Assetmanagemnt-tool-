/**
 * Herkunft: „← Zurück zu …“ und Pfad der letzten Stationen.
 *
 * Der Verlauf liegt nur im Browser-Tab (sessionStorage), nie auf dem Server; andere Benutzer sehen ihn nicht.
 * Eine Station ist eine Seite (Pfad); Änderungen von Filtern, Sortierung oder Seite der Liste (Suchparameter)
 * aktualisieren die Station, statt eine neue anzulegen. Diese Datei enthält nur reine Logik (testbar),
 * die Anzeige steht in `src/components/herkunft.tsx`.
 */

export const HERKUNFT_SPEICHER = "herkunft-verlauf-v1";
/** Ziel-Station eines Klicks auf den Zurück-Knopf oder den Pfad (Index im Verlauf). */
export const HERKUNFT_SPRUNG = "herkunft-sprung-v1";
/** Höchstens so viele Stationen sichtbar (inkl. aktueller Seite). */
export const HERKUNFT_MAX_STATIONEN = 5;
/** Höchstens so viele Einträge im Tab-Verlauf behalten. */
export const HERKUNFT_MAX_VERLAUF = 30;

export const OBJEKT_ARTEN = ["haus", "gesellschaft", "kredit", "mieter", "portfolio"] as const;
export type ObjektArt = (typeof OBJEKT_ARTEN)[number];

const ID = "([A-Za-z0-9_-]+)";
const RESERVIERT = new Set(["neu", "kredite", "referenzzinsen", "personen", "vertraege", "einheiten"]);

/** Detailseiten, deren Objekt als Herkunft gilt (Reihenfolge: spezieller zuerst). */
const OBJEKT_MUSTER: Array<{ art: ObjektArt; muster: RegExp }> = [
  { art: "kredit", muster: new RegExp(`^/gesellschaften/kredite/${ID}$`) },
  { art: "gesellschaft", muster: new RegExp(`^/gesellschaften/${ID}$`) },
  { art: "haus", muster: new RegExp(`^/haeuser/${ID}$`) },
  { art: "mieter", muster: new RegExp(`^/mieter/personen/${ID}$`) },
  { art: "portfolio", muster: new RegExp(`^/portfolios/${ID}$`) },
];

export type HerkunftObjekt = { art: ObjektArt; id: string };

/** Objekt einer Detailseite aus dem Pfad, sonst null. */
export function objektAusPfad(pfad: string): HerkunftObjekt | null {
  for (const { art, muster } of OBJEKT_MUSTER) {
    const m = muster.exec(pfad);
    if (m && !RESERVIERT.has(m[1])) return { art, id: m[1] };
  }
  return null;
}

/**
 * Seiten mit Objektauswahl und ihr Suchparameter je Objektart. Wird so eine Seite aus einem Objekt
 * heraus geöffnet und ist noch nichts gewählt, wird das Herkunftsobjekt vorausgewählt.
 * Neue Seiten mit Objektauswahl hier eintragen.
 */
export const VORAUSWAHL: Record<string, Partial<Record<ObjektArt, string>>> = {
  "/auswertungen": { haus: "h", gesellschaft: "g", portfolio: "p" },
  "/leerstaende": { haus: "h", gesellschaft: "g" },
  "/investitionen": { haus: "h", gesellschaft: "g" },
  "/fehlende-daten": { haus: "h", gesellschaft: "g" },
  "/mieter": { haus: "haus" },
  "/rueckstaende": { haus: "haus" },
  "/haeuser": { gesellschaft: "gesellschaft" },
  "/fristen": { gesellschaft: "g" },
  "/kredite": { gesellschaft: "g" },
  "/kreditspiegel": { gesellschaft: "g" },
  "/monatsende": { gesellschaft: "g" },
  "/gesellschaftskonten": { gesellschaft: "g" },
  "/quartalszahlungen": { gesellschaft: "g" },
  "/liquiditaet": { gesellschaft: "g" },
  "/tilgungsplaene": { gesellschaft: "g" },
  "/zinsanpassungen": { gesellschaft: "g" },
  "/notizen": { gesellschaft: "g" },
  "/budget": { gesellschaft: "gesellschaft" },
  "/plan-ist": { gesellschaft: "gesellschaft" },
  "/instandhaltung": { gesellschaft: "gesellschaft" },
};

/**
 * Zieladresse mit vorausgewähltem Herkunftsobjekt, oder null, wenn nichts zu ändern ist.
 * `bezug` sind übergeordnete Objekte der Herkunft (z. B. die Gesellschaft eines Hauses), falls die
 * Zielseite das Objekt selbst nicht kennt. Ist auf der Zielseite schon etwas gewählt, bleibt es.
 */
export function mitVorauswahl(ziel: string, herkunft: HerkunftObjekt | null, bezug: HerkunftObjekt[] = []): string | null {
  if (!herkunft) return null;
  const url = new URL(ziel, "http://x");
  const regel = VORAUSWAHL[url.pathname];
  if (!regel) return null;
  const gewaehlt = Object.values(regel).some((p) => p && url.searchParams.get(p));
  if (gewaehlt) return null;
  for (const o of [herkunft, ...bezug]) {
    const param = regel[o.art];
    if (param) {
      url.searchParams.set(param, o.id);
      return url.pathname + url.search + url.hash;
    }
  }
  return null;
}

/** Bezug im DOM: `data-herkunft-bezug="gesellschaft:<id>"` (mehrere mit Leerzeichen getrennt). */
export function leseBezug(text: string | null | undefined): HerkunftObjekt[] {
  if (!text) return [];
  return text
    .split(/\s+/)
    .map((teil) => teil.split(":"))
    .filter((x): x is [ObjektArt, string] => x.length === 2 && (OBJEKT_ARTEN as readonly string[]).includes(x[0]) && /^[A-Za-z0-9_-]+$/.test(x[1]))
    .map(([art, id]) => ({ art, id }));
}

/** Zustand einer Station zum Wiederherstellen beim Rücksprung. */
export type StationZustand = {
  scroll?: number;
  /** offen/zu je `<details>` im Inhalt, in Dokumentreihenfolge */
  details?: boolean[];
  /** offen/zu je Aufklapp-Knopf (`aria-expanded`) im Inhalt */
  aufklapp?: boolean[];
};

export type Station = {
  /** Pfad mit Suchparametern (Filter, Sortierung, Seite, Reiter) */
  url: string;
  pfad: string;
  titel?: string;
  objekt?: HerkunftObjekt | null;
  bezug?: HerkunftObjekt[];
  zustand?: StationZustand;
};

export type Verlauf = { eintraege: Station[]; index: number };

export type Schritt = { verlauf: Verlauf; art: "neu" | "gleich" | "zurueck" | "vor" | "sprung" | "start" };

function pfadVon(url: string): string {
  return new URL(url, "http://x").pathname;
}

function station(url: string): Station {
  const pfad = pfadVon(url);
  return { url, pfad, objekt: objektAusPfad(pfad) };
}

/**
 * Verlauf nach einer Navigation zu `url` fortschreiben.
 * - gleicher Pfad: nur Filter/Sortierung/Seite geändert → Station aktualisieren,
 * - Pfad der vorigen/nächsten Station: Zurück/Vor (Browser-Knopf oder Zurück-Knopf),
 * - `sprung`: Klick auf eine Station im Pfad,
 * - sonst neue Station; was nach der aktuellen Station lag, fällt weg.
 */
export function navigiere(verlauf: Verlauf | null, url: string, sprung: number | null = null): Schritt {
  const pfad = pfadVon(url);
  if (!verlauf || verlauf.eintraege.length === 0 || verlauf.index < 0 || verlauf.index >= verlauf.eintraege.length) {
    return { verlauf: { eintraege: [station(url)], index: 0 }, art: "start" };
  }
  const eintraege = verlauf.eintraege.map((e) => ({ ...e }));
  const setze = (index: number, art: Schritt["art"]): Schritt => {
    eintraege[index] = { ...eintraege[index], url };
    return { verlauf: { eintraege, index }, art };
  };
  if (sprung !== null && eintraege[sprung]?.pfad === pfad) return setze(sprung, "sprung");
  const i = verlauf.index;
  if (eintraege[i].pfad === pfad) return setze(i, "gleich");
  if (eintraege[i - 1]?.pfad === pfad) return setze(i - 1, "zurueck");
  if (eintraege[i + 1]?.pfad === pfad) return setze(i + 1, "vor");
  let neu = [...eintraege.slice(0, i + 1), station(url)];
  if (neu.length > HERKUNFT_MAX_VERLAUF) neu = neu.slice(neu.length - HERKUNFT_MAX_VERLAUF);
  return { verlauf: { eintraege: neu, index: neu.length - 1 }, art: "neu" };
}

/** Sichtbare Stationen (höchstens 5, ältere fallen weg) mit ihrem Index im Verlauf; die letzte ist die aktuelle Seite. */
export function sichtbareStationen(verlauf: Verlauf | null): Array<{ station: Station; index: number }> {
  if (!verlauf || verlauf.index <= 0) return [];
  const start = Math.max(0, verlauf.index - (HERKUNFT_MAX_STATIONEN - 1));
  return verlauf.eintraege.slice(start, verlauf.index + 1).map((station, k) => ({ station, index: start + k }));
}

/** Gespeicherten Verlauf lesen; Unlesbares gilt als leer. */
export function leseVerlauf(text: string | null): Verlauf | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Verlauf;
    if (!v || !Array.isArray(v.eintraege) || typeof v.index !== "number") return null;
    if (!v.eintraege.every((e) => e && typeof e.url === "string" && typeof e.pfad === "string")) return null;
    return v;
  } catch {
    return null;
  }
}

/**
 * Wurde die Seite direkt aufgerufen (Adresse eingetippt, Link von außen, neues Fenster)?
 * Dann gibt es keinen Herkunftsort. Neu laden und Browser-Zurück behalten den Verlauf des Tabs.
 */
export function istDirektaufruf(navigationsart: string | undefined, referrer: string, origin: string): boolean {
  if (navigationsart === "reload" || navigationsart === "back_forward") return false;
  if (!referrer) return true;
  try {
    return new URL(referrer).origin !== origin;
  } catch {
    return true;
  }
}
