import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import type { BuchungDaten, KreditDaten } from "@/lib/kredit";
import { monatsende, monatsNummer } from "@/lib/datum";
import { ibanGueltig, ibanKompakt, letzterStand, summiereStaende } from "@/lib/hv-konto";
import { abgeglichen, ausblickZeitraum, belegtImMonat, fehlendeKreditbuchungen, hvZufluss, kontoverlauf, monatsendeAusblick, uebertragsVorschlag, type Bewegung, type BewegungsArt } from "@/lib/gesellschaftskonto";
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

describe("Gesellschaftskonto: Kontoverlauf und Abgleich", () => {
  const stand = (stichtag: string, betrag: string, konto = "Geschäftskonto") => ({ id: stichtag + konto, konto, stichtag, betrag: dezimal(betrag), quelle: `Kontoauszug ${stichtag}` });
  const bew = (datum: string, art: BewegungsArt, betrag: string): Bewegung => ({ id: datum + art, datum, art, betrag: dezimal(betrag), text: "", quelle: "", herkunft: "konto" });

  it("rechnet Monatsendstände aus Anfangsbestand und Bewegungen und zeigt die Abweichung zum Kontoauszug", () => {
    const v = kontoverlauf(
      [stand("2026-09-30", "10000"), stand("2026-10-31", "10700"), stand("2026-11-30", "9000")],
      [bew("2026-10-15", "HV_AUSSCHUETTUNG", "3000"), bew("2026-10-30", "ZINS", "800"), bew("2026-10-30", "TILGUNG", "1500"), bew("2026-11-10", "STEUER", "1200"), bew("2026-12-10", "STEUER", "1")],
      monatsNummer("2026-12-31"),
    );
    expect(v.map((m) => m.ende)).toEqual(["2026-09-30", "2026-10-31", "2026-11-30", "2026-12-31"]);
    expect(v[0].berechnet).toBeNull(); // Anfangsbestand
    expect(v[1].berechnet?.toFixed(2)).toBe("10700.00");
    expect(abgeglichen(v[1].abweichung)).toBe(true);
    expect(v[2].berechnet?.toFixed(2)).toBe("9500.00");
    expect(v[2].abweichung?.toFixed(2)).toBe("-500.00");
    expect(v[2].stand).toMatchObject({ art: "belegt" });
    // Dezember ohne Kontoauszug: berechnet aus dem belegten Novemberstand
    expect(v[3].stand?.art).toBe("berechnet");
    expect(v[3].stand?.betrag.toFixed(2)).toBe("8999.00");
    expect(v[2].jeArt.get("STEUER")?.toFixed(0)).toBe("1200");
  });

  it("belegt nur, wenn jedes bekannte Konto einen Stand im Monat hat", () => {
    const s = [stand("2026-10-31", "100", "A"), stand("2026-10-31", "50", "B"), stand("2026-11-30", "120", "A")];
    expect(belegtImMonat(s, monatsNummer("2026-10-31")).stand?.betrag.toFixed(0)).toBe("150");
    const nov = belegtImMonat(s, monatsNummer("2026-11-30"));
    expect(nov.stand).toBeNull();
    expect(nov.fehlendeKonten).toEqual(["B"]);
    expect(kontoverlauf([], [], monatsNummer(HEUTE))).toEqual([]);
  });

  it("findet fehlende Kreditbuchungen (Rate fällig, keine Bankbuchung)", () => {
    const k = kredit({ buchungen: buchungen("2026-01-31", "2026-09-30") });
    const f = fehlendeKreditbuchungen([k], [], "2026-12-03", monatsNummer("2026-08-31"), monatsNummer("2026-11-30"));
    expect(f.map((x) => x.monat)).toEqual(["2026-10-31", "2026-11-30"]);
  });
});

describe("HV-Ausschüttungen: Durchschnitt je Quartal", () => {
  const a = (datum: string, betrag: string, konto = "K1") => ({ id: datum + konto, datum, betrag: dezimal(betrag), hvKontoId: konto, haus: konto, quelle: "HV-Bericht" });

  it("Summe der letzten 12 Monate ÷ 4, Ausreißer je HV-Konto markiert", () => {
    const z = hvZufluss([a("2025-10-15", "999"), a("2026-01-15", "3000"), a("2026-04-15", "3000"), a("2026-07-15", "5000"), a("2026-10-15", "3000")], monatsNummer(HEUTE));
    expect(z.summe.toFixed(0)).toBe("14000");
    expect(z.quartale).toBe(4);
    expect(z.jeQuartal?.toFixed(0)).toBe("3500");
    expect(z.ausschuettungen.filter((x) => x.ausreisser).map((x) => x.datum)).toEqual(["2026-07-15"]);
  });

  it("kürzere Historie: ÷ Anzahl Quartale seit der ersten Ausschüttung; ohne Ausschüttung unbekannt", () => {
    const z = hvZufluss([a("2026-07-15", "3000"), a("2026-10-15", "3000")], monatsNummer(HEUTE));
    expect(z.kurz).toBe(true);
    expect(z.quartale).toBe(2);
    expect(z.jeQuartal?.toFixed(0)).toBe("3000");
    expect(hvZufluss([], monatsNummer(HEUTE)).jeQuartal).toBeNull();
  });
});

describe("Ausblick und Reichweite", () => {
  const nov = monatsNummer(HEUTE);
  const start = (betrag: string) => ({ betrag: dezimal(betrag), art: "belegt" as const, stichtag: HEUTE });
  const basis = { monat: nov, ausschuettungen: [], bewegungen: [], kontoAbMonat: nov - 11, referenzwerte: [], positionen: [], hvKonten: [] };

  it("Zeitraum: nach dem Monatsende bis zum Ende des nächsten Quartals", () => {
    expect(ausblickZeitraum(nov)).toMatchObject({ vonMonat: nov + 1, bisMonat: monatsNummer("2027-03-31") });
    expect(ausblickZeitraum(monatsNummer("2026-12-31")).bisMonat).toBe(monatsNummer("2027-03-31"));
    expect(ausblickZeitraum(monatsNummer("2026-10-31")).bisMonat).toBe(monatsNummer("2027-03-31"));
  });

  it("reicht mit Puffer = tiefster erwarteter Stand", () => {
    // 4 Monate: HV 4 × 600 = 2.400; Kapitaldienst 4 × 500 = 2.000
    const r = monatsendeAusblick({ ...basis, start: start("1000"), zuflussAnnahme: dezimal(1800), kredite: [kredit()] });
    expect(r.ausblick?.hv?.toFixed(0)).toBe("2400");
    expect(r.ausblick?.zins.plus(r.ausblick.tilgung).toFixed(0)).toBe("2000");
    expect(r.ausblick?.ende?.toFixed(0)).toBe("1400");
    expect(r.ausblick?.ergebnis).toMatchObject({ art: "reicht" });
    if (r.ausblick?.ergebnis.art === "reicht") expect(r.ausblick.ergebnis.puffer.toFixed(0)).toBe("1100");
    expect(r.reichweite.art).toBe("reicht");
  });

  it("Übertrag nötig mit Vorschlag vom größten HV-Guthaben; laufende Ausgaben als Durchschnitt oder Plan", () => {
    const steuer: Bewegung[] = [3, 6, 9].map((m) => ({ id: String(m), datum: `2026-0${m}-10`, art: "STEUER", betrag: dezimal(1200), text: "", quelle: "", herkunft: "konto" }));
    const r = monatsendeAusblick({
      ...basis,
      bewegungen: steuer,
      start: start("200"),
      zuflussAnnahme: dezimal(900),
      kredite: [kredit()],
      hvKonten: [hv("A", "100"), hv("B", "2500"), hv("C", null)],
    });
    // Steuer Ø 3.600 ÷ 12 = 300 je Monat; je Monat 300 − 500 − 300 = −500 → tiefster Stand 200 − 2.000 = −1.800
    expect(r.ausblick?.ausgaben.get("STEUER")).toMatchObject({ herkunft: "durchschnitt" });
    expect(r.ausblick?.ende?.toFixed(0)).toBe("-1800");
    expect(r.ausblick?.ergebnis.art).toBe("uebertrag");
    if (r.ausblick?.ergebnis.art !== "uebertrag") return;
    expect(r.ausblick.ergebnis.fehlbetrag.toFixed(0)).toBe("1800");
    expect(r.ausblick.ergebnis.uebertraege.map((u) => [u.haus, u.betrag.toFixed(0)])).toEqual([["Haus B", "1800"]]);
    // geplante Steuer im Q1/2027 ersetzt dort den Durchschnitt
    const geplant = monatsendeAusblick({
      ...basis,
      bewegungen: steuer,
      start: start("200"),
      zuflussAnnahme: dezimal(900),
      kredite: [kredit()],
      positionen: [{ id: "P", art: "AUSGABE", kontoArt: "STEUER", monat: "2027-03-01", betrag: dezimal(2000), bezeichnung: "KSt-Vorauszahlung" }],
    });
    expect(geplant.ausblick?.ausgaben.get("STEUER")?.betrag.toFixed(0)).toBe("2300"); // Dez. Ø 300 + März Plan 2.000
  });

  it("Reichweite: reicht bis …, danach Fehlbetrag je Quartal; unbekannt ohne Kontostand oder Zufluss", () => {
    const r = monatsendeAusblick({ ...basis, start: start("3000"), zuflussAnnahme: dezimal(900), kredite: [kredit()] });
    // Q4/2026: Dezember +300 − 500 = 2.800; danach je Quartal 900 − 1.500 = −600
    expect(r.quartale[0].bestand.toFixed(0)).toBe("2800");
    expect(r.quartale[1].bestand.toFixed(0)).toBe("2200");
    expect(r.reichweite.art).toBe("endet");
    if (r.reichweite.art === "endet") {
      expect(r.reichweite.fehlbetragJeQuartal?.toFixed(0)).toBe("600");
      expect(r.reichweite.bis).toBe(r.reichweite.ersteLuecke - 1);
    }
    expect(monatsendeAusblick({ ...basis, start: null, zuflussAnnahme: dezimal(1), kredite: [] }).reichweite).toEqual({ art: "unbekannt", grund: "kontostand" });
    expect(monatsendeAusblick({ ...basis, start: start("1"), zuflussAnnahme: null, kredite: [] }).reichweite).toEqual({ art: "unbekannt", grund: "zufluss" });
  });

  it("Übertragsvorschlag: rest, wenn alle HV-Konten nicht reichen", () => {
    const v = uebertragsVorschlag(dezimal(500), [hv("A", "100"), hv("B", "-50")]);
    expect(v.uebertraege).toHaveLength(1);
    expect(v.rest.toFixed(0)).toBe("400");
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
