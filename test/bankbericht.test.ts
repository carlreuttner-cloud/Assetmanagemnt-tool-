import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { erstelleBankbericht, type BankberichtEingabe } from "@/lib/bankbericht";
import { exportErlaubt, freigabeMoeglich, pruefstellen, type Abschnitt, type BerichtInhalt } from "@/lib/bericht";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import type { KreditDaten } from "@/lib/kredit";

const t = texte();
const f = formatierer();

const haus = (vw: string | null): HausDaten => ({
  id: "h1",
  gesellschaftId: "g1",
  kaufpreis: dezimal(2000000),
  verkehrswerte: vw ? [{ stichtag: "2025-12-31", wert: dezimal(vw) }] : [],
  einheiten: [
    { id: "e1", art: "WOHNUNG", flaeche: dezimal(100), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-01-01", ende: null, istMiete: dezimal(1000), sollMiete: dezimal(1100), rueckstand: dezimal(0) }] },
    { id: "e2", art: "WOHNUNG", flaeche: dezimal(50), erwarteteMiete: null, mietverhaeltnisse: [] },
  ],
});

const kredit = (saldo: string | null): KreditDaten =>
  ({
    id: "k1",
    gesellschaftId: "g1",
    bezeichnung: "Darlehen A",
    kreditart: "BANK",
    zinsArt: "FEST",
    sollzins: dezimal(3),
    referenzzins: null,
    marge: null,
    ursprungsbetrag: dezimal(1500000),
    auszahlungsdatum: "2020-01-01",
    zinsbindungBis: "2030-12-31",
    laufzeitBis: null,
    zahlweise: "JAEHRLICH",
    tilgungsart: "ANNUITAET",
    anfaenglicheTilgung: dezimal(2),
    ratenbetrag: null,
    haeuser: [{ hausId: "h1", anteilProzent: dezimal(100) }],
    buchungen: [
      { datum: "2026-03-31", art: "ZINS", betrag: dezimal(3000), saldoNach: null },
      { datum: "2026-03-31", art: "TILGUNG", betrag: dezimal(9000), saldoNach: null },
    ],
    salden: saldo ? [{ id: "s1", art: "DARLEHEN", status: "BELEGT", stichtag: "2026-03-31", stichtagHinweis: null, betrag: dezimal(saldo), quelle: "BANKBESTAETIGUNG", quelleText: "Saldenbestätigung 03/2026" }] : [],
    tilgungsplaene: [],
    sicherungen: [],
  }) as unknown as KreditDaten;

function eingabe(vw: string | null, saldo: string | null): BankberichtEingabe {
  const h = haus(vw);
  const k = kredit(saldo);
  return {
    umfang: { art: "gesellschaft", name: "Muster GmbH" },
    mandant: "Demo",
    stichtag: "2026-06-30",
    erstelltAm: new Date("2026-07-01T08:00:00Z"),
    erstelltVon: "Test",
    haeuser: [{ ...h, name: "Haus 1", adresse: "Weg 1, 12345 Ort", gesellschaft: "Muster GmbH", kaufdatum: "2019-12-01" }],
    einheiten: [
      { id: "e1", hausId: "h1", bezeichnung: "WE 1", lage: null, art: "WOHNUNG", flaeche: dezimal(100), erwarteteMiete: null, vertraege: [{ mieter: "Meier", beginn: "2020-01-01", ende: null, istMiete: dezimal(1000), sollMiete: dezimal(1100), rueckstand: dezimal(0), rueckstandStichtag: null }] },
      { id: "e2", hausId: "h1", bezeichnung: "WE 2", lage: null, art: "WOHNUNG", flaeche: dezimal(50), erwarteteMiete: null, vertraege: [] },
    ],
    kredite: [{ daten: k, name: "Darlehen A", bank: "Bank", kreditnummer: "4711", covenants: [{ kennzahl: "LTV", folge: "COVENANT", vergleich: "HOECHSTENS", schwellenwert: dezimal(65), beschreibung: null }] }],
    alleHaeuser: [h],
    alleKredite: [k],
    referenzwerte: [],
    verkehrswerte: vw ? [{ hausId: "h1", stichtag: "2025-12-31", wert: dezimal(vw), quelle: "Gutachten Müller" }] : [],
    gutachten: [],
    sicherheiten: [],
    konten: [],
    mindestliquiditaet: null,
  };
}

const abschnitt = (b: BerichtInhalt, id: string) => b.abschnitte.find((a) => a.id === id)!;
const angabe = (a: Abschnitt, label: string) => {
  for (const b of a.bloecke) if (b.art === "angaben") for (const z of b.zeilen) if (z.label === label) return z.wert;
  throw new Error(label);
};

describe("Bankbericht", () => {
  it("enthält alle verlangten Abschnitte", () => {
    const b = erstelleBankbericht(eingabe("2000000", "1200000"), t, f);
    expect(b.abschnitte.map((a) => a.id)).toEqual(["objekte", "rentroll", "leerstand", "miete", "finanzierung", "kennzahlen", "covenants", "sicherheiten", "bewertung", "liquiditaet"]);
    expect(b.art).toBe("BANKBERICHT");
    expect(b.stichtag).toBe("2026-06-30");
  });

  it("rechnet LTV, DSCR, ICR und Debt Yield aus Belegen und Buchungen", () => {
    const b = erstelleBankbericht(eingabe("2000000", "1200000"), t, f);
    const kz = abschnitt(b, "kennzahlen");
    expect(angabe(kz, "LTV").roh).toBe("60.0000"); // 1,2 Mio. ÷ 2 Mio.
    expect(angabe(kz, "DSCR").roh).toBe("1.0000"); // 12.000 Ist-JNKM ÷ 12.000 Kapitaldienst
    expect(angabe(kz, "ICR").roh).toBe("4.0000"); // 12.000 ÷ 3.000
    expect(angabe(kz, t.bankbericht.angaben.debtYield).roh).toBe("1.0000"); // 12.000 ÷ 1,2 Mio. × 100
    const cov = abschnitt(b, "covenants").bloecke.find((x) => x.art === "tabelle");
    expect(cov && cov.art === "tabelle" && cov.zeilen[0][7].text).toBe(t.bankbericht.status.eingehalten);
  });

  it("lässt fehlende Werte unbekannt statt 0 und sammelt sie als Lücken", () => {
    const b = erstelleBankbericht(eingabe(null, null), t, f);
    const kz = abschnitt(b, "kennzahlen");
    expect(angabe(kz, "LTV")).toMatchObject({ unbekannt: true, roh: null, text: "unbekannt" });
    expect(angabe(kz, t.bankbericht.angaben.debtYield).unbekannt).toBe(true);
    expect(angabe(kz, t.bankbericht.angaben.verkehrswert).unbekannt).toBe(true);
    expect(b.luecken.length).toBeGreaterThan(0);
    expect(b.luecken.some((l) => l.abschnitt === t.bankbericht.abschnitte.finanzierung)).toBe(true);
    // erwartete Miete der leeren Einheit fehlt: Vollvermietung unbekannt
    expect(angabe(abschnitt(b, "miete"), t.bankbericht.angaben.vollvermietung).unbekannt).toBe(true);
  });

  it("markiert ältere Belege als Prüfstelle und nennt Quellen", () => {
    const b = erstelleBankbericht(eingabe("2000000", "1200000"), t, f);
    expect(pruefstellen(b).some((p) => p.text.includes("31.03.2026"))).toBe(true);
    expect(b.quellen.some((q) => q.includes("Gutachten Müller"))).toBe(true);
    expect(b.quellen.some((q) => q.includes("Saldenbestätigung 03/2026"))).toBe(true);
  });
});

describe("Vier-Augen-Freigabe und Export", () => {
  it("erlaubt die Freigabe nur einer anderen Person und den Export erst danach", () => {
    expect(freigabeMoeglich({ status: "ENTWURF", erstelltVonId: "a" }, "a")).toBe("selbst");
    expect(freigabeMoeglich({ status: "ENTWURF", erstelltVonId: "a" }, "b")).toBe("ja");
    expect(freigabeMoeglich({ status: "FREIGEGEBEN", erstelltVonId: "a" }, "b")).toBe("status");
    expect(exportErlaubt("ENTWURF")).toBe(false);
    expect(exportErlaubt("FREIGEGEBEN")).toBe(true);
  });
});
