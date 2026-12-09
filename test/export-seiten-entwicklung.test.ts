import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { verlauf, verlaufStichtage } from "@/lib/auswertung";
import { monatsende, monatsNummer, type IsoDatum } from "@/lib/datum";
import { klassischXlsx } from "@/lib/excel/klassisch";
import { pruefeFormeln, type ExportModell } from "@/lib/export/modell";
import { exportAuswertungVerlauf, exportHvJnkm, exportMietverlauf, type HvJnkmGrundlage } from "@/lib/export/seiten/entwicklung";
import type { ExportKopf } from "@/lib/export/seiten/rahmen";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { hvMietentwicklung, monatsTage, vergleichZwoelfMonate, type HausStandMieten } from "@/lib/hv-mietentwicklung";
import { mietverlauf } from "@/lib/mietverlauf";
import { hatLibreOffice, neuGerechnet } from "./hilfen/libreoffice";
import { beispielHaeuser, beispielKredite, REFERENZWERTE } from "./hilfen/kredit-beispiel";

const t = texte("de-DE");
const f = formatierer();
const STICHTAG = "2026-11-30";
const kopf: ExportKopf = { mandant: "Test GmbH", benutzer: "C. R.", stichtag: STICHTAG, standZum: null, heute: "2026-12-09" };
const d = dezimal;
const zeile = (m: ExportModell, id: string) => m.abschnitte.flatMap((a) => a.zeilen).find((z) => (z.id ?? z.nr) === id)!;

/** Monatliche Mieterlisten ab Juni 2025; h3 hat von März bis Mai 2026 keine Liste (Lücke). */
function staende(): HausStandMieten[] {
  const liste: HausStandMieten[] = [];
  const start = monatsNummer("2025-06-30");
  for (let n = start; n <= monatsNummer(STICHTAG); n++) {
    const tag = monatsende(n);
    const k = n - start;
    for (const [hausId, basis] of [["h1", "8000"], ["h2", "5000"], ["h3", "3000"]] as const) {
      if (hausId === "h3" && tag >= "2026-03-01" && tag <= "2026-05-31") continue;
      liste.push({ id: `${hausId}-${tag}`, hausId, stichtag: tag, erstelltAm: `${tag}T10:00:00Z`, quelle: "Mieterliste HV", sollMonat: d(basis).plus(k * 25), sollUnvollstaendig: false, istMonat: d(basis).plus(k * 20), istUnvollstaendig: hausId === "h2" && k === 3 });
    }
  }
  return liste;
}

function hvGrundlage(): HvJnkmGrundlage {
  const s = staende();
  const zuordnungen = [
    { hausId: "h1", hausverwaltungId: "hv1", von: "2020-01-01", bis: null },
    { hausId: "h2", hausverwaltungId: "hv1", von: "2020-01-01", bis: "2026-06-30" },
    { hausId: "h2", hausverwaltungId: "hv2", von: "2026-07-01", bis: null },
    { hausId: "h3", hausverwaltungId: "hv2", von: "2020-01-01", bis: null },
  ];
  const monate = monatsTage("2025-06-30", STICHTAG);
  const v = (id: string, name: string, flaeche: string, leer: string) => {
    const fl = d(flaeche);
    const lf = d(leer);
    return { name, verlauf: hvMietentwicklung(s, { zuordnungen, hausverwaltungId: id, stichtag: STICHTAG, tage: monate }), einheiten: 20, leere: 2, flaeche: fl, leerFlaeche: lf, quote: lf.dividedBy(fl).times(100), entgangen: d("1450.50"), ohneErwartet: id === "hv2" ? 1 : 0 };
  };
  return { stichtag: STICHTAG, monate, verwaltungen: [v("hv1", "Muster Hausverwaltung", "1840.5", "92"), v("hv2", "Lindenhof Verwaltung", "960", "0")] };
}

describe("Export JNKM-Entwicklung je Hausverwaltung", () => {
  it("13 Monate als Spalten, Δ wie die Vergleichstabelle der Seite, Gesamt als Formel, Lücken als unbekannt", () => {
    const g = hvGrundlage();
    const m = exportHvJnkm(g, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.spalten.map((s) => s.titel)).toHaveLength(15);
    expect(m.abschnitte.map((a) => a.titel)).toEqual(["JNKM (Soll) je Monat", "Veränderung seit Beginn des Zeitraums (12 Monate) in %", "Veränderung zum Vorjahresmonat in %", "Leerstand zum Stichtag", "Kennzahlen"]);
    // Δ = Differenz und Prozent wie vergleichZwoelfMonate auf der Seite
    for (const [i, v] of g.verwaltungen.entries()) {
      const z = vergleichZwoelfMonate(v.verlauf, STICHTAG);
      const r = zeile(m, `1.${i + 1}`);
      expect(r.werte!.delta.w).toBe(z.differenz?.toString() ?? null);
      if (z.prozent) expect(d(r.werte!.deltaP.w!).times(100).toDecimalPlaces(2).toString()).toBe(z.prozent.toString());
    }
    // h3 ohne Liste im April 2026: Lindenhof unvollständig, Gesamt gekennzeichnet
    const april = `m${monatsNummer("2026-04-30")}`;
    expect(zeile(m, "1.2").herleitung).toContain("unvollständig in:");
    expect(zeile(m, "1.G").bezeichnung).toContain("(unvollständig)");
    expect(zeile(m, "1.G").werte![april].formel).toEqual({ art: "summe", teile: ["1.1", "1.2"] });
    // Leerstand: Quote als Formel, Gesamt aus Summen
    expect(zeile(m, "4.1").werte!.quote.formel).toEqual({ art: "quotient", zaehler: "@leerFlaeche", nenner: "@flaeche" });
    expect(zeile(m, "4.G").werte!.quote.w).toBe(d(92).dividedBy(d("2800.5")).toString());
    expect(zeile(m, "5.1").wert!.w).toBe(zeile(m, "1.G").werte![`m${monatsNummer(STICHTAG)}`].w);
    expect(m.diagramme[0]).toMatchObject({ art: "linie", bezug: { zeilen: ["1.1", "1.2"] } });
    expect(m.hinweise.some((h) => h.luecke)).toBe(true);
  });

  it("Monat ohne jeden Wert bleibt unbekannt, nie 0", () => {
    const g = hvGrundlage();
    const april = g.verwaltungen[1].verlauf.find((p) => p.tag === "2026-04-30")!;
    april.jnkm = null;
    g.verwaltungen[0].verlauf.find((p) => p.tag === "2026-04-30")!.jnkm = null;
    const m = exportHvJnkm(g, kopf, t, f);
    expect(zeile(m, "1.G").werte![`m${monatsNummer("2026-04-30")}`]).toEqual({ w: null });
    expect(pruefeFormeln(m)).toEqual([]);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = exportHvJnkm(hvGrundlage(), kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(20);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Mietverlauf (Haus)", () => {
  const punkte = () => mietverlauf(staende().filter((s) => s.hausId === "h3"), { kaufdatum: null, stichtag: STICHTAG as IsoDatum });

  it("je Mieterliste Soll/Ist, Δ zum vorigen Stand als Formel, Lücke gekennzeichnet", () => {
    const m = exportMietverlauf({ name: "Lindenweg 4", gesellschaft: "Lindenweg GbR", verlauf: punkte(), stichtag: STICHTAG }, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    const p = punkte();
    expect(zeile(m, "1.1").werte!.soll.w).toBe(p[0].sollJahr!.toString());
    expect(zeile(m, "1.2").werte!.delta.formel).toEqual({ art: "differenz", von: "@soll", minus: ["1.1@soll"] });
    expect(m.abschnitte[0].zeilen.some((z) => z.herleitung?.includes("Lücke davor"))).toBe(true);
    expect(zeile(m, "2.3").wert!.w).toBe(p.at(-1)!.sollJahr!.minus(p[0].sollJahr!).toString());
    expect(m.diagramme[0].reihen.map((r) => r.name)).toEqual(["Soll-JNKM", "Ist-JNKM"]);
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = exportMietverlauf({ name: "Lindenweg 4", gesellschaft: "Lindenweg GbR", verlauf: punkte(), stichtag: STICHTAG }, kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(10);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});

describe("Export Verlauf (Auswertungen)", () => {
  const punkte = () => verlauf(beispielHaeuser(), beispielKredite(), REFERENZWERTE, verlaufStichtage(STICHTAG, 2)).filter((p) => p.haeuser > 0);

  it("Kennzahlen je Quartalsende wie die Tabelle der Seite; LTV als Formel nur bei bekannten Teilen", () => {
    const p = punkte();
    const m = exportAuswertungVerlauf({ ebene: "Gesamter sichtbarer Bestand", punkte: p, stichtag: STICHTAG, filter: [] }, kopf, t, f);
    expect(pruefeFormeln(m)).toEqual([]);
    expect(m.abschnitte[0].zeilen).toHaveLength(p.length);
    for (const [i, x] of p.entries()) {
      const z = zeile(m, `1.${i + 1}`);
      expect(z.werte!.soll.w).toBe(x.sollJahr?.toString() ?? null);
      expect(z.werte!.ltv.w).toBe(x.ltv?.dividedBy(100).toString() ?? null);
      if (x.ltv === null || x.verkehrswert === null || x.restschuld === null) expect(z.werte!.ltv.formel).toBeUndefined();
    }
  });

  it.skipIf(!hatLibreOffice())("LibreOffice rechnet alle Formeln zum selben Ergebnis", { timeout: 120000 }, async () => {
    const m = exportAuswertungVerlauf({ ebene: "Gesamter sichtbarer Bestand", punkte: punkte(), stichtag: STICHTAG, filter: [] }, kopf, t, f);
    const ergebnis = await neuGerechnet(await klassischXlsx(m, m.blatt));
    expect(ergebnis.length).toBeGreaterThan(2);
    for (const e of ergebnis) expect(Math.abs(Number(e.neu) - e.app), `${e.zelle} ${String(e.neu)}`).toBeLessThanOrEqual(Math.abs(e.app) >= 100 ? 0.5 : 0.005);
  });
});
