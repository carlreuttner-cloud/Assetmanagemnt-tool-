import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import type { BerichtInhalt } from "@/lib/bericht";
import { zellen } from "@/lib/bericht";
import { berichtstextNachricht } from "@/lib/berichtstext";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { aehnlichsterDatenpunkt, datenkatalog, demoAnalyse, docxZeilen, leseVorlagenZahl, nachVorlage, pruefeAnalyse, uebernehmeZuordnungen, vorlagenFormat, xlsxZeilen } from "@/lib/vorlagen";
import { entpackeZip, zipPuffer } from "@/lib/zip";

const t = texte();
const f = formatierer();
const z = zellen(f, "unbekannt");

const bericht = (): BerichtInhalt => ({
  version: 1,
  art: "BANKBERICHT",
  titel: "Bankbericht",
  untertitel: "Muster GmbH",
  mandant: "Demo",
  umfang: "Muster GmbH",
  stichtag: "2026-11-30",
  geschaeftsjahr: null,
  erstelltAm: "2026-11-30T08:00:00.000Z",
  erstelltVon: "Test",
  kennzeichnung: null,
  abschnitte: [
    {
      id: "kennzahlen",
      titel: "Kennzahlen",
      bloecke: [
        {
          art: "angaben",
          zeilen: [
            { label: "Verkehrswert", wert: z.betrag(dezimal(20000000), { quelle: "Gutachten", stichtag: "2026-06-30" }) },
            { label: "Restschuld", wert: z.betrag(null, { fehlt: "kein belegter Saldo" }) },
            { label: "LTV", wert: z.prozent(dezimal("55.5"), 2, { hinweis: "Restschuld ÷ Verkehrswert × 100" }) },
          ],
        },
      ],
    },
  ],
  luecken: [],
  quellen: ["Datenbestand"],
});

describe("Vorlage lesen", () => {
  it("entpackt ZIP-Archive (Word, Excel) und erkennt das Format", async () => {
    const zip = await zipPuffer([{ pfad: "word/document.xml", datum: new Date(), komprimieren: true, inhalt: async () => new TextEncoder().encode("<w:document><w:body><w:p><w:pPr><w:pStyle w:val=\"berschrift1\"/></w:pPr><w:r><w:t>Ertragslage</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Umsatz</w:t></w:r><w:r><w:t>erlöse</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1.000,00 €</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>") }]);
    const dateien = entpackeZip(zip);
    expect(vorlagenFormat(zip, dateien)).toBe("DOCX");
    expect(docxZeilen(dateien)).toEqual(["# Ertragslage", "Umsatzerlöse | 1.000,00 €"]);
    expect(vorlagenFormat(new TextEncoder().encode("%PDF-1.7"))).toBe("PDF");
    expect(vorlagenFormat(new TextEncoder().encode("PK kaputt"), new Map())).toBeNull();
    expect(() => entpackeZip(new Uint8Array(40))).toThrow();
  });

  it("liest die Beispielvorlagen aus testdaten/vorlagen", () => {
    const docx = entpackeZip(new Uint8Array(readFileSync("testdaten/vorlagen/investorenbrief-jahresabschluss.docx")));
    const zeilen = docxZeilen(docx);
    expect(zeilen).toContain("# Ertragslage");
    expect(zeilen).toContain("Umsatzerlöse | 1.012.500,00 €");
  });

  it("liest deutsche und rohe Zahlen, aber keinen Text", () => {
    expect(leseVorlagenZahl("1.012.500,00 €")?.toString()).toBe("1012500");
    expect(leseVorlagenZahl("0.6114")?.toString()).toBe("0.6114");
    expect(leseVorlagenZahl("31,50 %")?.toString()).toBe("31.5");
    expect(leseVorlagenZahl("BB+")).toBeNull();
  });
});

describe("Analyse und Zuordnung", () => {
  const katalog = datenkatalog(bericht());
  const zeilen = xlsxZeilen([{ name: "Bank", zeilen: [[{ adresse: "A1", wert: "Kennzahlen" }], [{ adresse: "A2", wert: "Verkehrswert" }, { adresse: "B2", wert: "18400000" }], [{ adresse: "A3", wert: "Rating der Bank" }, { adresse: "B3", wert: "BB+" }]] }]);

  it("baut den Datenkatalog ohne Werte für die KI", () => {
    expect(katalog.map((k) => k.schluessel)).toEqual(["kennzahlen|Verkehrswert", "kennzahlen|Restschuld", "kennzahlen|LTV"]);
    expect(aehnlichsterDatenpunkt("Verkehrswert der drei Objekte", katalog)).toBeNull();
    expect(aehnlichsterDatenpunkt("Verkehrswert", katalog)).toBe("kennzahlen|Verkehrswert");
  });

  it("erkennt Positionen ohne KI und schlägt Datenpunkte vor", () => {
    const e = pruefeAnalyse(demoAnalyse(zeilen, katalog), zeilen, katalog);
    expect(e.struktur.positionen).toEqual([
      { nr: 1, abschnitt: "Kennzahlen", bezeichnung: "Verkehrswert", art: "zahl", wertLautVorlage: "18400000", fundstelle: "Bank!B2" },
      { nr: 2, abschnitt: "Kennzahlen", bezeichnung: "Rating der Bank", art: "text", wertLautVorlage: "BB+", fundstelle: "Bank!B3" },
    ]);
    expect(e.zuordnungen.map((x) => x.vorschlag)).toEqual(["kennzahlen|Verkehrswert", null]);
  });

  it("verwirft erfundene Positionen, Werte, Zellen und Datenpunkte der KI", () => {
    const e = pruefeAnalyse(
      {
        abschnitte: [
          {
            titel: "Kennzahlen",
            positionen: [
              { bezeichnung: "Verkehrswert", art: "zahl", wertLautVorlage: "99", fundstelle: "Bank!Z9", datenpunkt: "erfunden|x" },
              { bezeichnung: "Gewinn nach Steuern", art: "zahl", wertLautVorlage: "", fundstelle: "", datenpunkt: "" },
            ],
          },
        ],
        textbausteine: ["Dieser Absatz steht gar nicht in der Vorlage und wird deshalb verworfen."],
      },
      zeilen,
      katalog,
    );
    expect(e.struktur.positionen).toHaveLength(1);
    expect(e.struktur.positionen[0]).toMatchObject({ wertLautVorlage: null, fundstelle: null });
    expect(e.zuordnungen[0].datenpunkt).toBeNull();
    expect(e.struktur.textbausteine).toEqual([]);
  });

  it("übernimmt bestätigte Zuordnungen der Vorversion als Vorschlag", () => {
    const neu = pruefeAnalyse(demoAnalyse(zeilen, katalog), zeilen, katalog);
    const alt = { struktur: neu.struktur, zuordnungen: [{ nr: 1, datenpunkt: "kennzahlen|LTV", vorschlag: null }, { nr: 2, datenpunkt: null, vorschlag: null }] };
    expect(uebernehmeZuordnungen(neu, alt)[0]).toMatchObject({ datenpunkt: "kennzahlen|LTV", vorschlag: "kennzahlen|LTV" });
  });
});

describe("Bericht nach Vorlage", () => {
  const struktur = {
    version: 1 as const,
    abschnitte: ["Kennzahlen"],
    positionen: [
      { nr: 1, abschnitt: "Kennzahlen", bezeichnung: "Verkehrswert", art: "zahl" as const, wertLautVorlage: "18.400.000,00 €", fundstelle: "Bank!B2" },
      { nr: 2, abschnitt: "Kennzahlen", bezeichnung: "Restschuld", art: "zahl" as const, wertLautVorlage: "11.250.000,00 €", fundstelle: "Bank!B3" },
      { nr: 3, abschnitt: "Kennzahlen", bezeichnung: "Rating der Bank", art: "text" as const, wertLautVorlage: "BB+", fundstelle: null },
    ],
    textbausteine: ["Das Geschäftsjahr verlief planmäßig mit einem Umsatz von 777.777,00 €."],
  };
  const b = nachVorlage(bericht(), { id: "v1", name: "Bank", version: 2, format: "XLSX", struktur, zuordnungen: [{ nr: 1, datenpunkt: "kennzahlen|Verkehrswert", vorschlag: null }, { nr: 2, datenpunkt: "kennzahlen|Restschuld", vorschlag: null }, { nr: 3, datenpunkt: null, vorschlag: null }] }, t, f);
  const tab = b.abschnitte.find((a) => a.id === "vorlage-1")!.bloecke[0];
  const zeilen = tab.art === "tabelle" ? tab.zeilen : [];

  it("nimmt Werte nur aus der Datenbank und zeigt die Vorlage als Vorjahresvergleich", () => {
    expect(zeilen[0][1]).toMatchObject({ roh: "20000000.00", quelle: "Gutachten", stichtag: "2026-06-30" });
    expect(zeilen[0][2].text).toBe(f.betrag(dezimal(18400000)));
    expect(zeilen[0][3].roh).toBe("1600000.00");
  });

  it("lässt Unbekanntes unbekannt und kennzeichnet Positionen ohne Daten", () => {
    expect(zeilen[1][1]).toMatchObject({ unbekannt: true, hinweis: "kein belegter Saldo" });
    expect(zeilen[1][3].text).toBe("–");
    expect(zeilen[2][1]).toMatchObject({ unbekannt: true, text: t.vorlagen.keineDaten });
    expect(b.luecken.length).toBe(2);
    expect(b.vorlage?.werte.map((w) => w.fundstelle)).toEqual(["Bank!B2", "Bank!B3", null]);
  });

  it("gibt Textbausteine nur als Stilvorlage an die KI, nicht als Fakten", () => {
    const { nachricht, fakten } = berichtstextNachricht("INVESTORENBRIEF", b);
    expect(nachricht).toContain("Stilvorlage");
    expect(nachricht).toContain("777.777,00");
    expect(fakten).not.toContain("777.777,00");
  });
});
