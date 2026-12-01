import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { gruppenKennzahlen, hausKennzahlen, type HausDaten } from "@/lib/kennzahlen";
import { nurLesend, type Rechte } from "@/lib/auth/rechte";
import { RELATIONEN_GRAPH } from "@/lib/db/relationen";
import { STAND_MODELLE, standBedingung, standGrenze, standInAuswahl } from "@/lib/db/stand";
import { gueltigerStand, standDifferenz, standSchnellwahl } from "@/lib/stand";
import { vergleichsZeilen } from "@/lib/stand-vergleich";
import { relationenDatei } from "../scripts/relationen-erzeugen.mjs";

describe("Stand zum: Auswahl des Stichtags", () => {
  it("nur gültige Tage in der Vergangenheit zählen, alles andere heißt heute", () => {
    expect(gueltigerStand("2025-12-31", "2026-12-01")).toBe("2025-12-31");
    expect(gueltigerStand("2026-12-01", "2026-12-01")).toBeNull();
    expect(gueltigerStand("2027-01-01", "2026-12-01")).toBeNull();
    expect(gueltigerStand("31.12.2025", "2026-12-01")).toBeNull();
    expect(gueltigerStand("2025-02-30", "2026-12-01")).toBeNull();
    expect(gueltigerStand("1900-01-01", "2026-12-01")).toBeNull();
    expect(gueltigerStand(undefined, "2026-12-01")).toBeNull();
  });

  it("Schnellwahl: letztes Monats-, Quartals- und Jahresende", () => {
    expect(standSchnellwahl("2026-12-01").map((x) => x.datum)).toEqual(["2026-11-30", "2026-09-30", "2025-12-31", "2024-12-31"]);
    expect(standSchnellwahl("2026-11-30").map((x) => x.datum)).toEqual(["2026-10-31", "2026-09-30", "2025-12-31", "2024-12-31"]);
    expect(standSchnellwahl("2026-01-15").map((x) => x.datum)).toEqual(["2025-12-31", "2025-12-31", "2025-12-31", "2024-12-31"]);
    expect(standSchnellwahl("2024-03-31").map((x) => x.datum)).toEqual(["2024-02-29", "2023-12-31", "2023-12-31", "2022-12-31"]);
  });

  it("Differenz bleibt unbekannt, wenn ein Wert fehlt", () => {
    expect(standDifferenz(null, dezimal(5))).toBeNull();
    expect(standDifferenz(dezimal(5), null)).toBeNull();
    const d = standDifferenz(dezimal(200), dezimal(250))!;
    expect(d.absolut.toFixed()).toBe("50");
    expect(d.prozent?.toFixed()).toBe("25");
    expect(standDifferenz(dezimal(0), dezimal(10))?.prozent).toBeNull();
  });
});

describe("Stand zum: Datenbankschicht", () => {
  it("Bedingung je Modell: bis zum Stichtag, ohne Datum nur wo vorgesehen", () => {
    const bis = { lte: standGrenze("2025-12-31") };
    expect(standBedingung("Verkehrswert", "2025-12-31")).toEqual({ stichtag: bis });
    expect(standBedingung("Mietverhaeltnis", "2025-12-31")).toEqual({ beginn: bis });
    expect(standBedingung("Haus", "2025-12-31")).toEqual({ OR: [{ kaufdatum: null }, { kaufdatum: bis }] });
    expect(standBedingung("Gesellschaft", "2025-12-31")).toBeUndefined();
    expect(standGrenze("2025-12-31").toISOString()).toBe("2025-12-31T23:59:59.999Z");
  });

  it("jedes Modell mit Wertdatum gibt es im Schema mit diesem Feld", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    for (const [modell, { feld }] of Object.entries(STAND_MODELLE)) {
      const rumpf = schema.match(new RegExp(`^model ${modell} \\{([\\s\\S]*?)^\\}`, "m"))?.[1] ?? "";
      expect(rumpf, modell).toMatch(new RegExp(`^\\s+${feld}\\s+DateTime`, "m"));
    }
  });

  it("mitgeladene Listen werden gefiltert, auch verschachtelt und in _count", () => {
    const bis = { lte: standGrenze("2025-12-31") };
    const aus = standInAuswahl(
      {
        where: { id: "g" },
        select: {
          name: true,
          haeuser: { where: { ort: "Kiel" }, select: { verkehrswerte: true, einheiten: { select: { mietverhaeltnisse: { select: { sollMiete: true } } } }, _count: { select: { gutachten: true } } } },
          kredite: { include: { salden: true, buchungen: { orderBy: { datum: "desc" } } } },
        },
      },
      "Gesellschaft",
      "2025-12-31",
    ) as { where: unknown; select: Record<string, never> };
    const s = aus.select as Record<string, { where?: unknown; select?: Record<string, never>; include?: Record<string, never> }>;
    expect(aus.where).toEqual({ id: "g" });
    expect(s.name).toBe(true);
    expect(s.haeuser.where).toEqual({ AND: [{ ort: "Kiel" }, { OR: [{ kaufdatum: null }, { kaufdatum: bis }] }] });
    const h = s.haeuser.select as Record<string, { where?: unknown; select?: Record<string, { where?: unknown; select?: Record<string, { where?: unknown }> }> }>;
    expect(h.verkehrswerte).toEqual({ where: { stichtag: bis } });
    expect(h.einheiten.where).toBeUndefined();
    expect(h.einheiten.select?.mietverhaeltnisse.where).toEqual({ beginn: bis });
    expect(h._count.select?.gutachten).toEqual({ where: { stichtag: bis } });
    const k = s.kredite as { where?: unknown; include: Record<string, { where?: unknown; orderBy?: unknown }> };
    expect(k.where).toEqual({ OR: [{ auszahlungsdatum: null }, { auszahlungsdatum: bis }] });
    expect(k.include.salden).toEqual({ where: { OR: [{ stichtag: null }, { stichtag: bis }] } });
    expect(k.include.buchungen).toEqual({ orderBy: { datum: "desc" }, where: { datum: bis } });
  });

  it("gleichnamige Relationen folgen dem Modell: Kredit.haeuser ist die Zuordnung, nicht das Haus", () => {
    const aus = standInAuswahl({ include: { haeuser: { include: { haus: true } } } }, "Kredit", "2025-12-31") as { include: { haeuser: unknown } };
    expect(aus.include.haeuser).toEqual({ include: { haus: true } });
    expect(RELATIONEN_GRAPH.Gesellschaft.haeuser).toBe("Haus[]");
  });

  it("die erzeugte Relationsliste passt zum Schema", () => {
    expect(readFileSync("src/lib/db/relationen.ts", "utf8")).toBe(relationenDatei(readFileSync("prisma/schema.prisma", "utf8")));
  });

  it("in der Stichtags-Ansicht ist nichts änderbar, Bereiche und Umfang bleiben", () => {
    const rechte: Rechte = { admin: true, bereiche: { uebersicht: "schreiben", haeuser: "schreiben", benutzerverwaltung: "schreiben" }, reiterAus: [], hausverwaltungsdetails: true, dokumenttypen: "alle", alleDaten: true, nurLesen: false };
    const r = nurLesend(rechte);
    expect(r.nurLesen).toBe(true);
    expect(r.bereiche).toEqual({ uebersicht: "lesen", haeuser: "lesen", benutzerverwaltung: "lesen" });
    expect(r.alleDaten).toBe(true);
    expect(rechte.bereiche.haeuser).toBe("schreiben");
  });
});

describe("Stand zum: Kennzahlen und Vergleich", () => {
  const haus = (extra: Partial<HausDaten> = {}, mv: object = {}): HausDaten => ({
    id: "h1",
    gesellschaftId: "g1",
    kaufpreis: dezimal(1000000),
    kaufdatum: "2020-01-01",
    verkehrswerte: [
      { stichtag: "2024-12-31", wert: dezimal(1200000) },
      { stichtag: "2025-12-31", wert: dezimal(1300000) },
    ],
    einheiten: [{ id: "e1", art: "WOHNUNG", flaeche: dezimal(80), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-02-01", ende: null, sollMiete: dezimal(1000), istMiete: dezimal(1000), rueckstand: dezimal(0), ...mv }] }],
    ...extra,
  });

  it("zum Stichtag gilt der letzte bis dahin gültige Verkehrswert; davor ist er unbekannt", () => {
    expect(hausKennzahlen(haus(), [], [], "2025-06-30").verkehrswert.toFixed()).toBe("1200000");
    expect(hausKennzahlen(haus(), [], [], "2026-06-30").verkehrswert.toFixed()).toBe("1300000");
    const frueh = hausKennzahlen(haus(), [], [], "2023-06-30");
    expect(frueh.luecken.verkehrswert.fehlend).toBe(1);
    expect(frueh.mietrendite).toBeNull();
  });

  it("Miete ohne Mieterliste zum Stichtag ist unbekannt, nicht die heutige und nicht 0", () => {
    const k = hausKennzahlen(haus({}, { mieteUnbekannt: true }), [], [], "2025-06-30");
    expect(k.sollMonat.toFixed()).toBe("0");
    expect(k.luecken.miete).toMatchObject({ bekannt: 0, fehlend: 1 });
    expect(k.bruttoanfangsrendite).toBeNull();
    expect(k.leerstandQuote?.toFixed()).toBe("0");
    const mit = hausKennzahlen(haus({}, { sollMiete: dezimal(900), istMiete: dezimal(900), mieteStand: "2025-06-30" }), [], [], "2025-06-30");
    expect(mit.sollMonat.toFixed()).toBe("900");
    expect(mit.luecken.miete).toMatchObject({ bekannt: 1, fehlend: 0, von: "2025-06-30" });
  });

  it("Vergleich: Differenz B − A, unbekannt bleibt unbekannt", () => {
    const a = gruppenKennzahlen([haus()], [], [], "2024-12-31");
    const b = gruppenKennzahlen([haus()], [], [], "2025-12-31");
    const z = Object.fromEntries(vergleichsZeilen(a, b).map((x) => [x.schluessel, x]));
    expect(z.verkehrswert.a.wert?.toFixed()).toBe("1200000");
    expect(z.verkehrswert.differenz?.absolut.toFixed()).toBe("100000");
    expect(z.verkehrswert.differenz?.prozent?.toFixed(2)).toBe("8.33");
    expect(z.sollJahr.differenz?.absolut.toFixed()).toBe("0");
    // keine Kredite: Restschuld 0 und vollständig, LTV 0 %
    expect(z.restschuld.a.wert?.toFixed()).toBe("0");
    const frueh = Object.fromEntries(vergleichsZeilen(gruppenKennzahlen([haus()], [], [], "2023-12-31"), b).map((x) => [x.schluessel, x]));
    expect(frueh.verkehrswert.a.wert).toBeNull();
    expect(frueh.verkehrswert.differenz).toBeNull();
    expect(frueh.eigenkapital.differenz).toBeNull();
    const ohneMiete = Object.fromEntries(vergleichsZeilen(gruppenKennzahlen([haus({}, { mieteUnbekannt: true })], [], [], "2024-12-31"), b).map((x) => [x.schluessel, x]));
    expect(ohneMiete.sollMonat.a.wert).toBeNull();
    expect(ohneMiete.sollMonat.differenz).toBeNull();
  });
});
