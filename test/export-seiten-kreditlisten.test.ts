import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { monatsende, monatsNummer } from "@/lib/datum";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportKreditspiegel, exportSicherheiten, exportTilgungsplaene, exportTilgungsplan, type PlanRate } from "@/lib/export/seiten/kreditlisten";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { BuchungDaten, KreditDaten, PlanZeileDaten } from "@/lib/kredit";
import { spiegelZeile, summiereSpiegel } from "@/lib/kreditspiegel";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;
const nachrechnen = async (m: ExportModell, mindestens = 3) => {
  const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
  expect(ergebnis.length).toBeGreaterThan(mindestens);
  for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
};

// ---------------------------------------------------------------------------
const NOV = monatsNummer("2026-11-30");
function planZeilen(von: string, bis: string): PlanZeileDaten[] {
  const z: PlanZeileDaten[] = [];
  let rest = dezimal(100000);
  for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) {
    rest = rest.minus(250);
    z.push({ faelligAm: monatsende(m), zins: dezimal(250), tilgung: dezimal(250), rate: dezimal(500), restschuld: rest });
  }
  return z;
}
const PLAN = planZeilen("2025-08-31", "2030-12-31");
const buchungen = (bis: string, abweichung = "0"): BuchungDaten[] =>
  PLAN.filter((z) => z.faelligAm <= bis).flatMap((z) => [
    { datum: z.faelligAm, art: "ZINS" as const, betrag: z.zins.plus(z.faelligAm === "2026-11-30" ? abweichung : 0), saldoNach: null },
    { datum: z.faelligAm, art: "TILGUNG" as const, betrag: z.tilgung, saldoNach: z.restschuld },
  ]);
const kredit = (id: string, teil: Partial<KreditDaten> = {}): KreditDaten => ({
  id,
  gesellschaftId: "G1",
  bezeichnung: `Darlehen ${id}`,
  zinsArt: "FEST",
  sollzins: dezimal(3),
  referenzzins: null,
  marge: null,
  ursprungsbetrag: dezimal(120000),
  auszahlungsdatum: "2025-07-15",
  zinsbindungBis: "2030-12-31",
  laufzeitBis: "2030-12-31",
  zahlweise: "MONATLICH",
  tilgungsart: "ANNUITAET",
  anfaenglicheTilgung: null,
  ratenbetrag: dezimal(500),
  haeuser: [],
  buchungen: buchungen("2026-11-30"),
  salden: [],
  tilgungsplaene: [{ version: 1, gueltigAb: "2025-07-15", zeilen: PLAN }],
  ...teil,
});
function spiegel() {
  const liste = [
    { kredit: "Darlehen A", gesellschaft: "Reuttner Wohnbau", k: kredit("A") },
    { kredit: "Darlehen B", gesellschaft: "Reuttner Wohnbau", k: kredit("B", { buchungen: buchungen("2026-11-30", "12.50") }) },
    { kredit: "Darlehen C", gesellschaft: "Lindenweg GbR", k: kredit("C", { buchungen: buchungen("2026-10-31") }) },
    { kredit: "Darlehen D", gesellschaft: "Lindenweg GbR", k: kredit("D", { tilgungsplaene: [] }) },
  ];
  return liste.map((x) => ({ kredit: x.kredit, gesellschaft: x.gesellschaft, bank: "Sparkasse", zinsbindungBis: x.k.zinsbindungBis, z: spiegelZeile(x.k, NOV, NOV - 1) }));
}

describe("Export Kreditspiegel", () => {
  it("je Gesellschaft Bank gegen Plan; Abweichungen als Formel; Gesamt = summiereSpiegel", () => {
    const zeilen = spiegel();
    const m = exportKreditspiegel({ monat: NOV, vergleich: NOV - 1, zeilen, filter: [] }, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    const s = summiereSpiegel(zeilen.map((x) => x.z));
    expect(zeile(m, "G").werte!.aktuell.w).toBe(s.aktuell.toString());
    expect(zeile(m, "G").werte!.abwZins.w).toBe(s.abweichungZins.toString());
    expect(zeile(m, "1.2").werte!.abwZins).toMatchObject({ w: "12.5", formel: { art: "differenz", von: "@bankZins", minus: ["@planZins"] } });
    expect(zeile(m, "2.1").werte!.bankZins).toEqual({ w: null });
    expect(zeile(m, "2.2").werte!.planZins).toEqual({ w: null });
    expect(zeile(m, "2.S").bezeichnung).toContain("(unvollständig)");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach", { timeout: 120000 }, () => nachrechnen(exportKreditspiegel({ monat: NOV, vergleich: NOV - 1, zeilen: spiegel(), filter: [] }, kopf, t, f), 10));
});

// ---------------------------------------------------------------------------
const rate = (z: PlanZeileDaten): PlanRate => ({ faelligAm: z.faelligAm, rate: z.rate, zins: z.zins, tilgung: z.tilgung, restschuld: z.restschuld });

describe("Export Tilgungspläne", () => {
  const uebersicht = () => ({
    plaene: [
      { kredit: "Darlehen A", gesellschaft: "Reuttner Wohnbau", bank: "Sparkasse", bezeichnung: null, version: 2, gueltigAb: "2025-07-15", von: "2025-08-31", bis: "2030-12-31", zeilen: PLAN.length, naechste: rate(PLAN[16]) },
      { kredit: "Darlehen B", gesellschaft: "Reuttner Wohnbau", bank: "KfW", bezeichnung: "Plan KfW", version: 1, gueltigAb: "2020-01-01", von: "2020-01-31", bis: "2025-12-31", zeilen: 72, naechste: null },
      { kredit: "Darlehen C", gesellschaft: "Lindenweg GbR", bank: null, bezeichnung: null, version: 1, gueltigAb: "2025-07-15", von: "2025-08-31", bis: "2030-12-31", zeilen: PLAN.length, naechste: rate(PLAN[16]) },
    ],
    ohne: ["Darlehen D (Lindenweg GbR)"],
    filter: [],
  });
  it("Übersicht: nächste Rate je Kredit, Summen; ohne weitere Rate „–“", () => {
    const m = exportTilgungsplaene(uebersicht(), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "G").werte!.rate.w).toBe("1000");
    expect(zeile(m, "1.2").werte!.rate.text).toBe("–");
    expect(m.hinweise[0]).toMatchObject({ luecke: true });
  });
  it("gewählter Plan: je Jahr Summen und Restschuld zum Jahresende, Diagramm", () => {
    const m = exportTilgungsplan({ kredit: "Darlehen A", gesellschaft: "Reuttner Wohnbau", version: 2, gueltigAb: "2025-07-15", zeilen: PLAN.map(rate) }, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.titel).slice(0, 2)).toEqual(["Jahr 2025", "Jahr 2026"]);
    expect(zeile(m, "2.S").werte!.zins.w).toBe("3000");
    expect(zeile(m, "2.S").werte!.restschuld).toMatchObject({ w: "95750", formel: { art: "ref", ref: "2.12@restschuld" } });
    expect(m.diagramme[0].reihen[0].werte.at(-1)).toBe(PLAN.at(-1)!.restschuld.toString());
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach", { timeout: 120000 }, async () => {
    await nachrechnen(exportTilgungsplaene(uebersicht(), kopf, t, f));
    await nachrechnen(exportTilgungsplan({ kredit: "Darlehen A", gesellschaft: "Reuttner Wohnbau", version: 2, gueltigAb: "2025-07-15", zeilen: PLAN.map(rate) }, kopf, t, f), 10);
  });
});

// ---------------------------------------------------------------------------
const sicherheiten = () => ({
  haeuser: [
    {
      name: "Hauptstraße 12",
      verkehrswert: { wert: dezimal(2000000), stichtag: "2026-01-01" },
      summe: dezimal(1500000),
      rechte: [
        { art: "Grundschuld", rang: "1", glaeubiger: "Sparkasse", betrag: dezimal(1000000), kredite: "Darlehen A", fundstelle: "Abt. III Nr. 1", quelle: "Grundbuchauszug", gesamtrecht: false },
        { art: "Grundschuld", rang: "2", glaeubiger: "KfW", betrag: dezimal(500000), kredite: "Darlehen B", fundstelle: null, quelle: "Grundbuchauszug", gesamtrecht: true },
      ],
    },
    { name: "Lindenweg 4", verkehrswert: null, summe: null, rechte: [{ art: "Grundschuld", rang: null, glaeubiger: "KfW", betrag: null, kredite: "Darlehen B", fundstelle: null, quelle: "Sonstige", gesamtrecht: false }] },
  ],
  verbuende: [
    { kredite: "Darlehen A", mitKredit: true, restschuld: dezimal(800000), grundpfandrechte: dezimal(1000000), frei: dezimal(200000), luecken: "" },
    { kredite: "Darlehen B, Darlehen C", mitKredit: true, restschuld: dezimal(650000), grundpfandrechte: dezimal(500000), frei: dezimal(-150000), luecken: "" },
    { kredite: "ohne Kredit", mitKredit: false, restschuld: null, grundpfandrechte: dezimal(100000), frei: null, luecken: "" },
  ],
  weitere: [{ art: "Bürgschaft", glaeubiger: "Sparkasse", sicherungsgeber: "C. R.", betrag: dezimal(250000), kredite: "Darlehen A", quelle: "Sicherungsvertrag" }],
  aktiv: 5,
  grundpfandGesamt: null,
  frei: dezimal(50000),
});

describe("Export Sicherheiten", () => {
  it("je Haus Summe und Belastung als Formel, freie Grundschuld je Verbund und gesamt", () => {
    const m = exportSicherheiten(sicherheiten(), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.B").wert).toMatchObject({ w: "0.75", formel: { art: "quotient", zaehler: "1.S@betrag", nenner: "1.V@betrag" } });
    expect(zeile(m, "2.S").werte!.betrag).toEqual({ w: null });
    expect(zeile(m, "3.G").werte!.frei).toMatchObject({ w: "50000", formel: { art: "summe", teile: ["3.1", "3.2"] } });
    expect(zeile(m, "5.2").wert!.w).toBeNull();
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach", { timeout: 120000 }, () => nachrechnen(exportSicherheiten(sicherheiten(), kopf, t, f)));
});
