import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit, type Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";

/** Aufgaben ohne Objekt sieht jeder mit Zugriff; sonst nur bei sichtbarer Gesellschaft bzw. sichtbarem Haus. */
export function aufgabenFilter(sicht: Sichtbarkeit) {
  if (sicht.gesellschaftIds === "alle" && sicht.hausIds === "alle") return {};
  const g = sicht.gesellschaftIds === "alle" ? undefined : { in: sicht.gesellschaftIds };
  const h = sicht.hausIds === "alle" ? undefined : { in: sicht.hausIds };
  return {
    AND: [
      { OR: [{ gesellschaftId: null }, ...(g ? [{ gesellschaftId: g }] : [{ gesellschaftId: { not: null } }])] },
      { OR: [{ hausId: null }, ...(h ? [{ hausId: h }] : [{ hausId: { not: null } }])] },
    ],
  };
}

/** Personen, denen Aufgaben zugewiesen werden können (Admins und Mitarbeiter des Mandanten). */
export async function ladeZustaendige(kontext: Kontext) {
  const m = await kontext.db.mitgliedschaft.findMany({
    where: { rolle: { in: ["ADMIN", "MITARBEITER"] } },
    select: { benutzer: { select: { id: true, name: true, aktiv: true } } },
    orderBy: { benutzer: { name: "asc" } },
  });
  return m.filter((x) => x.benutzer.aktiv).map((x) => ({ id: x.benutzer.id, name: x.benutzer.name }));
}

export async function ladeAufgaben(kontext: Kontext) {
  const sicht = await sichtbarkeit(kontext);
  const liste = await kontext.db.aufgabe.findMany({
    where: aufgabenFilter(sicht),
    orderBy: { erstelltAm: "asc" },
    select: {
      id: true,
      titel: true,
      beschreibung: true,
      faelligAm: true,
      status: true,
      quelle: true,
      href: true,
      grundlage: true,
      zustaendigId: true,
      zustaendig: { select: { name: true } },
      erstelltVon: true,
      erstelltAm: true,
      erledigtAm: true,
      erledigtVon: true,
      gesellschaft: { select: { name: true } },
      haus: { select: { bezeichnung: true } },
      mails: { select: { id: true, betreff: true, status: true }, orderBy: { erstelltAm: "desc" } },
    },
  });
  return liste.map((a) => ({ ...a, faelligAm: isoDatum(a.faelligAm) }));
}

/** Offene Aufgaben je Schlüssel (für die Hinweise bei Fristen und Warnungen). */
export async function offeneAufgabenJeSchluessel(kontext: Kontext): Promise<Map<string, string>> {
  const sicht = await sichtbarkeit(kontext);
  const liste = await kontext.db.aufgabe.findMany({ where: { status: "OFFEN", schluessel: { not: null }, ...aufgabenFilter(sicht) }, select: { id: true, schluessel: true } });
  return new Map(liste.map((a) => [a.schluessel!, a.id]));
}
