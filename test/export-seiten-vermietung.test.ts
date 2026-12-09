import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, rechneFormel, type ExportModell } from "@/lib/export/modell";
import { exportMieterliste, type MieterGrundlage, type MieterZeile } from "@/lib/export/seiten/mieterliste";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { wale } from "@/lib/ertrag";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";
import { beispielHaeuser, beispielKredite, REFERENZWERTE } from "./hilfen/kredit-beispiel";
import { exportHaus } from "@/lib/export/seiten/haus";
import type { HausDaten } from "@/lib/kennzahlen";
import { exportGesellschaften, exportHaeuser } from "@/lib/export/seiten/bestand";
import { gruppenKennzahlen, hausKennzahlen } from "@/lib/kennzahlen";

const t = texte("de-DE");
const f = formatierer();
const STICHTAG = "2026-11-30";
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: STICHTAG, standZum: null, heute: "2026-12-09" };
const d = dezimal;
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

const v = (hausId: string, einheit: string, art: MieterZeile["art"], flaeche: string, soll: string, ende: string | null, extra: Partial<MieterZeile> = {}): MieterZeile => ({
  hausId,
  haus: hausId === "h1" ? "Hauptstraße 12" : "Lindenweg 4",
  einheit,
  art,
  flaeche: d(flaeche),
  mieter: `Mieter ${einheit}`,
  beginn: "2021-04-01",
  ende,
  soll: d(soll),
  rueckstand: d(0),
  rueckstandStichtag: null,
  kaution: d(2400),
  indexmiete: false,
  status: "aktiv",
  ...extra,
});

function grundlage(): MieterGrundlage {
  return {
    vertraege: [
      v("h1", "WE 01", "WOHNUNG", "68.5", "812.50", null),
      v("h1", "WE 02", "WOHNUNG", "74", "905.00", "2027-06-30", { rueckstand: d("812.50"), rueckstandStichtag: "2026-11-15" }),
      v("h1", "GE 01", "GEWERBE", "120", "1850.00", "2031-12-31", { indexmiete: true, kaution: null }),
      v("h1", "SP 01", "STELLPLATZ", "0", "60.00", null),
      v("h2", "WE 01", "WOHNUNG", "55", "690.00", "2026-05-31", { status: "beendet" }),
      v("h2", "WE 02", "WOHNUNG", "81", "1010.00", "2029-02-28"),
    ],
    leere: [{ hausId: "h2", haus: "Lindenweg 4", einheit: "WE 03", art: "WOHNUNG", flaeche: d(62), erwarteteMiete: d(780), leerSeit: "2026-08-31" }],
    stichtag: STICHTAG,
    filter: [],
  };
}

describe("Export Mieterliste", () => {
  it("je Haus Verträge und leere Einheiten, Summen, Kennzahlen; jede Formel = App-Wert", () => {
    const m = exportMieterliste(grundlage(), kopf, t, f);
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["Hauptstraße 12", "Lindenweg 4", "Kennzahlen Vermietung"]);
    expect(pruefeFormeln(m)).toEqual([]);
    // JNKM je Zeile = NKM × 12 als Formel, Monat und Jahr nebeneinander
    expect(zeile(m, "1.1").werte!.jnkm).toMatchObject({ w: "9750", formel: { art: "produkt", faktoren: ["@nkm", { zahl: "12" }] } });
    // leere Einheit: Status „leer“, keine Miete
    expect(zeile(m, "2.3").werte!.status.w).toBe("leer");
    // beendeter Vertrag zählt nicht in den Kennzahlen (nur laufende)
    const k = m.abschnitte.at(-1)!.zeilen;
    const nach = (text: string) => k.find((z) => z.bezeichnung === text)!;
    expect(nach("= JNKM gesamt").wert!.w).toBe(String((812.5 + 905 + 1850 + 60 + 1010) * 12));
    // Leerstand = 62 ÷ (68,5 + 74 + 81 + 62 + 120)
    expect(d(nach("= Leerstandsquote nach Fläche").wert!.w!).toFixed(6)).toBe(d(62).dividedBy("405.5").toFixed(6));
    expect(m.aufEinenBlick.map((x) => x.bezeichnung)).toEqual(["JNKM gesamt", "Leerstandsquote", "WALT", "Rückstände"]);
  });

  it("WALT wie in der App (ertrag.ts: wale)", () => {
    const g = grundlage();
    const m = exportMieterliste(g, kopf, t, f);
    const waltZeile = m.abschnitte.at(-1)!.zeilen.find((z) => z.bezeichnung.startsWith("= WALT"))!;
    const einheiten = g.vertraege.map((x, i) => ({ id: String(i), art: x.art, flaeche: x.flaeche, erwarteteMiete: null, mietverhaeltnisse: [{ beginn: x.beginn!, ende: x.ende, istMiete: x.soll, sollMiete: x.soll, rueckstand: x.rueckstand }] }));
    expect(waltZeile.wert!.w).toBe(wale([{ einheiten }], STICHTAG).walt!.toString());
    expect(rechneFormel(m, waltZeile.wert!.formel!, { zeile: waltZeile, spalte: "" })!.toString()).toBe(waltZeile.wert!.w);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis (auch SUMIFS und SUMPRODUCT)", { timeout: 120000 }, async () => {
    const m = exportMieterliste(grundlage(), kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(20);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Häuser und Gesellschaften", () => {
  const kredite = beispielKredite();
  const haeuser = beispielHaeuser();
  const hausZeilen = () => haeuser.map((h) => ({ name: h.id === "h1" ? "Hauptstraße 12" : "Lindenweg 4", gruppe: { id: h.gesellschaftId, name: h.gesellschaftId === "g1" ? "Reuttner Wohnbau" : "Lindenweg GbR" }, k: hausKennzahlen(h, kredite, REFERENZWERTE, "2026-11-30") }));

  it("Häuser: je Gesellschaft, Summen wie die Seite (addiere → kennzahlenAus), LTV/BAR als Formel oder unbekannt", () => {
    const m = exportHaeuser(hausZeilen(), [], kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["Reuttner Wohnbau", "Lindenweg GbR", "Kennzahlen"]);
    // h1: LTV = (792.400 + 138.000) ÷ 2.600.000 als Formel
    expect(zeile(m, "1.1").werte!.ltv.formel).toEqual({ art: "quotient", zaehler: "@restschuld", nenner: "@verkehrswert" });
    // h2: ohne Verkehrswert und ohne Saldo → unbekannt, keine Formel
    expect(zeile(m, "2.1").werte!.verkehrswert.w).toBeNull();
    expect(zeile(m, "2.1").werte!.ltv).toEqual({ w: null });
    expect(zeile(m, "G").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "G").werte!.sollJahr.w).toBe(String((9398 + 4200) * 12));
    expect(m.hinweise.some((h) => h.luecke)).toBe(true);
  });

  it("Gesellschaften: eine Liste mit Gesamt, DSCR als Formel", () => {
    const zeilen = ["g1", "g2"].map((g) => ({
      name: g,
      k: gruppenKennzahlen(haeuser.filter((h) => h.gesellschaftId === g), kredite.filter((k) => k.gesellschaftId === g), REFERENZWERTE, "2026-11-30"),
      extra: { kredite: kredite.filter((k) => k.gesellschaftId === g).length },
    }));
    const m = exportGesellschaften(zeilen, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["Gesellschaften", "Kennzahlen"]);
    expect(zeile(m, "1.1").werte!.dscr.formel).toEqual({ art: "quotient", zaehler: "@istJahr", nenner: "@kapitaldienst" });
    expect(zeile(m, "G").werte!.kredite).toMatchObject({ w: "3", formel: { art: "summe", teile: ["1.1", "1.2"] } });
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = exportHaeuser(hausZeilen(), [], kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(10);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Hausblatt", () => {
  const kredite = beispielKredite();
  const blatt = (anpassen?: (h: HausDaten) => void) => {
    const h = beispielHaeuser()[0];
    h.kaufnebenkosten = d(150000);
    h.bewirtschaftung = [
      { jahr: 2025, art: "VERWALTUNG", betrag: d(6000), quelle: null, stichtag: null },
      { jahr: 2025, art: "INSTANDHALTUNG", betrag: d(10000), quelle: null, stichtag: null },
      { jahr: 2025, art: "BETRIEBSKOSTEN", betrag: d(2000), quelle: null, stichtag: null },
      { jahr: 2025, art: "SONSTIGES", betrag: d(2000), quelle: null, stichtag: null },
    ];
    anpassen?.(h);
    const k = hausKennzahlen(h, kredite, REFERENZWERTE, STICHTAG);
    return exportHaus({ name: "Hauptstraße 12", gesellschaft: "Reuttner Wohnbau", k, kaufpreis: h.kaufpreis, kaufnebenkosten: h.kaufnebenkosten ?? null, verlauf: [{ stichtag: "2025-12-31", sollJahr: d(110000), istJahr: d(108000) }, { stichtag: "2026-06-30", sollJahr: d(112776), istJahr: null }], stichtag: STICHTAG }, kopf, t, f);
  };

  it("Flächen → Mieten → Kosten → NOI → Kapitaldienst → Cashflow → Kennzahlen; jede Formel = App-Wert", () => {
    const m = blatt();
    expect(m.abschnitte.map((a) => a.nr)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(pruefeFormeln(m)).toEqual([]);
    // NOI = 112.776 − 20.000
    expect(zeile(m, "4.3").wert).toMatchObject({ w: "92776", formel: { art: "differenz", von: "4.1", minus: ["4.2"] } });
    expect(zeile(m, "6.1").wert!.formel).toEqual({ art: "differenz", von: "4.3", minus: ["5.3"] });
    expect(zeile(m, "7.9").wert!.formel).toEqual({ art: "quotient", zaehler: "4.3", nenner: "7.8" });
    expect(m.diagramme[0]).toMatchObject({ art: "linie", reihen: [{ name: "Soll-JNKM" }, { name: "Ist-JNKM", werte: ["108000", null] }] });
  });

  it("Kosten unvollständig: NOI, Cashflow und NIY unbekannt ohne Formel, Grund in der Herleitung", () => {
    const m = blatt((h) => (h.bewirtschaftung = h.bewirtschaftung!.slice(0, 3)));
    expect(pruefeFormeln(m)).toEqual([]);
    for (const nr of ["3.5", "4.3", "6.1", "7.9"]) {
      expect(zeile(m, nr).wert!.w).toBeNull();
      expect(zeile(m, nr).wert!.formel).toBeUndefined();
    }
    expect(zeile(m, "4.3").herleitung).toContain("Sonstiges");
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = blatt();
    const ergebnis = await neuGerechnet(await klassischXlsx(m, "Haus"));
    expect(ergebnis.length).toBeGreaterThan(15);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});
