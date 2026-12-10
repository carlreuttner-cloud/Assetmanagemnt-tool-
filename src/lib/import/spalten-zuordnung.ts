/**
 * Spaltenzuordnung „Spalte in der Datei → Feld“ für Tabellenimporte.
 *
 * Die Fachparser erkennen Spalten an festen Namen (`*_SPALTEN`). Heißt eine Pflichtspalte in der Datei
 * anders, ordnet der Benutzer sie einmal zu; die Zuordnung wird je Absender gespeichert und beim nächsten
 * Mal automatisch angewandt. Technisch ersetzt die Zuordnung nur die Namen in der Kopfzeile durch den
 * festen Namen des Felds – gelesen wird weiter ausschließlich vom deterministischen Parser.
 */
import { createHash } from "node:crypto";
import { normalisiere } from "./csv";
import { DATEV_SPALTEN } from "./datev";
import { KREDITBUCHUNG_SPALTEN } from "./kreditbuchungen";
import { LEERSTAND_SPALTEN } from "./leerstandsliste";
import { MIETERLISTE_SPALTEN } from "./mieterliste";

type Synonyme = Record<string, readonly string[]>;

export interface ZuordnungsArt {
  synonyme: Synonyme;
  /** Felder, die als Pflicht markiert werden */
  pflicht: readonly string[];
  /** Reichen die zugeordneten Felder, damit der Parser die Tabelle liest? (wie `istKopf` im Parser) */
  vollstaendig: (felder: Set<string>) => boolean;
}

export const ZUORDNUNG_ARTEN = {
  MIETERLISTE: {
    synonyme: MIETERLISTE_SPALTEN,
    pflicht: ["einheit", "mieter", "sollMiete"],
    vollstaendig: (f) => f.has("einheit") && f.has("mieter") && f.has("sollMiete"),
  },
  KREDITBUCHUNGEN: {
    synonyme: KREDITBUCHUNG_SPALTEN,
    pflicht: ["datum", "betrag"],
    vollstaendig: (f) => f.has("datum") && (f.has("betrag") || (f.has("soll") && f.has("haben"))),
  },
  LEERSTANDSLISTE: {
    synonyme: LEERSTAND_SPALTEN,
    pflicht: ["einheit"],
    vollstaendig: (f) => f.has("einheit"),
  },
  DATEV: {
    synonyme: DATEV_SPALTEN,
    pflicht: ["konto", "saldo"],
    vollstaendig: (f) => f.has("konto") && (f.has("saldo") || (f.has("saldoSoll") && f.has("saldoHaben"))),
  },
} satisfies Record<string, ZuordnungsArt>;

export type ZuordnungsImportArt = keyof typeof ZUORDNUNG_ARTEN;

/** Gespeicherte Zuordnung: normalisierter Spaltenname der Datei → Feld ("" = Spalte nicht verwenden). */
export type Zuordnung = Record<string, string>;

const SUCHZEILEN = 40;

/** Welches Feld erkennt der Parser an diesem Spaltennamen? */
export function erkanntesFeld(name: string, synonyme: Synonyme): string | null {
  const n = normalisiere(name);
  if (!n) return null;
  for (const [feld, liste] of Object.entries(synonyme)) if (liste.includes(n)) return feld;
  return null;
}

const istZahlOderDatum = (s: string) => /^[-+]?[\d.,\s€%]+$/.test(s) || /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(s);

/**
 * Vermutliche Kopfzeile für die Zuordnung: die Zeile mit den meisten erkannten Spaltennamen, bei Gleichstand
 * die mit den meisten Textzellen (keine Zahlen, keine Daten). Gibt die Spalten mit Namen und erkanntem Feld zurück.
 */
export function kopfKandidat(zeilen: string[][], synonyme: Synonyme): { index: number; spalten: Array<{ schluessel: string; name: string; feld: string | null }> } | null {
  let beste: { index: number; punkte: number } | null = null;
  for (let i = 0; i < Math.min(zeilen.length, SUCHZEILEN); i++) {
    const texte = zeilen[i].filter((f) => f.trim() && !istZahlOderDatum(f.trim()));
    if (texte.length < 2) continue;
    const erkannt = zeilen[i].filter((f) => erkanntesFeld(f, synonyme)).length;
    const punkte = erkannt * 1000 + texte.length;
    if (!beste || punkte > beste.punkte) beste = { index: i, punkte };
  }
  if (!beste) return null;
  const spalten = zeilen[beste.index]
    .map((name) => ({ schluessel: normalisiere(name), name: name.trim(), feld: erkanntesFeld(name, synonyme) }))
    .filter((s) => s.schluessel);
  // Doppelte Spaltennamen nur einmal anbieten (die Zuordnung gilt je Name).
  const gesehen = new Set<string>();
  return { index: beste.index, spalten: spalten.filter((s) => (gesehen.has(s.schluessel) ? false : (gesehen.add(s.schluessel), true))) };
}

/**
 * Wendet eine Zuordnung an: In der Kopfzeile (der Zeile mit den meisten zugeordneten Namen) werden die
 * zugeordneten Spalten in den festen Namen des Felds umbenannt. Andere Spalten derselben Zeile, die der Parser
 * sonst für ein zugeordnetes Feld halten würde, werden neutralisiert, damit die Wahl des Benutzers gilt.
 */
export function wendeZuordnungAn(zeilen: string[][], zuordnung: Zuordnung, synonyme: Synonyme): string[][] {
  const schluessel = Object.keys(zuordnung);
  if (schluessel.length === 0) return zeilen;
  let kopf = -1;
  let treffer = 0;
  for (let i = 0; i < Math.min(zeilen.length, SUCHZEILEN); i++) {
    const n = zeilen[i].filter((f) => schluessel.includes(normalisiere(f))).length;
    if (n > treffer) {
      treffer = n;
      kopf = i;
    }
  }
  if (kopf < 0) return zeilen;
  const zugeordnet = new Set(Object.values(zuordnung).filter(Boolean));
  const neu = zeilen.map((z) => [...z]);
  neu[kopf] = zeilen[kopf].map((name) => {
    const k = normalisiere(name);
    if (k in zuordnung) {
      const feld = zuordnung[k];
      return feld && synonyme[feld] ? synonyme[feld][0] : `ohne zuordnung ${name}`;
    }
    const sonst = erkanntesFeld(name, synonyme);
    return sonst && zugeordnet.has(sonst) ? `ohne zuordnung ${name}` : name;
  });
  return neu;
}

/** Bereinigt eine Zuordnung aus dem Browser: nur bekannte Felder, jedes Feld höchstens einmal. */
export function pruefeZuordnung(roh: unknown, synonyme: Synonyme): Zuordnung {
  if (!roh || typeof roh !== "object" || Array.isArray(roh)) return {};
  const aus: Zuordnung = {};
  const vergeben = new Set<string>();
  for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
    const schluessel = normalisiere(String(k)).slice(0, 100);
    if (!schluessel || typeof v !== "string") continue;
    if (v === "") aus[schluessel] = "";
    else if (synonyme[v] && !vergeben.has(v)) {
      aus[schluessel] = v;
      vergeben.add(v);
    }
  }
  return aus;
}

/** Schlüssel für den Aufbau einer Kopfzeile (für Absender ohne bekannte Hausverwaltung, Bank oder Upload-Link). */
export function kopfSchluessel(namen: string[]): string {
  const text = namen.map(normalisiere).filter(Boolean).join("|");
  return `kopf:${createHash("sha256").update(text).digest("hex").slice(0, 24)}`;
}
