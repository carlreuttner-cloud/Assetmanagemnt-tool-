import { describe, expect, it } from "vitest";
import { beschriftungenVerteilen, MAX_VORNE, nachWertAbsteigend, naechsterX, symbolPfad, vorauswahl, VORAUSWAHL } from "@/lib/diagramm-linien";
import { LINIEN_SYMBOLE } from "@/lib/farben";
import { xBeschriftungen } from "@/lib/diagramm-skala";

describe("Liniendiagramm mit vielen Linien", () => {
  it("zeigt bis zu sechs Linien alle vorne, sonst die fünf mit dem höchsten letzten Wert", () => {
    const wenige = Array.from({ length: MAX_VORNE }, (_, i) => ({ gruppe: `g${i}`, letzter: i }));
    expect(vorauswahl(wenige)).toEqual(wenige.map((g) => g.gruppe));
    const viele = [
      { gruppe: "a", letzter: 1 },
      { gruppe: "b", letzter: null },
      { gruppe: "c", letzter: 9 },
      { gruppe: "d", letzter: 3 },
      { gruppe: "e", letzter: 7 },
      { gruppe: "f", letzter: 3 },
      { gruppe: "g", letzter: 5 },
    ];
    const v = vorauswahl(viele);
    expect(v).toHaveLength(VORAUSWAHL);
    // absteigend, bei Gleichstand ursprüngliche Reihenfolge, ohne Wert zuletzt
    expect(v).toEqual(["c", "e", "g", "d", "f"]);
  });

  it("schiebt Beschriftungen am Linienende ohne Überlappung auseinander und bleibt im Rahmen", () => {
    const e = beschriftungenVerteilen(
      [
        { id: 1, y: 100 },
        { id: 2, y: 102 },
        { id: 3, y: 104 },
        { id: 4, y: 198 },
      ],
      10,
      200,
      15,
    );
    const ys = e.map((x) => x.yText);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(15);
    expect(Math.max(...ys)).toBeLessThanOrEqual(200);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(e.map((x) => x.id)).toEqual([1, 2, 3, 4]);
  });

  it("sortiert den Tooltip nach Wert absteigend, „unbekannt“ zuletzt", () => {
    const z = nachWertAbsteigend([
      { n: "a", wert: 2 },
      { n: "b", wert: null },
      { n: "c", wert: 5 },
      { n: "d", wert: -1 },
    ]);
    expect(z.map((x) => x.n)).toEqual(["c", "a", "d", "b"]);
  });

  it("findet den nächsten Zeitpunkt", () => {
    expect(naechsterX([{ x: "2026-01-31", px: 10 }, { x: "2026-02-28", px: 50 }], 33)).toBe("2026-02-28");
    expect(naechsterX([], 3)).toBeNull();
  });

  it("hat für jedes Symbol einen geschlossenen Pfad", () => {
    for (const s of LINIEN_SYMBOLE) expect(symbolPfad(s, 10, 10, 4)).toMatch(/^M.*Z$/);
  });

  it("beschriftet die x-Achse je nach Platz mit weniger Zeitpunkten", () => {
    const xs = Array.from({ length: 36 }, (_, i) => `20${24 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-28`);
    expect(xBeschriftungen(xs, 3).length).toBeLessThanOrEqual(4);
    expect(xBeschriftungen(xs, 3).at(-1)).toBe(xs.at(-1));
  });
});
