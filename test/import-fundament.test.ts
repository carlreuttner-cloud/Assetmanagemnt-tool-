/**
 * Fundament des Datenimports (ohne Datenbank): Tabellen lesen (CSV und Excel), Spaltenzuordnung,
 * Rückgängig-Plan, Dublettenprüfung der Versicherungen und „leere Rückstandszelle = unbekannt“.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/geld";
import { importTypAusInhalt } from "@/lib/dateispeicher";
import { leseSusa } from "@/lib/import/datev";
import { leseMieterliste, planeMieterImport, type BestandEinheit } from "@/lib/import/mieterliste";
import { planeRueckgaengig, waehleSchritte, type ProtokollEintrag } from "@/lib/import/rueckgaengig";
import { ZUORDNUNG_ARTEN, kopfKandidat, kopfSchluessel, pruefeZuordnung, wendeZuordnungAn } from "@/lib/import/spalten-zuordnung";
import { alsCsv, leseTabelle, zellAdresse } from "@/lib/import/tabelle-lesen";
import { policeDaten, policenAenderung, policenSchluessel } from "@/lib/import/versicherung-abgleich";
import type { ImportPolice } from "@/lib/import/versicherungen";

const utf8 = (s: string) => new TextEncoder().encode(s);

async function excel(blaetter: Record<string, unknown[][]>): Promise<Uint8Array> {
  const mappe = new ExcelJS.Workbook();
  for (const [name, zeilen] of Object.entries(blaetter)) {
    const b = mappe.addWorksheet(name);
    for (const z of zeilen) b.addRow(z);
  }
  return new Uint8Array(await mappe.xlsx.writeBuffer());
}

describe("Tabellen lesen", () => {
  it("liest CSV und behält die Zeilennummern", async () => {
    const e = await leseTabelle(utf8("Einheit;Mieter\nWE 1;Müller\n\nWE 2;Schulz"));
    expect(e.ok && e.tabelle.format).toBe("csv");
    expect(e.ok && e.tabelle.zeilen[3]).toEqual(["WE 2", "Schulz"]);
  });

  it("liest Excel: Zahlen als Dezimaltext mit Komma, Datum als TT.MM.JJJJ, Blattwahl", async () => {
    const daten = await excel({
      Deckblatt: [["Mieterliste Musterstraße"]],
      Mieter: [
        ["Einheit", "Mieter", "Soll-Miete", "Beginn"],
        ["WE 1", "Müller", 812.5, new Date(Date.UTC(2024, 2, 1))],
        ["WE 2", "Schulz", 0.1 + 0.2, null],
      ],
    });
    const erstes = await leseTabelle(daten);
    expect(erstes.ok && erstes.tabelle.blatt).toBe("Deckblatt");
    expect(erstes.ok && erstes.tabelle.blaetter).toEqual(["Deckblatt", "Mieter"]);
    const e = await leseTabelle(daten, { blatt: "Mieter" });
    if (!e.ok) throw new Error("nicht gelesen");
    expect(e.tabelle.zeilen[1]).toEqual(["WE 1", "Müller", "812,5", "01.03.2024"]);
    // Keine Gleitkomma-Reste: 0.1 + 0.2 wird nicht als 0,30000000000000004 übernommen
    expect(e.tabelle.zeilen[2][2]).toBe("0,3");
    // Der deterministische Parser liest die Excel-Tabelle wie eine CSV
    const liste = leseMieterliste(alsCsv(e.tabelle.zeilen));
    expect(liste.zeilen[0].sollMiete?.toFixed(2)).toBe("812.50");
    expect(liste.zeilen[0].beginn).toBe("2024-03-01");
  });

  it("lehnt das alte .xls ab und meldet zu viele Zeilen", async () => {
    const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(await leseTabelle(xls)).toEqual({ ok: false, fehler: "xls" });
    const viele = await leseTabelle(utf8(Array.from({ length: 12 }, (_, i) => `a;${i}`).join("\n")), { maxZeilen: 10 });
    expect(viele).toEqual({ ok: false, fehler: "zuVieleZeilen", maxZeilen: 10 });
  });

  it("nennt Zellen wie Excel", () => {
    expect(zellAdresse(12, 0)).toBe("A12");
    expect(zellAdresse(3, 27)).toBe("AB3");
  });

  it("erkennt den Dateityp am Inhalt, nicht an der Endung", async () => {
    expect(importTypAusInhalt(await excel({ A: [["x"]] }), "liste.csv")?.endung).toBe("xlsx");
    expect(importTypAusInhalt(utf8("a;b\n1;2"), "liste.csv")?.endung).toBe("csv");
    expect(importTypAusInhalt(new Uint8Array([0, 1, 2, 3, 0, 255, 254, 0]), "liste.csv")).toBeNull();
  });
});

describe("Spaltenzuordnung", () => {
  const syn = ZUORDNUNG_ARTEN.MIETERLISTE.synonyme;
  const zeilen = [
    ["Objekt Musterstraße 1"],
    ["Whg-Nr.", "Name des Nutzers", "Kaltmiete Soll", "Zahlung", "Bemerkung"],
    ["WE 1", "Müller", "800,00", "800,00", ""],
  ];

  it("findet die Kopfzeile und schlägt erkannte Felder vor", () => {
    const k = kopfKandidat(zeilen, syn);
    expect(k?.index).toBe(1);
    expect(k?.spalten.map((s) => s.name)).toEqual(["Whg-Nr.", "Name des Nutzers", "Kaltmiete Soll", "Zahlung", "Bemerkung"]);
  });

  it("wendet eine Zuordnung an, sodass der feste Parser die Datei liest", () => {
    expect(leseMieterliste(alsCsv(zeilen)).fehler).toBeTruthy();
    const zuordnung = pruefeZuordnung({ "Whg-Nr.": "einheit", "Name des Nutzers": "mieter", "Kaltmiete Soll": "sollMiete", Zahlung: "istMiete", Bemerkung: "" }, syn);
    const liste = leseMieterliste(alsCsv(wendeZuordnungAn(zeilen, zuordnung, syn)));
    expect(liste.fehler).toBeFalsy();
    expect(liste.zeilen[0]).toMatchObject({ zeile: 3, einheit: "WE 1", mieter: "Müller" });
    expect(liste.zeilen[0].istMiete?.toFixed(2)).toBe("800.00");
  });

  it("nimmt aus dem Browser nur bekannte Felder und jedes Feld höchstens einmal", () => {
    expect(pruefeZuordnung({ A: "einheit", B: "einheit", C: "gibtEsNicht", D: 5, E: "" }, syn)).toEqual({ a: "einheit", e: "" });
    expect(pruefeZuordnung("einheit", syn)).toEqual({});
  });

  it("bildet für gleiche Kopfzeilen denselben Absender-Schlüssel", () => {
    expect(kopfSchluessel(["Whg-Nr.", " Name "])).toBe(kopfSchluessel(["whg-nr.", "name"]));
    expect(kopfSchluessel(["a", "b"])).not.toBe(kopfSchluessel(["a", "c"]));
  });

  it("ordnet auch DATEV-Spalten zu", () => {
    const susa = [
      ["Kto", "Text", "S", "H"],
      ["4400", "Erlöse", "", "1.000,00"],
    ];
    const s = ZUORDNUNG_ARTEN.DATEV.synonyme;
    const z = pruefeZuordnung({ Kto: "konto", Text: "bezeichnung", S: "saldoSoll", H: "saldoHaben" }, s);
    const gelesen = leseSusa(alsCsv(wendeZuordnungAn(susa, z, s)));
    expect(gelesen.fehler).toBeFalsy();
    expect(gelesen.konten[0].konto).toBe("4400");
  });
});

describe("Mieterliste: leere Rückstandszelle ist unbekannt, nicht 0", () => {
  const bestand: BestandEinheit[] = [
    {
      id: "e1",
      bezeichnung: "WE 1",
      art: "WOHNUNG",
      flaeche: new Decimal(60),
      erwarteteMiete: null,
      mietverhaeltnisse: [
        { id: "m1", mieterId: "p1", mieterName: "Müller", beginn: "2020-01-01", ende: null, sollMiete: new Decimal(800), istMiete: new Decimal(800), rueckstand: new Decimal(350), rueckstandStichtag: "2026-10-31", letzteMieterhoehung: null },
      ],
    },
  ] as never;
  const plan = (rueckstand: string) =>
    planeMieterImport(bestand, leseMieterliste(`Einheit;Mieter;Beginn;Soll-Miete;Ist-Miete;Rückstand\nWE 1;Müller;01.01.2020;800,00;800,00;${rueckstand}`), { stand: "2026-11-30", darfEinheitenPflegen: true });

  it("lässt den bekannten Rückstand stehen, wenn die Zelle leer ist", () => {
    const z = plan("").zeilen[0];
    expect(z.aktion).toBe("unveraendert");
    expect(z.aktualisieren).toBeNull();
  });

  it("übernimmt eine ausdrückliche 0 als 0", () => {
    const z = plan("0,00").zeilen[0];
    expect(z.aktualisieren?.aenderungen).toEqual([{ feld: "rueckstand", alt: "350.00", neu: "0.00" }]);
  });

  it("liest die leere Zelle als null", () => {
    expect(leseMieterliste("Einheit;Mieter;Soll-Miete;Rückstand\nWE 1;Müller;800,00;").zeilen[0].rueckstand).toBeNull();
  });
});

describe("Rückgängig-Plan", () => {
  const e = (x: Partial<ProtokollEintrag> & Pick<ProtokollEintrag, "datensatzId" | "aktion" | "reihenfolge">): ProtokollEintrag => ({ tabelle: "Mietverhaeltnis", alteWerte: null, neueWerte: null, fundstelle: null, ...x });
  const eintraege: ProtokollEintrag[] = [
    e({ tabelle: "Mieter", datensatzId: "neu-mieter", aktion: "ERSTELLT", neueWerte: { id: "neu-mieter", name: "Schulz" }, reihenfolge: 1 }),
    e({ datensatzId: "neu-mv", aktion: "ERSTELLT", neueWerte: { id: "neu-mv", sollMiete: "700.00" }, reihenfolge: 2, fundstelle: "Zeile 3" }),
    e({ datensatzId: "alt-mv", aktion: "GEAENDERT", alteWerte: { sollMiete: "800.00", ende: null }, neueWerte: { sollMiete: "820.00", ende: null }, reihenfolge: 3 }),
    e({ datensatzId: "alt-mv", aktion: "GEAENDERT", alteWerte: { sollMiete: "820.00", ende: null }, neueWerte: { sollMiete: "820.00", ende: "2026-12-31T00:00:00.000Z" }, reihenfolge: 4 }),
    e({ datensatzId: "weg-mv", aktion: "GELOESCHT", alteWerte: { id: "weg-mv", mandantId: "m", sollMiete: "500.00" }, reihenfolge: 5 }),
  ];
  const stand = (abweichend: Record<string, Record<string, unknown> | null> = {}) => (tabelle: string, id: string) => {
    const nachImport: Record<string, Record<string, unknown> | null> = {
      "neu-mieter": { id: "neu-mieter", name: "Schulz" },
      "neu-mv": { id: "neu-mv", sollMiete: "700.00" },
      "alt-mv": { sollMiete: "820.00", ende: "2026-12-31T00:00:00.000Z" },
      "weg-mv": null,
    };
    return id in abweichend ? abweichend[id] : nachImport[id];
  };

  it("stellt den Stand vor dem Import her: Neues löschen, Geändertes zurück, Gelöschtes wieder anlegen", () => {
    const schritte = planeRueckgaengig(eintraege, stand());
    expect(schritte.map((s) => [s.datensatzId, s.art, s.konflikt])).toEqual([
      ["weg-mv", "wiederherstellen", false],
      ["alt-mv", "zuruecksetzen", false],
      ["neu-mv", "loeschen", false],
      ["neu-mieter", "loeschen", false],
    ]);
    // Mehrere Änderungen am selben Datensatz: zurück auf den Wert vor der ersten
    expect(schritte[1].daten).toEqual({ sollMiete: "800.00", ende: null });
    expect(schritte[0].daten).toEqual({ id: "weg-mv", sollMiete: "500.00" });
    expect(waehleSchritte(schritte, {}).offen).toEqual([]);
  });

  it("meldet spätere Änderungen als Konflikt und überschreibt nie still", () => {
    const schritte = planeRueckgaengig(eintraege, stand({ "alt-mv": { sollMiete: "850.00", ende: "2026-12-31T00:00:00.000Z" } }));
    const konflikt = schritte.find((s) => s.datensatzId === "alt-mv")!;
    expect(konflikt.konflikt).toBe(true);
    expect(konflikt.felder.find((f) => f.feld === "sollMiete")).toMatchObject({ vorher: "800.00", nachImport: "820.00", jetzt: "850.00", konflikt: true });
    expect(konflikt.felder.find((f) => f.feld === "ende")?.konflikt).toBe(false);
    expect(waehleSchritte(schritte, {}).offen).toEqual([konflikt.schluessel]);
    expect(waehleSchritte(schritte, { [konflikt.schluessel]: "lassen" }).ausfuehren.map((s) => s.datensatzId)).not.toContain("alt-mv");
    expect(waehleSchritte(schritte, { [konflikt.schluessel]: "zuruecksetzen" }).ausfuehren.map((s) => s.datensatzId)).toContain("alt-mv");
  });

  it("tut nichts, wenn ein vom Import angelegter Datensatz schon gelöscht ist", () => {
    const schritte = planeRueckgaengig(eintraege, stand({ "neu-mv": null }));
    expect(schritte.find((s) => s.datensatzId === "neu-mv")).toMatchObject({ art: "nichts", konflikt: false, grund: "schonGeloescht" });
  });
});

describe("Versicherungsimport: vorhandene Police wird erkannt", () => {
  const police = (x: Partial<ImportPolice> = {}): ImportPolice => ({
    hausId: "h1",
    gesellschaftId: "g1",
    art: "WOHNGEBAEUDE" as never,
    bezeichnung: null,
    versicherer: "Allianz Versicherungs-AG",
    makler: null,
    policennummer: "AS-123 456/7",
    versicherungsnehmer: null,
    beginn: null,
    ablauf: "2027-01-01",
    kuendigungsfristMonate: 3,
    automatischeVerlaengerung: null,
    versicherungssumme: null,
    wert1914: null,
    anpassungsfaktor: null,
    selbstbehalt: null,
    jahrespraemie: new Decimal("1250.5"),
    zahlweise: null,
    mietausfallMonate: null,
    quelle: null,
    stand: null,
    risiken: {} as never,
    ...x,
  });

  it("erkennt dieselbe Police an Versicherer, Policennummer und Bezug (Schreibweise egal)", () => {
    const a = policenSchluessel(police());
    expect(a).toBe(policenSchluessel({ versicherer: " allianz  versicherungs-ag", policennummer: "as123456-7", hausId: "h1", gesellschaftId: "g1" }));
    expect(a).not.toBe(policenSchluessel(police({ hausId: "h2" })));
    expect(a).not.toBe(policenSchluessel(police({ versicherer: "AXA" })));
    expect(policenSchluessel(police({ policennummer: null }))).toBeNull();
  });

  it("meldet nur echte Änderungen; leere Zellen löschen nichts", () => {
    const bestand = { hausId: "h1", gesellschaftId: "g1", art: "WOHNGEBAEUDE", versicherer: "Allianz Versicherungs-AG", policennummer: "AS-123 456/7", ablauf: new Date("2026-01-01T00:00:00Z"), kuendigungsfristMonate: 3, jahrespraemie: "1250.50", selbstbehalt: "500.00", quelle: "Police 2025" };
    const neu = policeDaten(police(), "Excel-Import liste.xlsx");
    expect(policenAenderung(neu, bestand)).toEqual({ ablauf: "2027-01-01", quelle: "Excel-Import liste.xlsx" });
    // gleiche Werte → unverändert (auch die Quelle bleibt)
    expect(policenAenderung(neu, { ...bestand, ablauf: new Date("2027-01-01T00:00:00Z") })).toEqual({});
  });
});
