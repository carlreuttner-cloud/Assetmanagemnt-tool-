/**
 * Transaktionsdatenraum (reine Funktionen): Status des Links, Antwortformat der KI und ihre Prüfung.
 *
 * Die KI beantwortet eine Frage nur aus den freigegebenen Dokumenten und nennt je Aussage eine
 * Fundstelle (Dokument, Seite, wörtliches Zitat). Der Code prüft jede Fundstelle: Das Dokument muss
 * freigegeben sein und das Zitat muss wirklich auf der Seite stehen, sonst wird sie verworfen.
 * Eine Antwort ohne belegte Fundstelle gilt als nicht belegt. Sichtbar wird für die Gegenpartei
 * erst, was ein Mitarbeiter freigibt.
 */
import { findeZitat, normalisiere } from "./vertragsauslese";

export const MAX_GUELTIG_TAGE = 365;
export const MAX_FRAGE = 2000;
export const MAX_ANTWORT = 6000;
export const MAX_OFFENE_FRAGEN = 50;
export const MAX_ZITAT = 400;
/** Höchstens so viele Zeichen Dokumenttext gehen an die KI (rund 60 Seiten). */
export const MAX_ZEICHEN = 180_000;

export type RaumStatus = "aktiv" | "abgelaufen" | "widerrufen";

export function raumStatus(r: { gueltigBis: Date; widerrufenAm: Date | null }, jetzt = new Date()): RaumStatus {
  if (r.widerrufenAm) return "widerrufen";
  if (r.gueltigBis.getTime() <= jetzt.getTime()) return "abgelaufen";
  return "aktiv";
}

export type EreignisArt =
  | "ANGELEGT"
  | "GEAENDERT"
  | "SCHLUESSEL_ERNEUERT"
  | "WIDERRUFEN"
  | "DOKUMENT_FREIGEGEBEN"
  | "DOKUMENT_ENTZOGEN"
  | "AUFGERUFEN"
  | "DOKUMENT_GELADEN"
  | "FRAGE_GESTELLT"
  | "KI_ENTWURF"
  | "ANTWORT_FREIGEGEBEN"
  | "FRAGE_ABGELEHNT";

export const EREIGNIS_ARTEN: EreignisArt[] = [
  "ANGELEGT",
  "GEAENDERT",
  "SCHLUESSEL_ERNEUERT",
  "WIDERRUFEN",
  "DOKUMENT_FREIGEGEBEN",
  "DOKUMENT_ENTZOGEN",
  "AUFGERUFEN",
  "DOKUMENT_GELADEN",
  "FRAGE_GESTELLT",
  "KI_ENTWURF",
  "ANTWORT_FREIGEGEBEN",
  "FRAGE_ABGELEHNT",
];

/** Ein freigegebenes Dokument mit seinem Text je Seite. */
export interface RaumDokument {
  id: string;
  titel: string;
  seiten: string[];
}

export interface Fundstelle {
  dokumentId: string;
  titel: string;
  seite: number;
  zitat: string;
}

export interface GepruefteRaumAntwort {
  antwort: string;
  fundstellen: Fundstelle[];
  verworfen: Array<{ dokument: number; seite: number; zitat: string; grund: "dokumentUnbekannt" | "zitatNichtGefunden" }>;
  /** Die KI sagt selbst, dass die Unterlagen die Frage nicht beantworten */
  nichtBeantwortbar: boolean;
  /** Text wurde für die KI gekürzt (nicht alle Seiten gelesen) */
  gekuerzt: boolean;
  /** Antwort ohne einzige belegte Fundstelle */
  ohneBeleg: boolean;
}

export const ANTWORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["antwort", "fundstellen", "nichtBeantwortbar"],
  properties: {
    antwort: { type: "string", description: "Antwort auf Deutsch, sachlich, nur aus den Dokumenten" },
    fundstellen: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["dokument", "seite", "zitat"],
        properties: {
          dokument: { type: "integer", description: "Nummer des Dokuments (D1 = 1)" },
          seite: { type: "integer", description: "Seitennummer ab 1" },
          zitat: { type: "string", description: "Wörtliches Zitat von dieser Seite, das die Antwort belegt" },
        },
      },
    },
    nichtBeantwortbar: { type: "boolean", description: "true, wenn die Dokumente die Frage nicht beantworten" },
  },
} as const;

/** Dokumente für die KI: „=== D1: Titel, Seite 1 ===“, höchstens MAX_ZEICHEN. */
export function dokumenteAlsText(dokumente: RaumDokument[]): { text: string; gekuerzt: boolean } {
  const teile: string[] = [];
  let laenge = 0;
  for (let d = 0; d < dokumente.length; d++) {
    for (let s = 0; s < dokumente[d].seiten.length; s++) {
      const teil = `=== D${d + 1}: ${dokumente[d].titel}, Seite ${s + 1} ===\n${dokumente[d].seiten[s]}`;
      if (laenge + teil.length > MAX_ZEICHEN) return { text: teile.join("\n\n"), gekuerzt: true };
      teile.push(teil);
      laenge += teil.length;
    }
  }
  return { text: teile.join("\n\n"), gekuerzt: false };
}

/** Prüft die Antwort der KI gegen die freigegebenen Dokumente. Wirft bei falschem Format. */
export function pruefeRaumAntwort(json: unknown, dokumente: RaumDokument[], gekuerzt: boolean): GepruefteRaumAntwort {
  if (!json || typeof json !== "object") throw new Error("Format");
  const o = json as Record<string, unknown>;
  if (typeof o.antwort !== "string" || !Array.isArray(o.fundstellen) || typeof o.nichtBeantwortbar !== "boolean") throw new Error("Format");
  const fundstellen: Fundstelle[] = [];
  const verworfen: GepruefteRaumAntwort["verworfen"] = [];
  for (const f of o.fundstellen) {
    if (!f || typeof f !== "object") continue;
    const { dokument, seite, zitat } = f as Record<string, unknown>;
    if (typeof dokument !== "number" || typeof seite !== "number" || typeof zitat !== "string") continue;
    const z = zitat.trim().slice(0, MAX_ZITAT);
    const d = Number.isInteger(dokument) ? dokumente[dokument - 1] : undefined;
    if (!d) {
      verworfen.push({ dokument, seite, zitat: z, grund: "dokumentUnbekannt" });
      continue;
    }
    const gefunden = findeZitat(d.seiten, seite, z);
    if (gefunden === null) {
      verworfen.push({ dokument, seite, zitat: z, grund: "zitatNichtGefunden" });
      continue;
    }
    if (fundstellen.some((x) => x.dokumentId === d.id && x.seite === gefunden && normalisiere(x.zitat) === normalisiere(z))) continue;
    fundstellen.push({ dokumentId: d.id, titel: d.titel, seite: gefunden, zitat: z });
  }
  const antwort = o.antwort.trim().slice(0, MAX_ANTWORT);
  return { antwort, fundstellen, verworfen, nichtBeantwortbar: o.nichtBeantwortbar, gekuerzt, ohneBeleg: fundstellen.length === 0 };
}

const STOPPWOERTER = new Set(
  "der die das den dem des ein eine einer eines einem einen und oder wie was wer wann wo ist sind gibt es im in am an auf für von mit zu zum zur bei nach über unter aus wird werden wurde hat haben bitte welche welcher welches gilt ihr ihre sie wir uns".split(" "),
);

/** Suchwörter einer Frage: ohne Füllwörter, mindestens vier Buchstaben. */
export function suchwoerter(frage: string): string[] {
  const w = normalisiere(frage)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((x) => x.length >= 4 && !STOPPWOERTER.has(x));
  return [...new Set(w)];
}

/**
 * Beispielantwort ohne KI (Entwicklung ohne API-Schlüssel): die Zeile mit den meisten Suchwörtern
 * als Zitat. Danach folgt dieselbe Prüfung wie bei der KI.
 */
export function demoRaumAntwort(frage: string, dokumente: RaumDokument[]): unknown {
  const woerter = suchwoerter(frage);
  let beste: { d: number; s: number; zeile: string; treffer: number } | null = null;
  dokumente.forEach((dok, d) =>
    dok.seiten.forEach((text, s) => {
      for (const zeile of text.split("\n").map((z) => z.trim()).filter((z) => z.length >= 20)) {
        const n = normalisiere(zeile);
        const treffer = woerter.filter((w) => n.includes(w)).length;
        if (treffer > 0 && (!beste || treffer > beste.treffer)) beste = { d, s, zeile, treffer };
      }
    }),
  );
  const b = beste as { d: number; s: number; zeile: string; treffer: number } | null;
  if (!b) return { antwort: "", fundstellen: [], nichtBeantwortbar: true };
  return {
    antwort: `Laut ${dokumente[b.d].titel} (Seite ${b.s + 1}): ${b.zeile.slice(0, MAX_ZITAT)}`,
    fundstellen: [{ dokument: b.d + 1, seite: b.s + 1, zitat: b.zeile.slice(0, MAX_ZITAT) }],
    nichtBeantwortbar: false,
  };
}

/** Fundstellen aus gespeichertem JSON lesen (für die Anzeige). */
export function leseFundstellen(json: unknown): Fundstelle[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((f) => {
    if (!f || typeof f !== "object") return [];
    const { dokumentId, titel, seite, zitat } = f as Record<string, unknown>;
    return typeof dokumentId === "string" && typeof titel === "string" && typeof seite === "number" && typeof zitat === "string" ? [{ dokumentId, titel, seite, zitat }] : [];
  });
}
