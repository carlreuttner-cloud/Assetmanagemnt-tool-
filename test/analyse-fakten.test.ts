import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { ANALYSEN, gliederung, standardGliederung, standardZeitraum, vorperiode } from "@/lib/analyse/arten";
import { delta, deltaProzent, faktenAlsText, faktenSammler } from "@/lib/analyse/fakten";
import { ersetzeVerweise, fremdeZahlenImText, pruefeAbschnittText } from "@/lib/analyse/text";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";

const t = texte("de-DE");
const f = formatierer();
/** geschützte Leerzeichen der Zahlformate als normale Leerzeichen */
const n = (x: string | undefined) => (x ?? "").replace(/[\u00a0\u202f]/g, " ");

describe("Faktenpaket", () => {
  it("rechnet Vergleiche im Code und hält Unbekanntes unbekannt", () => {
    const s = faktenSammler(f, t.analysen.fakten);
    const v = s.vergleich("vermietung", "JNKM Gesamt", { ist: dezimal("1284300"), vorperiode: dezimal("1231000"), plan: null }, "betrag", { zeitraum: "Geschäftsjahr 2026", quelle: "Mieterliste" });
    expect(v.ist.id).toBe("F1");
    expect(n(v.ist.text)).toBe("1.284.300,00 €");
    expect(n(v.vorperiode!.text)).toBe("1.231.000,00 €");
    expect(v.delta!.roh).toBe("53300.00");
    expect(n(v.delta!.text)).toBe("+53.300,00 €");
    expect(n(v.deltaProzent!.text)).toBe("+4,3 %");
    expect(v.plan!.roh).toBeNull();
    expect(n(v.plan!.text)).toBe("unbekannt");
    expect(v.abweichung!.roh).toBeNull();
    expect(v.abweichungProzent!.roh).toBeNull();
    expect(v.ist.vergleich).toMatchObject({ vorperiode: "F2", delta: "F3", deltaProzent: "F4", plan: "F5" });
  });

  it("Δ mit unbekanntem Teil ist unbekannt, Δ % bei Vorperiode 0 ebenfalls", () => {
    expect(delta(null, dezimal(1))).toBeNull();
    expect(delta(dezimal(1), undefined)).toBeNull();
    expect(deltaProzent(dezimal(5), dezimal(0))).toBeNull();
    expect(deltaProzent(dezimal(-50), dezimal(-100))!.toString()).toBe("50");
  });

  it("Prozentwerte vergleichen in Prozentpunkten", () => {
    const s = faktenSammler(f, t.analysen.fakten);
    const v = s.vergleich("vermietung", "Leerstandsquote", { ist: dezimal("6.1"), vorperiode: dezimal("4.8") }, "prozent", { stichtag: "2026-12-31" });
    expect(v.delta!.typ).toBe("prozentpunkte");
    expect(n(v.delta!.text)).toBe("+1,3 Pp.");
    expect(v.deltaProzent).toBeUndefined();
  });

  it("schreibt Fakten für die KI mit Kennung und Vergleich in eine Zeile", () => {
    const s = faktenSammler(f, t.analysen.fakten);
    s.vergleich("vermietung", "JNKM Gesamt", { ist: dezimal("100"), vorperiode: dezimal("80") }, "betrag", { zeitraum: "2026" });
    s.ereignis("ereignisse", "Zinsanpassung Kredit Sparkasse auf 3,85 %", "2026-07-01");
    const text = n(faktenAlsText(s.liste, t.analysen.fakten));
    expect(text.split("\n")).toHaveLength(2);
    expect(text).toContain("F1 | JNKM Gesamt | 100,00 € | 2026 | Vorperiode F2 80,00 € | Δ F3 +20,00 € | Δ % F4 +25,0 %");
    expect(text).toContain("E1 | Zinsanpassung");
  });
});

describe("Verweise im Text", () => {
  const s = faktenSammler(f, t.analysen.fakten);
  s.wert("vermietung", "JNKM Gesamt", dezimal("1284300"), "betrag", { zeitraum: "Geschäftsjahr 2026" });
  s.wert("vermietung", "Bewirtschaftungskosten 2026 Haus Lindenhof", null, "betrag", { fehlt: "Kosten fehlen" });
  s.ereignis("ereignisse", "Zinsanpassung", "2026-07-01");

  it("setzt Werte ein und markiert Lücken", () => {
    const teile = ersetzeVerweise("Die JNKM betrug [[F1]], die Kosten [[F2]].", s.liste, (x) => `[unbekannt: ${x.bezeichnung}]`);
    expect(n(teile.map((x) => x.text).join(""))).toBe("Die JNKM betrug 1.284.300,00 €, die Kosten [unbekannt: Bewirtschaftungskosten 2026 Haus Lindenhof].");
    expect(teile.find((x) => x.luecke)?.fakt).toBe("F2");
  });

  it("unbekannter Verweis ist ein Fehler, Ziffer ohne Verweis eine fremde Zahl", () => {
    const p = pruefeAbschnittText("Die Miete stieg um 4,1 % auf [[F1]] ([[F9]]) im Jahr 2026, am 01.07.2026 kam [[E1]].", s.liste);
    expect(p.unbekannteVerweise).toEqual(["F9"]);
    expect(p.fremdeZahlen).toEqual(["4,1"]);
  });

  it("Jahreszahlen und Daten aus den Fakten sind erlaubt, andere nicht", () => {
    expect(fremdeZahlenImText("Im Geschäftsjahr 2026 …", s.liste)).toEqual([]);
    expect(fremdeZahlenImText("Seit 2019 …", s.liste)).toEqual(["2019"]);
  });
});

describe("Katalog", () => {
  it("Gliederung: nur bekannte Abschnitte, Datenlücken und Anhang immer am Ende", () => {
    expect(gliederung("CASHFLOWANALYSE", ["anhang", "cashflowRechenweg", "brief", "cashflowRechenweg"])).toEqual(["cashflowRechenweg", "datenluecken", "anhang"]);
    expect(standardGliederung("JAHRESBERICHT")[0]).toBe("aufEinenBlick");
    for (const a of Object.values(ANALYSEN)) for (const id of standardGliederung(a.art)) expect(t.analysen.abschnitte).toHaveProperty(id);
  });

  it("Zeitraum passend zur Art vorbelegt", () => {
    expect(standardZeitraum("JAHRESBERICHT", "2026-12-10")).toEqual({ von: "2025-01-01", bis: "2025-12-31" });
    expect(standardZeitraum("HALBJAHRESBERICHT", "2026-12-10")).toEqual({ von: "2026-01-01", bis: "2026-06-30" });
    expect(standardZeitraum("HALBJAHRESBERICHT", "2026-03-10")).toEqual({ von: "2025-01-01", bis: "2025-06-30" });
    expect(standardZeitraum("CASHFLOWANALYSE", "2026-12-10")).toEqual({ von: "2025-12-01", bis: "2026-11-30" });
    expect(standardZeitraum("JAHRESBERICHT", "2026-12-10", 7)).toEqual({ von: "2025-07-01", bis: "2026-06-30" });
    expect(vorperiode({ von: "2026-01-01", bis: "2026-06-30" })).toEqual({ von: "2025-01-01", bis: "2025-06-30" });
    expect(vorperiode({ von: "2024-01-01", bis: "2024-02-29" })).toEqual({ von: "2023-01-01", bis: "2023-02-28" });
  });
});
