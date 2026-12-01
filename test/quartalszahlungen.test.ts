import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import type { BuchungDaten, KreditDaten } from "@/lib/kredit";
import { monatsende, monatsNummer } from "@/lib/datum";
import {
  quartalAusSchluessel,
  quartalSchluessel,
  quartalsende,
  quartalsZahlungen,
  quartalVonDatum,
  standardZeitraum,
  summiereQuartal,
} from "@/lib/quartalszahlungen";

const HEUTE = "2026-12-01";

/** Monatliche Zins- und Tilgungsbuchungen am Monatsende von bis (einschließlich). */
function buchungen(von: string, bis: string, zins = "250", tilgung = "250"): BuchungDaten[] {
  const liste: BuchungDaten[] = [];
  for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) {
    liste.push({ datum: monatsende(m), art: "ZINS", betrag: dezimal(zins), saldoNach: null });
    liste.push({ datum: monatsende(m), art: "TILGUNG", betrag: dezimal(tilgung), saldoNach: null });
  }
  return liste;
}

function kredit(teil: Partial<KreditDaten> = {}): KreditDaten {
  return {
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
    buchungen: buchungen("2025-07-31", "2026-11-30"),
    salden: [{ stichtag: "2026-11-30", art: "DARLEHEN", betrag: dezimal(100000), quelle: "KONTOAUSZUG", status: "BELEGT" }],
    tilgungsplaene: [],
    ...teil,
  };
}

describe("Quartale", () => {
  it("rechnet Quartalsnummern, Enden und Schlüssel", () => {
    const q = quartalVonDatum("2026-11-15");
    expect(quartalSchluessel(q)).toBe("2026-4");
    expect(quartalsende(q)).toBe("2026-12-31");
    expect(quartalAusSchluessel("2026-4")).toBe(q);
    expect(quartalAusSchluessel("2026-5")).toBeNull();
    const z = standardZeitraum(HEUTE);
    expect(quartalSchluessel(z.von)).toBe("2025-4");
    expect(quartalSchluessel(z.bis)).toBe("2027-4");
  });
});

describe("quartalsZahlungen", () => {
  const q = (s: string) => quartalAusSchluessel(s)!;

  it("vergangene Quartale aus Ist-Buchungen, Sondertilgung getrennt", () => {
    const k = kredit({ buchungen: [...buchungen("2025-07-31", "2026-11-30"), { datum: "2026-09-30", art: "SONDERTILGUNG", betrag: dezimal(5000), saldoNach: null }] });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2026-3"), q("2026-3"));
    expect(z.art).toBe("ist");
    expect(z.zins!.toFixed(2)).toBe("750.00");
    expect(z.tilgung!.toFixed(2)).toBe("750.00");
    expect(z.summe!.toFixed(2)).toBe("1500.00");
    expect(z.sondertilgung.toFixed(2)).toBe("5000.00");
    expect(z.unvollstaendig).toBe(false);
  });

  it("laufendes Quartal: Oktober/November Ist, Dezember Plan", () => {
    const [z] = quartalsZahlungen(kredit(), [], HEUTE, q("2026-4"), q("2026-4"));
    expect(z.art).toBe("gemischt");
    expect(z.monate.map((m) => m.art)).toEqual(["ist", "ist", "plan"]);
    // Dezember: 100.000 × 3 % ÷ 12 = 250 Zins, Rate 500 → 250 Tilgung
    expect(z.monate[2].zins.toFixed(2)).toBe("250.00");
    expect(z.monate[2].tilgung.toFixed(2)).toBe("250.00");
    expect(z.summe!.toFixed(2)).toBe("1500.00");
  });

  it("kommende Quartale als Plan, Restschuld fortgeschrieben", () => {
    const [z] = quartalsZahlungen(kredit(), [], HEUTE, q("2027-1"), q("2027-1"));
    expect(z.art).toBe("plan");
    expect(z.monate).toHaveLength(3);
    expect(z.summe!.toFixed(2)).toBe("1500.00");
    // Saldo nach Dezember 99.750 → Januar-Zins 249,38
    expect(z.monate[0].zins.toFixed(2)).toBe("249.38");
  });

  it("fehlende Ist-Buchungen: unvollständig, nie mit Plan aufgefüllt", () => {
    const k = kredit({ buchungen: buchungen("2025-07-31", "2026-07-31") });
    const [sep, ] = quartalsZahlungen(k, [], HEUTE, q("2026-3"), q("2026-3"));
    expect(sep.unvollstaendig).toBe(true);
    expect(sep.fehlendeIst).toEqual(["2026-08-31", "2026-09-30"]);
    expect(sep.summe!.toFixed(2)).toBe("500.00");
    const [okt] = quartalsZahlungen(k, [], "2026-12-01", q("2026-4"), q("2026-4"));
    // Oktober und November ohne Buchung, Dezember Plan
    expect(okt.fehlendeIst).toEqual(["2026-10-31", "2026-11-30"]);
    expect(okt.unvollstaendig).toBe(true);
  });

  it("ganz ohne Buchungen im vergangenen Quartal: unbekannt statt 0", () => {
    const k = kredit({ buchungen: [] });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2026-2"), q("2026-2"));
    expect(z.zins).toBeNull();
    expect(z.summe).toBeNull();
  });

  it("Plan unbekannt ohne Restschuld", () => {
    const k = kredit({ buchungen: [], salden: [], zinsArt: "VARIABEL", sollzins: null, referenzzins: "3M-EURIBOR" });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2027-2"), q("2027-2"));
    expect(z.summe).toBeNull();
    expect(z.planLuecke).toBe("saldo");
    expect(z.fehlendePlan).toHaveLength(3);
  });

  it("vierteljährliche Zahlweise: eine Rate je Quartal; Tilgungsplan hat Vorrang", () => {
    const k = kredit({
      zahlweise: "QUARTALSWEISE",
      buchungen: [],
      tilgungsplaene: [
        {
          version: 1,
          gueltigAb: "2020-01-15",
          zeilen: [{ faelligAm: "2027-03-31", zins: dezimal(700), tilgung: dezimal(800), rate: dezimal(1500), restschuld: dezimal(90000) }],
        },
      ],
    });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2027-1"), q("2027-1"));
    expect(z.monate).toHaveLength(1);
    expect(z.monate[0].quelle).toBe("tilgungsplan");
    expect(z.summe!.toFixed(2)).toBe("1500.00");
  });

  it("Plan nach Ende der Zinsbindung ist als Annahme gekennzeichnet", () => {
    const k = kredit({ zinsbindungBis: "2027-01-31" });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2027-1"), q("2027-1"));
    expect(z.monate.map((m) => !!m.nachZinsbindung)).toEqual([false, true, true]);
  });

  it("zurückgezahlter Kredit: keine fälligen Raten, keine Lücke", () => {
    const k = kredit({ buchungen: [], salden: [{ stichtag: "2026-03-31", art: "DARLEHEN", betrag: dezimal(0), quelle: "KONTOAUSZUG", status: "BELEGT" }] });
    const [z] = quartalsZahlungen(k, [], HEUTE, q("2026-3"), q("2026-3"));
    expect(z.unvollstaendig).toBe(false);
    expect(z.summe!.toFixed(2)).toBe("0.00");
  });
});

describe("summiereQuartal", () => {
  it("unbekannte Kredite machen die Summe unvollständig, nicht 0", () => {
    const q4 = quartalAusSchluessel("2026-3")!;
    const a = quartalsZahlungen(kredit(), [], HEUTE, q4, q4);
    const b = quartalsZahlungen(kredit({ id: "K2", buchungen: [] }), [], HEUTE, q4, q4);
    const s = summiereQuartal(q4, [...a, ...b]);
    expect(s.kredite).toBe(2);
    expect(s.unvollstaendig).toBe(1);
    expect(s.summe!.toFixed(2)).toBe("1500.00");
    const nur = summiereQuartal(q4, b);
    expect(nur.summe).toBeNull();
  });
});
