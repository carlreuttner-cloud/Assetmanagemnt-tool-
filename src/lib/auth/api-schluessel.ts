import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { basisDb } from "@/lib/db/client";
import { ausblendenAus, ausschnittAus, mandantDb, notizLeserAus } from "@/lib/db/mandant";
import type { Kontext } from "./kontext";
import { ladeRechte } from "./lade-rechte";

/**
 * Schlüssel für die Lese-API. Ein Schlüssel gehört zu genau einer Mitgliedschaft und bekommt
 * deren Rechte, Gruppen, Einzelrechte und Datenfreigaben, wie beim Anmelden in der App.
 * Gespeichert wird nur der SHA-256-Hash. Die API ist nur lesend.
 */
export const SCHLUESSEL_PRAEFIX = "imk_";

export function hashSchluessel(schluessel: string): string {
  return createHash("sha256").update(schluessel).digest("hex");
}

export function erzeugeSchluessel(): { schluessel: string; hash: string; praefix: string } {
  const schluessel = SCHLUESSEL_PRAEFIX + randomBytes(32).toString("base64url");
  return { schluessel, hash: hashSchluessel(schluessel), praefix: schluessel.slice(0, 10) };
}

/** Liest „Authorization: Bearer imk_…“ und baut daraus den Kontext; null bei fehlendem oder ungültigem Schlüssel. */
export async function kontextAusSchluessel(anfrage: Request): Promise<Kontext | null> {
  const kopf = anfrage.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(imk_[A-Za-z0-9_-]{20,100})$/.exec(kopf.trim());
  if (!m) return null;
  const eintrag = await basisDb.apiSchluessel.findUnique({
    where: { hash: hashSchluessel(m[1]) },
    include: { mitgliedschaft: { include: { mandant: true, benutzer: true } } },
  });
  if (!eintrag || eintrag.widerrufenAm) return null;
  if (eintrag.ablaufAm && eintrag.ablaufAm.getTime() < Date.now() - 86_400_000) return null;
  const { mitgliedschaft } = eintrag;
  if (!mitgliedschaft.benutzer.aktiv) return null;
  const mandant = mitgliedschaft.mandant;
  // Höchstens einmal je Minute schreiben, damit Abrufe die Datenbank nicht belasten.
  if (!eintrag.letzteNutzungAm || Date.now() - eintrag.letzteNutzungAm.getTime() > 60_000) {
    await basisDb.apiSchluessel.update({ where: { id: eintrag.id }, data: { letzteNutzungAm: new Date() } });
  }
  const { rechte, freigaben, umfang, gruppen } = await ladeRechte(mandant.id, mitgliedschaft.id, mitgliedschaft.rolle, true);
  const b = mitgliedschaft.benutzer;
  return {
    benutzer: { id: b.id, name: b.name, email: b.email },
    mandant: { id: mandant.id, name: mandant.name, waehrung: mandant.waehrung, sprache: b.sprache ?? mandant.sprache },
    rolle: mitgliedschaft.rolle,
    mitgliedschaftId: mitgliedschaft.id,
    rechte,
    umfang: { freigaben, ...umfang },
    bereich: null,
    ansichtAls: null,
    mandanten: [{ id: mandant.id, name: mandant.name, rolle: mitgliedschaft.rolle }],
    db: mandantDb({
      mandantId: mandant.id,
      benutzerId: b.id,
      ausblenden: ausblendenAus(rechte),
      ausschnitt: ausschnittAus(umfang),
      notizen: notizLeserAus(mitgliedschaft.rolle, gruppen),
    }),
  };
}
