import { describe, expect, it } from "vitest";
import { de } from "@/i18n/de";
import { dokumentStatus } from "@/lib/dokumente";
import { dezimal } from "@/lib/geld";
import { leseVersicherungsImport, IMPORT_SPALTEN, type ImportTexte } from "@/lib/import/versicherungen";
import {
  bewertePolice,
  gebaeudenachweis,
  laufzeit,
  nachfolger,
  pflichtdeckung,
  policeAktiv,
  pruefeAuflage,
  summiere,
  unterversicherung,
  versicherungssumme,
  versicherungsTermine,
  vollstaendig,
  type PoliceDaten,
} from "@/lib/versicherung";

const STICHTAG = "2026-12-03";
const VORLAUF = { ablaufTage: 90, kuendigungTage: 30 };

function police(teil: Partial<PoliceDaten> = {}): PoliceDaten {
  return {
    id: "p1",
    gesellschaftId: "g1",
    hausId: "h1",
    art: "WOHNGEBAEUDE",
    beginn: "2022-01-01",
    ablauf: "2023-01-01",
    kuendigungsfristMonate: 3,
    automatischeVerlaengerung: true,
    verlaengerungMonate: 12,
    kuendigenZum: null,
    gekuendigtZum: null,
    versicherungssumme: dezimal("1000000"),
    wert1914: null,
    anpassungsfaktor: null,
    jahrespraemie: dezimal("1200"),
    risiken: { feuer: true, leitungswasser: true, sturmHagel: true, elementar: false, mietausfall: null },
    kredite: [],
    ...teil,
  };
}
const HAUS = { id: "h1", gesellschaftId: "g1", nurGewerbe: false };

describe("Laufzeit und letzter Kündigungstermin", () => {
  it("schreibt den Ablauf bei automatischer Verlängerung bis nach dem Stichtag fort", () => {
    const lz = laufzeit(police(), STICHTAG);
    expect(lz.periodeEnde).toBe("2027-01-01");
    expect(lz.fortgeschrieben).toBe(true);
    expect(lz.verlaengertSich).toBe(true);
    // 01.10.2026 ist vorbei: nächster Kündigungstermin zum Ablauf 01.01.2028
    expect(lz.kuendigungstermin).toEqual({ datum: "2027-10-01", zumAblauf: "2028-01-01" });
  });

  it("zeigt den Kündigungstermin der laufenden Periode, solange er nicht vorbei ist", () => {
    const lz = laufzeit(police({ ablauf: "2027-04-01" }), STICHTAG);
    expect(lz.kuendigungstermin).toEqual({ datum: "2027-01-01", zumAblauf: "2027-04-01" });
  });

  it("lässt Ablauf und Frist unbekannt statt zu schätzen", () => {
    expect(laufzeit(police({ ablauf: null }), STICHTAG).periodeEnde).toBeNull();
    const ohneFrist = laufzeit(police({ kuendigungsfristMonate: null }), STICHTAG);
    expect(ohneFrist.fristFehlt).toBe(true);
    expect(ohneFrist.kuendigungstermin).toBeNull();
    expect(policeAktiv(police({ ablauf: null }), STICHTAG)).toBeNull();
  });

  it("endet bei Kündigung zum gekündigten Datum", () => {
    const lz = laufzeit(police({ gekuendigtZum: "2026-01-01" }), STICHTAG);
    expect(lz.periodeEnde).toBe("2026-01-01");
    expect(lz.verlaengertSich).toBe(false);
  });
});

describe("Status", () => {
  it("erkennt abgelaufen, läuft bald ab, Kündigung bald und verpasst", () => {
    expect(bewertePolice(police({ automatischeVerlaengerung: false, ablauf: "2026-09-01" }), STICHTAG, VORLAUF).status).toContain("abgelaufen");
    expect(bewertePolice(police({ automatischeVerlaengerung: false, ablauf: "2027-02-01" }), STICHTAG, VORLAUF).status).toContain("laeuftBald");
    expect(bewertePolice(police({ ablauf: "2027-04-01" }), STICHTAG, VORLAUF).status).toContain("kuendigungBald");
    const v = bewertePolice(police({ ablauf: "2027-01-01", kuendigenZum: "2027-01-01" }), STICHTAG, VORLAUF);
    expect(v.status).toContain("kuendigungVerpasst");
    expect(v.verpasst).toBe("2026-10-01");
    expect(bewertePolice(police(), STICHTAG, VORLAUF).status).toEqual(["aktiv"]);
  });

  it("erkennt den Nachfolger einer abgelaufenen Police", () => {
    const alt = police({ id: "alt", gekuendigtZum: "2026-01-01" });
    const neu = police({ id: "neu", beginn: "2026-01-01", ablauf: "2027-01-01" });
    expect(nachfolger(alt, [alt, neu], STICHTAG)?.id).toBe("neu");
    expect(nachfolger(alt, [alt], STICHTAG)).toBeNull();
  });

  it("liefert Termine für den Fristenkalender", () => {
    const abgelaufen = police({ automatischeVerlaengerung: false, ablauf: "2026-09-01" });
    expect(versicherungsTermine(bewertePolice(abgelaufen, STICHTAG, VORLAUF), false, STICHTAG)).toEqual([{ art: "ohneNachfolger", datum: "2026-09-01" }]);
    expect(versicherungsTermine(bewertePolice(abgelaufen, STICHTAG, VORLAUF), true, STICHTAG)).toEqual([]);
    expect(versicherungsTermine(bewertePolice(police(), STICHTAG, VORLAUF), false, STICHTAG)).toEqual([{ art: "kuendigung", datum: "2027-10-01" }]);
  });
});

describe("Summen", () => {
  it("rechnet Wert 1914 × Anpassungsfaktor und meldet Abweichungen zur Summe laut Police", () => {
    const s = versicherungssumme(police({ versicherungssumme: null, wert1914: dezimal("50000"), anpassungsfaktor: dezimal("24.1") }));
    expect(s.wert?.toFixed(2)).toBe("1205000.00");
    expect(s.herkunft).toBe("wert1914");
    const ab = versicherungssumme(police({ versicherungssumme: dezimal("1000000"), wert1914: dezimal("50000"), anpassungsfaktor: dezimal("24.1") }));
    expect(ab.herkunft).toBe("police");
    expect(ab.abweichung).not.toBeNull();
  });

  it("kennzeichnet Summen mit fehlenden Prämien als unvollständig, nie mit 0", () => {
    const s = summiere([dezimal("100"), null, dezimal("50")]);
    expect(s.summe.toFixed(0)).toBe("150");
    expect(vollstaendig(s)).toBe(false);
  });

  it("vergleicht mit dem Wiederaufbauwert als Richtwert", () => {
    const u = unterversicherung([dezimal("800000")], { wert: dezimal("1000000"), art: "wiederaufbauwert", stichtag: null });
    expect(u.quote?.toFixed(0)).toBe("80");
    expect(unterversicherung([null], { wert: dezimal("1000000"), art: "wiederaufbauwert", stichtag: null }).quote).toBeNull();
  });
});

describe("Pflichtdeckung und Kreditauflagen", () => {
  const haftpflicht = police({ id: "hp", hausId: null, art: "HAFTPFLICHT" });

  it("verlangt Wohngebäude und Haftpflicht, Elementar nur mit Kreditauflage", () => {
    const d = pflichtdeckung(HAUS, [police(), haftpflicht], [{ kreditId: "k1", art: "ELEMENTAR" }], STICHTAG);
    expect(d.map((x) => [x.art, x.ergebnis])).toEqual([
      ["WOHNGEBAEUDE", "ok"],
      ["HAFTPFLICHT", "ok"],
      ["ELEMENTAR", "fehlt"],
    ]);
    const mitElementar = pflichtdeckung(HAUS, [police({ risiken: { ...police().risiken, elementar: true } }), haftpflicht], [{ kreditId: "k1", art: "ELEMENTAR" }], STICHTAG);
    expect(mitElementar.every((x) => x.ergebnis === "ok")).toBe(true);
  });

  it("prüft Sicherungsschein und Nachweis an die Bank", () => {
    const auflage = { id: "a1", kreditId: "k1", art: "WOHNGEBAEUDE" as const, sicherungsscheinErforderlich: true, nachweisErsterTermin: "2023-01-31", nachweisIntervallMonate: 12 };
    expect(pruefeAuflage(auflage, HAUS, [police()], STICHTAG).mangel).toEqual(["ohneSicherungsschein", "nachweisFehlt"]);
    const mitSchein = police({ kredite: [{ kreditId: "k1", sicherungsschein: true, sicherungsscheinDatum: "2022-01-15", nachweisAnBankAm: "2026-01-20" }] });
    const ok = pruefeAuflage(auflage, HAUS, [mitSchein], STICHTAG);
    expect(ok.mangel).toEqual([]);
    expect(ok.letzterTermin).toBe("2026-01-31");
    expect(ok.naechsterTermin).toBe("2027-01-31");
    expect(pruefeAuflage({ ...auflage, art: "ELEMENTAR" }, HAUS, [mitSchein], STICHTAG).mangel).toEqual(["keinePolice"]);
  });
});

describe("Dokumenten-Checkliste", () => {
  it("leitet den Versicherungsnachweis aus der laufenden Gebäudepolice ab", () => {
    const n = gebaeudenachweis(HAUS, [{ ...police(), stand: "2026-03-01" }], STICHTAG);
    expect(n).toMatchObject({ datum: "2026-03-01", gueltigBis: "2027-01-01" });
    const vorgabe = { gueltigMonate: 12 };
    const b = dokumentStatus(vorgabe as never, null, { datum: n!.datum, gueltigBis: n!.gueltigBis, beschreibung: "Police" }, STICHTAG);
    expect(b.herkunft).toBe("automatik");
    expect(b.gueltigBis).toBe("2027-01-01");
    expect(gebaeudenachweis(HAUS, [{ ...police({ automatischeVerlaengerung: false, ablauf: "2026-01-01" }), stand: "2025-01-01" }], STICHTAG)).toBeNull();
  });
});

describe("Excel-Import", () => {
  const tv = de.versicherungen;
  const t: ImportTexte = {
    spalten: Object.fromEntries(IMPORT_SPALTEN.map((s) => [s, s in tv.risiken ? tv.risiken[s as keyof typeof tv.risiken] : tv.felder[s as keyof typeof tv.felder]])) as ImportTexte["spalten"],
    arten: tv.arten,
    artenKurz: tv.artenKurz,
    zahlweisen: tv.zahlweisen,
    ja: "Ja",
    nein: "Nein",
  };
  const bestand = { haeuser: [{ id: "h1", bezeichnung: "Lindenallee 1, Musterstadt", gesellschaftId: "g1" }], gesellschaften: [{ id: "g1", name: "Muster GmbH" }] };

  it("liest Policen, ordnet Häuser über den Namen zu und lässt Leeres unbekannt", () => {
    const kopf = ["Haus", "Art", "Versicherer", "Ablauf", "Jahresprämie", "Elementar", "Automatische Verlängerung"];
    const { zeilen } = leseVersicherungsImport(
      [kopf, ["Lindenallee 1, Musterstadt", "Wohngebäude", "Demo AG", "01.01.2027", "1.234,50", "ja", ""], ["", "", "", "", "", "", ""], ["Unbekannt 9", "Glasbruch", "", "31.02.2027", "abc", "vielleicht", ""]],
      bestand,
      t,
    );
    expect(zeilen).toHaveLength(2);
    expect(zeilen[0].fehler).toEqual([]);
    expect(zeilen[0].police).toMatchObject({ hausId: "h1", gesellschaftId: "g1", art: "WOHNGEBAEUDE", ablauf: "2027-01-01", automatischeVerlaengerung: null });
    expect(zeilen[0].police?.jahrespraemie?.toFixed(2)).toBe("1234.50");
    expect(zeilen[0].police?.risiken.elementar).toBe(true);
    expect(zeilen[0].police?.risiken.feuer).toBeNull();
    expect(zeilen[1].police).toBeNull();
    expect(zeilen[1].fehler.map((f) => f.art)).toEqual(["hausUnbekannt", "artUnbekannt", "versichererFehlt", "wertFalsch", "wertFalsch", "wertFalsch"]);
  });

  it("meldet fehlende Pflichtspalten", () => {
    expect(leseVersicherungsImport([["Haus", "Art"]], bestand, t).fehlendeSpalten).toEqual(["versicherer"]);
  });
});
