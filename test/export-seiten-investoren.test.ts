import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportKapitalabrufe, exportInvestoren } from "@/lib/export/seiten/investoren";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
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

describe("Export Investoren", () => {
  const m = exportInvestoren(
    {
      zeilen: [
        { name: "Anna", art: "Person", beteiligungen: ["A GmbH", "B GmbH"], netto: dezimal("150000"), hauptkontakt: null, letzterKontakt: { datum: "2026-11-02", betreff: "Bericht" }, wiedervorlage: null },
        { name: "Bert", art: "Person", beteiligungen: [], netto: null, hauptkontakt: null, letzterKontakt: null, wiedervorlage: "2026-12-20" },
        { name: "Stiftung X", art: "Stiftung", beteiligungen: ["A GmbH"], netto: dezimal("-5000"), hauptkontakt: "Frau Y", letzterKontakt: null, wiedervorlage: null },
      ],
      empfaenger: 2,
      wiedervorlagen: 0,
      ohneInvestor: 1,
      filter: [],
    },
    kopf,
    t,
    f,
  );
  it("Netto-Einlagen je Art und gesamt, ohne Beteiligung als „–“", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.netto.w).toBe("150000");
    expect(zeile(m, "1.S").werte!.anzahl.w).toBe("2");
    expect(zeile(m, "G").werte!.netto.w).toBe("145000");
    expect(zeile(m, "1.2").werte!.netto.text).toBe("–");
    expect(m.abschnitte.at(-1)!.zeilen[1].wert!.formel).toEqual({ art: "ref", ref: "G@anzahl" });
    expect(m.hinweise[0].luecke).toBe(true);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});

describe("Export Kapitalabrufe", () => {
  const abruf = (bezeichnung: string, gesellschaft: string, betrag: string, eingegangen: string, offen: string, ueberfaellig = 0) => ({
    bezeichnung,
    gesellschaft,
    abrufAm: "2026-10-01",
    faelligAm: "2026-11-01",
    betrag: dezimal(betrag),
    eingegangen: dezimal(eingegangen),
    offen: dezimal(offen),
    status: "teilweise",
    ueberfaellig,
  });
  const m = exportKapitalabrufe([abruf("Abruf 1", "A GmbH", "100000", "60000", "40000", 2), abruf("Abruf 2", "A GmbH", "50000", "50000", "0"), abruf("Abruf 1", "B GmbH", "20000", "25000", "0")], kopf, t, f);
  it("Eingangsquote als Formel je Zeile, je Gesellschaft und gesamt", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.1").werte!.quote.w).toBe("0.6");
    expect(zeile(m, "1.S").werte!.offen.w).toBe("40000");
    expect(zeile(m, "G").werte!.eingegangen.w).toBe("135000");
    expect(Number(zeile(m, "G").werte!.quote.w)).toBeCloseTo(135000 / 170000, 10);
    expect(m.abschnitte.at(-1)!.zeilen[3].wert!.w).toBe("2");
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});
