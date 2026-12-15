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
import type { VorlageWert, VorlagenFormat } from "./vorlagen";
import type { IsoDatum } from "./datum";
import type { Formatierer } from "./format";
import { Decimal as DecimalKlasse, type Decimal } from "./geld";
import type { AnalyseArt, Empfaenger, Vergleich, Zeitraum } from "./analyse/arten";
import type { Fakt } from "./analyse/fakten";
import type { AbschnittText } from "./analyse/text";
import type { GesellschafterFassung } from "./analyse/gesellschafterbericht";

export const BERICHT_ARTEN = ["BANKBERICHT", "PRUEFUNGSUNTERLAGEN", "JAHRESABSCHLUSS", "INVESTORENBERICHT", "JAHRESBERICHT", "HALBJAHRESBERICHT", "CASHFLOWANALYSE", "GESELLSCHAFTERBERICHT"] as const;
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

/**
 * Diagramm im Bericht (Analysen): Daten als Dezimal-Text, null = unbekannt (Lücke im Diagramm, nie 0).
 * Word zeigt ein echtes, bearbeitbares Diagramm; PDF, Excel und Ansicht zeigen die Daten als Tabelle.
 */
export interface BerichtDiagramm {
  /** Titel ohne Einheit („EBITDA je Geschäftsjahr“) */
  titel: string;
  /** Einheit („€“, „%“), wird an den Titel angehängt */
  einheit: string;
  art: "linie" | "saeulen" | "balken" | "wasserfall" | "ring";
  typ?: "betrag" | "prozent" | "faktor" | "zahl" | "flaeche";
  /** Beschriftungen der x-Achse bzw. Teile des Rings */
  x: string[];
  reihen: Array<{ name: string; werte: Array<string | null>; gestrichelt?: boolean; art?: "linie" | "saeulen" }>;
  /** Wasserfall: Indizes der Summen-Säulen (stehen auf 0) */
  summen?: number[];
  quelle?: string;
  stand?: IsoDatum;
  /** Kompaktform: Farbe je Punkt (eine Reihe bzw. Wasserfall), z. B. aktuelles Jahr in Akzentfarbe, Vorjahre grau, Abzüge rot */
  punktTon?: Array<DiagrammTon | null>;
  /** Kompaktform: Farbe je Reihe */
  reihenTon?: Array<DiagrammTon | null>;
  /** Säulen gestapelt (Restschuld je Kredit) */
  gestapelt?: boolean;
  /** Werte an Säulen bzw. Punkten beschriften */
  werteZeigen?: boolean;
  /** ohne Legende (eine Reihe, Titel sagt alles) */
  ohneLegende?: boolean;
}

/** Farbrolle im Diagramm; die Farben kommen aus Akzent bzw. WORD_ANALYSE. */
export type DiagrammTon = "akzent" | "grau" | "dunkel" | "warnung" | "abzug" | "gut";

/** Blöcke, die jede Ausgabe (Ansicht, PDF, Excel, Word) kennt. */
export type EinfacherBlock =
  | { art: "text"; text: string; ton?: "hinweis" | "warnung" }
  | { art: "diagramm"; diagramm: BerichtDiagramm }
  | { art: "angaben"; zeilen: Array<{ label: string; wert: Zelle }> }
  | {
      art: "tabelle";
      titel?: string;
      /** Zusatz rechts neben dem Titel (Kompaktform, z. B. „Stand 31.12.2026“) */
      titelZusatz?: string;
      spalten: Array<{ titel: string; typ?: ZellTyp }>;
      zeilen: Zelle[][];
      summe?: Zelle[];
      /** Zeilenart je Zeile (gleicher Index wie `zeilen`): Zwischensumme fett mit Linie darüber, Ergebnis mit Doppellinie */
      zeilenArt?: Array<"zwischensumme" | "ergebnis" | null>;
    };

export type Ampel = "gruen" | "gelb" | "rot";

/** Kennzahl-Kachel der Kompaktform: Wert groß, darunter Vorjahr und Δ (grün/rot je nach Wirkung). */
export interface Kachel {
  titel: string;
  wert: Zelle;
  /** z. B. „Vorjahr 1,79 Mio. €“ */
  vorjahr?: string | null;
  delta?: { text: string; ton: "gut" | "schlecht" | "neutral" } | null;
  /** zusätzliche Zeile, z. B. „2,4 % der Fläche“ */
  zusatz?: string | null;
  /** nur bei Kennzahlen mit Schwelle (src/lib/schwellen.ts) */
  ampel?: Ampel | null;
}

/**
 * Bausteine der Kompaktform (Prompt 11). Word und die Kompakt-PDF setzen sie als Seite; alle übrigen
 * Ausgaben sehen sie über `einfacheBloecke` als Text, Angaben und Tabellen.
 */
export type KompaktBlock =
  /** Kopfband der ersten Seite (volle Breite, Akzentfarbe) */
  | { art: "band"; zeile: string; titel: string; untertitel: string; gross: string; klein: string }
  | { art: "kacheln"; kacheln: Kachel[] }
  /** zwei Spalten: halb/halb, „brief“ = etwa 2/3 zu 1/3 */
  | { art: "spalten"; verhaeltnis: "halb" | "brief"; links: Block[]; rechts: Block[] }
  /** Kasten mit Fläche: Akzent hell („In fünf Sätzen“), Lücke hellgelb („Was im Tool noch fehlt“), Seite (Seitenspalte) */
  | { art: "kasten"; ton: "akzent" | "luecke" | "seite"; titel: string; bloecke: Block[] }
  | { art: "punkte"; titel?: string; punkte: Array<{ ampel?: Ampel | null; fett?: string; text: string }> }
  /** Bankauflagen als Balken: Ist-Wert, rote Linie an der Grenze (Anteile 0–1 der Balkenlänge), ein Satz zum Puffer */
  | { art: "auflagen"; titel?: string; zeilen: Array<{ name: string; ist: Zelle; grenze: Zelle; balkenIst: number; balkenGrenze: number; ampel: Ampel | null; satz: string }> }
  /** Termine mit Monatsband (12 Felder, betroffene Monate 1–12 ab dem Monat nach dem Stichtag) */
  | { art: "termine"; titel?: string; monate: string[]; zeilen: Array<{ wann: string; text: string; monate: number[] }> }
  /** Stelle, an der der Text der Seite steht (fünf Sätze bzw. Brief); Überschrift und Einleitung setzt der Seitenkopf */
  | { art: "textstelle"; stelle: "saetze" | "brief"; titel?: string; gruss?: string[] }
  /** Inhaltsverzeichnis der Kompaktform (Word: Feld mit Seitenzahlen) */
  | { art: "verzeichnis"; titel: string; eintraege: Array<{ id: string; titel: string }> }
  /** kleiner Hinweis unten auf der Seite */
  | { art: "fussnote"; text: string };

export type Block = EinfacherBlock | KompaktBlock;

/** Block, den jede Ausgabe kennt (sonst über `einfacheBloecke` umwandeln). */
export const istEinfacherBlock = (b: Block): b is EinfacherBlock => b.art === "text" || b.art === "diagramm" || b.art === "angaben" || b.art === "tabelle";

export interface Abschnitt {
  id: string;
  titel: string;
  bloecke: Block[];
}

/** Angaben einer Analyse (Berichtsinhalt Version 2, Prompt 10). */
export interface AnalyseAngaben {
  art: AnalyseArt;
  empfaenger: Empfaenger;
  vergleich: Vergleich;
  zeitraum: Zeitraum;
  vorperiode: Zeitraum | null;
  gesellschaften: Array<{ id: string; name: string }>;
  /** gewählte Abschnitte in Reihenfolge */
  gliederung: string[];
  /** Hinweise des Benutzers an die KI (Wunsch, kein Fakt) */
  wuensche: string | null;
  /** Gewerbemieter in Top-Listen mit Namen (Privatmieter nie) */
  mieternamen: boolean;
  /** gewählte Word-Vorlage (Berichtsvorlage im Format DOCX); null = Standard */
  wordVorlageId?: string | null;
  /** Jahres- und Halbjahresbericht: Kompaktform (ca. 6 Seiten) oder ausführlich; fehlt = ausführlich (alte Berichte) */
  form?: BerichtForm;
  /** Kompaktform: Anhang „Herleitung und Quellen“ als eigene zweite Word-Datei */
  herleitungAnhang?: boolean;
}

export type BerichtForm = "KOMPAKT" | "AUSFUEHRLICH";
/** Form eines gespeicherten Berichts (alte Berichte ohne Angabe: ausführlich). */
export const berichtForm = (a: Pick<AnalyseAngaben, "form"> | null | undefined): BerichtForm => (a?.form === "KOMPAKT" ? "KOMPAKT" : "AUSFUEHRLICH");

export interface BerichtInhalt {
  /** 1 = Berichte auf Knopfdruck; 2 = zusätzlich Analysen mit Fakten und Texten je Abschnitt. Version 1 bleibt lesbar. */
  version: 1 | 2;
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
  /** Kompaktform: Kürzungen nach den Platzregeln mit Ort (Hinweis in der Prüfleiste, sperrt die Freigabe nicht) */
  platz?: Array<{ abschnitt: string; text: string }>;
  /** verwendete Quellen (Dokumente, Datenbestände) */
  quellen: string[];
  /** Belegverzeichnis: Dokumente der Ablage, auf die der Bericht verweist (für das ZIP) */
  belege?: Array<{ id: string; nummer: string; titel: string; dateiname: string; datum: IsoDatum | null; bezug: string }>;
  /** Buchungsvorschläge im DATEV-Buchungsstapel-Format (eigenes Excel-Blatt) */
  /** Bericht nach eigener Vorlage: Werte je Position für die Ausgabe im Vorlagenformat */
  vorlage?: { id: string; name: string; version: number; format: VorlagenFormat; werte: VorlageWert[]; textbausteine: string[] };
  /** Analyse (nur Version 2) */
  analyse?: AnalyseAngaben;
  /** Eingefrorene Fakten mit Kennung, Wert, Herleitung (nur Version 2) */
  fakten?: Fakt[];
  /** Text je Abschnitt (KI-Entwurf oder selbst bearbeitet), Zahlen als Verweise [[F…]] */
  texte?: Record<string, AbschnittText>;
  /** Gesellschafterbericht: Abschnitt „Kapitalkonten“ je Gesellschafter (nur eigenes Konto) für die Fassung je Gesellschafter */
  gesellschafterFassungen?: GesellschafterFassung[];
  datev?: { kontenrahmen: string; zeilen: Array<{ umsatz: string; sh: "S" | "H"; konto: string; gegenkonto: string; belegdatum: IsoDatum; beleg: string; text: string }> };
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

/**
 * Sammelt die unbekannten Zellen als Datenlücken (mit Zeilenbezeichnung). Fehlt dieselbe Spalte
 * in vielen Zeilen einer Tabelle, wird sie zu einem Eintrag mit Anzahl und Beispielen gebündelt.
 */
export function sammleLuecken(abschnitte: Abschnitt[], fehlt: string, buendeln: (anzahl: number, beispiele: string) => string = (n, b) => `${n}: ${b}`): Array<{ abschnitt: string; text: string }> {
  const liste: Array<{ abschnitt: string; text: string }> = [];
  for (const a of abschnitte) {
    for (const b of einfacheBloecke(a.bloecke)) {
      if (b.art === "angaben") for (const z of b.zeilen) if (z.wert.unbekannt) liste.push({ abschnitt: a.titel, text: `${z.label}: ${z.wert.hinweis ?? fehlt}` });
      if (b.art !== "tabelle") continue;
      const jeSpalte = new Map<number, Array<{ zeile: string; hinweis?: string }>>();
      for (const zeile of b.zeilen)
        zeile.forEach((z, i) => {
          if (!z.unbekannt) return;
          const l = jeSpalte.get(i) ?? [];
          l.push({ zeile: zeile[0]?.text ?? "", hinweis: z.hinweis });
          jeSpalte.set(i, l);
        });
      for (const [i, l] of jeSpalte) {
        const spalte = b.spalten[i]?.titel ?? "";
        if (l.length > 5) {
          const beispiele = [...new Set(l.map((x) => x.zeile))].slice(0, 3).join(", ");
          liste.push({ abschnitt: a.titel, text: `${spalte} – ${buendeln(l.length, `${beispiele} …`)}${l[0].hinweis ? `: ${l[0].hinweis}` : ""}` });
        } else for (const x of l) liste.push({ abschnitt: a.titel, text: `${x.zeile} – ${spalte}${x.hinweis ? `: ${x.hinweis}` : ""}` });
      }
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
    for (const b of einfacheBloecke(a.bloecke)) {
      if (b.art === "angaben") for (const z of b.zeilen) zelle(a, z.wert, z.label);
      if (b.art === "tabelle") for (const zeile of b.zeilen) zeile.forEach((z, i) => zelle(a, z, `${zeile[0]?.text ?? ""} – ${b.spalten[i]?.titel ?? ""}`));
    }
  return liste;
}

/** Diagrammdaten als Tabelle (für PDF, Excel und die Ansicht; Word zeigt das Diagramm selbst). */
export function diagrammAlsTabelle(d: BerichtDiagramm, f: Formatierer, unbekannt: string): Extract<Block, { art: "tabelle" }> {
  const z = zellen(f, unbekannt);
  const zelle = (w: string | null): Zelle => {
    const dz = w == null ? null : new DecimalKlasse(w);
    switch (d.typ ?? "betrag") {
      case "prozent":
        return z.prozent(dz, 1);
      case "faktor":
        return z.faktor(dz);
      case "flaeche":
        return z.flaeche(dz);
      case "zahl":
        return dz == null ? z.unbekannt("zahl") : { text: f.zahl(dz, 0), typ: "zahl", roh: dz.toString() };
      default:
        return z.betrag(dz);
    }
  };
  const titel = d.einheit ? `${d.titel} in ${d.einheit}` : d.titel;
  return {
    art: "tabelle",
    titel,
    spalten: [{ titel: "" }, ...d.reihen.map((r) => ({ titel: r.name, typ: d.typ ?? ("betrag" as ZellTyp) }))],
    zeilen: d.x.map((x, i) => [{ text: x }, ...d.reihen.map((r) => ({ ...zelle(r.werte[i] ?? null), ...(d.quelle ? { quelle: d.quelle } : {}), ...(d.stand ? { stichtag: d.stand } : {}) }))]),
  };
}

/**
 * Bausteine der Kompaktform als einfache Blöcke (für Ansicht, PDF „Ausführlich“, Excel, Datenlücken und
 * Prüfstellen): Kacheln → Angaben, Spalten und Kästen → ihr Inhalt, Auflagen und Termine → Tabellen.
 * Band, Textstelle und Verzeichnis entfallen (Titel und Texte stehen dort ohnehin). Werte bleiben unverändert.
 */
export function einfacheBloecke(bloecke: readonly Block[]): EinfacherBlock[] {
  const aus: EinfacherBlock[] = [];
  for (const b of bloecke) {
    switch (b.art) {
      case "text":
      case "diagramm":
      case "angaben":
      case "tabelle":
        aus.push(b);
        break;
      case "kacheln":
        aus.push({
          art: "angaben",
          zeilen: b.kacheln.map((k) => ({ label: k.titel, wert: { ...k.wert, hinweis: [k.zusatz, k.vorjahr, k.delta?.text, k.wert.hinweis].filter(Boolean).join(" · ") || undefined } })),
        });
        break;
      case "spalten":
        aus.push(...einfacheBloecke(b.links), ...einfacheBloecke(b.rechts));
        break;
      case "kasten":
        aus.push({ art: "text", text: b.titel }, ...einfacheBloecke(b.bloecke));
        break;
      case "punkte":
        if (b.titel) aus.push({ art: "text", text: b.titel });
        for (const p of b.punkte) aus.push({ art: "text", text: `• ${p.fett ? `${p.fett}: ` : ""}${p.text}`, ...(p.ampel === "rot" ? { ton: "warnung" as const } : {}) });
        break;
      case "auflagen":
        aus.push({
          art: "tabelle",
          ...(b.titel ? { titel: b.titel } : {}),
          spalten: [{ titel: "" }, { titel: "", typ: "betrag" }, { titel: "", typ: "betrag" }, { titel: "" }],
          zeilen: b.zeilen.map((z) => [{ text: z.name }, z.ist, z.grenze, { text: z.satz }]),
        });
        break;
      case "termine":
        aus.push({ art: "tabelle", ...(b.titel ? { titel: b.titel } : {}), spalten: [{ titel: "" }, { titel: "" }], zeilen: b.zeilen.map((z) => [{ text: z.wann }, { text: z.text }]) });
        break;
      case "fussnote":
        aus.push({ art: "text", text: b.text, ton: "hinweis" });
        break;
      case "band":
      case "textstelle":
      case "verzeichnis":
        break;
    }
  }
  return aus;
}

/** Blöcke für Ausgaben ohne Diagramme: Diagramme werden zu Tabellen, Bausteine der Kompaktform zu einfachen Blöcken. */
export const ohneDiagramme = (bloecke: readonly Block[], f: Formatierer, unbekannt: string): Array<Exclude<EinfacherBlock, { art: "diagramm" }>> =>
  einfacheBloecke(bloecke).map((b) => (b.art === "diagramm" ? diagrammAlsTabelle(b.diagramm, f, unbekannt) : b));

/** Vier-Augen-Prinzip: Freigabe nur durch eine andere Person als den Ersteller, nur im Entwurf. */
export function freigabeMoeglich(bericht: { status: string; erstelltVonId: string }, benutzerId: string): "ja" | "selbst" | "status" {
  if (bericht.status !== "ENTWURF") return "status";
  return bericht.erstelltVonId === benutzerId ? "selbst" : "ja";
}

/** Export (PDF, Excel) erst nach Freigabe. */
export const exportErlaubt = (status: string) => status === "FREIGEGEBEN";
