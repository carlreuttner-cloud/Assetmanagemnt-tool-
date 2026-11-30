/**
 * Gemeinsamer Rahmen für Berichte auf Knopfdruck (Teil 1): Bankbericht, Prüfungsunterlagen,
 * Jahresabschluss-Vorbereitung, Investorenbericht. Ein Bericht wird beim Erstellen vollständig
 * berechnet und als `BerichtInhalt` eingefroren (nur Text und Rohwerte, keine Verweise auf
 * veränderliche Daten). Ansicht, PDF und Excel lesen nur diesen Inhalt.
 *
 * Regeln: jede Zahl mit Quelle und Stichtag (eigene Spalten bzw. `quelle`/`stichtag` je Zelle),
 * fehlende Werte als „unbekannt“ (`roh: null`, `unbekannt: true`) und in `luecken` gesammelt,
 * nie als 0. Reine Funktionen ohne Datenbank.
 */
import type { IsoDatum } from "./datum";
import type { Formatierer } from "./format";
import type { Decimal } from "./geld";

export const BERICHT_ARTEN = ["BANKBERICHT", "PRUEFUNGSUNTERLAGEN", "JAHRESABSCHLUSS", "INVESTORENBERICHT"] as const;
export type BerichtArt = (typeof BERICHT_ARTEN)[number];

export type ZellTyp = "text" | "betrag" | "prozent" | "faktor" | "flaeche" | "datum" | "zahl";

export interface Zelle {
  text: string;
  typ?: ZellTyp;
  /** Rohwert für Excel: Dezimalzahl mit Punkt (Prozent als Prozentpunkte) bzw. JJJJ-MM-TT; null = unbekannt */
  roh?: string | null;
  unbekannt?: boolean;
  quelle?: string;
  stichtag?: IsoDatum;
  /** Herleitung bzw. Formel */
  hinweis?: string;
  ton?: "gut" | "schlecht" | "warnung";
  fett?: boolean;
  /** Stelle, die vor der Freigabe geprüft werden sollte (Abweichung, Entwurf, Schätzung) */
  pruefen?: string;
}

export type Block =
  | { art: "text"; text: string; ton?: "hinweis" | "warnung" }
  | { art: "angaben"; zeilen: Array<{ label: string; wert: Zelle }> }
  | { art: "tabelle"; titel?: string; spalten: Array<{ titel: string; typ?: ZellTyp }>; zeilen: Zelle[][]; summe?: Zelle[] };

export interface Abschnitt {
  id: string;
  titel: string;
  bloecke: Block[];
}

export interface BerichtInhalt {
  version: 1;
  art: BerichtArt;
  titel: string;
  untertitel: string;
  mandant: string;
  /** z. B. Name der Gesellschaft oder des Kredits */
  umfang: string;
  stichtag: IsoDatum;
  geschaeftsjahr: number | null;
  erstelltAm: string;
  erstelltVon: string;
  /** deutliche Kennzeichnung, z. B. „Entwurf / Vorbereitung für Steuerberater bzw. Wirtschaftsprüfer“ */
  kennzeichnung: string | null;
  abschnitte: Abschnitt[];
  /** fehlende Werte mit Ort */
  luecken: Array<{ abschnitt: string; text: string }>;
  /** verwendete Quellen (Dokumente, Datenbestände) */
  quellen: string[];
}

export interface BerichtStatusAngabe {
  status: "ENTWURF" | "FREIGEGEBEN" | "VERWORFEN";
  freigegebenVon: string | null;
  freigegebenAm: Date | null;
}

/**
 * Baut Zellen mit einheitlicher Formatierung; „unbekannt“ statt 0. `fehlt` erklärt einen
 * unbekannten Wert und wird bei bekannten Werten weggelassen; `hinweis` (Formel) gilt immer.
 */
export function zellen(f: Formatierer, unbekannt: string) {
  type Optionen = Partial<Zelle> & { fehlt?: string };
  const ohne = (o: Optionen): Partial<Zelle> => {
    const kopie = { ...o };
    delete kopie.fehlt;
    return kopie;
  };
  const leer = (typ: ZellTyp, { fehlt, ...o }: Optionen = {}): Zelle => ({ text: unbekannt, typ, roh: null, unbekannt: true, ...o, ...(fehlt ? { hinweis: fehlt } : {}) });
  return {
    text: (text: string | null | undefined, o: Optionen = {}): Zelle => ({ text: text || "–", typ: "text", ...ohne(o) }),
    betrag: (d: Decimal | null | undefined, o: Optionen = {}): Zelle => (d == null ? leer("betrag", o) : { text: f.betrag(d), typ: "betrag", roh: d.toFixed(2), ...ohne(o) }),
    prozent: (d: Decimal | null | undefined, stellen = 2, o: Optionen = {}): Zelle =>
      d == null ? leer("prozent", o) : { text: f.prozent(d, stellen), typ: "prozent", roh: d.toFixed(Math.max(stellen, 4)), ...ohne(o) },
    faktor: (d: Decimal | null | undefined, o: Optionen = {}): Zelle => (d == null ? leer("faktor", o) : { text: f.faktor(d, 2), typ: "faktor", roh: d.toFixed(4), ...ohne(o) }),
    flaeche: (d: Decimal | null | undefined, o: Optionen = {}): Zelle => (d == null ? leer("flaeche", o) : { text: f.flaeche(d), typ: "flaeche", roh: d.toFixed(2), ...ohne(o) }),
    datum: (d: IsoDatum | null | undefined, o: Optionen = {}): Zelle => (d ? { text: f.datum(d), typ: "datum", roh: d, ...ohne(o) } : leer("datum", o)),
    zahl: (n: number | null | undefined, o: Optionen = {}): Zelle => (n == null ? leer("zahl", o) : { text: f.zahl(n, 0), typ: "zahl", roh: String(n), ...ohne(o) }),
    unbekannt: leer,
  };
}

/** Sammelt die unbekannten Zellen eines Abschnitts als Datenlücken (mit Zeilenbezeichnung). */
export function sammleLuecken(abschnitte: Abschnitt[], fehlt: string): Array<{ abschnitt: string; text: string }> {
  const liste: Array<{ abschnitt: string; text: string }> = [];
  for (const a of abschnitte) {
    for (const b of a.bloecke) {
      if (b.art === "angaben") for (const z of b.zeilen) if (z.wert.unbekannt) liste.push({ abschnitt: a.titel, text: `${z.label}: ${z.wert.hinweis ?? fehlt}` });
      if (b.art === "tabelle")
        for (const zeile of b.zeilen)
          zeile.forEach((z, i) => {
            if (z.unbekannt) liste.push({ abschnitt: a.titel, text: `${zeile[0]?.text ?? ""} – ${b.spalten[i]?.titel ?? ""}${z.hinweis ? `: ${z.hinweis}` : ""}` });
          });
    }
  }
  return liste;
}

/** Stellen, die vor der Freigabe geprüft werden sollten (für die Vorschau). */
export function pruefstellen(inhalt: Pick<BerichtInhalt, "abschnitte">): Array<{ abschnitt: string; text: string }> {
  const liste: Array<{ abschnitt: string; text: string }> = [];
  const zelle = (a: Abschnitt, z: Zelle, ort: string) => {
    if (z.pruefen) liste.push({ abschnitt: a.titel, text: `${ort}: ${z.pruefen}` });
  };
  for (const a of inhalt.abschnitte)
    for (const b of a.bloecke) {
      if (b.art === "angaben") for (const z of b.zeilen) zelle(a, z.wert, z.label);
      if (b.art === "tabelle") for (const zeile of b.zeilen) zeile.forEach((z, i) => zelle(a, z, `${zeile[0]?.text ?? ""} – ${b.spalten[i]?.titel ?? ""}`));
    }
  return liste;
}

/** Vier-Augen-Prinzip: Freigabe nur durch eine andere Person als den Ersteller, nur im Entwurf. */
export function freigabeMoeglich(bericht: { status: string; erstelltVonId: string }, benutzerId: string): "ja" | "selbst" | "status" {
  if (bericht.status !== "ENTWURF") return "status";
  return bericht.erstelltVonId === benutzerId ? "selbst" : "ja";
}

/** Export (PDF, Excel) erst nach Freigabe. */
export const exportErlaubt = (status: string) => status === "FREIGEGEBEN";
