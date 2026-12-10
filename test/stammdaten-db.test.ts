/**
 * Stammdaten-Ersteinrichtung gegen eine echte Datenbank (ohne KI-Schlüssel): Die Vorlage legt Gesellschaften,
 * Häuser, Einheiten, Kredite, Zuordnungen, Beteiligte, Verkehrswerte, Hausverwaltungen und HV-Konten in einem
 * Importvorgang an, nichts doppelt, nichts ohne Klick; „Rückgängig“ nimmt alles zurück. Ein Kreditvertrag ohne
 * bekannten Kredit legt auf Wunsch einen neuen Kredit an.
 * Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { rm } from "node:fs/promises";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import type { Vorschlag } from "@/lib/einspielen/vorschlag";
import { STAMM_BLAETTER, type StammBlatt } from "@/lib/import/stammdaten";
import { demoPdf } from "../prisma/testdaten/demo-pdf";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Stammdaten einspielen (Datenbank)", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const { basisDb } = await import("@/lib/db/client");
  const { ausblendenAus, ausschnittAus, mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { texte } = await import("@/i18n");
  const { formatierer } = await import("@/lib/format");
  const { pfadAufDisk } = await import("@/lib/dateispeicher");
  const { aendereKarte, spieleEin, uebernimmKarte } = await import("@/lib/daten/einspielen");
  const { macheImportRueckgaengig } = await import("@/lib/daten/rueckgaengig");
  const { vorlageKopf } = await import("@/lib/excel/stammdaten");
  const { darlehensnummerAus } = await import("@/lib/daten/einspielen-arten");

  const t = texte("de");
  const ts = t.stammdaten;
  const f = formatierer();
  const kennung = `test-stammdaten-${Date.now()}`;
  const ids = {} as Record<"mandant" | "benutzer" | "mitglied" | "gesellschaft" | "haus", string>;
  let kontext: Kontext;

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Test Stammdaten", slug: kennung } });
    const mandantId = (ids.mandant = m.id);
    const b = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Test Admin", passwortHash: "x" } });
    ids.benutzer = b.id;
    ids.mitglied = (await basisDb.mitgliedschaft.create({ data: { mandantId, benutzerId: b.id, rolle: "ADMIN" } })).id;
    // Bestand: eine Gesellschaft mit einem Haus (dürfen nicht doppelt entstehen und nicht verändert werden)
    ids.gesellschaft = (await basisDb.gesellschaft.create({ data: { mandantId, name: "Altbestand Immobilien GmbH", registernummer: "HRB 4711", notiz: "bleibt wie sie ist" } })).id;
    ids.haus = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.gesellschaft, bezeichnung: "Altbau Nord", strasse: "Nordweg 1", plz: "20095", ort: "Hamburg" } })).id;
    const { rechte, freigaben, umfang } = await ladeRechte(mandantId, ids.mitglied, "ADMIN");
    kontext = {
      benutzer: { id: b.id, name: "Test Admin", email: b.email },
      mandant: { id: mandantId, name: "Test Stammdaten", waehrung: "EUR", sprache: "de" },
      rolle: "ADMIN",
      mitgliedschaftId: ids.mitglied,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich: "einspielen",
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId, benutzerId: b.id, ausblenden: ausblendenAus(rechte), ausschnitt: ausschnittAus(umfang) }),
    } as Kontext;
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: `${kennung}@test.local` } });
    if (ids.mandant) await rm(pfadAufDisk(ids.mandant), { recursive: true, force: true });
  });

  /** Datei wie die ausgefüllte Vorlage: Überschriften der Vorlage, Beispielzeile bleibt stehen, darunter die Daten. */
  async function vorlage(daten: Partial<Record<StammBlatt, string[][]>>): Promise<Uint8Array> {
    const mappe = new ExcelJS.Workbook();
    for (const b of STAMM_BLAETTER) {
      const blatt = mappe.addWorksheet(ts.blaetter[b]);
      blatt.addRow(vorlageKopf(t, b));
      blatt.addRow([`${ts.vorlage.beispiel} ${(ts.beispiele[b] as readonly string[])[0]}`, ...(ts.beispiele[b] as readonly string[]).slice(1)]);
      for (const z of daten[b] ?? []) blatt.addRow(z);
    }
    return new Uint8Array(await mappe.xlsx.writeBuffer());
  }
  const DATEN: Partial<Record<StammBlatt, string[][]>> = {
    gesellschaften: [
      ["Altbestand Immobilien", "", "", "", "würde die Notiz überschreiben"],
      ["Neu Eins Objekt GmbH", "GmbH", "HRB 9001", "", ""],
    ],
    hausverwaltungen: [["HV Hanse GmbH", "Herr Demo", "", ""]],
    haeuser: [
      ["Altbau Nord", "Altbestand Immobilien GmbH", "", "", "", "", "", "", "", ""],
      ["Parkhaus Süd", "Neu Eins Objekt GmbH", "Südring 4", "20097", "Hamburg", "", "", "", "HV Hanse GmbH", "01.01.2024"],
      ["Geisterhaus", "Gibt es nicht GmbH", "", "", "", "", "", "", "", ""],
    ],
    einheiten: [
      ["Parkhaus Süd", "WE 01", "Wohnung", "61,25", "EG", ""],
      ["Parkhaus Süd", "WE 02", "Wohnung", "70", "", "950,00"],
      ["Altbau Nord", "Laden", "Gewerbe", "120", "", ""],
      ["Geisterhaus", "WE 01", "Wohnung", "50", "", ""],
    ],
    kredite: [["Darlehen Hansebank", "Neu Eins Objekt GmbH", "Hansebank AG (Demo)", "HB-2024-77", "", "1.500.000,00", "01.02.2024", "", "3,125", "", "", "31.01.2034", "", "Annuität", "2", "", ""]],
    kreditHaus: [["Darlehen Hansebank", "Parkhaus Süd", "100"]],
    beteiligte: [["Neu Eins Objekt GmbH", "Erika Beispiel (Demo)", "60", ""]],
    verkehrswerte: [["Parkhaus Süd", "2.100.000,00", "31.12.2025", ""]],
    hvKonten: [["Parkhaus Süd", "HV Hanse GmbH", "Mietenkonto", "", "DE02 1203 0000 0000 2020 51", ""]],
  };

  async function karte(nachrichtId: string): Promise<{ status: string; vorschlag: Vorschlag }> {
    const n = await basisDb.einspielnachricht.findUniqueOrThrow({ where: { id: nachrichtId } });
    return { status: n.status as string, vorschlag: n.vorschlag as unknown as Vorschlag };
  }
  const spiele = (daten: Uint8Array, dateiname: string) => spieleEin(kontext, t, f, { sitzungId: null, dateien: [{ daten, dateiname }], hinweis: null, vorbelegung: null });
  const anzahl = async () => {
    const wo = { where: { mandantId: ids.mandant } };
    return {
      gesellschaften: await basisDb.gesellschaft.count(wo),
      hausverwaltungen: await basisDb.hausverwaltung.count(wo),
      haeuser: await basisDb.haus.count(wo),
      einheiten: await basisDb.einheit.count(wo),
      kredite: await basisDb.kredit.count(wo),
      kreditHaus: await basisDb.kreditHaus.count(wo),
      beteiligte: await basisDb.gesellschafter.count(wo),
      verkehrswerte: await basisDb.verkehrswert.count(wo),
      hvKonten: await basisDb.hvKonto.count(wo),
      zuordnungen: await basisDb.hausverwaltungZuordnung.count(wo),
    };
  };
  const VORHER = { gesellschaften: 1, hausverwaltungen: 0, haeuser: 1, einheiten: 0, kredite: 0, kreditHaus: 0, beteiligte: 0, verkehrswerte: 0, hvKonten: 0, zuordnungen: 0 };

  it("Vorlage: Vorschau ohne Übernahme, dann ein Importvorgang in der richtigen Reihenfolge, nichts doppelt, Rückgängig", async () => {
    const datei = await vorlage(DATEN);
    const r = await spiele(datei, "Stammdaten-Vorlage.xlsx");
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.art).toMatchObject({ art: "STAMMDATEN", sicherheit: "hoch" });
    expect(k.vorschlag.erkennung.ki).toBe("nichtNoetig");
    expect(k.vorschlag.hindernis).toBeNull();
    // Das Fenster übernimmt nie ohne Klick
    expect(await anzahl()).toEqual(VORHER);

    const gruppe = (s: string) => k.vorschlag.zeilen.find((z) => z.schluessel === s)?.gruppe;
    // Zeile 2 je Blatt ist die Beispielzeile der Vorlage und wird nicht gelesen
    expect(k.vorschlag.zeilen.some((z) => z.schluessel.endsWith(":2"))).toBe(false);
    expect(gruppe("gesellschaften:3")).toBe("unveraendert");
    expect(gruppe("gesellschaften:4")).toBe("neu");
    expect(gruppe("haeuser:3")).toBe("unveraendert");
    expect(gruppe("haeuser:4")).toBe("neu");
    // Verweis auf eine Gesellschaft, die es nirgends gibt: Haus und die Einheit daran werden nicht angelegt
    expect(gruppe("haeuser:5")).toBe("fehler");
    expect(gruppe("einheiten:6")).toBe("fehler");
    expect(k.vorschlag.zeilen.find((z) => z.schluessel === "haeuser:5")!.hinweis).toContain("Gibt es nicht GmbH");
    // Jede Zeile nennt Blatt und Zeile und zitiert die Datei
    for (const z of k.vorschlag.zeilen.filter((x) => x.gruppe === "neu")) {
      expect(z.fundstelle, z.schluessel).toMatch(/Blatt .+, Zeile \d+/);
      expect(z.zitat, z.schluessel).toBeTruthy();
    }
    // Zinsart steht nicht in der Datei und ist als abgeleitet gekennzeichnet
    expect(k.vorschlag.zeilen.find((z) => z.schluessel === "kredite:3")!.neu).toContain(`${ts.felder.kredite.zinsArt}: ${ts.auswahl.FEST} (${ts.abgeleitet})`);

    const gewaehlt = k.vorschlag.zeilen.filter((z) => z.waehlbar).map((z) => z.schluessel);
    const e = await uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt, konflikt: {}, doppeltBestaetigt: false });
    expect(await anzahl()).toEqual({ gesellschaften: 2, hausverwaltungen: 1, haeuser: 2, einheiten: 3, kredite: 1, kreditHaus: 1, beteiligte: 1, verkehrswerte: 1, hvKonten: 1, zuordnungen: 1 });
    expect(await basisDb.importvorgang.count({ where: { mandantId: ids.mandant, art: "STAMMDATEN" } })).toBe(1);
    expect(e.zusammenfassung).toContain("1 Gesellschaft(en) angelegt");
    expect(e.zusammenfassung).toContain("3 Einheit(en) angelegt");

    // Vorhandenes bleibt unverändert
    expect((await basisDb.gesellschaft.findUniqueOrThrow({ where: { id: ids.gesellschaft } })).notiz).toBe("bleibt wie sie ist");
    // Verknüpfungen: Haus → neue Gesellschaft, Einheit → Haus (neu und Bestand), Kredit → Gesellschaft und Haus
    const haus = await basisDb.haus.findFirstOrThrow({ where: { mandantId: ids.mandant, bezeichnung: "Parkhaus Süd" }, include: { gesellschaft: true, einheiten: true, kredite: { include: { kredit: true } } } });
    expect(haus.gesellschaft.name).toBe("Neu Eins Objekt GmbH");
    expect(haus.einheiten.map((x) => x.bezeichnung).sort()).toEqual(["WE 01", "WE 02"]);
    expect(haus.kaufpreis).toBeNull();
    expect(haus.kredite[0].anteilProzent.toString()).toBe("100");
    expect(await basisDb.einheit.count({ where: { hausId: ids.haus, bezeichnung: "Laden" } })).toBe(1);
    const kredit = haus.kredite[0].kredit;
    expect(kredit).toMatchObject({ bezeichnung: "Darlehen Hansebank", zinsArt: "FEST", tilgungsart: "ANNUITAET", kreditnummer: "HB-2024-77", iban: null, laufzeitBis: null });
    expect(kredit.ursprungsbetrag.toString()).toBe("1500000");
    expect(kredit.sollzins!.toString()).toBe("3.125");
    // Leere Zelle = unbekannt, nicht 0
    const we1 = haus.einheiten.find((x) => x.bezeichnung === "WE 01")!;
    expect(we1.erwarteteMiete).toBeNull();
    expect(we1.flaeche.toString()).toBe("61.25");
    // Herkunft je Wert: Datei, Blatt, Zelle und wörtlicher Inhalt
    const herkunft = await basisDb.wertfassung.findFirstOrThrow({ where: { mandantId: ids.mandant, tabelle: "Kredit", datensatzId: kredit.id, feld: "ursprungsbetrag" } });
    expect(herkunft).toMatchObject({ status: "AKTUELL", fundstelle: "Blatt Kredite, Zelle F3", zitat: "1.500.000,00", importvorgangId: e.vorgangId });
    expect(herkunft.dokumentId).toBeTruthy();

    // Dieselbe Datei noch einmal: alles schon vorhanden, nichts zu übernehmen
    const r2 = await spiele(datei, "Stammdaten-Vorlage.xlsx");
    const k2 = await karte(r2.nachrichtIds[0]);
    expect(k2.vorschlag.zeilen.filter((z) => z.gruppe === "neu")).toEqual([]);
    expect(k2.vorschlag.hindernis).toBe("nichtsNeues");

    // Rückgängig nimmt alles zurück, der Altbestand bleibt
    await macheImportRueckgaengig(kontext, e.vorgangId, {}, t);
    expect(await anzahl()).toEqual(VORHER);
    expect(await basisDb.wertfassung.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });

  it("eigene Kreditübersicht ohne Vorlage: Spalten werden erkannt; fehlt eine Pflichtspalte, wird sie genannt und nichts angelegt", async () => {
    const csv = (zeilen: string[][]) => new TextEncoder().encode(zeilen.map((z) => z.join(";")).join("\n"));
    const gut = await spiele(csv([["Darlehen", "Darlehensnehmer", "Institut", "Darlehensbetrag", "Zinssatz", "Zinsbindung", "Tilgungsart"], ["Darlehen Elbe", "Altbestand Immobilien GmbH", "Elbebank (Demo)", "800.000,00", "2,9", "30.06.2030", "Endfällig"]]), "Kreditübersicht Elbebank.csv");
    const k = await karte(gut.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.art.art).toBe("STAMMDATEN");
    expect(k.vorschlag.hindernis).toBeNull();
    expect(k.vorschlag.zeilen.map((z) => z.gruppe)).toEqual(["neu"]);
    const schlecht = await spiele(csv([["Darlehen", "Darlehensnehmer", "Darlehensbetrag"], ["Darlehen Alster", "Altbestand Immobilien GmbH", "500.000,00"]]), "Kreditübersicht Alsterbank.csv");
    const k2 = await karte(schlecht.nachrichtIds[0]);
    expect(k2.vorschlag.hindernis).toBe("nichtLesbar");
    expect(k2.vorschlag.hindernisWerte.grund).toContain(ts.felder.kredite.tilgungsart);
    expect(await basisDb.kredit.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });

  it("mehrdeutiger Verweis wird gefragt und nach der Antwort angelegt", async () => {
    const zweite = await basisDb.gesellschaft.create({ data: { mandantId: ids.mandant, name: "Altbestand Immobilien AG" } });
    const r = await spiele(await vorlage({ haeuser: [["Hofgebäude", "Altbestand Immobilien", "", "", "", "", "", "", "", ""]] }), "haeuser.xlsx");
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.zeilen[0].gruppe).toBe("fehler");
    const fragen = JSON.parse(String(k.vorschlag.angaben.stammFragen)) as Array<{ schluessel: string; kandidaten: Array<{ wahl: string; name: string }> }>;
    expect(fragen).toHaveLength(1);
    expect(fragen[0].kandidaten.map((x) => x.name).sort()).toEqual(["Altbestand Immobilien AG", "Altbestand Immobilien GmbH"]);
    await aendereKarte(kontext, t, f, r.nachrichtIds[0], { stammWahl: { [fragen[0].schluessel]: `b:${zweite.id}` } });
    const k2 = await karte(r.nachrichtIds[0]);
    expect(k2.vorschlag.zeilen[0].gruppe).toBe("neu");
    expect(k2.vorschlag.angaben.stammFragen).toBeUndefined();
    const e = await uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt: ["haeuser:3"], konflikt: {}, doppeltBestaetigt: false });
    expect((await basisDb.haus.findFirstOrThrow({ where: { mandantId: ids.mandant, bezeichnung: "Hofgebäude" } })).gesellschaftId).toBe(zweite.id);
    await macheImportRueckgaengig(kontext, e.vorgangId, {}, t);
    await basisDb.gesellschaft.delete({ where: { id: zweite.id } });
  });

  it("Kreditvertrag ohne bekannten Kredit: neuer Kredit erst nach ausdrücklicher Wahl, mit Beleg je Wert, rückgängig machbar", async () => {
    expect(darlehensnummerAus(["Seite ohne Nummer", "Darlehensvertrag Nr. HB-2026-0042 zwischen …"])).toEqual({ wert: "HB-2026-0042", seite: 2, zitat: "Darlehensvertrag Nr. HB-2026-0042" });
    const pdf = await demoPdf("Darlehensvertrag Nr. HB-2026-0042", ["Hansebank AG (Demo) gewährt der Altbestand Immobilien GmbH ein Darlehen.", "Hamburg, den 02.03.2026", "Darlehensbetrag: 2.400.000,00 €", "Sollzinssatz: 3,60 % p. a.", "Zinsbindung bis 31.03.2036"]);
    const r = await spiele(pdf.bytes, "darlehensvertrag-hansebank.pdf");
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.art.art).toBe("KREDITVERTRAG");
    expect(k.vorschlag.hindernis).toBe("objektFehlt");
    expect(await basisDb.kredit.count({ where: { mandantId: ids.mandant } })).toBe(0);

    await aendereKarte(kontext, t, f, r.nachrichtIds[0], { objektArt: "gesellschaft", objektId: ids.gesellschaft });
    const k2 = await karte(r.nachrichtIds[0]);
    expect(k2.vorschlag.hindernis).toBeNull();
    expect(String(k2.vorschlag.angaben.neuerKreditText)).toContain("Neuen Kredit bei Altbestand Immobilien GmbH anlegen");
    const neu = k2.vorschlag.zeilen.filter((z) => z.gruppe === "neu");
    expect(neu.map((z) => z.schluessel)).toEqual(expect.arrayContaining(["f:ursprungsbetrag", "f:sollzins", "n:zinsArt", "n:kreditnummer"]));
    for (const z of neu.filter((x) => x.waehlbar)) expect(z.zitat, z.schluessel).toBeTruthy();
    // Immer noch nichts angelegt
    expect(await basisDb.kredit.count({ where: { mandantId: ids.mandant } })).toBe(0);

    const gewaehlt = neu.filter((z) => z.waehlbar).map((z) => z.schluessel);
    // Ohne Darlehensbetrag kein Kredit
    await expect(uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt: gewaehlt.filter((s) => s !== "f:ursprungsbetrag"), konflikt: {}, doppeltBestaetigt: false })).rejects.toThrow(ts.neuerKredit.betragNoetig);
    expect(await basisDb.kredit.count({ where: { mandantId: ids.mandant } })).toBe(0);
    const e = await uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt, konflikt: {}, doppeltBestaetigt: false });
    const kredit = await basisDb.kredit.findFirstOrThrow({ where: { mandantId: ids.mandant } });
    expect(kredit).toMatchObject({ gesellschaftId: ids.gesellschaft, kreditnummer: "HB-2026-0042", zinsArt: "FEST", bezeichnung: "Darlehen HB-2026-0042" });
    expect(kredit.ursprungsbetrag.toString()).toBe("2400000");
    expect(kredit.sollzins!.toString()).toBe("3.6");
    const fassung = await basisDb.wertfassung.findFirstOrThrow({ where: { mandantId: ids.mandant, tabelle: "Kredit", datensatzId: kredit.id, feld: "ursprungsbetrag" } });
    expect(fassung.zitat).toContain("2.400.000,00");
    expect(fassung.fundstelle).toBeTruthy();
    // Das Dokument hängt am neuen Kredit
    expect(await basisDb.dokument.count({ where: { mandantId: ids.mandant, kreditId: kredit.id } })).toBe(1);

    // Derselbe Vertrag unter anderem Namen: gleiche Darlehensnummer → kein zweiter Kredit
    const pdf2 = await demoPdf("Darlehensvertrag Nr. HB-2026-0042 (Kopie)", ["Hansebank AG (Demo), Zweitschrift für die Altbestand Immobilien GmbH.", "Hamburg, den 02.03.2026", "Darlehensbetrag: 2.400.000,00 €", "Sollzinssatz: 3,60 % p. a."]);
    const r2 = await spiele(pdf2.bytes, "zweitschrift.pdf");
    const k3 = await karte(r2.nachrichtIds[0]);
    if (k3.vorschlag.erkennung.objekt.objekt?.id !== kredit.id) {
      await aendereKarte(kontext, t, f, r2.nachrichtIds[0], { objektArt: "gesellschaft", objektId: ids.gesellschaft });
      const k4 = await karte(r2.nachrichtIds[0]);
      expect(k4.vorschlag.hindernis).toBe("nichtLesbar");
      expect(k4.vorschlag.hindernisWerte.grund).toContain("Darlehen HB-2026-0042");
    }

    await macheImportRueckgaengig(kontext, e.vorgangId, {}, t);
    expect(await basisDb.kredit.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });
});
