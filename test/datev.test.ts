import { describe, expect, it } from "vitest";
import { leseSusa, standardZiel, summiere } from "@/lib/import/datev";

const SUSA = `"Summen- und Saldenliste";"Mandant 10001 Testgesellschaft";"Wirtschaftsjahr 2025"
""
"Konto";"Beschriftung";"EB-Wert";"Soll";"Haben";"Saldo Soll";"Saldo Haben"
"0240";"Geschäftsbauten";"";"";"";"5.000.000,00";""
"1800";"Bank";"";"";"";"120.000,00";""
"2900";"Gezeichnetes Kapital";"";"";"";"";"1.000.000,00"
"3150";"Verbindlichkeiten gegenüber Kreditinstituten";"";"";"";"";"3.900.000,00"
"4105";"Mieterträge";"";"";"";"";"400.000,00"
"6220";"Abschreibungen auf Sachanlagen";"";"";"";"100.000,00";""
"6300";"Sonstige betriebliche Aufwendungen";"";"";"";"50.000,00";""
"7310";"Zinsaufwendungen";"";"";"";"130.000,00";""
"7400";"unbekanntes Konto";"";"";"";"";"0,00"
"Summe Klasse 7";"";"";"";"";"130.000,00";""
"70001";"Kreditor Hausverwaltung";"";"";"";"";"100.000,00"
`;

describe("DATEV Summen- und Saldenliste", () => {
  it("liest Konten mit Saldo Soll/Haben, überspringt Summenzeilen", () => {
    const r = leseSusa(SUSA);
    expect(r.fehler).toBeNull();
    expect(r.konten.map((k) => k.konto)).toEqual(["0240", "1800", "2900", "3150", "4105", "6220", "6300", "7310", "7400", "70001"]);
    expect(r.konten[3].saldo.toFixed(2)).toBe("-3900000.00");
    expect(r.kopf).toContain("Wirtschaftsjahr 2025");
  });

  it("liest Saldo mit S/H-Kennzeichen", () => {
    const r = leseSusa("Konto;Bezeichnung;Saldo;S/H\n8400;Erlöse;1.000,00;H\n1200;Bank;500,00;S\n");
    expect(r.konten.map((k) => k.saldo.toFixed(2))).toEqual(["-1000.00", "500.00"]);
  });

  it("ordnet SKR 04 und SKR 03 nach Bereichen zu, unbekannte Bereiche bleiben offen", () => {
    expect(standardZiel("4105", "SKR04")).toBe("umsatzerloese");
    expect(standardZiel("3150", "SKR04")).toBe("verbindlichkeitenBanken");
    expect(standardZiel("7400", "SKR04")).toBeNull();
    expect(standardZiel("8400", "SKR03")).toBe("umsatzerloese");
    expect(standardZiel("4830", "SKR03")).toBe("abschreibungen");
    expect(standardZiel("1200", "SKR03")).toBe("liquideMittel");
    expect(standardZiel("70001", "SKR03")).toBe("sonstigeVerbindlichkeiten");
    expect(standardZiel("9000", "SKR04")).toBe("ignorieren");
  });

  it("summiert je Posten mit richtigen Vorzeichen und Jahresergebnis", () => {
    const { konten } = leseSusa(SUSA);
    const e = summiere(konten, (k) => standardZiel(k.konto, "SKR04"));
    expect(e.werte.umsatzerloese?.toFixed(2)).toBe("400000.00");
    expect(e.werte.zinsaufwendungen?.toFixed(2)).toBe("130000.00");
    expect(e.werte.eigenkapital?.toFixed(2)).toBe("1000000.00");
    expect(e.werte.sonstigeVerbindlichkeiten?.toFixed(2)).toBe("100000.00");
    expect(e.offen).toHaveLength(0); // 7400 hat Saldo 0
    expect(e.jahresergebnis?.toFixed(2)).toBe("120000.00");
    expect(e.aktiva.toFixed(2)).toBe("5120000.00");
    expect(e.passiva.toFixed(2)).toBe("5120000.00");
  });

  it("ohne Zuordnung eines GuV-Kontos mit Saldo bleibt das Jahresergebnis unbekannt", () => {
    const e = summiere([{ zeile: 1, konto: "7400", bezeichnung: "x", saldo: leseSusa("Konto;Saldo\n7400;5,00\n").konten[0].saldo }], () => null);
    expect(e.offen).toHaveLength(1);
    expect(e.jahresergebnis).toBeNull();
  });
});
