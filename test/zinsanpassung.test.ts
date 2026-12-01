import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { zinssatz, type KreditDaten, type ReferenzWert } from "@/lib/kredit";
import { sammleFristen, type FristEingabe } from "@/lib/fristen";
import { anpassungsTermin, laufzeitAusReferenz, zinsanpassungPrognose } from "@/lib/zinsanpassung";
import { ermittleWarnungen } from "@/lib/warnungen";

const REF: ReferenzWert[] = [
  { referenz: "3M-EURIBOR", stichtag: "2026-08-01", satz: dezimal("2.10") },
  { referenz: "3M-EURIBOR", stichtag: "2026-09-01", satz: dezimal("2.00") },
  { referenz: "3M-EURIBOR", stichtag: "2026-11-01", satz: dezimal("2.40") },
];

function kredit(teil: Partial<KreditDaten> = {}): KreditDaten {
  return {
    id: "V1",
    gesellschaftId: "G1",
    bezeichnung: "Variables Darlehen",
    zinsArt: "VARIABEL",
    sollzins: null,
    referenzzins: "3M-EURIBOR",
    marge: dezimal("1.80"),
    zinsFloor: dezimal(0),
    zinsanpassungMonate: 3,
    zinsanpassungAb: "2020-03-01",
    ursprungsbetrag: dezimal(1_200_000),
    auszahlungsdatum: "2020-02-15",
    zinsbindungBis: null,
    laufzeitBis: "2030-01-31",
    zahlweise: "MONATLICH",
    tilgungsart: "RATENTILGUNG",
    anfaenglicheTilgung: dezimal(1),
    ratenbetrag: dezimal(1000),
    haeuser: [],
    buchungen: [],
    salden: [{ stichtag: "2026-10-31", art: "DARLEHEN", betrag: dezimal(1_000_000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
    tilgungsplaene: [],
    ...teil,
  };
}

describe("Zinsanpassung: Termine", () => {
  it("leitet den Abstand aus dem Referenzzins ab, wenn er nicht erfasst ist", () => {
    expect(laufzeitAusReferenz("3M-EURIBOR")).toBe(3);
    expect(laufzeitAusReferenz("6M EURIBOR")).toBe(6);
    expect(laufzeitAusReferenz("EURIBOR")).toBeNull();
    const t = anpassungsTermin(kredit({ zinsanpassungMonate: null, zinsanpassungAb: null }), "2026-12-01").termin!;
    expect(t.monate).toBe(3);
    expect(t.intervallHerkunft).toBe("referenz");
    expect(t.terminHerkunft).toBe("auszahlung");
    expect(t.naechste).toBe("2027-02-15");
    expect(t.letzte).toBe("2026-11-15");
  });

  it("findet den nächsten Termin ab dem Stichtag laut Vertrag", () => {
    const t = anpassungsTermin(kredit(), "2026-12-01").termin!;
    expect(t.naechste).toBe("2026-12-01");
    expect(t.letzte).toBe("2026-09-01");
    expect(anpassungsTermin(kredit(), "2026-12-02").termin!.naechste).toBe("2027-03-01");
  });

  it("ist unbekannt ohne Abstand und ohne Termin, statt zu schätzen", () => {
    const r = anpassungsTermin(kredit({ referenzzins: "EURIBOR", zinsanpassungMonate: null, zinsanpassungAb: null, auszahlungsdatum: null }), "2026-12-01");
    expect(r.termin).toBeNull();
    expect(r.fehlt).toEqual(["intervall", "termin"]);
    expect(anpassungsTermin(kredit({ zinsArt: "FEST" }), "2026-12-01")).toEqual({ termin: null, fehlt: [] });
  });
});

describe("Zinsanpassung: Prognose zum heutigen Referenzzins", () => {
  it("rechnet aktuellen Satz aus dem Fixing, neuen aus dem heutigen Referenzzins", () => {
    const p = zinsanpassungPrognose(kredit(), REF, "2026-11-20");
    expect(p.termin?.naechste).toBe("2026-12-01");
    expect(p.referenzLetzte?.satz.toFixed(2)).toBe("2.00");
    expect(p.satzAktuell?.satz.toFixed(2)).toBe("3.80");
    expect(p.satzNeu?.satz.toFixed(2)).toBe("4.20");
    // 1.000.000 × 3,80 % ÷ 12 = 3.166,67; × 4,20 % ÷ 12 = 3.500,00
    expect(p.zinsAktuell?.toFixed(2)).toBe("3166.67");
    expect(p.zinsNeu?.toFixed(2)).toBe("3500.00");
    expect(p.rateAktuell?.toFixed(2)).toBe("4166.67");
    expect(p.rateNeu?.toFixed(2)).toBe("4500.00");
    expect(p.veraenderungRate?.toFixed(2)).toBe("333.33");
    expect(p.veraenderungZinsJahr?.toFixed(2)).toBe("3999.96");
  });

  it("wendet den Floor auf den Referenzzins an", () => {
    const negativ: ReferenzWert[] = [{ referenz: "3M-EURIBOR", stichtag: "2026-11-01", satz: dezimal("-0.30") }];
    expect(zinsanpassungPrognose(kredit({ zinsFloor: dezimal("0.50") }), negativ, "2026-11-20").satzNeu?.satz.toFixed(2)).toBe("2.30");
    // ohne erfassten Floor die übliche Untergrenze 0 % (wie bisher)
    const ohne = zinsanpassungPrognose(kredit({ zinsFloor: null }), negativ, "2026-11-20");
    expect(ohne.satzNeu?.satz.toFixed(2)).toBe("1.80");
    expect(ohne.floorErfasst).toBe(false);
    expect(zinssatz(kredit({ zinsFloor: dezimal("0.50") }), negativ, "2026-11-20")?.toFixed(2)).toBe("2.30");
  });

  it("lässt bei Annuität die Rate gleich und zeigt die Zinslast", () => {
    const p = zinsanpassungPrognose(kredit({ tilgungsart: "ANNUITAET", ratenbetrag: dezimal(5000) }), REF, "2026-11-20");
    expect(p.rateAktuell?.toFixed(2)).toBe("5000.00");
    expect(p.rateNeu?.toFixed(2)).toBe("5000.00");
    expect(p.veraenderungRate?.toFixed(2)).toBe("0.00");
    expect(p.veraenderungZinsJahr?.greaterThan(0)).toBe(true);
  });

  it("ist ohne belegte Restschuld unbekannt", () => {
    const p = zinsanpassungPrognose(kredit({ salden: [] }), REF, "2026-11-20");
    expect(p.zinsNeu).toBeNull();
    expect(p.fehlt).toContain("restschuld");
    expect(p.satzNeu?.satz.toFixed(2)).toBe("4.20");
  });
});

describe("Zinsanpassung in Fristenkalender und Arbeitsliste", () => {
  it("erscheint als Hinweis, wenn der Termin in den nächsten 90 Tagen liegt", () => {
    const w = ermittleWarnungen([], [kredit()], [], REF, "2026-11-20");
    expect(w.find((x) => x.art === "zinsanpassung")).toMatchObject({ datum: "2026-12-01", stufe: "mittel" });
    expect(ermittleWarnungen([], [kredit({ zinsanpassungMonate: 12, zinsanpassungAb: "2020-06-01" })], [], REF, "2026-11-20").some((x) => x.art === "zinsanpassung")).toBe(false);
  });

  it("steht als Frist im Kalender bzw. als Lücke, wenn der Termin unbekannt ist", () => {
    const basis: FristEingabe["kredite"][number] = { id: "V1", bezeichnung: "Var", gesellschaftId: "G1", gesellschaft: "G", zinsArt: "VARIABEL", zinsbindungBis: null, laufzeitBis: null };
    const texte = { grundZinsbindung: "", grundKreditende: "", grundMietende: "", grundMieterhoehung: "", basisLetzte: "", basisBeginn: "", gewerbe: "", grundZinsanpassung: "{referenz} alle {monate}", zinsanpassungOhneTermin: "fehlt: {fehlt}" };
    const { fristen, luecken } = sammleFristen(
      { kredite: [{ ...basis, zinsanpassung: { naechste: "2026-12-01", referenz: "3M-EURIBOR", marge: "1,80 %", monate: 3, herkunft: "laut Vertrag" } }, { ...basis, id: "V2", zinsanpassung: { fehlt: "Abstand" } }], mietverhaeltnisse: [] },
      "2026-11-20",
      null,
      texte,
      (d) => d,
    );
    expect(fristen).toEqual([expect.objectContaining({ art: "zinsanpassung", datum: "2026-12-01", grundlage: "3M-EURIBOR alle 3", href: "/zinsanpassungen#kredit-V1" })]);
    expect(luecken).toEqual([expect.objectContaining({ art: "zinsanpassung", grund: "fehlt: Abstand" })]);
  });
});
