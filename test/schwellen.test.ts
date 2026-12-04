import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { ampelMitSchwelle } from "@/lib/schwellen";

describe("ampelMitSchwelle", () => {
  it("ohne Wert keine Ampel (unbekannt)", () => {
    expect(ampelMitSchwelle(null, "ltv")).toBeNull();
  });

  it("LTV: gelb ab 65, rot ab 75", () => {
    expect(ampelMitSchwelle(dezimal("64.9"), "ltv")?.ampel).toBe("gruen");
    expect(ampelMitSchwelle(dezimal(65), "ltv")?.ampel).toBe("gelb");
    expect(ampelMitSchwelle(dezimal(75), "ltv")?.ampel).toBe("rot");
  });

  it("DSCR: gelb unter 1,3, rot unter 1,1", () => {
    expect(ampelMitSchwelle(dezimal("1.3"), "dscr")?.ampel).toBe("gruen");
    expect(ampelMitSchwelle(dezimal("1.29"), "dscr")?.ampel).toBe("gelb");
    expect(ampelMitSchwelle(dezimal("1.09"), "dscr")?.ampel).toBe("rot");
  });

  it("strengerer Covenant gilt und wird als Quelle genannt", () => {
    const e = ampelMitSchwelle(dezimal(62), "ltv", dezimal(60));
    expect(e?.ampel).toBe("rot");
    expect(e?.rot.toString()).toBe("60");
    expect(e?.gelb.toString()).toBe("57");
    expect(e?.covenant?.toString()).toBe("60");
  });

  it("lockerer Covenant ändert die Standardschwelle nicht", () => {
    const e = ampelMitSchwelle(dezimal(70), "ltv", dezimal(80));
    expect(e?.ampel).toBe("gelb");
    expect(e?.rot.toString()).toBe("75");
    expect(e?.covenant).toBeNull();
  });

  it("DSCR-Covenant 1,25 ist strenger als rot 1,1", () => {
    const e = ampelMitSchwelle(dezimal("1.2"), "dscr", dezimal("1.25"));
    expect(e?.ampel).toBe("rot");
    expect(e?.covenant?.toString()).toBe("1.25");
  });
});
