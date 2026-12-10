import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import type { CashflowKern } from "@/lib/analyse/cashflow";
import { faktenSammler, mitBezuegen, type Fakt } from "@/lib/analyse/fakten";
import { baueGesellschafterbericht, mitFassung } from "@/lib/analyse/gesellschafterbericht";
import { demoAnalysetext, faktenFuer } from "@/lib/analyse/ki";
import type { Block } from "@/lib/bericht";
import { archivFilter } from "@/lib/daten/quartalsbericht";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { eingabe } from "./hilfen/jahres-eingabe";

const t = texte("de-DE");
const tg = t.analysen.gesellschafterbericht;
const tj = t.analysen.jahresbericht;
const f = formatierer();

const gesellschafter = [
  {
    id: "p1",
    gesellschaftId: "g1",
    mitgliedschaftId: "m1",
    name: "Anna Muster",
    gesellschaft: "Muster GmbH",
    beteiligung: dezimal(60),
    eingezahlt: dezimal(300000),
    einlagen: dezimal(0),
    ausschuettungen: dezimal(12000),
    bewegungen: [
      { art: "EINLAGE" as const, datum: "2020-01-15", betrag: dezimal(300000) },
      { art: "AUSSCHUETTUNG" as const, datum: "2024-06-30", betrag: dezimal(9000) },
      { art: "AUSSCHUETTUNG" as const, datum: "2025-06-30", betrag: dezimal(12000) },
    ],
  },
  {
    id: "p2",
    gesellschaftId: "g1",
    mitgliedschaftId: null,
    name: "Bernd Beispiel",
    gesellschaft: "Muster GmbH",
    beteiligung: dezimal(40),
    eingezahlt: dezimal(200000),
    einlagen: dezimal(50000),
    ausschuettungen: dezimal(8000),
    bewegungen: [
      { art: "EINLAGE" as const, datum: "2020-01-15", betrag: dezimal(150000) },
      { art: "EINLAGE" as const, datum: "2025-03-01", betrag: dezimal(50000) },
      { art: "AUSSCHUETTUNG" as const, datum: "2025-06-30", betrag: dezimal(8000) },
    ],
  },
];

function bau(o: Parameters<typeof eingabe>[0] = {}, cashflow: ((s: ReturnType<typeof faktenSammler>) => CashflowKern) | null = null) {
  const s = faktenSammler(f, t.analysen.fakten);
  const e = eingabe({ art: "GESELLSCHAFTERBERICHT", gesellschafter, ...o });
  const r = baueGesellschafterbericht({ jahr: e, cashflow: cashflow ? cashflow(s) : null }, s, t, f);
  return { ...r, fakten: s.liste, s, wert: (bez: string) => s.liste.find((x) => x.bezeichnung === bez) };
}
const tabellen = (b: Block[]) => b.filter((x): x is Extract<Block, { art: "tabelle" }> => x.art === "tabelle");

describe("Gesellschafterbericht: Kapitalkonten", () => {
  it("Summen als Fakten (Zahlungssaldo), Namen nur in der Tabelle", () => {
    const { wert, abschnitte, fakten } = bau();
    expect(wert(fuelle(tg.zeilen.standAm, "31.12.2024"))!.roh).toBe("441000.00");
    expect(wert(tg.zeilen.einlagen)!.roh).toBe("50000.00");
    expect(wert(tg.zeilen.ausschuettungenOhne)!.roh).toBe("20000.00");
    expect(wert(fuelle(tg.zeilen.standAm, "31.12.2025"))!.roh).toBe("471000.00");
    // Keine Gesellschafternamen in den Fakten (gehen an die KI)
    expect(JSON.stringify(fakten)).not.toMatch(/Anna|Bernd/);
    const tab = tabellen(abschnitte.get("kapitalkonto")!.bloecke)[0];
    expect(tab.zeilen.map((z) => z[0].text)).toEqual(["Anna Muster", "Bernd Beispiel"]);
  });

  it("Fassung je Gesellschafter enthält nur das eigene Konto", () => {
    const { fassungen, abschnitte } = bau();
    expect(fassungen.map((x) => x.id)).toEqual(["p1", "p2"]);
    const anna = JSON.stringify(fassungen[0].bloecke);
    expect(anna).toContain("Anna Muster");
    expect(anna).not.toContain("Bernd");
    expect(fassungen[0].mitgliedschaftId).toBe("m1");
    // Bewegungen im Zeitraum mit Stand am Anfang und Ende
    const bew = tabellen(fassungen[0].bloecke)[0];
    expect(bew.zeilen.map((z) => z[2].roh)).toEqual(["291000.00", "-12000.00", "279000.00"]);

    const inhalt = { titel: "Gesellschafterbericht", untertitel: "01.01.2025 – 31.12.2025", abschnitte: [...abschnitte.values()], gesellschafterFassungen: fassungen };
    const nurAnna = mitFassung(inhalt, fassungen[0], "für Anna Muster");
    expect(JSON.stringify(nurAnna)).not.toContain("Bernd");
    expect(nurAnna.untertitel).toBe("01.01.2025 – 31.12.2025 · für Anna Muster");
    expect(nurAnna.gesellschafterFassungen).toBeUndefined();
  });

  it("Bewegung ohne Datum: Stand unbekannt, Lücke ohne Namen", () => {
    const mitLuecke = [{ ...gesellschafter[0], bewegungen: [...gesellschafter[0].bewegungen, { art: "EINLAGE" as const, datum: null, betrag: dezimal(1000) }] }, gesellschafter[1]];
    const { wert, luecken } = bau({ gesellschafter: mitLuecke });
    const ende = wert(fuelle(tg.zeilen.standAm, "31.12.2025"))!;
    expect(ende.roh).toBeNull();
    expect(ende.fehlt).toBe(tg.fehlt.ohneDatum);
    expect(luecken.some((l) => l.text === fuelle(tg.ohneDatumLuecke.replace("{anzahl}", "1"), ""))).toBe(true);
    expect(JSON.stringify(luecken)).not.toMatch(/Anna|Bernd/);
  });
});

describe("Gesellschafterbericht: übrige Abschnitte", () => {
  it("Das Jahr in Zahlen: Zahlungen an Gesellschafter mit Vorperiode, Begriffe erklärt", () => {
    const { wert, fakten } = bau();
    expect(wert(tg.zeilen.einlagen)!.roh).toBe("50000.00");
    const aus = fakten.find((x) => x.abschnitt === "jahrInZahlen" && x.bezeichnung === tg.zeilen.ausschuettungen)!;
    expect(aus.roh).toBe("20000.00");
    expect(fakten.find((x) => x.id === aus.vergleich?.vorperiode)!.roh).toBe("9000.00");
    expect(fakten.filter((x) => x.abschnitt === "jahrInZahlen" && x.art === "begriff").map((x) => x.bezeichnung)).toEqual(["JNKM", "LTV", "Restschuld"]);
  });

  it("Häuser: Steckbrief je Haus, JNKM-Summe der Häuser", () => {
    const { abschnitte, fakten } = bau();
    const b = tabellen(abschnitte.get("haeuser")!.bloecke);
    expect(b.map((x) => x.titel)).toEqual([tg.uebersichtTitel, "Haus A"]);
    expect(fakten.find((x) => x.abschnitt === "haeuser" && x.bezeichnung === tj.zeilen.istJnkm)!.roh).toBe("120000.00");
  });

  it("Cashflow kurz und Beschlussvorschläge übernehmen Kernwerte mit Verweis auf den Rechenweg", () => {
    let kernIds: string[] = [];
    const { fakten, abschnitte } = bau({}, (s) => {
      const w = (name: string, v: number | null): Fakt => s.wert("cashflowRechenweg", name, v === null ? null : dezimal(v), "betrag", { zeitraum: "2025" });
      const kern: CashflowKern = {
        kontoAnfang: w("Kontostand Anfang", 80000),
        nachKapitaldienst: w("Überschuss nach Kapitaldienst", 40000),
        einlage: w("Einlagen", 50000),
        ausschuettung: w("Ausschüttungen", -20000),
        veraenderung: w("Veränderung", 70000),
        kontoEnde: w("Kontostand Ende", 150000),
        nichtErklaert: w("Nicht erklärt", 0),
        ausschuettungsfaehig: w("Ausschüttungsfähig", null),
      };
      kernIds = Object.values(kern).map((x) => x.id);
      return kern;
    });
    const kurz = fakten.filter((x) => x.abschnitt === "cashflowKurz");
    expect(kurz.map((x) => x.roh)).toEqual(["80000.00", "40000.00", "50000.00", "-20000.00", "70000.00", "150000.00", "0.00", null]);
    expect(kurz[0].herleitung).toBe(fuelle(tg.herleitungen.laut.replace("{id}", kernIds[0]), ""));
    // Herleitungen ziehen die Rechenweg-Fakten in den Bericht, auch wenn der Rechenweg nicht gewählt ist
    const behalten = mitBezuegen(fakten, new Set(["cashflowKurz"])).map((x) => x.id);
    expect(behalten).toEqual(expect.arrayContaining(kernIds));
    expect(abschnitte.get("beschluesse")!.bloecke[0].art).toBe("angaben");
  });

  it("Brief: sieht alle Fakten; Beispieltext aus „Das Jahr in Zahlen“", () => {
    const { fakten } = bau();
    expect(faktenFuer("brief", fakten)).toHaveLength(fakten.length);
    const demo = demoAnalysetext("brief", fakten, t, new Date("2026-01-01"));
    expect(demo.text).toContain(tj.zeilen.istJnkm);
    expect(demo.geprueft.unbekannteVerweise ?? []).toEqual([]);
  });
});

describe("Rechte: Analysen im Archiv", () => {
  it("nur Admin und Mitarbeiter sehen Analysen; Investor und Hausverwaltung nicht", () => {
    expect(archivFilter("ADMIN", "alle")).toEqual({});
    expect(archivFilter("MITARBEITER", ["g1"])).toEqual({});
    for (const rolle of ["INVESTOR", "HAUSVERWALTUNG"] as const) {
      const filter = archivFilter(rolle, ["g1"]) as { art?: { notIn: string[] }; status?: string };
      expect(filter.status).toBe("FREIGEGEBEN");
      expect(filter.art?.notIn).toEqual(["JAHRESBERICHT", "HALBJAHRESBERICHT", "CASHFLOWANALYSE", "GESELLSCHAFTERBERICHT"]);
    }
  });
});

/** Platzhalter {datum} füllen (für erwartete Bezeichnungen) */
function fuelle(muster: string, datum: string) {
  return muster.replace("{datum}", datum);
}
