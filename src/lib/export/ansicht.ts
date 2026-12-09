/**
 * Ersatz-Export für Seiten ohne eigenes Exportmodell: macht aus der gelesenen Ansicht (Kacheln,
 * Tabellen) ein ExportModell im Layout „Klassisch“. Kacheln → „Auf einen Blick“, jede Tabelle → ein
 * nummerierter Abschnitt, Tabellenzeilen → Detailzeilen, Fußzeilen der Tabelle → Zwischensumme
 * (als Formel, wenn sie genau die Summe der Zeilen ist), Stichtag/Quelle der Zellen → letzte Spalte.
 *
 * Reiner Code ohne DOM (das Lesen macht src/lib/export/ansicht-lesen.ts im Browser).
 */
import Decimal from "decimal.js";
import { abkuerzungenIn } from "@/lib/export-auswahl";
import { zellwert } from "@/lib/export";
import type { ExportAbschnitt, ExportHinweis, ExportKennzahl, ExportModell, ExportSpalte, ExportWert, ExportZeile, SpaltenTyp } from "./modell";

export type GeleseneZelle = { text: string; notiz: string; kopf: boolean };
export type GeleseneTabelle = {
  /** Überschrift der Tabelle (Abschnitt h2 bzw. Seitentitel) */
  ueberschrift: string;
  /** Aufklapp-Gruppe, in der die Tabelle steht */
  gruppe: string | null;
  raster: GeleseneZelle[][];
  /** je Zeile: steht sie im <tfoot>? */
  fuss: boolean[];
  /** je Zeile: eine Zelle über die ganze Breite (Aufklapp-Zeile mit Erläuterung zur Zeile darüber) */
  breit?: boolean[];
  kopfZeilen: number;
};
export type GeleseneKachel = { titel: string; wert: string; unter: string; quelle: string };
export type GeleseneAnsicht = {
  seitenTitel: string;
  kacheln: GeleseneKachel[];
  tabellen: GeleseneTabelle[];
  /** Diagramme der Seite als Bild (PNG, Base64-Data-URL) */
  diagramme?: Array<{ titel: string; png: string; breite: number; hoehe: number }>;
};

export type AnsichtTexte = {
  nr: string;
  herleitung: string;
  aufEinenBlick: string;
  hinweise: string;
  abkuerzungen: string;
  quellen: string;
  unbekannt: string;
  spalte: string;
  /** {anzahl} */
  anzahl: string;
  /** „= Summe der Zeilen {von} bis {bis}“ */
  summeZeilen: string;
  /** {abschnitt}, {anzahl} */
  luecken: string;
  /** Hinweis, dass dies der allgemeine Export aus der Ansicht ist */
  ersatz: string;
  /** Hinweis bei Diagrammen als Bild */
  ersatzDiagramm: string;
  diagrammdaten: string;
  basis: string;
  veraenderung: string;
  luecke: string;
  /** Abkürzung → Erklärung (Glossar) */
  glossar: Record<string, string>;
};

const UNBEKANNT = /^(unbekannt|nicht bekannt|k\. ?a\.)\b/i;

/** Typ und Nachkommastellen aus dem Excel-Format, das `zellwert` erkennt. */
function typAusFormat(format: string): { typ: SpaltenTyp; stellen: number } {
  const stellen = /0\.(0+)/.exec(format)?.[1].length ?? 0;
  if (format.includes("€")) return { typ: "betrag", stellen };
  if (format.includes("%")) return { typ: stellen >= 2 ? "zins" : "prozent", stellen };
  if (format.includes("m²")) return { typ: "flaeche", stellen };
  return { typ: "zahl", stellen };
}

type Gelesen = { wert: ExportWert; zusatz: string };

/** Liest einen Zelltext: Zahl/Datum/Text; „unbekannt“ → null; Zusatzzeilen („Stand …“) als Zusatz. */
function liesZelle(text: string): Gelesen {
  const zeilen = text.split("\n").map((z) => z.trim()).filter(Boolean);
  if (!zeilen.length) return { wert: { w: null, text: "" }, zusatz: "" };
  if (UNBEKANNT.test(zeilen[0])) return { wert: { w: null }, zusatz: zeilen.slice(1).join(" · ") };
  const erste = zellwert(zeilen[0]);
  const ganz = zeilen.length > 1 ? zellwert(zeilen.join(" ")) : erste;
  if (ganz.typ === "text" && erste.typ !== "text") {
    // „1.234 €“ + „Stand 31.10.2026“: Zahl mit Zusatz
    const zusatz = zeilen.slice(1).join(" · ");
    if (erste.typ === "zahl") {
      const { typ, stellen } = typAusFormat(erste.format);
      return { wert: { w: erste.dezimal, typ, stellen }, zusatz };
    }
    return { wert: { w: erste.iso, typ: "datum" }, zusatz };
  }
  if (ganz.typ === "zahl") {
    const { typ, stellen } = typAusFormat(ganz.format);
    return { wert: { w: ganz.dezimal, typ, stellen }, zusatz: "" };
  }
  if (ganz.typ === "datum") return { wert: { w: ganz.iso, typ: "datum" }, zusatz: "" };
  // „172.280 € unvollständig“ in einer Zeile: Zahl vorn, Zusatz dahinter
  const vorn = /^(-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)? ?(?:€|%|m²)?)\s+(\p{L}.*)$/u.exec(zeilen[0]);
  if (vorn) {
    const z = zellwert(vorn[1]);
    if (z.typ === "zahl") {
      const { typ, stellen } = typAusFormat(z.format);
      return { wert: { w: z.dezimal, typ, stellen }, zusatz: [vorn[2], ...zeilen.slice(1)].join(" · ") };
    }
  }
  return { wert: { w: zeilen.join(" · "), typ: "text" }, zusatz: "" };
}

const fuelle = (text: string, werte: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(werte[k] ?? ""));
const einzeilig = (s: string) => s.split("\n").map((z) => z.trim()).filter(Boolean).join(" · ");

/** Additiv: diese Typen dürfen als SUMME gerechnet werden. */
const ADDITIV: SpaltenTyp[] = ["betrag", "flaeche", "zahl"];

function tabelleZuAbschnitt(tab: GeleseneTabelle, nr: number, t: AnsichtTexte): { abschnitt: ExportAbschnitt; luecken: number; texte: string[] } | null {
  const kopfZeilen = Math.max(tab.kopfZeilen, tab.raster[0]?.every((z) => z.kopf) ? 1 : 0);
  const kopf = tab.raster.slice(0, kopfZeilen);
  const daten = tab.raster.slice(kopfZeilen).map((zellen, i) => ({ zellen, fuss: tab.fuss[kopfZeilen + i], breit: !!tab.breit?.[kopfZeilen + i] }));
  const breite = Math.max(0, ...tab.raster.map((z) => z.length));
  if (breite === 0) return null;
  const titel = (i: number) => {
    for (let r = kopf.length - 1; r >= 0; r--) if (kopf[r][i]?.text) return kopf[r][i].text.replace(/\s+/g, " ");
    return "";
  };
  // Spalten ohne Inhalt (z. B. Knöpfe) weglassen; Spalte 0 ist die Bezeichnung
  const genutzt = Array.from({ length: breite }, (_, i) => i).filter((i) => i === 0 || titel(i) || daten.some((d) => d.zellen[i]?.text.trim()));
  const gelesen = daten.map((d) => d.zellen.map((z) => liesZelle(z?.text ?? "")));

  const spalten: ExportSpalte[] = genutzt.slice(1).map((i) => {
    // Spaltentyp: häufigster Zahl-/Datumstyp, wenn mindestens die Hälfte der gefüllten Zellen ihn hat
    const typen = new Map<string, { typ: SpaltenTyp; stellen: number; n: number }>();
    let gefuellt = 0;
    let laenge = titel(i).length;
    gelesen.forEach((zeile, r) => {
      const g = zeile[i];
      const roh = daten[r].zellen[i]?.text ?? "";
      laenge = Math.max(laenge, ...roh.split("\n").map((x) => x.length));
      if (!g || (g.wert.w == null && g.wert.text === "")) return;
      if (g.wert.w == null) return; // unbekannt zählt nicht für den Typ
      gefuellt++;
      const typ = g.wert.typ ?? "text";
      if (typ === "text") return;
      const e = typen.get(typ) ?? { typ, stellen: 0, n: 0 };
      e.n++;
      e.stellen = Math.max(e.stellen, g.wert.stellen ?? 0);
      typen.set(typ, e);
    });
    const top = [...typen.values()].sort((a, b) => b.n - a.n)[0];
    const typ: SpaltenTyp = top && top.n * 2 >= gefuellt ? top.typ : "text";
    return { id: `s${i}`, titel: titel(i) || `${t.spalte} ${i + 1}`, typ, stellen: top && typ === top.typ ? top.stellen : undefined, breite: Math.min(40, Math.max(9, laenge + 2)) };
  });

  const zeilen: ExportZeile[] = [];
  const detailIds: string[] = [];
  let luecken = 0;
  let lfd = 0;
  const alleTexte: string[] = [titel(0), ...spalten.map((s) => s.titel)];
  daten.forEach((d, r) => {
    // Aufklapp-Zeile: Text gehört zur Herleitung der Zeile darüber
    if (d.breit) {
      const vorher = zeilen.at(-1);
      const text = einzeilig([d.zellen[0]?.text, d.zellen[0]?.notiz].filter(Boolean).join("\n"));
      if (vorher && text) vorher.herleitung = [vorher.herleitung, text].filter(Boolean).join(" · ");
      else if (text) zeilen.push({ art: "text", bezeichnung: text });
      return;
    }
    const werte: Record<string, ExportWert> = {};
    const herleitung: string[] = [];
    genutzt.slice(1).forEach((i, k) => {
      const sp = spalten[k];
      const g = gelesen[r][i];
      if (!g) return;
      let w = g.wert;
      if (w.w == null && w.text === "") return;
      if (w.w == null) luecken++;
      // Text in einer Zahlenspalte (z. B. „–“, „variabel“) bleibt fester Text
      else if (sp.typ === "text") w = { w: w.typ === "text" ? w.w : einzeilig(daten[r].zellen[i].text), typ: "text" };
      else if (w.typ === "text") w = { w: null, text: w.w };
      werte[sp.id] = w;
      if (g.zusatz) herleitung.push(`${sp.titel}: ${g.zusatz}`);
      const notiz = daten[r].zellen[i]?.notiz;
      if (notiz) herleitung.push(einzeilig(notiz));
    });
    const bez = einzeilig(d.zellen[0]?.text ?? "");
    const notiz0 = d.zellen[0]?.notiz;
    if (notiz0) herleitung.unshift(einzeilig(notiz0));
    alleTexte.push(bez);
    if (d.fuss) {
      zeilen.push({ id: `${nr}.F${r}`, art: "zwischensumme", bezeichnung: bez.startsWith("=") ? bez : `= ${bez}`, werte, herleitung: herleitung.join(" · ") || undefined });
    } else {
      lfd++;
      const id = `${nr}.${lfd}`;
      detailIds.push(id);
      zeilen.push({ nr: id, art: "detail", bezeichnung: bez, werte, herleitung: herleitung.join(" · ") || undefined });
    }
  });

  // Fußzeile = Summe der Detailzeilen? Dann als Formel, sonst fester Wert wie angezeigt
  const ersteFuss = zeilen.find((z) => z.art === "zwischensumme");
  if (ersteFuss && detailIds.length) {
    const details = zeilen.filter((z) => z.art === "detail");
    let formelGesetzt = false;
    for (const sp of spalten) {
      const f = ersteFuss.werte?.[sp.id];
      if (!f || f.w == null || f.text != null || !ADDITIV.includes(sp.typ) || (f.typ && f.typ !== sp.typ)) continue;
      const summe = details.reduce((s, z) => {
        const x = z.werte?.[sp.id];
        return x && x.w != null && x.text == null ? s.plus(x.w) : s;
      }, new Decimal(0));
      const toleranz = new Decimal(10).pow(-(sp.stellen ?? 0)).dividedBy(2);
      if (summe.minus(f.w).abs().lessThanOrEqualTo(toleranz)) {
        f.formel = { art: "summe", teile: detailIds };
        formelGesetzt = true;
      }
    }
    if (formelGesetzt) {
      const summeText = fuelle(t.summeZeilen, { von: detailIds[0], bis: detailIds.at(-1)! });
      ersteFuss.herleitung = [summeText, ersteFuss.herleitung].filter(Boolean).join(" · ");
    }
  } else if (!ersteFuss) {
    zeilen.push({ art: "text", bezeichnung: fuelle(t.anzahl, { anzahl: detailIds.length }) });
  }

  const ueberschrift = [tab.ueberschrift, tab.gruppe].filter(Boolean).join(" · ");
  return {
    abschnitt: { id: `a${nr}`, nr: String(nr), titel: ueberschrift, bezeichnung: titel(0) || " ", spalten, zeilen },
    luecken,
    texte: alleTexte,
  };
}

/** Baut das Exportmodell aus der gelesenen Ansicht. */
export function ansichtZuModell(a: GeleseneAnsicht, kopf: { titel: string; wer: string; wann: string }, t: AnsichtTexte): ExportModell {
  const abschnitte: ExportAbschnitt[] = [];
  const hinweise: ExportHinweis[] = [];
  const alleTexte: string[] = [a.seitenTitel];
  let nr = 0;
  for (const tab of a.tabellen) {
    const e = tabelleZuAbschnitt(tab, nr + 1, t);
    if (!e || !e.abschnitt.zeilen.length) continue;
    nr++;
    abschnitte.push(e.abschnitt);
    alleTexte.push(...e.texte, e.abschnitt.titel ?? "");
    if (e.luecken) hinweise.push({ text: fuelle(t.luecken, { abschnitt: `${nr} ${e.abschnitt.titel}`, anzahl: e.luecken }), luecke: true });
  }

  // Gleiche Spalten in allen Tabellen: ein gemeinsamer Spaltenkopf (wie bei eigenen Exporten)
  const schluessel = (x: ExportAbschnitt) => JSON.stringify([x.bezeichnung, x.spalten?.map((s) => [s.titel, s.typ])]);
  const gemeinsam = abschnitte.length > 0 && abschnitte.every((x) => schluessel(x) === schluessel(abschnitte[0]));
  const spalten = gemeinsam ? (abschnitte[0].spalten ?? []) : [];
  const bezeichnung = gemeinsam ? (abschnitte[0].bezeichnung ?? "") : "";
  if (gemeinsam) {
    // Breite je Spalte = größte aller Tabellen
    abschnitte.forEach((x) => x.spalten?.forEach((s, i) => (spalten[i] = { ...spalten[i], breite: Math.max(spalten[i].breite ?? 0, s.breite ?? 0) })));
    abschnitte.forEach((x) => {
      delete x.spalten;
      delete x.bezeichnung;
    });
  }

  const quellen: string[] = [];
  const aufEinenBlick: ExportKennzahl[] = a.kacheln.map((k) => {
    const g = liesZelle(k.wert);
    alleTexte.push(k.titel, k.unter);
    if (k.quelle) quellen.push(`${k.titel}: ${einzeilig(k.quelle)}`);
    const wert: ExportWert = g.wert.w == null && g.wert.text === "" ? { w: null } : g.wert.typ === "text" ? { w: null, text: g.wert.w ?? "" } : g.wert;
    return { bezeichnung: k.titel, wert, zusatz: [g.zusatz, einzeilig(k.unter)].filter(Boolean).join(" · ") || undefined };
  });

  const begriffe = Object.keys(t.glossar);
  const abkuerzungen = abkuerzungenIn(alleTexte, begriffe).map((kurz) => ({ kurz, lang: t.glossar[kurz] }));
  hinweise.push({ text: t.ersatz });
  const diagramme = (a.diagramme ?? []).map((d) => ({ titel: d.titel, einheit: "", art: "linie" as const, x: [], reihen: [], bild: { png: d.png, breite: d.breite, hoehe: d.hoehe } }));
  if (diagramme.length) hinweise.push({ text: t.ersatzDiagramm });

  return {
    blatt: a.seitenTitel,
    titel: kopf.titel,
    wer: kopf.wer,
    wann: kopf.wann,
    aufEinenBlickTitel: t.aufEinenBlick,
    aufEinenBlick,
    kopf: { nr: t.nr, bezeichnung, herleitung: t.herleitung },
    spalten,
    abschnitte,
    diagramme,
    hinweise,
    abkuerzungen,
    quellen: [...new Set(quellen)],
    fuss: { hinweise: t.hinweise, abkuerzungen: t.abkuerzungen, quellen: t.quellen, unbekannt: t.unbekannt, diagrammdaten: t.diagrammdaten, basis: t.basis, veraenderung: t.veraenderung, luecke: t.luecke },
  };
}
