import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { GESPERRTE_DOMAINS, demoRecherche, hostVon, istGesperrt, pruefeRecherche, schonGespeichert, zahlImZitat } from "@/lib/marktrecherche";
import { BEZAHLTE_QUELLEN } from "@/lib/marktquellen";
import { texte } from "@/i18n";

const heute = "2026-11-30";
const link = "https://www.hamburg.de/mietenspiegel/2025";
const w = (x: object = {}) => ({ art: "MIETE_WOHNEN", stadtteil: "", wert: "12.50", wertVon: "", wertBis: "", stichtag: "2025-04-01", quelle: "Mietenspiegel Hamburg 2025", quellenArt: "MIETSPIEGEL", link, zitat: "Die durchschnittliche Nettokaltmiete beträgt 12,50 €/m².", ...x });
const pruefe = (werte: object[], links: string[] | null = [link]) => pruefeRecherche({ werte, hinweise: [] }, links, heute);

describe("Marktrecherche: Prüfung der KI-Antwort", () => {
  it("übernimmt einen belegten Wert als offenen Vorschlag", () => {
    const e = pruefe([w()]);
    expect(e.verworfen).toEqual([]);
    expect(e.vorschlaege[0]).toMatchObject({ nr: 1, wert: "12.5", wertVon: null, link, entscheidung: null, marktdatumId: null, wertAusSpanne: false });
  });

  it("verwirft Links, die nicht aus den Suchergebnissen stammen, unverschlüsselt sind oder zu gesperrten Portalen führen", () => {
    expect(pruefe([w({ link: "https://www.hamburg.de/erfunden" })]).verworfen[0].grund).toBe("nichtGefunden");
    expect(pruefe([w({ link: "http://www.hamburg.de/mietenspiegel/2025" })], ["http://www.hamburg.de/mietenspiegel/2025"]).verworfen[0].grund).toBe("link");
    const portal = "https://www.immobilienscout24.de/immobilienpreise/hamburg";
    expect(pruefe([w({ link: portal })], [portal]).verworfen[0].grund).toBe("gesperrt");
    expect(pruefe([w({ link: "" })]).vorschlaege).toEqual([]);
  });

  it("verlangt die Zahl wörtlich im Zitat", () => {
    expect(pruefe([w({ wert: "12.80" })]).verworfen[0].grund).toBe("zitat");
    expect(zahlImZitat(dezimal("12.5"), "Miete 12,50 €")).toBe(true);
    expect(zahlImZitat(dezimal("12.5"), "Miete 112,50 €")).toBe(false);
    expect(zahlImZitat(dezimal("12.5"), "Miete 12,55 €")).toBe(false);
    expect(zahlImZitat(dezimal("24"), "Faktor 24,0 bis 31.")).toBe(true);
    expect(zahlImZitat(dezimal("4"), "rund 4 %")).toBe(true);
    expect(zahlImZitat(dezimal("4"), "im Jahr 2024")).toBe(false);
  });

  it("rechnet nur die Mitte einer Spanne und kennzeichnet sie", () => {
    const e = pruefe([w({ art: "KAUFPREISFAKTOR", wert: "", wertVon: "21.0", wertBis: "26.0", zitat: "Rohertragsfaktor 21,0 bis 26,0" })]);
    expect(e.vorschlaege[0]).toMatchObject({ wert: "23.5", wertVon: "21", wertBis: "26", wertAusSpanne: true });
  });

  it("verwirft unvollständige oder widersprüchliche Spannen, unplausible Werte und ungültige Stichtage", () => {
    expect(pruefe([w({ wertVon: "10.00", zitat: "12,50 ab 10,00" })]).verworfen[0].grund).toBe("spanne");
    expect(pruefe([w({ wertVon: "13.00", wertBis: "15.00", zitat: "12,50 (13,00 bis 15,00)" })]).verworfen[0].grund).toBe("spanne");
    expect(pruefe([w({ wert: "", wertVon: "", wertBis: "" })]).verworfen[0].grund).toBe("spanne");
    expect(pruefe([w({ wert: "1250", zitat: "1250 €" })]).verworfen[0].grund).toBe("grenzen");
    expect(pruefe([w({ wert: "ca. 12" })]).verworfen[0].grund).toBe("zahl");
    expect(pruefe([w({ stichtag: "2027-01-01" })]).verworfen[0].grund).toBe("stichtag");
    expect(pruefe([w({ stichtag: "2025" })]).verworfen[0].grund).toBe("stichtag");
    expect(pruefe([w({ quelle: "x" })]).verworfen[0].grund).toBe("quelle");
    expect(pruefe([w(), w()]).verworfen[0].grund).toBe("doppelt");
  });

  it("wirft bei falschem Format", () => {
    expect(() => pruefeRecherche({ werte: [{ art: "ZINS" }], hinweise: [] }, [], heute)).toThrow();
  });

  it("liefert im Beispielmodus gekennzeichnete Vorschläge ohne Link", () => {
    const e = pruefeRecherche(demoRecherche("Leipzig"), null, heute);
    // Der dritte Beispielwert (4,1 % bei Zitat „rund 4 %“) zeigt absichtlich die Zitatprüfung.
    expect(e.vorschlaege).toHaveLength(2);
    expect(e.verworfen.map((x) => x.grund)).toEqual(["zitat"]);
    expect(e.vorschlaege.every((v) => v.link === null && v.quelle.startsWith("Beispiel ohne KI-Recherche"))).toBe(true);
    expect(e.vorschlaege[1].wertAusSpanne).toBe(true);
    expect(e.hinweise[0]).toContain("Beispielmodus");
  });

  it("erkennt gesperrte Rechnernamen samt Unterseiten und bereits gespeicherte Werte", () => {
    expect(hostVon("https://www.Immowelt.de/x")).toBe("immowelt.de");
    expect(istGesperrt("atlas.immobilienscout24.de")).toBe(true);
    expect(istGesperrt("hamburg.de")).toBe(false);
    expect(hostVon("https://user:pw@hamburg.de")).toBeNull();
    expect(GESPERRTE_DOMAINS.length).toBeLessThanOrEqual(64);
    const v = { art: "MIETE_WOHNEN" as const, stadtteil: "Altona", wert: "12.5", stichtag: "2025-04-01" };
    expect(schonGespeichert(v, [{ art: "MIETE_WOHNEN", stadtteil: "altona ", wert: dezimal("12.50"), stichtag: "2025-04-01" }])).toBe(true);
    expect(schonGespeichert(v, [{ art: "MIETE_WOHNEN", stadtteil: null, wert: dezimal("12.50"), stichtag: "2025-04-01" }])).toBe(false);
  });
});

describe("Bezahlte Marktdatenquellen", () => {
  it("haben je Quelle Texte und nur verschlüsselte Links", () => {
    const tq = texte().marktquellen.quellen;
    for (const q of BEZAHLTE_QUELLEN) {
      expect(tq[q.schluessel].name).toBeTruthy();
      expect(tq[q.schluessel].preis).toBeTruthy();
      if (q.link) expect(q.link.startsWith("https://")).toBe(true);
    }
  });
});
