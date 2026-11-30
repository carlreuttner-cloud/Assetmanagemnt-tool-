import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/sichtbarkeit", () => ({ sichtbarkeit: vi.fn() }));
import { faelligkeit, fristSchluessel, passtFilter, sortiereAufgaben } from "@/lib/aufgaben";
import { aufgabenFilter } from "@/lib/daten/aufgaben";
import { warnungSchluessel } from "@/lib/daten/warnungen";
import { dezimal } from "@/lib/geld";

describe("Aufgaben", () => {
  it("bildet feste Schlüssel aus Frist und Warnung", () => {
    expect(fristSchluessel({ art: "zinsbindung", href: "/gesellschaften/kredite/k1", datum: "2027-03-14" })).toBe("frist|zinsbindung|/gesellschaften/kredite/k1|2027-03-14");
    expect(warnungSchluessel({ art: "leerstand", stufe: "hoch", hausId: "h1", quote: dezimal(12), leereEinheiten: 2, einheiten: 10, erwartetMonat: dezimal(900) })).toBe("warnung|leerstand|h1");
    expect(warnungSchluessel({ art: "zinsbindung", stufe: "hoch", kreditId: "k1", bis: "2027-01-31", monate: 2, restschuld: null })).toBe("warnung|zinsbindung|k1|2027-01-31");
  });

  it("ermittelt die Fälligkeit", () => {
    expect(faelligkeit(null, "2026-11-30")).toBe("ohne");
    expect(faelligkeit("2026-11-29", "2026-11-30")).toBe("ueberfaellig");
    expect(faelligkeit("2026-11-30", "2026-11-30")).toBe("heute");
    expect(faelligkeit("2026-12-14", "2026-11-30")).toBe("bald");
    expect(faelligkeit("2026-12-15", "2026-11-30")).toBe("spaeter");
  });

  it("sortiert offene nach Fälligkeit vor erledigten, ohne Datum zuletzt", () => {
    const d = new Date("2026-11-01");
    const liste = sortiereAufgaben([
      { id: "e", status: "ERLEDIGT" as const, faelligAm: "2026-01-01", erstelltAm: d },
      { id: "o", status: "OFFEN" as const, faelligAm: null, erstelltAm: d },
      { id: "b", status: "OFFEN" as const, faelligAm: "2027-01-01", erstelltAm: d },
      { id: "a", status: "OFFEN" as const, faelligAm: "2026-12-01", erstelltAm: d },
    ]);
    expect(liste.map((x) => x.id)).toEqual(["a", "b", "o", "e"]);
  });

  it("filtert nach meinen, überfälligen und erledigten Aufgaben", () => {
    const a = { status: "OFFEN" as const, faelligAm: "2026-11-01", zustaendigId: "u1" };
    expect(passtFilter(a, "meine", "u1", "2026-11-30")).toBe(true);
    expect(passtFilter(a, "meine", "u2", "2026-11-30")).toBe(false);
    expect(passtFilter(a, "ueberfaellig", "u2", "2026-11-30")).toBe(true);
    expect(passtFilter(a, "erledigt", "u1", "2026-11-30")).toBe(false);
    expect(passtFilter({ ...a, status: "ERLEDIGT" }, "erledigt", "u1", "2026-11-30")).toBe(true);
  });

  it("beschränkt Aufgaben auf sichtbare Gesellschaften und Häuser", () => {
    expect(aufgabenFilter({ gesellschaftIds: "alle", hausIds: "alle" })).toEqual({});
    const f = aufgabenFilter({ gesellschaftIds: ["g1"], hausIds: ["h1"] });
    expect(f).toEqual({
      AND: [{ OR: [{ gesellschaftId: null }, { gesellschaftId: { in: ["g1"] } }] }, { OR: [{ hausId: null }, { hausId: { in: ["h1"] } }] }],
    });
  });
});
