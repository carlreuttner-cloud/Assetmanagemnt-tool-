/**
 * Schreibaktionen dürfen nur Datensätze im Datenumfang des Benutzers ändern (Datenfreigaben und
 * -sperren), nicht nur im Bereich, für den er Schreibrecht hat. Vorher prüften ältere Aktionen
 * (Häuser, Einheiten, Verkehrswerte, Kredite, Buchungen, Mietverträge …) nur das Bereichsrecht.
 * Läuft nur mit DATABASE_URL; legt einen eigenen Testmandanten an und räumt ihn ab.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";

const halter = vi.hoisted(() => ({ kontext: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("@/lib/auth/kontext", () => ({
  pruefeZugriff: async () => halter.kontext,
  getKontext: async () => halter.kontext,
}));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Schreibaktionen prüfen die Datenfreigabe", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { pruefeSichtbar, pruefeBezug } = await import("@/lib/auth/datensatz");
  const haeuser = await import("@/app/(app)/haeuser/aktionen");
  const gesellschaften = await import("@/app/(app)/gesellschaften/aktionen");
  const mieter = await import("@/app/(app)/mieter/aktionen");

  const kennung = `sicht-${Date.now()}`;
  const ids = {} as Record<"mandant" | "benutzer" | "mitarbeiter" | "g1" | "g2" | "h1" | "h2" | "e2" | "k2" | "b2" | "mv2" | "mieter2", string>;

  async function kontext(): Promise<Kontext> {
    const { rechte, freigaben, umfang } = await ladeRechte(ids.mandant, ids.mitarbeiter, "MITARBEITER");
    return {
      benutzer: { id: ids.benutzer, name: "Mia Test", email: `${kennung}@test.local` },
      mandant: { id: ids.mandant, name: "Sichttest", waehrung: "EUR", sprache: "de" },
      rolle: "MITARBEITER",
      mitgliedschaftId: ids.mitarbeiter,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich: null,
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId: ids.mandant, benutzerId: ids.benutzer, ausblenden: { mieter: false, dokumenttypen: null } }),
    };
  }
  /** Erwartet den Abbruch „nicht gefunden“ (Next.js-Fehler mit Digest …;404). */
  const nichtGefunden = async (p: Promise<unknown>) => {
    const fehler = await p.then(() => null, (e: unknown) => e);
    expect(String((fehler as { digest?: string } | null)?.digest ?? "")).toContain("404");
  };
  const formular = (werte: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(werte)) fd.set(k, v);
    return fd;
  };

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Sichttest", slug: kennung } });
    ids.mandant = m.id;
    ids.g1 = (await basisDb.gesellschaft.create({ data: { mandantId: m.id, name: "Frei GmbH" } })).id;
    ids.g2 = (await basisDb.gesellschaft.create({ data: { mandantId: m.id, name: "Gesperrt GmbH" } })).id;
    ids.h1 = (await basisDb.haus.create({ data: { mandantId: m.id, gesellschaftId: ids.g1, bezeichnung: "Haus Frei" } })).id;
    ids.h2 = (await basisDb.haus.create({ data: { mandantId: m.id, gesellschaftId: ids.g2, bezeichnung: "Haus Gesperrt" } })).id;
    ids.e2 = (await basisDb.einheit.create({ data: { mandantId: m.id, hausId: ids.h2, bezeichnung: "WE 1", art: "WOHNUNG", flaeche: "70" } })).id;
    ids.k2 = (await basisDb.kredit.create({ data: { mandantId: m.id, gesellschaftId: ids.g2, bezeichnung: "Darlehen Gesperrt", ursprungsbetrag: "100000", zinsArt: "FEST", sollzins: "3" } })).id;
    ids.b2 = (await basisDb.kreditbuchung.create({ data: { mandantId: m.id, kreditId: ids.k2, datum: new Date("2026-01-31"), art: "ZINS", betrag: "250" } })).id;
    ids.mieter2 = (await basisDb.mieter.create({ data: { mandantId: m.id, name: "Mieter Gesperrt" } })).id;
    ids.mv2 = (await basisDb.mietverhaeltnis.create({ data: { mandantId: m.id, einheitId: ids.e2, mieterId: ids.mieter2, beginn: new Date("2024-01-01"), istMiete: "700", sollMiete: "700" } })).id;
    const b = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Mia Test", passwortHash: "x" } });
    ids.benutzer = b.id;
    ids.mitarbeiter = (await basisDb.mitgliedschaft.create({ data: { mandantId: m.id, benutzerId: b.id, rolle: "MITARBEITER" } })).id;
    // Mitarbeiter mit Schreibrecht, aber gesperrter Gesellschaft g2
    await basisDb.datenfreigabe.create({ data: { mandantId: m.id, mitgliedschaftId: ids.mitarbeiter, gesellschaftId: ids.g2, freigabe: false } });
    halter.kontext = await kontext();
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: { startsWith: kennung } } });
  });

  it("Hilfsfunktion: gesperrte Datensätze und Bezüge brechen ab, freie nicht", async () => {
    const k = halter.kontext as Kontext;
    await pruefeSichtbar(k, "haus", ids.h1);
    await pruefeSichtbar(k, "haus", null);
    await nichtGefunden(pruefeSichtbar(k, "haus", ids.h2));
    await nichtGefunden(pruefeSichtbar(k, "einheit", ids.e2));
    await nichtGefunden(pruefeSichtbar(k, "kredit", ids.k2));
    await nichtGefunden(pruefeSichtbar(k, "kreditbuchung", ids.b2));
    await nichtGefunden(pruefeSichtbar(k, "mietverhaeltnis", ids.mv2));
    await nichtGefunden(pruefeSichtbar(k, "mieter", ids.mieter2));
    await nichtGefunden(pruefeBezug(k, { gesellschaftId: ids.g2 }));
    await pruefeBezug(k, { gesellschaftId: ids.g1, hausId: null });
  });

  it("Häuser: Verkehrswert nur für freigegebene Häuser, gesperrtes Haus bleibt unverändert", async () => {
    const fd = () => formular({ stichtag: "2025-12-31", wert: "1.000.000" });
    expect(await haeuser.verkehrswertHinzufuegen(ids.h1, {}, fd())).toEqual({ ok: expect.any(String) });
    await nichtGefunden(haeuser.verkehrswertHinzufuegen(ids.h2, {}, fd()));
    await nichtGefunden(haeuser.einheitLoeschen(ids.e2, ids.h2));
    await nichtGefunden(haeuser.hausSpeichern(ids.h2, {}, formular({ gesellschaftId: ids.g2, bezeichnung: "Umbenannt" })));
    // Haus aus der freien Gesellschaft in die gesperrte verschieben geht auch nicht
    await nichtGefunden(haeuser.hausSpeichern(ids.h1, {}, formular({ gesellschaftId: ids.g2, bezeichnung: "Haus Frei" })));
    expect(await basisDb.verkehrswert.count({ where: { hausId: ids.h2 } })).toBe(0);
    expect(await basisDb.einheit.count({ where: { id: ids.e2 } })).toBe(1);
    expect((await basisDb.haus.findUnique({ where: { id: ids.h2 } }))?.bezeichnung).toBe("Haus Gesperrt");
    expect((await basisDb.haus.findUnique({ where: { id: ids.h1 } }))?.gesellschaftId).toBe(ids.g1);
  });

  it("Kredite und Mietverträge der gesperrten Gesellschaft bleiben unverändert", async () => {
    await nichtGefunden(gesellschaften.buchungLoeschen(ids.b2));
    await nichtGefunden(gesellschaften.saldoHinzufuegen(ids.k2, {}, formular({ stichtag: "2025-12-31", betrag: "90000" })));
    await nichtGefunden(mieter.mietverhaeltnisBeenden(ids.mv2, {}, formular({ ende: "2026-12-31" })));
    await nichtGefunden(mieter.mieterLoeschen(ids.mieter2));
    expect(await basisDb.kreditbuchung.count({ where: { id: ids.b2 } })).toBe(1);
    expect(await basisDb.kreditsaldo.count({ where: { kreditId: ids.k2 } })).toBe(0);
    expect((await basisDb.mietverhaeltnis.findUnique({ where: { id: ids.mv2 } }))?.ende).toBeNull();
    expect(await basisDb.mieter.count({ where: { id: ids.mieter2 } })).toBe(1);
  });
});
