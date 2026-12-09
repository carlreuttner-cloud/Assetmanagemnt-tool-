import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { monatsende, monatsNummer } from "@/lib/datum";
import { rechneDeckung, vergleicheDeckung, type Deckung, type HvKontoEingabe } from "@/lib/deckung";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { deckungsWerte, exportMonatsende, MAX_SPALTEN } from "@/lib/export/seiten/monatsende";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { KreditDaten } from "@/lib/kredit";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";

const t = texte("de-DE");
const f = formatierer();
const OKT = monatsNummer("2026-10-31");
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: "2026-11-30", standZum: null, heute: "2026-12-09" };
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

function kredit(id: string, teil: Partial<KreditDaten> = {}): KreditDaten {
  return {
    id,
    gesellschaftId: "G",
    bezeichnung: `Darlehen ${id}`,
    zinsArt: "FEST",
    sollzins: dezimal(3),
    referenzzins: null,
    marge: null,
    ursprungsbetrag: dezimal(120000),
    auszahlungsdatum: "2020-01-15",
    zinsbindungBis: "2030-12-31",
    laufzeitBis: null,
    zahlweise: "MONATLICH",
    tilgungsart: "ANNUITAET",
    anfaenglicheTilgung: null,
    ratenbetrag: dezimal(500),
    haeuser: [],
    buchungen: [],
    salden: [{ stichtag: "2026-09-30", art: "DARLEHEN", betrag: dezimal(100000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
    tilgungsplaene: [],
    ...teil,
  };
}

const hv = (haus: string, stand: string | null, mindest: string | null = null): HvKontoEingabe => ({
  hvKontoId: `hv-${haus}`,
  hausId: `h-${haus}`,
  haus,
  stand: stand === null ? null : { betrag: dezimal(stand), stichtag: "2026-10-31", quelle: "HV-Bericht" },
  veraltet: false,
  mindestbestand: mindest === null ? null : dezimal(mindest),
  ueberweisungen: [],
});

const deckung = (konto: string | null, kredite: KreditDaten[], hvKonten: HvKontoEingabe[], mindestliquiditaet: string | null = null): Deckung =>
  rechneDeckung({
    monat: OKT,
    kredite,
    referenzwerte: [],
    konto: konto === null ? null : { betrag: dezimal(konto), art: "belegt", stichtag: monatsende(OKT) },
    hvKonten,
    mindestliquiditaet: mindestliquiditaet === null ? null : dezimal(mindestliquiditaet),
  });

/** reicht, Übertrag, Einzahlung, unbekannt (Konto fehlt), unbekannt (HV-Stand fehlt) */
function gesellschaften() {
  const liste = [
    { name: "Reuttner Wohnbau", d: deckung("18900", [kredit("A"), kredit("B", { zahlweise: "QUARTALSWEISE", ratenbetrag: dezimal(3000) })], [hv("Hauptstraße 12", "23400", "5000")], "10000") },
    { name: "Lindenweg GbR", d: deckung("200", [kredit("C")], [hv("Lindenweg 4", "5000"), hv("Lindenweg 6", "300")]) },
    { name: "Schlossgut GmbH", d: deckung("100", [kredit("D", { ratenbetrag: dezimal(2500) })], [hv("Schlossallee 1", "900", "500")]) },
    { name: "Ohne Konto KG", d: deckung(null, [kredit("E")], []) },
    { name: "Teilweise HV GmbH", d: deckung("50", [kredit("F")], [hv("Am Markt 3", "100"), hv("Am Markt 5", null)]) },
  ];
  return liste.sort((a, b) => vergleicheDeckung(a.d, b.d));
}

describe("Deckungswerte", () => {
  it("Übertrag nötig und Einzahlung = Beträge der App", () => {
    for (const { d } of gesellschaften()) {
      const w = deckungsWerte(d);
      const e = d.ergebnis;
      if (e.stufe === "uebertrag") {
        expect(w.noetig!.toString()).toBe(e.fehlbetrag.toString());
        expect(w.einzahlung!.isZero()).toBe(true);
      }
      if (e.stufe === "einzahlung") expect(w.einzahlung!.toString()).toBe(e.betrag.toString());
      if (e.stufe === "reicht") expect(w.noetig!.isZero() && w.einzahlung!.isZero()).toBe(true);
      if (e.stufe === "unbekannt") expect(w.einzahlung).toBeNull();
    }
    expect(gesellschaften().map((g) => g.d.ergebnis.stufe).sort()).toEqual(["einzahlung", "reicht", "uebertrag", "unbekannt", "unbekannt"]);
    // reicht ohne HV-Stand: nichts nötig, also nichts zu übertragen (0, nicht unbekannt)
    const w = deckungsWerte(deckung("5000", [kredit("G")], [hv("Ohne Stand", null)]));
    expect([w.hv, w.noetig?.toString(), w.moeglich?.toString(), w.einzahlung?.toString()]).toEqual([null, "0", "0", "0"]);
  });
});

describe("Export Monatsübersicht", () => {
  const grundlage = (zeilen = gesellschaften()) => ({ monat: OKT, wahl: "periode" as const, zeilen, filter: [] });

  it(`bis ${MAX_SPALTEN} Gesellschaften wie die Vorlage: Prüfschritte als Zeilen, Formeln = App-Werte`, () => {
    const m = exportMonatsende(grundlage(), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.nr)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(m.spalten.at(-1)!.id).toBe("summe");
    expect(zeile(m, "4.2").werte!.g0.formel).toEqual({ art: "positiv", von: "2.3", minus: ["1.1"] });
    expect(zeile(m, "4.3").werte!.g0.formel).toEqual({ art: "min", teile: ["4.1", "4.2"] });
    // Ohne Konto: alles ab Stufe 1 unbekannt, nie 0
    const ohne = m.spalten.findIndex((s) => s.titel === "Ohne Konto KG");
    expect(zeile(m, "3.1").werte![`g${ohne}`]).toEqual({ w: null });
    expect(zeile(m, "5.1").werte![`g${ohne}`]).toEqual({ w: null });
    expect(zeile(m, "6.1").werte![`g${ohne}`].text).toBe("Unbekannt");
    // HV-Stand fehlt: Einzahlung unbekannt, Hinweis
    const teil = m.spalten.findIndex((s) => s.titel === "Teilweise HV GmbH");
    expect(zeile(m, "5.1").werte![`g${teil}`].w).toBeNull();
    expect(m.abschnitte[5].zeilen.some((z) => z.herleitung?.includes("HV-Stand fehlt: Am Markt 5"))).toBe(true);
    expect(m.hinweise[0]).toMatchObject({ luecke: true });
  });

  it("mehr Gesellschaften: je Gesellschaft eine Zeile, gruppiert nach Ergebnis, Gesamt aus Zwischensummen", () => {
    const viele = [...gesellschaften(), ...gesellschaften().map((g) => ({ ...g, name: `${g.name} II` }))].sort((a, b) => vergleicheDeckung(a.d, b.d));
    const m = exportMonatsende(grundlage(viele), kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["Einzahlung nötig", "Übertrag nötig", "Unbekannt", "Reicht", "Ergebnis", "Kennzahlen"]);
    expect(zeile(m, "1.1").werte!.noetig.formel).toEqual({ art: "positiv", von: "@faellig", minus: ["@konto"] });
    expect(zeile(m, "G").werte!.faellig.formel).toEqual({ art: "summe", teile: ["1.S", "2.S", "3.S", "4.S"] });
    const einzahlung = viele.filter((x) => x.d.ergebnis.stufe === "einzahlung").reduce((s, x) => (x.d.ergebnis.stufe === "einzahlung" ? s.plus(x.d.ergebnis.betrag) : s), dezimal(0));
    expect(zeile(m, "6.3").wert!.w).toBe(einzahlung.toString());
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet beide Aufbauten zum selben Ergebnis (MAX/MIN/SUM)", { timeout: 120000 }, async () => {
    const viele = [...gesellschaften(), ...gesellschaften().map((g) => ({ ...g, name: `${g.name} II` }))].sort((a, b) => vergleicheDeckung(a.d, b.d));
    for (const m of [exportMonatsende(grundlage(), kopf, t, f), exportMonatsende(grundlage(viele), kopf, t, f)]) {
      const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
      expect(ergebnis.length).toBeGreaterThan(20);
      for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(0.005);
    }
  });
});
