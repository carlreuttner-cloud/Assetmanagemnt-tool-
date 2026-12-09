/**
 * Renderer für Excel-Exporte im Layout „Klassisch“ (Vorlage docs/design/excel-vorlagen/Vorlage-A-Klassisch.xlsx):
 * baut aus einem ExportModell genau ein Blatt – Kopf in drei Zeilen, „Auf einen Blick“, Spaltenkopf,
 * nummerierte Abschnitte mit Detail-, Zwischensummen-, Ergebnis- und Kennzahl-Zeilen, Fuß mit Hinweisen,
 * Abkürzungen und Quellen. Zwischensummen und Kennzahlen werden echte Excel-Formeln; der von der App
 * gerechnete Wert steht als Ergebnis dabei (Excel zeigt ihn sofort, rechnet beim Öffnen neu).
 *
 * Läuft im Browser (Export-Leiste) und in Tests: kein `server-only`, kein `@/i18n` – alle Texte stecken im Modell.
 */
import ExcelJS from "exceljs";
import Decimal from "decimal.js";
import { EXCEL_KLASSISCH as F } from "@/lib/farben";
import { EMU_CM, fuegeDiagrammeEin, type DiagrammTeil } from "./diagramm";
import {
  abschnittSpalten,
  blickWert,
  formelRefs,
  istZahlTyp,
  zahlenFormat,
  zeilenId,
  zerlegeRef,
  type ExportModell,
  type ExportSpalte,
  type ExportWert,
  type ExportZeile,
  type Formel,
  type SpaltenTyp,
  type ZellRef,
} from "@/lib/export/modell";

const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;
const SCHRIFT = "Arial";
const UNBEKANNT_STANDARD = "unbekannt";
/** Herleitung mindestens so lang (Zeichen) im Blatt, bevor gekürzt wird; der volle Text steht dann als Notiz an der Zelle. */
export const HERLEITUNG_MAX = 100;
/** Zeilen je Diagramm (ca. 8 cm bei 13,5 pt Zeilenhöhe) */
export const DIAGRAMM_ZEILEN = 17;

/** Standardbreite je Spaltentyp (Zeichen). */
const BREITE: Record<SpaltenTyp, number> = { betrag: 14, prozent: 10, zins: 10, faktor: 9, flaeche: 11, eurQm: 12, jahre: 9, datum: 11, text: 16, zahl: 10 };

/** Spaltennummer (1-basiert) → Buchstabe(n). */
export function spaltenBuchstabe(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

type Platz = { zeile: number; spalte: number };
type Plan = {
  /** Zeile im Blatt je Zeilen-ID */
  zeilen: Map<string, number>;
  /** Spaltennummer je Spalten-ID, je Modell-Zeile (Abschnitte können eigene Spalten haben) */
  spaltenVon: Map<ExportZeile, Map<string, number>>;
};

/** Gruppiert Zellen einer Spalte zu Bereichen (G14:G15) für SUMME. */
function bereiche(plaetze: Platz[]): string[] {
  const nachSpalte = new Map<number, number[]>();
  for (const p of plaetze) nachSpalte.set(p.spalte, [...(nachSpalte.get(p.spalte) ?? []), p.zeile]);
  const teile: string[] = [];
  for (const [spalte, zeilen] of nachSpalte) {
    const b = spaltenBuchstabe(spalte);
    const sortiert = [...new Set(zeilen)].sort((a, c) => a - c);
    let start = sortiert[0];
    let ende = start;
    const fertig = () => teile.push(start === ende ? `${b}${start}` : `${b}${start}:${b}${ende}`);
    for (const z of sortiert.slice(1)) {
      if (z === ende + 1) ende = z;
      else {
        fertig();
        start = ende = z;
      }
    }
    fertig();
  }
  return teile;
}

/** Excel-Formel zu einer Modell-Formel; `null`, wenn ein Verweis fehlt (dann bleibt der App-Wert stehen). */
function excelFormel(f: Formel, adresse: (ref: ZellRef) => Platz | null, zahlIn: (p: Platz) => boolean = () => true): string | null {
  const plaetze = formelRefs(f).map(adresse);
  if (plaetze.some((p) => p == null)) return null;
  const a = (p: Platz) => `${spaltenBuchstabe(p.spalte)}${p.zeile}`;
  const ps = plaetze as Platz[];
  const alleZahlen = (liste: Platz[]) => (liste.length === 1 ? `ISNUMBER(${a(liste[0])})` : `AND(${liste.map((p) => `ISNUMBER(${a(p)})`).join(",")})`);
  const unbekannt = `"${UNBEKANNT_STANDARD}"`;
  let formel: string;
  switch (f.art) {
    case "summe":
      formel = `SUM(${bereiche(ps).join(",")})`;
      break;
    case "ref":
      formel = a(ps[0]);
      break;
    case "differenz":
      formel = `IF(${alleZahlen(ps)},${ps.map(a).join("-")},${unbekannt})`;
      break;
    case "positiv":
      formel = `IF(${alleZahlen(ps)},MAX(0,${ps.map(a).join("-")}),${unbekannt})`;
      break;
    case "quotient":
      formel = `IF(${alleZahlen(ps)},IF(${a(ps[1])}=0,${unbekannt},${a(ps[0])}/${a(ps[1])}),${unbekannt})`;
      break;
    case "produkt": {
      let i = 0;
      const glieder = f.faktoren.map((x) => (typeof x === "string" ? a(ps[i++]) : x.zahl));
      formel = ps.length ? `IF(${alleZahlen(ps)},${glieder.join("*")},${unbekannt})` : glieder.join("*");
      break;
    }
    case "min":
    case "max": {
      const fn = f.art === "min" ? "MIN" : "MAX";
      formel = `IF(COUNT(${ps.map(a).join(",")})=${ps.length},${fn}(${ps.map(a).join(",")}),${unbekannt})`;
      break;
    }
    case "summeWenn": {
      // [von, bis] der Summenspalte, dann je Kriterium [von, bis]; Text mit verdoppelten Anführungszeichen
      const bereich = (i: number) => `${a(ps[i])}:${a(ps[i + 1])}`;
      const kriterien = f.kriterien.map((k, i) => `${bereich(2 + i * 2)},"${k.gleich.replace(/"/g, '""')}"`);
      formel = `SUMIFS(${bereich(0)},${kriterien.join(",")})`;
      break;
    }
    case "gewichtet": {
      const n = f.werte.length;
      const w = ps.slice(0, n);
      const g = ps.slice(n);
      // Viele Zeilen: SUMPRODUCT über die Spalten, wenn alle Werte und alle Gewichte je in einer Spalte untereinander
      // stehen (gleiche Zeilen) und dazwischen keine andere Zahl in der Wertespalte steht (Summenzeilen bleiben dort
      // leer). Text („unbekannt“) zählt in SUMPRODUCT als 0, wie in der App.
      const eineSpalte = (l: Platz[]) => l.every((p) => p.spalte === l[0].spalte);
      if (n > 3 && eineSpalte(w) && eineSpalte(g) && w.every((p, i) => p.zeile === g[i].zeile)) {
        const zeilen = new Set(w.map((p) => p.zeile));
        const von = Math.min(...zeilen);
        const bis = Math.max(...zeilen);
        let sauber = true;
        for (let z = von; z <= bis && sauber; z++) if (!zeilen.has(z) && zahlIn({ zeile: z, spalte: w[0].spalte })) sauber = false;
        if (sauber) {
          const b = (spalte: number) => `${spaltenBuchstabe(spalte)}${von}:${spaltenBuchstabe(spalte)}${bis}`;
          const nenner = `SUMPRODUCT(--ISNUMBER(${b(w[0].spalte)}),${b(g[0].spalte)})`;
          formel = `IF(${nenner}=0,${unbekannt},SUMPRODUCT(${b(w[0].spalte)},${b(g[0].spalte)})/${nenner})`;
          break;
        }
      }
      const paar = (i: number, ausdruck: string) => `IF(AND(ISNUMBER(${a(w[i])}),ISNUMBER(${a(g[i])})),${ausdruck},0)`;
      const zaehler = w.map((_, i) => paar(i, `${a(w[i])}*${a(g[i])}`)).join("+");
      const nenner = w.map((_, i) => paar(i, a(g[i]))).join("+");
      formel = `IF((${nenner})=0,${unbekannt},(${zaehler})/(${nenner}))`;
      break;
    }
  }
  // Excel erlaubt höchstens 8192 Zeichen je Formel; darüber bleibt der App-Wert stehen
  return formel.length > 8000 ? null : formel;
}

const istTextWert = (w: ExportWert) => w.text != null;

/** Excel-Zahl aus Dezimal-Text (erst die Zelle ist eine Gleitkommazahl). */
const alsZahl = (dezimal: string) => new Decimal(dezimal).toNumber();

export type KlassischOptionen = {
  /** Text für unbekannte Werte (Standard „unbekannt“; Formeln schreiben immer „unbekannt“) */
  unbekannt?: string;
};

/**
 * Schreibt das Blatt in eine (neue) Arbeitsmappe. Gibt das Blatt und die Zeile des Spaltenkopfs zurück
 * (Diagramme werden später darüber eingehängt).
 */
export function schreibeKlassisch(mappe: ExcelJS.Workbook, m: ExportModell, blattName: string, optionen: KlassischOptionen = {}) {
  const unbekanntText = optionen.unbekannt ?? UNBEKANNT_STANDARD;
  // Diagrammdaten brauchen je Reihe eine Spalte (Wasserfall: Basis und Veränderung)
  const diagrammSpalten = m.diagramme.filter((d) => !d.bild).map((d) => (d.art === "wasserfall" ? 2 : d.reihen.length));
  const datenBreite = Math.max(m.spalten.length, ...m.abschnitte.map((a) => abschnittSpalten(m, a).length), ...diagrammSpalten, 1);
  const letzteDaten = 2 + datenBreite;
  const herleitungSpalte = letzteDaten + 1;
  const quer = datenBreite > 5;

  // Spaltenbreiten (Zeichen): Nr., Bezeichnung, Daten, Herleitung
  const breiten = [6, 40];
  for (let i = 0; i < datenBreite; i++) {
    const kandidaten = [m.spalten[i], ...m.abschnitte.map((a) => a.spalten?.[i])].filter((s): s is ExportSpalte => !!s);
    const breite = Math.max(...kandidaten.map((s) => s.breite ?? BREITE[s.typ]), 8);
    // Spalte C trägt die Werte von „Auf einen Blick“ und den Kennzahlen: mindestens 14 Zeichen
    breiten.push(i === 0 ? Math.max(breite, 14) : breite);
  }
  breiten.push(46);
  /** Platz (Zeichen) von einer Spalte bis zum rechten Rand: längerer Text würde über den Druckbereich laufen. */
  const platzAb = (spalte: number) => Math.floor(breiten.slice(spalte - 1).reduce((a, b) => a + b, 0) * 1.1);
  /** Text, der über mehrere Spalten läuft: höchstens bis zum rechten Rand, sonst gekürzt mit vollem Text als Notiz. */
  const lauftext = (zelle: ExcelJS.Cell, text: string, max: number) => {
    zelle.value = text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
    if (text.length > max) zelle.note = text;
  };

  const blatt = mappe.addWorksheet(blattName, {
    properties: { defaultRowHeight: 13.5 },
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: quer ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
    headerFooter: { oddFooter: "&L&\"Arial\"&8&A&R&\"Arial\"&8Seite &P von &N" },
  });

  const schrift = (z: ExcelJS.Cell, extra: Partial<ExcelJS.Font> = {}) => (z.font = { name: SCHRIFT, size: 10, color: { argb: argb(F.text) }, ...extra });
  const grau = { color: { argb: argb(F.grau) } };
  let zeile = 1;

  // ---- Kopf in drei Zeilen (Was + Einheit / Wer / Wann), darunter Linie in Akzentfarbe ----
  blatt.getCell(zeile, 1).value = m.titel;
  schrift(blatt.getCell(zeile, 1), { size: 16, bold: true, color: { argb: argb(F.akzent) } });
  blatt.getRow(zeile).height = 22;
  zeile++;
  blatt.getCell(zeile, 1).value = m.wer;
  schrift(blatt.getCell(zeile, 1), { size: 11, bold: true });
  zeile++;
  lauftext(blatt.getCell(zeile, 1), m.wann, platzAb(1));
  schrift(blatt.getCell(zeile, 1), { ...grau });
  for (let s = 1; s <= herleitungSpalte; s++) blatt.getCell(zeile, s).border = { bottom: { style: "medium", color: { argb: argb(F.linie) } } };
  zeile += 2;

  // ---- Plan: Zeilennummern aller Modell-Zeilen (für Formeln und „Auf einen Blick“) ----
  const blickZeilen = m.aufEinenBlick.length ? m.aufEinenBlick.length + 2 : 0;
  // Diagramme stehen unter „Auf einen Blick“, je Diagramm ca. 16 × 8 cm (DIAGRAMM_ZEILEN Zeilen)
  const diagrammStart = zeile + blickZeilen;
  const diagrammZeilen = m.diagramme.length * (DIAGRAMM_ZEILEN + 1);
  // Ohne gemeinsame Spalten (Ersatz-Export mit verschiedenen Tabellen) hat jeder Abschnitt seinen eigenen Kopf
  const globalerKopf = m.spalten.length > 0 || m.abschnitte.every((a) => !a.spalten);
  const kopfZeile = diagrammStart + diagrammZeilen;
  const ersteDatenZeile = globalerKopf ? kopfZeile + 2 : kopfZeile;
  const plan: Plan = { zeilen: new Map(), spaltenVon: new Map() };
  const zeileVon = new Map<ExportZeile, number>();
  const globaleSpalten = new Map(m.spalten.map((s, i) => [s.id, 3 + i]));
  {
    let z = ersteDatenZeile;
    for (const a of m.abschnitte) {
      if (a.titel) z++;
      if (a.spalten) z++;
      const spalten = a.spalten ? new Map(a.spalten.map((s, i) => [s.id, 3 + i])) : globaleSpalten;
      for (const r of a.zeilen) {
        const id = zeilenId(r);
        if (id && !plan.zeilen.has(id)) plan.zeilen.set(id, z);
        plan.spaltenVon.set(r, spalten);
        zeileVon.set(r, z);
        z++;
      }
      z++;
    }
  }
  const alleZeilen = m.abschnitte.flatMap((a) => a.zeilen);
  const idZuZeile = new Map(alleZeilen.filter((r) => zeilenId(r)).map((r) => [zeilenId(r)!, r] as const));

  /** Platz einer Zelle relativ zu einer Zeile/Spalte. */
  const adresse = (ref: ZellRef, vonZeile: ExportZeile, vonSpalte: string): Platz | null => {
    const { zeile: zid, spalte: sid } = zerlegeRef(ref);
    const ziel = zid ? idZuZeile.get(zid) : vonZeile;
    if (!ziel) return null;
    const nr = zeileVon.get(ziel);
    if (nr == null) return null;
    if (ziel.art === "kennzahl") return ziel.wert ? { zeile: nr, spalte: 3 } : null;
    const spalte = plan.spaltenVon.get(ziel)?.get(sid ?? vonSpalte);
    if (spalte == null || !ziel.werte?.[sid ?? vonSpalte]) return null;
    return { zeile: nr, spalte };
  };

  /** Steht in dieser Zelle eine Zahl (für SUMPRODUCT-Bereiche)? */
  const zeileAuf = new Map([...zeileVon.entries()].map(([r, z]) => [z, r] as const));
  const zahlIn = (p: Platz) => {
    const r = zeileAuf.get(p.zeile);
    if (!r) return false;
    if (r.art === "kennzahl") return p.spalte === 3 && r.wert?.w != null && !istTextWert(r.wert);
    const sid = [...(plan.spaltenVon.get(r)?.entries() ?? [])].find(([, s]) => s === p.spalte)?.[0];
    const w = sid ? r.werte?.[sid] : undefined;
    return !!w && w.w != null && !istTextWert(w);
  };

  /** Schreibt einen Wert (Zahl, Datum, Text, Formel oder „unbekannt“) in eine Zelle. */
  const schreibeWert = (zelle: ExcelJS.Cell, w: ExportWert, typ: SpaltenTyp, stellen: number | undefined, r: ExportZeile, spaltenId: string, fett: boolean) => {
    const t = w.typ ?? typ;
    const st = w.stellen ?? stellen;
    schrift(zelle, { bold: fett });
    zelle.alignment = { horizontal: t === "text" ? "left" : "right" };
    if (istTextWert(w)) {
      zelle.value = w.text!;
      return;
    }
    if (w.w == null) {
      zelle.value = unbekanntText;
      schrift(zelle, { bold: fett, italic: true, color: { argb: argb(F.luecke) } });
      if (istZahlTyp(t) || t === "datum") zelle.numFmt = zahlenFormat(t, st);
      return;
    }
    if (t === "text") {
      zelle.value = w.w;
      return;
    }
    zelle.numFmt = zahlenFormat(t, st);
    if (t === "datum") {
      zelle.value = new Date(`${w.w.slice(0, 10)}T00:00:00Z`);
      return;
    }
    const ergebnis = alsZahl(w.w);
    const formel = w.formel ? excelFormel(w.formel, (ref) => adresse(ref, r, spaltenId), zahlIn) : null;
    zelle.value = formel ? { formula: formel, result: ergebnis } : ergebnis;
  };

  /** Quelle · Stichtag · Herleitung: grau, Arial 9; sehr lange Texte gekürzt, voller Text als Notiz. */
  const schreibeHerleitung = (zelle: ExcelJS.Cell, text: string) => {
    lauftext(zelle, text, Math.max(platzAb(Number(zelle.col)), HERLEITUNG_MAX));
    schrift(zelle, { size: 9, ...grau });
    zelle.alignment = { indent: 1 };
  };

  // ---- Auf einen Blick: Bezeichnung, Wert (fett, Verweis auf die Zelle unten), Zusatz kursiv grau ----
  if (m.aufEinenBlick.length) {
    blatt.getCell(zeile, 1).value = m.aufEinenBlickTitel ?? "";
    schrift(blatt.getCell(zeile, 1), { bold: true, color: { argb: argb(F.akzent) } });
    zeile++;
    for (const k of m.aufEinenBlick) {
      blatt.getCell(zeile, 2).value = k.bezeichnung;
      schrift(blatt.getCell(zeile, 2));
      const wertZelle = blatt.getCell(zeile, 3);
      const w = blickWert(m, k);
      if (w) {
        schreibeWert(wertZelle, { ...w, formel: undefined }, w.typ ?? "zahl", w.stellen, alleZeilen[0], "", true);
        // Verweis auf die Zelle unten, damit die Zahl oben immer zur Herleitung passt
        const ziel = k.ref ? idZuZeile.get(zerlegeRef(k.ref).zeile ?? "") : undefined;
        const platz = ziel && k.ref ? adresse(k.ref, ziel, zerlegeRef(k.ref).spalte ?? "") : null;
        if (platz && w.w != null && !istTextWert(w) && w.typ !== "datum" && w.typ !== "text") {
          wertZelle.value = { formula: `${spaltenBuchstabe(platz.spalte)}${platz.zeile}`, result: alsZahl(w.w) };
        }
      } else {
        wertZelle.value = unbekanntText;
        schrift(wertZelle, { bold: true, italic: true, color: { argb: argb(F.luecke) } });
        wertZelle.alignment = { horizontal: "right" };
      }
      if (k.zusatz) {
        lauftext(blatt.getCell(zeile, 4), k.zusatz, platzAb(4));
        schrift(blatt.getCell(zeile, 4), { italic: true, ...grau });
      }
      zeile++;
    }
    zeile++;
  }

  // ---- Spaltenkopf: weiße fette Schrift auf Akzentfläche, Zahlenköpfe rechtsbündig ----
  const schreibeKopf = (nr: number, spalten: ExportSpalte[], bezeichnung: string) => {
    const r = blatt.getRow(nr);
    r.height = 30;
    const titel = [m.kopf.nr, bezeichnung, ...spalten.map((s) => s.titel)];
    for (let s = 1; s <= herleitungSpalte; s++) {
      const zelle = r.getCell(s);
      zelle.value = s === herleitungSpalte ? m.kopf.herleitung : (titel[s - 1] ?? "");
      schrift(zelle, { bold: true, color: { argb: argb(F.kopfText) } });
      zelle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(F.akzent) } };
      const typ = s >= 3 && s <= letzteDaten ? spalten[s - 3]?.typ : "text";
      zelle.alignment = { horizontal: typ && typ !== "text" ? "right" : "left", vertical: "bottom", wrapText: true };
    }
  };
  zeile = kopfZeile;
  if (globalerKopf) {
    schreibeKopf(zeile, m.spalten, m.kopf.bezeichnung);
    zeile += 2;
  }

  // ---- Abschnitte ----
  for (const a of m.abschnitte) {
    const spalten = abschnittSpalten(m, a);
    if (a.titel) {
      const r = blatt.getRow(zeile);
      r.getCell(1).value = a.nr ?? "";
      r.getCell(2).value = a.titel;
      for (let s = 1; s <= herleitungSpalte; s++) {
        const zelle = r.getCell(s);
        schrift(zelle, { size: 11, bold: true, color: { argb: argb(F.akzent) } });
        zelle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(F.band) } };
      }
      zeile++;
    }
    if (a.spalten) {
      schreibeKopf(zeile, a.spalten, a.bezeichnung ?? m.kopf.bezeichnung);
      zeile++;
    }
    for (const r of a.zeilen) {
      const row = blatt.getRow(zeile);
      const summe = r.art === "zwischensumme" || r.art === "ergebnis";
      const fett = summe || (r.art === "kennzahl" && !!r.berechnet);
      // Nummer: grau bei Detailzeilen, fett bei Summen und berechneten Kennzahlen
      if (r.nr) {
        row.getCell(1).value = r.nr;
        schrift(row.getCell(1), fett ? { bold: true } : grau);
      }
      const bez = row.getCell(2);
      bez.value = r.bezeichnung;
      schrift(bez, { bold: fett, size: r.art === "ergebnis" ? 11 : 10, ...(r.art === "text" ? { italic: true, ...grau } : {}) });
      bez.alignment = { indent: fett || r.art === "text" ? 0 : 1 };

      if (r.art === "kennzahl") {
        if (r.wert) schreibeWert(row.getCell(3), r.wert, r.wert.typ ?? "zahl", r.wert.stellen, r, "", fett);
        if (r.herleitung) schreibeHerleitung(row.getCell(4), r.herleitung);
        if (r.berechnet) for (let s = 2; s <= letzteDaten; s++) row.getCell(s).border = { top: { style: "thin" } };
      } else {
        spalten.forEach((sp, i) => {
          const w = r.werte?.[sp.id];
          if (w) schreibeWert(row.getCell(3 + i), w, sp.typ, sp.stellen, r, sp.id, fett);
        });
        if (r.herleitung) schreibeHerleitung(row.getCell(herleitungSpalte), r.herleitung);
        if (r.art === "zwischensumme") for (let s = 2; s <= letzteDaten; s++) row.getCell(s).border = { top: { style: "thin" } };
        if (r.art === "ergebnis")
          for (let s = 1; s <= herleitungSpalte; s++) row.getCell(s).border = { top: { style: "thin" }, bottom: { style: "double" } };
      }
      zeile++;
    }
    zeile++;
  }
  // ---- Diagramme: Bilder (Ersatz-Export) sofort, native Diagramme mit ihren Daten im Blatt ----
  const diagrammTeile: DiagrammTeil[] = [];
  const blattRef = `'${blattName.replace(/'/g, "''")}'`;
  const bereich = (spalte: number, von: number, bis: number) => `${blattRef}!$${spaltenBuchstabe(spalte)}$${von}:$${spaltenBuchstabe(spalte)}$${bis}`;
  const zelleRef = (spalte: number, z: number) => `${blattRef}!$${spaltenBuchstabe(spalte)}$${z}`;
  m.diagramme.forEach((d, i) => {
    const oben = diagrammStart + i * (DIAGRAMM_ZEILEN + 1) - 1; // 0-basiert für den Anker
    const titel = d.einheit ? `${d.titel} in ${d.einheit}` : d.titel;
    if (d.bild) {
      // Bild auf höchstens 16 × 8 cm einpassen (96 dpi: 1 cm ≈ 37,8 px)
      const faktor = Math.min((16 * 37.8) / d.bild.breite, (8 * 37.8) / d.bild.hoehe);
      const bild = mappe.addImage({ base64: d.bild.png.startsWith("data:") ? d.bild.png : `data:image/png;base64,${d.bild.png}`, extension: "png" });
      // Bilder tragen keinen eigenen Titel: Titel fett in die Zeile darüber, Bild darunter
      const titelZelle = blatt.getCell(oben + 1, 2);
      titelZelle.value = titel;
      schrift(titelZelle, { size: 11, bold: true, color: { argb: argb(F.akzent) } });
      blatt.addImage(bild, { tl: { col: 1, row: oben + 1 }, ext: { width: Math.round(d.bild.breite * faktor), height: Math.round(d.bild.hoehe * faktor) } });
      return;
    }
    const farbe = (k: number) => F.diagramm[k % F.diagramm.length].slice(1).toUpperCase();
    const anker = { spalte: 1, zeile: oben, breite: 16 * EMU_CM, hoehe: 8 * EMU_CM };
    const achsenFormat = d.typ === "prozent" || d.typ === "zins" ? "0%" : d.typ === "faktor" ? '0.0 "x"' : d.typ === "jahre" ? '0.0 "J."' : "#,##0";
    const richtung = d.art === "balken" ? "bar" : "col";
    const grundArt = d.art === "linie" ? "linie" : "saeulen";
    // Säulen/Balken beginnen bei 0, solange kein Wert negativ ist (abgeschnittene Säulen täuschen)
    const mitSaeulen = d.art !== "linie" || d.reihen.some((r) => r.art === "saeulen");
    const werteImBezug = d.bezug ? d.bezug.zeilen.flatMap((zid) => d.bezug!.spalten.map((sid) => idZuZeile.get(zid)?.werte?.[sid]?.w ?? null)) : [];
    const abNull = mitSaeulen && [...d.reihen.flatMap((r) => r.werte), ...werteImBezug].every((w) => w == null || !new Decimal(w).isNegative());

    // Zeitreihe aus der Tabelle (ohne Lücken, Spalten nebeneinander): direkt auf die Zellen verweisen
    if (d.bezug && globalerKopf && d.art !== "wasserfall") {
      const spalten = d.bezug.spalten.map((sid) => globaleSpalten.get(sid));
      const zeilen = d.bezug.zeilen.map((zid) => idZuZeile.get(zid));
      const lueckenlos = zeilen.every((r) => r && d.bezug!.spalten.every((sid) => r.werte?.[sid]?.w != null && r.werte[sid].text == null));
      const nebeneinander = spalten.length > 0 && spalten.every((x, k) => x != null && (k === 0 || x === spalten[k - 1]! + 1));
      if (lueckenlos && nebeneinander) {
        const von = spaltenBuchstabe(spalten[0]!);
        const bis = spaltenBuchstabe(spalten.at(-1)!);
        diagrammTeile.push({
          titel,
          richtung,
          gestapelt: false,
          kategorien: `${blattRef}!$${von}$${kopfZeile}:$${bis}$${kopfZeile}`,
          reihen: zeilen.map((r, k) => {
            const z = zeileVon.get(r!)!;
            return { name: r!.bezeichnung, nameRef: zelleRef(2, z), werte: `${blattRef}!$${von}$${z}:$${bis}$${z}`, farbe: farbe(k), art: d.reihen[k]?.art ?? grundArt, gestrichelt: d.reihen[k]?.gestrichelt };
          }),
          achsenFormat,
          abNull,
          anker,
        });
        return;
      }
    }

    // Abschnitt „Diagrammdaten“: x in Spalte B, je Reihe eine Spalte; unbekannt = leere Zelle (Lücke, nie 0)
    let reihen: Array<{ name: string; werte: Array<string | null> }> = d.reihen;
    if (d.art === "wasserfall") {
      const w = wasserfall(d.reihen[0]?.werte ?? [], d.summen ?? []);
      reihen = [
        { name: m.fuss.basis ?? "Basis", werte: w.basis },
        { name: m.fuss.veraenderung ?? d.reihen[0]?.name ?? "", werte: w.hoehe },
      ];
    }
    {
      const r = blatt.getRow(zeile);
      r.getCell(2).value = `${m.fuss.diagrammdaten ?? "Diagrammdaten"}: ${titel}`;
      for (let sp = 1; sp <= herleitungSpalte; sp++) {
        schrift(r.getCell(sp), { size: 11, bold: true, color: { argb: argb(F.akzent) } });
        r.getCell(sp).fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(F.band) } };
      }
      zeile++;
    }
    const kopf = zeile;
    schreibeKopf(kopf, reihen.map((r, k) => ({ id: `r${k}`, titel: r.name, typ: d.typ ?? "betrag" })), "");
    zeile++;
    const erste = zeile;
    d.x.forEach((x, k) => {
      const r = blatt.getRow(zeile);
      r.getCell(2).value = x;
      schrift(r.getCell(2));
      r.getCell(2).alignment = { indent: 1 };
      reihen.forEach((reihe, j) => {
        const w = reihe.werte[k];
        const zelle = r.getCell(3 + j);
        schrift(zelle);
        zelle.alignment = { horizontal: "right" };
        zelle.numFmt = zahlenFormat(d.typ ?? "betrag");
        if (w != null) zelle.value = alsZahl(w);
      });
      zeile++;
    });
    const letzte = zeile - 1;
    if (reihen.some((r) => r.werte.some((w) => w == null)) && m.fuss.luecke) {
      blatt.getCell(zeile, 2).value = m.fuss.luecke;
      schrift(blatt.getCell(zeile, 2), { size: 9, italic: true, ...grau });
      zeile++;
    }
    zeile++;
    diagrammTeile.push({
      titel,
      richtung,
      gestapelt: d.art === "wasserfall",
      kategorien: bereich(2, erste, letzte),
      reihen: reihen.map((r, k) => ({
        name: r.name,
        nameRef: zelleRef(3 + k, kopf),
        werte: bereich(3 + k, erste, letzte),
        farbe: farbe(d.art === "wasserfall" ? 0 : k),
        art: d.art === "wasserfall" ? "saeulen" : (d.reihen[k]?.art ?? grundArt),
        gestrichelt: d.art === "wasserfall" ? false : d.reihen[k]?.gestrichelt,
        unsichtbar: d.art === "wasserfall" && k === 0,
      })),
      achsenFormat,
      abNull: abNull || d.art === "wasserfall",
      anker,
    });
  });
  const letzteTabellenZeile = zeile - 1;

  // ---- Fuß: Hinweise (Lücken rot), Abkürzungen, Quellen ----
  const fussBlock = (titel: string, eintraege: Array<{ text: string; rot?: boolean }>) => {
    if (!eintraege.length) return;
    blatt.getCell(zeile, 1).value = titel;
    schrift(blatt.getCell(zeile, 1), { size: 9, bold: true });
    zeile++;
    for (const e of eintraege) {
      lauftext(blatt.getCell(zeile, 2), e.text, platzAb(2));
      schrift(blatt.getCell(zeile, 2), { size: 9, color: { argb: argb(e.rot ? F.luecke : F.grau) } });
      zeile++;
    }
  };
  for (let s = 1; s <= herleitungSpalte; s++) blatt.getCell(zeile, s).border = { top: { style: "thin", color: { argb: argb(F.hellgrau) } } };
  fussBlock(m.fuss.hinweise, m.hinweise.map((h) => ({ text: h.text, rot: h.luecke })));
  fussBlock(m.fuss.abkuerzungen, m.abkuerzungen.map((x) => ({ text: `${x.kurz} = ${x.lang}` })));
  fussBlock(m.fuss.quellen, m.quellen.map((text) => ({ text })));

  // ---- Spaltenbreiten ----
  breiten.forEach((w, i) => (blatt.getColumn(i + 1).width = w));

  // ---- „unbekannt“ im ganzen Zahlenbereich rot kursiv (auch für Formeln mit Lücken) ----
  blatt.addConditionalFormatting({
    ref: `C1:${spaltenBuchstabe(herleitungSpalte)}${Math.max(zeile, letzteTabellenZeile)}`,
    rules: [
      {
        type: "cellIs",
        operator: "equal",
        priority: 1,
        formulae: [`"${UNBEKANNT_STANDARD}"`],
        style: { font: { italic: true, color: { argb: argb(F.luecke) } } },
      },
    ],
  });

  // ---- Fenster fixieren, Spaltenkopf beim Drucken wiederholen, kurze Blätter auf eine Seite ----
  if (globalerKopf) {
    blatt.views = [{ state: "frozen", xSplit: 2, ySplit: kopfZeile, topLeftCell: `C${kopfZeile + 1}`, showGridLines: false }];
    blatt.pageSetup.printTitlesRow = `${kopfZeile}:${kopfZeile}`;
  } else {
    blatt.views = [{ state: "frozen", xSplit: 2, ySplit: 0, topLeftCell: "C1", showGridLines: false }];
  }
  if (zeile <= (quer ? 45 : 70)) blatt.pageSetup.fitToHeight = 1;

  return { blatt, kopfZeile, letzteZeile: zeile, herleitungSpalte, diagrammTeile };
}

/** Ganze Datei (ein Blatt) als ArrayBuffer. */
export async function klassischXlsx(m: ExportModell, blattName: string, optionen: KlassischOptionen = {}): Promise<ArrayBuffer> {
  const mappe = new ExcelJS.Workbook();
  mappe.created = new Date();
  mappe.calcProperties.fullCalcOnLoad = true;
  const { diagrammTeile } = schreibeKlassisch(mappe, m, blattName, optionen);
  const puffer = (await mappe.xlsx.writeBuffer()) as ArrayBuffer;
  // Native Diagramme kann exceljs nicht schreiben: nachträglich in die Datei einhängen
  return diagrammTeile.length ? fuegeDiagrammeEin(puffer, diagrammTeile) : puffer;
}

/**
 * Wasserfall als gestapelte Säulen: je Schritt eine unsichtbare Basis und die sichtbare Höhe |Δ|.
 * Summen-Säulen (Indizes in `summen`) stehen auf 0. Nach einem unbekannten Schritt bleibt alles
 * bis zur nächsten Summe unbekannt (Lücke), statt mit 0 weiterzurechnen.
 */
export function wasserfall(deltas: Array<string | null>, summen: number[]): { basis: Array<string | null>; hoehe: Array<string | null> } {
  const basis: Array<string | null> = [];
  const hoehe: Array<string | null> = [];
  let lauf: Decimal | null = new Decimal(0);
  deltas.forEach((w, k) => {
    const summe = summen.includes(k);
    if (w == null) {
      basis.push(null);
      hoehe.push(null);
      lauf = null;
      return;
    }
    const x = new Decimal(w);
    if (summe) {
      basis.push("0");
      hoehe.push(x.toString());
      lauf = x;
    } else if (lauf == null) {
      basis.push(null);
      hoehe.push(null);
    } else {
      const nach: Decimal = lauf.plus(x);
      basis.push(Decimal.min(lauf, nach).toString());
      hoehe.push(x.abs().toString());
      lauf = nach;
    }
  });
  return { basis, hoehe };
}
