import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportKredite, exportKreditEntwicklung, type KrediteGrundlage } from "@/lib/export/seiten/kredite";
import { exportKreditblatt } from "@/lib/export/seiten/kreditblatt";
import { covenantKennzahlen } from "@/lib/kennzahlen";
import type { KreditDaten } from "@/lib/kredit";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { beispielHaeuser, beispielKredite, REFERENZWERTE, STICHTAG } from "./hilfen/kredit-beispiel";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: STICHTAG, standZum: null, heute: "2026-12-09" };
const namen: Record<string, string> = { g1: "Reuttner Wohnbau GmbH & Co. KG", g2: "Lindenweg Projekt GbR" };

function grundlage(nurG1 = false): KrediteGrundlage {
  const kredite = beispielKredite().filter((k) => !nurG1 || k.gesellschaftId === "g1");
  return {
    kredite: kredite.map((k) => ({ id: k.id, bezeichnung: k.bezeichnung, bank: k.id === "k3" ? null : "Sparkasse Ulm", kreditnummer: `Nr. ${k.id}`, zinsArt: k.zinsArt, ursprungsbetrag: k.ursprungsbetrag, gesellschaft: { id: k.gesellschaftId, name: namen[k.gesellschaftId] }, daten: k })),
    haeuser: beispielHaeuser(),
    referenzwerte: REFERENZWERTE,
    stichtag: STICHTAG,
    filter: nurG1 ? [namen.g1] : [],
  };
}

const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

describe("Export Kreditübersicht", () => {
  it("je Gesellschaft ein Abschnitt mit Summe, Gesamtzeile, Kennzahlen; jede Formel = App-Wert", () => {
    const m = exportKredite(grundlage(), kopf, t, f);
    expect(m.titel).toBe("Kreditübersicht in €");
    expect(m.abschnitte.map((a) => a.titel)).toEqual([namen.g1, namen.g2, "Kennzahlen Finanzierung"]);
    expect(pruefeFormeln(m)).toEqual([]);
    // K3 ohne Saldo: Restschuld unbekannt, Summen unvollständig, LTV unbekannt (nie 0)
    expect(zeile(m, "2.1").werte!.rest.w).toBeNull();
    expect(zeile(m, "G").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "3.3").wert!.w).toBeNull();
    expect(zeile(m, "3.3").wert!.formel).toBeUndefined();
    expect(m.hinweise.filter((h) => h.luecke).map((h) => h.text).join(" ")).toContain("2.1");
    expect(m.abkuerzungen.map((a) => a.kurz)).toEqual(expect.arrayContaining(["LTV", "DSCR", "JNKM"]));
    expect(m.wer).toBe("Mandant Test GmbH · alle Gesellschaften");
    expect(m.wann).toBe("Stichtag 30.11.2026 · erstellt 09.12.2026 von C. R. · Filter: keine");
  });

  it("Gesellschaft gefiltert: LTV, DSCR und Ø-Zins als Formeln mit den Werten der App", () => {
    const m = exportKredite(grundlage(true), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.wann).toContain(`Filter: ${namen.g1}`);
    // 1.1: Buchungen der letzten 12 Monate (12 × 2.047 Zins, 12 × 1.500 Tilgung)
    expect(zeile(m, "1.1").werte!.zinsen.w).toBe("24564");
    expect(zeile(m, "1.1").werte!.kd.w).toBe("42564");
    // LTV = (792.400 + 138.000) ÷ 2.600.000
    expect(dezimal(zeile(m, "2.3").wert!.w!).toFixed(4)).toBe("0.3578");
    expect(zeile(m, "2.3").wert!.formel).toEqual({ art: "quotient", zaehler: "2.1", nenner: "2.2" });
    // Ø Zinssatz gewichtet = (3,1 % × 792.400 + 1,2 % × 138.000) ÷ 930.400
    expect(dezimal(zeile(m, "2.7").wert!.w!).toFixed(6)).toBe("0.028182");
    // Zinsbindung bis 24 Monate: nur 1.2 (31.03.2027)
    expect(zeile(m, "2.8").wert!.w).toBe("138000");
    expect(m.aufEinenBlick.map((k) => k.ref)).toEqual(["2.1", "2.3", "2.6", "2.7"]);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    for (const m of [exportKredite(grundlage(), kopf, t, f), exportKredite(grundlage(true), kopf, t, f)]) {
      const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
      expect(ergebnis.length).toBeGreaterThan(15);
      for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.00005);
    }
  });
});

describe("Export Kreditentwicklung", () => {
  it("Jahre als Spalten, belegt/Plan/Tilgung/Zinsen/Zinssatz, Entwurf nicht als belegt, Diagramm mit Lücken", () => {
    const m = exportKreditEntwicklung(grundlage(), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.spalten.map((s) => s.titel).slice(0, 3)).toEqual(["2024", "2025", "2026"]);
    // K2 2024 nur Entwurf → unbekannt; Hinweis in der Herleitung
    expect(zeile(m, "1.2").werte!.j2024.w).toBeNull();
    expect(zeile(m, "1.2").herleitung).toContain("Entwurf");
    // K3 vor Auszahlung (2024) „–“, danach ohne Saldo unbekannt
    expect(zeile(m, "1.3").werte!.j2024.text).toBe("–");
    expect(zeile(m, "1.3").werte!.j2025.w).toBeNull();
    // Säulen „belegt“: Jahre mit fehlendem Saldo sind Lücken, nie 0
    const belegt = m.diagramme[0].reihen[0].werte;
    expect(belegt.at(-1)).toBeNull();
    expect(m.diagramme[0].reihen[1]).toMatchObject({ name: "Plan", art: "linie", gestrichelt: true });
    expect(zeile(m, "3.1").werte!.j2025.w).toBe("18000");
    expect(zeile(m, "1.1").werte!.delta.formel).toEqual({ art: "differenz", von: "@j2026", minus: ["@j2024"] });
    expect(zeile(m, "1.1").werte!.delta.w).toBe("-27600");
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = exportKreditEntwicklung(grundlage(), kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(10);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.00005);
  });
});

describe("Export Kreditblatt", () => {
  const blatt = (id: string, anpassen?: (k: KreditDaten) => void) => {
    const kredite = beispielKredite();
    const k = kredite.find((x) => x.id === id)!;
    anpassen?.(k);
    const werte = covenantKennzahlen(k, beispielHaeuser(), kredite, REFERENZWERTE, STICHTAG);
    return exportKreditblatt({ kredit: k, gesellschaft: namen[k.gesellschaftId], bank: "Sparkasse Ulm", kreditnummer: "4711", referenzwerte: REFERENZWERTE, stichtag: STICHTAG, werte }, kopf, t, f);
  };

  it("Festzins: Vertrag → Zins → Kapitaldienst → Restschuld je Jahr → Kennzahlen; Formeln = App", () => {
    const m = blatt("k1");
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["Vertragsdaten", "Zins", "Rate und Kapitaldienst", "Restschuld je Jahr", "Kennzahlen"]);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "2.3").wert!.w).toBe("0.031");
    expect(zeile(m, "3.3").wert!.w).toBe("42564");
    // Jahrestabelle: 2024, 2025, 2026 mit Veränderung als Formel und Abweichung zum Plan
    expect(zeile(m, "4.2").werte!.veraenderung).toMatchObject({ w: "-18000", formel: { art: "differenz", von: "@betrag", minus: ["4.1@betrag"] } });
    // Plan zum Saldo-Stichtag 31.10.2026 = letzte Planzeile davor (803.000)
    expect(zeile(m, "4.3").werte!.abweichung.w).toBe("-10600");
    expect(m.diagramme[0].reihen.map((r) => r.name)).toEqual([t.kredite.saldenDiagrammBeleg, t.kredite.saldenDiagrammPlan]);
    expect(zeile(m, "5.4").wert!.formel).toEqual({ art: "quotient", zaehler: "5.2", nenner: "5.3" });
  });

  it("variabel mit Cap: Referenzzins mindestens Floor + Marge, Teile gewichtet", () => {
    const m = blatt("k3", (k) => {
      k.sicherungen = [{ id: "s1", art: "CAP", satz: dezimal("1.5"), nominal: null, beginn: "2025-01-01", ende: "2027-12-31", bank: null, quelle: null }];
      k.zinsFloor = dezimal("0");
    });
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "2.4").wert!.w).toBe("0.0205");
    // Cap 1,5 % + Marge 1,4 % = 2,9 % auf 100 % der Restschuld
    expect(zeile(m, "2.10").wert!.w).toBe("0.029");
    expect(zeile(m, "2.10").wert!.formel).toEqual({ art: "summe", teile: ["2.9"] });
    // ohne Saldo: Restschuld unbekannt, keine Jahrestabelle, Kennzahlen ab 4
    expect(m.abschnitte.map((a) => a.nr)).toEqual(["1", "2", "3", "4"]);
    expect(m.hinweise.some((h) => h.luecke)).toBe(true);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(blatt("k1"), "Kredit"));
    expect(ergebnis.length).toBeGreaterThan(5);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.00005);
  });
});
