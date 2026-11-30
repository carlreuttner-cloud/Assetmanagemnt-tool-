import { describe, expect, it } from "vitest";
import { einpassen, kontrast, logoTyp, MIN_KONTRAST, normalisiereFarbe } from "@/lib/branding";
import { testLogoPng } from "../prisma/testdaten/branding";

describe("Branding", () => {
  it("normalisiert Hex-Farben und lehnt Unsinn ab", () => {
    expect(normalisiereFarbe("#0F4C81")).toBe("#0f4c81");
    expect(normalisiereFarbe(" #ABC ")).toBe("#aabbcc");
    expect(normalisiereFarbe("rot")).toBeNull();
    expect(normalisiereFarbe("")).toBeNull();
  });

  it("berechnet den Kontrast nach WCAG", () => {
    expect(kontrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(kontrast("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(kontrast("#0f4c81", "#ffffff")).toBeGreaterThan(MIN_KONTRAST);
    expect(kontrast("#ffff00", "#ffffff")).toBeLessThan(MIN_KONTRAST);
  });

  it("erkennt PNG und JPEG am Inhalt, nicht am Namen", () => {
    expect(logoTyp(testLogoPng(20, 10))).toBe("image/png");
    expect(logoTyp(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(logoTyp(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });

  it("passt das Logo ins Feld ein, ohne zu vergrößern", () => {
    expect(einpassen(240, 60, 160, 36)).toEqual({ breite: 144, hoehe: 36 });
    expect(einpassen(100, 20, 160, 36)).toEqual({ breite: 100, hoehe: 20 });
  });
});
