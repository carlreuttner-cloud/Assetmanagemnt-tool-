import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { brauchtHistorie, kappungsgrenze, ueberGrenze } from "@/lib/kappungsgrenze";
import { demoAuslese, pruefeAuslese } from "@/lib/vertragsauslese";

describe("Kappungsgrenze (§ 558 Abs. 3 BGB)", () => {
  it("ohne Erhöhung im Drei-Jahres-Zeitraum: Ausgangsmiete = heutige Miete, +20 % und +15 %", () => {
    const k = kappungsgrenze({ aktuelleMiete: dezimal(800), beginn: "2018-01-01", letzteMieterhoehung: "2022-05-01", wirksamAb: "2027-03-01" });
    expect(k.art).toBe("berechnet");
    if (k.art !== "berechnet") return;
    expect(k.zeitraumAb).toBe("2024-03-01");
    expect(k.ausgangsmiete.toString()).toBe("800");
    expect(k.grenzen.map((g) => g.hoechstmiete.toFixed(2))).toEqual(["960.00", "920.00"]);
    expect(k.grenzen[0].spielraum.toFixed(2)).toBe("160.00");
    expect(ueberGrenze(k, dezimal(961))).toBe(true);
    expect(ueberGrenze(k, dezimal(960))).toBe(false);
  });

  it("Erhöhung im Zeitraum ohne Mieterliste: unbekannt, nichts geschätzt", () => {
    const k = kappungsgrenze({ aktuelleMiete: dezimal(900), beginn: "2018-01-01", letzteMieterhoehung: "2025-06-01", wirksamAb: "2026-09-01" });
    expect(k.art).toBe("unbekannt");
    expect(ueberGrenze(k, dezimal(2000))).toBeNull();
  });

  it("Erhöhung im Zeitraum: Ausgangsmiete aus der Mieterliste vor der Erhöhung; bisherige Steigerung zählt", () => {
    const k = kappungsgrenze({
      aktuelleMiete: dezimal(900),
      beginn: "2018-01-01",
      letzteMieterhoehung: "2025-06-01",
      wirksamAb: "2026-09-01",
      historie: [
        { stichtag: "2023-06-30", miete: dezimal(800), quelle: "Mieterliste 2023.xlsx" },
        { stichtag: "2025-12-31", miete: dezimal(900), quelle: "Mieterliste 2025.xlsx" },
      ],
    });
    expect(k.art).toBe("berechnet");
    if (k.art !== "berechnet") return;
    expect(k.herkunft).toBe("mieterliste");
    expect(k.ausgangsmiete.toString()).toBe("800");
    expect(k.bisherProzent!.toString()).toBe("12.5");
    expect(k.grenzen[0].spielraum.toFixed(2)).toBe("60.00");
    expect(k.grenzen[1].spielraum.toFixed(2)).toBe("20.00");
  });

  it("Mieterlisten werden nur bei Erhöhung im Zeitraum gebraucht (Fristen laden sie sonst nicht)", () => {
    const basis = { beginn: "2018-01-01", wirksamAb: "2027-03-01" };
    expect(brauchtHistorie({ ...basis, letzteMieterhoehung: null })).toBe(false);
    expect(brauchtHistorie({ ...basis, letzteMieterhoehung: "2023-06-01" })).toBe(false); // vor dem Zeitraum (ab 01.03.2024)
    expect(brauchtHistorie({ ...basis, letzteMieterhoehung: "2025-06-01" })).toBe(true);
    // ohne Bedarf ändert eine Historie das Ergebnis nicht
    const historie = [{ stichtag: "2022-01-31", miete: dezimal("500"), quelle: "Liste" }];
    const e = { ...basis, aktuelleMiete: dezimal("700"), letzteMieterhoehung: "2023-06-01" };
    expect(kappungsgrenze({ ...e, historie })).toEqual(kappungsgrenze(e));
  });

  it("junger Vertrag ohne Erhöhung: Anfangsmiete ist die Ausgangsmiete", () => {
    const k = kappungsgrenze({ aktuelleMiete: dezimal(1000), beginn: "2025-01-01", letzteMieterhoehung: null, wirksamAb: "2026-04-01" });
    expect(k.art === "berechnet" && k.ausgangsmiete.toString()).toBe("1000");
  });
});

describe("Gutachten auslesen (Beispielauslese ohne KI)", () => {
  it("findet Bodenwert und Gebäudewert mit Fundstelle", () => {
    const seiten = ["Wertermittlung\nBodenwert: 1.250.000,00 EUR\nGebäudeertragswert: 3.750.000,00 EUR\nVerkehrswert: 5.000.000 EUR"];
    const e = pruefeAuslese(demoAuslese("GUTACHTEN", seiten), "GUTACHTEN", seiten, false);
    const wert = (feld: string) => e.vorschlaege.find((v) => v.feld === feld)?.wert;
    expect(wert("bodenwert")).toBe("1250000");
    expect(wert("gebaeudewert")).toBe("3750000");
    expect(wert("verkehrswert")).toBe("5000000");
    expect(e.covenants).toEqual([]);
  });
});
