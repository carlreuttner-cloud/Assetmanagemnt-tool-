import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { BEARBEITBAR } from "@/lib/bearbeiten";
import { DATENHILFE, HILFE_FELDER, LUECKE_ZU_FELD, hilfeEintrag, hilfePfad, wichtigkeit } from "@/lib/datenhilfe";
import { DOKUMENT_KATEGORIEN } from "@/lib/dokument-vorschlag";
import { demoZahl, pruefeZahl } from "@/lib/zahlauslese";

const t = texte();

describe("zentrale Tabelle „So bekommst du diese Zahl“", () => {
  it("hat für jedes Feld Texte, Dokumente, Inhaber und eine gültige Ablage", () => {
    for (const feld of HILFE_FELDER) {
      const e = hilfeEintrag(feld);
      expect(t.datenhilfe.felder[feld], feld).toBeTruthy();
      expect(t.datenhilfe.beschreibung[feld], feld).toBeTruthy();
      expect(e.dokumente.length, feld).toBeGreaterThan(0);
      expect(e.inhaber.length, feld).toBeGreaterThan(0);
      for (const d of e.dokumente) expect(t.datenhilfe.dokumente[d], d).toBeTruthy();
      for (const i of e.inhaber) expect(t.datenhilfe.inhaberArten[i], i).toBeTruthy();
      for (const k of e.blockiert) expect(t.datenhilfe.kennzahlen[k], k).toBeTruthy();
      expect(DOKUMENT_KATEGORIEN.some((k) => k.name === e.kategorie), feld).toBe(true);
      if (e.ziel.art === "feld") {
        const tabelle = BEARBEITBAR[e.ziel.tabelle] as { felder: Record<string, unknown> };
        expect(e.ziel.feld in tabelle.felder, `${feld} → ${e.ziel.tabelle}.${e.ziel.feld}`).toBe(true);
      }
    }
  });

  it("nennt die von Carl genannten Quellen", () => {
    expect(DATENHILFE.verkehrswert.dokumente[0]).toBe("gutachten");
    expect(DATENHILFE.zinsbindung.dokumente).toContain("darlehensvertrag");
    expect(DATENHILFE.restschuld.dokumente).toEqual(expect.arrayContaining(["kontoauszug", "saldenbestaetigung"]));
    expect(DATENHILFE.flaeche.dokumente).toEqual(expect.arrayContaining(["mieterliste", "wohnflaechenberechnung", "grundriss"]));
    expect(DATENHILFE.bodenwert.dokumente).toEqual(expect.arrayContaining(["gutachten", "bodenrichtwert"]));
  });

  it("ordnet jede Lücke der Kennzahlen einem Feld zu und sortiert nach Wichtigkeit", () => {
    for (const feld of Object.values(LUECKE_ZU_FELD)) expect(HILFE_FELDER).toContain(feld);
    expect(wichtigkeit("verkehrswert")).toBeGreaterThan(wichtigkeit("kaufdatum"));
    expect(hilfePfad({ feld: "restschuld", id: "k1" }, "hochladen")).toBe("/datenhilfe/restschuld/k1#hochladen");
  });
});

describe("Einzelwert aus einem Dokument", () => {
  const seiten = ["Saldenbestätigung\nDarlehen 4711\nSaldo zum 31.12.2025: 1.234.567,89 EUR", "Seite zwei"];

  it("übernimmt einen belegten Vorschlag mit Stichtag", () => {
    const r = pruefeZahl({ gefunden: true, wert: "1234567.89", stichtag: "2025-12-31", seite: 1, zitat: "Saldo zum 31.12.2025: 1.234.567,89 EUR", hinweis: "" }, "restschuld", seiten, false);
    expect(r).toMatchObject({ status: "vorschlag", wert: "1234567.89", stichtag: "2025-12-31", seite: 1, pruefung: "ok" });
  });

  it("verwirft erfundene Zitate, fehlende Stichtage und Nichtfunde", () => {
    expect(pruefeZahl({ gefunden: true, wert: "100", stichtag: "2025-12-31", seite: 1, zitat: "Saldo 100 Euro laut Bank", hinweis: "" }, "restschuld", seiten, false)).toMatchObject({ status: "verworfen", grund: "zitatNichtGefunden" });
    expect(pruefeZahl({ gefunden: true, wert: "1234567.89", stichtag: "", seite: 1, zitat: "Saldo zum 31.12.2025: 1.234.567,89 EUR", hinweis: "" }, "restschuld", seiten, false)).toMatchObject({ status: "verworfen", grund: "stichtagFehlt" });
    expect(pruefeZahl({ gefunden: false, wert: "", stichtag: "", seite: 0, zitat: "", hinweis: "" }, "restschuld", seiten, false)).toMatchObject({ status: "verworfen", grund: "nichtGefunden" });
    expect(pruefeZahl({ gefunden: true, wert: "abc", stichtag: "", seite: 1, zitat: "Darlehen 4711", hinweis: "" }, "sollzins", seiten, false)).toMatchObject({ status: "verworfen", grund: "format" });
  });

  it("warnt, wenn der Wert nicht im Zitat steht", () => {
    const r = pruefeZahl({ gefunden: true, wert: "999", stichtag: "2025-12-31", seite: 1, zitat: "Saldo zum 31.12.2025: 1.234.567,89 EUR", hinweis: "" }, "restschuld", seiten, false);
    expect(r).toMatchObject({ status: "vorschlag", pruefung: "wertNichtImZitat" });
  });

  it("Beispielauslese ohne KI durchläuft dieselbe Prüfung", () => {
    const r = pruefeZahl(demoZahl("restschuld", seiten), "restschuld", seiten, false);
    expect(r).toMatchObject({ status: "vorschlag", wert: "1234567.89", stichtag: "2025-12-31" });
    const datum = pruefeZahl(demoZahl("zinsbindung", ["Die Zinsbindung endet am 30.06.2031."]), "zinsbindung", ["Die Zinsbindung endet am 30.06.2031."], false);
    expect(datum).toMatchObject({ status: "vorschlag", wert: "2031-06-30" });
  });
});
