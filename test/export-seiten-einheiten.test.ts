import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportEinheiten, type EinheitExportZeile } from "@/lib/export/seiten/einheiten";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

const e = (einheit: string, haus: string, nutzung: string, inFlaeche: boolean, fl: string, soll: string | null, erwartet: string | null = null): EinheitExportZeile => ({
  einheit,
  haus,
  nutzung,
  inFlaeche,
  lage: null,
  flaeche: dezimal(fl),
  leer: soll === null,
  mieter: soll === null ? "" : "Mieter",
  soll: dezimal(soll ?? "0"),
  erwartet: erwartet === null ? null : dezimal(erwartet),
});
const zeilen = [e("W1", "Haus 1", "Wohnen", true, "80.5", "800"), e("W2", "Haus 1", "Wohnen", true, "60", null, "600"), e("S1", "Haus 1", "Stellplatz", false, "12.5", "50"), e("G1", "Haus 2", "Gewerbe", true, "200", null)];
const x = (einheiten: number, leere: number, fl: string, leerFl: string, soll: string) => ({ einheiten, leereEinheiten: leere, flaeche: dezimal(fl), leerFlaeche: dezimal(leerFl), sollMonat: dezimal(soll), istMonat: dezimal(soll), erwartetLeerMonat: dezimal(0) });
const m = exportEinheiten(
  {
    name: "Einheiten",
    zeilen,
    artGewaehlt: false,
    jeArt: [
      { name: "Wohnen", inFlaeche: true, x: x(2, 1, "140.5", "60", "800") },
      { name: "Gewerbe", inFlaeche: true, x: x(1, 1, "200", "200", "0") },
      { name: "Stellplatz", inFlaeche: false, x: x(1, 0, "0", "0", "50") },
    ],
    stichtag: "2026-12-01",
    filter: [],
  },
  kopf,
  t,
  f,
);

describe("Export Einheiten", () => {
  it("Fläche nur Wohnen + Gewerbe, Soll und erwartete Miete getrennt, Lücken unvollständig", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.flaeche.w).toBe("140.5");
    expect(zeile(m, "1.S").werte!.sollMonat.w).toBe("850");
    expect(zeile(m, "1.S").werte!.erwartetJahr.w).toBe("7200");
    expect(zeile(m, "2.S").werte!.erwartetMonat.w).toBeNull();
    expect(zeile(m, "G").werte!.flaeche.w).toBe("340.5");
    expect(zeile(m, "G").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "4.1").werte!.quote.w).toBe(dezimal(60).dividedBy("140.5").toString());
    expect(zeile(m, "4.3").werte!.quote.w).toBe("0");
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[0].wert!.w).toBe("340.5");
    expect(k[3].wert!.w).toBe("850");
    expect(k[5].bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(m.diagramme![0].x).toEqual(["Wohnen", "Gewerbe"]);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(3);
    for (const z of ergebnis) expect(Math.abs(Number(z.neu) - z.app), `${z.zelle}`).toBeLessThanOrEqual(Math.abs(z.app) >= 100 ? 0.5 : 0.005);
  });
});
