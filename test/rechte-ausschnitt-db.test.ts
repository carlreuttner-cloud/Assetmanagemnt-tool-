/**
 * Ausschnitt je Bereich gegen eine echte Datenbank: Ein Benutzer mit „Bewertungen nur Hausverwaltung X“
 * bekommt keine Bewertung eines Hauses der Hausverwaltung Y, weder direkt noch über die Ansicht
 * „Bewertung“, die Rechengrundlage der Kennzahlen (Übersicht, Berichte, Exporte), die Suche oder die
 * KI-Grundlage. Dokumente folgen ihrem Ausschnitt ebenso; ein Wechsel der Hausverwaltung wirkt ab
 * dem Wechseldatum. Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import type { Bereich } from "@/lib/auth/rechte";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;
/** Auffällige Beträge, die nur in den Bewertungen des Hauses von Hausverwaltung Y vorkommen. */
const WERT_Y = "7777777";
const GUTACHTEN_Y = "7654321";
const WERT_X = "3333333";

describe.skipIf(!mitDb)("Ausschnitt je Bereich: Bewertungen nur Hausverwaltung X", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { ausblendenAus, ausschnittAus, mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { sichtbarkeit, sichtbarkeitFuer } = await import("@/lib/auth/sichtbarkeit");
  const { suche } = await import("@/lib/daten/suche");
  const { ladeBewertung } = await import("@/lib/daten/bewertung");
  const { ladeRechengrundlage } = await import("@/lib/daten/portfolio");
  const { ladeFrageGrundlage } = await import("@/lib/daten/ki-fragen");
  const { ladeDatenpaket } = await import("@/lib/daten/ki");
  const { texte } = await import("@/i18n");
  const { suchbegriff } = await import("@/lib/suche");

  const kennung = `ausschnitt-${Date.now()}`;
  const ids = {} as Record<"mandant" | "g" | "hx" | "hy" | "hvX" | "hvY" | "benutzer" | "gutachter" | "gruppe" | "zuordnungY" | "dokX" | "dokY", string>;
  const tag = (d: string) => new Date(`${d}T00:00:00Z`);

  async function kontextFuer(bereich: Bereich | null): Promise<Kontext> {
    const { rechte, freigaben, umfang } = await ladeRechte(ids.mandant, ids.gutachter, "EXTERN");
    return {
      benutzer: { id: ids.benutzer, name: "Gabi Test", email: `${kennung}@test.local` },
      mandant: { id: ids.mandant, name: "Ausschnitttest", waehrung: "EUR", sprache: "de" },
      rolle: "EXTERN",
      mitgliedschaftId: ids.gutachter,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich,
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId: ids.mandant, benutzerId: ids.benutzer, ausblenden: ausblendenAus(rechte), ausschnitt: ausschnittAus(umfang) }),
    };
  }

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Ausschnitttest", slug: kennung } });
    ids.mandant = m.id;
    const mandantId = m.id;
    ids.g = (await basisDb.gesellschaft.create({ data: { mandantId, name: "Ausschnitt GmbH" } })).id;
    ids.hx = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g, bezeichnung: "Xaverweg 1", kaufpreis: "1000000", kaufdatum: tag("2020-01-01") } })).id;
    ids.hy = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g, bezeichnung: "Ypsilonstraße 2", kaufpreis: "2000000", kaufdatum: tag("2020-01-01") } })).id;
    ids.hvX = (await basisDb.hausverwaltung.create({ data: { mandantId, name: "Hausverwaltung X" } })).id;
    ids.hvY = (await basisDb.hausverwaltung.create({ data: { mandantId, name: "Hausverwaltung Y" } })).id;
    await basisDb.hausverwaltungZuordnung.create({ data: { mandantId, hausId: ids.hx, hausverwaltungId: ids.hvX, von: tag("2020-01-01") } });
    ids.zuordnungY = (await basisDb.hausverwaltungZuordnung.create({ data: { mandantId, hausId: ids.hy, hausverwaltungId: ids.hvY, von: tag("2020-01-01") } })).id;

    await basisDb.verkehrswert.create({ data: { mandantId, hausId: ids.hx, wert: WERT_X, stichtag: tag("2025-12-31"), quelle: "Test" } });
    await basisDb.verkehrswert.create({ data: { mandantId, hausId: ids.hy, wert: WERT_Y, stichtag: tag("2025-12-31"), quelle: "Test" } });
    const vw = await basisDb.verkehrswert.create({ data: { mandantId, hausId: ids.hy, wert: GUTACHTEN_Y, stichtag: tag("2024-12-31"), quelle: "Gutachten" } });
    await basisDb.gutachten.create({ data: { mandantId, hausId: ids.hy, stichtag: tag("2024-12-31"), verfahren: "ERTRAGSWERT", verkehrswert: GUTACHTEN_Y, verkehrswertId: vw.id, gutachter: "Gutachter Y" } as never });

    const dok = (titel: string, extra: object) =>
      basisDb.dokument.create({ data: { mandantId, titel, kategorie: "Verkehrswertgutachten", speicherPfad: `${kennung}/${titel}`, dateiname: `${titel}.pdf`, mimeType: "application/pdf", groesseBytes: 1, ...extra } });
    ids.dokX = (await dok("Wertgutachten Xaverweg", { hausId: ids.hx })).id;
    ids.dokY = (await dok("Wertgutachten Ypsilonstraße", { hausId: ids.hy })).id;

    const benutzer = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Gabi Test", passwortHash: "x" } });
    ids.benutzer = benutzer.id;
    ids.gutachter = (await basisDb.mitgliedschaft.create({ data: { mandantId, benutzerId: benutzer.id, rolle: "EXTERN" } })).id;
    const gruppe = await basisDb.benutzergruppe.create({
      data: {
        mandantId,
        name: "Gutachter X",
        alleDaten: true,
        bereiche: { uebersicht: "lesen", gesellschaften: "lesen", haeuser: "lesen", bewertung: "lesen", dokumente: "lesen", suche: "lesen", berichte: "lesen", kiAssistent: "lesen" },
        reiterAus: [],
        hausverwaltungsdetails: true,
      },
    });
    ids.gruppe = gruppe.id;
    await basisDb.gruppenmitglied.create({ data: { mandantId, gruppeId: gruppe.id, mitgliedschaftId: ids.gutachter } });
    // Der Ausschnitt: Bewertungen nur für die Häuser der Hausverwaltung X
    await basisDb.datenfreigabe.create({ data: { mandantId, gruppeId: gruppe.id, bereich: "bewertung", hausverwaltungId: ids.hvX } });
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: { startsWith: kennung } } });
  });

  it("Grundeinstellung bleibt offen, nur der Bereich Bewertungen ist enger", async () => {
    const k = await kontextFuer("haeuser");
    expect(await sichtbarkeit(k)).toEqual({ gesellschaftIds: "alle", hausIds: "alle" });
    expect(sichtbarkeitFuer(k, "bewertung")).toEqual({ gesellschaftIds: [ids.g], hausIds: [ids.hx] });
    expect(k.umfang.hinweise).toEqual([{ bereich: "bewertung", ziele: ["Hausverwaltung X"] }]);
  });

  it("direkte Abfragen liefern keine Bewertung des Hauses von Hausverwaltung Y", async () => {
    const k = await kontextFuer("haeuser");
    const werte = await k.db.verkehrswert.findMany({ select: { hausId: true, wert: true } });
    expect(werte.map((w) => w.hausId)).toEqual([ids.hx]);
    expect(await k.db.gutachten.count()).toBe(0);
    expect(await k.db.verkehrswert.count({ where: { hausId: ids.hy } })).toBe(0);
    expect(await k.db.gutachten.findFirst({ where: { hausId: ids.hy } })).toBeNull();
  });

  it("auch verschachtelt (Haus mit seinen Bewertungen) kommt nichts durch", async () => {
    const k = await kontextFuer("haeuser");
    const haeuser = await k.db.haus.findMany({ orderBy: { bezeichnung: "asc" }, include: { verkehrswerte: true, gutachten: true, _count: { select: { verkehrswerte: true } } } });
    expect(haeuser.map((h) => [h.bezeichnung, h.verkehrswerte.length, h.gutachten.length, h._count.verkehrswerte])).toEqual([
      ["Xaverweg 1", 1, 0, 1],
      ["Ypsilonstraße 2", 0, 0, 0],
    ]);
  });

  it("Ansicht „Bewertung“ zeigt nur das Haus der Hausverwaltung X", async () => {
    const { haeuser } = await ladeBewertung(await kontextFuer("bewertung"));
    expect(haeuser.map((z) => z.bezeichnung)).toEqual(["Xaverweg 1"]);
  });

  it("Rechengrundlage für Übersicht, Berichte und Exporte enthält den Wert von Y nicht (bleibt unbekannt)", async () => {
    for (const bereich of ["uebersicht", "berichte", "gesellschaften"] as const) {
      const basis = await ladeRechengrundlage(await kontextFuer(bereich));
      const y = basis.haeuser.find((h) => h.id === ids.hy);
      expect(y, bereich).toBeDefined();
      expect(y!.verkehrswerte).toEqual([]);
      expect(JSON.stringify(basis)).not.toContain(WERT_Y);
      expect(JSON.stringify(basis)).not.toContain(GUTACHTEN_Y);
      expect(JSON.stringify(basis)).toContain(WERT_X);
    }
  });

  it("Suche findet das Haus, aber keine Bewertung von Y; Dokumente sind ohne eigenen Ausschnitt offen", async () => {
    const t = texte("de");
    const k = await kontextFuer("suche");
    const haus = JSON.stringify(await suche(k, suchbegriff("Ypsilonstraße")!, t));
    expect(haus).toContain("Ypsilonstraße 2");
    expect(haus).not.toContain(WERT_Y);
    // Dokumente sind hier nicht eingeschränkt: Die Dokumentensuche (Titel) findet beide Gutachten-Dokumente.
    const dokumente = await k.db.dokument.findMany({ where: { titel: { contains: "Wertgutachten" } }, select: { titel: true }, orderBy: { titel: "asc" } });
    expect(dokumente.map((d) => d.titel)).toEqual(["Wertgutachten Xaverweg", "Wertgutachten Ypsilonstraße"]);
  });

  it("KI-Grundlage enthält keine Bewertung von Y", async () => {
    const k = await kontextFuer("kiAssistent");
    const texte1 = JSON.stringify(await ladeFrageGrundlage(k)) + JSON.stringify(await ladeDatenpaket(k, ids.g));
    expect(texte1).not.toContain(WERT_Y);
    expect(texte1).not.toContain(GUTACHTEN_Y);
  });

  it("Dokumente mit eigenem Ausschnitt: nur die der Hausverwaltung X, auch in Dokumentensuche und Volltext", async () => {
    const regel = await basisDb.datenfreigabe.create({ data: { mandantId: ids.mandant, gruppeId: ids.gruppe, bereich: "dokumente", hausverwaltungId: ids.hvX } });
    try {
      await basisDb.dokumentSeite.createMany({
        data: [ids.dokX, ids.dokY].map((dokumentId) => ({ mandantId: ids.mandant, dokumentId, nummer: 1, text: "Verkehrswert laut Gutachten" })),
      });
      const k = await kontextFuer("dokumente");
      expect((await k.db.dokument.findMany({ select: { id: true } })).map((d) => d.id)).toEqual([ids.dokX]);
      expect(await k.db.dokument.findFirst({ where: { id: ids.dokY } })).toBeNull();
      const treffer = await k.db.dokument.findMany({ where: { titel: { contains: "Wertgutachten" } }, select: { titel: true } });
      expect(treffer.map((d) => d.titel)).toEqual(["Wertgutachten Xaverweg"]);
      // Volltext (Seiten) und Haus mit seinen Dokumenten
      expect((await k.db.dokumentSeite.findMany({ where: { text: { contains: "Verkehrswert" } }, select: { dokumentId: true } })).map((x) => x.dokumentId)).toEqual([ids.dokX]);
      const haeuser = await k.db.haus.findMany({ orderBy: { bezeichnung: "asc" }, select: { bezeichnung: true, dokumente: { select: { titel: true } } } });
      expect(haeuser.map((h) => h.dokumente.length)).toEqual([1, 0]);
    } finally {
      await basisDb.datenfreigabe.delete({ where: { id: regel.id } });
    }
  });

  it("Wechsel der Hausverwaltung: ab dem Wechseldatum gehört das Haus zum Ausschnitt, vorher nicht", async () => {
    const morgen = new Date(Date.now() + 2 * 86_400_000);
    const gestern = new Date(Date.now() - 2 * 86_400_000);
    // Wechsel erst in der Zukunft: Haus Y bleibt außerhalb.
    const kuenftig = await basisDb.hausverwaltungZuordnung.create({ data: { mandantId: ids.mandant, hausId: ids.hy, hausverwaltungId: ids.hvX, von: morgen } });
    expect(sichtbarkeitFuer(await kontextFuer("bewertung"), "bewertung").hausIds).toEqual([ids.hx]);
    // Wechsel ist erfolgt: alte Zuordnung beendet, neue läuft.
    await basisDb.hausverwaltungZuordnung.update({ where: { id: ids.zuordnungY }, data: { bis: gestern } });
    await basisDb.hausverwaltungZuordnung.update({ where: { id: kuenftig.id }, data: { von: gestern } });
    const k = await kontextFuer("bewertung");
    expect([...(sichtbarkeitFuer(k, "bewertung").hausIds as string[])].sort()).toEqual([ids.hx, ids.hy].sort());
    expect(await k.db.verkehrswert.count({ where: { hausId: ids.hy } })).toBe(2);
  });
});
