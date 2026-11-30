import "server-only";
import { basisDb } from "@/lib/db/client";
import type { Rolle } from "@/generated/prisma/enums";
import { heute } from "@/lib/datum";
import { einzelRechteAus, gruppenRechteAus, loeseRechte, type Bereich } from "./rechte";
import { UMFANG_VOLL, loeseUmfaenge, type AusschnittEingabe, type Bestand, type Freigabe, type Umfaenge } from "./umfang";

const ZIEL = { portfolioId: true, gesellschaftId: true, hausId: true, hausverwaltungId: true } as const;
/** Bestand des Mandanten für die Auflösung von Freigaben (Gesellschaften, Häuser, Zuordnung zu Hausverwaltungen). */
export async function ladeBestand(mandantId: string): Promise<Bestand> {
  const [gesellschaften, haeuser, zuordnungen] = await Promise.all([
    basisDb.gesellschaft.findMany({ where: { mandantId }, select: { id: true, portfolioId: true } }),
    basisDb.haus.findMany({ where: { mandantId }, select: { id: true, gesellschaftId: true } }),
    basisDb.hausverwaltungZuordnung.findMany({ where: { mandantId }, select: { hausId: true, hausverwaltungId: true, von: true, bis: true } }),
  ]);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { gesellschaften, haeuser, zuordnungen: zuordnungen.map((z) => ({ hausId: z.hausId, hausverwaltungId: z.hausverwaltungId, von: iso(z.von), bis: z.bis ? iso(z.bis) : null })), heute: heute() };
}

/** Gruppen, Einzelrechte, Freigaben und Ausschnitte einer Mitgliedschaft laden und auflösen. */
export async function ladeRechte(mandantId: string, mitgliedschaftId: string, rolle: Rolle, nurLesen = false) {
  const [mitglied, einzel, eigene, haeuser, gesellschaften] = await Promise.all([
    basisDb.gruppenmitglied.findMany({
      where: { mandantId, mitgliedschaftId },
      select: { gruppe: { include: { datenfreigaben: { select: { freigabe: true, bereich: true, ...ZIEL } } } } },
    }),
    basisDb.einzelrecht.findUnique({ where: { mitgliedschaftId } }),
    basisDb.datenfreigabe.findMany({ where: { mandantId, mitgliedschaftId }, select: { freigabe: true, bereich: true, ...ZIEL } }),
    basisDb.hausZuweisung.findMany({ where: { mandantId, mitgliedschaftId }, select: { hausId: true } }),
    basisDb.gesellschaftZuweisung.findMany({ where: { mandantId, mitgliedschaftId }, select: { gesellschaftId: true } }),
  ]);
  const gruppen = mitglied.map((m) => m.gruppe);
  const gruppenRechte = gruppen.map(gruppenRechteAus);
  const rechte = loeseRechte({
    rolle,
    gruppen: gruppenRechte,
    einzel: einzel && einzel.mandantId === mandantId ? einzelRechteAus(einzel) : null,
    nurLesen,
  });
  const freigaben: Freigabe[] = [
    // Gruppen geben nur frei; Sperren gibt es je Benutzer. Zeilen mit Bereich sind Ausschnitte (unten).
    ...gruppen.flatMap((g) => g.datenfreigaben.filter((f) => f.freigabe && f.bereich === null)),
    ...eigene.filter((f) => f.bereich === null),
    ...haeuser.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: z.hausId })),
    ...gesellschaften.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: z.gesellschaftId, hausId: null })),
  ];
  const mitBereich = <T extends { bereich: string | null }>(liste: T[]) => liste.filter((f): f is T & { bereich: string } => f.bereich !== null);
  const ausschnitt: AusschnittEingabe = {
    gruppen: gruppen.map((g, i) => ({ bereiche: Object.keys(gruppenRechte[i].bereiche), regeln: mitBereich(g.datenfreigaben) })),
    benutzer: mitBereich(eigene),
  };

  // Ohne Einschränkung nichts nachladen (Admin, „Alle Daten“ ohne Sperre und ohne Ausschnitt).
  const regeln = [...ausschnitt.gruppen.flatMap((g) => g.regeln), ...ausschnitt.benutzer];
  let umfang: Umfaenge = UMFANG_VOLL;
  if (!rechte.admin && !(rechte.alleDaten && regeln.length === 0 && freigaben.every((f) => f.freigabe))) {
    const bestand = await ladeBestand(mandantId);
    const u = loeseUmfaenge(rechte, freigaben, ausschnitt, bestand);
    umfang = { ...u, hinweise: await ladeHinweise(mandantId, ausschnitt, u.bereiche) };
  }
  return { rechte, freigaben, umfang, gruppen: gruppen.map((g) => ({ id: g.id, name: g.name })) };
}

/** Namen der Ziele je eingeschränktem Bereich (für „Ausschnitt: Bewertungen nur Hausverwaltung …“). */
async function ladeHinweise(mandantId: string, ausschnitt: AusschnittEingabe, bereiche: Umfaenge["bereiche"]): Promise<Umfaenge["hinweise"]> {
  const regeln = [...ausschnitt.gruppen.flatMap((g) => g.regeln), ...ausschnitt.benutzer];
  if (regeln.length === 0) return [];
  const ids = (feld: "portfolioId" | "gesellschaftId" | "hausId" | "hausverwaltungId") => [...new Set(regeln.flatMap((r) => (r[feld] ? [r[feld]] : [])))];
  const [p, g, h, hv] = await Promise.all([
    basisDb.portfolio.findMany({ where: { mandantId, id: { in: ids("portfolioId") } }, select: { id: true, name: true } }),
    basisDb.gesellschaft.findMany({ where: { mandantId, id: { in: ids("gesellschaftId") } }, select: { id: true, name: true } }),
    basisDb.haus.findMany({ where: { mandantId, id: { in: ids("hausId") } }, select: { id: true, bezeichnung: true } }),
    basisDb.hausverwaltung.findMany({ where: { mandantId, id: { in: ids("hausverwaltungId") } }, select: { id: true, name: true } }),
  ]);
  const name = new Map<string, string>([...p.map((x) => [x.id, x.name] as const), ...g.map((x) => [x.id, x.name] as const), ...h.map((x) => [x.id, x.bezeichnung] as const), ...hv.map((x) => [x.id, x.name] as const)]);
  const zielId = (r: (typeof regeln)[number]) => r.hausverwaltungId ?? r.portfolioId ?? r.gesellschaftId ?? r.hausId ?? "";
  return (Object.keys(bereiche) as Bereich[])
    .map((bereich) => ({ bereich, ziele: [...new Set(regeln.filter((r) => r.bereich === bereich).map((r) => name.get(zielId(r)) ?? "?"))].sort() }))
    .filter((x) => x.ziele.length > 0);
}

export { UMFANG_VOLL, loeseUmfaenge, type Umfaenge };
