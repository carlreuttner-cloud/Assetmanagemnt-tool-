import "server-only";
import type { Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { basisDb } from "@/lib/db/client";
import { mandantDb, type MandantDb } from "@/lib/db/mandant";
import { raumStatus, type EreignisArt, type RaumDokument } from "@/lib/transaktionsraum";
import { hashSchluessel } from "@/lib/upload-link";

/**
 * Sucht den Transaktionsraum zum Schlüssel mandantenübergreifend. Das ist der einzige Zugriff ohne
 * Anmeldung; danach wird ausschließlich mit der Datenbank des Mandanten des Raums gearbeitet.
 */
export async function findeRaum(schluessel: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(schluessel)) return null;
  const raum = await basisDb.transaktionsraum.findUnique({
    where: { schluesselHash: hashSchluessel(schluessel) },
    select: {
      id: true,
      mandantId: true,
      name: true,
      art: true,
      gegenpartei: true,
      gueltigBis: true,
      widerrufenAm: true,
      fragenErlaubt: true,
      zuletztGenutzt: true,
      mandant: { select: { id: true, name: true, sprache: true, waehrung: true } },
    },
  });
  if (!raum) return null;
  return { ...raum, status: raumStatus(raum), db: mandantDb({ mandantId: raum.mandantId, benutzerId: null }) };
}

export type GefundenerRaum = NonNullable<Awaited<ReturnType<typeof findeRaum>>>;

/** Räume im sichtbaren Ausschnitt: Bezug auf eine sichtbare Gesellschaft oder ein sichtbares Haus. */
export function raumFilter(sicht: Sichtbarkeit) {
  if (sicht.gesellschaftIds === "alle" && sicht.hausIds === "alle") return {};
  const g = sicht.gesellschaftIds === "alle" ? undefined : sicht.gesellschaftIds;
  const h = sicht.hausIds === "alle" ? undefined : sicht.hausIds;
  return {
    OR: [
      ...(g ? [{ gesellschaftId: { in: g } }] : [{ gesellschaftId: { not: null } }]),
      ...(h ? [{ hausId: { in: h } }] : [{ hausId: { not: null } }]),
    ],
  };
}

export async function protokolliere(db: MandantDb, raumId: string, art: EreignisArt, wer: string, extra: { dokumentId?: string; frageId?: string; detail?: string } = {}) {
  await db.transaktionsereignis.create({ data: { raumId, art, wer, ...extra } as never });
}

/** Freigegebene Dokumente eines Raums mit Text je Seite, für die Antwort der KI. */
export async function ladeRaumDokumente(db: MandantDb, raumId: string): Promise<RaumDokument[]> {
  const freigaben = await db.transaktionsraumDokument.findMany({
    where: { raumId },
    orderBy: { freigegebenAm: "asc" },
    select: { dokument: { select: { id: true, titel: true, seiten: { orderBy: { nummer: "asc" }, select: { text: true } } } } },
  });
  return freigaben.map((f) => ({ id: f.dokument.id, titel: f.dokument.titel, seiten: f.dokument.seiten.map((s) => s.text) }));
}

/** Aufrufe innerhalb dieser Zeit zählen als ein Besuch im Protokoll. */
const BESUCH_MINUTEN = 30;

/** Protokolliert einen Aufruf der externen Seite, höchstens einmal je Besuch. */
export async function besuchProtokollieren(raum: GefundenerRaum, wer: string) {
  const letzter = await raum.db.transaktionsereignis.findFirst({ where: { raumId: raum.id, art: "AUFGERUFEN" }, orderBy: { zeitpunkt: "desc" }, select: { zeitpunkt: true } });
  const jetzt = new Date();
  if (letzter && jetzt.getTime() - letzter.zeitpunkt.getTime() <= BESUCH_MINUTEN * 60_000) return;
  await protokolliere(raum.db, raum.id, "AUFGERUFEN", wer);
  await raum.db.transaktionsraum.update({ where: { id: raum.id }, data: { zuletztGenutzt: jetzt } });
}
