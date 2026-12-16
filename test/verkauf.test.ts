import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { bedingungInAuswahl, bestandBedingung, hausImBestand, leseBedingung, standGrenze } from "@/lib/db/stand";
import { istVerkauft, summeErgebnisse, verkaufKennzahlen, type VerkaufEingabe } from "@/lib/verkauf";

const basis: VerkaufEingabe = {
  kaufdatum: "2016-04-01",
  kaufpreis: dezimal(2_000_000),
  kaufnebenkosten: dezimal(120_000),
  verkaufsdatum: "2023-07-01",
  verkaufspreis: dezimal(2_600_000),
  verkaufskosten: dezimal(93_600),
  kreditabloese: dezimal(1_100_000),
  vorfaelligkeit: dezimal(41_800),
  investitionen: dezimal(70_000),
  verkehrswert: { wert: dezimal(2_500_000), stichtag: "2022-12-31" },
  miete: { sollMonat: dezimal(10_000), unvollstaendig: false, stichtag: "2023-06-30" },
};

describe("Verkaufte Häuser: Kennzahlen", () => {
  it("rechnet Ergebnis, Faktor, Abweichung, Zufluss und Wertänderung aus den Ausgangsdaten", () => {
    const k = verkaufKennzahlen(basis);
    expect(k.einsatz.wert!.toFixed(2)).toBe("2190000.00");
    expect(k.nettoerloes.wert!.toFixed(2)).toBe("2506400.00");
    expect(k.gewinn.wert!.toFixed(2)).toBe("316400.00");
    expect(k.faktor.wert!.toFixed(4)).toBe("21.6667");
    expect(k.abweichungVerkehrswert.wert!.toFixed(2)).toBe("4.00");
    expect(k.zufluss.wert!.toFixed(2)).toBe("1364600.00");
    expect(k.haltedauer.wert!.toFixed(2)).toBe("7.25");
    // (2,6 ÷ 2,0)^(1 ÷ 7,25) − 1 ≈ 3,69 % p. a.
    expect(k.wertaenderungPa.wert!.toFixed(2)).toBe("3.69");
  });

  it("fehlende Ausgangsdaten bleiben unbekannt und werden genannt, nie als 0 gerechnet", () => {
    const k = verkaufKennzahlen({ ...basis, kreditabloese: null, kaufnebenkosten: null, verkehrswert: null, miete: null });
    expect(k.zufluss).toEqual({ wert: null, fehlt: ["kreditabloese"] });
    expect(k.gewinn).toEqual({ wert: null, fehlt: ["kaufnebenkosten"] });
    expect(k.abweichungVerkehrswert.fehlt).toEqual(["verkehrswert"]);
    expect(k.faktor.fehlt).toEqual(["miete"]);
    // Kreditablöse 0 = lastenfrei, das ist ein Wert
    expect(verkaufKennzahlen({ ...basis, kreditabloese: dezimal(0), vorfaelligkeit: dezimal(0) }).zufluss.wert!.toFixed(0)).toBe("2506400");
  });

  it("Summe über Verkäufe ist bei Lücken unvollständig", () => {
    const s = summeErgebnisse([{ wert: dezimal(10), fehlt: [] }, { wert: null, fehlt: ["verkaufspreis"] }]);
    expect(s.wert!.toFixed()).toBe("10");
    expect(s.unvollstaendig).toBe(true);
    expect(summeErgebnisse([]).wert).toBeNull();
  });

  it("verkauft ab dem Tag des Übergangs", () => {
    expect(istVerkauft("2023-07-01", "2023-06-30")).toBe(false);
    expect(istVerkauft("2023-07-01", "2023-07-01")).toBe(true);
    expect(istVerkauft(null, "2030-01-01")).toBe(false);
  });
});

describe("Verkaufte Häuser: Bestand in der Datenbankschicht", () => {
  const h = { OR: [{ verkaufsdatum: null }, { verkaufsdatum: { gt: standGrenze("2026-12-16") } }] };

  it("blendet verkaufte Häuser samt Einheiten, Verträgen, Mieterlisten und Policen aus; Werte und Dokumente am Haus bleiben", () => {
    expect(hausImBestand("2026-12-16")).toEqual(h);
    expect(bestandBedingung("Haus", "2026-12-16")).toEqual(h);
    expect(bestandBedingung("Einheit", "2026-12-16")).toEqual({ haus: h });
    expect(bestandBedingung("Mietverhaeltnis", "2026-12-16")).toEqual({ einheit: { haus: h } });
    expect(bestandBedingung("Versicherung", "2026-12-16")).toEqual({ OR: [{ hausId: null }, { haus: h }] });
    expect(bestandBedingung("Mieterstand", "2026-12-16")).toEqual({ haus: h });
    expect(bestandBedingung("MieterstandZeile", "2026-12-16")).toEqual({ stand: { haus: h } });
    for (const m of ["Verkehrswert", "Gutachten", "Bewirtschaftungskosten", "Dokument", "Kredit"]) expect(bestandBedingung(m, "2026-12-16"), m).toBeUndefined();
  });

  it("Stichtag und Bestand gelten zusammen; in der Stichtags-Ansicht zählt der Verkauf zum Stichtag", () => {
    const bis = { lte: standGrenze("2022-12-31") };
    expect(leseBedingung("Haus", { stand: "2022-12-31", bestandAm: "2022-12-31" })).toEqual({
      AND: [{ OR: [{ kaufdatum: null }, { kaufdatum: bis }] }, { OR: [{ verkaufsdatum: null }, { verkaufsdatum: { gt: standGrenze("2022-12-31") } }] }],
    });
    expect(leseBedingung("Haus", {})).toBeUndefined();
    expect(leseBedingung("Gesellschaft", { bestandAm: "2026-12-16" })).toBeUndefined();
  });

  it("mitgeladene Häuser einer Gesellschaft und deren Einheiten werden gefiltert", () => {
    const aus = bedingungInAuswahl({ include: { haeuser: { include: { einheiten: true } } } }, "Gesellschaft", (m) => bestandBedingung(m, "2026-12-16")) as {
      include: { haeuser: { where: unknown; include: { einheiten: { where: unknown } } } };
    };
    expect(aus.include.haeuser.where).toEqual(h);
    expect(aus.include.haeuser.include.einheiten.where).toEqual({ haus: h });
  });
});
