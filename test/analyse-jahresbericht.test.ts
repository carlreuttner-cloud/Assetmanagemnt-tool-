import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { faktenSammler } from "@/lib/analyse/fakten";
import { baueJahresbericht, summiereAbschluesse, type JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { Block } from "@/lib/bericht";
import { formatierer } from "@/lib/format";
import { eingabe, k, werte } from "./hilfen/jahres-eingabe";
import type { PlanWerte } from "@/lib/plan-ist";

const t = texte("de-DE");
const tj = t.analysen.jahresbericht;
const f = formatierer();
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
