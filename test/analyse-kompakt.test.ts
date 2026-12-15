import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { JAHRESBERICHT_KOMPAKT_SEITEN, kompaktGliederung, type KompaktSeite } from "@/lib/analyse/arten";
import { faktenSammler } from "@/lib/analyse/fakten";
import { baueKompakt, type KompaktEingabe } from "@/lib/analyse/kompakt";
import { KOMPAKT_GRENZEN, zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import { demoAnalysetext } from "@/lib/analyse/ki";
import { berichtForm, einfacheBloecke, type Block, type BerichtInhalt, type Kachel } from "@/lib/bericht";
import { berichtDocx } from "@/lib/docx/bericht";
import { aufgehellt, kompaktDocx } from "@/lib/docx/kompakt";
import { pruefeDocxStruktur } from "@/lib/docx/pruefen";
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
