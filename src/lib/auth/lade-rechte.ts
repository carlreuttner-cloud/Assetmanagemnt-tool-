import "server-only";
import { basisDb } from "@/lib/db/client";
import type { Rolle } from "@/generated/prisma/enums";
import { einzelRechteAus, gruppenRechteAus, loeseRechte } from "./rechte";
import type { Freigabe } from "./umfang";

/** Gruppen, Einzelrechte und Freigaben einer Mitgliedschaft laden und auflösen. */
export async function ladeRechte(mandantId: string, mitgliedschaftId: string, rolle: Rolle, nurLesen = false) {
  const [mitglied, einzel, eigene, haeuser, gesellschaften] = await Promise.all([
    basisDb.gruppenmitglied.findMany({
      where: { mandantId, mitgliedschaftId },
      select: { gruppe: { include: { datenfreigaben: { select: { freigabe: true, portfolioId: true, gesellschaftId: true, hausId: true } } } } },
    }),
    basisDb.einzelrecht.findUnique({ where: { mitgliedschaftId } }),
    basisDb.datenfreigabe.findMany({ where: { mandantId, mitgliedschaftId }, select: { freigabe: true, portfolioId: true, gesellschaftId: true, hausId: true } }),
    basisDb.hausZuweisung.findMany({ where: { mandantId, mitgliedschaftId }, select: { hausId: true } }),
    basisDb.gesellschaftZuweisung.findMany({ where: { mandantId, mitgliedschaftId }, select: { gesellschaftId: true } }),
  ]);
  const gruppen = mitglied.map((m) => m.gruppe);
  const rechte = loeseRechte({
    rolle,
    gruppen: gruppen.map(gruppenRechteAus),
    einzel: einzel && einzel.mandantId === mandantId ? einzelRechteAus(einzel) : null,
    nurLesen,
  });
  const freigaben: Freigabe[] = [
    // Gruppen geben nur frei; Sperren gibt es je Benutzer.
    ...gruppen.flatMap((g) => g.datenfreigaben.filter((f) => f.freigabe)),
    ...eigene,
    ...haeuser.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: z.hausId })),
    ...gesellschaften.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: z.gesellschaftId, hausId: null })),
  ];
  return { rechte, freigaben, gruppen: gruppen.map((g) => ({ id: g.id, name: g.name })) };
}

