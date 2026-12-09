import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { rechneDcf, sensitivitaet, type DcfAnnahmen } from "@/lib/dcf";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportDcf } from "@/lib/export/seiten/dcf";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

const g = { sollMonat: dezimal("10000"), erwartetLeerMonat: dezimal("800"), leerOhneErwartung: 1, flaeche: dezimal("1500") };
const a: DcfAnnahmen = { haltedauer: 10, mietsteigerung: dezimal("2"), mietausfall: dezimal("3"), bewirtschaftung: dezimal("8"), instandhaltungQm: dezimal("12"), kostensteigerung: dezimal("2.5"), diskontzins: dezimal("6"), exitRendite: dezimal("4.5"), verkaufskosten: dezimal("3"), leerstandEinrechnen: true };
const modell = (an: DcfAnnahmen) => {
  const e = rechneDcf(g, an);
  return {
    e,
    m: exportDcf(
      { haus: "Haus 1", stichtag: "2026-12-01", ...g, vergleich: { wert: dezimal("2500000"), stichtag: "2025-06-30", quelle: "Gutachten" }, a: an, e, sens: e.wert ? sensitivitaet(g, an, ["-1", "0", "1"].map((x) => dezimal(x))) : null, rechnung: null },
      kopf,
      t,
      f,
    ),
  };
};

describe("Export DCF", () => {
  const { e, m } = modell(a);
  it("Formeln ergeben die Werte der App, DCF-Wert und Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.5").wert!.w).toBe(e.rohertrag1.toString());
    expect(zeile(m, "5.2").wert!.w).toBe(e.wert!.toString());
    expect(zeile(m, "5.2").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "5.5").wert!.w).toBe(e.nettoanfangsrendite!.dividedBy(100).toString());
    expect(m.abschnitte.at(-1)!.zeilen).toHaveLength(3);
  });
  it("fehlende Annahme: Ergebnis unbekannt, Lücke genannt", () => {
    const { m: leer } = modell({ ...a, diskontzins: null });
    expect(zeile(leer, "5.1").wert!.w).toBeNull();
    expect(leer.hinweise[0].luecke).toBe(true);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(10);
    for (const z of ergebnis) expect(Math.abs(Number(z.neu) - z.app), `${z.zelle}`).toBeLessThanOrEqual(Math.abs(z.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Exit", async () => {
  const { exportExit } = await import("@/lib/export/seiten/exit");
  const e = {
    preis: dezimal("3000000"),
    makler: dezimal("107100"),
    sonstige: dezimal("15000"),
    nettoErloes: dezimal("2877900"),
    kredite: [
      { kreditId: "k1", anteilProzent: dezimal("100"), restschuld: dezimal("1200000.55"), herkunft: "tilgungsplan" as const, stichtag: "2027-12-31", abloese: dezimal("1200000.55"), vfePflichtig: true, vfe: dezimal("24000.01") },
      { kreditId: "k2", anteilProzent: dezimal("50"), restschuld: dezimal("400000"), herkunft: "belegt" as const, stichtag: "2026-10-31", abloese: dezimal("200000"), vfePflichtig: false, vfe: dezimal("0") },
    ],
    abloese: dezimal("1400000.55"),
    vfe: dezimal("24000.01"),
    ergebnis: dezimal("1453899.44"),
    einstand: dezimal("2300000"),
    wertzuwachs: dezimal("577900"),
    luecken: [],
  };
  const v = { miete: { sollMonat: dezimal("12500"), jahresmiete: dezimal("150000"), faktor: dezimal("20"), faktorQuelle: "gutachten" as const, faktorStichtag: "2025-06-30", preis: dezimal("3000000") }, marktwert: null, gutachten: null };
  const p = { verkaufsdatum: "2027-12-31", basis: "miete" as const, preis: null, faktor: null, maklerProzent: dezimal("3.57"), sonstigeProzent: dezimal("0.5"), vfeProzent: dezimal("2") };
  const m = exportExit({ haus: "Haus 1", p, v, e, kaufpreis: dezimal("2000000"), investitionen: dezimal("300000"), kredite: new Map([["k1", "Darlehen 1"], ["k2", "Darlehen 2"]]), rechnung: null }, kopf, t, f);
  it("Ergebnis-Kette als Formeln wie die App", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "3.S").werte!.abloese.w).toBe("1400000.55");
    expect(zeile(m, "3.S").werte!.vfe.w).toBe("24000.01");
    expect(zeile(m, "4.7").wert!.w).toBe("1453899.44");
    expect(zeile(m, "4.11").wert!.w).toBe("577900");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(5);
    for (const z of ergebnis) expect(Math.abs(Number(z.neu) - z.app), `${z.zelle}`).toBeLessThanOrEqual(0.005);
  });
});

describe("Export Szenario", async () => {
  const { exportSzenario } = await import("@/lib/export/seiten/szenario");
  type Erg = import("@/lib/szenario").SzenarioErgebnis;
  const jahr = (j: number, miete: string, zinsen: string, tilgung: string, rest: string, wert: string, verkauf = "0") => {
    const einnahmen = dezimal(miete).times("0.97");
    const kd = dezimal(zinsen).plus(tilgung);
    return {
      jahr: j, sollMiete: dezimal(miete), einnahmen, zinsen: dezimal(zinsen), tilgung: dezimal(tilgung), kapitaldienst: kd,
      cashflow: einnahmen.minus(kd), verkaufNetto: dezimal(verkauf), restschuld: dezimal(rest), verkehrswert: dezimal(wert),
      ltv: dezimal(rest).dividedBy(wert).times(100), dscr: einnahmen.dividedBy(kd), haeuser: 2,
    };
  };
  const luecken = { kreditOhneSaldo: [], kreditOhneZinssatz: [], hausOhneWert: [], saldoVon: null, saldoBis: null };
  const erg = (jahre: ReturnType<typeof jahr>[]): Erg => ({
    heute: { restschuld: dezimal("1000000"), verkehrswert: dezimal("2000000"), sollMieteJahr: dezimal("120000"), ltv: dezimal("50") },
    luecken,
    jahre,
    summe: { einnahmen: dezimal(0), zinsen: dezimal(0), tilgung: dezimal(0), cashflow: dezimal(0), verkaufNetto: dezimal(0) },
  });
  const sz = erg([jahr(2027, "120000", "48000", "30000", "970000", "1900000"), jahr(2028, "121200", "52000", "31000", "939000", "1850000", "250000")]);
  const ba = erg([jahr(2027, "120000", "40000", "30000", "970000", "2000000"), jahr(2028, "122400", "39000", "31000", "939000", "2040000")]);
  const m = exportSzenario({ name: "Zins +2", bereich: "Portfolio", annahmen: "Zins +2 %", szenario: sz, basis: ba, luecken: ["Kredit X ohne Saldo"], startSalden: null }, kopf, t, f);
  it("Formeln wie die App, Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    const k = m.abschnitte.at(-1)!;
    expect(k.zeilen[0].wert!.w).toBe(sz.jahre.reduce((s, j) => s.plus(j.cashflow), dezimal(0)).toString());
    expect(k.zeilen[4].wert!.w).toBe(sz.jahre[1].ltv!.dividedBy(100).toString());
    expect(k.zeilen[5].wert!.w).toBe(sz.jahre[1].dscr!.toString());
    expect(zeile(m, "3.3").werte!.j2028.w).toBe("13000");
    expect(m.hinweise!.some((h) => h.luecke && h.text.includes("Kredit X"))).toBe(true);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(20);
    for (const z of ergebnis) expect(Math.abs(Number(z.neu) - z.app), `${z.zelle}`).toBeLessThanOrEqual(Math.abs(z.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Waterfall", async () => {
  const { exportWaterfall } = await import("@/lib/export/seiten/waterfall");
  const { rechneWaterfall } = await import("@/lib/waterfall");
  const verkaeufe = [
    { hausId: "h1", name: "Haus A", preis: dezimal("3000000"), preisAnnahme: false },
    { hausId: "h2", name: "Haus B", preis: dezimal("1500000"), preisAnnahme: true },
  ];
  const eingabe = (steuern: string | null) =>
    rechneWaterfall({
      datum: "2027-06-30",
      verkaeufe,
      verkaufskostenProzent: dezimal("3.5"),
      kredite: [
        { id: "k1", name: "Bank 1", anteilProzent: dezimal("100"), restschuld: dezimal("1800000"), restschuldStichtag: "2026-12-31", vorfaelligkeit: dezimal("25000") },
        { id: "k2", name: "Bank 2", anteilProzent: dezimal("60"), restschuld: dezimal("900000.33"), restschuldStichtag: "2026-12-31", vorfaelligkeit: dezimal("0") },
        { id: "k3", name: "GD Müller", art: "GESELLSCHAFTERDARLEHEN", rang: 1, gesellschafterId: "g1", anteilProzent: dezimal("100"), restschuld: dezimal("200000"), restschuldStichtag: "2026-12-31", vorfaelligkeit: dezimal("0") },
      ],
      steuern: steuern === null ? null : dezimal(steuern),
      gesellschafter: [
        { id: "g1", name: "Müller", gewinnanteilProzent: dezimal("60"), bewegungen: [{ art: "EINLAGE", datum: "2020-01-01", betrag: dezimal("600000") }, { art: "AUSSCHUETTUNG", datum: "2023-01-01", betrag: dezimal("30000") }] },
        { id: "g2", name: "Schmidt", gewinnanteilProzent: dezimal("40"), bewegungen: [{ art: "EINLAGE", datum: "2021-07-01", betrag: dezimal("400000") }] },
      ],
      vertrag: { vorzugsrenditeProzent: dezimal("6"), verzinsung: "EINFACH", ausschuettungenAnrechnen: true },
    });
  const grundlage = (e: ReturnType<typeof rechneWaterfall>) =>
    exportWaterfall({ gesellschaft: "Test KG", datum: "2027-06-30", verkaeufe: verkaeufe.map((v) => ({ ...v, annahmeText: v.preisAnnahme ? "Annahme" : null })), verkaufskostenProzent: dezimal("3.5"), e, nichtAbgeloest: [], vertrag: null }, kopf, t, f);
  const e = eingabe("50000");
  const m = grundlage(e);
  it("Netto-Erlös, Stufen und Gesellschafter als Formeln wie die App", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "3.6").wert!.w).toBe(e.nettoErloes!.toString());
    expect(zeile(m, "3.3").wert!.w).toBe(e.kreditabloesung!.toString());
    expect(zeile(m, "3.3").wert!.formel?.art).toBe("summeWenn");
    expect(zeile(m, "3.7").wert!.w).toBe(e.stufen.nachrang!.toString());
    expect(zeile(m, "3.10").wert!.w).toBe(e.stufen.gewinn!.toString());
    expect(zeile(m, "4.1").werte!.multiple.w).toBe(e.gesellschafter[0].multiple!.toString());
    expect(zeile(m, "4.1").werte!.gesamt.w).toBe(e.gesellschafter[0].gesamt!.toString());
  });
  it("fehlende Steuern: Netto-Erlös unbekannt, ohne Formel, Lücke genannt", () => {
    const m2 = grundlage(eingabe(null));
    expect(pruefeFormeln(m2)).toEqual([]);
    expect(zeile(m2, "3.6").wert!.w).toBeNull();
    expect(zeile(m2, "3.6").wert!.formel).toBeUndefined();
    expect(m2.hinweise!.some((h) => h.luecke)).toBe(true);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(15);
    for (const z of ergebnis) expect(Math.abs(Number(z.neu) - z.app), `${z.zelle}`).toBeLessThanOrEqual(Math.abs(z.app) >= 100 ? 0.5 : 0.005);
  });
});
