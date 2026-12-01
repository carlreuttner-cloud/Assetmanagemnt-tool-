/**
 * Prüft gegen eine echte Datenbank, dass gesperrte Daten serverseitig nicht durchsickern:
 * ein Investor ohne Hausverwaltungsdetails bekommt in Suche, KI-Grundlage und Dokumenten
 * keine Mieternamen und nur freigegebene Gesellschaften bzw. Dokumenttypen.
 * Läuft nur, wenn DATABASE_URL gesetzt ist; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", async (lade) => ({ ...(await lade<typeof import("next/cache")>()), refresh: vi.fn() }));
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

  it("prüft eingefrorene Häuser und Bewertungen für Liste, Einzelzugriff, Entwurfsaktionen und Portal", async () => {
    const berichtsdaten = await import("@/lib/daten/quartalsbericht");
    const { baueQuartalsbericht, erstellUmfang, quartalsberichtFilter } = berichtsdaten;
    const { ladePortal } = await import("@/lib/daten/portal");
    const auth = await import("@/lib/auth/kontext");
    const aktionen = await import("@/app/(app)/berichte/aktionen");
    const { GET } = await import("@/app/api/quartalsbericht/[id]/route");
    const ma = { ...await kontextFuer(ids.mitarbeiter, "MITARBEITER"), bereich: "berichte" as const };
    const investor = { ...await kontextFuer(ids.investor, "INVESTOR"), bereich: "investorenportal" as const };
    const sichtbar = investor.umfang.basis;
    const eigener = { ...ma, umfang: { ...ma.umfang, bereiche: { berichte: sichtbar } } };
    const ohneWert = { ...ma, umfang: { ...ma.umfang, bereiche: { bewertung: { ...sichtbar, hausIds: [] } } } };
    const inhalt = await baueQuartalsbericht(ma, ids.g1, 2026, 3, { portfolio: "Portfolio" });
    expect(inhalt?.hausIds).toEqual([ids.h1]);
    const anlegen = async (gesellschaftId: string | null, snapshot: object, status: "ENTWURF" | "FREIGEGEBEN" = "ENTWURF") =>
      (await ma.db.quartalsbericht.create({ data: { gesellschaftId, jahr: 2026, quartal: 3, stichtag: new Date("2026-09-30"), erstelltVonId: ids.benutzer, erstelltVonName: "Test", inhalt: snapshot, status } as never })).id;
    const mitWert = { ...inhalt, bewerteteHausIds: [ids.h1] };
    const entwurf = await anlegen(ids.g1, mitWert);
    const frei = await anlegen(ids.g1, mitWert, "FREIGEGEBEN");
    const fremd = await anlegen(ids.g2, { hausIds: [], bewerteteHausIds: [] });
    const portfolio = await anlegen(null, { hausIds: [], bewerteteHausIds: [] });
    const frueheresHaus = await anlegen(ids.g1, { hausIds: [ids.h1, "verkauftes-haus"], bewerteteHausIds: [] });
    const alt = await anlegen(ids.g1, {});
    const leer = await anlegen(ids.g1, { hausIds: [], bewerteteHausIds: [] });
    const liste = async (k: Kontext) => (await k.db.quartalsbericht.findMany({ where: await quartalsberichtFilter(k), select: { id: true } })).map((b) => b.id).sort();
    expect(await liste(eigener)).toEqual([entwurf, frei, leer].sort());
    expect(await liste(investor)).toEqual([frei]);
    expect(await liste(ma)).toEqual([entwurf, frei, fremd, portfolio, frueheresHaus, alt, leer].sort());
    expect(await liste(ohneWert)).toEqual([fremd, frueheresHaus, leer].sort());
    expect((await ladePortal(investor))?.berichte.map((b) => b.id)).toEqual([frei]);
    expect(erstellUmfang(eigener).portfolio).toBe(false);
    expect(erstellUmfang(ma).portfolio).toBe(true);
    expect(await ma.db.gesellschaft.count({ where: erstellUmfang(eigener).gesellschaften })).toBe(1);
    expect(await ma.db.gesellschaft.count({ where: erstellUmfang(ohneWert).gesellschaften })).toBe(0);
    const andererMandant = await basisDb.mandant.create({ data: { name: "Andere", slug: kennung + "-andere" } });
    try {
      const anderer = await basisDb.quartalsbericht.create({ data: { mandantId: andererMandant.id, jahr: 2026, quartal: 3, stichtag: new Date(), erstelltVonId: "x", erstelltVonName: "Test", inhalt: { hausIds: [], bewerteteHausIds: [] } } });
      expect((await quartalsberichtFilter(eigener, anderer.id)).id).toEqual({ in: [] });
    } finally {
      await basisDb.mandant.delete({ where: { id: andererMandant.id } });
    }

    const zugriff = vi.spyOn(auth, "pruefeZugriff").mockResolvedValue(eigener);
    const anmeldung = vi.spyOn(auth, "getKontext").mockResolvedValue(eigener);
    const fd = new FormData();
    fd.set("grund", "Veraltet");
    fd.set("kommentar", "Geprüft");
    try {
      for (const id of [fremd, frueheresHaus, alt, portfolio]) {
        expect(await eigener.db.quartalsbericht.findFirst({ where: await quartalsberichtFilter(eigener, id) })).toBeNull();
        expect((await aktionen.kommentarSpeichern(id, {}, fd)).fehler).toBeTruthy();
        expect((await aktionen.berichtFreigeben(id)).fehler).toBeTruthy();
        expect((await aktionen.berichtVerwerfen(id, {}, fd)).fehler).toBeTruthy();
        expect(await ma.db.quartalsbericht.findFirst({ where: { id } })).toMatchObject({ status: "ENTWURF", kommentar: null });
      }
      fd.set("quartal", "2026-3");
      for (const umfang of [ids.g2, "portfolio"]) {
        fd.set("umfang", umfang);
        expect((await aktionen.berichtErstellen({}, fd)).fehler).toBeTruthy();
      }
      const pdf = (id: string, suche = "") => GET(new Request("http://localhost/api/quartalsbericht/" + id + suche), { params: Promise.resolve({ id }) });
      expect((await pdf(fremd)).status).toBe(404);
      expect((await pdf(entwurf, "?portal=1")).status).toBe(404);
      expect((await pdf(entwurf, "?portal=1&als=" + ids.investor)).status).toBe(404);
      expect((await pdf(frei, "?portal=1&als=" + ids.investor)).status).toBe(200);
      expect((await pdf(entwurf)).headers.get("content-type")).toBe("application/pdf");
      expect((await aktionen.kommentarSpeichern(entwurf, {}, fd)).ok).toBeTruthy();
      expect((await aktionen.berichtFreigeben(entwurf)).fehler).toBeTruthy(); // Vier Augen
      // Eine zweite Verbindung gibt nach dem Lesen, unmittelbar vor dem Schreibfilter frei.
      const zwischenzeitlich = vi.spyOn(berichtsdaten, "quartalsberichtFilter")
        .mockImplementationOnce(quartalsberichtFilter)
        .mockImplementationOnce(async (k, id) => {
          await basisDb.quartalsbericht.update({ where: { id: entwurf }, data: { status: "FREIGEGEBEN" } });
          return quartalsberichtFilter(k, id);
        });
      try {
        fd.set("kommentar", "Spät");
        expect((await aktionen.kommentarSpeichern(entwurf, {}, fd)).fehler).toBeTruthy();
      } finally {
        zwischenzeitlich.mockRestore();
      }
      expect((await aktionen.berichtVerwerfen(entwurf, {}, fd)).fehler).toBeTruthy();
      expect((await ma.db.quartalsbericht.findFirst({ where: { id: entwurf } }))?.kommentar).toBe("Geprüft");
    } finally {
      zugriff.mockRestore();
      anmeldung.mockRestore();
    }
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
