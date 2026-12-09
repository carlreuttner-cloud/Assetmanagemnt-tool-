import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { abkuerzungenIn, alleAn, auswahlBeschreibung, auswahlInfo, pruefeAuswahl, wendeAuswahlAn, type ExportAbschnittInfo, type ExportTabelleInfo } from "@/lib/export-auswahl";
import { beispielKredite } from "./hilfen/beispiel-export";

const t = texte().exportAuswahl.regeln;
const gruppen: ExportTabelleInfo[] = [
  { id: "", blatt: "Häuser", spalten: ["LTV", "Soll-Miete – Monat", "Soll-Miete – Jahr"] },
  { id: "a2", blatt: "Kredite", spalten: ["Restschuld"] },
];
const abschnitte: ExportAbschnittInfo[] = [
  { id: "a1", titel: "1 Häuser", zeilen: 3, gruppe: "" },
  { id: "a2", titel: "2 Kredite", zeilen: 2, gruppe: "a2" },
];

describe("Auswahl vor dem Excel-Export", () => {
  it("alles an ist stimmig", () => {
    expect(pruefeAuswahl(gruppen, abschnitte, alleAn(gruppen, abschnitte, true), t)).toEqual([]);
  });

  it("warnt bei Monatsmiete ohne Jahresmiete", () => {
    const a = alleAn(gruppen, abschnitte, false);
    a.spalten[""] = [true, true, false];
    const h = pruefeAuswahl(gruppen, abschnitte, a, t);
    expect(h).toHaveLength(1);
    expect(h[0].art).toBe("warnung");
    expect(h[0].text).toContain("Soll-Miete");
    expect(h[0].text).toContain("Jahr");
  });

  it("meldet leere Auswahl und Gruppen ohne Spalten, nur für gewählte Abschnitte", () => {
    const a = alleAn(gruppen, abschnitte, false);
    a.abschnitte.a1 = false;
    a.abschnitte.a2 = false;
    expect(pruefeAuswahl(gruppen, abschnitte, a, t)).toEqual([{ art: "warnung", text: t.leer }]);
    a.abschnitte.a2 = true;
    a.spalten.a2 = [false];
    expect(pruefeAuswahl(gruppen, abschnitte, a, t).some((x) => x.text.includes("Kredite"))).toBe(true);
    a.abschnitte.a2 = false;
    a.kacheln = true;
    expect(pruefeAuswahl(gruppen, abschnitte, a, t)).toEqual([]);
  });

  it("findet Abkürzungen nur als eigenes Wort", () => {
    expect(abkuerzungenIn(["DSCR / ICR", "Verkehrswert"], ["DSCR", "ICR", "LTV"])).toEqual(["DSCR", "ICR"]);
    expect(abkuerzungenIn(["SALTVAL"], ["LTV"])).toEqual([]);
  });

  it("übergibt der KI nur Namen, keine Werte", () => {
    const a = alleAn(gruppen, abschnitte, true);
    a.abschnitte.a2 = false;
    a.spalten[""] = [false, true, true];
    const b = auswahlBeschreibung("Häuser", gruppen, abschnitte, ["Verkehrswert"], a);
    expect(b.abschnitte[1]).toEqual({ titel: "2 Kredite", exportiert: false });
    expect(b.tabellen[0]).toEqual({ blatt: "Häuser", gewaehlt: ["Soll-Miete – Monat", "Soll-Miete – Jahr"], weggelassen: ["LTV"] });
    expect(JSON.stringify(b)).not.toMatch(/\d{3}/);
  });

  it("wendet die Auswahl auf das Modell an und hält „Auf einen Blick“ fest", () => {
    const m = beispielKredite();
    const info = auswahlInfo(m);
    expect(info.gruppen.map((g) => g.id)).toEqual([""]);
    expect(info.gruppen[0].spalten).toContain("Ursprungsbetrag");
    expect(info.abschnitte.map((x) => x.titel)).toEqual(["1 Reuttner Wohnbau GmbH & Co. KG", "2 Lindenweg Projekt GbR", "3 Kennzahlen Finanzierung"]);
    const a = alleAn(info.gruppen, info.abschnitte, true);
    a.abschnitte.k = false;
    a.spalten[""] = m.spalten.map((s) => s.id !== "bank");
    const neu = wendeAuswahlAn(m, a);
    expect(neu.abschnitte).toHaveLength(2);
    expect(neu.spalten.map((s) => s.id)).not.toContain("bank");
    // LTV stand im abgewählten Kennzahlen-Abschnitt: Wert bleibt erhalten
    expect(neu.aufEinenBlick[1].wert).toMatchObject({ w: "0.5318", typ: "prozent" });
  });
});
