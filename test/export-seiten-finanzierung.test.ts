import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { gruppenReserve, hausReserve } from "@/lib/beleihung";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportBeleihungsreserve, exportSondertilgungen, exportZinsanpassungen } from "@/lib/export/seiten/finanzierung";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";
import { laufendesJahr, sondertilgung, type SondertilgungEingabe } from "@/lib/sondertilgung";
import { zinsanpassungPrognose } from "@/lib/zinsanpassung";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const STICHTAG = "2026-11-28";
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: STICHTAG, standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;
const nachrechnen = async (m: ExportModell) => {
  const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
  expect(ergebnis.length).toBeGreaterThan(3);
  for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.00005);
};

// ---------------------------------------------------------------------------
const st = (datum: string, betrag: string) => ({ datum, art: "SONDERTILGUNG" as const, betrag: dezimal(betrag) });
const eingabe = (o: Partial<SondertilgungEingabe> = {}): SondertilgungEingabe => ({
  recht: "PROZENT",
  wert: dezimal(5),
  jahr: "KALENDERJAHR",
  uebertragbar: false,
  bis: null,
  ursprungsbetrag: dezimal(1000000),
  auszahlungsdatum: "2024-03-15",
  zinsbindungBis: "2034-03-31",
  laufzeitBis: null,
  buchungen: [],
  ...o,
});
function sondertilgungen() {
  const z = (kredit: string, gesellschaft: string, e: SondertilgungEingabe) => {
    const erg = sondertilgung(e, STICHTAG);
    return { kredit, gesellschaft, bank: "Sparkasse", regel: "5 % je Kalenderjahr", erg, jahr: laufendesJahr(erg) };
  };
  return [
    z("Darlehen A", "Reuttner Wohnbau", eingabe({ buchungen: [st("2026-03-01", "20000")] })),
    z("Darlehen B", "Reuttner Wohnbau", eingabe({ uebertragbar: true, wert: dezimal(2), buchungen: [st("2026-05-01", "30000")] })),
    z("Darlehen C", "Reuttner Wohnbau", eingabe({ recht: "UNBEKANNT", wert: null })),
    z("Darlehen D", "Lindenweg GbR", eingabe({ recht: "KEINES", wert: null })),
  ];
}

describe("Export Sondertilgungen", () => {
  it("je Gesellschaft, offen = max(0; Recht + Übertrag − genutzt), Summen wie die Kacheln", () => {
    const zeilen = sondertilgungen();
    const m = exportSondertilgungen(zeilen, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    const laufend = zeilen.filter((z) => z.jahr);
    expect(zeile(m, "G").werte!.offen.w).toBe(laufend.reduce((s, z) => s.plus(z.jahr!.offen), dezimal(0)).toString());
    expect(zeile(m, "1.2").werte!.offen.w).toBe(zeilen[1].jahr!.offen.toString());
    expect(zeilen[1].jahr!.uebertrag.greaterThan(0)).toBe(true);
    expect(zeile(m, "1.3").werte!.offen).toEqual({ w: null });
    expect(zeile(m, "1.S").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "2.S").werte!.offen.text).toBe("–");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach", { timeout: 120000 }, () => nachrechnen(exportSondertilgungen(sondertilgungen(), kopf, t, f)));
});

// ---------------------------------------------------------------------------
const REF: ReferenzWert[] = [
  { referenz: "3M-EURIBOR", stichtag: "2026-08-01", satz: dezimal("2.10") },
  { referenz: "3M-EURIBOR", stichtag: "2026-09-01", satz: dezimal("2.00") },
  { referenz: "3M-EURIBOR", stichtag: "2026-11-01", satz: dezimal("2.40") },
];
const variabel = (teil: Partial<KreditDaten> = {}): KreditDaten => ({
  id: "V1",
  gesellschaftId: "G1",
  bezeichnung: "Variables Darlehen",
  zinsArt: "VARIABEL",
  sollzins: null,
  referenzzins: "3M-EURIBOR",
  marge: dezimal("1.80"),
  zinsFloor: dezimal(0),
  zinsanpassungMonate: 3,
  zinsanpassungAb: "2020-03-01",
  ursprungsbetrag: dezimal(1_200_000),
  auszahlungsdatum: "2020-02-15",
  zinsbindungBis: null,
  laufzeitBis: "2030-01-31",
  zahlweise: "MONATLICH",
  tilgungsart: "RATENTILGUNG",
  anfaenglicheTilgung: dezimal(1),
  ratenbetrag: dezimal(1000),
  haeuser: [],
  buchungen: [],
  salden: [{ stichtag: "2026-10-31", art: "DARLEHEN", betrag: dezimal(1_000_000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
  tilgungsplaene: [],
  ...teil,
});
const zinsZeilen = () =>
  [variabel(), variabel({ id: "V2", bezeichnung: "Quartalsdarlehen", zahlweise: "QUARTALSWEISE", marge: dezimal("1.25") }), variabel({ id: "V3", bezeichnung: "Ohne Saldo", salden: [] })].map((k) => ({
    kredit: k.bezeichnung,
    gesellschaft: "Reuttner Wohnbau",
    bank: "KfW",
    p: zinsanpassungPrognose(k, REF, "2026-12-01"),
  }));

describe("Export Zinsanpassungen", () => {
  it("Δ Zins × Raten = Zinslast je Jahr wie die App; Lücken ohne Formel", () => {
    const zeilen = zinsZeilen();
    const m = exportZinsanpassungen(zeilen, { stichtag: "2026-12-01", grenze: "2027-03-01", filter: [] }, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.1").werte!.jahr.w).toBe(zeilen[0].p.veraenderungZinsJahr!.toString());
    expect(zeile(m, "1.3").werte!.jahr).toEqual({ w: null });
    expect(zeile(m, "1.G").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "2.4").wert!.w).toBe(zeilen[0].p.veraenderungZinsJahr!.plus(zeilen[1].p.veraenderungZinsJahr!).toString());
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach", { timeout: 120000 }, () => nachrechnen(exportZinsanpassungen(zinsZeilen(), { stichtag: "2026-12-01", grenze: "2027-03-01", filter: [] }, kopf, t, f)));
});

// ---------------------------------------------------------------------------
const haus = (id: string, gesellschaftId: string, vw: string | null): HausDaten => ({ id, gesellschaftId, kaufpreis: null, verkehrswerte: vw ? [{ stichtag: "2026-01-01", wert: dezimal(vw) }] : [], einheiten: [] }) as unknown as HausDaten;
const kredit = (id: string, haeuser: Array<[string, number]>, saldo: string | null): KreditDaten =>
  ({
    id,
    gesellschaftId: "g1",
    auszahlungsdatum: "2020-01-01",
    haeuser: haeuser.map(([hausId, a]) => ({ hausId, anteilProzent: dezimal(a) })),
    buchungen: [],
    salden: saldo ? [{ art: "DARLEHEN", status: "BELEGT", stichtag: "2026-06-30", betrag: dezimal(saldo), quelle: "KONTOAUSZUG" }] : [],
  }) as unknown as KreditDaten;
function beleihung() {
  const kredite = [kredit("k1", [["h1", 100]], "400000"), kredit("k2", [["h2", 50], ["h3", 50]], "1500000"), kredit("k3", [["h4", 100]], null)];
  const haeuser = [haus("h1", "g1", "1000000"), haus("h2", "g1", "1100000"), haus("h3", "g2", "2000000"), haus("h4", "g2", "900000"), haus("h5", "g2", null)];
  const ziel = dezimal(60);
  const r = haeuser.map((h) => hausReserve(h, kredite, ziel, STICHTAG));
  return {
    ziel,
    reserven: r,
    gruppen: [
      { name: "Reuttner Wohnbau", haeuser: r.filter((x) => x.gesellschaftId === "g1").map((x) => ({ name: x.hausId, r: x, kredite: "" })) },
      { name: "Lindenweg GbR", haeuser: r.filter((x) => x.gesellschaftId === "g2").map((x) => ({ name: x.hausId, r: x, kredite: "" })) },
    ],
  };
}

describe("Export Beleihungsreserve", () => {
  it("Summen nur vollständiger Häuser (SUMMEWENNS), Reserve und LTV je Gruppe wie gruppenReserve", () => {
    const g = beleihung();
    const m = exportBeleihungsreserve(g, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    const p = gruppenReserve(g.reserven, g.ziel);
    expect(zeile(m, "G").werte!.reserve.w).toBe(p.reserve!.toString());
    expect(zeile(m, "G").werte!.positiv.w).toBe(p.reservePositiv!.toString());
    expect(zeile(m, "2.S").werte!.verkehrswert.formel).toMatchObject({ art: "summeWenn", kriterien: [{ spalte: "vollstaendig", gleich: "ja" }] });
    expect(zeile(m, "2.S").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "2.3").werte!.reserve).toEqual({ w: null });
    expect(zeile(m, "1.2").werte!.positiv.w).toBe("0");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet nach (SUMIFS, MAX)", { timeout: 120000 }, () => nachrechnen(exportBeleihungsreserve(beleihung(), kopf, t, f)));
});
