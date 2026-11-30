import { describe, expect, it } from "vitest";
import { leseGemerkt, leseZellwert, naechsterZustand, sortiere, spaltenArt } from "@/lib/sortierung";

describe("Sortieren in Tabellen", () => {
  it("erkennt Beträge, Prozente, Flächen und Daten in deutscher Schreibweise", () => {
    expect(leseZellwert("1.234.567,89 €")).toMatchObject({ art: "zahl" });
    expect((leseZellwert("1.234.567,89 €") as { wert: { toFixed(): string } }).wert.toFixed()).toBe("1234567.89");
    expect((leseZellwert("−12,5 %") as { wert: { toFixed(): string } }).wert.toFixed()).toBe("-12.5");
    expect(leseZellwert("120,50 m²").art).toBe("zahl");
    expect(leseZellwert("1,35x").art).toBe("zahl");
    expect(leseZellwert("30.11.2026")).toMatchObject({ art: "datum", wert: "2026-11-30" });
    expect(leseZellwert("2. OG links").art).toBe("text");
    expect(leseZellwert("Haus 12").art).toBe("text");
  });

  it("erkennt unbekannte Werte", () => {
    for (const t of ["", "–", "unbekannt", "Unbekannt", " - "]) expect(leseZellwert(t).art).toBe("unbekannt");
    expect(leseZellwert("x", { unbekannt: true }).art).toBe("unbekannt");
    expect(leseZellwert("egal", { sortwert: "" }).art).toBe("unbekannt");
    expect(leseZellwert("egal", { sortwert: "12.5" }).art).toBe("zahl");
    expect(leseZellwert("egal", { sortwert: "2026-01-31" }).art).toBe("datum");
  });

  it("Zahlen: 1. Klick absteigend, 2. aufsteigend, 3. ursprünglich; Text: A–Z, Z–A, ursprünglich", () => {
    let z = naechsterZustand(null, 2, "zahl");
    expect(z).toEqual({ spalte: 2, richtung: "ab" });
    z = naechsterZustand(z, 2, "zahl");
    expect(z).toEqual({ spalte: 2, richtung: "auf" });
    expect(naechsterZustand(z, 2, "zahl")).toBeNull();
    expect(naechsterZustand(null, 0, "text")).toEqual({ spalte: 0, richtung: "auf" });
    expect(naechsterZustand({ spalte: 0, richtung: "auf" }, 0, "text")).toEqual({ spalte: 0, richtung: "ab" });
    expect(naechsterZustand({ spalte: 0, richtung: "ab" }, 0, "text")).toBeNull();
    // andere Spalte beginnt von vorn
    expect(naechsterZustand({ spalte: 0, richtung: "ab" }, 1, "datum")).toEqual({ spalte: 1, richtung: "ab" });
  });

  it("unbekannte Werte stehen in beiden Richtungen am Ende", () => {
    const werte = ["10 €", "unbekannt", "2 €", "–", "30 €"].map((t) => leseZellwert(t));
    const art = spaltenArt(werte);
    expect(art).toBe("zahl");
    expect(sortiere(werte, { richtung: "ab" }, art)).toEqual([4, 0, 2, 1, 3]);
    expect(sortiere(werte, { richtung: "auf" }, art)).toEqual([2, 0, 4, 1, 3]);
    expect(sortiere(werte, null, art)).toEqual([0, 1, 2, 3, 4]);
  });

  it("sortiert Text nach deutscher Reihenfolge und Daten chronologisch", () => {
    const text = ["Übach", "Aachen", "Zwickau", "Mainz"].map((t) => leseZellwert(t));
    expect(sortiere(text, { richtung: "auf" }, spaltenArt(text))).toEqual([1, 3, 0, 2]);
    const daten = ["01.02.2025", "31.12.2024", "15.06.2026"].map((t) => leseZellwert(t));
    expect(spaltenArt(daten)).toBe("datum");
    expect(sortiere(daten, { richtung: "ab" }, "datum")).toEqual([2, 0, 1]);
  });

  it("gemischte Spalten werden als Text sortiert, gleiche Werte bleiben stabil", () => {
    const werte = ["5", "fünf", "5"].map((t) => leseZellwert(t));
    expect(spaltenArt(werte)).toBe("text");
    expect(sortiere(werte, { richtung: "auf" }, "text")).toEqual([0, 2, 1]);
  });

  it("liest die gemerkte Sortierung nur, wenn sie gültig ist", () => {
    expect(leseGemerkt('{"spalte":3,"richtung":"ab"}')).toEqual({ spalte: 3, richtung: "ab" });
    expect(leseGemerkt('{"spalte":-1,"richtung":"ab"}')).toBeNull();
    expect(leseGemerkt("kaputt")).toBeNull();
    expect(leseGemerkt(null)).toBeNull();
  });
});
