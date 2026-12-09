import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { beteiligte, type Beteiligung } from "@/lib/beteiligte";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportBeteiligte } from "@/lib/export/seiten/beteiligte";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { exportRenditen, type RenditeExportZeile } from "@/lib/export/seiten/renditen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { Bewegung } from "@/lib/kapitalkonto";
import { rendite, renditeInklNav } from "@/lib/rendite";
import type { GesellschafterAnteil } from "@/lib/waterfall";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;
const nachrechnen = async (m: ExportModell) => {
  const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
  expect(ergebnis.length).toBeGreaterThan(3);
  for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
};

const stichtag = "2026-12-01";
const b = (art: Bewegung["art"], datum: string, betrag: string): Bewegung => ({ art, datum, betrag: dezimal(betrag) });
const z = (name: string, bew: Bewegung[], nav: string | null): RenditeExportZeile => {
  const r = rendite(bew, stichtag);
  return { name, r, nav: nav === null ? null : renditeInklNav(bew, stichtag, dezimal(nav)), fehlen: nav === null ? 1 : 0, gruende: nav === null ? "NAV unbekannt" : "", coc: null };
};
const a1 = [b("EINLAGE", "2020-01-01", "100000"), b("AUSSCHUETTUNG", "2023-12-31", "8000")];
const a2 = [b("EINLAGE", "2021-01-01", "50000"), b("RUECKZAHLUNG", "2025-06-30", "10000")];
const c1 = [b("EINLAGE", "2022-01-01", "200000")];

describe("Export Renditen", () => {
  const m = exportRenditen(
    {
      gesellschaften: [
        { gesamt: z("A GmbH", [...a1, ...a2], "180000"), kinder: [z("Anna", a1, "120000"), z("Ben", a2, "60000")], vollstaendig: true },
        { gesamt: z("C GmbH", c1, null), kinder: [z("Clara", c1, null)], vollstaendig: true },
      ],
      investoren: [z("Anna", a1, "120000"), z("Ben", a2, "60000"), z("Clara", c1, null)],
      portfolio: { ...z("Portfolio", [...a1, ...a2, ...c1], null), nav: renditeInklNav([...a1, ...a2], stichtag, dezimal("180000")), fehlen: 1 },
      vorjahr: 2025,
      suche: "",
    },
    kopf,
    t,
    f,
  );
  it("Multiple als Formel, inkl. NAV nur bei vollständigem NAV, Portfolio aus den Gesellschaften", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.einlagen.formel).toBeDefined();
    expect(zeile(m, "1.S").werte!.multiple.w).toBe(dezimal(18000).dividedBy(150000).toString());
    expect(zeile(m, "1.S").werte!.multipleNav.formel).toBeDefined();
    expect(zeile(m, "2.S").werte!.multipleNav.w).toBeNull();
    expect(zeile(m, "P").werte!.einlagen.w).toBe("350000");
    expect(zeile(m, "P").werte!.multipleNav.formel).toBeUndefined();
    expect(zeile(m, "P").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[4].wert!.w).toBe("350000");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => nachrechnen(m));
});

describe("Export Beteiligte", () => {
  const konto = (e: string, r: string, a: string) => ({ einlagen: dezimal(e), rueckzahlungen: dezimal(r), ausschuettungen: dezimal(a), nettoEinlagen: dezimal(e).minus(r), saldo: dezimal(e).minus(r).minus(a), ohneDatum: 0, anzahl: 2 });
  const exit = (w: string | null) => (w === null ? null : ({ summe: dezimal(w), gesamt: dezimal(w), multiple: null } as unknown as GesellschafterAnteil));
  const bt = (id: string, inv: string, ges: string, e: string, ex: string | null): Beteiligung => ({
    gesellschafterId: id,
    name: inv,
    investor: { id: inv, name: inv, art: "PERSON" },
    gesellschaft: { id: ges, name: ges },
    beteiligungProzent: dezimal("25"),
    konto: konto(e, "1000", "2000"),
    exit: exit(ex),
    luecken: [],
  });
  const liste = beteiligte([bt("1", "Anna", "A GmbH", "100000", "150000"), bt("2", "Anna", "B GmbH", "50000", null), bt("3", "Ben", "A GmbH", "40000", "60000")]);
  const m = exportBeteiligte({ art: "Personen", liste, luecken: () => [], hinweise: [] }, kopf, t, f);
  it("Summen wie die Kacheln, Multiple als Formel nur bei vollständigem Exit", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.1").werte!.multiple.w).toBeNull();
    expect(zeile(m, "1.1").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "1.2").werte!.multiple.w).toBe(dezimal(63000).dividedBy(40000).toString());
    expect(zeile(m, "1.S").werte!.einlagen.w).toBe("190000");
    expect(zeile(m, "1.S").werte!.exit.w).toBe("210000");
    expect(zeile(m, "1.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "2.S").werte!.einlagen.w).toBe("190000");
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[3].wert!.w).toBe("210000");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => nachrechnen(m));
});

describe("Export Ausschüttungen", async () => {
  const { exportAusschuettungen } = await import("@/lib/export/seiten/ausschuettungen");
  const m = exportAusschuettungen(
    {
      zeilen: [
        { monat: "2027-03-01", gesellschaft: "A GmbH", bezeichnung: "Ausschüttung", betrag: dezimal("50000"), tiefster: { bestand: dezimal("80000"), monat: "2027-06-01" }, untergrenze: dezimal("20000"), hoechstens: dezimal("110000"), liquiditaet: "reicht", sperren: "keine", covenants: "keine", ergebnis: "möglich", ergebnisArt: "moeglich", verteilung: [{ name: "Anna", beteiligung: dezimal("60") }, { name: "Ben", beteiligung: null }], verteilungHinweis: "unvollständig" },
        { monat: "2027-03-01", gesellschaft: "B GmbH", bezeichnung: "Ausschüttung", betrag: dezimal("30000"), tiefster: { bestand: dezimal("-5000"), monat: "2027-04-01" }, untergrenze: dezimal("0"), hoechstens: dezimal("25000"), liquiditaet: "Engpass", sperren: "keine", covenants: "keine", ergebnis: "blockiert", ergebnisArt: "blockiert", verteilung: [], verteilungHinweis: null },
        { monat: "2027-06-01", gesellschaft: "B GmbH", bezeichnung: "Ausschüttung", betrag: dezimal("10000"), tiefster: { bestand: dezimal("-40000"), monat: "2027-07-01" }, untergrenze: dezimal("0"), hoechstens: dezimal("-30000"), liquiditaet: "Engpass", sperren: "keine", covenants: "keine", ergebnis: "blockiert", ergebnisArt: "blockiert", verteilung: [], verteilungHinweis: null },
      ],
      spielraum: [{ gesellschaft: "A GmbH", ab: "2027-01-01", mindest: dezimal("20000"), untergrenze: dezimal("20000"), tiefster: { bestand: dezimal("80000"), monat: "2027-06-01" }, spielraum: dezimal("60000"), bedingungen: "keine", gesperrt: false }],
      stand: "Stand",
    },
    kopf,
    t,
    f,
  );
  it("höchstens als Formel wie die Seite (nicht unter 0), Verteilung und Spielraum als Formel", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.1").werte!.hoechstens.w).toBe("110000");
    expect(zeile(m, "2.1").werte!.hoechstens.w).toBe("0");
    expect(zeile(m, "G").werte!.betrag.w).toBe("90000");
    expect(zeile(m, "4.1").werte!.anteil.w).toBe("30000");
    expect(zeile(m, "4.2").werte!.anteil.w).toBeNull();
    expect(zeile(m, "5.1").werte!.spielraum.w).toBe("60000");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => nachrechnen(m));
});

describe("Export Quartalszahlungen", async () => {
  const { exportQuartalszahlungen } = await import("@/lib/export/seiten/quartalszahlungen");
  const { summiereQuartal } = await import("@/lib/quartalszahlungen");
  type QK = import("@/lib/quartalszahlungen").QuartalKredit;
  const qk = (kreditId: string, quartal: number, zins: string | null, tilgung: string | null, sonder = "0"): QK => ({
    kreditId,
    quartal,
    art: "ist",
    zins: zins === null ? null : dezimal(zins),
    tilgung: tilgung === null ? null : dezimal(tilgung),
    summe: zins === null || tilgung === null ? null : dezimal(zins).plus(tilgung),
    sondertilgung: dezimal(sonder),
    schlusszahlung: dezimal(0),
    monate: [],
    fehlendeIst: zins === null ? ["2026-03-31"] : [],
    fehlendePlan: [],
    planLuecke: null,
    unvollstaendig: zins === null,
  });
  const q1 = [qk("k1", 8104, "1000.5", "2000"), qk("k2", 8104, null, null, "5000")];
  const q2 = [qk("k1", 8105, "990", "2010"), qk("k2", 8105, "300", "700")];
  const quartal = (name: string, zeilen: QK[]) => ({ name, ende: "2026-03-31", summe: summiereQuartal(zeilen[0].quartal, zeilen), kredite: zeilen.map((z) => ({ kredit: z.kreditId, gesellschaft: "A GmbH", bank: null, z })) });
  const m = exportQuartalszahlungen({ quartale: [quartal("Q1 2026", q1), quartal("Q2 2026", q2)], kacheln: [{ titel: "Laufend", quartal: "Q2 2026" }], mitLuecken: 1, filter: [] }, kopf, t, f);
  it("Summe je Quartal wie summiereQuartal, Lücken unvollständig, Kennzahl als Verweis", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.summe.w).toBe("3000.5");
    expect(zeile(m, "1.S").werte!.sondertilgung.w).toBe("5000");
    expect(zeile(m, "1.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "2.S").werte!.summe.w).toBe("4000");
    expect(zeile(m, "2.S").werte!.sondertilgung.text).toBe("–");
    expect(m.abschnitte.at(-1)!.zeilen[0].wert!.w).toBe("4000");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => nachrechnen(m));
});
