/** Kleine Rechengrundlage für Seiten-Exporte der Finanzierung: 3 Kredite in 2 Gesellschaften, 2 Häuser. */
import { dezimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import type { BuchungDaten, KreditDaten, ReferenzWert } from "@/lib/kredit";

const d = (x: number | string) => dezimal(x);
export const STICHTAG = "2026-11-30";

/** Monatliche Zins- und Tilgungsbuchungen (ohne Kontostand). */
function monatsBuchungen(von: string, monate: number, zins: number, tilgung: number): BuchungDaten[] {
  const b: BuchungDaten[] = [];
  const [j, m] = von.split("-").map(Number);
  for (let i = 0; i < monate; i++) {
    const jahr = j + Math.floor((m - 1 + i) / 12);
    const monat = ((m - 1 + i) % 12) + 1;
    const tag = `${jahr}-${String(monat).padStart(2, "0")}-28`;
    b.push({ datum: tag, art: "ZINS", betrag: d(zins), saldoNach: null });
    b.push({ datum: tag, art: "TILGUNG", betrag: d(tilgung), saldoNach: null });
  }
  return b;
}

const basis = {
  referenzzins: null,
  marge: null,
  auszahlungsdatum: "2022-01-15",
  laufzeitBis: "2036-12-31",
  zahlweise: "MONATLICH" as const,
  anfaenglicheTilgung: null,
  ratenbetrag: null,
  tilgungsplaene: [],
};

export function beispielKredite(): KreditDaten[] {
  return [
    {
      ...basis,
      id: "k1",
      gesellschaftId: "g1",
      bezeichnung: "Darlehen Hauptstraße 12",
      zinsArt: "FEST",
      sollzins: d("3.1"),
      ursprungsbetrag: d(900000),
      zinsbindungBis: "2031-06-30",
      tilgungsart: "ANNUITAET",
      haeuser: [{ hausId: "h1", anteilProzent: d(100) }],
      buchungen: monatsBuchungen("2024-12", 24, 2047, 1500),
      salden: [
        { stichtag: "2024-12-31", art: "DARLEHEN", betrag: d(820000), quelle: "JAHRESABSCHLUSS", status: "BELEGT" },
        { stichtag: "2025-12-31", art: "DARLEHEN", betrag: d(802000), quelle: "BANKBESTAETIGUNG", status: "BELEGT" },
        { stichtag: "2026-10-31", art: "DARLEHEN", betrag: d(792400), quelle: "KONTOAUSZUG", quelleText: "Auszug 10/2026", status: "BELEGT" },
      ],
      tilgungsplaene: [
        {
          version: 1,
          gueltigAb: "2022-01-15",
          zeilen: [
            { faelligAm: "2024-12-31", zins: d(0), tilgung: d(0), rate: d(0), restschuld: d(821000) },
            { faelligAm: "2025-12-31", zins: d(0), tilgung: d(0), rate: d(0), restschuld: d(803000) },
            { faelligAm: "2026-11-28", zins: d(0), tilgung: d(0), rate: d(0), restschuld: d(788000) },
          ],
        },
      ],
    },
    {
      ...basis,
      id: "k2",
      gesellschaftId: "g1",
      bezeichnung: "KfW 261 Sanierung",
      zinsArt: "FEST",
      sollzins: d("1.2"),
      ursprungsbetrag: d(150000),
      zinsbindungBis: "2027-03-31",
      tilgungsart: "ANNUITAET",
      ratenbetrag: d(450),
      haeuser: [{ hausId: "h1", anteilProzent: d(100) }],
      buchungen: [],
      salden: [
        { stichtag: "2025-12-31", art: "DARLEHEN", betrag: d(138000), quelle: "KONTOAUSZUG", status: "BELEGT" },
        { stichtag: "2024-12-31", art: "DARLEHEN", betrag: d(141500), quelle: "JAHRESABSCHLUSS", status: "ENTWURF" },
      ],
    },
    {
      ...basis,
      id: "k3",
      gesellschaftId: "g2",
      bezeichnung: "Darlehen Lindenweg 4",
      zinsArt: "VARIABEL",
      sollzins: null,
      referenzzins: "EURIBOR3M",
      marge: d("1.4"),
      ursprungsbetrag: d(500000),
      zinsbindungBis: null,
      tilgungsart: "ENDFAELLIG",
      auszahlungsdatum: "2025-03-01",
      haeuser: [{ hausId: "h2", anteilProzent: d(100) }],
      buchungen: [],
      salden: [],
    },
  ];
}

export const REFERENZWERTE: ReferenzWert[] = [{ referenz: "EURIBOR3M", stichtag: "2026-10-01", satz: d("2.05") }];

function haus(id: string, gesellschaftId: string, miete: number, verkehrswert: number | null): HausDaten {
  return {
    id,
    gesellschaftId,
    kaufpreis: d(1500000),
    verkehrswerte: verkehrswert === null ? [] : [{ stichtag: "2025-03-15", wert: d(verkehrswert) }],
    einheiten: [
      { id: `${id}-1`, art: "WOHNUNG", flaeche: d(420), erwarteteMiete: null, mietverhaeltnisse: [{ beginn: "2020-01-01", ende: null, istMiete: d(miete), sollMiete: d(miete), rueckstand: d(0) }] },
      { id: `${id}-2`, art: "WOHNUNG", flaeche: d(80), erwarteteMiete: d(900), mietverhaeltnisse: [] },
    ],
  };
}

export function beispielHaeuser(): HausDaten[] {
  return [haus("h1", "g1", 9398, 2600000), haus("h2", "g2", 4200, null)];
}
