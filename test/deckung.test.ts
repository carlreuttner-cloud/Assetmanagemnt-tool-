import { describe, expect, it } from "vitest";
import { monatsende, monatsNummer } from "@/lib/datum";
import { deckungsZeitraum, deckungSortwert, deckungWarnung, hvVerfuegbar, naechstesQuartalsende, rechneDeckung, vergleicheDeckung, type HvKontoEingabe } from "@/lib/deckung";
import { dezimal } from "@/lib/geld";
import type { StandWert } from "@/lib/gesellschaftskonto";
import type { KreditDaten } from "@/lib/kredit";
import { quartalsZahlungen, quartalVonMonat } from "@/lib/quartalszahlungen";

const OKT = monatsNummer("2026-10-31");
const NOV = monatsNummer("2026-11-30");

function kredit(teil: Partial<KreditDaten> = {}): KreditDaten {
  return {
    id: "K1",
    gesellschaftId: "G1",
    bezeichnung: "Darlehen monatlich",
    zinsArt: "FEST",
    sollzins: dezimal(3),
    referenzzins: null,
    marge: null,
    ursprungsbetrag: dezimal(120000),
    auszahlungsdatum: "2020-01-15",
    zinsbindungBis: "2030-12-31",
    laufzeitBis: null,
    zahlweise: "MONATLICH",
    tilgungsart: "ANNUITAET",
    anfaenglicheTilgung: null,
    ratenbetrag: dezimal(500),
    haeuser: [],
    buchungen: [],
    salden: [{ stichtag: "2026-09-30", art: "DARLEHEN", betrag: dezimal(100000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
    tilgungsplaene: [],
    ...teil,
  };
}

const quartalsKredit = (teil: Partial<KreditDaten> = {}) => kredit({ id: "K2", bezeichnung: "Darlehen Quartal", zahlweise: "QUARTALSWEISE", ratenbetrag: dezimal(3000), ...teil });
const konto = (betrag: string | number): StandWert => ({ betrag: dezimal(String(betrag)), art: "belegt", stichtag: monatsende(OKT) });

function hv(haus: string, stand: string | null, teil: Partial<HvKontoEingabe> = {}): HvKontoEingabe {
  return {
    hvKontoId: `hv-${haus}`,
    hausId: `h-${haus}`,
    haus,
    stand: stand === null ? null : { betrag: dezimal(stand), stichtag: "2026-10-31", quelle: "HV-Bericht" },
    veraltet: false,
    mindestbestand: null,
    ueberweisungen: [],
    ...teil,
  };
}

const basis = { monat: OKT, referenzwerte: [], mindestliquiditaet: null };

describe("Zeitraum", () => {
  it("nächstes Quartalsende", () => {
    expect(monatsende(naechstesQuartalsende(OKT))).toBe("2026-12-31");
    expect(monatsende(naechstesQuartalsende(NOV))).toBe("2026-12-31");
    expect(monatsende(naechstesQuartalsende(monatsNummer("2026-12-31")))).toBe("2027-03-31");
  });

  it("nur monatliche Kredite: bis Ende Folgemonat", () => {
    const z = deckungsZeitraum([kredit()], OKT);
    expect(monatsende(z.zahltermin!)).toBe("2026-11-30");
    expect(monatsende(z.bisMonat)).toBe("2026-11-30");
    expect(z.periode).toBe("MONATLICH");
    const d = rechneDeckung({ ...basis, kredite: [kredit()], konto: konto(10000), hvKonten: [] });
    expect(d.kredite[0].raten).toHaveLength(1);
    // Annuität: Rate 500 € = Zins (Restschuld × 3 % ÷ 12) + Tilgung
    expect(d.zins.plus(d.tilgung).toFixed(2)).toBe("500.00");
    expect(d.zins.greaterThan(240) && d.zins.lessThan(251)).toBe(true);
    expect(d.faellig!.toFixed(2)).toBe("500.00");
  });

  it("gemischt monatlich + quartalsweise: bis Quartalsende, monatliche Raten zählen mit", () => {
    const z = deckungsZeitraum([kredit(), quartalsKredit()], OKT);
    expect(monatsende(z.zahltermin!)).toBe("2026-11-30");
    expect(monatsende(z.bisMonat)).toBe("2026-12-31");
    expect(z.periode).toBe("QUARTALSWEISE");
    const d = rechneDeckung({ ...basis, kredite: [kredit(), quartalsKredit()], konto: konto(10000), hvKonten: [] });
    const monatlich = d.kredite.find((k) => k.kreditId === "K1")!;
    const quartal = d.kredite.find((k) => k.kreditId === "K2")!;
    expect(monatlich.raten.map((r) => r.monat)).toEqual(["2026-11-30", "2026-12-31"]);
    expect(quartal.raten.map((r) => r.monat)).toEqual(["2026-12-31"]);
    expect(d.faellig!.equals(monatlich.summe.plus(quartal.summe))).toBe(true);
  });

  it("Umschalter „bis Quartalsende“ gilt auch bei nur monatlichen Krediten", () => {
    const z = deckungsZeitraum([kredit()], OKT, "quartal");
    expect(monatsende(z.bisMonat)).toBe("2026-12-31");
    expect(z.bisQuartalsende).toBe(true);
  });

  it("jährliche Rate außerhalb des Zeitraums: nur Hinweis, ändert Fällig nicht", () => {
    const jahr = kredit({ id: "K3", bezeichnung: "Darlehen jährlich", zahlweise: "JAEHRLICH", ratenbetrag: dezimal(9000) });
    const ohne = rechneDeckung({ ...basis, kredite: [kredit()], konto: konto(10000), hvKonten: [] });
    const mit = rechneDeckung({ ...basis, kredite: [kredit(), jahr], konto: konto(10000), hvKonten: [] });
    expect(monatsende(mit.zeitraum.bisMonat)).toBe("2026-11-30");
    expect(mit.faellig!.equals(ohne.faellig!)).toBe(true);
    expect(mit.spaeter).toHaveLength(1);
    expect(mit.spaeter[0].monat).toBe("2026-12-31");
    expect(mit.spaeter[0].betrag!.greaterThan(0)).toBe(true);
  });

  it("Fällig je Kredit und Quartal = „Zins & Tilgung je Quartal“ (gleiche Sicht)", () => {
    // Ist-Buchung zum gewählten Monatsende (September): Plan beginnt erst im Oktober, wie auf der Quartalsseite
    const sep = [
      { datum: "2026-09-30", art: "ZINS", betrag: dezimal(250) },
      { datum: "2026-09-30", art: "TILGUNG", betrag: dezimal(250) },
    ] as KreditDaten["buchungen"];
    const kredite = [kredit({ buchungen: sep }), quartalsKredit()];
    const d = rechneDeckung({ ...basis, monat: monatsNummer("2026-09-30"), wahl: "quartal", kredite, konto: konto(10000), hvKonten: [] });
    for (const k of kredite) {
      // Quartalsseite: Standardzeitraum ab vier Quartalen zurück
      const q = quartalsZahlungen(k, [], "2026-09-30", quartalVonMonat(OKT) - 4, quartalVonMonat(OKT) + 3).find((x) => x.quartal === quartalVonMonat(OKT))!;
      const z = d.kredite.find((x) => x.kreditId === k.id)!;
      expect(z.zins.toFixed(2)).toBe(q.zins!.toFixed(2));
      expect(z.tilgung.toFixed(2)).toBe(q.tilgung!.toFixed(2));
    }
  });
});

describe("Stufen", () => {
  const kredite = [kredit()]; // fällig 500

  it("reicht, mit Puffer; Grenzfall Überdeckung genau 0 reicht", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(12800), hvKonten: [] });
    expect(d.ergebnis).toMatchObject({ stufe: "reicht" });
    expect(d.ergebnis.stufe === "reicht" && d.ergebnis.puffer.toFixed(2)).toBe("12300.00");
    const null0 = rechneDeckung({ ...basis, kredite, konto: konto(500), hvKonten: [] });
    expect(null0.ergebnis.stufe).toBe("reicht");
    expect(null0.ueberdeckung!.isZero()).toBe(true);
  });

  it("Übertrag nötig: größtes HV-Guthaben zuerst, Puffer danach", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(100), hvKonten: [hv("Musterstraße 5", "8000"), hv("Lindenhof", "300")] });
    expect(d.ergebnis.stufe).toBe("uebertrag");
    if (d.ergebnis.stufe !== "uebertrag") return;
    expect(d.ergebnis.fehlbetrag.toFixed(2)).toBe("400.00");
    expect(d.ergebnis.uebertraege.map((u) => [u.haus, u.betrag.toFixed(2)])).toEqual([["Musterstraße 5", "400.00"]]);
    expect(d.ergebnis.pufferNach.toFixed(2)).toBe("7900.00");
  });

  it("Einzahlung nötig nach Übertrag aller verfügbaren HV-Guthaben", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(-1000), hvKonten: [hv("A", "200"), hv("B", "100")] });
    expect(d.ergebnis.stufe).toBe("einzahlung");
    if (d.ergebnis.stufe !== "einzahlung") return;
    expect(d.ergebnis.betrag.toFixed(2)).toBe("1200.00");
    expect(d.ergebnis.hvSumme.toFixed(2)).toBe("300.00");
    expect(d.ergebnis.uebertraege).toHaveLength(2);
  });

  it("unbekannt ohne Kontostand der Gesellschaft", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: null, hvKonten: [] });
    expect(d.ergebnis).toMatchObject({ stufe: "unbekannt", konto: true });
    expect(d.ueberdeckung).toBeNull();
  });

  it("unbekannt, wenn eine fällige Rate fehlt (Restschuld fehlt)", () => {
    const d = rechneDeckung({ ...basis, kredite: [kredit({ salden: [] })], konto: konto(100000), hvKonten: [] });
    expect(d.faellig).toBeNull();
    expect(d.ergebnis).toMatchObject({ stufe: "unbekannt", konto: false, raten: ["Darlehen monatlich"] });
  });

  it("HV-Stand fehlt, wird aber nicht gebraucht: reicht", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(1000), hvKonten: [hv("A", null)] });
    expect(d.ergebnis.stufe).toBe("reicht");
    expect(d.hvFehlt).toEqual(["A"]);
  });

  it("HV-Stand fehlt und wird gebraucht: unbekannt mit Teilvorschlag", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "200"), hv("B", null)] });
    expect(d.ergebnis.stufe).toBe("unbekannt");
    if (d.ergebnis.stufe !== "unbekannt") return;
    expect(d.ergebnis.hv).toEqual(["B"]);
    expect(d.ergebnis.fehlbetrag!.toFixed(2)).toBe("500.00");
    expect(d.ergebnis.uebertraege.map((u) => u.betrag.toFixed(2))).toEqual(["200.00"]);
  });

  it("HV-Stand fehlt, bekannte Konten reichen: Übertrag aus den bekannten", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "2000"), hv("B", null)] });
    expect(d.ergebnis.stufe).toBe("uebertrag");
    expect(d.hvFehlt).toEqual(["B"]);
  });

  it("Mindestbestand größer als Stand: verfügbar 0, nicht negativ", () => {
    const [k] = hvVerfuegbar([hv("A", "1000", { mindestbestand: dezimal(5000) })], "2026-10-31");
    expect(k.verfuegbar!.toFixed(2)).toBe("0.00");
    const d = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "1000", { mindestbestand: dezimal(5000) })] });
    expect(d.ergebnis).toMatchObject({ stufe: "einzahlung" });
    expect(d.ohneMindestbestand).toEqual([]);
  });

  it("Mindestbestand mindert verfügbar; leer = ganzer Stand und Marke", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "3000", { mindestbestand: dezimal(2000) }), hv("B", "100")] });
    expect(d.hvSumme.toFixed(2)).toBe("1100.00");
    expect(d.ohneMindestbestand).toEqual(["B"]);
  });

  it("Überweisung nach dem HV-Stichtag bis zum Monatsende zählt nicht doppelt, danach schon im HV-Stand", () => {
    const k = hv("A", "5000", {
      stand: { betrag: dezimal(5000), stichtag: "2026-10-15", quelle: "HV-Bericht" },
      ueberweisungen: [
        { datum: "2026-10-20", betrag: dezimal(1500) },
        { datum: "2026-11-05", betrag: dezimal(800) },
        { datum: "2026-10-15", betrag: dezimal(999) },
      ],
    });
    const [v] = hvVerfuegbar([k], "2026-10-31");
    expect(v.schonUeberwiesen.toFixed(2)).toBe("1500.00");
    expect(v.verfuegbar!.toFixed(2)).toBe("3500.00");
  });

  it("Mindestliquidität ändert die Stufe nicht, gibt aber eine Marke", () => {
    const d = rechneDeckung({ ...basis, mindestliquiditaet: dezimal(20000), kredite, konto: konto(12800), hvKonten: [] });
    expect(d.ergebnis.stufe).toBe("reicht");
    expect(d.unterMindest).toBe(true);
  });

  it("veralteter HV-Stand zählt, wird aber markiert", () => {
    const d = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "5000", { veraltet: true })] });
    expect(d.ergebnis.stufe).toBe("uebertrag");
    expect(d.veraltet).toEqual(["A"]);
  });
});

describe("Sonderfälle der Kredite", () => {
  it("schon zurückgezahlter Kredit: keine Rate", () => {
    const k = kredit({ salden: [{ stichtag: "2026-09-30", art: "DARLEHEN", betrag: dezimal(0), quelle: "KONTOAUSZUG", status: "BELEGT" }] });
    const d = rechneDeckung({ ...basis, kredite: [k], konto: konto(100), hvKonten: [] });
    expect(d.zeitraum.zahltermin).toBeNull();
    expect(d.ergebnis.stufe).toBe("keineRate");
  });

  it("Schlusszahlung im Zeitraum zählt mit und ist eigens ausgewiesen", () => {
    const k = kredit({ laufzeitBis: "2026-11-30" });
    const d = rechneDeckung({ ...basis, kredite: [k], konto: konto(100000), hvKonten: [] });
    expect(d.schlusszahlung.greaterThan(90000)).toBe(true);
    expect(d.faellig!.equals(d.zins.plus(d.tilgung).plus(d.schlusszahlung))).toBe(true);
    expect(d.kredite[0].schlusszahlung.greaterThan(0)).toBe(true);
  });
});

describe("Sortierung und Warnung", () => {
  const kredite = [kredit()];
  const reicht = rechneDeckung({ ...basis, kredite, konto: konto(1000), hvKonten: [] });
  const reichtKnapp = rechneDeckung({ ...basis, kredite, konto: konto(600), hvKonten: [] });
  const uebertrag = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [hv("A", "5000")] });
  const einzahlungKlein = rechneDeckung({ ...basis, kredite, konto: konto(0), hvKonten: [] });
  const einzahlungGross = rechneDeckung({ ...basis, kredite, konto: konto(-5000), hvKonten: [] });
  const unbekannt = rechneDeckung({ ...basis, kredite, konto: null, hvKonten: [] });

  it("Einzahlung (größte zuerst), Übertrag, unbekannt, reicht (kleinster Puffer zuerst)", () => {
    const liste = [reicht, unbekannt, einzahlungKlein, reichtKnapp, uebertrag, einzahlungGross].sort(vergleicheDeckung);
    expect(liste).toEqual([einzahlungGross, einzahlungKlein, uebertrag, unbekannt, reichtKnapp, reicht]);
    const nachWert = [reicht, unbekannt, einzahlungKlein, reichtKnapp, uebertrag, einzahlungGross].sort((a, b) => Number(deckungSortwert(a)) - Number(deckungSortwert(b)));
    expect(nachWert).toEqual(liste);
  });

  it("Warnung: Einzahlung hoch; Übertrag mittel nur unter 14 Tagen bis zum Zahltermin", () => {
    expect(deckungWarnung(einzahlungKlein, "2026-11-01")).toMatchObject({ stufe: "hoch", zahltermin: "2026-11-30" });
    expect(deckungWarnung(uebertrag, "2026-11-01")).toBeNull();
    expect(deckungWarnung(uebertrag, "2026-11-20")).toMatchObject({ stufe: "mittel", art: "uebertrag" });
    expect(deckungWarnung(reicht, "2026-11-29")).toBeNull();
  });
});
