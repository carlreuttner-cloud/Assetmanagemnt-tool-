/**
 * Automatische Prüfungen des Sicherheitsnachweises (docs/sicherheit/sicherheitsnachweis.md):
 *  A. Aufbau: jede Seite, Server-Aktion und API-Route prüft den Zugriff; jedes Datenmodell ist
 *     mandantengebunden; der ungefilterte Datenbankzugriff wird nur an benannten Stellen verwendet.
 *  B. Gesperrte Rolle: was eine Rolle nicht darf, ist in der Rechtematrix gesperrt.
 *  C. Fremder Mandant (gegen eine echte Datenbank): Suche, Lese-API (Datenexport), KI-Grundlagen
 *     und alle Datenmodelle liefern nichts aus einem anderen Mandanten.
 * Teil C läuft nur mit DATABASE_URL; er legt eigene Testmandanten an und räumt sie wieder ab.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import { BEREICHE, darf, rollenRechte } from "@/lib/auth/rechte";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const WURZEL = join(__dirname, "..");
function dateien(ordner: string, passt: (name: string) => boolean): string[] {
  const aus: string[] = [];
  for (const name of readdirSync(ordner)) {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) aus.push(...dateien(pfad, passt));
    else if (passt(name)) aus.push(pfad);
  }
  return aus;
}
const rel = (pfad: string) => relative(WURZEL, pfad).replaceAll("\\", "/");
const lies = (pfad: string) => readFileSync(pfad, "utf8");

describe("A. Aufbau: Zugriffsprüfung an jedem Eingang", () => {
  it("jede Seite der App beginnt mit pruefeZugriff", () => {
    const ohne = dateien(join(WURZEL, "src/app/(app)"), (n) => n === "page.tsx").filter((p) => !lies(p).includes("pruefeZugriff(")).map(rel);
    expect(ohne).toEqual([]);
  });

  it("Seiten außerhalb der App sind nur die bekannten öffentlichen", () => {
    const aussen = dateien(join(WURZEL, "src/app"), (n) => n === "page.tsx").map(rel).filter((p) => !p.startsWith("src/app/(app)/")).sort();
    expect(aussen).toEqual([
      "src/app/(fenster)/einspielen-fenster/page.tsx", // Seitenfenster „Daten einspielen“: angemeldet, mit pruefeZugriff (siehe unten)
      "src/app/hochladen/[schluessel]/page.tsx", // Upload-Link: geheimer Schlüssel, Ablaufdatum
      "src/app/kein-mandant/page.tsx",
      "src/app/kein-zugriff/page.tsx",
      "src/app/login/page.tsx",
      "src/app/transaktion/[schluessel]/page.tsx", // Transaktionsraum: geheimer Schlüssel, Ablaufdatum
    ]);
  });

  it("das Seitenfenster „Daten einspielen“ prüft den Zugriff wie eine Seite der App", () => {
    expect(lies(join(WURZEL, "src/app/(fenster)/einspielen-fenster/page.tsx"))).toContain('pruefeZugriff("einspielen"');
  });

  it("jede Server-Aktion prüft den Zugriff", () => {
    // Ausnahmen mit eigener Prüfung: Anmeldung selbst sowie Zugänge über einen geheimen Schlüssel.
    const ausnahmen: Record<string, string> = {
      "src/app/aktionen.ts": "signIn",
      "src/app/hochladen/[schluessel]/aktionen.ts": "findeUploadLink(",
      "src/app/transaktion/[schluessel]/aktionen.ts": "findeRaum(",
    };
    const fehlend: string[] = [];
    for (const pfad of dateien(join(WURZEL, "src/app"), (n) => n.endsWith(".ts") || n.endsWith(".tsx"))) {
      const text = lies(pfad);
      if (!/^\s*["']use server["']/m.test(text)) continue;
      const erwartet = ausnahmen[rel(pfad)] ?? "pruefeZugriff(";
      if (!text.includes(erwartet)) fehlend.push(rel(pfad));
    }
    expect(fehlend).toEqual([]);
  });

  it("jede API-Route prüft den Zugriff oder ist bewusst offen", () => {
    const ausnahmen: Record<string, string | null> = {
      "src/app/api/auth/[...nextauth]/route.ts": null, // Anmeldung (Auth.js)
      "src/app/api/gesund/route.ts": null, // Zustandsprüfung ohne Daten
      "src/app/api/sitzung-beenden/route.ts": null, // löscht nur die eigene Sitzung
      "src/app/api/branding/logo/route.ts": "getKontext(", // Logo des eigenen Mandanten, Anmeldung nötig
      "src/app/api/eingang/mail/route.ts": "timingSafeEqual(", // Webhook mit Schlüssel
      "src/app/api/eingang/mail/mime/route.ts": 'export { POST } from "../route";', // dieselbe geprüfte Annahme unter einer Adresse, die auf „mime“ endet (verlangt der Mail-Dienst)
      "src/app/api/transaktion/[schluessel]/[dokumentId]/route.ts": "findeRaum(", // geheimer Schlüssel
      "src/app/api/v1/route.ts": "kontextAusSchluessel(", // API-Schlüssel
      "src/app/api/v1/[ressource]/route.ts": "kontextAusSchluessel(",
    };
    const fehlend: string[] = [];
    const offen: string[] = [];
    for (const pfad of dateien(join(WURZEL, "src/app/api"), (n) => n === "route.ts")) {
      const r = rel(pfad);
      const erwartet = r in ausnahmen ? ausnahmen[r] : "pruefeZugriff(";
      if (erwartet === null) offen.push(r);
      else if (!lies(pfad).includes(erwartet)) fehlend.push(r);
    }
    expect(fehlend).toEqual([]);
    expect(offen.sort()).toEqual(["src/app/api/auth/[...nextauth]/route.ts", "src/app/api/gesund/route.ts", "src/app/api/sitzung-beenden/route.ts"]);
  });

  it("der ungefilterte Datenbankzugriff (basisDb) kommt in Seiten und Routen nur an benannten Stellen vor", () => {
    const mit = dateien(join(WURZEL, "src/app"), (n) => n.endsWith(".ts") || n.endsWith(".tsx")).filter((p) => /\bbasisDb\b/.test(lies(p))).map(rel).sort();
    expect(mit).toEqual([
      "src/app/(app)/rechte/anmeldeprotokoll/page.tsx", // Anmeldeversuche, gefiltert auf eigene Benutzer
      "src/app/api/gesund/route.ts", // SELECT 1
      "src/app/login/page.tsx", // Anmeldeseite vor der Anmeldung (SSO-Anbieter, Branding)
    ]);
  });

  it("jedes Datenmodell ist mandantengebunden, außer Mandant, Benutzer und Anmeldeversuch", () => {
    const schema = lies(join(WURZEL, "prisma/schema.prisma"));
    const ohne = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter((m) => !/^\s+mandantId\s+String\b/m.test(m[2])).map((m) => m[1]);
    expect(ohne.sort()).toEqual(["Anmeldeversuch", "Benutzer", "Mandant"]);
  });

  it("es liegen keine Umgebungsdateien mit Geheimnissen im Repository", () => {
    const env = dateien(WURZEL, (n) => n.startsWith(".env")).map(rel).filter((p) => !p.startsWith("node_modules/") && !p.startsWith(".next/"));
    const erlaubt = new Set([".env.example", "deploy/.env.produktion.example", ".env"]); // .env ist lokal und steht in .gitignore
    expect(env.filter((p) => !erlaubt.has(p))).toEqual([]);
    for (const p of [".env.example", "deploy/.env.produktion.example"]) expect(lies(join(WURZEL, p))).not.toMatch(/sk-ant-[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY/);
    expect(lies(join(WURZEL, ".gitignore"))).toMatch(/^\.env\*$/m);
  });
});

describe("B. Gesperrte Rolle", () => {
  it("Hausverwaltung erreicht nur den Import: keine Suche, keine KI, keine Berichte, keine Verwaltung", () => {
    const r = rollenRechte("HAUSVERWALTUNG");
    expect(BEREICHE.filter((b) => darf(r, b))).toEqual(["import"]);
    expect(darf(r, "import", "schreiben")).toBe(true);
  });

  it("Investor darf nichts schreiben und keine Benutzer verwalten", () => {
    const r = rollenRechte("INVESTOR");
    expect(BEREICHE.filter((b) => darf(r, b, "schreiben"))).toEqual([]);
    expect(darf(r, "benutzerverwaltung")).toBe(false);
  });

  it("Mitarbeiter darf keine Benutzer verwalten, Admin schon", () => {
    expect(darf(rollenRechte("MITARBEITER"), "benutzerverwaltung")).toBe(false);
    expect(darf(rollenRechte("ADMIN"), "benutzerverwaltung", "schreiben")).toBe(true);
  });
});

const mitDb = !!process.env.DATABASE_URL;
const FREMD = "Zettelwirtschaft";

describe.skipIf(!mitDb)("C. Fremder Mandant: nichts dringt über die Mandantengrenze", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");
  const { ladeRechte } = await import("@/lib/auth/lade-rechte");
  const { suche } = await import("@/lib/daten/suche");
  const { suchbegriff } = await import("@/lib/suche");
  const { ladeFrageGrundlage } = await import("@/lib/daten/ki-fragen");
  const { ladeDatenpaket } = await import("@/lib/daten/ki");
  const { RESSOURCEN, erlaubteRessourcen } = await import("@/lib/api/v1");
  const { texte } = await import("@/i18n");

  const kennung = `nachweis-${Date.now()}`;
  const a = {} as Record<"mandant" | "g" | "h" | "benutzer" | "mitglied", string>;
  const b = {} as Record<"mandant" | "g" | "h" | "kredit" | "dokument" | "mieter", string>;
  let k: Kontext;

  beforeAll(async () => {
    const mA = await basisDb.mandant.create({ data: { name: "Nachweis A", slug: `${kennung}-a` } });
    const mB = await basisDb.mandant.create({ data: { name: "Nachweis B", slug: `${kennung}-b` } });
    a.mandant = mA.id;
    b.mandant = mB.id;
    a.g = (await basisDb.gesellschaft.create({ data: { mandantId: mA.id, name: "Eigene GmbH" } })).id;
    a.h = (await basisDb.haus.create({ data: { mandantId: mA.id, gesellschaftId: a.g, bezeichnung: "Eigenes Haus" } })).id;
    b.g = (await basisDb.gesellschaft.create({ data: { mandantId: mB.id, name: `${FREMD} GmbH` } })).id;
    b.h = (await basisDb.haus.create({ data: { mandantId: mB.id, gesellschaftId: b.g, bezeichnung: `${FREMD} Haus`, ort: `${FREMD}stadt` } })).id;
    const e = await basisDb.einheit.create({ data: { mandantId: mB.id, hausId: b.h, bezeichnung: `${FREMD} WE`, art: "WOHNUNG", flaeche: "50" } });
    b.mieter = (await basisDb.mieter.create({ data: { mandantId: mB.id, name: `${FREMD} Mieterin`, email: "fremd@test.local" } })).id;
    await basisDb.mietverhaeltnis.create({ data: { mandantId: mB.id, einheitId: e.id, mieterId: b.mieter, beginn: new Date("2024-01-01"), istMiete: "700", sollMiete: "700" } });
    b.kredit = (await basisDb.kredit.create({ data: { mandantId: mB.id, gesellschaftId: b.g, bezeichnung: `${FREMD} Darlehen`, ursprungsbetrag: "1000000", zinsArt: "FEST", kreditart: "BANK" } as never })).id;
    b.dokument = (await basisDb.dokument.create({ data: { mandantId: mB.id, titel: `${FREMD} Vertrag`, kategorie: "Darlehensvertrag", speicherPfad: `${kennung}/x`, dateiname: "x.pdf", mimeType: "application/pdf", groesseBytes: 1, gesellschaftId: b.g } })).id;

    const benutzer = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Ada Admin", passwortHash: "x" } });
    a.benutzer = benutzer.id;
    a.mitglied = (await basisDb.mitgliedschaft.create({ data: { mandantId: mA.id, benutzerId: benutzer.id, rolle: "ADMIN" } })).id;
    const { rechte, freigaben, umfang } = await ladeRechte(a.mandant, a.mitglied, "ADMIN");
    k = {
      benutzer: { id: a.benutzer, name: "Ada Admin", email: `${kennung}@test.local` },
      mandant: { id: a.mandant, name: "Nachweis A", waehrung: "EUR", sprache: "de" },
      rolle: "ADMIN",
      mitgliedschaftId: a.mitglied,
      rechte,
      umfang: { freigaben, ...umfang },
      bereich: null,
      ansichtAls: null,
      mandanten: [],
      db: mandantDb({ mandantId: a.mandant, benutzerId: a.benutzer }),
    };
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: { startsWith: kennung } } });
    await basisDb.benutzer.deleteMany({ where: { email: { startsWith: kennung } } });
  });

  it("Suche: selbst ein Administrator findet nichts aus dem anderen Mandanten", async () => {
    const t = texte("de");
    expect(JSON.stringify(await suche(k, suchbegriff(FREMD)!, t))).not.toContain(FREMD);
    expect(JSON.stringify(await suche(k, suchbegriff("Eigene")!, t))).toContain("Eigene GmbH");
  });

  it("KI: Grundlagen enthalten nichts Fremdes, fremde Gesellschaft ergibt kein Datenpaket", async () => {
    const grundlage = JSON.stringify(await ladeFrageGrundlage(k));
    expect(grundlage).not.toContain(FREMD);
    expect(grundlage).not.toContain("fremd@test.local");
    expect(await ladeDatenpaket(k, b.g)).toBeNull();
    expect(JSON.stringify(await ladeDatenpaket(k, a.g))).not.toContain(FREMD);
  });

  it("Datenexport über die Lese-API: jede Ressource liefert nur eigene Daten", async () => {
    const namen = erlaubteRessourcen(k);
    expect(namen.length).toBeGreaterThan(3);
    for (const name of namen) {
      const antwort = JSON.stringify(await RESSOURCEN[name].abruf(k, { skip: 0, take: 500 }));
      expect([name, antwort.includes(FREMD), antwort.includes(b.g), antwort.includes(b.h)]).toEqual([name, false, false, false]);
    }
  });

  it("alle Datenmodelle: Lesen, Zählen, Ändern und Löschen bleiben im eigenen Mandanten", async () => {
    const schema = lies(join(WURZEL, "prisma/schema.prisma"));
    const modelle = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter((m) => /^\s+mandantId\s+String\b/m.test(m[2])).map((m) => m[1]);
    expect(modelle.length).toBeGreaterThan(60);
    type D = { findMany(a?: unknown): Promise<Array<{ mandantId?: string }>>; count(a?: unknown): Promise<number> };
    for (const modell of modelle) {
      const name = modell.charAt(0).toLowerCase() + modell.slice(1);
      const eigen = (k.db as unknown as Record<string, D>)[name];
      const roh = (basisDb as unknown as Record<string, D>)[name];
      const zeilen = await eigen.findMany({ take: 200 });
      expect([modell, zeilen.filter((z) => z.mandantId !== a.mandant).length]).toEqual([modell, 0]);
      expect([modell, await eigen.count()]).toEqual([modell, await roh.count({ where: { mandantId: a.mandant } })]);
    }
    // gezielt über die Kennung des fremden Datensatzes
    expect(await k.db.gesellschaft.findUnique({ where: { id: b.g } })).toBeNull();
    expect(await k.db.haus.findFirst({ where: { id: b.h } })).toBeNull();
    expect(await k.db.kredit.findFirst({ where: { id: b.kredit } })).toBeNull();
    expect(await k.db.mieter.findFirst({ where: { id: b.mieter } })).toBeNull();
    expect(await k.db.dokument.findFirst({ where: { id: b.dokument } })).toBeNull();
    await expect(k.db.haus.update({ where: { id: b.h }, data: { bezeichnung: "übernommen" } })).rejects.toThrow();
    expect((await k.db.kredit.updateMany({ where: { id: b.kredit }, data: { bezeichnung: "übernommen" } })).count).toBe(0);
    expect((await k.db.mieter.deleteMany({ where: { id: b.mieter } })).count).toBe(0);
    // eigener Datensatz darf nicht auf einen fremden zeigen
    await expect(k.db.haus.create({ data: { gesellschaftId: b.g, bezeichnung: "Fremdbezug" } as never })).rejects.toThrow();
    expect((await basisDb.haus.findUnique({ where: { id: b.h } }))?.bezeichnung).toBe(`${FREMD} Haus`);
  });
});
