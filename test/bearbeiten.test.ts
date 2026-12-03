import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { darf } from "@/lib/auth/rechte";
import { BEARBEITBAR, BEARBEITEN_BEREICHE, BEARBEITEN_COOKIE, aenderungsSchluessel, feldDefinition, istBearbeitbar, type BearbeitbareTabelle } from "@/lib/bearbeiten";
import { Rolle } from "@/generated/prisma/enums";

/** Felder je Modell aus dem Prisma-Schema (Name → Typzeile). */
function schemaFelder(): Map<string, Map<string, string>> {
  const schema = readFileSync("prisma/schema.prisma", "utf8");
  const modelle = new Map<string, Map<string, string>>();
  for (const m of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const felder = new Map<string, string>();
    for (const zeile of m[2].split("\n")) {
      const x = zeile.trim().match(/^(\w+)\s+(\S+)/);
      if (x && !x[1].startsWith("@@")) felder.set(x[1], x[2]);
    }
    modelle.set(m[1], felder);
  }
  return modelle;
}

describe("Bearbeiten-Modus: zentrale Liste BEARBEITBAR", () => {
  const modelle = schemaFelder();
  const t = texte();

  it("jedes Feld existiert im Schema mit passendem Typ", () => {
    for (const [tabelle, eintrag] of Object.entries(BEARBEITBAR)) {
      const felder = modelle.get(tabelle);
      expect(felder, tabelle).toBeDefined();
      for (const [feld, def] of Object.entries(eintrag.felder)) {
        const typ = felder!.get(feld);
        expect(typ, `${tabelle}.${feld}`).toBeDefined();
        const basis = typ!.replace("?", "");
        const erwartet = def.typ === "text" ? "String" : def.typ === "datum" ? "DateTime" : "Decimal";
        expect(basis, `${tabelle}.${feld}`).toBe(erwartet);
        // Pflichtfelder im Schema (ohne ?) müssen auch im Bearbeiten-Modus Pflicht sein
        if (!typ!.endsWith("?")) expect("pflicht" in def && def.pflicht, `${tabelle}.${feld} ist Pflicht`).toBe(true);
      }
    }
  });

  it("jedes Feld hat eine Beschriftung aus src/i18n", () => {
    for (const tabelle of Object.keys(BEARBEITBAR) as BearbeitbareTabelle[])
      for (const feld of Object.keys(BEARBEITBAR[tabelle].felder)) expect(feldDefinition(tabelle, feld).label(t), `${tabelle}.${feld}`).toMatch(/\S/);
  });

  it("nur Ausgangswerte, keine berechneten Kennzahlen", () => {
    const berechnet = ["ltv", "dscr", "icr", "jahresmiete", "jahresnettokaltmiete", "restschuld", "leerstand", "rendite", "nav", "irr"];
    for (const eintrag of Object.values(BEARBEITBAR)) for (const feld of Object.keys(eintrag.felder)) expect(berechnet).not.toContain(feld.toLowerCase());
  });

  it("erkennt bearbeitbare Felder und lehnt andere ab", () => {
    expect(istBearbeitbar("Portfolio", "name")).toBe(true);
    expect(istBearbeitbar("Investor", "notiz")).toBe(true);
    expect(istBearbeitbar("Haus", "mandantId")).toBe(false);
    expect(istBearbeitbar("Benutzer", "name")).toBe(false);
  });

  it("Schlüssel einer Änderung und ihres Rückgängig sind gleich", () => {
    expect(aenderungsSchluessel({ art: "verkehrswert", hausId: "h1", wert: "1" })).toBe(aenderungsSchluessel({ art: "verkehrswertZurueck", hausId: "h1", verkehrswertId: "v1" }));
    expect(aenderungsSchluessel({ art: "feld", tabelle: "Haus", id: "h1", feld: "ort", wert: "x" })).toBe("feld:Haus:h1:ort");
    expect(BEARBEITEN_COOKIE).toBe("bearbeiten_modus");
  });
});

describe("Bearbeiten-Modus: wer sieht den globalen Schalter", () => {
  const sieht = (rolle: Rolle) => BEARBEITEN_BEREICHE.some((b) => darf(rolle, b, "schreiben"));

  it("Admin und Mitarbeiter sehen ihn", () => {
    expect(sieht("ADMIN")).toBe(true);
    expect(sieht("MITARBEITER")).toBe(true);
  });

  it("Investoren und externe Nur-Lesen-Rollen sehen ihn nicht", () => {
    expect(sieht("INVESTOR")).toBe(false);
    expect(sieht("EXTERN")).toBe(false);
  });
});
