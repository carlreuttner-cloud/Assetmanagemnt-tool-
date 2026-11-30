import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { einzelRechteAus, gruppenRechteAus, loeseRechte, type EinzelRechte, type GruppenRechte, type Rechte } from "@/lib/auth/rechte";
import type { Rolle } from "@/generated/prisma/enums";
import { berechneUmfang, type Umfang } from "@/lib/auth/umfang";

export type GruppenZeile = {
  id: string;
  name: string;
  beschreibung: string | null;
  vorlage: string | null;
  rechte: GruppenRechte;
  mitglieder: string[];
  freigaben: { portfolioIds: string[]; gesellschaftIds: string[]; hausIds: string[] };
};

export type BenutzerZeile = {
  mitgliedschaftId: string;
  name: string;
  email: string;
  rolle: Rolle;
  gruppenIds: string[];
  einzel: EinzelRechte | null;
  wirksam: Rechte;
  freigaben: Array<{ id: string; freigabe: boolean; portfolioId: string | null; gesellschaftId: string | null; hausId: string | null }>;
  zuweisungen: { gesellschaftIds: string[]; hausIds: string[] };
  /** Wirksamer Daten-Umfang (Gruppen, eigene Freigaben und Sperren, bisherige Zuweisungen) */
  umfang: Umfang;
};

/** Alles, was die Rechteverwaltung zeigt: Gruppen, Benutzer mit wirksamen Rechten, Objekte, Protokoll. */
export async function ladeRechteverwaltung(kontext: Kontext) {
  const { db } = kontext;
  const [gruppen, mitglieder, portfolios, gesellschaften, haeuser, protokoll] = await Promise.all([
    db.benutzergruppe.findMany({
      orderBy: { name: "asc" },
      include: { mitglieder: { select: { mitgliedschaftId: true } }, datenfreigaben: { select: { portfolioId: true, gesellschaftId: true, hausId: true } } },
    }),
    db.mitgliedschaft.findMany({
      orderBy: { benutzer: { name: "asc" } },
      select: {
        id: true,
        rolle: true,
        benutzer: { select: { name: true, email: true } },
        gruppen: { select: { gruppeId: true } },
        einzelrecht: true,
        datenfreigaben: { select: { id: true, freigabe: true, portfolioId: true, gesellschaftId: true, hausId: true } },
        gesellschaftZuweisungen: { select: { gesellschaftId: true } },
        hausZuweisungen: { select: { hausId: true } },
      },
    }),
    db.portfolio.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.gesellschaft.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, portfolioId: true } }),
    db.haus.findMany({ orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, gesellschaftId: true } }),
    db.aenderungsprotokoll.findMany({
      where: { tabelle: { in: ["Benutzergruppe", "Gruppenmitglied", "Einzelrecht", "Datenfreigabe", "Mandant"] } },
      orderBy: { zeitpunkt: "desc" },
      take: 30,
      select: { id: true, zeitpunkt: true, tabelle: true, aktion: true, datensatzId: true, alteWerte: true, neueWerte: true, benutzer: { select: { name: true } } },
    }),
  ]);

  const gruppenZeilen: GruppenZeile[] = gruppen.map((g) => ({
    id: g.id,
    name: g.name,
    beschreibung: g.beschreibung,
    vorlage: g.vorlage,
    rechte: gruppenRechteAus(g),
    mitglieder: g.mitglieder.map((m) => m.mitgliedschaftId),
    freigaben: {
      portfolioIds: g.datenfreigaben.flatMap((f) => (f.portfolioId ? [f.portfolioId] : [])),
      gesellschaftIds: g.datenfreigaben.flatMap((f) => (f.gesellschaftId ? [f.gesellschaftId] : [])),
      hausIds: g.datenfreigaben.flatMap((f) => (f.hausId ? [f.hausId] : [])),
    },
  }));
  const gruppeNachId = new Map(gruppenZeilen.map((g) => [g.id, g]));

  const benutzer: BenutzerZeile[] = mitglieder.map((m) => {
    const gruppenIds = m.gruppen.map((g) => g.gruppeId);
    const einzel = einzelRechteAus(m.einzelrecht);
    const wirksam = loeseRechte({ rolle: m.rolle, gruppen: gruppenIds.flatMap((id) => gruppeNachId.get(id)?.rechte ?? []), einzel });
    const freigaben = [
      ...gruppenIds.flatMap((id) => {
        const g = gruppeNachId.get(id);
        return g
          ? [
              ...g.freigaben.portfolioIds.map((x) => ({ freigabe: true, portfolioId: x, gesellschaftId: null, hausId: null })),
              ...g.freigaben.gesellschaftIds.map((x) => ({ freigabe: true, portfolioId: null, gesellschaftId: x, hausId: null })),
              ...g.freigaben.hausIds.map((x) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: x })),
            ]
          : [];
      }),
      ...m.datenfreigaben,
      ...m.gesellschaftZuweisungen.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: z.gesellschaftId, hausId: null })),
      ...m.hausZuweisungen.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: z.hausId })),
    ];
    const umfang: Umfang = wirksam.admin ? { gesellschaftIds: "alle", hausIds: "alle" } : berechneUmfang({ alleDaten: wirksam.alleDaten, freigaben }, { gesellschaften, haeuser });
    return {
      mitgliedschaftId: m.id,
      name: m.benutzer.name,
      email: m.benutzer.email,
      rolle: m.rolle,
      gruppenIds,
      einzel,
      wirksam,
      umfang,
      freigaben: m.datenfreigaben,
      zuweisungen: { gesellschaftIds: m.gesellschaftZuweisungen.map((z) => z.gesellschaftId), hausIds: m.hausZuweisungen.map((z) => z.hausId) },
    };
  });

  return { gruppen: gruppenZeilen, benutzer, portfolios, gesellschaften, haeuser, protokoll };
}

export type Rechteverwaltung = Awaited<ReturnType<typeof ladeRechteverwaltung>>;
