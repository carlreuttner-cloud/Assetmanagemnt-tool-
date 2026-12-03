import { describe, expect, it } from "vitest";
import { mailSichtbar } from "@/lib/mailversand";

describe("Mailversand: Datenfreigaben gelten für gespeicherte Anfragen", () => {
  it("ohne Einschränkung ist jede Anfrage sichtbar", () => {
    expect(mailSichtbar({ mietverhaeltnisIds: ["a", "b"] }, "alle")).toBe(true);
    expect(mailSichtbar({ mietverhaeltnisIds: [] }, "alle")).toBe(true);
  });

  it("mit Einschränkung nur, wenn alle betroffenen Mietverhältnisse sichtbar sind", () => {
    const sichtbar = new Set(["a", "b"]);
    expect(mailSichtbar({ mietverhaeltnisIds: ["a"] }, sichtbar)).toBe(true);
    expect(mailSichtbar({ mietverhaeltnisIds: ["a", "b"] }, sichtbar)).toBe(true);
    // ein Mietverhältnis aus einem gesperrten Haus genügt, damit die Anfrage verborgen bleibt
    expect(mailSichtbar({ mietverhaeltnisIds: ["a", "c"] }, sichtbar)).toBe(false);
    expect(mailSichtbar({ mietverhaeltnisIds: ["c"] }, sichtbar)).toBe(false);
  });

  it("Anfragen ohne Mietverhältnis sind mit Einschränkung nicht sichtbar", () => {
    expect(mailSichtbar({ mietverhaeltnisIds: [] }, new Set(["a"]))).toBe(false);
  });
});
