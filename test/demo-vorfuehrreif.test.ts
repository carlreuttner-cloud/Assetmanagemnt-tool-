import { describe, expect, it } from "vitest";
import { vorjahresvergleich, type BewertungsHaus, type GutachtenWert } from "@/lib/bewertung";
import { nachWichtigkeit } from "@/lib/fristen";
import { dezimal } from "@/lib/geld";
import type { Bewegung } from "@/lib/kapitalkonto";
import { adressen, entwuerfeJeHausverwaltung, pruefeEmpfaenger, type AnfragePosten, type Vorlage } from "@/lib/mailversand";
import { renditeInklNav } from "@/lib/rendite";

const g = (id: string, hausId: string, stichtag: string, wert: number, boden: number | null = null): GutachtenWert => ({
  id, hausId, stichtag, verkehrswert: dezimal(wert), bodenwert: boden === null ? null : dezimal(boden), gebaeudewert: null, gutachter: "Test",
});

describe("Bewertung: Veränderung zum Vorjahr", () => {
  it("vergleicht nur Häuser mit Wert in beiden Jahren und zählt die übrigen", () => {
    const haeuser: BewertungsHaus[] = [
      { hausId: "a", kaufdatum: "2015-01-01", gutachten: [g("1", "a", "2024-12-31", 1000, 200), g("2", "a", "2025-12-31", 1100, 250)], marktwerte: [] },
      { hausId: "b", kaufdatum: "2025-06-01", gutachten: [g("3", "b", "2025-12-31", 5000, 1000)], marktwerte: [] },
    ];
    const v = vorjahresvergleich(haeuser, "2024-12-31", "2025-12-31")!;
    expect(v.wert?.vorjahr.toString()).toBe("1000");
    expect(v.wert?.aktuell.toString()).toBe("1100");
    expect(v.wert?.differenz.toString()).toBe("100");
    expect(v.wert?.prozent?.toString()).toBe("10");
    expect(v.wert?.haeuser).toBe(1);
    expect(v.wert?.ohneVergleich).toBe(1);
    expect(v.bodenwert?.differenz.toString()).toBe("50");
    expect(v.gebaeudewert?.vorjahr.toString()).toBe("800");
    expect(v.gebaeudewert?.aktuell.toString()).toBe("850");
  });

  it("bleibt ohne Vorjahreswert leer statt 0", () => {
    const v = vorjahresvergleich([{ hausId: "a", kaufdatum: null, gutachten: [g("1", "a", "2025-12-31", 1000)], marktwerte: [] }], "2024-12-31", "2025-12-31")!;
    expect(v.wert).toBeNull();
    expect(v.bodenwert).toBeNull();
  });
});

describe("Investorenrendite inkl. NAV", () => {
  const b = (art: Bewegung["art"], datum: string, betrag: string): Bewegung => ({ art, datum, betrag: dezimal(betrag) });
  it("setzt den NAV-Anteil als Rückfluss am Stichtag an", () => {
    const r = renditeInklNav([b("EINLAGE", "2025-01-01", "1000")], "2026-01-01", dezimal(1100));
    expect(r.multiple?.toString()).toBe("1.1");
    expect(r.irr?.toNumber()).toBeCloseTo(10, 1);
  });
  it("setzt einen negativen NAV-Anteil mit 0 an", () => {
    const r = renditeInklNav([b("EINLAGE", "2025-01-01", "1000"), b("AUSSCHUETTUNG", "2025-12-31", "100")], "2026-01-01", dezimal(-50));
    expect(r.restwert.toString()).toBe("0");
    expect(r.multiple?.toString()).toBe("0.1");
  });
});

describe("Fristen nach Wichtigkeit", () => {
  it("Finanzierung vor Mietverträgen, dann nach Datum", () => {
    const l = nachWichtigkeit([
      { art: "mietende" as const, datum: "2026-12-01", titel: "a" },
      { art: "mietrueckstand" as const, datum: "2026-10-31", titel: "b" },
      { art: "zinsbindung" as const, datum: "2027-06-30", titel: "c" },
      { art: "zinsbindung" as const, datum: "2027-01-31", titel: "d" },
    ]);
    expect(l.map((x) => x.titel)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("Mailversand an Hausverwaltungen", () => {
  const vorlage: Vorlage = { betreff: "Rückstände ({anzahl})", text: "{anrede}\n{liste}\n{absender}, {mandant}", zeile: "- {mieter}, {einheit}, {haus}: {detail}", anredeMitName: "Hallo {name},", anredeOhneName: "Guten Tag," };
  const hv = { id: "hv1", name: "HV Nord", ansprechpartner: "Frau Beispiel", email: "nord@hv.example" };
  const p = (id: string, haus: string, verwaltung: AnfragePosten["hausverwaltung"]): AnfragePosten => ({ mietverhaeltnisId: id, mieter: `M${id}`, einheit: "WE 1", haus, detail: "Rückstand 1.000 €", hausverwaltung: verwaltung });

  it("fasst je Hausverwaltung eine Mail zusammen", () => {
    const e = entwuerfeJeHausverwaltung([p("1", "B-Haus", hv), p("2", "A-Haus", hv), p("3", "C-Haus", null)], vorlage, { name: "CR Admin", mandant: "CR Demo" });
    expect(e).toHaveLength(2);
    expect(e[0].hausverwaltung).toBe("HV Nord");
    expect(e[0].an).toBe("nord@hv.example");
    expect(e[0].betreff).toBe("Rückstände (2)");
    expect(e[0].mietverhaeltnisIds).toEqual(["2", "1"]);
    expect(e[0].text).toContain("Hallo Frau Beispiel,");
    expect(e[1].ohneAdresse).toBe(true);
    expect(e[1].an).toBe("");
  });

  it("sperrt Investoren als Empfänger und prüft Adressen", () => {
    const investoren = new Set(["investor@example.com"]);
    expect(pruefeEmpfaenger("nord@hv.example", "Investor@Example.com", investoren)).toEqual({ art: "investor", adressen: ["investor@example.com"] });
    expect(pruefeEmpfaenger("", null, investoren)).toEqual({ art: "keiner" });
    expect(pruefeEmpfaenger("kein-at", null, investoren)).toEqual({ art: "ungueltig", adressen: ["kein-at"] });
    expect(pruefeEmpfaenger("nord@hv.example; b@hv.example", "nord@hv.example", investoren)).toEqual({ an: ["nord@hv.example", "b@hv.example"], cc: [] });
    expect(adressen("A@B.de, a@b.de").gueltig).toEqual(["a@b.de"]);
  });
});
