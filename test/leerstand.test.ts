import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { aktuelleLeerstaende, brauchtVermietetZeilen, ehemaligeLeerstaende, summeImZeitraum, type LeerEinheit } from "@/lib/leerstand";

const mv = (id: string, beginn: string, ende: string | null, soll: number, anfang?: number) => ({ id, mieter: `M-${id}`, beginn, ende, sollMiete: dezimal(soll), anfangsmiete: anfang ? dezimal(anfang) : null });
const einheit = (id: string, art: LeerEinheit["art"], flaeche: number, mvs: LeerEinheit["mietverhaeltnisse"], extra: Partial<LeerEinheit> = {}): LeerEinheit => ({
  id, hausId: "H1", bezeichnung: id, art, flaeche: dezimal(flaeche), erwarteteMiete: null, mietverhaeltnisse: mvs, staende: [], ...extra,
});
const STICHTAG = "2026-11-30";

const leer = einheit("W1", "WOHNUNG", 80, [mv("a", "2015-01-01", "2026-06-30", 800)], {
  erwarteteMiete: dezimal(1040),
  staende: [{ stichtag: "2025-12-31", quelle: "Liste 2025", leer: false, art: "WOHNUNG", flaeche: dezimal(75), sollMiete: dezimal(800), beginn: "2015-01-01" }],
});
const vermietet1 = einheit("W2", "WOHNUNG", 100, [mv("b", "2020-01-01", null, 1200)]);
const vermietet2 = einheit("W3", "WOHNUNG", 50, [mv("c", "2021-01-01", null, 500)]);
const gewerbe = einheit("G1", "GEWERBE", 200, [mv("d", "2021-01-01", null, 4000)]);

describe("Aktuelle Leerstände", () => {
  const [x] = aktuelleLeerstaende([leer, vermietet1, vermietet2, gewerbe], STICHTAG);

  it("zeigt die Vormiete mit Nutzung und Fläche laut Mieterliste", () => {
    expect(x.vormiete?.sollMiete?.toString()).toBe("800");
    expect(x.vormiete?.flaeche?.toString()).toBe("75");
    expect(x.vormiete?.flaecheQuelle.art).toBe("mieterliste");
    expect(x.vormiete?.mieteJeM2?.toFixed(4)).toBe("10.6667");
  });

  it("vergleicht die geplante Soll-Miete je m² mit Vormiete und Hausdurchschnitt gleicher Nutzung", () => {
    expect(x.sollJeM2?.toString()).toBe("13");
    // Haus: (1200 + 500) / 150 m² = 11,33 €/m², Gewerbe zählt nicht mit
    expect(x.haus.jeM2?.toFixed(4)).toBe("11.3333");
    expect(x.haus.einheiten).toBe(2);
    expect(x.gegenHaus?.toFixed(1)).toBe("14.7");
    expect(x.gegenVormiete?.toFixed(3)).toBe("21.875");
  });

  it("ohne Vormiete und ohne erwartete Miete bleibt alles unbekannt", () => {
    const [y] = aktuelleLeerstaende([einheit("W9", "WOHNUNG", 60, [])], STICHTAG);
    expect(y.vormiete).toBeNull();
    expect(y.soll).toBeNull();
    expect(y.haus.jeM2).toBeNull();
  });
});

describe("Ehemalige Leerstände", () => {
  it("findet Lücken zwischen Mietverträgen mit Anfangsmiete der Neuvermietung", () => {
    const e = einheit("W1", "WOHNUNG", 80, [mv("a", "2015-01-01", "2023-03-31", 700), mv("b", "2023-09-01", null, 950, 900)]);
    const [l] = ehemaligeLeerstaende(e, STICHTAG);
    expect(l.von).toBe("2023-04-01");
    expect(l.bis).toBe("2023-08-31");
    expect(l.monate).toBe(5);
    expect(l.quelle).toBe("mietvertraege");
    expect(l.nachmiete.miete.toString()).toBe("900");
    expect(l.nachmiete.mieteArt).toBe("anfangsmiete");
    expect(l.veraenderung?.toFixed(2)).toBe("28.57");
  });

  it("nimmt Leerstände aus alten Leerstandslisten („spätestens“), wenn kein Vormietvertrag erfasst ist", () => {
    const e = einheit("W1", "WOHNUNG", 80, [mv("b", "2024-05-01", null, 950)], {
      staende: [{ stichtag: "2023-12-31", quelle: "Leerstand 2023", leer: true, art: "WOHNUNG", flaeche: null, sollMiete: null, beginn: null }],
    });
    const [l] = ehemaligeLeerstaende(e, STICHTAG);
    expect(l.von).toBe("2023-12-31");
    expect(l.vonSpaetestens).toBe(true);
    expect(l.quelle).toBe("mieterliste");
    expect(l.nachmiete.mieteArt).toBe("heutigeSollMiete");
  });

  it("direkte Anschlussvermietung ist kein Leerstand", () => {
    const e = einheit("W1", "WOHNUNG", 80, [mv("a", "2015-01-01", "2023-03-31", 700), mv("b", "2023-04-01", null, 950)]);
    expect(ehemaligeLeerstaende(e, STICHTAG)).toEqual([]);
  });

  it("summiert Investitionen im Leerstandszeitraum", () => {
    const s = summeImZeitraum([{ datum: "2023-05-10", betrag: dezimal(12000) }, { datum: "2022-01-01", betrag: dezimal(500) }], "2023-04-01", "2023-08-31");
    expect(s.summe.toString()).toBe("12000");
    expect(s.anzahl).toBe(1);
  });
});

describe("brauchtVermietetZeilen (welche Mieterlisten-Zeilen der Lader holen muss)", () => {
  const mvz = (beginn: string, ende: string | null) => ({ id: beginn, mieter: "M", beginn, ende, sollMiete: dezimal(500) });
  it("durchgehend vermietet ohne leere Liste: nicht nötig", () => {
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", null)] }, false, "2026-06-30")).toBe(false);
    // nahtloser Mieterwechsel (Ende am Vortag des neuen Beginns) ist kein Leerstand
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", "2023-05-31"), mvz("2023-06-01", null)] }, false, "2026-06-30")).toBe(false);
  });
  it("leer zum Stichtag, Lücke zwischen zwei Mietverhältnissen oder leere Liste: nötig", () => {
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", "2026-03-31")] }, false, "2026-06-30")).toBe(true);
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [] }, false, "2026-06-30")).toBe(true);
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", "2023-05-31"), mvz("2023-09-01", null)] }, false, "2026-06-30")).toBe(true);
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", null)] }, true, "2026-06-30")).toBe(true);
  });
  it("„Stand zum“ in der Vergangenheit: es zählt der Stand an diesem Tag", () => {
    // am 31.12.2019 gab es das Mietverhältnis noch nicht → leer
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", null)] }, false, "2019-12-31")).toBe(true);
    // die spätere Lücke liegt nach dem Stichtag
    expect(brauchtVermietetZeilen({ mietverhaeltnisse: [mvz("2020-01-01", "2023-05-31"), mvz("2023-09-01", null)] }, false, "2022-12-31")).toBe(false);
  });
  it("liefert für jede Einheit mit Ergebnis in aktuelleLeerstaende/ehemaligeLeerstaende true", () => {
    const e = (mvs: ReturnType<typeof mvz>[]): LeerEinheit => ({ id: "e", hausId: "h", bezeichnung: "E", art: "WOHNUNG", flaeche: dezimal(50), erwarteteMiete: null, mietverhaeltnisse: mvs, staende: [] });
    const faelle = [[mvz("2020-01-01", null)], [mvz("2020-01-01", "2021-01-31"), mvz("2021-02-01", "2022-01-31"), mvz("2022-03-01", null)], [mvz("2020-01-01", "2024-01-31")], [mvz("2021-01-01", null), mvz("2020-01-01", "2020-06-30")]];
    for (const mvs of faelle)
      for (const stichtag of ["2019-06-30", "2020-09-30", "2021-06-30", "2022-02-15", "2026-06-30"]) {
        const einheit = e(mvs);
        const hatErgebnis = aktuelleLeerstaende([einheit], stichtag).length > 0 || ehemaligeLeerstaende(einheit, stichtag).length > 0;
        if (hatErgebnis) expect(brauchtVermietetZeilen(einheit, false, stichtag)).toBe(true);
      }
  });
});
