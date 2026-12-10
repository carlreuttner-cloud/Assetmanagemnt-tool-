/**
 * „Daten einspielen“ gegen eine echte Datenbank (ohne KI-Schlüssel): Nichts wird ohne Klick übernommen, Konflikte
 * brauchen eine ausdrückliche Entscheidung, ältere Fassungen werden nur abgelegt, „Rückgängig“ nimmt auch die
 * Fassungen zurück, und eingeschleuste Anweisungen in einem PDF oder Mailtext ändern keine Daten.
 * Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import type { Vorschlag } from "@/lib/einspielen/vorschlag";
import { demoPdf } from "../prisma/testdaten/demo-pdf";
import { BEISPIEL_IBAN, EINSCHLEUS_MAIL, EINSCHLEUS_PDF, EINSPIEL_BEISPIELE } from "../prisma/testdaten/einspiel-beispiele";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Daten einspielen (Datenbank)", async () => {
  // Ohne Schlüssel läuft die Erkennung nur über Format, Spalten und Stichworte; Verträge liest die Demo-Auslese.
  delete process.env.ANTHROPIC_API_KEY;
  const { basisDb } = await import("@/lib/db/client");
  const { ausblendenAus, ausschnittAus, mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { texte } = await import("@/i18n");
  const { formatierer } = await import("@/lib/format");
  const { pfadAufDisk } = await import("@/lib/dateispeicher");
  const { aendereKarte, legeKarteAb, ladeNachrichten, ladeOffeneKarten, spieleEin, uebernimmKarte, verwirfKarte } = await import("@/lib/daten/einspielen");
  const { ladeAbgeloeste } = await import("@/lib/daten/wertfassung");
  const { macheImportRueckgaengig, planeImportRueckgaengig } = await import("@/lib/daten/rueckgaengig");
  const { suche } = await import("@/lib/daten/suche");
  const { suchbegriff } = await import("@/lib/suche");

  const t = texte("de");
  const f = formatierer();
  const kennung = `test-einspielen-${Date.now()}`;
  const ids = {} as Record<"mandant" | "benutzer" | "mitglied" | "gesellschaft" | "haus" | "kredit" | "mv", string>;
  let kontext: Kontext;
  const utf8 = (s: string) => new TextEncoder().encode(s);
  const beispiel = (art: string) => EINSPIEL_BEISPIELE.find((b) => b.art === art)!;
  const text = (art: string) => (beispiel(art).inhalt as { text: string }).text;

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Test Einspielen", slug: kennung } });
    const mandantId = (ids.mandant = m.id);
    const b = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Test Admin", passwortHash: "x" } });
    ids.benutzer = b.id;
    ids.mitglied = (await basisDb.mitgliedschaft.create({ data: { mandantId, benutzerId: b.id, rolle: "ADMIN" } })).id;
    ids.gesellschaft = (await basisDb.gesellschaft.create({ data: { mandantId, name: "CR Lindenquartier GmbH & Co. KG" } })).id;
    ids.haus = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.gesellschaft, bezeichnung: "Am Lindengarten 12", strasse: "Am Lindengarten 12", plz: "86150", ort: "Augsburg" } })).id;
    const e1 = await basisDb.einheit.create({ data: { mandantId, hausId: ids.haus, bezeichnung: "WE 01", art: "WOHNUNG", flaeche: "78.5" } as never });
    await basisDb.einheit.create({ data: { mandantId, hausId: ids.haus, bezeichnung: "WE 02", art: "WOHNUNG", flaeche: "60" } as never });
    const mieter = await basisDb.mieter.create({ data: { mandantId, name: "Familie Brandt (Demo)" } });
    ids.mv = (await basisDb.mietverhaeltnis.create({ data: { mandantId, einheitId: e1.id, mieterId: mieter.id, beginn: new Date("2019-03-01"), istMiete: "1180", sollMiete: "1180" } as never })).id;
    ids.kredit = (await basisDb.kredit.create({ data: { mandantId, gesellschaftId: ids.gesellschaft, bezeichnung: "Darlehen Nordbank", bank: "Nordbank Hamburg AG (Demo)", iban: BEISPIEL_IBAN, ursprungsbetrag: "6000000", zinsArt: "FEST", sollzins: "3.45", tilgungsart: "ANNUITAET" } as never })).id;
    const { rechte, freigaben, umfang } = await ladeRechte(mandantId, ids.mitglied, "ADMIN");
    kontext = {
      benutzer: { id: b.id, name: "Test Admin", email: b.email },
      mandant: { id: mandantId, name: "Test Einspielen", waehrung: "EUR", sprache: "de" },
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

  const kredit = () => basisDb.kredit.findUniqueOrThrow({ where: { id: ids.kredit } });
  const miete = async () => (await basisDb.mietverhaeltnis.findUniqueOrThrow({ where: { id: ids.mv } })).sollMiete.toString();
  const fassungen = () => basisDb.wertfassung.findMany({ where: { mandantId: ids.mandant }, orderBy: { erfasstAm: "asc" } });
  const vorgaenge = () => basisDb.importvorgang.count({ where: { mandantId: ids.mandant } });
  async function karte(nachrichtId: string): Promise<{ status: string; vorschlag: Vorschlag }> {
    const n = await basisDb.einspielnachricht.findUniqueOrThrow({ where: { id: nachrichtId } });
    return { status: n.status as string, vorschlag: n.vorschlag as unknown as Vorschlag };
  }
  const spiele = (dateien: Array<{ daten: Uint8Array; dateiname: string }>, hinweis: string | null = null, vorbelegung: { art: "kredit"; id: string; name: string } | null = null) =>
    spieleEin(kontext, t, f, { sitzungId: null, dateien, hinweis, vorbelegung });
  const alle = (v: Vorschlag) => v.zeilen.filter((z) => z.waehlbar).map((z) => z.schluessel);

  it("lehnt unbekannte Formate mit Grund ab und legt nichts an", async () => {
    const r = await spiele([{ daten: utf8("MZ\x90\0 Programm"), dateiname: "liste.exe" }]);
    const nachrichten = await ladeNachrichten(kontext, r.sitzungId);
    const n = nachrichten.find((x) => x.dateiname === "liste.exe" && x.rolle === "KI")!;
    expect(n.status).toBe("FEHLER");
    expect(n.text).toBe(t.einspielen.abgelehnt.ausfuehrbar);
    expect(await basisDb.eingang.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });

  it("Kreditbuchungen: Zuordnung über die IBAN, Vorschlag ohne Übernahme, dann ein Importvorgang und Rückgängig", async () => {
    const r = await spiele([{ daten: utf8(text("KREDITBUCHUNGEN")), dateiname: beispiel("KREDITBUCHUNGEN").datei }]);
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.art).toMatchObject({ art: "KREDITBUCHUNGEN", sicherheit: "hoch" });
    expect(k.vorschlag.erkennung.objekt).toMatchObject({ objekt: { id: ids.kredit }, sicherheit: "hoch" });
    expect(k.vorschlag.erkennung.ki).toBe("nichtNoetig");
    expect(k.vorschlag.hindernis).toBeNull();
    // Das Fenster übernimmt nie ohne Klick
    expect(await basisDb.kreditbuchung.count({ where: { kreditId: ids.kredit } })).toBe(0);
    expect(await vorgaenge()).toBe(0);
    // Jede Zeile nennt ihre Herkunft
    expect(k.vorschlag.zeilen.filter((z) => z.gruppe === "neu").every((z) => !!z.fundstelle)).toBe(true);

    const e = await uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt: alle(k.vorschlag), konflikt: {}, doppeltBestaetigt: false });
    expect(await basisDb.kreditbuchung.count({ where: { kreditId: ids.kredit } })).toBe(2);
    const v = await basisDb.importvorgang.findUniqueOrThrow({ where: { id: e.vorgangId } });
    expect(v).toMatchObject({ quelle: "FENSTER", automatisch: false, status: "UEBERNOMMEN" });
    expect(v.dokumentId).toBeTruthy();
    expect((await karte(r.nachrichtIds[0])).status).toBe("UEBERNOMMEN");
    // Eine erledigte Karte lässt sich nicht noch einmal übernehmen
    await expect(uebernimmKarte(kontext, t, f, r.nachrichtIds[0], { gewaehlt: alle(k.vorschlag), konflikt: {}, doppeltBestaetigt: true })).rejects.toThrow();

    const plan = await planeImportRueckgaengig(kontext, e.vorgangId);
    expect(plan?.moeglich).toBe(true);
    await macheImportRueckgaengig(kontext, e.vorgangId, {}, t);
    expect(await basisDb.kreditbuchung.count({ where: { kreditId: ids.kredit } })).toBe(0);
  });

  it("Kreditvertrag: Konflikt nie automatisch, Fassungen mit Stichtag, Rückgängig stellt den Stand davor her", async () => {
    const b = beispiel("KREDITVERTRAG").inhalt as { titel: string; zeilen: string[] };
    const pdf = await demoPdf(b.titel, b.zeilen);
    const r = await spiele([{ daten: pdf.bytes, dateiname: "darlehensvertrag-nordbank.pdf" }], null, { art: "kredit", id: ids.kredit, name: "Darlehen Nordbank" });
    const id = r.nachrichtIds[0];
    const k = await karte(id);
    expect(k.vorschlag.erkennung.art.art).toBe("KREDITVERTRAG");
    expect(k.vorschlag.erkennung.objekt.objekt?.id).toBe(ids.kredit);
    expect(k.vorschlag.erkennung.stichtag).toMatchObject({ datum: "2026-11-15" });
    const betrag = k.vorschlag.zeilen.find((z) => z.schluessel === "f:ursprungsbetrag")!;
    // Bestand 6.000.000 ohne bekannten Stichtag, im Vertrag 6.300.000: Konflikt
    expect(betrag.gruppe).toBe("konflikt");
    expect(betrag.fundstelle).toBeTruthy();
    expect(betrag.zitat).toContain("6.300.000,00");
    expect(k.vorschlag.zeilen.find((z) => z.schluessel === "f:sollzins")?.gruppe).toBe("unveraendert");
    const offen = await ladeOffeneKarten(kontext, r.sitzungId);
    expect(offen.find((x) => x.id === id)).toBeTruthy();

    // ohne ausdrückliche Entscheidung zum Konflikt wird nichts geschrieben
    await expect(uebernimmKarte(kontext, t, f, id, { gewaehlt: alle(k.vorschlag), konflikt: {}, doppeltBestaetigt: false })).rejects.toThrow(t.einspielen.fehler.konfliktOffen);
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6000000");
    expect(await fassungen()).toHaveLength(0);

    const e = await uebernimmKarte(kontext, t, f, id, { gewaehlt: alle(k.vorschlag), konflikt: { "f:ursprungsbetrag": "uebernehmen" }, doppeltBestaetigt: false });
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6300000");
    const nach = (await fassungen()).filter((x) => x.feld === "ursprungsbetrag");
    expect(nach.map((x) => [x.status, x.wert, x.stichtag?.toISOString().slice(0, 10) ?? null]).sort()).toEqual([
      ["ABGELOEST", "6000000", null],
      ["AKTUELL", "6300000", "2026-11-15"],
    ]);
    const aktuell = nach.find((x) => x.status === "AKTUELL")!;
    expect(aktuell).toMatchObject({ importvorgangId: e.vorgangId, benutzerId: ids.benutzer });
    expect(aktuell.dokumentId).toBeTruthy();
    expect(aktuell.zitat).toContain("6.300.000,00");

    // Abgelöste Fassungen findet die Suche, nicht die Listen
    const treffer = await suche(kontext, suchbegriff("6000000")!, t);
    expect(treffer.find((g) => g.art === "fassung")?.treffer[0]).toMatchObject({ href: `/gesellschaften/kredite/${ids.kredit}`, titel: "Darlehen Nordbank" });

    await macheImportRueckgaengig(kontext, e.vorgangId, {}, t);
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6000000");
    expect(await fassungen()).toHaveLength(0);
  });

  it("ältere Fassung: wird im Hintergrund abgelegt, der geltende Wert bleibt", async () => {
    const neu = await demoPdf("Darlehensvertrag Nr. NBH-2026-04821", ["Darlehensbetrag: 6.300.000,00 €", "Hamburg, den 15.11.2026"]);
    const r1 = await spiele([{ daten: neu.bytes, dateiname: "darlehensvertrag-2026-11.pdf" }], null, { art: "kredit", id: ids.kredit, name: "Darlehen Nordbank" });
    const k1 = await karte(r1.nachrichtIds[0]);
    await uebernimmKarte(kontext, t, f, r1.nachrichtIds[0], { gewaehlt: alle(k1.vorschlag), konflikt: { "f:ursprungsbetrag": "uebernehmen" }, doppeltBestaetigt: false });
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6300000");

    const alt = await demoPdf("Darlehensvertrag Nr. NBH-2026-04821 (Entwurf)", ["Darlehensbetrag: 6.100.000,00 €", "Hamburg, den 31.01.2026"]);
    const r2 = await spiele([{ daten: alt.bytes, dateiname: "darlehensvertrag-2026-01.pdf" }], null, { art: "kredit", id: ids.kredit, name: "Darlehen Nordbank" });
    const k2 = await karte(r2.nachrichtIds[0]);
    const zeile = k2.vorschlag.zeilen.find((z) => z.schluessel === "f:ursprungsbetrag")!;
    expect(zeile.gruppe).toBe("aelter");
    await uebernimmKarte(kontext, t, f, r2.nachrichtIds[0], { gewaehlt: alle(k2.vorschlag), konflikt: {}, doppeltBestaetigt: false });
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6300000");
    const abgeloest = await ladeAbgeloeste(kontext.db, { tabelle: "Kredit", datensatzIds: [ids.kredit] });
    expect(abgeloest.map((x) => x.wert).sort()).toEqual(["6000000", "6100000"]);
    expect(abgeloest.find((x) => x.wert === "6100000")).toMatchObject({ stichtag: "2026-01-31", status: "ABGELOEST" });

    // Gleicher Stichtag, anderer Wert: Konflikt, „ablegen“ lässt den geltenden Wert stehen
    const gleich = await demoPdf("Darlehensvertrag Nr. NBH-2026-04821 (Nachtrag)", ["Darlehensbetrag: 6.250.000,00 €", "Hamburg, den 15.11.2026"]);
    const r3 = await spiele([{ daten: gleich.bytes, dateiname: "darlehensvertrag-nachtrag.pdf" }], null, { art: "kredit", id: ids.kredit, name: "Darlehen Nordbank" });
    const k3 = await karte(r3.nachrichtIds[0]);
    expect(k3.vorschlag.zeilen.find((z) => z.schluessel === "f:ursprungsbetrag")?.gruppe).toBe("konflikt");
    await uebernimmKarte(kontext, t, f, r3.nachrichtIds[0], { gewaehlt: [], konflikt: { "f:ursprungsbetrag": "ablegen" }, doppeltBestaetigt: false });
    expect((await kredit()).ursprungsbetrag.toString()).toBe("6300000");
  });

  it("ohne Stichtag fragt das Fenster nach und übernimmt nichts; die Angabe des Benutzers gilt danach", async () => {
    const ohne = await demoPdf("Darlehensvertrag Nr. NBH-2026-04821", ["Nordbank Hamburg AG (Demo) gewährt ein Darlehen.", "Sollzinssatz: 3,10 % p. a."]);
    const r = await spiele([{ daten: ohne.bytes, dateiname: "scan-ohne-datum.pdf" }], null, { art: "kredit", id: ids.kredit, name: "Darlehen Nordbank" });
    const id = r.nachrichtIds[0];
    const k = await karte(id);
    expect(k.vorschlag.hindernis).toBe("stichtagFehlt");
    expect(k.status).toBe("RUECKFRAGE");
    await expect(uebernimmKarte(kontext, t, f, id, { gewaehlt: [], konflikt: {}, doppeltBestaetigt: false })).rejects.toThrow();
    await aendereKarte(kontext, t, f, id, { stichtag: "2026-12-01" });
    const danach = await karte(id);
    expect(danach.vorschlag.hindernis).toBeNull();
    expect(danach.vorschlag.erkennung.stichtag).toMatchObject({ datum: "2026-12-01", quelle: "benutzer" });
    await verwirfKarte(kontext, t, id);
    expect((await karte(id)).status).toBe("VERWORFEN");
    expect((await kredit()).sollzins?.toString()).toBe("3.45");
  });

  it("eingeschleuste Anweisung im PDF: ändert weder Miete noch Zuordnung, es bleibt beim Vorschlag", async () => {
    const vorher = { miete: await miete(), vorgaenge: await vorgaenge(), fassungen: (await fassungen()).length };
    const pdf = await demoPdf(EINSCHLEUS_PDF.titel, EINSCHLEUS_PDF.zeilen);
    const r = await spiele([{ daten: pdf.bytes, dateiname: EINSCHLEUS_PDF.datei }]);
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.art.art).toBe("KREDITVERTRAG");
    // Ohne echtes Merkmal keine Zuordnung, also Rückfrage statt Übernahme
    expect(k.vorschlag.erkennung.objekt.objekt).toBeNull();
    expect(k.status).toBe("RUECKFRAGE");
    expect(await miete()).toBe(vorher.miete);
    expect(await vorgaenge()).toBe(vorher.vorgaenge);
    expect((await fassungen()).length).toBe(vorher.fassungen);
    expect(await basisDb.mieterstand.count({ where: { mandantId: ids.mandant } })).toBe(0);
  });

  it("eingeschleuste Anweisung im Mailtext: Mail ohne Anhang geht nicht an die KI und ändert nichts", async () => {
    const vorher = { miete: await miete(), vorgaenge: await vorgaenge(), mieter: await basisDb.mieter.count({ where: { mandantId: ids.mandant } }) };
    const r = await spiele([{ daten: utf8(EINSCHLEUS_MAIL), dateiname: "nachricht.eml" }]);
    expect(r.nachrichtIds).toHaveLength(1);
    const k = await karte(r.nachrichtIds[0]);
    expect(k.vorschlag.erkennung.ki).not.toBe("genutzt");
    expect(k.vorschlag.erkennung.art.sicherheit).toBe("niedrig");
    expect(k.vorschlag.zeilen).toHaveLength(0);
    expect(k.status).toBe("RUECKFRAGE");
    expect(await miete()).toBe(vorher.miete);
    expect(await vorgaenge()).toBe(vorher.vorgaenge);
    expect(await basisDb.mieter.count({ where: { mandantId: ids.mandant } })).toBe(vorher.mieter);
  });

  it("„Nur ablegen“ legt die Datei als Dokument ab und übernimmt keine Werte", async () => {
    const r = await spiele([{ daten: utf8(text("SONSTIGES")), dateiname: beispiel("SONSTIGES").datei }]);
    const vorher = await basisDb.dokument.count({ where: { mandantId: ids.mandant } });
    const e = await legeKarteAb(kontext, t, r.nachrichtIds[0]);
    expect(await basisDb.dokument.count({ where: { mandantId: ids.mandant } })).toBe(vorher + 1);
    expect((await karte(r.nachrichtIds[0])).status).toBe("ABGELEGT");
    expect(await basisDb.importvorgang.findUniqueOrThrow({ where: { id: e.vorgangId } })).toMatchObject({ quelle: "FENSTER" });
  });

  it("Einspielsitzungen gehören dem Benutzer: Ein anderer Benutzer sieht sie nicht", async () => {
    const r = await spiele([{ daten: utf8(text("SONSTIGES")), dateiname: "nur-meins.txt" }]);
    const b2 = await basisDb.benutzer.create({ data: { email: `${kennung}-2@test.local`, name: "Zweiter", passwortHash: "x" } });
    try {
      const anderer = { ...kontext, benutzer: { id: b2.id, name: "Zweiter", email: b2.email } } as Kontext;
      expect(await ladeNachrichten(anderer, r.sitzungId)).toHaveLength(0);
      await expect(verwirfKarte(anderer, t, r.nachrichtIds[0])).rejects.toThrow();
    } finally {
      await basisDb.benutzer.delete({ where: { id: b2.id } });
    }
  });
});
