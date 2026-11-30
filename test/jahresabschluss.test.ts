import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { demoBerichtstext, pruefeBerichtstext } from "@/lib/berichtstext";
import type { JahresDaten } from "@/lib/finanzen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { datevBelegdatum, datevBuchungen, eigenePosten, erstelleJahresabschluss, faktenAus, fremdeZahlen, type AbschlussEingabe } from "@/lib/jahresabschluss";
import type { KreditDaten } from "@/lib/kredit";

const t = texte();
const f = formatierer();

const saldo = (stichtag: string, betrag: string, extra: object = {}) => ({ id: stichtag, art: "DARLEHEN", status: "BELEGT", stichtag, stichtagHinweis: null, betrag: dezimal(betrag), quelle: "BANKBESTAETIGUNG", quelleText: null, ...extra });
const kredit = (salden: object[]): KreditDaten =>
  ({
    id: "k1",
    gesellschaftId: "g1",
    bezeichnung: "Darlehen A",
    kreditart: "BANK",
    zinsArt: "FEST",
    sollzins: dezimal(3),
    ursprungsbetrag: dezimal(1000000),
    auszahlungsdatum: "2020-01-01",
    zahlweise: "MONATLICH",
    tilgungsart: "ANNUITAET",
    haeuser: [{ hausId: "h1", anteilProzent: dezimal(100) }],
    buchungen: [
      { datum: "2024-06-30", art: "ZINS", betrag: dezimal(8000), saldoNach: null },
      { datum: "2025-06-30", art: "TILGUNG", betrag: dezimal(10000), saldoNach: null },
      { datum: "2025-06-30", art: "ZINS", betrag: dezimal(7000), saldoNach: null },
      { datum: "2025-12-30", art: "ZINS", betrag: dezimal(6800), saldoNach: null },
      { datum: "2025-12-30", art: "GEBUEHR", betrag: dezimal(50), saldoNach: null },
    ],
    salden,
    tilgungsplaene: [],
    sicherungen: [],
  }) as unknown as KreditDaten;

const abschluss = (jahr: number, werte: Partial<Record<string, string>>): JahresDaten =>
  ({
    id: `j${jahr}`,
    jahr,
    beginn: `${jahr}-01-01`,
    ende: `${jahr}-12-31`,
    quelle: "JAHRESABSCHLUSS",
    quelleText: null,
    status: "ENDGUELTIG",
    ...Object.fromEntries(
      ["umsatzerloese", "sonstigeErtraege", "materialaufwand", "personalaufwand", "sonstigeAufwendungen", "abschreibungen", "zinsertraege", "zinsaufwendungen", "steuern", "jahresergebnis", "anlagevermoegen", "umlaufvermoegen", "liquideMittel", "eigenkapital", "rueckstellungen", "verbindlichkeitenBanken", "sonstigeVerbindlichkeiten", "cashflowLaufend", "cashflowInvestition", "cashflowFinanzierung"].map((p) => [p, werte[p] ? dezimal(werte[p]!) : null]),
    ),
  }) as unknown as JahresDaten;

const eingabe = (extra: Partial<AbschlussEingabe> = {}): AbschlussEingabe => ({
  gesellschaft: "Muster GmbH",
  mandant: "Demo",
  jahr: 2025,
  beginn: "2025-01-01",
  ende: "2025-12-31",
  vorjahr: { beginn: "2024-01-01", ende: "2024-12-31" },
  zeitraumQuelle: "abschluss",
  erstelltAm: new Date("2026-02-01T08:00:00Z"),
  erstelltVon: "Test",
  kredite: [{ daten: kredit([saldo("2024-12-31", "500000"), saldo("2025-12-31", "490000")]), name: "Darlehen A" }],
  haeuser: [
    {
      id: "h1",
      gesellschaftId: "g1",
      kaufpreis: dezimal(1000000),
      verkehrswerte: [{ stichtag: "2024-06-30", wert: dezimal(1200000) }],
      einheiten: [{ id: "e1", art: "WOHNUNG", flaeche: dezimal(100), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-01-01", ende: null, istMiete: dezimal(1000), sollMiete: dezimal(1000), rueckstand: dezimal(0) }] }],
    },
  ] as unknown as AbschlussEingabe["haeuser"],
  vertraege: [{ beginn: "2020-01-01", ende: null, sollMiete: dezimal(1000) }],
  konten: [{ id: "c1", konto: "Giro", stichtag: "2025-12-31", betrag: dezimal(50000), quelle: "Kontoauszug" }],
  kaufpreise: [dezimal(1000000)],
  investitionen: [{ datum: "2025-05-10", betrag: dezimal(20000) }],
  referenzwerte: [],
  abschluss: abschluss(2025, { umsatzerloese: "12000", zinsaufwendungen: "13000", verbindlichkeitenBanken: "490000" }),
  abschlussVorjahr: abschluss(2024, { umsatzerloese: "11500" }),
  kontenrahmen: "SKR03",
  ...extra,
});

describe("Eigene Posten aus Ausgangsdaten", () => {
  it("rechnet Mieten, Zinsen, belegte Salden und Kontostände zum Geschäftsjahr", () => {
    const p = eigenePosten(eingabe(), "2025-01-01", "2025-12-31", t.jahresabschluss);
    expect(p.umsatzerloese?.wert?.toString()).toBe("12000");
    expect(p.zinsaufwendungen?.wert?.toString()).toBe("13800");
    expect(p.verbindlichkeitenBanken?.wert?.toString()).toBe("490000");
    expect(p.liquideMittel?.wert?.toString()).toBe("50000");
    expect(p.abschreibungen).toBeUndefined();
  });

  it("lässt Salden und Kontostände ohne Beleg genau zum Stichtag unbekannt", () => {
    const p = eigenePosten(eingabe({ kredite: [{ daten: kredit([saldo("2025-11-30", "491000"), saldo("2025-12-31", "490000", { status: "ENTWURF" })]), name: "A" }], konten: [{ id: "c1", konto: "Giro", stichtag: "2025-11-30", betrag: dezimal(1), quelle: null }] }), "2025-01-01", "2025-12-31", t.jahresabschluss);
    expect(p.verbindlichkeitenBanken?.wert).toBeNull();
    expect(p.liquideMittel?.wert).toBeNull();
  });
});

describe("DATEV-Buchungsvorschläge", () => {
  it("bucht Zinsen, Tilgung und Gebühren gegen Bank im gewählten Kontenrahmen", () => {
    const z = datevBuchungen(eingabe().kredite, "2025-01-01", "2025-12-31", "SKR04", { ZINS: "Zins", TILGUNG: "Tilgung", SONDERTILGUNG: "Sondertilgung", GEBUEHR: "Gebühr", AUSZAHLUNG: "Auszahlung" });
    expect(z.map((x) => [x.konto, x.gegenkonto, x.umsatz])).toEqual([
      ["3150", "1800", "10000.00"],
      ["7320", "1800", "7000.00"],
      ["7320", "1800", "6800.00"],
      ["6855", "1800", "50.00"],
    ]);
    expect(datevBelegdatum("2025-06-30")).toBe("3006");
  });
});

describe("Jahresabschluss-Vorbereitung", () => {
  it("ist gekennzeichnet, enthält alle Abschnitte und die DATEV-Zeilen", () => {
    const b = erstelleJahresabschluss(eingabe(), t, f);
    expect(b.art).toBe("JAHRESABSCHLUSS");
    expect(b.kennzeichnung).toContain("Steuerberater");
    expect(b.abschnitte.map((a) => a.id)).toEqual(["guv", "bilanz", "kennzahlen", "datev"]);
    expect(b.datev?.zeilen).toHaveLength(4);
  });

  it("vergleicht mit dem Abschluss und markiert Abweichungen ab 1 €", () => {
    const b = erstelleJahresabschluss(eingabe(), t, f);
    const guv = b.abschnitte[0].bloecke.find((x) => x.art === "tabelle");
    if (guv?.art !== "tabelle") throw new Error("Tabelle fehlt");
    const zinsen = guv.zeilen.find((z) => z[0].text === t.finanzen.posten.zinsaufwendungen)!;
    expect(zinsen[1].roh).toBe("13800.00");
    expect(zinsen[2].roh).toBe("8000.00");
    expect(zinsen[6].roh).toBe("-800.00");
    expect(zinsen[6].pruefen).toBeTruthy();
    const umsatz = guv.zeilen.find((z) => z[0].text === t.finanzen.posten.umsatzerloese)!;
    expect(umsatz[6].roh).toBeUndefined();
    const abschreibung = guv.zeilen.find((z) => z[0].text === t.finanzen.posten.abschreibungen)!;
    expect(abschreibung[1]).toMatchObject({ unbekannt: true, hinweis: t.jahresabschluss.keineDaten });
  });

  it("weist ohne erfassten Abschluss die Finanzkennzahlen als unbekannt aus", () => {
    const b = erstelleJahresabschluss(eingabe({ abschluss: null }), t, f);
    const k = b.abschnitte.find((a) => a.id === "kennzahlen")!;
    expect(k.bloecke[0]).toMatchObject({ art: "text", ton: "warnung" });
  });
});

describe("KI-Textentwurf", () => {
  const b = erstelleJahresabschluss(eingabe(), t, f);
  const fakten = faktenAus(b);

  it("gibt der KI nur Werte aus dem Bericht, ohne DATEV-Zeilen", () => {
    expect(fakten).toContain("12.000,00");
    expect(fakten).not.toContain("6855");
  });

  it("markiert Zahlen, die nicht in den Fakten stehen; Jahreszahlen sind erlaubt", () => {
    expect(fremdeZahlen("Die Mieten lagen 2025 bei 12.000,00 €.", fakten)).toEqual([]);
    expect(fremdeZahlen("Die Mieten stiegen auf 13.500,00 €.", fakten)).toEqual(["13.500,00"]);
  });

  it("prüft das Antwortformat und übernimmt den Demo-Text ohne fremde Zahlen", () => {
    const e = pruefeBerichtstext(demoBerichtstext("LAGEBERICHT", b), "LAGEBERICHT", fakten);
    expect(e.text.split("\n\n").length).toBe(4);
    expect(e.fremdeZahlen).toEqual([]);
    expect(() => pruefeBerichtstext({ absaetze: [" "] }, "LAGEBERICHT", fakten)).toThrow();
  });
});
