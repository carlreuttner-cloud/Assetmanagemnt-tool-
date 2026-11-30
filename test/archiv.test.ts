import { describe, expect, it } from "vitest";
import { fristVorschlag, loeschenGesperrt, sha256, vergleichePruefsumme } from "@/lib/archiv";

describe("GoBD-Archiv", () => {
  it("Frist ab Schluss des Entstehungsjahres, nur mit Regel und Datum", () => {
    expect(fristVorschlag("Jahresabschluss", "2026-03-15")).toMatchObject({ bis: "2036-12-31", jahre: 10, beginn: 2026 });
    expect(fristVorschlag("Kontoauszug", "2026-10-31")).toMatchObject({ bis: "2034-12-31", jahre: 8 });
    expect(fristVorschlag("Mietvertrag", "2021-02-01")).toEqual({ bis: null, grund: "kategorieOhneRegel" });
    expect(fristVorschlag("Jahresabschluss", null)).toEqual({ bis: null, grund: "datumFehlt" });
    expect(fristVorschlag(null, "2026-01-01")).toEqual({ bis: null, grund: "kategorieOhneRegel" });
  });

  it("Löschen bis einschließlich Fristende gesperrt, ohne Frist immer", () => {
    const am = new Date("2026-01-01");
    expect(loeschenGesperrt({ archiviertAm: null, aufbewahrenBis: null }, "2026-11-30")).toBe(false);
    expect(loeschenGesperrt({ archiviertAm: am, aufbewahrenBis: "2034-12-31" }, "2026-11-30")).toBe(true);
    expect(loeschenGesperrt({ archiviertAm: am, aufbewahrenBis: "2026-11-30" }, "2026-11-30")).toBe(true);
    expect(loeschenGesperrt({ archiviertAm: am, aufbewahrenBis: "2026-11-29" }, "2026-11-30")).toBe(false);
    expect(loeschenGesperrt({ archiviertAm: am, aufbewahrenBis: null }, "2026-11-30")).toBe(true);
  });

  it("erkennt veränderte und fehlende Dateien", () => {
    const daten = new TextEncoder().encode("Kontoauszug 31.10.2026");
    const summe = sha256(daten);
    expect(vergleichePruefsumme(summe, daten)).toBe("ok");
    expect(vergleichePruefsumme(summe, new TextEncoder().encode("Kontoauszug 31.10.2027"))).toBe("abweichend");
    expect(vergleichePruefsumme(summe, null)).toBe("fehlt");
    expect(vergleichePruefsumme(null, daten)).toBe("ohnePruefsumme");
  });
});
