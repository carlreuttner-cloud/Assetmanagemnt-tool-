import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeitFuer } from "@/lib/auth/sichtbarkeit";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { NOTIZ_BEREICH, istIntern, notizBezug, notizUmfang, type NotizArt } from "@/lib/notizen";

export type NotizZeile = {
  id: string;
  text: string;
  zahl: string | null;
  art: NotizArt | null;
  objekt: string;
  href: string | null;
  gesellschaftId: string | null;
  gesellschaft: string | null;
  faelligAm: IsoDatum | null;
  erledigtAm: Date | null;
  sichtbarkeit: "INTERN" | "GRUPPEN";
  fuerBerichte: boolean;
  gruppen: string[];
  erwaehnt: { id: string; name: string } | null;
  aufgabe: { id: string; status: string } | null;
  autor: string;
  autorId: string | null;
  erstelltAm: Date;
};

export type NotizFilter = {
  bezug?: { art: NotizArt; id: string };
  gesellschaftId?: string;
  art?: NotizArt;
  suche?: string;
  nurFaellig?: boolean;
  /** nur Notizen, in denen dieser Benutzer erwähnt ist */
  erwaehntId?: string;
  /** nur Notizen zu dieser Zahl */
  zahl?: string;
  /** nur diese eine Notiz */
  id?: string;
};

const FELD: Record<NotizArt, "gesellschaftId" | "hausId" | "kreditId" | "mieterId" | "einheitId" | "dokumentId"> = { gesellschaft: "gesellschaftId", haus: "hausId", kredit: "kreditId", mieter: "mieterId", einheit: "einheitId", dokument: "dokumentId" };

/**
 * Engere Felder müssen leer sein, damit z. B. Notizen an Krediten nicht bei der Gesellschaft doppelt erscheinen.
 * Notizen an Einheiten erscheinen bewusst auch am Haus (mit Angabe der Einheit).
 */
const NUR: Record<NotizArt, object> = {
  gesellschaft: { hausId: null, kreditId: null, mieterId: null, dokumentId: null },
  haus: { kreditId: null, mieterId: null, dokumentId: null },
  kredit: { dokumentId: null },
  mieter: { dokumentId: null },
  einheit: { mieterId: null, dokumentId: null },
  dokument: {},
};

/**
 * Notizen, die der Benutzer sehen darf: Sichtbarkeit der Notiz (in `mandantDb`), Daten-Umfang des
 * Bereichs je Objektart und Recht auf den Bereich des Objekts (Kredit: Gesellschaften, Mieter: Mieter …).
 */
export async function ladeNotizen(kontext: Kontext, filter: NotizFilter = {}): Promise<NotizZeile[]> {
  const arten = (Object.keys(NOTIZ_BEREICH) as NotizArt[]).filter((a) => darf(kontext.rechte, NOTIZ_BEREICH[a]) && (!filter.art || filter.art === a) && (!filter.bezug || filter.bezug.art === a));
  if (arten.length === 0) return [];
  // Je Objektart gilt der Ausschnitt ihres Bereichs.
  const jeArt = arten.map((a) => ({ AND: [{ [FELD[a]]: filter.bezug ? filter.bezug.id : { not: null } }, NUR[a], notizUmfang(sichtbarkeitFuer(kontext, NOTIZ_BEREICH[a])) ?? {}] }));
  const zeilen = await kontext.db.notiz.findMany({
    where: {
      OR: jeArt,
      ...(filter.gesellschaftId ? { gesellschaftId: filter.gesellschaftId } : {}),
      ...(filter.suche ? { text: { contains: filter.suche, mode: "insensitive" as const } } : {}),
      ...(filter.nurFaellig ? { faelligAm: { not: null } } : {}),
      ...(filter.erwaehntId ? { erwaehntId: filter.erwaehntId } : {}),
      ...(filter.zahl ? { zahl: filter.zahl } : {}),
      ...(filter.id ? { id: filter.id } : {}),
    },
    // id als zweites Merkmal: bei gleichem Zeitstempel (z. B. Demo-Daten) bleibt die Reihenfolge fest
    orderBy: [{ erstelltAm: "desc" }, { id: "asc" }],
    take: 500,
    select: {
      id: true, text: true, zahl: true, gesellschaftId: true, hausId: true, kreditId: true, mieterId: true, einheitId: true, dokumentId: true,
      faelligAm: true, erledigtAm: true, sichtbarkeit: true, fuerBerichte: true, erstelltVonName: true, erstelltVonId: true, erstelltAm: true,
      gesellschaft: { select: { name: true } },
      haus: { select: { bezeichnung: true } },
      kredit: { select: { bezeichnung: true, bank: true } },
      mieter: { select: { name: true } },
      einheit: { select: { bezeichnung: true } },
      dokument: { select: { titel: true } },
      erwaehnt: { select: { id: true, name: true } },
      aufgabe: { select: { id: true, status: true } },
      gruppen: { select: { gruppe: { select: { name: true } } } },
    },
  });
  return zeilen.map((n) => {
    const b = notizBezug(n);
    const objekt = b?.art === "dokument" ? n.dokument?.titel : b?.art === "mieter" ? n.mieter?.name : b?.art === "einheit" ? [n.einheit?.bezeichnung, n.haus?.bezeichnung].filter(Boolean).join(" · ") : b?.art === "kredit" ? [n.kredit?.bank, n.kredit?.bezeichnung].filter(Boolean).join(" · ") : b?.art === "haus" ? n.haus?.bezeichnung : n.gesellschaft?.name;
    return {
      id: n.id,
      text: n.text,
      zahl: n.zahl,
      art: b?.art ?? null,
      objekt: objekt ?? "–",
      href: b?.href ?? null,
      gesellschaftId: n.gesellschaftId,
      gesellschaft: n.gesellschaft?.name ?? null,
      faelligAm: isoDatum(n.faelligAm),
      erledigtAm: n.erledigtAm,
      sichtbarkeit: n.sichtbarkeit,
      fuerBerichte: n.fuerBerichte,
      gruppen: n.gruppen.map((g) => g.gruppe.name),
      erwaehnt: n.erwaehnt,
      aufgabe: n.aufgabe,
      autor: n.erstelltVonName,
      autorId: n.erstelltVonId,
      erstelltAm: n.erstelltAm,
    };
  });
}

export type EinheitNotizen = { anzahl: number; neueste: { text: string; autor: string; erstelltAm: string } };

/**
 * Notizen je Einheit für die Spalte „Notizen“ (Einheiten, Mieter, Leerstand): Anzahl und neueste Notiz.
 * Gleiche Regeln wie `ladeNotizen` (Sichtbarkeit in `mandantDb`, Recht und Ausschnitt des Bereichs Häuser).
 */
export async function ladeEinheitNotizen(kontext: Kontext, einheitIds: string[]): Promise<Map<string, EinheitNotizen>> {
  const karte = new Map<string, EinheitNotizen>();
  if (einheitIds.length === 0 || !darf(kontext.rechte, NOTIZ_BEREICH.einheit)) return karte;
  const zeilen = await kontext.db.notiz.findMany({
    where: { AND: [{ einheitId: { in: einheitIds } }, notizUmfang(sichtbarkeitFuer(kontext, NOTIZ_BEREICH.einheit)) ?? {}] },
    // id als zweites Merkmal: bei gleichem Zeitstempel (z. B. Demo-Daten) bleibt die Reihenfolge fest
    orderBy: [{ erstelltAm: "desc" }, { id: "asc" }],
    select: { einheitId: true, text: true, erstelltVonName: true, erstelltAm: true },
  });
  for (const n of zeilen) {
    if (!n.einheitId) continue;
    const da = karte.get(n.einheitId);
    if (da) da.anzahl += 1;
    else karte.set(n.einheitId, { anzahl: 1, neueste: { text: n.text, autor: n.erstelltVonName, erstelltAm: n.erstelltAm.toISOString() } });
  }
  return karte;
}

/** Auswahl für das Formular: Gruppen (für die Freigabe) und interne Personen (zum Erwähnen). Nur für interne Benutzer. */
export async function ladeNotizAuswahl(kontext: Kontext) {
  if (!istIntern(kontext.rolle) || kontext.rechte.nurLesen) return null;
  const [gruppen, personen] = await Promise.all([
    kontext.db.benutzergruppe.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    kontext.db.mitgliedschaft.findMany({ where: { rolle: { in: ["ADMIN", "MITARBEITER"] } }, orderBy: { benutzer: { name: "asc" } }, select: { benutzer: { select: { id: true, name: true, aktiv: true } } } }),
  ]);
  return { gruppen, personen: personen.filter((p) => p.benutzer.aktiv).map((p) => ({ id: p.benutzer.id, name: p.benutzer.name })) };
}

/** Offene Notizen mit Fälligkeit für den Fristen-Kalender. */
export async function ladeNotizFristen(kontext: Kontext) {
  const zeilen = await ladeNotizen(kontext, { nurFaellig: true });
  return zeilen.flatMap((n) => (n.faelligAm && !n.erledigtAm && n.aufgabe?.status !== "ERLEDIGT" ? [{ id: n.id, text: n.text, objekt: n.objekt, href: `/notizen?n=${n.id}`, gesellschaftId: n.gesellschaftId ?? "", gesellschaft: n.gesellschaft ?? "", faelligAm: n.faelligAm, autor: n.autor }] : []));
}

/** Name eines Objekts für die Überschrift des Formulars; null, wenn nicht sichtbar. */
export async function ladeNotizObjekt(kontext: Kontext, art: NotizArt, id: string): Promise<{ name: string; href: string } | null> {
  if (!darf(kontext.rechte, NOTIZ_BEREICH[art])) return null;
  const s = sichtbarkeitFuer(kontext, NOTIZ_BEREICH[art]);
  const g = (gid: string | null | undefined) => !gid || s.gesellschaftIds === "alle" || s.gesellschaftIds.includes(gid);
  const h = (hid: string | null | undefined) => !hid || s.hausIds === "alle" || s.hausIds.includes(hid);
  if (art === "gesellschaft") {
    const x = await kontext.db.gesellschaft.findFirst({ where: { id }, select: { name: true } });
    return x && g(id) ? { name: x.name, href: `/gesellschaften/${id}` } : null;
  }
  if (art === "haus") {
    const x = await kontext.db.haus.findFirst({ where: { id }, select: { bezeichnung: true } });
    return x && h(id) ? { name: x.bezeichnung, href: `/haeuser/${id}` } : null;
  }
  if (art === "kredit") {
    const x = await kontext.db.kredit.findFirst({ where: { id }, select: { bezeichnung: true, bank: true, gesellschaftId: true } });
    return x && g(x.gesellschaftId) ? { name: [x.bank, x.bezeichnung].filter(Boolean).join(" · "), href: `/gesellschaften/kredite/${id}` } : null;
  }
  if (art === "einheit") {
    const x = await kontext.db.einheit.findFirst({ where: { id }, select: { bezeichnung: true, hausId: true, haus: { select: { bezeichnung: true } } } });
    return x && h(x.hausId) ? { name: `${x.bezeichnung} · ${x.haus.bezeichnung}`, href: `/haeuser/${x.hausId}#einheit-${id}` } : null;
  }
  if (art === "mieter") {
    const x = await kontext.db.mieter.findFirst({ where: { id }, select: { name: true, mietverhaeltnisse: { select: { einheit: { select: { hausId: true } } } } } });
    if (!x || (s.hausIds !== "alle" && !x.mietverhaeltnisse.some((m) => h(m.einheit.hausId)))) return null;
    return { name: x.name, href: `/mieter/personen/${id}` };
  }
  const x = await kontext.db.dokument.findFirst({ where: { id }, select: { titel: true, gesellschaftId: true, hausId: true } });
  return x && g(x.gesellschaftId) && h(x.hausId) ? { name: x.titel, href: `/import/dokumente/${id}` } : null;
}
