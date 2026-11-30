import { describe, expect, it } from "vitest";
import { leseSortierung, seitenLink, seitenNummern, seitenweise } from "@/lib/seiten";

const liste = Array.from({ length: 250 }, (_, i) => ({ nr: i + 1, name: `Name ${String(250 - i).padStart(3, "0")}`, wert: i % 10 === 0 ? null : String(i) }));
const spalten = [(z: (typeof liste)[number]) => String(z.nr), (z: (typeof liste)[number]) => z.name, (z: (typeof liste)[number]) => z.wert];

describe("seitenweise", () => {
  it("schneidet 100 Einträge je Seite aus und begrenzt die Seitenzahl", () => {
    const s1 = seitenweise(liste, {}, spalten);
    expect(s1).toMatchObject({ seite: 1, seiten: 3, gesamt: 250, von: 1, bis: 100 });
    expect(s1.zeilen).toHaveLength(100);
    const s3 = seitenweise(liste, { seite: "3" }, spalten);
    expect(s3).toMatchObject({ seite: 3, von: 201, bis: 250 });
    expect(seitenweise(liste, { seite: "99" }, spalten).seite).toBe(3);
    expect(seitenweise(liste, { seite: "x" }, spalten).seite).toBe(1);
    expect(seitenweise([], {}, spalten)).toMatchObject({ seite: 1, seiten: 1, von: 0, bis: 0 });
  });

  it("sortiert auf dem Server über alle Seiten, unbekannt immer am Ende", () => {
    const ab = seitenweise(liste, { sortierung: "2-ab" }, spalten);
    expect(ab.sortierung).toEqual({ spalte: 2, richtung: "ab" });
    expect(ab.zeilen[0].wert).toBe("249");
    const letzte = seitenweise(liste, { sortierung: "2-ab", seite: "3" }, spalten).zeilen;
    expect(letzte.slice(-25).every((z) => z.wert === null)).toBe(true);
    const auf = seitenweise(liste, { sortierung: "2-auf", seite: "3" }, spalten).zeilen;
    expect(auf.at(-1)!.wert).toBeNull();
    expect(seitenweise(liste, { sortierung: "1-auf" }, spalten).zeilen[0].name).toBe("Name 001");
  });

  it("ignoriert ungültige oder nicht sortierbare Spalten", () => {
    expect(seitenweise(liste, { sortierung: "7-ab" }, spalten).sortierung).toBeNull();
    expect(seitenweise(liste, { sortierung: "0-ab" }, [null]).sortierung).toBeNull();
    expect(leseSortierung("3-seitwärts")).toBeNull();
  });
});

describe("Seitennavigation", () => {
  it("zeigt erste, letzte und benachbarte Seiten mit Lücken", () => {
    expect(seitenNummern(1, 3)).toEqual([1, 2, 3]);
    expect(seitenNummern(6, 12)).toEqual([1, null, 4, 5, 6, 7, 8, null, 12]);
  });
  it("behält Filter und Sortierung im Link", () => {
    expect(seitenLink("/mieter", { status: "aktiv", sortierung: "3-ab", seite: "2" }, 3)).toBe("/mieter?status=aktiv&sortierung=3-ab&seite=3");
    expect(seitenLink("/mieter", { seite: "2" }, 1)).toBe("/mieter");
  });
});
