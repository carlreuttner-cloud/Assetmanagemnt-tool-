/**
 * Fundament des Datenimports gegen eine echte Datenbank: „alles oder nichts“, Original als Dokument,
 * Verknüpfung des Änderungsprotokolls, Rückgängig (exakt der Stand davor, Konflikte) und Dublettenprüfung.
 * Läuft nur, wenn DATABASE_URL gesetzt ist; legt einen eigenen Testmandanten an und räumt ihn wieder ab.
 */
import { readdir, rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IsoDatum } from "@/lib/datum";

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Import-Fundament (Datenbank)", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");
  const { texte } = await import("@/i18n");
  const { pfadAufDisk } = await import("@/lib/dateispeicher");
  const { ladeMieterBestand } = await import("@/lib/daten/import");
  const { holeVorschau, legeVorschauAb } = await import("@/lib/daten/import-datei");
  const { frueherEingespielt, fuehreImportDurch } = await import("@/lib/daten/importvorgang");
  const { uebernehmeMieterliste } = await import("@/lib/daten/mieterliste-import");
  const { macheImportRueckgaengig, planeImportRueckgaengig } = await import("@/lib/daten/rueckgaengig");
  const { ladeWertquellen } = await import("@/lib/daten/bearbeiten");
  const { leseMieterliste, planeMieterImport } = await import("@/lib/import/mieterliste");

  const t = texte("de");
  const kennung = `test-import-${Date.now()}`;
  let mandantId: string;
  let benutzerId: string;
  let hausId: string;
  let db: ReturnType<typeof mandantDb>;
  type K = Parameters<typeof uebernehmeMieterliste>[0];
  let k: K;
  /** Kontext, wie ihn „Rückgängig“ braucht */
  const kontext = () => ({ db, mandant: { id: mandantId, sprache: "de" }, benutzer: { id: benutzerId, name: "Test" } }) as never;

  beforeAll(async () => {
    const m = await basisDb.mandant.create({ data: { name: "Test Import", slug: kennung } });
    const b = await basisDb.benutzer.create({ data: { email: `${kennung}@test.local`, name: "Test", passwortHash: "x" } });
    mandantId = m.id;
    benutzerId = b.id;
    db = mandantDb({ mandantId, benutzerId });
    const g = await db.gesellschaft.create({ data: { name: "Test GmbH" } as never });
    const h = await db.haus.create({ data: { gesellschaftId: g.id, bezeichnung: "Testhaus" } as never });
    hausId = h.id;
    k = { db, mandant: { id: mandantId, sprache: "de" }, benutzer: { id: benutzerId }, benutzerName: "Test" };
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    await basisDb.benutzer.deleteMany({ where: { email: `${kennung}@test.local` } });
    await rm(pfadAufDisk(mandantId), { recursive: true, force: true });
  });

  const csv = (zeilen: string[]) => ["Einheit;Art;Fläche (m²);Mieter;Beginn;Soll-Miete (€/Monat);Ist-Miete (€/Monat);Rückstand (€)", ...zeilen].join("\n");
  const liste40 = (miete = 500) => csv(Array.from({ length: 40 }, (_, i) => `WE ${String(i + 1).padStart(2, "0")};Wohnung;50,00;Mieter ${i + 1};01.01.2024;${miete + i},00;${miete + i},00;`));

  async function vorbereiten(text: string, stand: IsoDatum, dateiname = "mieterliste.csv") {
    const datei = await legeVorschauAb(db, mandantId, new File([text], dateiname), t);
    const liste = leseMieterliste(text);
    const plan = planeMieterImport(await ladeMieterBestand(db, hausId), liste, { stand, darfEinheitenPflegen: true });
    return { haus: { id: hausId, bezeichnung: "Testhaus" }, stand, liste, plan, datei, blatt: null };
  }

  /** Alle fachlichen Daten des Hauses, ohne technische Zeitstempel (zum Vergleich vor/nach). */
  async function abbild() {
    const ohne = <T extends Record<string, unknown>>(liste: T[]) => liste.map((zeile) => JSON.parse(JSON.stringify({ ...zeile, geaendertAm: null })) as unknown);
    const sortiert = { orderBy: { id: "asc" as const } };
    return {
      einheiten: ohne(await basisDb.einheit.findMany({ where: { mandantId }, ...sortiert })),
      mieter: ohne(await basisDb.mieter.findMany({ where: { mandantId }, ...sortiert })),
      mietverhaeltnisse: ohne(await basisDb.mietverhaeltnis.findMany({ where: { mandantId }, ...sortiert })),
      staende: ohne(await basisDb.mieterstand.findMany({ where: { mandantId }, ...sortiert })),
      standZeilen: await basisDb.mieterstandZeile.count({ where: { mandantId } }),
    };
  }
  const importDateien = async () => readdir(pfadAufDisk(`${mandantId}/import`)).catch(() => []);

  it("bricht bei einem Fehler in Zeile 37 von 40 ganz ab: nichts gespeichert, die Vorschau bleibt", async () => {
    const e = await vorbereiten(liste40(), "2026-01-31");
    expect(e.plan.zeilen).toHaveLength(40);
    // Fehler erst beim Speichern der 37. Zeile (z. B. ungültiger Wert, den die Datenbank ablehnt)
    e.plan.zeilen[36].anlegen!.sollMiete = "kaputt";
    const vorher = await abbild();
    await expect(uebernehmeMieterliste(k, t, e)).rejects.toThrow();

    expect(await abbild()).toEqual(vorher);
    expect(vorher.einheiten).toHaveLength(0);
    expect(await basisDb.importvorgang.count({ where: { mandantId } })).toBe(0);
    expect(await basisDb.dokument.count({ where: { mandantId } })).toBe(0);
    // auch kein Protokoll der 36 schon geschriebenen Zeilen
    expect(await basisDb.aenderungsprotokoll.count({ where: { mandantId, tabelle: { in: ["Einheit", "Mieter", "Mietverhaeltnis", "Importvorgang"] } } })).toBe(0);
    // die schon gespeicherte Originaldatei ist wieder weg, die Vorschau-Ablage noch da
    expect(await importDateien()).toEqual([]);
    const wieder = await holeVorschau(db, mandantId, e.datei.ablage, e.datei.dateiname, t);
    expect(wieder.pruefsumme).toBe(e.datei.pruefsumme);
  });

  let ersterImport: string;
  it("übernimmt die Liste als einen Vorgang: Original als Dokument, Protokoll mit Zeile, Stand", async () => {
    const e = await vorbereiten(liste40(), "2026-01-31");
    const v = await uebernehmeMieterliste(k, t, e);
    ersterImport = v.vorgangId;
    expect(v.zahlen.neu).toBe(40);
    expect(v.zusammenfassung).toBe("40 neu");

    const vorgang = await basisDb.importvorgang.findUniqueOrThrow({ where: { id: v.vorgangId }, include: { dokument: true } });
    expect(vorgang).toMatchObject({ art: "MIETERLISTE", quelle: "HOCHLADEN", status: "UEBERNOMMEN", hausId, automatisch: false, zusammenfassung: "40 neu" });
    expect(vorgang.dokument).toMatchObject({ pruefsumme: e.datei.pruefsumme, kategorie: "Importdatei", hausId, mimeType: "text/csv" });
    expect(await importDateien()).toHaveLength(1);

    const protokoll = await basisDb.aenderungsprotokoll.findMany({ where: { importvorgangId: v.vorgangId }, orderBy: { importReihenfolge: "asc" } });
    // 40 Einheiten + 40 Mieter + 40 Mietverhältnisse + Stand (das Dokument der Originaldatei und der Vorgang selbst zählen nicht als Änderung der Zeile)
    expect(protokoll.filter((p) => p.tabelle === "Einheit")).toHaveLength(40);
    expect(protokoll.filter((p) => p.tabelle === "Mietverhaeltnis")).toHaveLength(40);
    expect(protokoll.find((p) => p.tabelle === "Einheit")?.fundstelle).toBe("Zeile 2");
    expect(protokoll.filter((p) => p.tabelle === "Mietverhaeltnis").at(-1)?.fundstelle).toBe("Zeile 41");
    expect(protokoll.map((p) => p.importReihenfolge)).toEqual([...protokoll.map((p) => p.importReihenfolge)].sort((a, b) => a! - b!));

    // Leere Rückstandszelle: im Stand unbekannt (null), nicht 0
    const zeile = await basisDb.mieterstandZeile.findFirstOrThrow({ where: { mandantId, einheit: "WE 01" } });
    expect(zeile.rueckstand).toBeNull();
  });

  it("zeigt die Herkunft eines importierten Werts (Datei, Zeile, Vorgang) für das ⓘ", async () => {
    const einheit = await basisDb.einheit.findFirstOrThrow({ where: { mandantId, bezeichnung: "WE 07" } });
    const quellen = await ladeWertquellen({ db } as never, "Einheit", [einheit.id]);
    const herkunft = quellen.get(`${einheit.id}:flaeche`)?.[0];
    expect(herkunft).toMatchObject({ alterWert: null, neuerWert: "50", import: { id: ersterImport, dateiname: "mieterliste.csv", fundstelle: "Zeile 8" } });
    expect(herkunft?.import?.dokumentId).toBeTruthy();
  });

  it("erkennt dieselbe Datei wieder (Prüfsumme) und nennt den früheren Import", async () => {
    const nochmal = await legeVorschauAb(db, mandantId, new File([liste40()], "andere-bezeichnung.csv"), t);
    expect(nochmal.doppelt?.importId).toBe(ersterImport);
    const andere = await legeVorschauAb(db, mandantId, new File([liste40(600)], "mieterliste.csv"), t);
    expect(andere.doppelt).toBeNull();
  });

  it("macht einen Import exakt rückgängig; das Rückgängig ist selbst ein Vorgang und nicht rückgängig zu machen", async () => {
    const vorher = await abbild();
    // Zweite Liste: alle Mieten geändert, ein Mieterwechsel, eine neue Einheit, eine Einheit mit geänderter Fläche
    const zeilen = Array.from({ length: 40 }, (_, i) =>
      i === 4
        ? `WE 05;Wohnung;50,00;Neue Mieterin;01.02.2026;700,00;700,00;120,00`
        : `WE ${String(i + 1).padStart(2, "0")};Wohnung;${i === 9 ? "55,50" : "50,00"};Mieter ${i + 1};01.01.2024;${520 + i},00;${520 + i},00;0,00`,
    );
    zeilen.push("WE 41;Wohnung;45,00;Mieter 41;01.02.2026;480,00;480,00;");
    const e = await vorbereiten(csv(zeilen), "2026-02-28", "februar.csv");
    const v = await uebernehmeMieterliste(k, t, e);
    expect(v.zahlen).toMatchObject({ neu: 1, mieterwechsel: 1, aendern: 39 });
    expect(await abbild()).not.toEqual(vorher);

    const plan = await planeImportRueckgaengig(kontext(), v.vorgangId);
    expect(plan?.moeglich).toBe(true);
    expect(plan?.schritte.some((s) => s.konflikt)).toBe(false);
    const rueckId = await macheImportRueckgaengig(kontext(), v.vorgangId, {}, t);

    // exakt der Stand davor: Einheiten, Mieter, Mietverhältnisse und Stände
    expect(await abbild()).toEqual(vorher);

    const original = await basisDb.importvorgang.findUniqueOrThrow({ where: { id: v.vorgangId } });
    expect(original.rueckgaengigAm).not.toBeNull();
    const rueck = await basisDb.importvorgang.findUniqueOrThrow({ where: { id: rueckId } });
    expect(rueck).toMatchObject({ status: "RUECKGAENGIG", rueckgaengigVonId: v.vorgangId, art: "MIETERLISTE" });
    expect(await basisDb.aenderungsprotokoll.count({ where: { importvorgangId: rueckId } })).toBeGreaterThan(40);

    expect(await planeImportRueckgaengig(kontext(), rueckId)).toMatchObject({ moeglich: false, grund: "istRueckgaengig" });
    expect(await planeImportRueckgaengig(kontext(), v.vorgangId)).toMatchObject({ moeglich: false, grund: "schonRueckgaengig" });
    await expect(macheImportRueckgaengig(kontext(), rueckId, {}, t)).rejects.toThrow();
    await expect(macheImportRueckgaengig(kontext(), v.vorgangId, {}, t)).rejects.toThrow();
    // Eine rückgängig gemachte Datei gilt nicht mehr als „schon eingespielt“
    expect(await frueherEingespielt(db, e.datei.pruefsumme)).toBeNull();
  });

  it("zeigt Konflikte, wenn ein Wert nach dem Import geändert wurde, und überschreibt nicht still", async () => {
    const zeilen = Array.from({ length: 40 }, (_, i) => `WE ${String(i + 1).padStart(2, "0")};Wohnung;50,00;Mieter ${i + 1};01.01.2024;${540 + i},00;${540 + i},00;`);
    const e = await vorbereiten(csv(zeilen), "2026-03-31", "maerz.csv");
    const v = await uebernehmeMieterliste(k, t, e);
    // Danach ändert jemand eine der importierten Mieten von Hand
    const mv = await basisDb.mietverhaeltnis.findFirstOrThrow({ where: { mandantId, einheit: { bezeichnung: "WE 03" }, ende: null } });
    await db.mietverhaeltnis.update({ where: { id: mv.id }, data: { sollMiete: "999.00" } });

    const plan = await planeImportRueckgaengig(kontext(), v.vorgangId);
    const konflikte = plan!.schritte.filter((s) => s.konflikt);
    expect(konflikte).toHaveLength(1);
    expect(konflikte[0]).toMatchObject({ tabelle: "Mietverhaeltnis", datensatzId: mv.id, grund: "spaeterGeaendert" });
    expect(konflikte[0].felder.find((f) => f.feld === "sollMiete")).toMatchObject({ vorher: "502", nachImport: "542", jetzt: "999", konflikt: true });

    // Ohne Entscheidung passiert nichts
    const vorher = await abbild();
    await expect(macheImportRueckgaengig(kontext(), v.vorgangId, {}, t)).rejects.toThrow(t.importprotokoll.konflikteEntscheiden);
    expect(await abbild()).toEqual(vorher);
    expect(await basisDb.importvorgang.count({ where: { mandantId, rueckgaengigVonId: v.vorgangId } })).toBe(0);

    // „So lassen“: der von Hand geänderte Wert bleibt, alles andere geht zurück
    await macheImportRueckgaengig(kontext(), v.vorgangId, { [konflikte[0].schluessel]: "lassen" }, t);
    const danach = await basisDb.mietverhaeltnis.findUniqueOrThrow({ where: { id: mv.id } });
    expect(danach.sollMiete.toFixed(2)).toBe("999.00");
    const andere = await basisDb.mietverhaeltnis.findFirstOrThrow({ where: { mandantId, einheit: { bezeichnung: "WE 04" }, ende: null } });
    expect(andere.sollMiete.toFixed(2)).toBe("503.00");
  });

  it("verknüpft Änderungen außerhalb eines Imports nicht mit einem Vorgang", async () => {
    const g = await db.gesellschaft.create({ data: { name: "Ohne Import" } as never });
    const p = await basisDb.aenderungsprotokoll.findFirstOrThrow({ where: { datensatzId: g.id } });
    expect(p.importvorgangId).toBeNull();
    expect(p.importReihenfolge).toBeNull();
  });

  it("rollt auch das Protokoll und den Vorgang zurück, wenn die Arbeit einen Fehler wirft", async () => {
    const vorher = await basisDb.aenderungsprotokoll.count({ where: { mandantId } });
    await expect(
      fuehreImportDurch({ db, mandant: { id: mandantId, sprache: "de" }, benutzer: { id: benutzerId } }, { art: "STAMMDATEN", dateiname: "x.csv" }, t, async (tx) => {
        await tx.gesellschaft.create({ data: { name: "Halb angelegt" } as never });
        throw new Error("Abbruch");
      }),
    ).rejects.toThrow("Abbruch");
    expect(await basisDb.gesellschaft.count({ where: { mandantId, name: "Halb angelegt" } })).toBe(0);
    expect(await basisDb.aenderungsprotokoll.count({ where: { mandantId } })).toBe(vorher);
    expect(await basisDb.importvorgang.count({ where: { mandantId, art: "STAMMDATEN" } })).toBe(0);
  });
});
