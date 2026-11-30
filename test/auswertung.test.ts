import { describe, expect, it } from "vitest";
import {
  faelligkeiten,
  hausStatus,
  klumpen,
  KLUMPEN_SCHWELLEN,
  matrixZeile,
  mietbruecke,
  strengsteGrenzen,
  vergleichDifferenz,
  verlauf,
  verlaufStichtage,
  verteilung,
  zinsSensitivitaet,
} from "@/lib/auswertung";
import { dezimal } from "@/lib/geld";
import { gruppenKennzahlen, type HausDaten } from "@/lib/kennzahlen";
import { restschuld } from "@/lib/kredit";
import type { Warnung } from "@/lib/warnungen";
import { erzeugePortfolio, STICHTAG } from "../prisma/testdaten/portfolio";
import { alsDaten } from "./hilfen/testportfolio";

const { haeuser, kredite } = alsDaten(erzeugePortfolio());

describe("Verlauf", () => {
  it("liefert Quartalsenden und zuletzt den Stichtag", () => {
    const tage = verlaufStichtage("2026-11-30", 1);
    expect(tage).toEqual(["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30", "2026-11-30"]);
  });

  it("am Stichtag entspricht der Verlauf den Gruppenkennzahlen", () => {
    const [p] = verlauf(haeuser, kredite, [], [STICHTAG]);
    const k = gruppenKennzahlen(haeuser, kredite, [], STICHTAG);
    expect(p.sollJahr?.toFixed(2)).toBe(k.sollJahr.toFixed(2));
    expect(p.ltv?.toFixed(4) ?? null).toBe(k.ltv?.toFixed(4) ?? null);
    expect(p.haeuser).toBe(haeuser.length);
  });

  it("zählt Häuser erst ab dem Kaufdatum und lässt fehlende Werte unbekannt statt 0", () => {
    const alt: HausDaten = { id: "a", gesellschaftId: "g", kaufpreis: null, kaufdatum: "2020-01-01", verkehrswerte: [{ stichtag: "2023-12-31", wert: dezimal(1_000_000) }], einheiten: [] };
    const neu: HausDaten = { id: "n", gesellschaftId: "g", kaufpreis: null, kaufdatum: "2025-03-01", verkehrswerte: [], einheiten: [] };
    const [vorKauf, nachKauf, frueh] = verlauf([alt, neu], [], [], ["2024-12-31", "2025-03-31", "2019-12-31"]);
    expect(vorKauf.haeuser).toBe(1);
    expect(vorKauf.verkehrswert?.toString()).toBe("1000000");
    expect(nachKauf.haeuser).toBe(2);
    expect(nachKauf.verkehrswert).toBeNull();
    expect(frueh.haeuser).toBe(0);
    expect(frueh.sollJahr).toBeNull();
  });
});

describe("Covenant-Grenzen", () => {
  it("nimmt die strengste Grenze und ignoriert Ausschüttungssperren", () => {
    const g = strengsteGrenzen([
      { kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: dezimal(75), folge: "COVENANT" },
      { kennzahl: "ltv ", vergleich: "HOECHSTENS", schwellenwert: dezimal(65), folge: "COVENANT" },
      { kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: dezimal("1.1"), folge: "COVENANT" },
      { kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: dezimal("1.3"), folge: "AUSSCHUETTUNGSSPERRE" },
      { kennzahl: "DSCR", vergleich: null, schwellenwert: null },
    ]);
    expect(g.ltv?.toString()).toBe("65");
    expect(g.dscr?.toString()).toBe("1.1");
  });
});

describe("Mietbrücke", () => {
  const k = gruppenKennzahlen(haeuser, kredite, [], STICHTAG);
  const b = mietbruecke(k);
  const wert = (s: string) => b.find((x) => x.schluessel === s)!.wert;

  it("geht rechnerisch auf: mögliche Miete − Leerstand = Soll, Ist − Kapitaldienst = Cashflow", () => {
    if (wert("potenzial") && wert("leerstand")) expect(wert("potenzial")!.minus(wert("leerstand")!).toFixed(2)).toBe(k.sollJahr.toFixed(2));
    expect(wert("soll")!.minus(wert("minderung")!).toFixed(2)).toBe(k.istJahr.toFixed(2));
    if (wert("cashflow")) expect(wert("ist")!.minus(wert("zinsen")!).minus(wert("tilgung")!).toFixed(2)).toBe(wert("cashflow")!.toFixed(2));
  });

  it("zeigt unbekannt statt 0, wenn der Kapitaldienst nicht vollständig ist", () => {
    const luecke = { ...k, luecken: { ...k.luecken, kapitaldienst: { ...k.luecken.kapitaldienst, fehlend: 1 } } };
    const m = mietbruecke(luecke);
    expect(m.find((x) => x.schluessel === "zinsen")!.wert).toBeNull();
    expect(m.find((x) => x.schluessel === "cashflow")!.wert).toBeNull();
    expect(m.find((x) => x.schluessel === "ist")!.wert).not.toBeNull();
  });
});

describe("Fälligkeiten und Zins-Sensitivität", () => {
  it("die Säulen ergeben zusammen die belegte Restschuld aller offenen Kredite", () => {
    const summe = faelligkeiten(kredite, STICHTAG, "laufzeitBis").reduce((s, j) => s.plus(j.restschuld), dezimal(0));
    const erwartet = kredite.reduce((s, k) => s.plus(restschuld(k, STICHTAG) ?? 0), dezimal(0));
    expect(summe.toFixed(2)).toBe(erwartet.toFixed(2));
  });

  it("variable Kredite stehen bei der Zinsbindung unter offen, Jahre sind aufsteigend, offen am Ende", () => {
    const jahre = faelligkeiten(kredite, STICHTAG, "zinsbindungBis");
    const variabel = kredite.filter((k) => k.zinsArt === "VARIABEL" && restschuld(k, STICHTAG)?.greaterThan(0)).map((k) => k.id);
    const offen = jahre.find((j) => j.jahr === "offen");
    for (const id of variabel) expect(offen?.kreditIds).toContain(id);
    const ohneOffen = jahre.filter((j) => j.jahr !== "offen").map((j) => j.jahr);
    expect(ohneOffen).toEqual([...ohneOffen].sort());
    if (offen) expect(jahre[jahre.length - 1].jahr).toBe("offen");
  });

  it("Mehrkosten steigen mit dem Zinsanstieg und sind nie negativ", () => {
    const [eins, zwei, drei] = zinsSensitivitaet(kredite, [], STICHTAG);
    expect(eins.punkte).toBe(1);
    expect(eins.mehrkosten.isNegative()).toBe(false);
    expect(zwei.mehrkosten.greaterThanOrEqualTo(eins.mehrkosten)).toBe(true);
    expect(drei.mehrkosten.greaterThanOrEqualTo(zwei.mehrkosten)).toBe(true);
  });
});

describe("Verteilung und Klumpenrisiko", () => {
  const v = verteilung([
    { schluessel: "a", name: "A-Bank", wert: dezimal(600) },
    { schluessel: "b", name: "B-Bank", wert: dezimal(300) },
    { schluessel: "a", name: "A-Bank", wert: null },
    { schluessel: "c", name: "C-Bank", wert: dezimal(100) },
  ]);

  it("summiert je Schlüssel, größte zuerst, und zählt fehlende Werte nicht als 0", () => {
    expect(v.teile.map((t) => t.name)).toEqual(["A-Bank", "B-Bank", "C-Bank"]);
    expect(v.summe.toString()).toBe("1000");
    expect(v.teile[0].anteil?.toString()).toBe("60");
    expect(v.unbekannt).toBe(1);
    expect(v.teile[0].unbekannt).toBe(1);
  });

  it("bewertet den größten Anteil gegen die Schwellen", () => {
    expect(klumpen(v.teile, KLUMPEN_SCHWELLEN.bank).ampel).toBe("rot");
    expect(klumpen(v.teile, { gelb: 61, rot: 80 }).ampel).toBe("gruen");
    expect(klumpen(v.teile, KLUMPEN_SCHWELLEN.bank).top3?.toString()).toBe("100");
    expect(klumpen([], KLUMPEN_SCHWELLEN.bank).groesster).toBeNull();
  });
});

describe("Ampel-Matrix", () => {
  const k = gruppenKennzahlen(haeuser, kredite, [], STICHTAG);
  const status = { leerstand: k.leerstandQuote, rueckstand: dezimal(0), zinsbindung: { bis: "2027-03-31", kreditId: "x" }, covenant: null, covenants: 0 };

  it("prüft LTV und DSCR gegen die Covenant-Grenze: verletzt = rot", () => {
    const z = matrixZeile({ ...k, ltv: dezimal(70), dscr: dezimal("1.5") }, status, { ltv: dezimal(65), dscr: dezimal("1.2") }, null, "2026-11-30", true);
    expect(z.ltv.ampel).toBe("rot");
    expect(z.ltv.ausCovenant).toBe(true);
    expect(z.dscr.ampel).toBe("gruen");
    expect(z.zinsbindung.ampel).toBe("rot");
    expect(z.rueckstand.ampel).toBe("gruen");
    expect(z.liquiditaet.ampel).toBe("unbekannt");
    expect(z.punkte).toBeGreaterThanOrEqual(20);
  });

  it("nutzt ohne Covenant die Standardschwellen und meldet unbekannt statt grün", () => {
    const z = matrixZeile({ ...k, ltv: dezimal(70), dscr: null }, { ...status, rueckstand: null }, { ltv: null, dscr: null }, null, "2026-11-30", true);
    expect(z.ltv.ampel).toBe("gelb");
    expect(z.dscr.ampel).toBe("unbekannt");
    expect(z.rueckstand.ampel).toBe("unbekannt");
  });

  it("ohne Kredite gibt es keine Finanzierungsampel, Liquidität rot bei Engpass", () => {
    const plan = { tiefsterBestand: { monat: "2027-02-28", bestand: dezimal(-5) }, mindestliquiditaet: dezimal(100), ersterEngpass: "2027-02-28" };
    const z = matrixZeile(k, status, { ltv: null, dscr: null }, plan, "2026-11-30", false);
    expect(z.ltv.ampel).toBe("ohne");
    expect(z.zinsbindung.ampel).toBe("ohne");
    expect(z.liquiditaet.ampel).toBe("rot");
  });
});

describe("Status je Haus und Vergleich", () => {
  it("ordnet Warnungen dem Haus, seinen Krediten und seiner Gesellschaft zu", () => {
    const haus = { id: "h1", gesellschaftId: "g1" };
    const k = [{ id: "k1", haeuser: [{ hausId: "h1", anteilProzent: dezimal(100) }] }, { id: "k2", haeuser: [{ hausId: "h2", anteilProzent: dezimal(100) }] }];
    const w: Warnung[] = [
      { art: "leerstand", stufe: "mittel", hausId: "h1", quote: dezimal(8), leereEinheiten: 1, einheiten: 10, erwartetMonat: dezimal(500) },
      { art: "zinsbindung", stufe: "hoch", kreditId: "k2", bis: "2027-01-31", monate: 2, restschuld: null },
      { art: "liquiditaet", stufe: "hoch", gesellschaftId: "g2", monat: "2027-02-28", bestand: dezimal(-1), mindest: null },
    ];
    expect(hausStatus(haus, k, w)).toMatchObject({ ampel: "gelb" });
    expect(hausStatus(haus, k, w).warnungen).toHaveLength(1);
    expect(hausStatus({ id: "h2", gesellschaftId: "g2" }, k, w).ampel).toBe("rot");
    expect(hausStatus({ id: "h3", gesellschaftId: "g3" }, k, w).ampel).toBe("gruen");
  });

  it("wertet die Differenz nach der Richtung der Kennzahl und bleibt bei unbekannt null", () => {
    expect(vergleichDifferenz(dezimal(60), dezimal(50), "ltv")?.wertung).toBe("besser");
    expect(vergleichDifferenz(dezimal("1.2"), dezimal("1.1"), "dscr")?.wertung).toBe("schlechter");
    expect(vergleichDifferenz(dezimal(5), dezimal(8), "haeuser")?.wertung).toBe("neutral");
    expect(vergleichDifferenz(null, dezimal(8), "ltv")).toBeNull();
  });
});
