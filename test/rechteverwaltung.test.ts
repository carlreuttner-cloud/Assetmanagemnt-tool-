import { describe, expect, it } from "vitest";
import { MIETER_AUSGEBLENDET, dokumentBedingung, maskiereMieter } from "@/lib/db/mandant";
import { VORLAGE_RECHTE, darf, dokumenttypErlaubt, loeseRechte, rollenRechte, type GruppenRechte } from "@/lib/auth/rechte";
import { berechneUmfang } from "@/lib/auth/umfang";
import { reiterErlaubt, reiterSichtbar } from "@/lib/navigation";

const OHNE_DETAILS: GruppenRechte = { ...VORLAGE_RECHTE.INVESTOR, hausverwaltungsdetails: false };
const gruppe = (r: Partial<GruppenRechte>): GruppenRechte => ({ bereiche: {}, reiterAus: [], hausverwaltungsdetails: true, dokumenttypen: null, alleDaten: false, ...r });

describe("Rechte aus Gruppen und Einzelrechten", () => {
  it("nimmt bei mehreren Gruppen das weitestgehende Recht", () => {
    const r = loeseRechte({
      rolle: "EXTERN",
      gruppen: [gruppe({ bereiche: { haeuser: "lesen" } }), gruppe({ bereiche: { haeuser: "schreiben", berichte: "lesen" } })],
      einzel: null,
    });
    expect(darf(r, "haeuser", "schreiben")).toBe(true);
    expect(darf(r, "berichte")).toBe(true);
    expect(darf(r, "kiAssistent")).toBe(false);
  });

  it("Einzelrechte überschreiben die Gruppe (freigeben und sperren)", () => {
    const g = gruppe({ bereiche: { haeuser: "schreiben", dokumente: "lesen" } });
    const r = loeseRechte({ rolle: "EXTERN", gruppen: [g], einzel: { bereiche: { haeuser: "aus", szenarien: "lesen" } } });
    expect(darf(r, "haeuser")).toBe(false);
    expect(darf(r, "szenarien")).toBe(true);
    expect(darf(r, "dokumente")).toBe(true);
  });

  it("ohne Hausverwaltungsdetails ist der Bereich Mieter gesperrt, auch bei Einzelfreigabe", () => {
    expect(darf(loeseRechte({ rolle: "INVESTOR", gruppen: [VORLAGE_RECHTE.INVESTOR], einzel: null }), "mieter")).toBe(true);
    const r = loeseRechte({ rolle: "INVESTOR", gruppen: [OHNE_DETAILS], einzel: { bereiche: { mieter: "lesen" } } });
    expect(r.hausverwaltungsdetails).toBe(false);
    expect(darf(r, "mieter")).toBe(false);
    expect(darf(r, "gesellschaften")).toBe(true);
    expect(darf(r, "gesellschaften", "schreiben")).toBe(false);
    const mit = loeseRechte({ rolle: "INVESTOR", gruppen: [OHNE_DETAILS], einzel: { hausverwaltungsdetails: true, bereiche: { mieter: "lesen" } } });
    expect(darf(mit, "mieter")).toBe(true);
  });

  it("Reiter sind sichtbar, wenn eine Gruppe sie zeigt; Einzelrecht entscheidet zuletzt", () => {
    const a = gruppe({ bereiche: { szenarien: "lesen" }, reiterAus: ["/exit", "/ankauf"] });
    const b = gruppe({ bereiche: { szenarien: "lesen" }, reiterAus: ["/exit"] });
    const r = loeseRechte({ rolle: "EXTERN", gruppen: [a, b], einzel: { reiter: { "/szenarien": false } } });
    expect(r.reiterAus).toEqual(["/exit", "/szenarien"]);
    expect(reiterErlaubt(r, "/exit")).toBe(false);
    expect(reiterErlaubt(r, "/ankauf")).toBe(true);
    expect(reiterErlaubt(r, "/szenarien/neu")).toBe(false);
  });

  it("Detail-Reiter (Einheiten, Mieter …) sind ohne Hausverwaltungsdetails gesperrt", () => {
    const r = loeseRechte({ rolle: "INVESTOR", gruppen: [OHNE_DETAILS], einzel: null });
    expect(reiterSichtbar(loeseRechte({ rolle: "INVESTOR", gruppen: [VORLAGE_RECHTE.INVESTOR], einzel: null }), "/einheiten")).toBe(true);
    expect(reiterSichtbar(r, "/einheiten")).toBe(false);
    expect(reiterErlaubt(r, "/haeuser/einheiten/x")).toBe(false);
    expect(reiterErlaubt(r, "/mieter/personen/x")).toBe(false);
    expect(reiterErlaubt(r, "/haeuser/x")).toBe(true);
  });

  it("Dokumenttypen: Vereinigung der Gruppen, „alle“ gewinnt, ohne Typ nur bei „alle“", () => {
    const r = loeseRechte({ rolle: "EXTERN", gruppen: [gruppe({ dokumenttypen: ["Jahresabschluss"] }), gruppe({ dokumenttypen: ["BWA"] })], einzel: null });
    expect(r.dokumenttypen).toEqual(["Jahresabschluss", "BWA"]);
    expect(dokumenttypErlaubt(r, "BWA")).toBe(true);
    expect(dokumenttypErlaubt(r, "Mietvertrag")).toBe(false);
    expect(dokumenttypErlaubt(r, null)).toBe(false);
    expect(loeseRechte({ rolle: "EXTERN", gruppen: [gruppe({ dokumenttypen: ["BWA"] }), gruppe({})], einzel: null }).dokumenttypen).toBe("alle");
  });

  it("Admin darf immer alles; „Ansicht als …“ ist nur lesen und ohne Rechteverwaltung", () => {
    const admin = loeseRechte({ rolle: "ADMIN", gruppen: [gruppe({})], einzel: { bereiche: { haeuser: "aus" } } });
    expect(darf(admin, "haeuser", "schreiben")).toBe(true);
    const ansicht = loeseRechte({ rolle: "MITARBEITER", gruppen: [VORLAGE_RECHTE.ADMIN], einzel: null, nurLesen: true });
    expect(darf(ansicht, "haeuser")).toBe(true);
    expect(darf(ansicht, "haeuser", "schreiben")).toBe(false);
    expect(darf(ansicht, "benutzerverwaltung")).toBe(false);
  });

  it("ohne Gruppe gelten die Rechte der Grundrolle; Extern ohne Gruppe sieht nichts", () => {
    expect(darf(rollenRechte("MITARBEITER"), "haeuser", "schreiben")).toBe(true);
    expect(darf(rollenRechte("HAUSVERWALTUNG"), "import", "schreiben")).toBe(true);
    expect(darf(rollenRechte("EXTERN"), "uebersicht")).toBe(false);
  });
});

describe("Daten-Umfang", () => {
  const bestand = {
    gesellschaften: [
      { id: "G1", portfolioId: "P1" },
      { id: "G2", portfolioId: "P1" },
      { id: "G3", portfolioId: null },
    ],
    haeuser: [
      { id: "H1", gesellschaftId: "G1" },
      { id: "H2", gesellschaftId: "G2" },
      { id: "H3", gesellschaftId: "G3" },
      { id: "H4", gesellschaftId: "G1" },
    ],
  };
  const f = (x: Partial<{ freigabe: boolean; portfolioId: string; gesellschaftId: string; hausId: string }>) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: null, ...x });

  it("Gesellschaft freigegeben ⇒ alle (auch neuen) Häuser", () => {
    expect(berechneUmfang({ alleDaten: false, freigaben: [f({ gesellschaftId: "G1" })] }, bestand)).toEqual({ gesellschaftIds: ["G1"], hausIds: ["H1", "H4"] });
  });
  it("Portfolio freigegeben ⇒ seine Gesellschaften; Sperre geht vor", () => {
    const u = berechneUmfang({ alleDaten: false, freigaben: [f({ portfolioId: "P1" }), f({ freigabe: false, hausId: "H4" }), f({ freigabe: false, gesellschaftId: "G2" })] }, bestand);
    expect(u).toEqual({ gesellschaftIds: ["G1"], hausIds: ["H1"] });
  });
  it("einzelnes Haus ohne Gesellschaft; alle Daten mit Sperre", () => {
    expect(berechneUmfang({ alleDaten: false, freigaben: [f({ hausId: "H3" })] }, bestand)).toEqual({ gesellschaftIds: [], hausIds: ["H3"] });
    expect(berechneUmfang({ alleDaten: true, freigaben: [] }, bestand)).toEqual({ gesellschaftIds: "alle", hausIds: "alle" });
    expect(berechneUmfang({ alleDaten: true, freigaben: [f({ freigabe: false, gesellschaftId: "G3" })] }, bestand)).toEqual({ gesellschaftIds: ["G1", "G2"], hausIds: ["H1", "H2", "H4"] });
  });
});

describe("Ausblenden in der Datenbankschicht", () => {
  it("ersetzt Mieternamen in verschachtelten Ergebnissen und Mieterstand-Zeilen", () => {
    const ergebnis = maskiereMieter([
      { id: "E1", mietverhaeltnisse: [{ id: "M1", istMiete: "1", mieter: { id: "X", name: "Gertrud Geheim", email: "g@x.de", telefon: "1" } }] },
      { id: "Z1", mieter: "Gertrud Geheim" },
    ]) as Array<Record<string, unknown>>;
    expect(JSON.stringify(ergebnis)).not.toContain("Gertrud");
    expect(JSON.stringify(ergebnis)).not.toContain("g@x.de");
    expect(ergebnis[1].mieter).toBe(MIETER_AUSGEBLENDET);
    // Datensätze des Modells Mieter selbst
    expect(maskiereMieter({ id: "X", name: "Gertrud Geheim" }, true)).toEqual({ id: "X", name: MIETER_AUSGEBLENDET });
  });

  it("filtert Dokumente nach Typ und ohne Details ohne Mietvertrags-Bezug", () => {
    expect(dokumentBedingung({ mieter: false, dokumenttypen: null })).toBeUndefined();
    expect(dokumentBedingung({ mieter: true, dokumenttypen: ["BWA"] })).toEqual({ AND: [{ kategorie: { in: ["BWA"] } }, { einheitId: null, mietverhaeltnisId: null }] });
  });
});
