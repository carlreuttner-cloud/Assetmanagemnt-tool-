/**
 * Exportmodell: beschreibt ein Excel-Blatt im Layout „Klassisch“ ohne jeden Excel-Bezug.
 *
 * Seiten-Exporte (src/lib/export/seiten/*) bauen es aus denselben, schon gerechneten Daten, die
 * die Seite anzeigt; der Ersatz-Export (src/lib/export/ansicht.ts) baut es aus der sichtbaren
 * Ansicht. Der Renderer (src/lib/excel/klassisch.ts) macht daraus genau ein Blatt.
 *
 * Werte sind immer Dezimal-Text (nie `number`) oder `null` = unbekannt. Prozent und Zinssätze
 * stehen als Anteil („0.532“ = 53,2 %), Daten als ISO-Datum („2026-10-31“). Zwischensummen und
 * Kennzahlen beschreiben ihre Rechnung über Zeilen-IDs (`formel`), damit der Renderer echte
 * Excel-Formeln schreiben kann; der Wert daneben (`w`) ist der von der App gerechnete Wert.
 * Der Renderer reicht ihn als Ergebnis der Formel mit, und `rechneFormeln` prüft (Tests), dass
 * Formel und App-Wert übereinstimmen.
 */
import Decimal from "decimal.js";

export type SpaltenTyp = "betrag" | "prozent" | "zins" | "faktor" | "flaeche" | "eurQm" | "jahre" | "datum" | "text" | "zahl";

export type ExportSpalte = {
  /** Schlüssel in `ExportZeile.werte` */
  id: string;
  titel: string;
  typ: SpaltenTyp;
  /** Breite in Zeichen (Excel-Spaltenbreite) */
  breite?: number;
  /** Nachkommastellen (Standard je Typ: Betrag 0, Prozent 1, Zins 2, Faktor 2, €/m² 2, Jahre 1, Zahl 0) */
  stellen?: number;
};

/**
 * Verweis auf eine Zelle: „1.1“ = Zeile 1.1, gleiche Spalte; „1.1@restschuld“ = Zeile 1.1,
 * Spalte „restschuld“; „@zinsen“ = gleiche Zeile, Spalte „zinsen“.
 */
export type ZellRef = string;

export type Formel =
  | { art: "summe"; teile: ZellRef[] }
  | { art: "differenz"; von: ZellRef; minus: ZellRef[] }
  | { art: "quotient"; zaehler: ZellRef; nenner: ZellRef }
  | { art: "produkt"; faktoren: Array<ZellRef | { zahl: string }> }
  | { art: "min"; teile: ZellRef[] }
  | { art: "max"; teile: ZellRef[] }
  /** Σ (wert × gewicht) ÷ Σ gewicht, z. B. Ø Zinssatz nach Restschuld oder WALT nach JNKM */
  | { art: "gewichtet"; werte: ZellRef[]; gewichte: ZellRef[] }
  | { art: "ref"; ref: ZellRef }
  /**
   * Summe einer Spalte über die Zeilen `von` bis `bis` (Zeilen-IDs, einschließlich), nur wo alle Kriterien
   * passen (Text der Kriterium-Spalte gleich), z. B. JNKM der aktiven Wohnungen. Excel: SUMIFS.
   */
  | { art: "summeWenn"; von: string; bis: string; spalte: string; kriterien: Array<{ spalte: string; gleich: string }> }
  /** Positiver Teil einer Differenz: max(0; von − minus …), z. B. Übertrag nötig = max(0; Fällig − Konto). Excel: MAX(0,…). */
  | { art: "positiv"; von: ZellRef; minus: ZellRef[] };

export type ExportWert = {
  /** Dezimal-Text, ISO-Datum oder Text; `null` = unbekannt (wird nie zu 0) */
  w: string | null;
  /** Typ dieser Zelle, falls abweichend von der Spalte (z. B. Kennzahl-Zeilen) */
  typ?: SpaltenTyp;
  stellen?: number;
  formel?: Formel;
  /** Fester Text statt Zahl (z. B. „variabel“, „unbefristet“, „gedeckt“, „–“) */
  text?: string;
};

export type ZeilenArt = "detail" | "zwischensumme" | "ergebnis" | "kennzahl" | "text";

export type ExportZeile = {
  /** Nummer in Spalte A („1.1“); zugleich ID für Formeln, wenn keine `id` angegeben ist */
  nr?: string;
  id?: string;
  art: ZeilenArt;
  bezeichnung: string;
  /** Werte je Spalten-ID (detail, zwischensumme, ergebnis) */
  werte?: Record<string, ExportWert>;
  /** Kennzahl-Zeile: ein Wert direkt neben der Bezeichnung */
  wert?: ExportWert;
  /** Kennzahl-Zeile: berechnet (fett, Linie darüber) */
  berechnet?: boolean;
  /** Quelle · Stichtag · Herleitung („= 2.4 − 3.5“, „Kontoauszug 31.10.2026“) */
  herleitung?: string;
};

export type ExportAbschnitt = {
  /** ID für die Auswahl vor dem Export */
  id: string;
  nr?: string;
  /** Ohne Titel kein Band (z. B. „6 = Cashflow nach Kapitaldienst“ als eigene Ergebniszeile) */
  titel?: string;
  /** Eigene Spalten (Ersatz-Export mit verschiedenen Tabellen); sonst die Spalten des Modells */
  spalten?: ExportSpalte[];
  /** Überschrift der Bezeichnungsspalte, wenn der Abschnitt eigene Spalten hat */
  bezeichnung?: string;
  zeilen: ExportZeile[];
};

export type ExportKennzahl = {
  bezeichnung: string;
  /** Verweis auf die Zelle mit dem Wert („3.3“ = Kennzahl-Zeile, „=“-Zeile 1.1@spalte …) */
  ref?: ZellRef;
  /** Wert ohne Verweis (z. B. Ersatz-Export aus Kacheln) */
  wert?: ExportWert;
  zusatz?: string;
};

export type DiagrammArt = "linie" | "saeulen" | "balken" | "wasserfall";

/**
 * Diagramm unter „Auf einen Blick“ (ca. 16 × 8 cm). Native Excel-Diagramme verweisen auf Zellen des
 * Blatts: mit `bezug` auf Zeilen/Spalten der Tabelle (Zeitreihe, Art 3), sonst schreibt der Renderer
 * einen Abschnitt „Diagrammdaten“. Mit `bild` (PNG, Ersatz-Export aus dem SVG der Seite) wird statt
 * eines nativen Diagramms das Bild eingefügt.
 */
export type ExportDiagramm = {
  /** Titel wie auf der Seite, ohne Einheit („Restschuld je Jahr“) */
  titel: string;
  /** Einheit („€“, „%“), wird an den Titel angehängt: „Restschuld je Jahr in €“ */
  einheit: string;
  art: DiagrammArt;
  /** Zahlentyp der Werte (Achsenformat); Standard Betrag */
  typ?: SpaltenTyp;
  /** Beschriftungen der x-Achse (Jahre, Monate, Kategorien) */
  x: string[];
  reihen: Array<{
    name: string;
    /** Dezimal-Text oder null (= unbekannt, im Diagramm eine Lücke) */
    werte: Array<string | null>;
    /** Plan/Entwurf gestrichelt wie auf der Seite */
    gestrichelt?: boolean;
    /** Abweichende Art dieser Reihe (z. B. Säulen „belegt“ + Linie „Plan“) */
    art?: "linie" | "saeulen";
  }>;
  /** Wasserfall: Indizes der Summen-Säulen (stehen auf 0, z. B. Anfang und Ende) */
  summen?: number[];
  /** Zeitreihe in der Tabelle: Reihen = Zeilen-IDs, x = Spalten-IDs (gemeinsame Spalten des Modells) */
  bezug?: { zeilen: string[]; spalten: string[] };
  /** Ersatz-Export: Bild des Diagramms (PNG, Base64) mit Seitenverhältnis */
  bild?: { png: string; breite: number; hoehe: number };
};

export type ExportHinweis = { text: string; luecke?: boolean };

export type ExportModell = {
  /** Blattname (kurz, z. B. „Kredite“) */
  blatt: string;
  /** Kopf Zeile 1: Was + Einheit */
  titel: string;
  /** Kopf Zeile 2: Mandant · Gesellschaft/Haus · Filter */
  wer: string;
  /** Kopf Zeile 3: Stichtag · erstellt am/von · Filter */
  wann: string;
  /** Überschrift „Auf einen Blick“ (leer = Block entfällt) */
  aufEinenBlickTitel?: string;
  aufEinenBlick: ExportKennzahl[];
  /** Überschriften der festen Spalten */
  kopf: { nr: string; bezeichnung: string; herleitung: string };
  spalten: ExportSpalte[];
  abschnitte: ExportAbschnitt[];
  diagramme: ExportDiagramm[];
  hinweise: ExportHinweis[];
  abkuerzungen: Array<{ kurz: string; lang: string }>;
  quellen: string[];
  /** Überschriften im Fuß */
  fuss: {
    hinweise: string;
    abkuerzungen: string;
    quellen: string;
    unbekannt: string;
    /** Überschrift der Diagrammdaten („Diagrammdaten“), Spalten des Wasserfalls und Hinweis zu Lücken */
    diagrammdaten?: string;
    basis?: string;
    veraenderung?: string;
    luecke?: string;
  };
};

/** Standard-Nachkommastellen je Typ. */
export const STANDARD_STELLEN: Record<SpaltenTyp, number> = {
  betrag: 0,
  prozent: 1,
  zins: 2,
  faktor: 2,
  flaeche: 0,
  eurQm: 2,
  jahre: 1,
  datum: 0,
  text: 0,
  zahl: 0,
};

export const istZahlTyp = (typ: SpaltenTyp) => typ !== "text" && typ !== "datum";

/** Excel-Zahlenformat je Typ (Minus bei Beträgen in Klammern, 0 als „–“ wie in der Vorlage). */
export function zahlenFormat(typ: SpaltenTyp, stellen = STANDARD_STELLEN[typ]): string {
  const nk = stellen > 0 ? `.${"0".repeat(stellen)}` : "";
  switch (typ) {
    case "betrag":
      return `#,##0${nk} "€";(#,##0${nk} "€");"–"`;
    case "prozent":
    case "zins":
      return `0${nk}%`;
    case "faktor":
      return `0${nk} "x"`;
    case "flaeche":
      return `#,##0${nk} "m²"`;
    case "eurQm":
      return `#,##0${nk} "€/m²"`;
    case "jahre":
      return `0${nk} "J."`;
    case "datum":
      return "dd.mm.yyyy";
    case "zahl":
      return `#,##0${nk}`;
    default:
      return "@";
  }
}

/** Zeilen-ID (eigene ID oder Nummer). */
export const zeilenId = (z: ExportZeile) => z.id ?? z.nr;

/** Spalten eines Abschnitts. */
export const abschnittSpalten = (m: ExportModell, a: ExportAbschnitt) => a.spalten ?? m.spalten;

/** Zerlegt einen Verweis in Zeile und Spalte (fehlende Teile = gleiche Zeile/Spalte). */
export function zerlegeRef(ref: ZellRef): { zeile?: string; spalte?: string } {
  const [zeile, spalte] = ref.split("@");
  return { zeile: zeile || undefined, spalte: spalte || undefined };
}

/** Alle Verweise einer Formel. */
export function formelRefs(f: Formel): ZellRef[] {
  switch (f.art) {
    case "summe":
    case "min":
    case "max":
      return f.teile;
    case "differenz":
    case "positiv":
      return [f.von, ...f.minus];
    case "quotient":
      return [f.zaehler, f.nenner];
    case "produkt":
      return f.faktoren.filter((x): x is string => typeof x === "string");
    case "gewichtet":
      return [...f.werte, ...f.gewichte];
    case "ref":
      return [f.ref];
    case "summeWenn":
      return [`${f.von}@${f.spalte}`, `${f.bis}@${f.spalte}`, ...f.kriterien.flatMap((k) => [`${f.von}@${k.spalte}`, `${f.bis}@${k.spalte}`])];
  }
}

/** Text einer Zelle für Kriterien (fester Text oder Textwert). */
export const zellText = (w: ExportWert | undefined) => (w ? (w.text ?? w.w ?? "") : "");

/** Ort einer Zelle im Modell (Zeile + Spalten-ID; Kennzahl-Zeilen haben die Spalte „“). */
export type ZellOrt = { zeile: ExportZeile; spalte: string };

/** Löst einen Verweis relativ zu einer Zelle auf. */
export function findeZelle(m: ExportModell, ref: ZellRef, von: ZellOrt): { ort: ZellOrt; wert: ExportWert | undefined } | null {
  const { zeile: zid, spalte: sid } = zerlegeRef(ref);
  let zeile = von.zeile;
  if (zid) {
    const gefunden = m.abschnitte.flatMap((a) => a.zeilen).find((z) => zeilenId(z) === zid);
    if (!gefunden) return null;
    zeile = gefunden;
  }
  if (zeile.art === "kennzahl") return { ort: { zeile, spalte: "" }, wert: zeile.wert };
  const spalte = sid ?? von.spalte;
  return { ort: { zeile, spalte }, wert: zeile.werte?.[spalte] };
}

const zahl = (w: ExportWert | undefined): Decimal | null => {
  if (!w || w.w == null || w.text != null) return null;
  try {
    return new Decimal(w.w);
  } catch {
    return null;
  }
};

/**
 * Rechnet eine Formel so, wie Excel sie rechnet (SUMME überspringt „unbekannt“, alle übrigen
 * Rechnungen ergeben „unbekannt“, sobald ein Teil fehlt). Grundlage der Tests „Formel = App-Wert“.
 */
export function rechneFormel(m: ExportModell, f: Formel, von: ZellOrt, tiefe = 0): Decimal | null {
  if (tiefe > 50) throw new Error("Formel-Verweise im Kreis");
  const wert = (ref: ZellRef): Decimal | null => {
    const z = findeZelle(m, ref, von);
    if (!z) return null;
    if (z.wert?.formel && z.wert.w != null) return rechneFormel(m, z.wert.formel, z.ort, tiefe + 1);
    return zahl(z.wert);
  };
  const alle = (refs: ZellRef[]) => refs.map(wert);
  switch (f.art) {
    case "summe":
      return alle(f.teile).reduce<Decimal>((s, x) => (x ? s.plus(x) : s), new Decimal(0));
    case "min":
    case "max": {
      const w = alle(f.teile);
      if (w.some((x) => x == null)) return null;
      return f.art === "min" ? Decimal.min(...(w as Decimal[])) : Decimal.max(...(w as Decimal[]));
    }
    case "differenz":
    case "positiv": {
      const a = wert(f.von);
      const b = alle(f.minus);
      if (a == null || b.some((x) => x == null)) return null;
      const d = b.reduce<Decimal>((s, x) => s.minus(x!), a);
      return f.art === "positiv" ? Decimal.max(0, d) : d;
    }
    case "quotient": {
      const a = wert(f.zaehler);
      const b = wert(f.nenner);
      if (a == null || b == null || b.isZero()) return null;
      return a.dividedBy(b);
    }
    case "produkt": {
      const w = f.faktoren.map((x) => (typeof x === "string" ? wert(x) : new Decimal(x.zahl)));
      if (w.some((x) => x == null)) return null;
      return w.reduce<Decimal>((s, x) => s.times(x!), new Decimal(1));
    }
    case "gewichtet": {
      const w = alle(f.werte);
      const g = alle(f.gewichte);
      let zaehler = new Decimal(0);
      let nenner = new Decimal(0);
      w.forEach((x, i) => {
        if (x == null || g[i] == null) return;
        zaehler = zaehler.plus(x.times(g[i]!));
        nenner = nenner.plus(g[i]!);
      });
      return nenner.isZero() ? null : zaehler.dividedBy(nenner);
    }
    case "ref":
      return wert(f.ref);
    case "summeWenn": {
      const zeilen = m.abschnitte.flatMap((a) => a.zeilen);
      const von = zeilen.findIndex((z) => zeilenId(z) === f.von);
      const bis = zeilen.findIndex((z) => zeilenId(z) === f.bis);
      if (von < 0 || bis < von) return null;
      let s = new Decimal(0);
      for (const z of zeilen.slice(von, bis + 1)) {
        if (z.art === "kennzahl" || !f.kriterien.every((k) => zellText(z.werte?.[k.spalte]) === k.gleich)) continue;
        const x = z.werte?.[f.spalte];
        const n = x?.formel && x.w != null ? rechneFormel(m, x.formel, { zeile: z, spalte: f.spalte }, tiefe + 1) : zahl(x);
        if (n) s = s.plus(n);
      }
      return s;
    }
  }
}

export type FormelAbweichung = { zeile: string; spalte: string; app: string | null; formel: string | null };

/**
 * Prüft jede Formel des Modells gegen den App-Wert. Toleranz: halbe letzte angezeigte Stelle
 * (die App rundet für die Anzeige, die Formel rechnet ungerundet).
 */
export function pruefeFormeln(m: ExportModell): FormelAbweichung[] {
  const abweichungen: FormelAbweichung[] = [];
  for (const a of m.abschnitte) {
    const spalten = abschnittSpalten(m, a);
    for (const z of a.zeilen) {
      const zellen: Array<[string, ExportWert, SpaltenTyp]> =
        z.art === "kennzahl"
          ? z.wert
            ? [["", z.wert, z.wert.typ ?? "zahl"]]
            : []
          : Object.entries(z.werte ?? {}).map(([sid, w]) => [sid, w, w.typ ?? spalten.find((s) => s.id === sid)?.typ ?? "zahl"]);
      for (const [sid, w, typ] of zellen) {
        if (!w.formel || w.w == null) continue;
        const r = rechneFormel(m, w.formel, { zeile: z, spalte: sid });
        const stellen = (w.stellen ?? spalten.find((s) => s.id === sid)?.stellen ?? STANDARD_STELLEN[typ]) + (typ === "prozent" || typ === "zins" ? 2 : 0);
        const toleranz = new Decimal(10).pow(-stellen).dividedBy(2);
        if (r == null || r.minus(w.w).abs().greaterThan(toleranz.plus("1e-9"))) {
          abweichungen.push({ zeile: zeilenId(z) ?? z.bezeichnung, spalte: sid, app: w.w, formel: r?.toString() ?? null });
        }
      }
    }
  }
  return abweichungen;
}

/** Wert einer Kennzahl „Auf einen Blick“ (aus der verwiesenen Zelle, mit deren Typ), sonst der feste Wert. */
export function blickWert(m: ExportModell, k: ExportKennzahl): ExportWert | undefined {
  if (!k.ref) return k.wert;
  const { zeile: zid, spalte: sid } = zerlegeRef(k.ref);
  for (const a of m.abschnitte)
    for (const z of a.zeilen) {
      if (zeilenId(z) !== zid) continue;
      if (z.art === "kennzahl") return z.wert ? { ...z.wert, typ: z.wert.typ ?? "zahl" } : k.wert;
      const w = z.werte?.[sid ?? ""];
      const sp = abschnittSpalten(m, a).find((s) => s.id === sid);
      return w ? { ...w, typ: w.typ ?? sp?.typ ?? "zahl", stellen: w.stellen ?? sp?.stellen } : k.wert;
    }
  return k.wert;
}
