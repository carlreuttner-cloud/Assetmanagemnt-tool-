/** Beispielmodell wie Vorlage A „Klassisch“, Seite Kredite (docs/design/excel-vorlagen/Vorschau-A-Klassisch.pdf). */
import type { ExportModell } from "@/lib/export/modell";

const w = (wert: string | null, extra: object = {}) => ({ w: wert, ...extra });

export function beispielKredite(): ExportModell {
  return {
    blatt: "Kredite",
    titel: "Kreditübersicht in €",
    wer: "Mandant Reuttner · alle Gesellschaften · alle Zinsarten",
    wann: "Stichtag 30.11.2026 · erstellt 09.12.2026 von C. R. · Filter: keine",
    aufEinenBlickTitel: "Auf einen Blick",
    aufEinenBlick: [
      { bezeichnung: "Restschuld belegt", ref: "3.1", zusatz: "1 Kredit ohne Beleg" },
      { bezeichnung: "LTV", ref: "3.3", zusatz: "Restschuld ÷ Verkehrswert" },
      { bezeichnung: "DSCR", ref: "3.6", zusatz: "JNKM ÷ Kapitaldienst" },
      { bezeichnung: "Ø Zinssatz", ref: "3.7", zusatz: "gewichtet" },
    ],
    kopf: { nr: "Nr.", bezeichnung: "Kredit", herleitung: "Quelle · Stichtag · Herleitung" },
    spalten: [
      { id: "bank", titel: "Bank", typ: "text", breite: 23 },
      { id: "zinsart", titel: "Zinsart", typ: "text", breite: 12 },
      { id: "zins", titel: "Zinssatz", typ: "zins" },
      { id: "bindung", titel: "Zinsbindung bis", typ: "datum", breite: 12 },
      { id: "ursprung", titel: "Ursprungs-\nbetrag", typ: "betrag" },
      { id: "rest", titel: "Restschuld\nbelegt", typ: "betrag" },
      { id: "saldoVom", titel: "Saldo vom", typ: "datum" },
      { id: "zinsen", titel: "Zinsen p. a.", typ: "betrag", breite: 12 },
      { id: "tilgung", titel: "Tilgung p. a.", typ: "betrag", breite: 12 },
      { id: "kd", titel: "Kapitaldienst\np. a.", typ: "betrag" },
    ],
    abschnitte: [
      {
        id: "g1",
        nr: "1",
        titel: "Reuttner Wohnbau GmbH & Co. KG",
        zeilen: [
          {
            nr: "1.1",
            art: "detail",
            bezeichnung: "Darlehen Hauptstraße 12",
            werte: { bank: w("Sparkasse Ulm"), zinsart: w("fest"), zins: w("0.031"), bindung: w("2031-06-30"), ursprung: w("900000"), rest: w("792400"), saldoVom: w("2026-10-31"), zinsen: w("24564"), tilgung: w("18000"), kd: w("42564", { formel: { art: "summe", teile: ["@zinsen", "@tilgung"] } }) },
            herleitung: "Kontoauszug 31.10.2026",
          },
          {
            nr: "1.2",
            art: "detail",
            bezeichnung: "KfW 261 Sanierung Hauptstr. 12",
            werte: { bank: w("KfW über Sparkasse"), zinsart: w("fest"), zins: w("0.012"), bindung: w("2029-03-31"), ursprung: w("150000"), rest: w("138000"), saldoVom: w("2025-12-31"), zinsen: w("1656"), tilgung: w("3750"), kd: w("5406", { formel: { art: "summe", teile: ["@zinsen", "@tilgung"] } }) },
            herleitung: "Jahresabschluss 2025 · Saldo älter als 6 Monate",
          },
          {
            id: "1.S",
            art: "zwischensumme",
            bezeichnung: "= Summe Reuttner Wohnbau",
            werte: Object.fromEntries(
              [
                ["ursprung", "1050000"],
                ["rest", "930400"],
                ["zinsen", "26220"],
                ["tilgung", "21750"],
                ["kd", "47970"],
              ].map(([k, v]) => [k, w(v, { formel: { art: "summe", teile: ["1.1", "1.2"] } })]),
            ),
            herleitung: "Summe 1.1 bis 1.2",
          },
        ],
      },
      {
        id: "g2",
        nr: "2",
        titel: "Lindenweg Projekt GbR",
        zeilen: [
          {
            nr: "2.1",
            art: "detail",
            bezeichnung: "Darlehen Lindenweg 4",
            werte: { bank: w("Volksbank Ulm-Biberach"), zinsart: w("variabel"), zins: w("0.0345"), bindung: w(null, { text: "variabel" }), ursprung: w("500000"), rest: w("452250"), saldoVom: w("2026-09-30"), zinsen: w("15603"), tilgung: w("10000"), kd: w("25603", { formel: { art: "summe", teile: ["@zinsen", "@tilgung"] } }) },
            herleitung: "Bankbestätigung 30.09.2026 · 3M-Euribor + 1,40 %-Pkt.",
          },
          {
            nr: "2.2",
            art: "detail",
            bezeichnung: "Gesellschafterdarlehen",
            werte: { bank: w("Gesellschafter"), zinsart: w("fest"), zins: w("0.04"), bindung: w(null, { text: "–" }), ursprung: w("100000"), rest: w(null), saldoVom: w(null, { text: "–" }), zinsen: w(null), tilgung: w("0"), kd: w(null) },
            herleitung: "endfällig · kein Saldobeleg 2026 → nachtragen",
          },
          {
            id: "2.S",
            art: "zwischensumme",
            bezeichnung: "= Summe Lindenweg Projekt (unvollständig)",
            werte: Object.fromEntries(
              [
                ["ursprung", "600000"],
                ["rest", "452250"],
                ["zinsen", "15603"],
                ["tilgung", "10000"],
                ["kd", "25603"],
              ].map(([k, v]) => [k, w(v, { formel: { art: "summe", teile: ["2.1", "2.2"] } })]),
            ),
            herleitung: "Summe 2.1 bis 2.2 · ohne unbekannte Werte",
          },
          {
            id: "G",
            art: "ergebnis",
            bezeichnung: "= Gesamt alle Gesellschaften (unvollständig)",
            werte: Object.fromEntries(
              [
                ["ursprung", "1650000"],
                ["rest", "1382650"],
                ["zinsen", "41823"],
                ["tilgung", "31750"],
                ["kd", "73573"],
              ].map(([k, v]) => [k, w(v, { formel: { art: "summe", teile: ["1.S", "2.S"] } })]),
            ),
            herleitung: "Summe 1 + 2 · 1 Restschuld unbekannt (2.2)",
          },
        ],
      },
      {
        id: "k",
        nr: "3",
        titel: "Kennzahlen Finanzierung",
        zeilen: [
          { nr: "3.1", art: "kennzahl", bezeichnung: "Restschuld belegt gesamt", wert: w("1382650", { typ: "betrag", formel: { art: "ref", ref: "G@rest" } }), herleitung: "aus Gesamtzeile" },
          { nr: "3.2", art: "kennzahl", bezeichnung: "Verkehrswert der belasteten Häuser", wert: w("2600000", { typ: "betrag" }), herleitung: "Gutachten 15.03.2025" },
          { nr: "3.3", art: "kennzahl", berechnet: true, bezeichnung: "= LTV", wert: w("0.5318", { typ: "prozent", formel: { art: "quotient", zaehler: "3.1", nenner: "3.2" } }), herleitung: "= 3.1 ÷ 3.2" },
          { nr: "3.4", art: "kennzahl", bezeichnung: "Jahresnettokaltmiete (JNKM)", wert: w("112776", { typ: "betrag" }), herleitung: "Mieterliste" },
          { nr: "3.5", art: "kennzahl", bezeichnung: "Kapitaldienst p. a.", wert: w("73573", { typ: "betrag", formel: { art: "ref", ref: "G@kd" } }), herleitung: "aus Gesamtzeile" },
          { nr: "3.6", art: "kennzahl", berechnet: true, bezeichnung: "= DSCR", wert: w("1.53", { typ: "faktor", formel: { art: "quotient", zaehler: "3.4", nenner: "3.5" } }), herleitung: "= 3.4 ÷ 3.5" },
          {
            nr: "3.7",
            art: "kennzahl",
            berechnet: true,
            bezeichnung: "= Ø Zinssatz (gewichtet nach Restschuld)",
            wert: w("0.0302", { typ: "zins", formel: { art: "gewichtet", werte: ["1.1@zins", "1.2@zins", "2.1@zins", "2.2@zins"], gewichte: ["1.1@rest", "1.2@rest", "2.1@rest", "2.2@rest"] } }),
            herleitung: "Σ (Zinssatz × Restschuld) ÷ 3.1",
          },
        ],
      },
    ],
    diagramme: [],
    hinweise: [
      { text: "Unvollständig: Restschuld von 2.2 Gesellschafterdarlehen ist unbekannt (kein Saldobeleg) und fehlt in allen Summen.", luecke: true },
      { text: "Saldo 1.2 ist vom 31.12.2025 und damit älter als der Stichtag." },
    ],
    abkuerzungen: [
      { kurz: "LTV", lang: "Loan to Value: Restschuld ÷ Verkehrswert" },
      { kurz: "DSCR", lang: "Debt Service Coverage Ratio: Jahresnettokaltmiete ÷ Kapitaldienst" },
    ],
    quellen: ["Kontoauszüge und Bankbestätigungen je Kredit (siehe Spalte rechts)"],
    fuss: { hinweise: "Hinweise", abkuerzungen: "Abkürzungen", quellen: "Quellen", unbekannt: "unbekannt" },
  };
}
