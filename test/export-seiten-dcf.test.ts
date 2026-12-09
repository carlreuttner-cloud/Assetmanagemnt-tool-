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
