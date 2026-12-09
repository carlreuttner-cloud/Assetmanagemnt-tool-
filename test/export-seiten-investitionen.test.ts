import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportInstandhaltung } from "@/lib/export/seiten/instandhaltung";
import { exportInvestitionen, type MassnahmeExportZeile } from "@/lib/export/seiten/investitionen";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { summiereMassnahmen, werteMassnahmeAus, type MassnahmeDaten } from "@/lib/massnahme";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-12-01", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;
const toleranz = async (m: ExportModell) => {
  const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
  expect(ergebnis.length).toBeGreaterThan(3);
  for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
};

const mass = (bez: string, haus: string, m: Partial<MassnahmeDaten>): MassnahmeExportZeile => {
  const d: MassnahmeDaten = { status: "GEPLANT", budget: null, mehrmieteMonat: null, kosten: [], ...m };
  return { bezeichnung: bez, haus, unter: "Dach", status: d.status, m: d, a: werteMassnahmeAus(d), budgetQuelle: null };
};
const massnahmen = [
  mass("Dach", "Haus 1", { status: "ABGESCHLOSSEN", budget: dezimal("50000"), mehrmieteMonat: dezimal("250"), kosten: [dezimal("30000"), dezimal("25000.50")] }),
  mass("Fenster", "Haus 1", { budget: dezimal("20000"), mehrmieteMonat: dezimal("100") }),
  mass("Heizung", "Haus 2", { status: "LAUFEND", kosten: [dezimal("12000")] }),
];
const summe = summiereMassnahmen(massnahmen);
const inv = exportInvestitionen(
  { massnahmen, frei: [{ datum: "2026-05-01", haus: "Haus 2", einheit: null, kategorie: null, beschreibung: "Gutachten", betrag: dezimal("1234.56") }], summe, filter: [] },
  kopf,
  t,
  f,
);

describe("Export Investitionen", () => {
  it("Maßnahmen je Haus mit Formeln, Lücken unvollständig, Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(inv)).toEqual([]);
    expect(zeile(inv, "1.1").werte!.abweichung.w).toBe("5000.5");
    expect(zeile(inv, "1.1").werte!.mehrmieteJahr.w).toBe("3000");
    expect(zeile(inv, "1.2").werte!.ist.text).toBe("–");
    expect(zeile(inv, "2.1").werte!.budget.w).toBeNull();
    expect(zeile(inv, "2.S").werte!.budget.w).toBeNull();
    expect(zeile(inv, "G").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(inv, "G").werte!.budget.w).toBe("70000");
    const k = inv.abschnitte.at(-1)!.zeilen;
    expect(k[0].wert!.w).toBe(summe.budget.toString());
    expect(k[1].wert!.w).toBe(summe.ist.toString());
    expect(k[2].wert!.w).toBe(summe.abweichung!.toString());
    expect(k[3].wert!.w).toBe(summe.mehrmieteJahr.toString());
    expect(k[4].wert!.w).toBe("1234.56");
    expect(inv.hinweise.filter((h) => h.luecke)).toHaveLength(2);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => toleranz(inv));
});

describe("Export Instandhaltung", () => {
  const z = (bauteil: string, haus: string, kosten: string | null, naechste: number) => ({ bauteil, art: "Dach", haus, zyklus: 30, letzte: naechste - 30, naechste, status: "geplant", kosten: kosten === null ? null : dezimal(kosten), quelle: "Plan", uebernommen: false });
  const m = exportInstandhaltung(
    {
      zeilen: [z("Dach", "Haus 1", "40000", 2027), z("Heizung", "Haus 1", null, 2028), z("Fassade", "Haus 2", "60000", 2027)],
      jahre: [
        { jahr: 2027, summe: dezimal("100000"), anzahl: 2, ohneKosten: 0 },
        { jahr: 2028, summe: dezimal("0"), anzahl: 1, ohneKosten: 1 },
      ],
      kacheln: { bauteile: 3, ueberfaellig: 0, unbekannt: 0, bisJahr: 2028, bald: { anzahl: 3, summe: dezimal("100000"), ohneKosten: 1 } },
      filter: [],
    },
    kopf,
    t,
    f,
  );
  it("Kosten je Haus und gesamt, Kennzahlen wie die Kacheln", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.kosten.w).toBe("40000");
    expect(zeile(m, "1.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "G").werte!.kosten.w).toBe("100000");
    const k = m.abschnitte.at(-1)!.zeilen;
    expect(k[3].wert!.w).toBe("100000");
    expect(m.diagramme).toHaveLength(1);
  });
  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", () => toleranz(m));
});
