import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { vorperiode } from "@/lib/analyse/arten";
import { faktenSammler } from "@/lib/analyse/fakten";
import { baueJahresbericht, summiereAbschluesse, type JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { AnalyseAngaben, Block } from "@/lib/bericht";
import { ALLE_POSTEN, type Posten } from "@/lib/finanzen";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { kennzahlenAus, leereSummen, type Kennzahlen } from "@/lib/kennzahlen";
import type { PlanWerte } from "@/lib/plan-ist";

const t = texte("de-DE");
const tj = t.analysen.jahresbericht;
const f = formatierer();
const voll = { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 };

function k(ist = 10000, o: { restschuldFehlt?: number; noi?: boolean } = {}): Kennzahlen {
  const s = leereSummen();
  Object.assign(s, { haeuser: 1, einheiten: 10, flaeche: dezimal(800), leerFlaeche: dezimal(40), istMonat: dezimal(ist), sollMonat: dezimal(ist + 200), verkehrswert: dezimal(3_000_000), restschuld: dezimal(1_500_000), zinsenJahr: dezimal(45000), tilgungJahr: dezimal(30000) });
  s.luecken = { ...s.luecken, miete: voll, verkehrswert: voll, kapitaldienst: voll, restschuld: { ...voll, fehlend: o.restschuldFehlt ?? 0 }, bewirtschaftung: o.noi ? voll : { ...voll, bekannt: 0, fehlend: 1 } };
  if (o.noi) Object.assign(s, { bewirtschaftungJahr: dezimal(12000), noiTeilJahr: dezimal(ist * 12 - 12000) });
  return kennzahlenAus(s);
}

const werte = (o: Partial<Record<Posten, number>>) => Object.fromEntries(ALLE_POSTEN.map((p) => [p, o[p] === undefined ? null : dezimal(o[p]!)])) as Record<Posten, Decimal | null>;

function eingabe(o: Partial<JahresEingabe> & { art?: AnalyseAngaben["art"] } = {}): JahresEingabe {
  const halbjahr = o.art === "HALBJAHRESBERICHT";
  const zeitraum = halbjahr ? { von: "2025-01-01", bis: "2025-06-30" } : { von: "2025-01-01", bis: "2025-12-31" };
  const angaben: AnalyseAngaben = { art: o.art ?? "JAHRESBERICHT", empfaenger: "INTERN", vergleich: "VORPERIODE", zeitraum, vorperiode: vorperiode(zeitraum), gesellschaften: [{ id: "g1", name: "Muster GmbH" }], gliederung: [], wuensche: null, mieternamen: false };
  const monate = (n: number, ist: number) => Array.from({ length: n }, (_, i) => ({ ende: `2025-${String(i + 1).padStart(2, "0")}-28`, k: k(ist, { noi: true }) }));
  return {
    angaben,
    halbjahr,
    vergleichStichtag: halbjahr ? "2024-12-31" : "2024-12-31",
    ist: k(10000),
    vor: k(9000),
    monate: monate(halbjahr ? 6 : 12, 10000),
    monateVor: monate(halbjahr ? 6 : 12, 9000),
    walt: dezimal("4.2"),
    waltVor: dezimal("4.8"),
    gesellschaften: [{ id: "g1", name: "Muster GmbH", rechtsform: "GmbH", registernummer: "HRB 1" }],
    haeuser: [{ gesellschaftId: "g1", name: "Haus A", kaufdatum: "2020-01-01", kaufpreis: dezimal(2_500_000), wohnen: 9, gewerbe: 1, stellplaetze: 0, flaeche: dezimal(800), verkehrswert: { stichtag: "2025-06-30", wert: dezimal(3_000_000) }, verkehrswertVor: null }],
    kredite: [{ name: "Darlehen 1", restschuld: { betrag: dezimal(1_500_000), stichtag: "2025-12-31", herkunft: "saldo", quelle: "KONTOAUSZUG", quelleText: null }, restschuldVor: null, zinssatz: dezimal(3), zinsbindungBis: "2028-12-31", zinsen: dezimal(45000), tilgung: dezimal(30000), sondertilgung: dezimal(0) }],
    kapitaldienst: { zinsen: dezimal(45000), tilgung: dezimal(30000), zinsenVor: dezimal(46000), tilgungVor: dezimal(29000), fehlendeBuchungen: 0 },
    liquiditaet: { wert: dezimal(100000), stichtag: "2025-12-31", vor: null, vorStichtag: null, fehlen: [] },
    abschluss: null,
    abschlussVor: null,
    plan: null,
    gesellschafter: [{ name: "Anna Muster", gesellschaft: "Muster GmbH", beteiligung: dezimal(100), eingezahlt: dezimal(500000), einlagen: dezimal(0), ausschuettungen: dezimal(20000) }],
    investitionen: [{ haus: "Haus A", datum: "2025-05-01", kategorie: "Dach", beschreibung: "Dachsanierung", betrag: dezimal(40000) }],
    investitionenVor: dezimal(10000),
    massnahmen: [],
    instandhaltung: halbjahr ? null : { jahr: 2025, wert: dezimal(8000), fehlend: 0 },
    rueckstand: { wert: null, fehlt: "alt" },
    mietbeginne: 2,
    mietenden: 1,
    topGewerbe: null,
    ...o,
  };
}

function bau(e: JahresEingabe) {
  const s = faktenSammler(f, t.analysen.fakten);
  const r = baueJahresbericht(e, s, t, f);
  return { ...r, fakten: s.liste, wert: (bez: string) => s.liste.find((x) => x.bezeichnung === bez) };
}
const tabellen = (b: Block[]) => b.filter((x): x is Extract<Block, { art: "tabelle" }> => x.art === "tabelle");

describe("Jahresbericht: Fachabschnitte", () => {
  it("Vermietung: Bestand gegen Vergleichsstichtag, Zeitraum gegen Vorperiode (Summe der Monate)", () => {
    const { wert } = bau(eingabe());
    const ist = wert(tj.zeilen.istJnkm)!;
    expect(ist.roh).toBe("120000.00");
    expect(ist.stichtag).toBe("2025-12-31");
    expect(wert(`${tj.zeilen.istJnkm} – ${t.analysen.fakten.vorperiode}`)!.stichtag).toBe("2024-12-31");
    expect(wert(tj.zeilen.istNkmZeitraum)!.roh).toBe("120000.00");
    expect(wert(`${tj.zeilen.istNkmZeitraum} – ${t.analysen.fakten.delta}`)!.roh).toBe("12000.00");
  });

  it("Ertragslage ohne Abschluss: nur aus Bestandsdaten, als Lücke vermerkt; Cashflow = NOI − Zinsen − Tilgung", () => {
    const { wert, luecken, abschnitte } = bau(eingabe());
    expect(luecken.some((l) => l.text === tj.ohneAbschluss)).toBe(true);
    // NOI je Monat = (120.000 − 12.000) / 12 = 9.000 → 108.000 im Jahr
    expect(wert(tj.zeilen.noiZeitraum)!.roh).toBe("108000.00");
    expect(wert(tj.zeilen.bewirtschaftung)!.roh).toBe("-12000.00");
    expect(wert(tj.zeilen.cashflow)!.roh).toBe("33000.00");
    expect(abschnitte.get("ertragslage")!.bloecke.some((b) => b.art === "diagramm")).toBe(true);
  });

  it("Ertragslage mit Abschluss: GuV-Posten gegen Vorjahr; Entwurf als Warnung", () => {
    const ab = { werte: werte({ umsatzerloese: 130000, jahresergebnis: 20000 }), jahr: 2025, ende: "2025-12-31", entwurf: true, quelle: "Jahresabschluss", fehlen: [] };
    const { abschnitte, wert } = bau(eingabe({ abschluss: ab, abschlussVor: { ...ab, jahr: 2024, ende: "2024-12-31", werte: werte({ umsatzerloese: 120000 }) } }));
    const b = abschnitte.get("ertragslage")!.bloecke;
    expect(tabellen(b)[0].titel).toContain("Gewinn- und Verlustrechnung");
    expect(b.some((x) => x.art === "text" && x.text === tj.abschlussEntwurf)).toBe(true);
    expect(wert(`${t.finanzen.posten.umsatzerloese} – ${t.analysen.fakten.delta}`)!.roh).toBe("10000.00");
  });

  it("Halbjahr: Hinweis „kein Zwischenabschluss“, keine GuV, Plan anteilig mit unbekanntem Ist", () => {
    const plan = { werte: { ...werte({ umsatzerloese: 240000 }) } as unknown as PlanWerte, erklaerungen: {}, quelle: "Budget 2025", entwurf: false, fehlen: [] };
    const { abschnitte, wert } = bau(eingabe({ art: "HALBJAHRESBERICHT", plan }));
    const er = abschnitte.get("ertragslage")!.bloecke;
    expect(er.some((x) => x.art === "text" && x.text === tj.halbjahrHinweis)).toBe(true);
    expect(tabellen(er).some((x) => x.titel?.includes("Gewinn"))).toBe(false);
    const p = wert(`${t.finanzen.posten.umsatzerloese} – ${tj.plan}`)!;
    expect(p.roh).toBe("120000.00");
    const i = wert(`${t.finanzen.posten.umsatzerloese} – ${tj.ist}`)!;
    expect(i.roh).toBeNull();
    expect(i.fehlt).toBe(tj.fehlt.keineHalbjahresGuv);
  });

  it("Finanzlage: Restschuld nur aus Belegen, fehlender Saldo bleibt unbekannt (nie 0), Summe mit *", () => {
    const { abschnitte, luecken } = bau(eingabe({ ist: k(10000, { restschuldFehlt: 1 }), kredite: [{ ...eingabe().kredite[0], restschuld: null }] }));
    const [, kred] = tabellen(abschnitte.get("finanzlage")!.bloecke);
    const zelle = kred.zeilen[0][2];
    expect(zelle.unbekannt).toBe(true);
    expect(zelle.roh).toBeNull();
    expect(luecken.some((l) => l.text.includes("belegter Saldo") || l.text.includes("Restschuld"))).toBe(true);
    const d = abschnitte.get("finanzlage")!.bloecke.find((b) => b.art === "diagramm");
    expect(d && d.art === "diagramm" && d.diagramm.reihen.at(-1)!.werte[0]).toBeNull();
  });

  it("Kapital: Gesellschafternamen nur in der Tabelle, nicht als Fakt", () => {
    const { fakten, abschnitte } = bau(eingabe());
    expect(fakten.some((x) => x.text.includes("Anna") || x.bezeichnung.includes("Anna"))).toBe(false);
    expect(tabellen(abschnitte.get("kapital")!.bloecke)[0].zeilen[0][0].text).toBe("Anna Muster");
  });

  it("Abschlüsse mehrerer Gesellschaften: Posten unbekannt, sobald einer Gesellschaft der Abschluss fehlt", () => {
    const liste = [{ gesellschaft: "A", jahr: 2025, ende: "2025-12-31", entwurf: false, quelle: "JA", werte: werte({ umsatzerloese: 100 }) }];
    const s = summiereAbschluesse(liste, ["A", "B"], 2025)!;
    expect(s.werte.umsatzerloese).toBeNull();
    expect(s.fehlen).toEqual(["B"]);
    expect(summiereAbschluesse(liste, ["A"], 2025)!.werte.umsatzerloese!.toFixed(2)).toBe("100.00");
    expect(summiereAbschluesse(liste, ["A"], 2024)).toBeNull();
  });
});
