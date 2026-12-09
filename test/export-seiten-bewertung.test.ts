import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { bewerteHaus, portfolioJahre, portfolioStand, type BewertungsHaus } from "@/lib/bewertung";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportBewertung, exportRefinanzierung, type RefinanzierungFallExport } from "@/lib/export/seiten/bewertung";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

const gut = (id: string, hausId: string, stichtag: string, vw: string, boden: string | null) => ({ id, hausId, stichtag, verkehrswert: dezimal(vw), bodenwert: boden === null ? null : dezimal(boden), gebaeudewert: null, gutachter: "Gutachter A" });
const haeuser: Array<BewertungsHaus & { name: string; gesellschaft: string }> = [
  { hausId: "h1", name: "Haus 1", gesellschaft: "A GmbH", kaufdatum: "2020-01-01", gutachten: [gut("g1", "h1", "2024-06-30", "1000000", "300000"), gut("g2", "h1", "2025-06-30", "1100000", "320000")], marktwerte: [] },
  { hausId: "h2", name: "Haus 2", gesellschaft: "A GmbH", kaufdatum: "2021-01-01", gutachten: [gut("g3", "h2", "2025-03-31", "800000", null)], marktwerte: [{ id: "m1", hausId: "h2", stichtag: "2026-01-31", wert: dezimal("850000"), quelle: "Bank" }] },
  { hausId: "h3", name: "Haus 3", gesellschaft: "B GmbH", kaufdatum: "2022-01-01", gutachten: [], marktwerte: [] },
];
const stichtag = "2026-12-01";
const jahre = portfolioJahre(haeuser, stichtag);
const m = exportBewertung(
  {
    haeuser: haeuser.map((h) => ({ haus: h.name, gesellschaft: h.gesellschaft, b: bewerteHaus(h.gutachten, h.marktwerte) })),
    stand: portfolioStand(haeuser, stichtag),
    jahre,
    portfolios: [],
    letztesJahr: jahre.filter((j) => j.jahr < 2026 && j.vorjahr?.wert).at(-1) ?? null,
  },
  kopf,
  t,
  f,
);

describe("Export Bewertung", () => {
  it("Häuser je Gesellschaft mit Veränderung als Formel, Lücken unvollständig, Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.1").werte!.veraenderung.w).toBe("100000");
    expect(zeile(m, "1.1").werte!.veraenderungProzent.w).toBe("0.1");
    expect(zeile(m, "1.2").werte!.aktuell.w).toBe("850000");
    expect(zeile(m, "1.S").werte!.boden.w).toBe("320000");
    expect(zeile(m, "1.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "G").werte!.aktuell.w).toBe("1950000");
    expect(zeile(m, "G").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[0].wert!.w).toBe("1950000");
    expect(m.diagramme).toHaveLength(1);
    expect(m.hinweise[0].luecke).toBe(true);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(3);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Refinanzierung", () => {
  const fall = (kredit: string, phase: string, rest: string | null, teil: Partial<RefinanzierungFallExport> = {}): RefinanzierungFallExport => ({
    kredit,
    unter: "A GmbH · Bank",
    phase,
    ereignis: "Zinsbindung endet",
    datum: "2027-06-30",
    monate: 7,
    restschuld: rest === null ? null : dezimal(rest),
    nichtAusgezahlt: false,
    saldoVom: rest ? "2026-10-31" : null,
    quelle: rest ? "Kontoauszug" : null,
    zinssatz: dezimal("3.25"),
    unterlagenOffen: 2,
    faellig24: phase !== "überschritten",
    dringend: phase === "dringend",
    ueber: phase === "überschritten",
    ...teil,
  });
  const r = exportRefinanzierung(
    {
      unterlagen: true,
      wand: [
        { jahr: "ueberfaellig", name: "überschritten", anzahl: 1, zinsbindung: 1, kreditende: 0, restschuld: dezimal("500000"), ohneBeleg: 0 },
        { jahr: "2027", name: "2027", anzahl: 2, zinsbindung: 1, kreditende: 1, restschuld: dezimal("1200000"), ohneBeleg: 1 },
        { jahr: "2028", name: "2028", anzahl: 0, zinsbindung: 0, kreditende: 0, restschuld: dezimal("0"), ohneBeleg: 0 },
      ],
      faelle: [fall("D1", "überschritten", "500000"), fall("D2", "dringend", "1200000"), fall("D3", "dringend", null)],
    },
    kopf,
    t,
    f,
  );
  it("Maturity Wall mit Summe, Fälle je Phase, Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(r)).toEqual([]);
    expect(zeile(r, "1.S").werte!.restschuld.w).toBe("1700000");
    expect(zeile(r, "1.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(r, "3.S").werte!.restschuld.w).toBe("1200000");
    const k = r.abschnitte.at(-1)!.zeilen;
    expect(k[0].wert!.w).toBe("2");
    expect(k[1].wert!.w).toBe("1200000");
    expect(k[3].wert!.w).toBe("1");
    expect(r.diagramme[0].x).toEqual(["2027", "2028"]);
    expect(r.hinweise[0].luecke).toBe(true);
  });
});
