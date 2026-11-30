import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { KreditDaten } from "@/lib/kredit";
import { darlehensspiegel, erstellePruefungsunterlagen, monateImZeitraum, type PruefungsEingabe } from "@/lib/pruefungsunterlagen";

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
    haeuser: [],
    buchungen: [
      { datum: "2025-06-30", art: "TILGUNG", betrag: dezimal(10000), saldoNach: null },
      { datum: "2025-06-30", art: "ZINS", betrag: dezimal(7000), saldoNach: null },
      { datum: "2025-12-30", art: "TILGUNG", betrag: dezimal(10000), saldoNach: null },
      { datum: "2025-12-30", art: "SONDERTILGUNG", betrag: dezimal(5000), saldoNach: null },
      { datum: "2025-12-30", art: "ZINS", betrag: dezimal(6800), saldoNach: null },
    ],
    salden,
    tilgungsplaene: [],
    sicherungen: [],
  }) as unknown as KreditDaten;

describe("Darlehensspiegel", () => {
  it("schreibt den Anfangsbeleg mit den Bankbuchungen fort und stimmt mit dem Endbeleg ab", () => {
    const d = darlehensspiegel(kredit([saldo("2024-12-31", "500000"), saldo("2025-12-31", "475000")]), "2025-01-01", "2025-12-31");
    expect(d.anfang?.betrag.toString()).toBe("500000");
    expect(d.tilgung.toString()).toBe("20000");
    expect(d.sondertilgung.toString()).toBe("5000");
    expect(d.zinsen.toString()).toBe("13800");
    expect(d.rechnerischesEnde?.toString()).toBe("475000");
    expect(d.status).toBe("abgestimmt");
  });

  it("zeigt Differenzen und lässt den Abgleich ohne Beleg zum Jahresende offen", () => {
    expect(darlehensspiegel(kredit([saldo("2024-12-31", "500000"), saldo("2025-12-31", "470000")]), "2025-01-01", "2025-12-31")).toMatchObject({ status: "differenz" });
    const ohne = darlehensspiegel(kredit([saldo("2024-12-31", "500000"), saldo("2025-11-30", "480000")]), "2025-01-01", "2025-12-31");
    expect(ohne.status).toBe("offen");
    expect(ohne.differenz).toBeNull();
  });

  it("verwendet Entwürfe und Guthaben nicht als Bestand", () => {
    const d = darlehensspiegel(kredit([saldo("2024-12-31", "500000", { status: "ENTWURF" }), saldo("2024-12-31", "9000", { art: "GUTHABEN" })]), "2025-01-01", "2025-12-31");
    expect(d.anfang).toBeNull();
    expect(d.rechnerischesEnde).toBeNull();
  });
});

describe("Mietmonate im Geschäftsjahr", () => {
  it("zählt Monate mit mindestens einem Vertragstag", () => {
    expect(monateImZeitraum({ beginn: "2020-01-01", ende: null }, "2025-01-01", "2025-12-31")).toBe(12);
    expect(monateImZeitraum({ beginn: "2025-03-15", ende: "2025-08-01" }, "2025-01-01", "2025-12-31")).toBe(6);
    expect(monateImZeitraum({ beginn: "2026-01-01", ende: null }, "2025-01-01", "2025-12-31")).toBe(0);
  });
});

describe("Prüfungsunterlagen", () => {
  const eingabe = (): PruefungsEingabe => ({
    gesellschaft: { id: "g1", name: "Muster GmbH" },
    mandant: "Demo",
    jahr: 2025,
    beginn: "2025-01-01",
    ende: "2025-12-31",
    zeitraumQuelle: "kalenderjahr",
    erstelltAm: new Date("2026-02-01T08:00:00Z"),
    erstelltVon: "Test",
    kredite: [{ daten: kredit([saldo("2024-12-31", "500000"), saldo("2025-12-31", "475000")]), name: "Darlehen A", bank: "Bank", kreditnummer: "1" }],
    haeuser: [{ id: "h1", name: "Haus 1", kaufdatum: "2019-01-01", kaufpreis: dezimal(1000000) }],
    einheiten: [
      {
        hausId: "h1",
        bezeichnung: "WE 1",
        vertraege: [{ mieter: "Meier", beginn: "2020-01-01", ende: null, istMiete: dezimal(900), sollMiete: dezimal(1000), rueckstand: dezimal(300), rueckstandStichtag: "2025-12-31", kaution: null, letzteMieterhoehung: null }],
      },
    ],
    investitionen: [{ hausId: "h1", datum: "2025-05-10", betrag: dezimal(20000), kategorie: "Dach", beschreibung: "Dachsanierung" }],
    gesellschafter: [{ name: "Anna", beteiligungProzent: dezimal(100), bewegungen: [{ art: "EINLAGE", datum: "2019-01-01", betrag: dezimal(300000), quelle: "Kontoauszug" }, { art: "AUSSCHUETTUNG", datum: "2025-06-01", betrag: dezimal(10000), quelle: "Beschluss" }] }],
    konten: [{ id: "c1", konto: "Giro", stichtag: "2025-12-31", betrag: dezimal(50000), quelle: "Kontoauszug" }],
    abschluss: null,
    dokumente: [{ id: "d1", titel: "Saldenbestätigung 2025", dateiname: "sb.pdf", kategorie: "Saldenbestätigung", datum: "2025-12-31", jahr: 2025, kreditId: "k1", hausId: null, gesellschaftId: null, bezug: "Darlehen A" }],
    pflichtFehlt: [{ vorgabe: "Grundbuchauszug", bezug: "Haus 1" }],
  });

  it("enthält alle Abschnitte und verweist auf Belegnummern", () => {
    const b = erstellePruefungsunterlagen(eingabe(), t, f);
    expect(b.abschnitte.map((a) => a.id)).toEqual(["darlehensspiegel", "mieten", "anlagen", "kapitalkonten", "zinssicherungen", "abstimmung", "belege", "fehlendeBelege"]);
    expect(b.belege).toEqual([expect.objectContaining({ id: "d1", nummer: "B-001" })]);
    const spiegel = b.abschnitte[0].bloecke.find((x) => x.art === "tabelle");
    expect(spiegel && spiegel.art === "tabelle" && spiegel.zeilen[0][9].text).toContain("B-001");
    expect(b.geschaeftsjahr).toBe(2025);
  });

  it("rechnet Soll und Ist der Mieten und lässt fehlende Kautionen unbekannt", () => {
    const b = erstellePruefungsunterlagen(eingabe(), t, f);
    const mieten = b.abschnitte.find((a) => a.id === "mieten")!;
    const angaben = mieten.bloecke.find((x) => x.art === "angaben");
    expect(angaben && angaben.art === "angaben" && angaben.zeilen.map((z) => z.wert.roh)).toEqual(["12000.00", "10800.00", "300.00", null]);
  });

  it("listet fehlende Belege: Jahresabschluss, Investitionsbeleg, Kautionen, Pflichtdokumente", () => {
    const b = erstellePruefungsunterlagen(eingabe(), t, f);
    const tab = b.abschnitte.find((a) => a.id === "fehlendeBelege")!.bloecke[0];
    const texteListe = tab.art === "tabelle" ? tab.zeilen.map((z) => z[1].text) : [];
    expect(texteListe.some((x) => x.includes("Jahresabschluss 2025"))).toBe(true);
    expect(texteListe.some((x) => x.includes("Investition"))).toBe(true);
    expect(texteListe.some((x) => x.includes("Kaution"))).toBe(true);
    expect(texteListe.some((x) => x.includes("Grundbuchauszug"))).toBe(true);
  });
});
