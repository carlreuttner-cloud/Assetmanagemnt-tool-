import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { baueCashflow, type CashflowEingabe, type CashflowGesellschaft } from "@/lib/analyse/cashflow";
import { baueEreignisAbschnitt, sammleEreignisse } from "@/lib/analyse/ereignisse";
import { faktenSammler, mitBezuegen } from "@/lib/analyse/fakten";
import { faktenFuer } from "@/lib/analyse/ki";
import type { AnalyseAngaben, Block } from "@/lib/bericht";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { Bewegung, BewegungsArt } from "@/lib/gesellschaftskonto";
import { kennzahlenAus, leereSummen, type Kennzahlen } from "@/lib/kennzahlen";

const t = texte("de-DE");
const tc = t.analysen.cashflow;
const f = formatierer();
const n = (x: string | undefined) => (x ?? "").replace(/[\u00a0\u202f]/g, " ");
const voll = { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 };

function kennzahlen(o: { ist?: number; soll?: number; leer?: number; mieteFehlt?: number } = {}): Kennzahlen {
  const s = leereSummen();
  Object.assign(s, { haeuser: 1, istMonat: dezimal(o.ist ?? 10000), sollMonat: dezimal(o.soll ?? 10500), erwartetLeerMonat: dezimal(o.leer ?? 1000), zinsenJahr: dezimal(24000), tilgungJahr: dezimal(12000), restschuld: dezimal(1_000_000) });
  s.luecken = { ...s.luecken, miete: { ...voll, fehlend: o.mieteFehlt ?? 0 }, erwarteteMiete: voll, kapitaldienst: voll, restschuld: voll, bewirtschaftung: { ...voll, bekannt: 0, fehlend: 1 } };
  return kennzahlenAus(s);
}

const angaben = (von = "2025-01-01", bis = "2025-12-31"): AnalyseAngaben => ({
  art: "CASHFLOWANALYSE",
  empfaenger: "INTERN",
  vergleich: "VORPERIODE",
  zeitraum: { von, bis },
  vorperiode: null,
  gesellschaften: [{ id: "g1", name: "Muster GmbH" }],
  gliederung: [],
  wuensche: null,
  mieternamen: false,
});

let nr = 0;
const bew = (datum: string, art: BewegungsArt, betrag: number): Bewegung => ({ id: `b${++nr}`, datum, art, betrag: dezimal(betrag), text: "", quelle: "Test", herkunft: "konto" });

function konto(o: Partial<CashflowGesellschaft> = {}): CashflowGesellschaft {
  return {
    id: "g1",
    name: "Muster GmbH",
    staende: [
      { id: "s1", konto: "Giro", stichtag: "2024-12-31", betrag: dezimal(50000), quelle: "Auszug" },
      { id: "s2", konto: "Giro", stichtag: "2025-12-31", betrag: dezimal(61000), quelle: "Auszug" },
    ],
    bewegungen: [
      ...[3, 6, 9, 12].map((m) => bew(`2025-${String(m).padStart(2, "0")}-15`, "HV_AUSSCHUETTUNG", 20000)),
      bew("2025-04-10", "STEUERBERATER", 3000),
      ...Array.from({ length: 12 }, (_, i) => bew(`2025-${String(i + 1).padStart(2, "0")}-30`.replace("02-30", "02-28"), "ZINS", 2000)),
      ...Array.from({ length: 12 }, (_, i) => bew(`2025-${String(i + 1).padStart(2, "0")}-30`.replace("02-30", "02-28"), "TILGUNG", 1000)),
      bew("2025-07-01", "INVESTITION", 5000),
      bew("2025-08-01", "AUSSCHUETTUNG", 10000),
      bew("2025-09-01", "EINLAGE", 3000),
    ],
    ausschuettungen: [3, 6, 9, 12].map((m) => ({ id: `a${m}`, datum: `2025-${String(m).padStart(2, "0")}-15`, betrag: dezimal(20000), hvKontoId: "hv1", haus: "Haus A", quelle: "HV" })),
    positionen: [],
    kredite: [],
    mindestliquiditaet: dezimal(20000),
    zuflussJeQuartal: null,
    ...o,
  };
}

function cashflow(o: Partial<CashflowEingabe> = {}) {
  const s = faktenSammler(f, t.analysen.fakten);
  const a = o.angaben ?? angaben();
  const monate = a.zeitraum.von === "2025-01-01" && a.zeitraum.bis === "2025-12-31" ? 12 : 1;
  const e: CashflowEingabe = {
    angaben: a,
    bestand: Array.from({ length: monate }, (_, i) => ({ ende: `2025-${String(i + 1).padStart(2, "0")}-28`, k: kennzahlen() })),
    rueckstand: { wert: null, fehlt: tc.fehlt.rueckstandAlt },
    gesellschaften: [{ id: "g1", name: "Muster GmbH" }],
    konten: [konto()],
    referenzwerte: [],
    abschluesse: [],
    ereignisse: [],
    notizen: [],
    kapitalEingezahlt: dezimal(200000),
    kennzahlen: kennzahlen(),
    ...o,
  };
  const r = baueCashflow(e, s, t, f);
  const wert = (bez: string) => s.liste.find((x) => x.bezeichnung === bez);
  return { ...r, fakten: s.liste, wert };
}

const tabellen = (bloecke: Block[]) => bloecke.filter((b): b is Extract<Block, { art: "tabelle" }> => b.art === "tabelle");

describe("Cashflow-Analyse: Rechenweg", () => {
  it("Teil 1 aus dem Bestand: Soll bei Vollvermietung − Leerstand − Abweichung = Ist-NKM; NOI ohne Kosten unbekannt", () => {
    const { wert, luecken } = cashflow();
    expect(wert(tc.zeilen.sollVoll)!.roh).toBe("138000.00");
    expect(wert(tc.zeilen.leerstand)!.roh).toBe("-12000.00");
    expect(wert(tc.zeilen.sollVermietet)!.roh).toBe("126000.00");
    expect(wert(tc.zeilen.abweichungIst)!.roh).toBe("-6000.00");
    expect(wert(tc.zeilen.ist)!.roh).toBe("120000.00");
    expect(wert(tc.zeilen.noi)!.roh).toBeNull();
    expect(wert(tc.zeilen.bewirtschaftung)!.roh).toBeNull();
    expect(luecken.some((l) => l.text.startsWith(tc.zeilen.noi))).toBe(true);
    // Rückstände in der Vergangenheit: unbekannt mit Grund, nie 0
    const r = wert(tc.zeilen.rueckstandEnde)!;
    expect(r.roh).toBeNull();
    expect(r.fehlt).toBe(tc.fehlt.rueckstandAlt);
  });

  it("Teil 2 aus dem Gesellschaftskonto bis zur Veränderung der Liquidität, Abgleich mit Kontoständen", () => {
    const { wert } = cashflow();
    expect(wert(tc.zeilen.hv)!.roh).toBe("80000.00");
    expect(wert(tc.zeilen.kosten)!.roh).toBe("-3000.00");
    expect(wert(tc.zeilen.operativ)!.roh).toBe("77000.00");
    expect(wert(tc.zeilen.zins)!.roh).toBe("-24000.00");
    expect(wert(tc.zeilen.tilgung)!.roh).toBe("-12000.00");
    expect(wert(tc.zeilen.nachKapitaldienst)!.roh).toBe("41000.00");
    // 41.000 − 5.000 Capex + 3.000 Einlage − 10.000 Ausschüttung = 29.000
    expect(wert(tc.zeilen.veraenderung)!.roh).toBe("29000.00");
    expect(wert(tc.zeilen.kontoAnfang)!.roh).toBe("50000.00");
    expect(wert(tc.zeilen.kontoEnde)!.roh).toBe("61000.00");
    expect(wert(tc.zeilen.veraenderungKonto)!.roh).toBe("11000.00");
    const diff = wert(tc.zeilen.nichtErklaert)!;
    expect(diff.roh).toBe("-18000.00");
    expect(diff.herleitung).toContain(wert(tc.zeilen.veraenderung)!.id);
  });

  it("ohne belegten Kontostand bleibt die Differenz unbekannt; Gesellschaft ohne Konto ist eine Lücke", () => {
    const { wert, luecken } = cashflow({
      konten: [konto({ staende: [{ id: "s1", konto: "Giro", stichtag: "2025-12-31", betrag: dezimal(61000), quelle: "Auszug" }] })],
      gesellschaften: [{ id: "g1", name: "Muster GmbH" }, { id: "g2", name: "Zweite GmbH" }],
    });
    expect(wert(tc.zeilen.kontoAnfang)!.roh).toBeNull();
    expect(wert(tc.zeilen.nichtErklaert)!.roh).toBeNull();
    expect(luecken.some((l) => l.text.includes("Zweite GmbH"))).toBe(true);
  });

  it("Wasserfall endet bei der rechnerischen Veränderung; Monatstabelle hat 12 Zeilen mit 8 Spalten", () => {
    const { abschnitte } = cashflow();
    const d = abschnitte.get("cashflowRechenweg")!.bloecke.find((b) => b.art === "diagramm");
    expect(d && d.art === "diagramm" && d.diagramm.art).toBe("wasserfall");
    expect(d && d.art === "diagramm" && d.diagramm.reihen[0].werte.at(-1)).toBe("29000.00");
    const [tab] = tabellen(abschnitte.get("cashflowMonate")!.bloecke);
    expect(tab.zeilen).toHaveLength(12);
    expect(tab.spalten).toHaveLength(8);
    // März: 20.000 HV − 2.000 Zins − 1.000 Tilgung
    expect(tab.zeilen[2][6].roh).toBe("17000.00");
  });
});

describe("Cashflow-Analyse: DRS 21, Vorschau, Ausschüttung, Kennzahlen", () => {
  it("Kapitalflussrechnung nur mit erfasstem Abschluss, sonst Lücke; Entwurf gekennzeichnet", () => {
    expect(cashflow().luecken.some((l) => l.text === tc.drsFehlt)).toBe(true);
    const { abschnitte, wert } = cashflow({
      abschluesse: [{ gesellschaft: "Muster GmbH", jahr: 2025, ende: "2025-12-31", entwurf: true, quelle: "Jahresabschluss", laufend: dezimal(50000), investition: dezimal(-5000), finanzierung: dezimal(-30000), liquideMittel: dezimal(61000) }],
    });
    const [tab] = tabellen(abschnitte.get("cashflowDrs")!.bloecke);
    expect(tab.zeilen[0][1].pruefen).toBe(tc.abschlussEntwurf);
    expect(wert(`${tc.spalten.summe} 2025`)!.roh).toBe("15000.00");
  });

  it("Vorschau: zwölf Monate aus Kontostand und HV-Ausschüttungen; ausschüttungsfähig = Tiefstand − Mindestliquidität", () => {
    const { abschnitte, wert } = cashflow();
    const [tab] = tabellen(abschnitte.get("cashflowVorschau")!.bloecke);
    expect(tab.zeilen).toHaveLength(12);
    const tief = wert(tc.zeilen.tiefster)!;
    expect(tief.roh).not.toBeNull();
    const a = wert(tc.zeilen.ausschuettungsfaehig)!;
    expect(dezimal(a.roh!).toFixed(2)).toBe(dezimal(tief.roh!).minus(20000).toFixed(2));
    expect(abschnitte.get("ausschuettungsfaehig")!.bloecke.some((b) => b.art === "text" && (b.text === tc.ausschuettungHinweis || b.text === tc.keineAusschuettung))).toBe(true);
  });

  it("ausschüttungsfähiger Betrag unbekannt, sobald ein Teil fehlt (Mindestliquidität)", () => {
    const { wert, luecken } = cashflow({ konten: [konto({ mindestliquiditaet: null })] });
    expect(wert(tc.zeilen.ausschuettungsfaehig)!.roh).toBeNull();
    expect(luecken.some((l) => l.text.startsWith(tc.zeilen.ausschuettungsfaehig))).toBe(true);
  });

  it("Cash-on-Cash und Ausschüttungsrendite nur für zwölf Monate, bezogen auf das eingezahlte Kapital", () => {
    const { wert } = cashflow();
    expect(wert(tc.zeilen.cashOnCash)!.roh).toBe("20.5000");
    expect(wert(tc.zeilen.ausschuettungsrendite)!.roh).toBe("5.0000");
    const kurz = cashflow({ angaben: angaben("2025-03-01", "2025-03-31") });
    expect(kurz.wert(tc.zeilen.cashOnCash)!.roh).toBeNull();
    expect(kurz.wert(tc.zeilen.cashOnCash)!.fehlt).toBe(tc.fehlt.zwoelfMonate);
  });

  it("die KI sieht im Abschnitt „Ausschüttungsfähiger Betrag“ auch den Tiefstand aus der Vorschau", () => {
    const { fakten, wert } = cashflow();
    const ids = faktenFuer("ausschuettungsfaehig", fakten).map((x) => x.id);
    expect(ids).toContain(wert(tc.zeilen.tiefster)!.id);
    expect(mitBezuegen(fakten, new Set(["cashflowKennzahlen"])).map((x) => x.id)).toContain(wert(tc.zeilen.nachKapitaldienst)!.id);
  });
});

describe("Ereignisliste", () => {
  const daten = {
    haeuser: [{ id: "h1", name: "Haus A", kaufdatum: "2025-03-01", verkehrswerte: [{ stichtag: "2025-06-30", wert: dezimal(2_000_000) }, { stichtag: "2023-06-30", wert: dezimal(1_800_000) }] }],
    kredite: [{ id: "k1", name: "Darlehen 1", zinsbindungBis: "2025-09-30", buchungen: [{ datum: "2025-05-15", art: "SONDERTILGUNG", betrag: dezimal(50000) }, { datum: "2025-05-30", art: "ZINS", betrag: dezimal(1000) }] }],
    kapital: [{ datum: "2025-08-01", art: "AUSSCHUETTUNG" as const, betrag: dezimal(10000) }],
    mietvertraege: [
      { beginn: "2025-04-01", ende: null, gewerbe: false },
      { beginn: "2025-04-15", ende: null, gewerbe: true },
      { beginn: "2020-01-01", ende: "2025-04-30", gewerbe: false },
    ],
  };

  it("nur Ereignisse im Zeitraum, sortiert; Mietverträge je Monat gebündelt als Anzahl", () => {
    const liste = sammleEreignisse(daten, "2025-01-01", "2025-12-31", t, f);
    expect(liste.map((e) => e.art)).toEqual(["kauf", "mietbeginn", "mietende", "sondertilgung", "verkehrswert", "ausschuettung", "zinsbindung"]);
    const beginn = liste.find((e) => e.art === "mietbeginn")!;
    expect(beginn.text).toContain("1 Wohnen, 1 Gewerbe");
    expect(n(liste.find((e) => e.art === "sondertilgung")!.text)).toContain("50.000,00 €");
  });

  it("Abschnitt mit Ereignissen als E-Fakten und Notizen als N-Fakten mit Quelle", () => {
    const s = faktenSammler(f, t.analysen.fakten);
    const a = baueEreignisAbschnitt(sammleEreignisse(daten, "2025-01-01", "2025-12-31", t, f), [{ text: "Leerstand wegen Sanierung", quelle: "Notiz von Anna am 01.10.2025", datum: "2025-10-01" }], s, t, f);
    expect(tabellen(a.bloecke)).toHaveLength(2);
    expect(s.liste.filter((x) => x.art === "ereignis")).toHaveLength(7);
    const notiz = s.liste.find((x) => x.art === "notiz")!;
    expect(notiz.id).toBe("N1");
    expect(notiz.quelle).toContain("Notiz von");
  });
});
