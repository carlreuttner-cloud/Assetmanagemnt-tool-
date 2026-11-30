import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { loeseUmfaenge } from "@/lib/auth/lade-rechte";
import { AUSSCHNITT_BEREICHE, einzelRechteAus, gruppenRechteAus, loeseRechte, type Bereich, type EinzelRechte, type GruppenRechte, type Rechte } from "@/lib/auth/rechte";
import type { Rolle } from "@/generated/prisma/enums";
import type { Bestand, Freigabe, Umfang } from "@/lib/auth/umfang";
import { heute } from "@/lib/datum";

/** Ziele einer Freigabe oder eines Ausschnitts, nach Ebene sortiert. */
export type Ziele = { portfolioIds: string[]; gesellschaftIds: string[]; hausIds: string[]; hausverwaltungIds: string[] };

type Zeile = { bereich: string | null; portfolioId: string | null; gesellschaftId: string | null; hausId: string | null; hausverwaltungId: string | null };

function ziele(zeilen: Zeile[]): Ziele {
  return {
    portfolioIds: zeilen.flatMap((f) => (f.portfolioId ? [f.portfolioId] : [])),
    gesellschaftIds: zeilen.flatMap((f) => (f.gesellschaftId ? [f.gesellschaftId] : [])),
    hausIds: zeilen.flatMap((f) => (f.hausId ? [f.hausId] : [])),
    hausverwaltungIds: zeilen.flatMap((f) => (f.hausverwaltungId ? [f.hausverwaltungId] : [])),
  };
}

/** Ausschnitt-Zeilen je Bereich gruppiert (nur Bereiche mit Einschränkung). */
function jeBereich(zeilen: Zeile[]): Partial<Record<Bereich, Ziele>> {
  const aus: Partial<Record<Bereich, Ziele>> = {};
  for (const b of AUSSCHNITT_BEREICHE) {
    const teil = zeilen.filter((z) => z.bereich === b);
    if (teil.length > 0) aus[b] = ziele(teil);
  }
  return aus;
}

export const anzahlZiele = (z: Ziele) => z.portfolioIds.length + z.gesellschaftIds.length + z.hausIds.length + z.hausverwaltungIds.length;

export type GruppenZeile = {
  id: string;
  name: string;
  beschreibung: string | null;
  vorlage: string | null;
  rechte: GruppenRechte;
  mitglieder: string[];
  /** Grundeinstellung (Daten-Umfang) */
  freigaben: Ziele;
  /** Einschränkung je Bereich (fehlt = wie Grundeinstellung) */
  ausschnitte: Partial<Record<Bereich, Ziele>>;
};

export type BenutzerZeile = {
  mitgliedschaftId: string;
  name: string;
  email: string;
  rolle: Rolle;
  gruppenIds: string[];
  einzel: EinzelRechte | null;
  wirksam: Rechte;
  freigaben: Array<{ id: string; freigabe: boolean; portfolioId: string | null; gesellschaftId: string | null; hausId: string | null; hausverwaltungId: string | null }>;
  zuweisungen: { gesellschaftIds: string[]; hausIds: string[] };
  /** Eigene Einschränkung je Bereich (zusätzlich zu den Gruppen) */
  ausschnitte: Partial<Record<Bereich, Ziele>>;
  /** Wirksamer Daten-Umfang (Gruppen, eigene Freigaben und Sperren, bisherige Zuweisungen) */
  umfang: Umfang;
  /** Wirksamer Umfang je eingeschränktem Bereich (Grundeinstellung geschnitten mit den Ausschnitten) */
  bereichsUmfang: Partial<Record<Bereich, Umfang>>;
};

/** Alles, was die Rechteverwaltung zeigt: Gruppen, Benutzer mit wirksamen Rechten, Objekte, Protokoll. */
export async function ladeRechteverwaltung(kontext: Kontext) {
  const { db } = kontext;
  const ZIEL = { bereich: true, portfolioId: true, gesellschaftId: true, hausId: true, hausverwaltungId: true } as const;
  const [gruppen, mitglieder, portfolios, gesellschaften, haeuser, protokoll, hausverwaltungen, zuordnungen] = await Promise.all([
    db.benutzergruppe.findMany({
      orderBy: { name: "asc" },
      include: { mitglieder: { select: { mitgliedschaftId: true } }, datenfreigaben: { select: ZIEL } },
    }),
    db.mitgliedschaft.findMany({
      orderBy: { benutzer: { name: "asc" } },
      select: {
        id: true,
        rolle: true,
        benutzer: { select: { name: true, email: true } },
        gruppen: { select: { gruppeId: true } },
        einzelrecht: true,
        datenfreigaben: { select: { id: true, freigabe: true, ...ZIEL } },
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
    db.hausverwaltung.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.hausverwaltungZuordnung.findMany({ select: { hausId: true, hausverwaltungId: true, von: true, bis: true } }),
  ]);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const bestand: Bestand = {
    gesellschaften,
    haeuser,
    zuordnungen: zuordnungen.map((z) => ({ hausId: z.hausId, hausverwaltungId: z.hausverwaltungId, von: iso(z.von), bis: z.bis ? iso(z.bis) : null })),
    heute: heute(),
  };
  const rohGruppen = new Map(gruppen.map((g) => [g.id, g.datenfreigaben]));

  const gruppenZeilen: GruppenZeile[] = gruppen.map((g) => ({
    id: g.id,
    name: g.name,
    beschreibung: g.beschreibung,
    vorlage: g.vorlage,
    rechte: gruppenRechteAus(g),
    mitglieder: g.mitglieder.map((m) => m.mitgliedschaftId),
    freigaben: ziele(g.datenfreigaben.filter((f) => f.bereich === null)),
    ausschnitte: jeBereich(g.datenfreigaben),
  }));
  const gruppeNachId = new Map(gruppenZeilen.map((g) => [g.id, g]));

  const benutzer: BenutzerZeile[] = mitglieder.map((m) => {
    const gruppenIds = m.gruppen.map((g) => g.gruppeId);
    const einzel = einzelRechteAus(m.einzelrecht);
    const wirksam = loeseRechte({ rolle: m.rolle, gruppen: gruppenIds.flatMap((id) => gruppeNachId.get(id)?.rechte ?? []), einzel });
    const gruppenZeilenRoh = gruppenIds.map((id) => ({ id, zeilen: rohGruppen.get(id) ?? [] }));
    const eigeneBasis = m.datenfreigaben.filter((f) => f.bereich === null);
    const freigaben: Freigabe[] = [
      ...gruppenZeilenRoh.flatMap((g) => g.zeilen.filter((f) => f.bereich === null).map((f) => ({ ...f, freigabe: true }))),
      ...eigeneBasis,
      ...m.gesellschaftZuweisungen.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: z.gesellschaftId, hausId: null })),
      ...m.hausZuweisungen.map((z) => ({ freigabe: true, portfolioId: null, gesellschaftId: null, hausId: z.hausId })),
    ];
    const mitBereich = <T extends { bereich: string | null }>(liste: T[]) => liste.filter((f): f is T & { bereich: string } => f.bereich !== null);
    const u = loeseUmfaenge(
      wirksam,
      freigaben,
      {
        gruppen: gruppenZeilenRoh.map((g) => ({ bereiche: Object.keys(gruppeNachId.get(g.id)?.rechte.bereiche ?? {}), regeln: mitBereich(g.zeilen) })),
        benutzer: mitBereich(m.datenfreigaben),
      },
      bestand,
    );
    return {
      mitgliedschaftId: m.id,
      name: m.benutzer.name,
      email: m.benutzer.email,
      rolle: m.rolle,
      gruppenIds,
      einzel,
      wirksam,
      umfang: u.basis,
      bereichsUmfang: u.bereiche,
      ausschnitte: jeBereich(m.datenfreigaben),
      freigaben: eigeneBasis,
      zuweisungen: { gesellschaftIds: m.gesellschaftZuweisungen.map((z) => z.gesellschaftId), hausIds: m.hausZuweisungen.map((z) => z.hausId) },
    };
  });

  return { gruppen: gruppenZeilen, benutzer, portfolios, gesellschaften, haeuser, hausverwaltungen, protokoll };
}

export type Rechteverwaltung = Awaited<ReturnType<typeof ladeRechteverwaltung>>;
