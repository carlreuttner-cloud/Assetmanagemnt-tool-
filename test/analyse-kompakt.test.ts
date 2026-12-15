import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { JAHRESBERICHT_KOMPAKT_SEITEN, kompaktGliederung, type KompaktSeite } from "@/lib/analyse/arten";
import { faktenSammler } from "@/lib/analyse/fakten";
import { baueKompakt, type KompaktEingabe, type KompaktZusatz } from "@/lib/analyse/kompakt";
import { anschlussSzenarien, auflageBalken, bandMonate, gewerbeEnden, kuerze, monatImBand } from "@/lib/analyse/kompakt-seiten";
import { covenantPuffer } from "@/lib/covenant";
import { KOMPAKT_GRENZEN, kompaktHinweisText, zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import { demoAnalysetext, laengenNachricht } from "@/lib/analyse/ki";
import { berichtForm, einfacheBloecke, type Block, type BerichtInhalt, type Kachel } from "@/lib/bericht";
import { berichtDocx } from "@/lib/docx/bericht";
import { aufgehellt, kompaktDocx } from "@/lib/docx/kompakt";
import { pruefeDocxStruktur } from "@/lib/docx/pruefen";
import { berichtPdf } from "@/lib/pdf/bericht";
import { PDFDocument } from "pdf-lib";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { eingabe, k } from "./hilfen/jahres-eingabe";
import { hatLibreOffice } from "./hilfen/libreoffice";
import { xmlFehler } from "./hilfen/xml";

const t = texte("de-DE");
const f = formatierer();
const dec = new TextDecoder();
const ENTWURF = { status: "ENTWURF" as const, freigegebenVon: null, freigegebenAm: null };

function kompakt(o: Partial<KompaktEingabe> = {}, art: "JAHRESBERICHT" | "HALBJAHRESBERICHT" = "JAHRESBERICHT", seiten: readonly KompaktSeite[] = ["kompaktBlick", "kompaktBrief"]) {
  const s = faktenSammler(f, t.analysen.fakten);
  const e: KompaktEingabe = {
    jahr: eingabe({
      art,
      gesellschafter: [
        { id: "p1", gesellschaftId: "g1", mitgliedschaftId: null, bewegungen: [{ art: "AUSSCHUETTUNG", datum: "2025-06-30", betrag: dezimal(120000) }], name: "Gesellschafter A", gesellschaft: "Muster GmbH", beteiligung: dezimal(60), eingezahlt: dezimal(600000), einlagen: dezimal(0), ausschuettungen: dezimal(120000) },
        { id: "p2", gesellschaftId: "g1", mitgliedschaftId: null, bewegungen: [{ art: "AUSSCHUETTUNG", datum: "2025-06-30", betrag: dezimal(80000) }], name: "Gesellschafter B", gesellschaft: "Muster GmbH", beteiligung: dezimal(40), eingezahlt: dezimal(400000), einlagen: dezimal(0), ausschuettungen: dezimal(80000) },
      ] as KompaktEingabe["jahr"]["gesellschafter"],
    }),
    erstelltAm: "2026-02-12",
    verlauf: [
      { beschriftung: "2021", ende: "2021-12-31", k: null },
      { beschriftung: "2022", ende: "2022-12-31", k: k(8000) },
      { beschriftung: "2023", ende: "2023-12-31", k: k(8500) },
      { beschriftung: "2024", ende: "2024-12-31", k: k(9000) },
      { beschriftung: "2025", ende: "2025-12-31", k: k(10000) },
    ],
    covenants: [
      { kredit: "Sparkasse", kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: dezimal(60), puffer: { wert: dezimal(50), eingehalten: true } as never },
      { kredit: "Volksbank", kennzahl: "DSCR", vergleich: "MINDESTENS", schwellenwert: dezimal("1.2"), puffer: null },
    ],
    absender: "Muster Verwaltungs-GmbH, Komplementärin",
    ...o,
  };
  const r = baueKompakt(e, seiten, s, t, f);
  return { ...r, fakten: s.liste };
}

const alle = (bloecke: readonly Block[]): Block[] => bloecke.flatMap((b) => [b, ...(b.art === "spalten" ? alle([...b.links, ...b.rechts]) : b.art === "kasten" ? alle(b.bloecke) : [])]);
const kacheln = (bl: readonly Block[]): Kachel[] => (alle(bl).find((b) => b.art === "kacheln") as Extract<Block, { art: "kacheln" }>).kacheln;

describe("Seitenplan der Kompaktform", () => {
  it("feste Reihenfolge, Seite 1 immer dabei, Halbjahr ohne Brief", () => {
    expect(kompaktGliederung("JAHRESBERICHT", null)).toEqual([...JAHRESBERICHT_KOMPAKT_SEITEN]);
    expect(kompaktGliederung("JAHRESBERICHT", ["kompaktBrief"])).toEqual(["kompaktBlick", "kompaktBrief"]);
    expect(kompaktGliederung("JAHRESBERICHT", ["kompaktKapital", "kompaktBlick", "unsinn"])).toEqual(["kompaktBlick", "kompaktKapital"]);
    expect(kompaktGliederung("HALBJAHRESBERICHT", null)).not.toContain("kompaktBrief");
  });

  it("alte Berichte ohne Form gelten als ausführlich", () => {
    expect(berichtForm(undefined)).toBe("AUSFUEHRLICH");
    expect(berichtForm({})).toBe("AUSFUEHRLICH");
    expect(berichtForm({ form: "KOMPAKT" })).toBe("KOMPAKT");
  });
});

describe("Seite 1 · Auf einen Blick", () => {
  it("acht Kacheln mit Vorjahr, Δ (grün/rot nach Wirkung) und Ampel nur mit Schwelle", () => {
    const r = kompakt();
    const liste = kacheln(r.abschnitte.get("kompaktBlick")!.bloecke);
    expect(liste.map((x) => x.titel)).toEqual(Object.values(t.analysen.kompakt.kacheln));
    const [miete, leerstand, ltv, dscr, verkehrswert, restschuld, cashflow, ausschuettung] = liste;
    // Soll-JNKM 10.200 × 12 = 122.400 € gegen 9.200 × 12 = 110.400 €: Kurzform, Δ in Prozent, höher = gut
    expect(miete.wert.text).toBe(f.betragKurz(dezimal(122400)));
    expect(miete.vorjahr).toBe(`Vorjahr ${f.betragKurz(dezimal(110400))}`);
    expect(miete.delta?.ton).toBe("gut");
    expect(miete.delta?.text).toContain("%");
    expect(miete.ampel).toBeNull();
    // Leerstand und LTV mit Ampel aus schwellen.ts; LTV mit Covenant 60 % → 50 % ist grün
    expect(leerstand.ampel).not.toBeNull();
    expect(ltv.ampel).toBe("gruen");
    expect(dscr.ampel).not.toBeNull();
    expect(verkehrswert.ampel).toBeNull();
    // unveränderte Werte: Δ ohne Wertung
    expect(restschuld.delta?.ton).toBe("neutral");
    expect(verkehrswert.delta?.ton).toBe("neutral");
    // Cashflow nach Kapitaldienst und Ausschüttung aus dem Zeitraum (200.000 € Ausschüttung)
    expect(cashflow.wert.unbekannt).toBeFalsy();
    expect(ausschuettung.wert.text).toBe(f.betragKurz(dezimal(200000)));
    expect(ausschuettung.vorjahr).toBe(`Vorjahr ${f.betragKurz(dezimal(0))}`);
  });

  it("unbekannt bleibt unbekannt (rot), nie 0, und landet in den Datenlücken", () => {
    const ist = k(10000);
    ist.luecken.restschuld = { ...ist.luecken.restschuld, bekannt: 0, fehlend: 1 };
    const s = faktenSammler(f, t.analysen.fakten);
    const r = baueKompakt({ ...kompaktEingabe(), jahr: eingabe({ ist }) }, ["kompaktBlick"], s, t, f);
    const rest = kacheln(r.abschnitte.get("kompaktBlick")!.bloecke)[5];
    expect(rest.wert.unbekannt).toBe(true);
    expect(rest.wert.text).toBe(t.analysen.fakten.unbekannt);
    expect(r.luecken.some((x) => x.text.startsWith(t.analysen.kompakt.kacheln.restschuld))).toBe(true);
  });

  it("Diagramme nebeneinander; Jahre ohne Daten bleiben Lücken; unter zwei Jahren kein Diagramm", () => {
    const r = kompakt();
    const bl = r.abschnitte.get("kompaktBlick")!.bloecke;
    const spalten = bl.find((b) => b.art === "spalten") as Extract<Block, { art: "spalten" }>;
    expect(spalten.verhaeltnis).toBe("halb");
    const miete = (spalten.links[0] as Extract<Block, { art: "diagramm" }>).diagramm;
    // 2021 ohne Bestand entfällt; 2022–2025 bleiben
    expect(miete.x).toEqual(["2022", "2023", "2024", "2025"]);
    expect(miete.punktTon?.at(-1)).toBe("akzent");
    expect(miete.punktTon?.[1]).toBe("grau");
    const wert = (spalten.rechts[0] as Extract<Block, { art: "diagramm" }>).diagramm;
    expect(wert.x.at(-1)).toContain("LTV");

    const wenig = kompakt({ verlauf: [{ beschriftung: "2025", ende: "2025-12-31", k: k(10000) }] });
    expect(alle(wenig.abschnitte.get("kompaktBlick")!.bloecke).some((b) => b.art === "diagramm")).toBe(false);
  });

  it("Band mit Titel je Berichtsart", () => {
    const band = (r: ReturnType<typeof kompakt>) => r.abschnitte.get("kompaktBlick")!.bloecke[0] as Extract<Block, { art: "band" }>;
    expect(band(kompakt()).titel).toBe("Das Jahr 2025 auf einen Blick");
    expect(band(kompakt({}, "HALBJAHRESBERICHT")).titel).toBe("Das erste Halbjahr 2025 auf einen Blick");
  });
});

function kompaktEingabe(): KompaktEingabe {
  return { jahr: eingabe(), erstelltAm: "2026-02-12", verlauf: [], covenants: [], absender: null };
}

describe("Seite 2 · Brief", () => {
  it("Ausschüttung je Gesellschafter mit Summe, Bankauflagen mit Ampel, Verzeichnis, Gruß mit Absender", () => {
    const r = kompakt();
    const brief = r.abschnitte.get("kompaktBrief")!;
    const spalten = brief.bloecke[0] as Extract<Block, { art: "spalten" }>;
    expect(spalten.verhaeltnis).toBe("brief");
    const stelle = spalten.links[0] as Extract<Block, { art: "textstelle" }>;
    expect(stelle.gruss).toEqual([t.analysen.kompakt.brief.gruss, t.analysen.kompakt.brief.geschaeftsfuehrung, "Muster Verwaltungs-GmbH, Komplementärin"]);
    const tab = alle(spalten.rechts).find((b) => b.art === "tabelle") as Extract<Block, { art: "tabelle" }>;
    expect(tab.zeilen.map((z) => z[0].text)).toEqual([`Gesellschafter A (${f.prozent(dezimal(60), 0)})`, `Gesellschafter B (${f.prozent(dezimal(40), 0)})`]);
    expect(tab.summe?.[1].roh).toBe("200000.00");
    const auflagen = alle(spalten.rechts).find((b) => b.art === "punkte") as Extract<Block, { art: "punkte" }>;
    expect(auflagen.punkte[0].ampel).toBe("gruen");
    expect(auflagen.punkte[0].text).toContain(`erlaubt bis ${f.prozent(dezimal(60), 1)}`);
    // nicht automatisch prüfbar: keine Ampel, Wert unbekannt
    expect(auflagen.punkte[1].ampel).toBeNull();
    expect(auflagen.punkte[1].text).toContain(t.analysen.fakten.unbekannt);
    const verzeichnis = alle(spalten.rechts).find((b) => b.art === "verzeichnis") as Extract<Block, { art: "verzeichnis" }>;
    expect(verzeichnis.eintraege.map((x) => x.id)).toEqual(["kompaktBlick", "kompaktBrief"]);
    // Gesellschafternamen nie in den Fakten (gehen an die KI)
    expect(r.fakten.some((x) => x.text.includes("Gesellschafter A") || x.bezeichnung.includes("Gesellschafter A"))).toBe(false);
  });

  it("ohne Absender: Gruß ohne Namen und Hinweis in den Datenlücken; Halbjahr ohne Brief", () => {
    const r = kompakt({ absender: null });
    const stelle = (r.abschnitte.get("kompaktBrief")!.bloecke[0] as Extract<Block, { art: "spalten" }>).links[0] as Extract<Block, { art: "textstelle" }>;
    expect(stelle.gruss).toHaveLength(2);
    expect(r.luecken.some((x) => x.text === t.analysen.kompakt.brief.absenderFehlt)).toBe(true);
    expect(kompakt({}, "HALBJAHRESBERICHT").abschnitte.has("kompaktBrief")).toBe(false);
  });

  it("Bausteine lassen sich für Ansicht, PDF und Excel als einfache Blöcke lesen", () => {
    const r = kompakt();
    const einfach = einfacheBloecke(r.abschnitte.get("kompaktBlick")!.bloecke);
    expect(einfach.every((b) => ["text", "diagramm", "angaben", "tabelle"].includes(b.art))).toBe(true);
    const angaben = einfach.find((b) => b.art === "angaben") as Extract<Block, { art: "angaben" }>;
    expect(angaben.zeilen).toHaveLength(8);
  });
});

describe("Texte der Kompaktform (Platzregeln)", () => {
  const fakten = kompakt().fakten;
  it("fünf Sätze: Rest wird gekürzt, zu lange Sätze gemeldet", () => {
    const lang = Array.from({ length: 30 }, () => "Wort").join(" ");
    const text = ["Eins [[F1]].", "Zwei.", "Drei.", "Vier.", `${lang}.`, "Sechs."].join("\n\n");
    const z = zerlegeKompaktText("kompaktBlick", text, fakten);
    expect(z.saetze).toHaveLength(KOMPAKT_GRENZEN.saetze);
    expect(z.hinweise).toContainEqual({ art: "zuVieleSaetze", anzahl: 6 });
    expect(z.hinweise.some((x) => x.art === "satzLang" && x.nr === 5)).toBe(true);
  });

  it("Brief: Überschrift über 60 Zeichen fällt weg, Brief wird nach 350 Wörtern gekürzt", () => {
    const absatz = Array.from({ length: 120 }, () => "Wort").join(" ") + ".";
    const text = [`${"Sehr lange Überschrift ".repeat(4)}`, "Ein Satz zum Jahr.", absatz, absatz, absatz, absatz].join("\n\n");
    const z = zerlegeKompaktText("kompaktBrief", text, fakten);
    expect(z.ueberschrift).toBeNull();
    expect(z.hinweise.some((x) => x.art === "ueberschriftLang")).toBe(true);
    expect(z.briefErster).toBe("Ein Satz zum Jahr.");
    expect(z.brief).toHaveLength(2);
    expect(z.hinweise.some((x) => x.art === "briefLang")).toBe(true);
  });

  it("Beispieltexte ohne KI haben das Format der Seite", () => {
    const blick = demoAnalysetext("kompaktBlick", fakten, t, new Date("2026-02-12"));
    const z = zerlegeKompaktText("kompaktBlick", blick.text, fakten);
    expect(z.saetze.length).toBeGreaterThan(0);
    expect(z.saetze.length).toBeLessThanOrEqual(5);
    expect(blick.geprueft.unbekannteVerweise).toEqual([]);
    expect(blick.geprueft.fremdeZahlen).toEqual([]);
    const brief = zerlegeKompaktText("kompaktBrief", demoAnalysetext("kompaktBrief", fakten, t, new Date()).text, fakten);
    expect(brief.ueberschrift).toBe(t.analysen.kompakt.demo.ueberschrift);
    expect(brief.briefErster).toBeTruthy();
  });
});

function inhaltKompakt(): BerichtInhalt {
  const r = kompakt();
  const seiten: KompaktSeite[] = ["kompaktBlick", "kompaktBrief"];
  const jetzt = "2026-02-12T10:00:00.000Z";
  return {
    version: 2,
    art: "JAHRESBERICHT",
    titel: "Jahresbericht",
    untertitel: "01.01.2025 – 31.12.2025",
    mandant: "Testmandant",
    umfang: "Muster GmbH",
    stichtag: "2025-12-31",
    geschaeftsjahr: 2025,
    erstelltAm: jetzt,
    erstelltVon: "Erika Muster",
    kennzeichnung: null,
    abschnitte: seiten.map((x) => r.abschnitte.get(x)!),
    luecken: r.luecken,
    quellen: [],
    analyse: { ...eingabe().angaben, gliederung: seiten, form: "KOMPAKT", herleitungAnhang: true },
    fakten: r.fakten,
    texte: Object.fromEntries(seiten.map((x) => [x, demoAnalysetext(x, r.fakten, t, new Date(jetzt))])),
  } as BerichtInhalt;
}

describe("Word der Kompaktform", () => {
  it("gültige Datei: ein Abschnitt je Seite, Verzeichnis mit Seitenfeldern, echte Diagramme, Wasserzeichen im Entwurf", async () => {
    const datei = await kompaktDocx(inhaltKompakt(), ENTWURF, t, f);
    if (process.env.DOCX_AUSGABE) writeFileSync(process.env.DOCX_AUSGABE, datei);
    const { teile, fehler } = pruefeDocxStruktur(datei);
    expect(fehler).toEqual([]);
    for (const [p, d] of teile) if (p.endsWith(".xml") || p.endsWith(".rels")) expect(xmlFehler(d), p).toBeNull();
    const dok = dec.decode(teile.get("word/document.xml")!);
    // genau ein Abschnitt je Seite (Seitenwechsel über Abschnittswechsel)
    expect(dok.match(/<w:sectPr>/g)).toHaveLength(2);
    expect(dok).not.toContain('w:type="page"');
    // Verzeichnis „In diesem Bericht“: Textmarken und PAGEREF-Felder
    expect(dok).toContain('w:name="Seite_kompaktBlick"');
    expect(dok).toContain("PAGEREF Seite_kompaktBrief");
    // Diagramme mit eingebetteter Arbeitsmappe, aktuelles Jahr in Akzentfarbe
    const diagramme = [...teile.keys()].filter((p) => /^word\/charts\/chart\d+\.xml$/.test(p));
    expect(diagramme).toHaveLength(2);
    expect(teile.has("word/embeddings/Microsoft_Excel_Worksheet1.xlsx")).toBe(true);
    expect(dec.decode(teile.get("word/charts/chart1.xml")!)).toContain("<c:dPt>");
    // Formatvorlagen der Kompaktform, Fußzeile mit Seitenfeldern, Wasserzeichen
    const stile = dec.decode(teile.get("word/styles.xml")!);
    expect(stile).toContain("Kompakt Titel");
    expect(stile).toContain("Kompakt Kachel Wert");
    expect(stile).toContain("Kompakt Brief");
    const fuss = dec.decode(teile.get("word/footer1.xml")!);
    expect(fuss).toContain("Muster GmbH · Jahresbericht 2025");
    expect(fuss).toContain(" PAGE ");
    expect(fuss).toContain(" NUMPAGES ");
    expect(dec.decode(teile.get("word/header1.xml")!)).toContain("WasserzeichenEntwurf");
    // Anrede und Brief, Kacheln
    expect(dok).toContain(t.analysen.kompakt.brief.anrede);
    expect(dok).toContain(t.analysen.kompakt.kacheln.ltv);
  });

  it("freigegeben: ohne Wasserzeichen und ohne Kopfzeile", async () => {
    const { teile } = pruefeDocxStruktur(await kompaktDocx(inhaltKompakt(), { status: "FREIGEGEBEN", freigegebenVon: "Max Muster", freigegebenAm: new Date("2026-03-01") }, t, f));
    expect(teile.has("word/header1.xml")).toBe(false);
  });

  it("berichtDocx wählt den Renderer nach der Form; ohne Form bleibt es ausführlich", async () => {
    const kompaktDok = dec.decode(pruefeDocxStruktur(await berichtDocx(inhaltKompakt(), ENTWURF, t, f)).teile.get("word/document.xml")!);
    expect(kompaktDok).not.toContain(" TOC ");
    const alt = inhaltKompakt();
    delete alt.analyse!.form;
    const altDok = dec.decode(pruefeDocxStruktur(await berichtDocx(alt, ENTWURF, t, f)).teile.get("word/document.xml")!);
    expect(altDok).toContain(" TOC ");
  });

  it.skipIf(!hatLibreOffice())("LibreOffice öffnet die Datei, eine Seite je Abschnitt", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "kompakt-"));
    const pfad = join(ordner, "kompakt.docx");
    writeFileSync(pfad, await kompaktDocx(inhaltKompakt(), ENTWURF, t, f));
    execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${ordner}/profil`, "--convert-to", "pdf", "--outdir", ordner, pfad], { stdio: "ignore", timeout: 120000 });
    const pdf = readFileSync(join(ordner, "kompakt.pdf")).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(2);
  }, 150000);

  it("Akzentfläche aus der Markenfarbe", () => {
    expect(aufgehellt("000000", 0.5)).toBe("808080");
    expect(aufgehellt("0B5D63", 1)).toBe("FFFFFF");
  });
});

describe("Seiten 3–6", () => {
  const zusatz = (o: Partial<KompaktZusatz> = {}): KompaktZusatz => ({
    gewerbe: [
      { haus: "Haus A", flaeche: dezimal(300), jnkm: dezimal(60000), ende: "2026-09-30" },
      { haus: "Haus A", flaeche: dezimal(200), jnkm: dezimal(40000), ende: "2031-12-31" },
      { haus: "Haus A", flaeche: dezimal(100), jnkm: dezimal(20000), ende: null },
    ],
    waltGewerbe: dezimal("3.2"),
    waltGewerbeVor: dezimal("3.9"),
    leer: [{ haus: "Haus A", anzahl: 1 }],
    kredite: [
      {
        name: "Darlehen 1",
        bank: "Sparkasse",
        sicherheit: "Haus A",
        satz: dezimal("1.9"),
        zinsbindungBis: "2027-03-31",
        tilgung: dezimal(30000),
        rest: { betrag: dezimal(1_500_000), stichtag: "2025-12-31" },
        restVor: { betrag: dezimal(1_530_000), stichtag: "2024-12-31" },
        anschluss: { bis: "2027-03-31", restEnde: dezimal(1_450_000), referenz: { name: "10J-Swap", satz: dezimal("2.5"), stichtag: "2025-12-31" }, marge: dezimal("1.2") },
        plan: [dezimal(1_500_000), dezimal(1_470_000), dezimal(1_450_000)],
      },
    ],
    planJahre: [2025, 2026, 2027],
    konten: [{ name: "Geschäftskonto", wert: dezimal(100000), stichtag: "2025-12-31", vor: dezimal(80000) }],
    risiken: [
      { stufe: "mittel", art: "Leerstand", objekt: "Haus A", text: "Leerstand über 5 %" },
      { stufe: "hoch", art: "Zinsbindung", objekt: "Darlehen 1", text: "endet in 15 Monaten" },
    ],
    termine: [
      { datum: "2026-03-31", art: "Zinsbindung", objekt: "Darlehen 1", grundlage: "Kreditvertrag" },
      { datum: "2027-06-30", art: "Kreditende", objekt: "Darlehen 1", grundlage: "Kreditvertrag" },
    ],
    ...o,
  });
  const seiten: KompaktSeite[] = [...JAHRESBERICHT_KOMPAKT_SEITEN];
  const bau = (z: KompaktZusatz = zusatz(), jahr = eingabe()) => {
    const s = faktenSammler(f, t.analysen.fakten);
    const r = baueKompakt({ ...kompaktEingabe(), jahr, zusatz: z, covenants: [{ kredit: "Sparkasse", kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: dezimal(60), puffer: covenantPuffer({ kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: dezimal(60) }, k(10000))! }] }, seiten, s, t, f);
    return { ...r, fakten: s.liste };
  };

  it("Kürzung: 11 Häuser → 10 Zeilen + „Weitere (1 Häuser)“", () => {
    expect(kuerze(Array.from({ length: 11 }, (_, i) => i), 10)).toEqual({ zeilen: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], rest: [10] });
    const haus = eingabe().haeuser[0];
    const r = bau(zusatz(), eingabe({ haeuser: Array.from({ length: 11 }, (_, i) => ({ ...haus, name: `Haus ${i + 1}`, istJahr: dezimal(1000 * (i + 1)) })) }));
    const tab = alle(r.abschnitte.get("kompaktVermietung")!.bloecke).find((b) => b.art === "tabelle" && b.titel === t.analysen.kompakt.vermietung.haeuser) as Extract<Block, { art: "tabelle" }>;
    expect(tab.zeilen).toHaveLength(11);
    expect(tab.zeilen.at(-1)![0].text).toBe("Weitere (1 Häuser)");
    // absteigend nach JNKM
    expect(tab.zeilen[0][0].text).toBe("Haus 11");
    // Kürzung als Hinweis für die Prüfleiste
    expect(r.platz).toContainEqual({ abschnitt: t.analysen.abschnitte.kompaktVermietung, text: "Häuser: 10 von 11 einzeln, die übrigen als „Weitere“." });
  });

  it("Platzregeln: ohne Kürzung keine Hinweise; über sechs Kredite im Restschuld-Diagramm eine Reihe „Weitere“", () => {
    expect(bau().platz.filter((p) => p.abschnitt !== t.analysen.abschnitte.kompaktErgebnis)).toEqual([]);
    const k0 = zusatz().kredite[0];
    const kredite = Array.from({ length: 7 }, (_, i) => ({ ...k0, name: `Darlehen ${i + 1}`, plan: i === 6 ? [k0.plan[0], null, k0.plan[2]] : k0.plan }));
    const r = bau(zusatz({ kredite }));
    const d = alle(r.abschnitte.get("kompaktFinanzierung")!.bloecke).find((b) => b.art === "diagramm") as Extract<Block, { art: "diagramm" }>;
    expect(d.diagramm.reihen).toHaveLength(6);
    const weitere = d.diagramm.reihen.at(-1)!;
    expect(weitere.name).toBe("Weitere (2)");
    // Jahr mit Lücke in einem der zusammengefassten Kredite bleibt unbekannt, nie 0
    expect(weitere.werte).toEqual(["3000000.00", null, "2900000.00"]);
    expect(r.platz.map((p) => p.text)).toContain("Restschuld-Diagramm: 5 Kredite einzeln, 2 als „Weitere“.");
  });

  it("Längenprüfung als Satz für die Prüfleiste und als Nachricht für den zweiten KI-Versuch", () => {
    expect(kompaktHinweisText({ art: "satzLang", nr: 2, woerter: 31 }, t, f)).toBe("Satz 2 hat 31 Wörter (höchstens 25).");
    expect(kompaktHinweisText({ art: "briefKurz", woerter: 180 }, t, f)).toBe("Brief hat 180 Wörter (mindestens 250).");
    const n = laengenNachricht("Abschnitt: X", "Entwurf [[F1]]", [{ art: "ueberschriftLang", zeichen: 72 }]);
    expect(n.startsWith("Abschnitt: X")).toBe(true);
    expect(n).toContain("<bisheriger_entwurf>\nEntwurf [[F1]]\n</bisheriger_entwurf>");
    expect(n).toContain("Die Überschrift hat 72 Zeichen, erlaubt sind höchstens 60.");
  });

  it("Gewerbe: Vertragsenden nach Jahr, „ab …“ und unbefristet; nächstes Jahr in Warnfarbe", () => {
    const g = gewerbeEnden(zusatz().gewerbe, "2025-12-31");
    expect(g.jahre).toEqual([2026, 2027, 2028, 2029]);
    expect(g.werte.map((x) => x.toNumber())).toEqual([60000, 0, 0, 0]);
    expect(g.ab.toNumber()).toBe(40000);
    expect(g.unbefristet.toNumber()).toBe(20000);
    const d = alle(bau().abschnitte.get("kompaktVermietung")!.bloecke).find((b) => b.art === "diagramm") as Extract<Block, { art: "diagramm" }>;
    expect(d.diagramm.x).toEqual(["2026", "2027", "2028", "2029", "ab 2030", "unbefristet"]);
    expect(d.diagramm.punktTon?.[0]).toBe("warnung");
  });

  it("Covenant-Puffer in Prozent als Satz und Balken mit Grenze", () => {
    const p = covenantPuffer({ kennzahl: "LTV", vergleich: "HOECHSTENS", schwellenwert: dezimal(60) }, k(10000))!;
    expect(p.spielraum.find((x) => x.art === "verkehrswertRueckgang")?.prozent.toFixed(1)).toBe("16.7");
    const a = alle(bau().abschnitte.get("kompaktFinanzierung")!.bloecke).find((b) => b.art === "auflagen") as Extract<Block, { art: "auflagen" }>;
    expect(a.zeilen[0].satz).toContain(f.prozent(dezimal("16.6667"), 0));
    expect(a.zeilen[0].balkenIst).toBeLessThan(a.zeilen[0].balkenGrenze);
    expect(auflageBalken(dezimal(50), dezimal(60))).toEqual({ ist: 50 / 75, grenze: 60 / 75 });
  });

  it("Anschlussfinanzierung: drei Szenarien, Mehrzins und DSCR danach; ohne Referenz nur Hinweis", () => {
    const ist = { istJahr: dezimal(120000), kapitaldienstJahr: dezimal(75000) };
    const sz = anschlussSzenarien(zusatz().kredite, ist);
    // heute: 2,5 + 1,2 = 3,7 %; Mehrzins 1.450.000 × (3,7 − 1,9) % = 26.100 €
    expect(sz.map((x) => x.saetze[0]!.toFixed(1))).toEqual(["3.1", "3.7", "4.3"]);
    expect(sz[1].mehrzins!.toFixed(0)).toBe("26100");
    expect(sz[1].dscr!.toFixed(2)).toBe(dezimal(120000).dividedBy(101100).toFixed(2));
    const ohne = zusatz({ kredite: [{ ...zusatz().kredite[0], anschluss: { ...zusatz().kredite[0].anschluss!, referenz: null } }] });
    expect(anschlussSzenarien(ohne.kredite, ist)[1].mehrzins).toBeNull();
    const bl = alle(bau(ohne).abschnitte.get("kompaktFinanzierung")!.bloecke);
    expect(bl.some((b) => b.art === "tabelle" && b.titel === t.analysen.kompakt.finanzierung.anschluss)).toBe(false);
    expect(bl.some((b) => b.art === "text" && b.text.includes("Darlehen 1"))).toBe(true);
    // Zinsbindung unter 24 Monaten rot
    const tab = bau().abschnitte.get("kompaktFinanzierung")!.bloecke[0] as Extract<Block, { art: "tabelle" }>;
    expect(tab.zeilen[0][3].ton).toBe("schlecht");
  });

  it("Monatsband: Monate 1–12 nach dem Stichtag; Termine außerhalb entfallen", () => {
    expect(monatImBand("2025-12-31", "2026-01-15")).toBe(1);
    expect(monatImBand("2025-12-31", "2026-12-31")).toBe(12);
    expect(monatImBand("2025-12-31", "2027-01-01")).toBeNull();
    expect(monatImBand("2025-12-31", "2025-12-31")).toBeNull();
    expect(bandMonate("2025-06-30", t.analysen.kompakt.monate)[0]).toBe("J");
    const termine = alle(bau().abschnitte.get("kompaktKapital")!.bloecke).find((b) => b.art === "termine") as Extract<Block, { art: "termine" }>;
    expect(termine.zeilen).toHaveLength(1);
    expect(termine.zeilen[0].monate).toEqual([3]);
  });

  it("Ergebnis: Wasserfall bis zum letzten darstellbaren Zwischenergebnis, Tabelle mit allen Posten; Risiken hoch zuerst; Lückenkasten", () => {
    const r = bau(zusatz(), eingabe({ liquiditaet: { wert: dezimal(100000), stichtag: "2025-12-31", vor: dezimal(80000), vorStichtag: "2024-12-31", fehlen: [] } }));
    const bl = r.abschnitte.get("kompaktErgebnis")!.bloecke;
    const w = bl.find((b) => b.art === "diagramm") as Extract<Block, { art: "diagramm" }> | undefined;
    if (w) {
      expect(w.diagramm.art).toBe("wasserfall");
      expect(w.diagramm.summen?.[0]).toBe(0);
    }
    const tab = bl.find((b) => b.art === "tabelle") as Extract<Block, { art: "tabelle" }>;
    expect(tab.zeilen.map((z) => z[0].text)).toContain(t.analysen.kompakt.ergebnis.liquiditaet);
    const kap = alle(r.abschnitte.get("kompaktKapital")!.bloecke);
    const risiken = kap.find((b) => b.art === "punkte" && b.titel === t.analysen.kompakt.kapital.risiken) as Extract<Block, { art: "punkte" }>;
    expect(risiken.punkte[0].ampel).toBe("rot");
    expect(kap.some((b) => b.art === "fussnote")).toBe(true);
  });

  it("Word: sechs Seiten, sechs Abschnitte, Bankauflagen mit roter Grenzlinie", async () => {
    const r = bau();
    const inhalt = { ...inhaltKompakt(), abschnitte: seiten.map((x) => r.abschnitte.get(x)!), fakten: undefined, texte: {} } as BerichtInhalt;
    const datei = await kompaktDocx(inhalt, ENTWURF, t, f);
    const { teile, fehler } = pruefeDocxStruktur(datei);
    expect(fehler).toEqual([]);
    for (const [p, d] of teile) if (p.endsWith(".xml") || p.endsWith(".rels")) expect(xmlFehler(d), p).toBeNull();
    const dok = dec.decode(teile.get("word/document.xml")!);
    expect(dok.match(/<w:sectPr>/g)).toHaveLength(6);
    expect(dok).toContain(`w:right w:val="single" w:sz="18"`);
    if (hatLibreOffice()) {
      const ordner = mkdtempSync(join(tmpdir(), "kompakt6-"));
      const pfad = join(ordner, "k.docx");
      writeFileSync(pfad, datei);
      execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${ordner}/profil`, "--convert-to", "pdf", "--outdir", ordner, pfad], { stdio: "ignore", timeout: 120000 });
      expect(readFileSync(join(ordner, "k.pdf")).toString("latin1").match(/\/Type\s*\/Page[^s]/g)).toHaveLength(6);
    }
  }, 150000);

  it("PDF: gleicher Seitenplan wie Word (sechs Seiten, Halbjahr ohne Brief fünf), Wasserzeichen nur im Entwurf", async () => {
    const r = bau();
    const texte = Object.fromEntries(seiten.map((x) => [x, demoAnalysetext(x, r.fakten, t, new Date("2026-02-12"))]));
    const inhalt = { ...inhaltKompakt(), abschnitte: seiten.map((x) => r.abschnitte.get(x)!), fakten: r.fakten, texte } as BerichtInhalt;
    const pdf = await berichtPdf(inhalt, ENTWURF, t, f);
    if (process.env.KOMPAKT_PDF) writeFileSync(process.env.KOMPAKT_PDF, pdf);
    const d = await PDFDocument.load(pdf);
    expect(d.getPageCount()).toBe(6);
    const roh = Buffer.from(pdf).toString("latin1");
    const frei = Buffer.from(await berichtPdf(inhalt, { status: "FREIGEGEBEN", freigegebenVon: "Max", freigegebenAm: new Date() }, t, f)).toString("latin1");
    // Das Wasserzeichen ist eine zusätzliche gedrehte Textzeile je Seite
    expect(roh.length).toBeGreaterThan(frei.length);
    const ohneBrief = { ...inhalt, abschnitte: inhalt.abschnitte.filter((a) => a.id !== "kompaktBrief") } as BerichtInhalt;
    expect((await PDFDocument.load(await berichtPdf(ohneBrief, ENTWURF, t, f))).getPageCount()).toBe(5);
  });

  it("Halbjahr: ohne Brief, Zeitraumgrößen gegen 1. Hj. des Vorjahres, Bestände gegen 31.12. des Vorjahres; PDF mit fünf Seiten", async () => {
    const plan = kompaktGliederung("HALBJAHRESBERICHT", [...JAHRESBERICHT_KOMPAKT_SEITEN]);
    expect(plan).not.toContain("kompaktBrief");
    const s = faktenSammler(f, t.analysen.fakten);
    const r = baueKompakt({ ...kompaktEingabe(), jahr: eingabe({ art: "HALBJAHRESBERICHT" }), zusatz: zusatz() }, plan as KompaktSeite[], s, t, f);
    expect(r.abschnitte.has("kompaktBrief")).toBe(false);
    const erg = r.abschnitte.get("kompaktErgebnis")!.bloecke.find((b) => b.art === "tabelle") as Extract<Block, { art: "tabelle" }>;
    expect(erg.spalten[1].titel).toBe("1. Hj. 2024");
    const kredite = r.abschnitte.get("kompaktFinanzierung")!.bloecke[0] as Extract<Block, { art: "tabelle" }>;
    expect(kredite.spalten.map((x) => x.titel)).toContain(`${t.analysen.kompakt.finanzierung.rest} ${f.datum("2024-12-31")}`);
    const inhalt = { ...inhaltKompakt(), art: "HALBJAHRESBERICHT", analyse: { ...inhaltKompakt().analyse!, art: "HALBJAHRESBERICHT" }, abschnitte: plan.map((x) => r.abschnitte.get(x)!).filter(Boolean), fakten: s.liste, texte: {} } as BerichtInhalt;
    expect((await PDFDocument.load(await berichtPdf(inhalt, ENTWURF, t, f))).getPageCount()).toBe(5);
  });
});
