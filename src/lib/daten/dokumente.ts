import "server-only";
import { fuelle, texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { idFilter, sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, formatDatum, heute, isoDatum, type IsoDatum } from "@/lib/datum";
import { dokumentStatus, zaehleStatus, type AutomatischerStand, type Bezug, type DokumentBewertung } from "@/lib/dokumente";
import { GEBAEUDE_ARTEN, gebaeudenachweis } from "@/lib/versicherung";

export type ChecklistenObjekt = { bezug: Bezug; id: string; name: string; unter: string | null; href: string };
export type ChecklistenZelle = {
  vorgabe: { id: string; name: string; gueltigMonate: number | null; automatik: string | null; beschreibung: string | null };
  nachweis: { id: string; vorhanden: boolean; nichtErforderlich: boolean; dokumentDatum: IsoDatum | null; ablageort: string | null; notiz: string | null } | null;
  bewertung: DokumentBewertung;
};

/**
 * Lädt die Checkliste für den sichtbaren Ausschnitt (optional nur ein Objekt): aktive Vorgaben,
 * erfasste Nachweise und den automatischen Stand aus Gutachten, Jahresabschlüssen, Saldenbestätigungen
 * und laufenden Gebäudepolicen (Ansicht „Versicherungen“).
 */
export async function ladeCheckliste(kontext: Kontext, nur?: { bezug: Bezug; id: string }, optionen: { bereich?: boolean } = {}) {
  const { db } = kontext;
  const t = texte(kontext.mandant.sprache);
  const sprache = kontext.mandant.sprache;
  const sicht = optionen.bereich ? await bereichsSicht(kontext) : await sichtbarkeit(kontext);
  const stichtag = heute();
  const gFilter = idFilter(sicht.gesellschaftIds);
  const hFilter = idFilter(sicht.hausIds);

  const [vorgaben, gesellschaften, haeuser, kredite] = await Promise.all([
    db.dokumentvorgabe.findMany({ where: { aktiv: true }, orderBy: [{ bezug: "asc" }, { reihenfolge: "asc" }, { name: "asc" }] }),
    !nur || nur.bezug === "GESELLSCHAFT"
      ? db.gesellschaft.findMany({
          where: { id: nur ? (sicht.gesellschaftIds === "alle" || sicht.gesellschaftIds.includes(nur.id) ? nur.id : { in: [] }) : gFilter },
          orderBy: { name: "asc" },
          select: { id: true, name: true, abschluesse: { where: { quelle: "JAHRESABSCHLUSS", status: "ENDGUELTIG" }, orderBy: { ende: "desc" }, take: 1, select: { jahr: true, ende: true } } },
        })
      : [],
    !nur || nur.bezug === "HAUS"
      ? db.haus.findMany({
          where: { id: nur ? (sicht.hausIds === "alle" || sicht.hausIds.includes(nur.id) ? nur.id : { in: [] }) : hFilter },
          orderBy: { bezeichnung: "asc" },
          select: { id: true, bezeichnung: true, gesellschaftId: true, einheiten: { select: { art: true } }, gesellschaft: { select: { name: true } }, gutachten: { where: { stichtag: { lte: alsDbDatum(stichtag) } }, orderBy: { stichtag: "desc" }, take: 1, select: { stichtag: true } } },
        })
      : [],
    !nur || nur.bezug === "KREDIT"
      ? db.kredit.findMany({
          where: { id: nur?.id, gesellschaftId: gFilter },
          orderBy: { bezeichnung: "asc" },
          select: {
            id: true,
            bezeichnung: true,
            bank: true,
            salden: { where: { quelle: "BANKBESTAETIGUNG", status: "BELEGT", art: "DARLEHEN", stichtag: { not: null } }, orderBy: { stichtag: "desc" }, take: 1, select: { stichtag: true } },
          },
        })
      : [],
  ]);

  // Versicherungsnachweis aus der Ansicht „Versicherungen“ (laufende Gebäudepolice), damit nichts doppelt gepflegt wird.
  const policen = haeuser.length
    ? (
        await db.versicherung.findMany({
          where: { art: { in: [...GEBAEUDE_ARTEN] }, gesellschaftId: { in: [...new Set(haeuser.map((h) => h.gesellschaftId))] } },
          select: { id: true, gesellschaftId: true, hausId: true, art: true, versicherer: true, beginn: true, ablauf: true, kuendigungsfristMonate: true, automatischeVerlaengerung: true, verlaengerungMonate: true, kuendigenZum: true, gekuendigtZum: true, stand: true },
        })
      ).map((p) => ({
        ...p,
        beginn: isoDatum(p.beginn),
        ablauf: isoDatum(p.ablauf),
        kuendigenZum: isoDatum(p.kuendigenZum),
        gekuendigtZum: isoDatum(p.gekuendigtZum),
        stand: isoDatum(p.stand),
        versicherungssumme: null,
        wert1914: null,
        anpassungsfaktor: null,
        jahrespraemie: null,
        risiken: { feuer: null, leitungswasser: null, sturmHagel: null, elementar: null, mietausfall: null },
        kredite: [],
      }))
    : [];

  const objekte: Array<ChecklistenObjekt & { auto: Partial<Record<string, AutomatischerStand>> }> = [
    ...gesellschaften.map((g) => {
      const ja = g.abschluesse[0];
      return {
        bezug: "GESELLSCHAFT" as const,
        id: g.id,
        name: g.name,
        unter: null,
        href: `/gesellschaften/${g.id}`,
        auto: ja ? { JAHRESABSCHLUSS: { datum: isoDatum(ja.ende), beschreibung: fuelle(t.dokumente.autoJahresabschluss, { jahr: ja.jahr, datum: formatDatum(ja.ende, sprache) }) } } : {},
      };
    }),
    ...haeuser.map((h) => {
      const ga = h.gutachten[0];
      const versicherungsnachweis = (x: typeof h): Partial<Record<string, AutomatischerStand>> => {
        const flaechen = x.einheiten.filter((e) => e.art !== "STELLPLATZ");
        const n = gebaeudenachweis({ id: x.id, gesellschaftId: x.gesellschaftId, nurGewerbe: flaechen.length > 0 && flaechen.every((e) => e.art === "GEWERBE") }, policen, stichtag);
        return n
          ? { VERSICHERUNG: { datum: n.datum, gueltigBis: n.gueltigBis, beschreibung: fuelle(t.dokumente.autoVersicherung, { versicherer: n.police.versicherer, datum: formatDatum(n.datum, sprache), bis: formatDatum(n.gueltigBis, sprache) }) } }
          : {};
      };
      return {
        bezug: "HAUS" as const,
        id: h.id,
        name: h.bezeichnung,
        unter: h.gesellschaft.name,
        href: `/haeuser/${h.id}`,
        auto: {
          ...(ga ? { GUTACHTEN: { datum: isoDatum(ga.stichtag), beschreibung: fuelle(t.dokumente.autoGutachten, { datum: formatDatum(ga.stichtag, sprache) }) } } : {}),
          ...versicherungsnachweis(h),
        },
      };
    }),
    ...kredite.map((k) => {
      const s = k.salden[0];
      return {
        bezug: "KREDIT" as const,
        id: k.id,
        name: k.bezeichnung,
        unter: k.bank,
        href: `/gesellschaften/kredite/${k.id}`,
        auto: s?.stichtag ? { SALDENBESTAETIGUNG: { datum: isoDatum(s.stichtag), beschreibung: fuelle(t.dokumente.autoSaldenbestaetigung, { datum: formatDatum(s.stichtag, sprache) }) } } : {},
      };
    }),
  ];

  const ids = objekte.map((o) => o.id);
  const nachweise = await db.dokumentnachweis.findMany({
    where: { OR: [{ gesellschaftId: { in: ids } }, { hausId: { in: ids } }, { kreditId: { in: ids } }] },
  });
  const nachweisVon = new Map(nachweise.map((n) => [`${n.vorgabeId}|${n.gesellschaftId ?? n.hausId ?? n.kreditId}`, n]));

  const zeilen = objekte.map((o) => {
    const zellen: ChecklistenZelle[] = vorgaben
      .filter((v) => v.bezug === o.bezug)
      .map((v) => {
        const n = nachweisVon.get(`${v.id}|${o.id}`) ?? null;
        const nachweis = n
          ? { id: n.id, vorhanden: n.vorhanden, nichtErforderlich: n.nichtErforderlich, dokumentDatum: isoDatum(n.dokumentDatum), ablageort: n.ablageort, notiz: n.notiz }
          : null;
        const auto = v.automatik ? (o.auto[v.automatik] ?? null) : null;
        return {
          vorgabe: { id: v.id, name: v.name, gueltigMonate: v.gueltigMonate, automatik: v.automatik, beschreibung: v.beschreibung },
          nachweis,
          bewertung: dokumentStatus(v, nachweis, auto, stichtag),
        };
      });
    return { objekt: { bezug: o.bezug, id: o.id, name: o.name, unter: o.unter, href: o.href } satisfies ChecklistenObjekt, zellen, zaehlung: zaehleStatus(zellen.map((z) => z.bewertung.status)) };
  });

  return { stichtag, vorgaben, zeilen, zaehlung: zaehleStatus(zeilen.flatMap((z) => z.zellen.map((c) => c.bewertung.status))) };
}

export type Checkliste = Awaited<ReturnType<typeof ladeCheckliste>>;
