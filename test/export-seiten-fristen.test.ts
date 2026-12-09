import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportFristen, exportVersicherungen, type HausVersicherungExport, type PoliceExportZeile } from "@/lib/export/seiten/fristen";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { FRIST_ARTEN, type Frist, type FristArt } from "@/lib/fristen";
import { dezimal } from "@/lib/geld";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;
const nachrechnen = async (m: ExportModell, mindestens = 1) => {
  const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
  expect(ergebnis.length).toBeGreaterThan(mindestens);
  for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
};

describe("Export Fristen", () => {
  const frist = (art: FristArt, datum: string, titel: string): Frist => ({ art, datum, titel, unter: "Test GmbH", href: "/x", gesellschaftId: "g", grundlage: "Vertrag" });
  const anzahl = Object.fromEntries(FRIST_ARTEN.map((a) => [a, 0])) as Record<FristArt, number>;
  anzahl.zinsbindung = 2;
  anzahl.mietende = 1;
  const m = exportFristen(
    {
      stichtag: "2026-12-01",
      zeitraum: "6 Monate",
      filter: [],
      faellig: [frist("mieterhoehung", "2026-11-01", "WE 1")],
      monate: [
        ["2026-12", [frist("zinsbindung", "2026-12-31", "Darlehen A")]],
        ["2027-02", [frist("zinsbindung", "2027-02-28", "Darlehen B"), frist("mietende", "2027-02-28", "WE 2")]],
      ],
      anzahl,
      rueckstaende: [
        { mieter: "Meier", einheit: "WE 3", haus: "Haus A", stand: "2026-11-30", betrag: dezimal("2400.5"), monatsmieten: "3,0" },
        { mieter: "Kurz", einheit: "WE 4", haus: "Haus A", stand: "2026-11-30", betrag: dezimal("1800"), monatsmieten: "2,2" },
      ],
      luecken: [{ art: "versicherung", titel: "Gebäude", unter: "Haus A", href: "/v", grund: "Ablauf fehlt" }],
      monatsName: (x) => x,
    },
    kopf,
    t,
    f,
  );

  it("Abschnitte fällig, je Monat, Rückstände mit Summe, Lücken und Anzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.titel)).toEqual([
      expect.stringContaining(t.export.seiten.fristenExport.faellig),
      "2026-12 (1)",
      "2027-02 (2)",
      t.export.seiten.fristenExport.rueckstand,
      t.export.seiten.fristenExport.luecken,
      t.export.seiten.fristenExport.kennzahlen,
    ]);
    expect(zeile(m, "4.S").werte!.betrag.w).toBe("4200.5");
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k.find((z) => z.bezeichnung.startsWith(t.fristen.arten.zinsbindung))!.wert!.w).toBe("2");
    expect(k.find((z) => z.bezeichnung === t.export.seiten.fristenExport.kRueckstand)!.wert!.formel).toEqual({ art: "ref", ref: "4.S@betrag" });
    expect(m.hinweise[0].luecke).toBe(true);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});

describe("Export Versicherungen", () => {
  const police = (gesellschaft: string, praemie: string | null, teil: Partial<PoliceExportZeile> = {}): PoliceExportZeile => ({
    gesellschaft,
    haus: "Haus A",
    art: "Gebäude",
    policennummer: null,
    versicherer: "Allianz",
    summe: dezimal("2000000"),
    praemie: praemie === null ? null : dezimal(praemie),
    aktiv: true,
    aktivUnbekannt: false,
    ablauf: "2027-01-01",
    ablaufText: null,
    kuendigung: { datum: "2026-10-01" },
    status: "aktiv",
    sicherungsschein: "–",
    quelle: null,
    bald: false,
    ohneNachfolger: false,
    ohneSchein: false,
    ...teil,
  });
  const haus = (name: string, teil: Partial<HausVersicherungExport> = {}): HausVersicherungExport => ({
    haus: name,
    gesellschaft: "G1",
    deckung: "✓ Gebäude",
    luecke: false,
    summe: dezimal("2000000"),
    vergleich: dezimal("2500000"),
    vergleichHerleitung: "Wiederaufbauwert",
    praemie: { summe: dezimal("1800"), bekannt: 1, gesamt: 1 },
    flaeche: dezimal("900"),
    ...teil,
  });
  const m = exportVersicherungen(
    {
      filter: [],
      policen: [police("G1", "1800"), police("G1", "500", { aktiv: false, status: "abgelaufen", ohneNachfolger: true }), police("G2", "300.25", { haus: null }), police("G2", null)],
      haeuser: [haus("Haus A"), haus("Haus B", { summe: null, praemie: { summe: dezimal("200"), bekannt: 1, gesamt: 2 }, luecke: true })],
    },
    kopf,
    t,
    f,
  );

  it("Prämie nur der aktiven Policen per SUMMEWENNS, Quote und Prämie je m² als Formel", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.praemie.w).toBe("1800");
    expect(zeile(m, "1.S").werte!.praemie.formel?.art).toBe("summeWenn");
    expect(zeile(m, "2.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "G").werte!.praemie.w).toBe("2100.25");
    expect(zeile(m, "4.1").werte!.quote.w).toBe("0.8");
    expect(zeile(m, "4.1").werte!.jeQm.w).toBe("2");
    expect(zeile(m, "4.2").werte!.quote.w).toBeNull();
    expect(zeile(m, "4.2").werte!.jeQm.w).toBeNull();
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[0].wert!.w).toBe("3");
    expect(k[1].wert!.formel).toEqual({ art: "ref", ref: "G@praemie" });
    expect(k[3].wert!.w).toBe("1");
    expect(k[4].wert!.w).toBe("1");
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});
