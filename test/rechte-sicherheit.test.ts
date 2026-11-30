/**
 * Prüft gegen eine echte Datenbank, dass gesperrte Daten serverseitig nicht durchsickern:
 * ein Investor ohne Hausverwaltungsdetails bekommt in Suche, KI-Grundlage und Dokumenten
 * keine Mieternamen und nur freigegebene Gesellschaften bzw. Dokumenttypen.
 * Läuft nur, wenn DATABASE_URL gesetzt ist; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;
const GEHEIM = "Gertrud Geheimname";

describe.skipIf(!mitDb)("Rechte: keine gesperrten Daten über Suche, KI und Dokumente", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { VORLAGE_RECHTE } = await import("@/lib/auth/rechte");
  const { sichtbarkeit } = await import("@/lib/auth/sichtbarkeit");
  const { suche } = await import("@/lib/daten/suche");
  const { ladeFrageGrundlage } = await import("@/lib/daten/ki-fragen");
  const { ladeDatenpaket } = await import("@/lib/daten/ki");
  const { texte } = await import("@/i18n");
  const { suchbegriff } = await import("@/lib/suche");

  const kennung = `rechte-${Date.now()}`;
  const ids = {} as Record<"mandant" | "g1" | "g2" | "h1" | "h2" | "benutzer" | "investor" | "mitarbeiter" | "mietvertrag" | "abschluss" | "abschlussG2", string>;

  async function kontextFuer(mitgliedschaftId: string, rolle: "INVESTOR" | "MITARBEITER"): Promise<Kontext> {
    const { rechte, freigaben, umfang } = await ladeRechte(ids.mandant, mitgliedschaftId, rolle);
    return {
      benutzer: { id: ids.benutzer, name: "Test", email: `${kennung}@test.local` },
      mandant: { id: ids.mandant, name: "Rechtetest", waehrung: "EUR", sprache: "de" },
      rolle,
      mitgliedschaftId,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich: null,
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId: ids.mandant, benutzerId: ids.benutzer, ausblenden: { mieter: !rechte.hausverwaltungsdetails, dokumenttypen: rechte.dokumenttypen === "alle" ? null : rechte.dokumenttypen } }),
    };
  }

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Rechtetest", slug: kennung } });
    ids.mandant = m.id;
    const g1 = await basisDb.gesellschaft.create({ data: { mandantId: m.id, name: "Freigegeben GmbH" } });
    const g2 = await basisDb.gesellschaft.create({ data: { mandantId: m.id, name: "Gesperrt GmbH" } });
    ids.g1 = g1.id;
    ids.g2 = g2.id;
    const h1 = await basisDb.haus.create({ data: { mandantId: m.id, gesellschaftId: g1.id, bezeichnung: "Haus Frei" } });
    const h2 = await basisDb.haus.create({ data: { mandantId: m.id, gesellschaftId: g2.id, bezeichnung: "Haus Gesperrt" } });
    ids.h1 = h1.id;
    ids.h2 = h2.id;
    const e = await basisDb.einheit.create({ data: { mandantId: m.id, hausId: h1.id, bezeichnung: "WE 1", art: "WOHNUNG", flaeche: "70" } });
    const mieter = await basisDb.mieter.create({ data: { mandantId: m.id, name: GEHEIM, email: "geheim@test.local" } });
    const mv = await basisDb.mietverhaeltnis.create({
      data: { mandantId: m.id, einheitId: e.id, mieterId: mieter.id, beginn: new Date("2024-01-01"), istMiete: "800", sollMiete: "800" },
    });
    const dok = (titel: string, kategorie: string, extra: object) =>
      basisDb.dokument.create({ data: { mandantId: m.id, titel, kategorie, speicherPfad: `${kennung}/${titel}`, dateiname: `${titel}.pdf`, mimeType: "application/pdf", groesseBytes: 1, ...extra } });
    ids.mietvertrag = (await dok("Mietvertrag WE 1", "Mietvertrag", { hausId: h1.id, einheitId: e.id, mietverhaeltnisId: mv.id })).id;
    ids.abschluss = (await dok("Jahresabschluss 2024", "Jahresabschluss", { gesellschaftId: g1.id })).id;
    ids.abschlussG2 = (await dok("Jahresabschluss Gesperrt", "Jahresabschluss", { gesellschaftId: g2.id })).id;
    await basisDb.vertragsauslese.create({ data: { mandantId: m.id, dokumentId: ids.mietvertrag, art: "MIETVERTRAG", mietverhaeltnisId: mv.id, modell: "test", status: "ERFOLGREICH", ergebnis: { zitat: GEHEIM } } });
    await basisDb.vertragsangabe.create({ data: { mandantId: m.id, mietverhaeltnisId: mv.id, feld: "optionen", wert: `Option für ${GEHEIM}`, zitat: GEHEIM } });

    const benutzer = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Ines Test", passwortHash: "x" } });
    ids.benutzer = benutzer.id;
    const mitarbeiterBenutzer = await basisDb.benutzer.create({ data: { email: `${kennung}-ma@test.local`, name: "Mia Test", passwortHash: "x" } });
    ids.investor = (await basisDb.mitgliedschaft.create({ data: { mandantId: m.id, benutzerId: benutzer.id, rolle: "INVESTOR" } })).id;
    ids.mitarbeiter = (await basisDb.mitgliedschaft.create({ data: { mandantId: m.id, benutzerId: mitarbeiterBenutzer.id, rolle: "MITARBEITER" } })).id;

    const v = VORLAGE_RECHTE.INVESTOR;
    const gruppe = await basisDb.benutzergruppe.create({
      data: {
        mandantId: m.id,
        name: "Investoren Test",
        vorlage: "INVESTOR",
        bereiche: { ...v.bereiche, dokumente: "lesen" },
        reiterAus: v.reiterAus,
        hausverwaltungsdetails: false,
        dokumenttypen: ["Jahresabschluss", "Mietvertrag"],
      },
    });
    await basisDb.gruppenmitglied.create({ data: { mandantId: m.id, gruppeId: gruppe.id, mitgliedschaftId: ids.investor } });
    await basisDb.datenfreigabe.create({ data: { mandantId: m.id, gruppeId: gruppe.id, gesellschaftId: g1.id } });
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: { startsWith: kennung } } });
  });

  it("Sichtbarkeit: nur die freigegebene Gesellschaft und ihre Häuser", async () => {
    const k = await kontextFuer(ids.investor, "INVESTOR");
    expect(k.rechte.hausverwaltungsdetails).toBe(false);
    expect(await sichtbarkeit(k)).toEqual({ gesellschaftIds: [ids.g1], hausIds: [ids.h1] });
  });

  it("Suche liefert keine Mieternamen und keine gesperrte Gesellschaft", async () => {
    const t = texte("de");
    const k = await kontextFuer(ids.investor, "INVESTOR");
    expect(JSON.stringify(await suche(k, suchbegriff("Geheimname")!, t))).not.toContain("Geheimname");
    expect(JSON.stringify(await suche(k, suchbegriff("Gesperrt")!, t))).not.toContain("Gesperrt GmbH");
    expect(JSON.stringify(await suche(k, suchbegriff("Freigegeben")!, t))).toContain("Freigegeben GmbH");
    // Gegenprobe: Mitarbeiter findet den Mieter
    const ma = await kontextFuer(ids.mitarbeiter, "MITARBEITER");
    expect(JSON.stringify(await suche(ma, suchbegriff("Geheimname")!, t))).toContain(GEHEIM);
  });

  it("KI-Grundlagen enthalten keine Mieternamen und nichts aus gesperrten Gesellschaften", async () => {
    const k = await kontextFuer(ids.investor, "INVESTOR");
    const grundlage = JSON.stringify(await ladeFrageGrundlage(k));
    expect(grundlage).not.toContain("Geheimname");
    expect(grundlage).not.toContain("geheim@test.local");
    expect(grundlage).not.toContain("Gesperrt GmbH");
    expect(grundlage).not.toContain("Haus Gesperrt");
    const paket = await ladeDatenpaket(k, ids.g1);
    expect(paket).not.toBeNull();
    expect(JSON.stringify(paket)).not.toContain("Geheimname");
    expect(await ladeDatenpaket(k, ids.g2)).toBeNull();
  });

  it("Datenbankschicht maskiert Mieter und filtert Dokumente nach Typ und Details", async () => {
    const k = await kontextFuer(ids.investor, "INVESTOR");
    const mieter = await k.db.mieter.findMany({ select: { name: true, email: true } });
    expect(JSON.stringify(mieter)).not.toContain("Geheimname");
    expect(JSON.stringify(mieter)).not.toContain("geheim@test.local");
    const verschachtelt = await k.db.einheit.findMany({ include: { mietverhaeltnisse: { include: { mieter: true } } } });
    expect(JSON.stringify(verschachtelt)).not.toContain("Geheimname");

    const dokumente = (await k.db.dokument.findMany({ select: { id: true } })).map((d) => d.id);
    expect(dokumente).toContain(ids.abschluss);
    expect(dokumente).not.toContain(ids.mietvertrag);
    expect(await k.db.dokument.findUnique({ where: { id: ids.mietvertrag } })).toBeNull();

    // Vertragsauslesen zu Mietverträgen enthalten Zitate mit Mieterdaten
    expect(await k.db.vertragsauslese.findMany()).toEqual([]);
    expect(await k.db.vertragsangabe.findMany()).toEqual([]);

    const ma = await kontextFuer(ids.mitarbeiter, "MITARBEITER");
    expect(await ma.db.vertragsangabe.count()).toBe(1);
    expect((await ma.db.dokument.findMany({ select: { id: true } })).map((d) => d.id)).toContain(ids.mietvertrag);
  });

  it("Lese-API: Schlüssel hat die Rechte seines Benutzers, widerrufen = kein Zugriff", async () => {
    const { erzeugeSchluessel, kontextAusSchluessel } = await import("@/lib/auth/api-schluessel");
    const { RESSOURCEN, erlaubteRessourcen } = await import("@/lib/api/v1");
    const s = erzeugeSchluessel();
    const eintrag = await basisDb.apiSchluessel.create({ data: { mandantId: ids.mandant, mitgliedschaftId: ids.investor, name: "Test", praefix: s.praefix, hash: s.hash } });
    const anfrage = (schluessel: string) => new Request("http://x/api/v1", { headers: { authorization: `Bearer ${schluessel}` } });
    expect(await kontextAusSchluessel(anfrage("imk_" + "x".repeat(40)))).toBeNull();
    const k = await kontextAusSchluessel(anfrage(s.schluessel));
    expect(k?.rolle).toBe("INVESTOR");
    expect(k?.rechte.nurLesen).toBe(true);
    expect(erlaubteRessourcen(k!)).toContain("haeuser");
    const haeuser = await RESSOURCEN.haeuser.abruf(k!, { skip: 0, take: 50 });
    expect(haeuser.daten.map((h) => (h as { id: string }).id)).toEqual([ids.h1]);
    const mv = await RESSOURCEN.mietverhaeltnisse.abruf(k!, { skip: 0, take: 50 });
    expect(JSON.stringify(mv.daten)).not.toContain(GEHEIM);
    await basisDb.apiSchluessel.update({ where: { id: eintrag.id }, data: { widerrufenAm: new Date() } });
    expect(await kontextAusSchluessel(anfrage(s.schluessel))).toBeNull();
  });
});
