import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf, type Bereich } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { zuText } from "@/lib/geld";
import { FELDER, type GepruefteAuslese, type VertragsArt } from "@/lib/vertragsauslese";
import { erlaubt } from "./portfolio";
import { versicherungFilter } from "./versicherungen";

export type Vertragsziel = { art: VertragsArt; id: string };

/** Bereich, dessen Rechte für die Vertragsart gelten. */
export const AUSLESE_BEREICH: Record<VertragsArt, Bereich> = { MIETVERTRAG: "mieter", KREDITVERTRAG: "gesellschaften", GUTACHTEN: "haeuser", VERSICHERUNG: "haeuser" };

/** Darf der Benutzer auslesen (KI und Bearbeiten des Vertrags)? */
export function darfAuslesen(kontext: Kontext, art: VertragsArt) {
  return darf(kontext.rechte, "kiAssistent", "schreiben") && darf(kontext.rechte, AUSLESE_BEREICH[art], "schreiben");
}

/**
 * Prüft, ob der Vertrag (Mietverhältnis oder Kredit) sichtbar ist, und liefert die gespeicherten
 * Werte der Felder mit eigener Spalte als Text (Datum JJJJ-MM-TT, Zahlen mit Punkt; null = leer).
 */
export async function ladeVertrag(kontext: Kontext, ziel: Vertragsziel): Promise<{ titel: string; href: string; hausId?: string; werte: Record<string, string | null> } | null> {
  const { db } = kontext;
  const sicht = await sichtbarkeit(kontext);
  if (ziel.art === "MIETVERTRAG") {
    const mv = await db.mietverhaeltnis.findFirst({
      where: { id: ziel.id, einheit: { hausId: erlaubt(sicht.hausIds) } },
      select: { id: true, beginn: true, ende: true, einheit: { select: { bezeichnung: true, haus: { select: { bezeichnung: true } } } } },
    });
    if (!mv) return null;
    return { titel: `${mv.einheit.haus.bezeichnung} · ${mv.einheit.bezeichnung}`, href: `/mieter/vertraege/${mv.id}`, werte: { beginn: isoDatum(mv.beginn), ende: isoDatum(mv.ende) } };
  }
  if (ziel.art === "GUTACHTEN") {
    const g = await db.gutachten.findFirst({
      where: { id: ziel.id, hausId: erlaubt(sicht.hausIds) },
      select: { id: true, hausId: true, stichtag: true, gutachter: true, verkehrswert: true, bodenwert: true, gebaeudewert: true, ertragswert: true, sachwert: true, rohertragJahr: true, reinertragJahr: true, liegenschaftszins: true, haus: { select: { bezeichnung: true } } },
    });
    if (!g) return null;
    return {
      titel: `${g.haus.bezeichnung} · ${isoDatum(g.stichtag)}${g.gutachter ? ` · ${g.gutachter}` : ""}`,
      href: `/haeuser/${g.hausId}/gutachten/${g.id}`,
      hausId: g.hausId,
      werte: {
        verkehrswert: zuText(g.verkehrswert),
        bodenwert: zuText(g.bodenwert),
        gebaeudewert: zuText(g.gebaeudewert),
        ertragswert: zuText(g.ertragswert),
        sachwert: zuText(g.sachwert),
        rohertragJahr: zuText(g.rohertragJahr),
        reinertragJahr: zuText(g.reinertragJahr),
        liegenschaftszins: zuText(g.liegenschaftszins),
      },
    };
  }
  if (ziel.art === "VERSICHERUNG") {
    const v = await db.versicherung.findFirst({
      where: { AND: [{ id: ziel.id }, versicherungFilter(sicht)] },
      select: {
        id: true, art: true, versicherer: true, policennummer: true, versicherungsnehmer: true, beginn: true, ablauf: true, kuendigungsfristMonate: true, versicherungssumme: true,
        wert1914: true, anpassungsfaktor: true, selbstbehalt: true, jahrespraemie: true, mietausfallMonate: true, hausId: true, haus: { select: { bezeichnung: true } }, gesellschaft: { select: { name: true } },
      },
    });
    if (!v) return null;
    return {
      titel: `${v.haus?.bezeichnung ?? v.gesellschaft.name} · ${v.versicherer}${v.policennummer ? ` · ${v.policennummer}` : ""}`,
      href: `/versicherungen/${v.id}`,
      hausId: v.hausId ?? undefined,
      werte: {
        versicherer: v.versicherer,
        policennummer: v.policennummer,
        versicherungsnehmer: v.versicherungsnehmer,
        versicherungsbeginn: isoDatum(v.beginn),
        versicherungsablauf: isoDatum(v.ablauf),
        kuendigungsfristMonate: v.kuendigungsfristMonate === null ? null : String(v.kuendigungsfristMonate),
        versicherungssumme: zuText(v.versicherungssumme),
        wert1914: zuText(v.wert1914),
        anpassungsfaktor: zuText(v.anpassungsfaktor),
        selbstbehalt: zuText(v.selbstbehalt),
        jahrespraemie: zuText(v.jahrespraemie),
        mietausfallMonate: v.mietausfallMonate === null ? null : String(v.mietausfallMonate),
      },
    };
  }
  const k = await db.kredit.findFirst({
    where: { id: ziel.id, gesellschaftId: erlaubt(sicht.gesellschaftIds) },
    select: { id: true, bezeichnung: true, ursprungsbetrag: true, sollzins: true, referenzzins: true, marge: true, zinsbindungBis: true, laufzeitBis: true },
  });
  if (!k) return null;
  return {
    titel: k.bezeichnung,
    href: `/gesellschaften/kredite/${k.id}`,
    werte: {
      ursprungsbetrag: zuText(k.ursprungsbetrag),
      sollzins: zuText(k.sollzins),
      referenzzins: k.referenzzins,
      marge: zuText(k.marge),
      zinsbindungBis: isoDatum(k.zinsbindungBis),
      laufzeitBis: isoDatum(k.laufzeitBis),
    },
  };
}

/** Bezug der Auslesen und Angaben auf den Vertrag bzw. das Gutachten. */
export const bezugFeld = (ziel: Vertragsziel): { mietverhaeltnisId: string } | { kreditId: string } | { gutachtenId: string } | { versicherungId: string } =>
  ziel.art === "MIETVERTRAG"
    ? { mietverhaeltnisId: ziel.id }
    : ziel.art === "KREDITVERTRAG"
      ? { kreditId: ziel.id }
      : ziel.art === "VERSICHERUNG"
        ? { versicherungId: ziel.id }
        : { gutachtenId: ziel.id };

/**
 * Dokumente, die ausgelesen werden können: beim Vertrag die verknüpften Dokumente, beim Gutachten
 * die Dokumente des Hauses (Gutachten liegen als Hausdokument ab).
 */
export async function dokumentBezug(kontext: Kontext, ziel: Vertragsziel): Promise<{ mietverhaeltnisId: string } | { kreditId: string } | { hausId: string } | { versicherungId: string } | null> {
  if (ziel.art === "MIETVERTRAG") return { mietverhaeltnisId: ziel.id };
  if (ziel.art === "KREDITVERTRAG") return { kreditId: ziel.id };
  // Police: die mit der Police verknüpften Dokumente (Police, Nachträge)
  if (ziel.art === "VERSICHERUNG") return { versicherungId: ziel.id };
  const g = await kontext.db.gutachten.findFirst({ where: { id: ziel.id }, select: { hausId: true } });
  return g ? { hausId: g.hausId } : null;
}

/** Karte auf der Vertragsseite: verknüpfte Dokumente, bestätigte Angaben mit Quelle, bisherige Läufe. */
export async function ladeVertragsangaben(kontext: Kontext, ziel: Vertragsziel) {
  const { db } = kontext;
  const dokBezug = (await dokumentBezug(kontext, ziel)) ?? { id: "-" };
  const [dokumente, angaben, laeufe] = await Promise.all([
    db.dokument.findMany({
      where: dokBezug,
      orderBy: { erstelltAm: "desc" },
      select: { id: true, titel: true, kategorie: true, seitenAnzahl: true, textQuelle: true },
    }),
    db.vertragsangabe.findMany({
      where: bezugFeld(ziel),
      select: { id: true, feld: true, wert: true, seite: true, zitat: true, bestaetigtAm: true, dokument: { select: { id: true, titel: true } }, bestaetigtVon: { select: { name: true } } },
    }),
    db.vertragsauslese.findMany({
      where: bezugFeld(ziel),
      orderBy: { erstelltAm: "desc" },
      take: 10,
      select: { id: true, erstelltAm: true, status: true, modell: true, dokument: { select: { titel: true } }, _count: { select: { angaben: true } } },
    }),
  ]);
  const reihenfolge = FELDER[ziel.art].map((f) => f.feld);
  angaben.sort((a, b) => reihenfolge.indexOf(a.feld) - reihenfolge.indexOf(b.feld));
  return { dokumente: dokumente.map((d) => ({ ...d, mitText: d.textQuelle !== null && d.textQuelle !== "KEINE" })), angaben, laeufe };
}

/** Eine Auslese mit Vertrag, Dokument und den gespeicherten Werten; null, wenn nicht sichtbar. */
export async function ladeAuslese(kontext: Kontext, id: string) {
  const { db } = kontext;
  const a = await db.vertragsauslese.findFirst({
    where: { id },
    select: {
      id: true,
      art: true,
      status: true,
      modell: true,
      fehler: true,
      ergebnis: true,
      erstelltAm: true,
      dokumentId: true,
      mietverhaeltnisId: true,
      kreditId: true,
      gutachtenId: true,
      versicherungId: true,
      benutzer: { select: { name: true } },
      angaben: { select: { feld: true } },
    },
  });
  if (!a) return null;
  const ziel: Vertragsziel = { art: a.art, id: (a.art === "MIETVERTRAG" ? a.mietverhaeltnisId : a.art === "KREDITVERTRAG" ? a.kreditId : a.art === "VERSICHERUNG" ? a.versicherungId : a.gutachtenId) ?? "" };
  // Dokument über die gefilterte Tabelle laden: Dokumenttyp-Rechte gelten auch hier.
  const [vertrag, dokument, angaben, covenants] = await Promise.all([
    ladeVertrag(kontext, ziel),
    db.dokument.findFirst({ where: { id: a.dokumentId }, select: { id: true, titel: true } }),
    db.vertragsangabe.findMany({ where: bezugFeld(ziel), select: { feld: true, wert: true } }),
    a.kreditId ? db.covenant.findMany({ where: { kreditId: a.kreditId }, select: { kennzahl: true, vergleich: true, schwellenwert: true } }) : Promise.resolve([]),
  ]);
  if (!vertrag || !dokument) return null;
  const werte = { ...Object.fromEntries(angaben.map((x) => [x.feld, x.wert])), ...Object.fromEntries(Object.entries(vertrag.werte).filter(([, v]) => v !== null)) } as Record<string, string | null>;
  return {
    auslese: { ...a, ergebnis: a.ergebnis as unknown as GepruefteAuslese | null },
    ziel,
    vertrag: { ...vertrag, werte },
    dokument,
    uebernommen: a.angaben.map((x) => x.feld),
    covenants: covenants.map((c) => ({ kennzahl: c.kennzahl.toUpperCase(), vergleich: c.vergleich, schwellenwert: zuText(c.schwellenwert) })),
  };
}
