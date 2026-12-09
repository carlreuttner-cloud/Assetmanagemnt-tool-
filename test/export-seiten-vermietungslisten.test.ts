import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import {
  exportEhemaligeLeerstaende,
  exportIndexmieten,
  exportLeerstaende,
  exportRueckstaende,
  type EhemaligerLeerstandExportZeile,
  type IndexmieteExportZeile,
  type LeerstandExportZeile,
  type RueckstandExportZeile,
} from "@/lib/export/seiten/vermietungslisten";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { indexAnpassung, type IndexRegel } from "@/lib/indexmiete";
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
const wert = (betrag: string | null, stichtag: string | null = "2026-11-30") => ({ betrag: betrag === null ? null : dezimal(betrag), stichtag, quelle: stichtag ? "Liste HV" : null });
function rueck(mieter: string, haus: string, aktuell: string | null, vergleich: string | null, miete: string | null = "800"): RueckstandExportZeile {
  const a = aktuell === null ? null : dezimal(aktuell);
  const v = vergleich === null ? null : dezimal(vergleich);
  const m = miete === null ? null : dezimal(miete);
  return {
    mieter,
    haus,
    einheit: "WE 1",
    aktuell: wert(aktuell),
    vergleich: wert(vergleich, "2026-10-31"),
    vergleichMonat: "2026-10-31",
    veraenderung: a && v ? a.minus(v) : null,
    monatsmiete: m,
    monatsmieteBasis: m ? "ist" : null,
    monatsmieten: a && m ? a.dividedBy(m) : null,
    entwicklung: a && v ? (a.greaterThan(v) ? "gestiegen" : a.lessThan(v) ? "gesunken" : "unveraendert") : "unbekannt",
    seit: { monat: "2026-09-01", sicher: true },
  };
}

describe("Export Mietrückstände", () => {
  const zeilen = [rueck("Meier", "Haus A", "1600", "800"), rueck("Schulz", "Haus A", "400.50", "900"), rueck("Kurz", "Haus B", "2000", null), rueck("Lang", "Haus B", null, "300")];
  const m = exportRueckstaende({ vergleichName: "Vormonat", zeilen, filter: [] }, kopf, t, f);

  it("Summen je Haus und gesamt wie die Seite, Lücken als unvollständig", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.aktuell.w).toBe("2000.5");
    expect(zeile(m, "1.S").werte!.veraenderung.w).toBe("300.5");
    expect(zeile(m, "2.S").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "G").werte!.aktuell.w).toBe("4000.5");
    expect(zeile(m, "G").werte!.vergleich.w).toBe("2000");
    expect(zeile(m, "1.1").werte!.monatsmieten.formel).toEqual({ art: "quotient", zaehler: "@aktuell", nenner: "@monatsmiete" });
    expect(zeile(m, "2.2").werte!.aktuell.w).toBeNull();
    expect(zeile(m, "2.2").werte!.veraenderung.formel).toBeUndefined();
    expect(m.hinweise[0].luecke).toBe(true);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});

// ---------------------------------------------------------------------------
function leer(einheit: string, haus: string, teil: Partial<LeerstandExportZeile> = {}): LeerstandExportZeile {
  const soll = teil.soll === undefined ? dezimal("700") : teil.soll;
  return {
    einheit,
    haus,
    art: "WOHNUNG",
    flaeche: dezimal("70"),
    leerSeit: { datum: "2026-09-01", spaetestens: false },
    tageLeer: 91,
    status: null,
    freigegebenSeit: null,
    entgangen: soll ? soll.times(12).dividedBy(365).times(91).toDecimalPlaces(2) : null,
    soll,
    sollJeM2: soll ? soll.dividedBy(70) : null,
    vormiete: dezimal("650"),
    vormieteQuelle: "Vertrag",
    gegenVormiete: null,
    hausJeM2: dezimal("9.5"),
    gegenHaus: null,
    investitionen: null,
    ...teil,
  };
}

describe("Export Leerstände", () => {
  const zeilen = [
    leer("WE 1", "Haus A"),
    leer("TG 3", "Haus A", { art: "STELLPLATZ", flaeche: dezimal("12"), soll: dezimal("60"), sollJeM2: dezimal("5"), investitionen: dezimal("1200") }),
    leer("WE 5", "Haus B", { soll: null, vormiete: null, freigegebenSeit: "2026-10-15" }),
  ];
  const m = exportLeerstaende({ zeilen, filter: [], stichtag: "2026-12-01" }, kopf, t, f);

  it("Fläche ohne Stellplätze per SUMMEWENNS, Soll-JNKM als Formel, Lücken unvollständig", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeile(m, "1.S").werte!.flaeche.w).toBe("70");
    expect(zeile(m, "1.S").werte!.flaeche.formel?.art).toBe("summeWenn");
    expect(zeile(m, "G").werte!.flaeche.w).toBe("140");
    expect(zeile(m, "1.1").werte!.sollJahr.w).toBe("8400");
    expect(zeile(m, "G").werte!.soll.w).toBe("760");
    expect(zeile(m, "G").bezeichnung).toContain(t.export.seiten.unvollstaendig);
    expect(zeile(m, "2.1").werte!.soll.w).toBeNull();
    expect(zeile(m, "1.S").werte!.investitionen.w).toBe("1200");
    expect(m.hinweise.filter((h) => h.luecke)).toHaveLength(3);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });

  const ehem: EhemaligerLeerstandExportZeile[] = [
    { einheit: "WE 2", haus: "Haus A", art: "WOHNUNG", flaeche: dezimal("60"), von: "2025-01-01", vonSpaetestens: false, bis: "2025-03-31", monate: 3, quelle: "Lücke", vormiete: dezimal("600"), neu: dezimal("660"), neuArt: "Anfangsmiete", veraenderung: dezimal("10"), imLeerstand: dezimal("5000") },
    { einheit: "WE 4", haus: "Haus B", art: "WOHNUNG", flaeche: dezimal("80"), von: "2025-05-01", vonSpaetestens: true, bis: "2025-12-31", monate: 8, quelle: "Liste", vormiete: null, neu: dezimal("900"), neuArt: "heute", veraenderung: null, imLeerstand: null },
  ];
  const e = exportEhemaligeLeerstaende({ zeilen: ehem, filter: [] }, kopf, t, f);

  it("ehemalige Leerstände: Ø Dauer = Monate ÷ Anzahl als Formel", () => {
    expect(pruefeFormeln(e)).toEqual([]);
    const k = e.abschnitte.at(-1)!;
    expect(k.zeilen[1].wert!.w).toBe("11");
    expect(k.zeilen[2].wert!.w).toBe("5.5");
    expect(k.zeilen[2].wert!.formel?.art).toBe("quotient");
    expect(zeile(e, "G").werte!.imLeerstand.w).toBe("5000");
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet die ehemaligen nach", async () => {
    await nachrechnen(e);
  });
});

// ---------------------------------------------------------------------------
describe("Export Indexmieten", () => {
  const regel = (miete: string, teil: Partial<IndexRegel> = {}): IndexRegel => ({
    einheitArt: "WOHNUNG",
    miete: dezimal(miete),
    beginn: "2022-01-01",
    letzteMieterhoehung: null,
    basisMonat: "2022-01-01",
    basisjahr: 2020,
    basisWert: dezimal("105"),
    schwelle: null,
    schwelleArt: null,
    weitergabeProzent: dezimal("100"),
    mindestabstandMonate: 12,
    ...teil,
  });
  const werte = [{ basisjahr: 2020, monat: "2026-10-01", wert: dezimal("122.4"), quelle: "Destatis", abgerufenAm: "2026-11-20" }];
  const z = (mieter: string, haus: string, r: IndexRegel): IndexmieteExportZeile => ({ mieter, haus, einheit: "WE", regel: r, ergebnis: indexAnpassung(r, werte, "2026-12-01") });
  const zeilen = [z("Meier", "Haus A", regel("800")), z("Schulz", "Haus A", regel("1000", { letzteMieterhoehung: "2026-06-01" })), z("Kurz", "Haus B", regel("500", { basisWert: null, basisjahr: null }))];
  const m = exportIndexmieten(zeilen, kopf, t, f);

  it("Mehrmiete als Formel, Kennzahl nur über mögliche Anpassungen", () => {
    expect(pruefeFormeln(m)).toEqual([]);
    expect(zeilen[0].ergebnis.art).toBe("berechnet");
    expect(zeilen[2].ergebnis.art).toBe("unbekannt");
    const e0 = zeilen[0].ergebnis.art === "berechnet" ? zeilen[0].ergebnis : null;
    expect(zeile(m, "1.1").werte!.mehrJahr.w).toBe(e0!.differenz.times(12).toString());
    expect(zeile(m, "2.1").werte!.neueMiete.w).toBeNull();
    const faellig = zeilen.filter((x) => x.ergebnis.art === "berechnet" && x.ergebnis.status === "faellig");
    const k = m.abschnitte.at(-1)!;
    expect(k.zeilen[1].wert!.w).toBe(String(faellig.length));
    expect(k.zeilen[2].wert!.formel?.art).toBe("summeWenn");
    expect(m.hinweise[0].luecke).toBe(true);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet dieselben Werte", async () => {
    await nachrechnen(m);
  });
});
