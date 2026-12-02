import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import type { BuchungDaten, KreditDaten } from "@/lib/kredit";
import { monatsende, monatsNummer } from "@/lib/datum";
import { ibanGueltig, ibanKompakt, letzterStand, summiereStaende } from "@/lib/hv-konto";
import { kapitaldienstQuartal, uebertragsVorschlag } from "@/lib/kapitaldienst-quartal";
import { quartalAusSchluessel } from "@/lib/quartalszahlungen";
import { reichweite, zuflussJeQuartal } from "@/lib/reichweite";
import { entgangeneMiete, leerstandStand } from "@/lib/leerstand";
import { demoHvBericht, istVermutlichHvBericht, ordneEinheitZu, pruefeHvBericht } from "@/lib/hv-bericht";

const HEUTE = "2026-11-30";

function buchungen(von: string, bis: string, zins = "250", tilgung = "250"): BuchungDaten[] {
  const liste: BuchungDaten[] = [];
  for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) {
    liste.push({ datum: monatsende(m), art: "ZINS", betrag: dezimal(zins), saldoNach: null });
    liste.push({ datum: monatsende(m), art: "TILGUNG", betrag: dezimal(tilgung), saldoNach: null });
  }
  return liste;
}

const kredit = (teil: Partial<KreditDaten> = {}): KreditDaten => ({
  id: "K1",
  gesellschaftId: "G1",
  bezeichnung: "Darlehen",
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
  buchungen: buchungen("2024-07-31", "2026-11-30"),
  salden: [{ stichtag: "2026-11-30", art: "DARLEHEN", betrag: dezimal(100000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
  tilgungsplaene: [],
  ...teil,
});

const hv = (id: string, betrag: string | null) => ({ hvKontoId: id, hausId: `H${id}`, haus: `Haus ${id}`, betrag: betrag === null ? null : dezimal(betrag), stichtag: betrag === null ? null : "2026-10-31", veraltet: false });

describe("HV-Konto", () => {
  it("prüft IBAN mit Prüfziffer", () => {
    expect(ibanGueltig("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanGueltig("DE88 3704 0044 0532 0130 00")).toBe(false);
    expect(ibanKompakt("de89 3704 0044 0532 0130 00")).toBe("DE89370400440532013000");
  });

  it("nimmt den jüngsten Stand bis zum Stichtag und markiert ältere als 45 Tage", () => {
    const s = (stichtag: string, betrag: string) => ({ id: stichtag, stichtag, betrag: dezimal(betrag), quelle: "HV-Bericht" });
    const a = letzterStand([s("2026-08-31", "100"), s("2026-09-30", "200"), s("2026-12-31", "999")], HEUTE);
    expect(a.stand?.betrag.toFixed(0)).toBe("200");
    expect(a.veraltet).toBe(true); // 61 Tage
    expect(letzterStand([s("2026-10-31", "1")], HEUTE).veraltet).toBe(false);
    const summe = summiereStaende([a, letzterStand([], HEUTE)]);
    expect(summe.summe?.toFixed(0)).toBe("200");
    expect(summe.ohneStand).toBe(1);
    expect(summiereStaende([letzterStand([], HEUTE)]).summe).toBeNull();
  });
});

describe("Kapitaldienst zum Quartalsende", () => {
  const q4 = quartalAusSchluessel("2026-4")!;

  it("Fehlbetrag mit Übertrag vom größten HV-Guthaben zuerst", () => {
    const r = kapitaldienstQuartal({
      gesellschaftId: "G1", quartal: q4, heute: HEUTE, kredite: [kredit()], referenzwerte: [],
      kontostand: { betrag: dezimal(200), stichtag: HEUTE }, hvKonten: [hv("A", "100"), hv("B", "250"), hv("C", null)], mindestpuffer: null,
    });
    expect(r.faellig.summe.toFixed(2)).toBe("500.00"); // nur Dezember
    expect(r.ergebnis.art).toBe("fehlbetrag");
    if (r.ergebnis.art !== "fehlbetrag") return;
    expect(r.ergebnis.fehlbetrag.toFixed(2)).toBe("300.00");
    expect(r.ergebnis.uebertraege.map((u) => [u.haus, u.betrag.toFixed(0)])).toEqual([["Haus B", "250"], ["Haus A", "50"]]);
    expect(r.ergebnis.rest.toFixed(0)).toBe("0");
  });

  it("Puffer und unter Mindestpuffer; unbekannt ohne Kontostand", () => {
    const basis = { gesellschaftId: "G1", quartal: q4, heute: HEUTE, kredite: [kredit()], referenzwerte: [], hvKonten: [] };
    const r = kapitaldienstQuartal({ ...basis, kontostand: { betrag: dezimal(1000), stichtag: HEUTE }, mindestpuffer: dezimal(800) });
    expect(r.ergebnis).toMatchObject({ art: "reicht", unterMindest: true });
    if (r.ergebnis.art === "reicht") expect(r.ergebnis.puffer.toFixed(0)).toBe("500");
    expect(kapitaldienstQuartal({ ...basis, kontostand: null, mindestpuffer: null }).ergebnis).toEqual({ art: "unbekannt", grund: "kontostand" });
  });

  it("älterer Kontostand: Zahlungen ab dessen Stichtag zählen mit", () => {
    const r = kapitaldienstQuartal({
      gesellschaftId: "G1", quartal: q4, heute: HEUTE, kredite: [kredit()], referenzwerte: [],
      kontostand: { betrag: dezimal(5000), stichtag: "2026-09-30" }, hvKonten: [], mindestpuffer: null,
    });
    expect(r.faellig.summe.toFixed(2)).toBe("1500.00"); // Okt., Nov. (Ist), Dez. (Plan)
  });

  it("Übertragsvorschlag: rest, wenn alle HV-Konten nicht reichen", () => {
    const v = uebertragsVorschlag(dezimal(500), [hv("A", "100"), hv("B", "-50")]);
    expect(v.uebertraege).toHaveLength(1);
    expect(v.rest.toFixed(0)).toBe("400");
  });
});

describe("Reichweite", () => {
  const ueb = (von: string, bis: string, betrag: string) => {
    const l = [];
    for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) l.push({ datum: monatsende(m).slice(0, 8) + "15", betrag: dezimal(betrag) });
    return l;
  };

  it("Zufluss: Durchschnitt der letzten 4 Quartale, Ausreißer markiert", () => {
    const u = [...ueb("2025-07-31", "2026-09-30", "300"), { datum: "2026-05-20", betrag: dezimal(900) }];
    const z = zuflussJeQuartal(u, HEUTE);
    expect(z.quartale.map((q) => q.summe.toFixed(0))).toEqual(["900", "900", "1800", "900"]);
    expect(z.quartale.map((q) => q.ausreisser)).toEqual([false, false, true, false]);
    expect(z.durchschnitt?.toFixed(0)).toBe("1125");
    expect(zuflussJeQuartal([], HEUTE).durchschnitt).toBeNull();
  });

  it("reicht bis …, danach Fehlbetrag je Quartal", () => {
    const r = reichweite({
      heute: HEUTE, kontostand: { betrag: dezimal(3000), stichtag: HEUTE }, ueberweisungen: [], zuflussAnnahme: dezimal(900),
      kredite: [kredit()], referenzwerte: [], positionen: [], mindestpuffer: null,
    });
    // Q4/2026: nur Dezember: +300 − 500 = 2800; danach je Quartal 900 − 1500 = −600
    expect(r.quartale[0].bestand.toFixed(0)).toBe("2800");
    expect(r.quartale[1].bestand.toFixed(0)).toBe("2200");
    expect(r.status.art).toBe("endet");
    if (r.status.art !== "endet") return;
    expect(r.status.fehlbetragJeQuartal?.toFixed(0)).toBe("600");
    expect(r.status.bis).toBe(r.status.ersteLuecke - 1);
  });

  it("unbekannt ohne Kontostand oder Zufluss (nie 0)", () => {
    const basis = { heute: HEUTE, kredite: [kredit()], referenzwerte: [], positionen: [], mindestpuffer: null, ueberweisungen: [] };
    expect(reichweite({ ...basis, kontostand: null, zuflussAnnahme: dezimal(1) }).status).toEqual({ art: "unbekannt", grund: "kontostand" });
    expect(reichweite({ ...basis, kontostand: { betrag: dezimal(1), stichtag: HEUTE }, zuflussAnnahme: null }).status).toEqual({ art: "unbekannt", grund: "zufluss" });
  });
});

describe("Leerstand: Status und entgangene Miete", () => {
  const m = (gemeldetAm: string, status: "IN_RENOVIERUNG" | "FREIGEGEBEN" | "IN_VERMARKTUNG" | "MIETVERTRAG_UNTERSCHRIEBEN", freigegebenAb: string | null = null) => ({
    id: gemeldetAm, gemeldetAm, status, freigegebenAb, einzugAb: null, quelle: "HV-Bericht", erfasstVonName: null,
  });

  it("jüngste Meldung zählt, Freigabe aus Datum oder erster Freigabe-Meldung, ältere Leerstände ignoriert", () => {
    const s = leerstandStand([m("2025-01-10", "FREIGEGEBEN"), m("2026-07-05", "IN_RENOVIERUNG"), m("2026-09-01", "FREIGEGEBEN"), m("2026-10-01", "IN_VERMARKTUNG")], "2026-07-01", HEUTE);
    expect(s.meldung?.status).toBe("IN_VERMARKTUNG");
    expect(s.freigegebenSeit?.datum).toBe("2026-09-01");
    expect(s.tageLeer).toBe(152);
    expect(s.tageFreigegeben).toBe(90);
    const geplant = leerstandStand([m("2026-11-20", "IN_RENOVIERUNG", "2026-12-21")], "2026-07-01", HEUTE);
    expect(geplant.freigegebenSeit).toBeNull();
    expect(geplant.freigabeGeplant?.datum).toBe("2026-12-21");
  });

  it("entgangene Soll-Miete taggenau, unbekannt ohne erwartete Miete", () => {
    expect(entgangeneMiete(dezimal(730), 30)?.toFixed(2)).toBe("720.00");
    expect(entgangeneMiete(null, 30)).toBeNull();
    expect(entgangeneMiete(dezimal(730), null)).toBeNull();
  });
});

describe("HV-Bericht", () => {
  const seiten = [
    [
      "Hausverwaltungsbericht (Demo) – Muster Hausverwaltung",
      "Objekt: Am Park 3, 10115 Berlin",
      "Stichtag 31.10.2026",
      "Objektkonto IBAN DE89 3704 0044 0532 0130 00",
      "Kontostand Objektkonto: 12.345,67 €",
      "Mietrückstände gesamt: 1.200,00 €",
      "Kautionen (Treuhandkonto): 30.000,00 €",
      "Überweisung an Eigentümer am 15.10.2026: 8.500,00 €",
      "Leerstand: WE 03 – freigegeben ab 01.10.2026, in Vermarktung",
    ].join("\n"),
  ];

  it("erkennt den Bericht und liest Werte mit Fundstelle (Musterauslese)", () => {
    expect(istVermutlichHvBericht(seiten[0])).toBe(true);
    expect(istVermutlichHvBericht("Rechnung Nr. 4711 Dachdecker")).toBe(false);
    const b = pruefeHvBericht(demoHvBericht(seiten), seiten, false);
    expect(b.istHvBericht).toBe(true);
    expect(b.stichtag?.wert).toBe("2026-10-31");
    expect(b.iban).toBe("DE89370400440532013000");
    expect(String(b.werte.kontostand?.wert)).toBe("12345.67");
    expect(String(b.werte.kautionen?.wert)).toBe("30000");
    expect(b.ueberweisungen).toEqual([expect.objectContaining({ datum: "2026-10-15", seite: 1 })]);
    expect(String(b.ueberweisungen[0].betrag)).toBe("8500");
    expect(b.leerstaende[0]).toMatchObject({ einheit: "WE 03", status: "IN_VERMARKTUNG", freigegebenAb: "2026-10-01" });
  });

  it("verwirft Werte, die nicht im Zitat stehen", () => {
    const b = pruefeHvBericht(
      { istHvBericht: true, begruendung: "", stichtag: "2026-10-31", stichtagSeite: 1, stichtagZitat: "Stichtag 31.10.2026", objekt: "", iban: "", werte: [{ feld: "kontostand", wert: "99999", seite: 1, zitat: "erfunden" }], ueberweisungen: [], leerstaende: [] },
      seiten,
      false,
    );
    expect(b.werte.kontostand).toBeUndefined();
    expect(b.verworfen.length).toBeGreaterThan(0);
  });

  it("ordnet Einheiten nur bei eindeutiger Bezeichnung zu", () => {
    const e = [{ id: "1", bezeichnung: "WE 03" }, { id: "2", bezeichnung: "WE 04" }];
    expect(ordneEinheitZu("we 03", e)?.id).toBe("1");
    expect(ordneEinheitZu("WE", e)).toBeNull();
  });
});
