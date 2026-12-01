import { describe, expect, it } from "vitest";
import { leseSortierung, seitenLink, seitenNummern, seitenweise, seitenweiseGruppen, sortiereNach } from "@/lib/seiten";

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

  it("trennt zwei Listen auf einer Seite über ein Präfix", () => {
    const sp = { seite: "2", sortierung: "0-ab", invseite: "3", invsortierung: "1-auf" };
    const a = seitenweise(liste, sp, spalten);
    const b = seitenweise(liste, sp, spalten, undefined, "inv");
    expect(a).toMatchObject({ seite: 2, sortierung: { spalte: 0, richtung: "ab" }, parameter: { seite: "seite", sortierung: "sortierung" } });
    expect(b).toMatchObject({ seite: 3, sortierung: { spalte: 1, richtung: "auf" }, parameter: { seite: "invseite", sortierung: "invsortierung" } });
    expect(seitenLink("/renditen", sp, 1, "invseite")).toBe("/renditen?seite=2&sortierung=0-ab&invsortierung=1-auf");
  });
});

describe("sortiereNach", () => {
  it("sortiert Unterzeilen wie ihre Gruppe, unbekannt am Ende", () => {
    const kinder = [{ w: "5" }, { w: null }, { w: "9" }];
    const sp = [(k: { w: string | null }) => k.w];
    expect(sortiereNach(kinder, { spalte: 0, richtung: "ab" }, sp).map((k) => k.w)).toEqual(["9", "5", null]);
    expect(sortiereNach(kinder, null, sp)).toBe(kinder);
  });
});

describe("seitenweiseGruppen", () => {
  it("füllt Seiten bis 100 Zeilen, ohne eine Gruppe zu teilen", () => {
    // 45 Gruppen à 4 Zeilen = 180 Zeilen → 25 Gruppen (100 Zeilen) auf Seite 1, 20 Gruppen auf Seite 2
    const gruppen = Array.from({ length: 45 }, (_, i) => ({ name: `G${String(i).padStart(2, "0")}`, n: 4 }));
    const sp = [(g: { name: string }) => g.name];
    const s1 = seitenweiseGruppen(gruppen, {}, sp, (g) => g.n);
    expect(s1).toMatchObject({ seite: 1, seiten: 2, gesamt: 180, von: 1, bis: 100 });
    expect(s1.zeilen).toHaveLength(25);
    const s2 = seitenweiseGruppen(gruppen, { seite: "2" }, sp, (g) => g.n);
    expect(s2).toMatchObject({ von: 101, bis: 180 });
    expect(s2.zeilen[0].name).toBe("G25");
    const ab = seitenweiseGruppen(gruppen, { sortierung: "0-ab" }, sp, (g) => g.n);
    expect(ab.zeilen[0].name).toBe("G44");
  });
});
