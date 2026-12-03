import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import { kontosummen } from "@/lib/kapitalkonto";
import { hausSummen, verkehrswertEintragAm } from "@/lib/kennzahlen";
import { restschuldNachweis } from "@/lib/kredit";
import { jahresNettokaltmiete } from "@/lib/miete";
import { rechneNav, type Basiswert, type Bemessung, type GebuehrRegel, type NavErgebnis } from "@/lib/gebuehren";
import { rechneWaterfall, type WaterfallErgebnis } from "@/lib/waterfall";
import { erlaubt, ladeRechengrundlage } from "./portfolio";

const NULL = dezimal(0);

type Grundlage = Awaited<ReturnType<typeof ladeRechengrundlage>>;

/** Auswahl der Gesellschaftsdaten für NAV, Gebühren und Promote (Häuser nur im sichtbaren Umfang). */
const gesellschaftAuswahl = (sicht: Grundlage["sicht"]) =>
  ({
    id: true,
    name: true,
    waterfallvertrag: true,
    haeuser: {
      where: { id: erlaubt(sicht.hausIds) },
      orderBy: { bezeichnung: "asc" },
      select: { id: true, bezeichnung: true, verkehrswerte: { select: { stichtag: true, wert: true, quelle: true } } },
    },
    kontostaende: { select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true } },
    gesellschafter: { orderBy: { name: "asc" }, select: { id: true, name: true, beteiligungProzent: true, gewinnanteilProzent: true, bewegungen: { select: { art: true, datum: true, betrag: true } } } },
    gebuehrenregeln: { orderBy: [{ art: "asc" }, { gueltigAb: "asc" }] },
  }) satisfies Prisma.GesellschaftSelect;

/** Lädt alles, was NAV, Gebühren und Promote einer Gesellschaft brauchen (nur sichtbare Daten). */
export async function ladeGebuehrenGrundlage(kontext: Kontext, gesellschaftId: string) {
  const grundlage = await ladeRechengrundlage(kontext, { gesellschaftId });
  const g = await kontext.db.gesellschaft.findFirst({
    where: { id: erlaubt(grundlage.sicht.gesellschaftIds, gesellschaftId) },
    select: gesellschaftAuswahl(grundlage.sicht),
  });
  return g ? baueGebuehrenGrundlage(g, grundlage) : null;
}

/**
 * Dasselbe für mehrere Gesellschaften mit zwei Abfragen statt zwei je Gesellschaft (z. B. Beteiligte:
 * vorher rund 20 Abfragen je Gesellschaft). Ergebnis je Gesellschaft wie `ladeGebuehrenGrundlage`.
 */
export async function ladeGebuehrenGrundlagen(kontext: Kontext, gesellschaftIds: string[]) {
  const grundlage = await ladeRechengrundlage(kontext);
  const sichtbar = grundlage.sicht.gesellschaftIds;
  const ids = sichtbar === "alle" ? gesellschaftIds : gesellschaftIds.filter((id) => sichtbar.includes(id));
  const gesellschaften = ids.length ? await kontext.db.gesellschaft.findMany({ where: { id: { in: ids } }, select: gesellschaftAuswahl(grundlage.sicht) }) : [];
  return new Map(gesellschaften.map((g) => [g.id, baueGebuehrenGrundlage(g, grundlage)]));
}

type GesellschaftZeile = Prisma.GesellschaftGetPayload<{ select: ReturnType<typeof gesellschaftAuswahl> }>;

function baueGebuehrenGrundlage(g: GesellschaftZeile, grundlage: Grundlage) {

  const haeuser = g.haeuser.map((h) => ({ id: h.id, name: h.bezeichnung, verkehrswerte: h.verkehrswerte.map((v) => ({ stichtag: isoDatum(v.stichtag), wert: dezimal(v.wert), quelle: v.quelle })) }));
  const hausDaten = grundlage.haeuser.filter((h) => h.gesellschaftId === g.id);
  const kredite = grundlage.kredite.filter((k) => k.gesellschaftId === g.id);
  const konten = g.kontostaende.map((k) => ({ id: k.id, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle }));
  const gesellschafter = g.gesellschafter.map((gs) => ({
    id: gs.id,
    name: gs.name,
    beteiligungProzent: gs.beteiligungProzent === null ? null : dezimal(gs.beteiligungProzent),
    gewinnanteilProzent: gs.gewinnanteilProzent === null ? null : dezimal(gs.gewinnanteilProzent),
    bewegungen: gs.bewegungen.map((b) => ({ art: b.art, datum: isoDatum(b.datum), betrag: dezimal(b.betrag) })),
  }));
  const regeln: Array<GebuehrRegel & { empfaenger: string | null; quelle: string; notiz: string | null }> = g.gebuehrenregeln.map((r) => ({
    id: r.id,
    bezeichnung: r.bezeichnung,
    art: r.art,
    bemessung: r.bemessung,
    satzProzent: r.satzProzent === null ? null : dezimal(r.satzProzent),
    festbetragJahr: r.festbetragJahr === null ? null : dezimal(r.festbetragJahr),
    gueltigAb: isoDatum(r.gueltigAb),
    gueltigBis: isoDatum(r.gueltigBis),
    abrechnung: r.abrechnung,
    empfaenger: r.empfaenger,
    quelle: r.quelle,
    notiz: r.notiz,
  }));

  function navAm(stichtag: IsoDatum): NavErgebnis {
    return rechneNav({
      stichtag,
      haeuser: haeuser.map((h) => {
        const v = verkehrswertEintragAm(h, stichtag);
        const quelle = v ? (h.verkehrswerte.find((x) => x.stichtag === v.stichtag)?.quelle ?? null) : null;
        return { id: h.id, name: h.name, verkehrswert: v ? { ...v, quelle } : null };
      }),
      kredite: kredite.map((k) => {
        const n = restschuldNachweis(k, stichtag);
        return { id: k.id, name: k.bezeichnung, restschuld: n ? { betrag: n.betrag, stichtag: n.stichtag, quelle: n.quelleText ?? n.quelle } : null };
      }),
      guthaben: kredite.flatMap((k) => {
        let best: { betrag: Decimal; stichtag: IsoDatum; quelle: string | null } | null = null;
        for (const s of k.salden ?? []) {
          if (s.art !== "GUTHABEN" || s.status !== "BELEGT" || !s.stichtag || s.stichtag > stichtag) continue;
          if (!best || s.stichtag > best.stichtag) best = { betrag: s.betrag, stichtag: s.stichtag, quelle: s.quelleText ?? s.quelle };
        }
        return best ? [{ id: k.id, name: k.bezeichnung, ...best }] : [];
      }),
      konten: [...new Set(konten.map((k) => k.konto))].flatMap((konto) => {
        const stand = konten.filter((k) => k.konto === konto && k.stichtag <= stichtag).sort((a, b) => b.stichtag.localeCompare(a.stichtag))[0];
        return stand ? [{ id: stand.id, name: konto, betrag: stand.betrag, stichtag: stand.stichtag, quelle: stand.quelle }] : [];
      }),
    });
  }

  /** Waterfall bei Verkauf aller Häuser zu Verkehrswerten, ohne Verkaufskosten und Steuern (Bewertungsannahme). */
  /**
   * Verkaufs-Waterfall zum Stichtag. `ohneKosten`: ausdrücklich angenommener Verkauf ohne Verkaufskosten,
   * Vorfälligkeit und Steuern (z. B. „Erwartet bei Exit“ unter Beteiligte, dort als Annahme genannt);
   * sonst bleiben diese Posten unbekannt.
   */
  function waterfallAm(stichtag: IsoDatum, { ohneKosten = false }: { ohneKosten?: boolean } = {}): WaterfallErgebnis {
    const v = g.waterfallvertrag;
    const annahme = ohneKosten ? dezimal(0) : NULL;
    return rechneWaterfall({
      datum: stichtag,
      verkaeufe: haeuser.map((h) => ({ hausId: h.id, name: h.name, preis: verkehrswertEintragAm(h, stichtag)?.wert ?? null, preisAnnahme: true })),
      verkaufskostenProzent: annahme,
      kredite: kredite.map((k) => {
        const n = restschuldNachweis(k, stichtag);
        return {
          id: k.id,
          name: k.bezeichnung,
          anteilProzent: dezimal(100),
          restschuld: n?.betrag ?? null,
          restschuldStichtag: n?.stichtag ?? null,
          vorfaelligkeit: annahme,
          art: k.kreditart ?? "BANK",
          rang: k.rang ?? null,
          gesellschafterId: k.gesellschafterId ?? null,
        };
      }),
      steuern: annahme,
      gesellschafter: gesellschafter.map((gs) => ({ id: gs.id, name: gs.name, gewinnanteilProzent: gs.gewinnanteilProzent, bewegungen: gs.bewegungen })),
      vertrag: v ? { vorzugsrenditeProzent: dezimal(v.vorzugsrenditeProzent), verzinsung: v.verzinsung, ausschuettungenAnrechnen: v.ausschuettungenAnrechnen } : null,
    });
  }

  function basisAm(bemessung: Bemessung, stichtag: IsoDatum): Basiswert {
    if (bemessung === "NAV") {
      const n = navAm(stichtag);
      return { wert: n.nav, stichtag, unvollstaendig: !n.vollstaendig };
    }
    if (bemessung === "VERKEHRSWERT") {
      const werte = haeuser.map((h) => verkehrswertEintragAm(h, stichtag));
      const bekannt = werte.filter((w) => w !== null);
      if (bekannt.length === 0) return { wert: null, stichtag: null, unvollstaendig: false };
      return { wert: bekannt.reduce((s, w) => s.plus(w!.wert), NULL), stichtag: bekannt.map((w) => w!.stichtag).sort().at(-1)!, unvollstaendig: bekannt.length < werte.length };
    }
    if (bemessung === "EINGEZAHLTES_KAPITAL") {
      if (gesellschafter.length === 0) return { wert: null, stichtag: null, unvollstaendig: false };
      const summen = gesellschafter.map((gs) => kontosummen(gs.bewegungen, stichtag));
      return { wert: summen.reduce((s, k) => s.plus(k.nettoEinlagen), NULL), stichtag, unvollstaendig: summen.some((k) => k.ohneDatum > 0) };
    }
    if (bemessung === "SOLLMIETE_JAHR") {
      if (hausDaten.length === 0) return { wert: null, stichtag: null, unvollstaendig: false };
      const monat = hausDaten.reduce((s, h) => s.plus(hausSummen(h, stichtag).sollMonat), NULL);
      return { wert: jahresNettokaltmiete(monat), stichtag, unvollstaendig: false };
    }
    return { wert: null, stichtag: null, unvollstaendig: false };
  }

  return { gesellschaft: { id: g.id, name: g.name, waterfallvertrag: g.waterfallvertrag }, haeuser, gesellschafter, regeln, navAm, waterfallAm, basisAm };
}

/**
 * NAV je sichtbarer Gesellschaft zum Stichtag (gleiche Regeln wie `navAm`), mit einer Abfrage für alle
 * Gesellschaften. Für die Investorenrendite „inkl. NAV“.
 */
export async function ladeNavJeGesellschaft(kontext: Kontext, stichtag: IsoDatum): Promise<Map<string, NavErgebnis>> {
  const grundlage = await ladeRechengrundlage(kontext, { bereich: true });
  const hausIds = grundlage.haeuser.map((h) => h.id);
  const gesellschaftIds = [...new Set([...grundlage.haeuser.map((h) => h.gesellschaftId), ...grundlage.kredite.map((k) => k.gesellschaftId)])];
  const [haeuser, konten] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: { in: hausIds } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, gesellschaftId: true, verkehrswerte: { select: { stichtag: true, wert: true, quelle: true } } } }),
    kontext.db.bankkontostand.findMany({ where: { gesellschaftId: { in: gesellschaftIds } }, select: { id: true, gesellschaftId: true, konto: true, stichtag: true, betrag: true, quelle: true } }),
  ]);
  const ergebnis = new Map<string, NavErgebnis>();
  for (const gid of gesellschaftIds) {
    const kredite = grundlage.kredite.filter((k) => k.gesellschaftId === gid);
    const kt = konten.filter((k) => k.gesellschaftId === gid && isoDatum(k.stichtag)! <= stichtag);
    ergebnis.set(
      gid,
      rechneNav({
        stichtag,
        haeuser: haeuser
          .filter((h) => h.gesellschaftId === gid)
          .map((h) => {
            const werte = h.verkehrswerte.map((v) => ({ stichtag: isoDatum(v.stichtag)!, wert: dezimal(v.wert), quelle: v.quelle }));
            const v = verkehrswertEintragAm({ verkehrswerte: werte }, stichtag);
            return { id: h.id, name: h.bezeichnung, verkehrswert: v ? { ...v, quelle: werte.find((x) => x.stichtag === v.stichtag)?.quelle ?? null } : null };
          }),
        kredite: kredite.map((k) => {
          const n = restschuldNachweis(k, stichtag);
          return { id: k.id, name: k.bezeichnung, restschuld: n ? { betrag: n.betrag, stichtag: n.stichtag, quelle: n.quelleText ?? n.quelle } : null };
        }),
        guthaben: kredite.flatMap((k) => {
          let best: { betrag: Decimal; stichtag: IsoDatum; quelle: string | null } | null = null;
          for (const s of k.salden ?? []) {
            if (s.art !== "GUTHABEN" || s.status !== "BELEGT" || !s.stichtag || s.stichtag > stichtag) continue;
            if (!best || s.stichtag > best.stichtag) best = { betrag: s.betrag, stichtag: s.stichtag, quelle: s.quelleText ?? s.quelle };
          }
          return best ? [{ id: k.id, name: k.bezeichnung, ...best }] : [];
        }),
        konten: [...new Set(kt.map((k) => k.konto))].map((konto) => {
          const stand = kt.filter((k) => k.konto === konto).sort((a, b) => b.stichtag.getTime() - a.stichtag.getTime())[0];
          return { id: stand.id, name: konto, betrag: dezimal(stand.betrag), stichtag: isoDatum(stand.stichtag)!, quelle: stand.quelle };
        }),
      }),
    );
  }
  return ergebnis;
}
