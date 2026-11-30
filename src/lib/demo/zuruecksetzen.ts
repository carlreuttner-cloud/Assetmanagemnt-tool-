import "server-only";
import { rm } from "node:fs/promises";
import { basisDb } from "@/lib/db/client";
import { pfadAufDisk } from "@/lib/dateispeicher";
import { CR_ADMIN_EMAIL, fuelleCrDemo } from "../../../prisma/testdaten/cr-demo-anlegen";

/** Mandant mit Demo-Kennzeichen (Verwaltungsangabe, kein fachlicher Datensatz, daher über basisDb). */
export async function ladeDemoMandant(mandantId: string) {
  return basisDb.mandant.findUniqueOrThrow({ where: { id: mandantId }, select: { id: true, name: true, slug: true, istDemo: true } });
}

/** Grundrolle der eigenen Mitgliedschaft (zählt für das Zurücksetzen, nicht eine Gruppe mit Verwaltungsrecht). */
export async function eigeneGrundrolle(mandantId: string, benutzerId: string) {
  const m = await basisDb.mitgliedschaft.findFirst({ where: { mandantId, benutzerId }, select: { rolle: true } });
  return m?.rolle ?? null;
}

/** Läuft gerade ein Zurücksetzen? (je Serverprozess; verhindert doppeltes Auslösen) */
const laeuft = new Set<string>();

/**
 * Baut genau einen Demo-Mandanten neu auf: löscht dessen Daten, Dokumente, Notizen, Aufgaben und
 * Szenarien und spielt den Demo-Datensatz frisch ein. Andere Mandanten und alle Benutzerkonten
 * bleiben unberührt; die Mitgliedschaften dieses Mandanten behalten ihre IDs und Rollen, damit
 * alle Anmeldungen gültig bleiben. Gruppen, Einzelrechte und Zuweisungen innerhalb des Mandanten
 * gehören zum Demo-Stand und werden wie beim Seed neu angelegt.
 *
 * Vor dem Aufruf mit `pruefeDemoReset()` prüfen; die Kennzeichnung wird hier zur Sicherheit
 * nochmals in der Datenbank geprüft.
 */
export async function setzeDemoZurueck(mandantId: string, ausgeloestVon: { id: string; name: string; email: string }) {
  if (laeuft.has(mandantId)) throw new Error("Zurücksetzen läuft bereits");
  laeuft.add(mandantId);
  try {
    const mandant = await basisDb.mandant.findUniqueOrThrow({ where: { id: mandantId } });
    if (!mandant.istDemo) throw new Error("Kein Demo-Mandant");
    const mitglieder = await basisDb.mitgliedschaft.findMany({
      where: { mandantId },
      select: { id: true, benutzerId: true, rolle: true, erstelltAm: true, benutzer: { select: { name: true, email: true } } },
    });

    await basisDb.$transaction(
      async (tx) => {
        // Kredite verweisen mit RESTRICT auf ihre Gesellschaft, daher zuerst die Kredite löschen.
        await tx.kredit.deleteMany({ where: { mandantId } });
        await tx.mandant.delete({ where: { id: mandantId } });
        await tx.mandant.create({
          data: { id: mandant.id, name: mandant.name, slug: mandant.slug, waehrung: mandant.waehrung, sprache: mandant.sprache, istDemo: true, erstelltAm: mandant.erstelltAm },
        });
        await tx.mitgliedschaft.createMany({
          data: mitglieder.map((m) => ({ id: m.id, mandantId, benutzerId: m.benutzerId, rolle: m.rolle, erstelltAm: m.erstelltAm })),
        });
      },
      { timeout: 120_000 },
    );
    await rm(pfadAufDisk(mandantId), { recursive: true, force: true });

    // Bearbeiter der Demo-Dokumente: der Demo-Admin, falls er Mitglied ist, sonst wer zurücksetzt.
    const demoAdmin = mitglieder.find((m) => m.benutzer.email === CR_ADMIN_EMAIL);
    const admin = demoAdmin ? { id: demoAdmin.benutzerId, name: demoAdmin.benutzer.name, email: demoAdmin.benutzer.email } : ausgeloestVon;
    await fuelleCrDemo(basisDb, mandantId, admin);

    await basisDb.aenderungsprotokoll.create({
      data: {
        mandantId,
        benutzerId: ausgeloestVon.id,
        tabelle: "Mandant",
        datensatzId: mandantId,
        aktion: "GEAENDERT",
        neueWerte: { name: mandant.name, vorgang: "Demo zurückgesetzt", durch: ausgeloestVon.name },
      },
    });
  } finally {
    laeuft.delete(mandantId);
  }
}
