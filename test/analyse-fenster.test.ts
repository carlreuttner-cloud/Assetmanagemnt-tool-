import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { vorperiode } from "@/lib/analyse/arten";
import { auffaelligeZahlen, vergleicheEndfassung } from "@/lib/analyse/endfassung";
import { faktenSammler } from "@/lib/analyse/fakten";
import { mitTexten, offeneTextpunkte, texteAlsBloecke } from "@/lib/analyse/inhalt";
import { analyseNachricht, ANWEISUNG_ANALYSE, bearbeiteterText, demoAnalysetext, faktenFuer, pruefeAnalyseAntwort } from "@/lib/analyse/ki";
import { baueRahmen, type RahmenEingabe } from "@/lib/analyse/rahmen";
import { MAX_TEXT_ZEICHEN, pruefeAbschnittText } from "@/lib/analyse/text";
import type { AnalyseAngaben, BerichtInhalt } from "@/lib/bericht";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { kennzahlenAus, leereSummen, type Kennzahlen, type Summen } from "@/lib/kennzahlen";

const t = texte("de-DE");
const f = formatierer();
const n = (x: string | undefined) => (x ?? "").replace(/[  ]/g, " ");

function kennzahlen(o: Partial<Summen> & { mieteFehlt?: number } = {}): Kennzahlen {
  const s = leereSummen();
  const { mieteFehlt, ...rest } = o;
  Object.assign(s, { haeuser: 2, flaeche: dezimal(1000), leerFlaeche: dezimal(50), istMonat: dezimal(10000), sollMonat: dezimal(10500), verkehrswert: dezimal(3_000_000), restschuld: dezimal(1_500_000), zinsenJahr: dezimal(45000), tilgungJahr: dezimal(30000) }, rest);
  s.luecken = { ...s.luecken, miete: { bekannt: 2, fehlend: mieteFehlt ?? 0, von: null, bis: null, geschaetzt: 0 }, verkehrswert: { bekannt: 2, fehlend: 0, von: null, bis: null, geschaetzt: 0 }, restschuld: { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 }, kapitaldienst: { bekannt: 1, fehlend: 0, von: null, bis: null, geschaetzt: 0 }, bewirtschaftung: { bekannt: 0, fehlend: 2, von: null, bis: null, geschaetzt: 0 } };
  return kennzahlenAus(s);
}

const angaben = (o: Partial<AnalyseAngaben> = {}): AnalyseAngaben => {
  const zeitraum = { von: "2025-01-01", bis: "2025-12-31" };
  return { art: "JAHRESBERICHT", empfaenger: "GESELLSCHAFTER", vergleich: "VORPERIODE", zeitraum, vorperiode: vorperiode(zeitraum), gesellschaften: [{ id: "g1", name: "Muster GmbH" }], gliederung: ["aufEinenBlick", "risiken", "ausblick", "datenluecken", "anhang"], wuensche: null, mieternamen: false, ...o };
};

function rahmen(e: Partial<RahmenEingabe> = {}) {
  const s = faktenSammler(f, t.analysen.fakten);
  const eingabe: RahmenEingabe = {
    angaben: angaben(),
    ist: kennzahlen(),
    vor: kennzahlen({ istMonat: dezimal(9000), restschuld: dezimal(1_600_000) }),
    risiken: [{ stufe: "mittel", art: "Leerstand", objekt: "Haus A", text: "Leerstand über Schwelle" }, { stufe: "hoch", art: "Zinsbindung", objekt: "Darlehen 1", text: "Zinsbindung endet bald" }],
    termine: [{ datum: "2026-05-31", art: "Zinsbindung endet", objekt: "Darlehen 1", grundlage: "Kreditvertrag" }],
    mietenden: 3,
    ausblick: { von: "2026-01-01", bis: "2026-12-31" },
    ...e,
  };
  const r = baueRahmen(eingabe, s, t, f);
  return { ...r, fakten: s.liste };
}

describe("Rahmenabschnitte einer Analyse", () => {
  it("„Auf einen Blick“: Kennzahlen mit Vorperiode und Δ aus dem Faktensammler, unbekannt bleibt unbekannt", () => {
    const { abschnitte, fakten, luecken } = rahmen();
    const blick = abschnitte.get("aufEinenBlick")!;
    const tabelle = blick.bloecke.find((b) => b.art === "tabelle");
    expect(tabelle && tabelle.art === "tabelle" && tabelle.spalten).toHaveLength(5);
    const jnkm = fakten.find((x) => x.bezeichnung === t.analysen.rahmen.kennzahlen.istJnkm)!;
    expect(n(jnkm.text)).toBe("120.000,00 €");
    expect(jnkm.stichtag).toBe("2025-12-31");
    const d = fakten.find((x) => x.id === jnkm.vergleich!.delta)!;
    expect(n(d.text)).toBe("+12.000,00 €");
    // NOI ohne Bewirtschaftungskosten: unbekannt, nicht 0, und als Lücke gelistet
    const noi = fakten.find((x) => x.bezeichnung === t.analysen.rahmen.kennzahlen.noi)!;
    expect(noi.roh).toBeNull();
    expect(luecken.some((l) => l.text.startsWith(t.analysen.rahmen.kennzahlen.noi))).toBe(true);
  });

  it("markiert unvollständige Summen mit * und Lücke, ohne den Wert zu verwerfen", () => {
    const { fakten, luecken } = rahmen({ ist: kennzahlen({ mieteFehlt: 1 }) });
    const jnkm = fakten.find((x) => x.bezeichnung === t.analysen.rahmen.kennzahlen.istJnkm)!;
    expect(jnkm.roh).toBe("120000.00");
    expect(jnkm.text.endsWith("*")).toBe(true);
    expect(jnkm.herleitung).toContain("1 von 3");
    expect(luecken.some((l) => l.text.includes("unvollständig"))).toBe(true);
  });

  it("ohne Vorperiode (Vergleich Plan) nur eine Wertspalte und Hinweis auf fehlende Planwerte", () => {
    const { abschnitte } = rahmen({ angaben: angaben({ vergleich: "PLAN", vorperiode: null }), vor: null });
    const blick = abschnitte.get("aufEinenBlick")!;
    const tab = blick.bloecke.find((b) => b.art === "tabelle");
    expect(tab && tab.art === "tabelle" && tab.spalten).toHaveLength(2);
    expect(blick.bloecke.some((b) => b.art === "text" && b.text === t.analysen.rahmen.ohnePlan)).toBe(true);
  });

  it("Risiken nach Stufe sortiert als Ereignisse, Ausblick nur Termine aus den Daten", () => {
    const { abschnitte, fakten } = rahmen();
    const risiken = abschnitte.get("risiken")!.bloecke.find((b) => b.art === "tabelle");
    expect(risiken && risiken.art === "tabelle" && risiken.zeilen[0][1].text).toBe("Zinsbindung");
    expect(fakten.filter((x) => x.art === "ereignis" && x.abschnitt === "risiken")).toHaveLength(2);
    const termin = fakten.find((x) => x.abschnitt === "ausblick" && x.art === "ereignis")!;
    expect(termin.stichtag).toBe("2026-05-31");
    expect(fakten.find((x) => x.bezeichnung === t.analysen.rahmen.mietenden)!.roh).toBe("3");
  });
});

describe("KI-Texte der Analysen", () => {
  const { fakten } = rahmen();

  it("Nachricht enthält Fakten und Wünsche getrennt, keine Gesellschafts- oder Gesellschafternamen", () => {
    const text = analyseNachricht("aufEinenBlick", angaben({ wuensche: "Refinanzierung hervorheben" }), fakten, t, f, { wunsch: "kürzer" });
    expect(text).toContain("<fakten>");
    expect(text).toContain("<hinweise_des_benutzers>\nRefinanzierung hervorheben");
    expect(text).toContain("<wunsch_fuer_diesen_abschnitt>\nkürzer");
    expect(text).not.toContain("Muster GmbH");
    expect(ANWEISUNG_ANALYSE).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("„Auf einen Blick“ sieht alle Fakten, andere Abschnitte nur ihre eigenen", () => {
    expect(faktenFuer("aufEinenBlick", fakten)).toHaveLength(fakten.length);
    expect(faktenFuer("risiken", fakten).every((x) => x.abschnitt === "risiken")).toBe(true);
  });

  it("prüft die Antwort: Verweise, fremde Zahlen, Format", () => {
    const ok = pruefeAnalyseAntwort({ absaetze: ["Die JNKM beträgt [[F1]].", "Im Jahr 2025 stieg sie um [[F3]]."] }, fakten, "claude-x", new Date("2026-01-05"));
    expect(ok.text).toBe("Die JNKM beträgt [[F1]].\n\nIm Jahr 2025 stieg sie um [[F3]].");
    expect(ok.geprueft).toEqual({ unbekannteVerweise: [], fremdeZahlen: [] });
    const schlecht = pruefeAnalyseAntwort({ absaetze: ["Rund 4,5 Mio. und [[F999]]."] }, fakten, "claude-x", new Date());
    expect(schlecht.geprueft.fremdeZahlen).toEqual(["4,5"]);
    expect(schlecht.geprueft.unbekannteVerweise).toEqual(["F999"]);
    expect(() => pruefeAnalyseAntwort({ text: "x" }, fakten, "m", new Date())).toThrow();
  });

  it("Beispieltext ohne KI nutzt nur Verweise und ist als Beispiel markiert", () => {
    const demo = demoAnalysetext("aufEinenBlick", fakten, t, new Date());
    expect(demo.demo).toBe(true);
    expect(demo.modell).toBe(t.analysen.word.beispieltext);
    expect(demo.geprueft.fremdeZahlen).toEqual([]);
    expect(demo.geprueft.unbekannteVerweise).toEqual([]);
    expect(demo.text).toContain("[[F1]]");
  });

  it("Länge: leer und zu lang werden markiert; bearbeiteter Text wird normalisiert", () => {
    expect(pruefeAbschnittText("  ", fakten).laenge).toBe("leer");
    expect(pruefeAbschnittText("a".repeat(MAX_TEXT_ZEICHEN + 1), fakten).laenge).toBe("zuLang");
    expect(bearbeiteterText("Erster [[F1]].\r\n\r\n\r\nZweiter.", fakten).text).toBe("Erster [[F1]].\n\nZweiter.");
  });
});

describe("Analyse-Inhalt mit Texten, Freigabe-Sperre und Endfassung", () => {
  const { abschnitte, fakten, luecken } = rahmen();
  const inhalt: BerichtInhalt = {
    version: 2,
    art: "JAHRESBERICHT",
    titel: "Jahresbericht",
    untertitel: "",
    mandant: "M",
    umfang: "Muster GmbH",
    stichtag: "2025-12-31",
    geschaeftsjahr: 2025,
    erstelltAm: "2026-01-05T10:00:00.000Z",
    erstelltVon: "A",
    kennzeichnung: null,
    abschnitte: [...abschnitte.values()],
    luecken,
    quellen: [],
    analyse: angaben(),
    fakten,
  };
  const zeile = (abschnitt: string, text: string, bestaetigt: string[] = []) => ({ abschnitt, text, modell: "m", demo: false, geprueft: pruefeAbschnittText(text, fakten), bestaetigt, erstelltAm: new Date("2026-01-05"), bearbeitetVonName: null, bearbeitetAm: null });

  it("setzt Texte ein und zählt offene Prüfpunkte (bestätigte fremde Zahlen zählen nicht)", () => {
    const mit = mitTexten(inhalt, [zeile("aufEinenBlick", "JNKM [[F1]], rund 4,5 Mio."), zeile("risiken", "Siehe [[F77]]."), zeile("unbekannt", "x")]);
    expect(Object.keys(mit.texte!)).toEqual(["aufEinenBlick", "risiken"]);
    expect(offeneTextpunkte(mit)).toEqual({ verweise: 1, fremd: 1 });
    const bestaetigt = mitTexten(inhalt, [zeile("aufEinenBlick", "JNKM [[F1]], rund 4,5 Mio.", ["4,5"])]);
    expect(offeneTextpunkte(bestaetigt)).toEqual({ verweise: 0, fremd: 0 });
  });

  it("PDF/Excel: Texte als Blöcke mit eingesetzten Werten und gelbem Platzhalter für Unbekanntes", () => {
    const noi = fakten.find((x) => x.bezeichnung === t.analysen.rahmen.kennzahlen.noi)!;
    const mit = texteAlsBloecke(mitTexten(inhalt, [zeile("aufEinenBlick", `JNKM [[F1]], NOI [[${noi.id}]].`)]), t);
    const erster = mit.abschnitte[0].bloecke[0];
    expect(erster.art === "text" && n(erster.text)).toBe(`JNKM 120.000,00 €, NOI [unbekannt: ${noi.bezeichnung}, ${noi.fehlt}].`);
  });

  it("Endfassung: fremde Zahlen und fehlende Werte als Hinweis", () => {
    expect(auffaelligeZahlen("Seite 3 von 12, 2025, 120.000,00 €, 4,5 %, am 31.12.2025")).toEqual(["120.000,00", "4,5"]);
    const v = vergleicheEndfassung(["Die JNKM beträgt 120.000,00 € (Vorjahr 108.000,00 €).", "Neu: 77.777,00 €"], inhalt);
    expect(v.fremd).toEqual(["77.777,00"]);
    expect(v.fehlend.some((x) => x.startsWith("F1 "))).toBe(false);
    expect(v.fehlend.length).toBeGreaterThan(0);
  });
});
