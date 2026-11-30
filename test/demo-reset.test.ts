import { describe, expect, it } from "vitest";
import { pruefeDemoReset } from "@/lib/demo/pruefung";

const demo = { name: "CR Demo Immobilien GmbH", slug: "cr-demo", istDemo: true };
const admin = { rolle: "ADMIN", ansichtAls: false };

describe("Demo zurücksetzen: Prüfung", () => {
  it("erlaubt Admins das Zurücksetzen eines Demo-Mandanten mit exakt eingetipptem Namen", () => {
    expect(pruefeDemoReset(demo, admin, "CR Demo Immobilien GmbH")).toBeNull();
    expect(pruefeDemoReset(demo, admin, "  CR Demo Immobilien GmbH ")).toBeNull();
  });

  it("lehnt Mandanten ohne Demo-Kennzeichen ab, auch wenn Name und Slug passen", () => {
    expect(pruefeDemoReset({ ...demo, istDemo: false }, admin, demo.name)).toBe("keinDemo");
    expect(pruefeDemoReset({ name: "Echte Verwaltung GmbH", slug: "echt", istDemo: false }, admin, "Echte Verwaltung GmbH")).toBe("keinDemo");
  });

  it("lehnt Demo-Mandanten ohne hinterlegten Datensatz ab", () => {
    expect(pruefeDemoReset({ name: "Andere Demo", slug: "andere-demo", istDemo: true }, admin, "Andere Demo")).toBe("keinDatensatz");
  });

  it("lehnt falsch oder gar nicht eingetippte Namen ab", () => {
    expect(pruefeDemoReset(demo, admin, "")).toBe("nameFalsch");
    expect(pruefeDemoReset(demo, admin, "cr demo immobilien gmbh")).toBe("nameFalsch");
    expect(pruefeDemoReset(demo, admin, "CR Demo")).toBe("nameFalsch");
  });

  it("lehnt alle Rollen außer Admin ab", () => {
    for (const rolle of ["MITARBEITER", "HAUSVERWALTUNG", "INVESTOR", "BANK", ""]) {
      expect(pruefeDemoReset(demo, { rolle, ansichtAls: false }, demo.name)).toBe("keinAdmin");
    }
  });

  it("lehnt in „Ansicht als …“ ab, auch für Admins", () => {
    expect(pruefeDemoReset(demo, { rolle: "ADMIN", ansichtAls: true }, demo.name)).toBe("ansichtAls");
  });
});
