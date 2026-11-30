/**
 * Notizen gegen eine echte Datenbank: Interne Notizen bekommen Investoren und Hausverwaltungen nie,
 * weder über die Notiz-Abfragen noch als mitgeladene Relation, noch im Fristen-Kalender. Für Gruppen
 * freigegebene Notizen sehen nur deren Mitglieder und nur im eigenen Daten-Umfang.
 * Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import type { Bereich } from "@/lib/auth/rechte";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Notizen: intern bleibt intern", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { ausblendenAus, ausschnittAus, mandantDb, notizLeserAus } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { ladeNotizen, ladeNotizFristen, ladeNotizAuswahl } = await import("@/lib/daten/notizen");

  const kennung = `notizen-${Date.now()}`;
  type Rolle = "ADMIN" | "INVESTOR" | "HAUSVERWALTUNG";
  const ids = {} as Record<"mandant" | "g1" | "g2" | "h1" | "h2" | "dok" | "grInvestor" | "grHv", string>;
  const wer = {} as Record<Rolle, { benutzer: string; mitglied: string }>;
  const tag = (d: string) => new Date(`${d}T00:00:00Z`);

  async function kontextFuer(rolle: Rolle, bereich: Bereich | null = "uebersicht"): Promise<Kontext> {
    const { rechte, freigaben, umfang, gruppen } = await ladeRechte(ids.mandant, wer[rolle].mitglied, rolle);
    return {
      benutzer: { id: wer[rolle].benutzer, name: `${rolle} Test`, email: `${kennung}-${rolle}@test.local` },
      mandant: { id: ids.mandant, name: "Notiztest", waehrung: "EUR", sprache: "de" },
      rolle,
      mitgliedschaftId: wer[rolle].mitglied,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich,
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId: ids.mandant, benutzerId: wer[rolle].benutzer, ausblenden: ausblendenAus(rechte), ausschnitt: ausschnittAus(umfang), notizen: notizLeserAus(rolle, gruppen) }),
    };
  }
  const texteVon = (liste: Array<{ text: string }>) => liste.map((n) => n.text).sort();

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Notiztest", slug: kennung } });
    const mandantId = (ids.mandant = m.id);
    ids.g1 = (await basisDb.gesellschaft.create({ data: { mandantId, name: "Eins GmbH" } })).id;
    ids.g2 = (await basisDb.gesellschaft.create({ data: { mandantId, name: "Zwei GmbH" } })).id;
    ids.h1 = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g1, bezeichnung: "Erstweg 1" } })).id;
    ids.h2 = (await basisDb.haus.create({ data: { mandantId, gesellschaftId: ids.g2, bezeichnung: "Zweitweg 2" } })).id;
    ids.dok = (await basisDb.dokument.create({ data: { mandantId, titel: "Kaufvertrag Erstweg", speicherPfad: `${kennung}/kv`, dateiname: "kv.pdf", mimeType: "application/pdf", groesseBytes: 1, hausId: ids.h1, gesellschaftId: ids.g1, bestaetigt: true } })).id;

    const alles = { uebersicht: "lesen", gesellschaften: "lesen", haeuser: "lesen", mieter: "lesen", dokumente: "lesen", suche: "lesen" };
    const gruppe = (name: string, alleDaten: boolean) => basisDb.benutzergruppe.create({ data: { mandantId, name, alleDaten, bereiche: alles, reiterAus: [], hausverwaltungsdetails: true } });
    ids.grInvestor = (await gruppe("Investoren", false)).id;
    ids.grHv = (await gruppe("Hausverwaltungen", true)).id;
    // Der Investor sieht nur Gesellschaft 1.
    await basisDb.datenfreigabe.create({ data: { mandantId, gruppeId: ids.grInvestor, gesellschaftId: ids.g1 } });

    for (const [rolle, gruppeId] of [["ADMIN", null], ["INVESTOR", ids.grInvestor], ["HAUSVERWALTUNG", ids.grHv]] as const) {
      const b = await basisDb.benutzer.create({ data: { email: `${kennung}-${rolle}@test.local`, name: `${rolle} Test`, passwortHash: "x" } });
      const mg = await basisDb.mitgliedschaft.create({ data: { mandantId, benutzerId: b.id, rolle } });
      wer[rolle] = { benutzer: b.id, mitglied: mg.id };
      if (gruppeId) await basisDb.gruppenmitglied.create({ data: { mandantId, gruppeId, mitgliedschaftId: mg.id } });
    }

    const notiz = async (text: string, bezug: object, gruppeId?: string, extra: object = {}) => {
      const n = await basisDb.notiz.create({ data: { mandantId, text, erstelltVonName: "ADMIN Test", erstelltVonId: wer.ADMIN.benutzer, sichtbarkeit: gruppeId ? "GRUPPEN" : "INTERN", ...bezug, ...extra } });
      if (gruppeId) await basisDb.notizGruppe.create({ data: { mandantId, notizId: n.id, gruppeId } });
    };
    await notiz("INTERN Haus 1", { hausId: ids.h1, gesellschaftId: ids.g1 }, undefined, { faelligAm: tag("2026-12-31"), zahl: "ltv" });
    await notiz("INTERN Gesellschaft 1", { gesellschaftId: ids.g1 });
    await notiz("INTERN Dokument", { dokumentId: ids.dok, hausId: ids.h1, gesellschaftId: ids.g1 });
    await notiz("INVESTOREN Gesellschaft 1", { gesellschaftId: ids.g1 }, ids.grInvestor, { faelligAm: tag("2027-01-15") });
    await notiz("INVESTOREN Gesellschaft 2", { gesellschaftId: ids.g2 }, ids.grInvestor);
    await notiz("HV Haus 2", { hausId: ids.h2, gesellschaftId: ids.g2 }, ids.grHv);
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: { startsWith: kennung } } });
  });

  it("Admin sieht alle Notizen", async () => {
    const k = await kontextFuer("ADMIN");
    expect(await ladeNotizen(k)).toHaveLength(6);
    expect(await ladeNotizAuswahl(k)).not.toBeNull();
  });

  it("Investor sieht nur für seine Gruppe freigegebene Notizen im eigenen Umfang, nie interne", async () => {
    const k = await kontextFuer("INVESTOR");
    expect(texteVon(await ladeNotizen(k))).toEqual(["INVESTOREN Gesellschaft 1"]);
    // direkt über die Datenbank des Kontexts: keine interne Notiz, auch nicht die der anderen Gruppe
    const roh = await k.db.notiz.findMany({ select: { text: true } });
    expect(roh.some((n) => n.text.startsWith("INTERN") || n.text.startsWith("HV"))).toBe(false);
    expect(await k.db.notiz.count({ where: { sichtbarkeit: "INTERN" } })).toBe(0);
    expect(await ladeNotizAuswahl(k)).toBeNull();
  });

  it("Hausverwaltung sieht nur ihre freigegebene Notiz", async () => {
    const k = await kontextFuer("HAUSVERWALTUNG");
    expect(texteVon(await ladeNotizen(k))).toEqual(["HV Haus 2"]);
    expect(await k.db.notiz.findFirst({ where: { text: "INTERN Haus 1" } })).toBeNull();
  });

  it("mitgeladene Notizen an Haus, Gesellschaft und Dokument sind ebenfalls gefiltert", async () => {
    const k = await kontextFuer("INVESTOR", "haeuser");
    const haus = await k.db.haus.findFirst({ where: { id: ids.h1 }, select: { notizen: { select: { text: true } }, gesellschaft: { select: { notizen: { select: { text: true } } } } } });
    expect(haus?.notizen).toEqual([]);
    expect(texteVon(haus?.gesellschaft.notizen ?? [])).toEqual(["INVESTOREN Gesellschaft 1"]);
    const dok = await k.db.dokument.findFirst({ where: { id: ids.dok }, select: { notizen: { select: { id: true } } } });
    expect(dok?.notizen ?? []).toEqual([]);
    const admin = await kontextFuer("ADMIN", "haeuser");
    const hausAdmin = await admin.db.haus.findFirst({ where: { id: ids.h1 }, select: { notizen: { select: { text: true } } } });
    expect(hausAdmin?.notizen.length).toBe(2);
  });

  it("Fristen: interne Fälligkeit nur für Interne", async () => {
    expect(texteVon(await ladeNotizFristen(await kontextFuer("ADMIN")))).toEqual(["INTERN Haus 1", "INVESTOREN Gesellschaft 1"]);
    expect(texteVon(await ladeNotizFristen(await kontextFuer("INVESTOR")))).toEqual(["INVESTOREN Gesellschaft 1"]);
    expect(await ladeNotizFristen(await kontextFuer("HAUSVERWALTUNG"))).toEqual([]);
  });

  it("Filter: Objekt, Zahl und Suche", async () => {
    const k = await kontextFuer("ADMIN");
    expect(texteVon(await ladeNotizen(k, { bezug: { art: "haus", id: ids.h1 } }))).toEqual(["INTERN Haus 1"]);
    expect(texteVon(await ladeNotizen(k, { bezug: { art: "gesellschaft", id: ids.g1 } }))).toEqual(["INTERN Gesellschaft 1", "INVESTOREN Gesellschaft 1"]);
    expect(texteVon(await ladeNotizen(k, { gesellschaftId: ids.g1 }))).toHaveLength(4);
    expect(texteVon(await ladeNotizen(k, { zahl: "ltv" }))).toEqual(["INTERN Haus 1"]);
    expect(texteVon(await ladeNotizen(k, { suche: "dokument" }))).toEqual(["INTERN Dokument"]);
    expect(texteVon(await ladeNotizen(k, { art: "dokument" }))).toEqual(["INTERN Dokument"]);
  });
});
