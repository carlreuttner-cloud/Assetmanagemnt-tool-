import { describe, expect, it } from "vitest";
import { darf } from "@/lib/auth/rechte";
import { investorFilter } from "@/lib/daten/investoren";

describe("Investoren-CRM", () => {
  it("Investoren sehen das CRM nicht, Mitarbeiter und Admin schon", () => {
    expect(darf("INVESTOR", "investoren")).toBe(false);
    expect(darf("HAUSVERWALTUNG", "investoren")).toBe(false);
    expect(darf("MITARBEITER", "investoren", "schreiben")).toBe(true);
    expect(darf("ADMIN", "investoren", "schreiben")).toBe(true);
  });
  it("eingeschränkter Datenumfang zeigt nur Investoren mit sichtbarer Beteiligung", () => {
    expect(investorFilter("alle")).toEqual({});
    expect(investorFilter(["g1"])).toEqual({ beteiligungen: { some: { gesellschaftId: { in: ["g1"] } } } });
    expect(investorFilter([])).toEqual({ beteiligungen: { some: { gesellschaftId: { in: [] } } } });
  });
});
