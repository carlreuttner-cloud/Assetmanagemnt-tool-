import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { ansichtStichtag } from "@/lib/stand";
import { alsDbDatum, formatMonat, isoDatum, monatsanfang, monatsNummer, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import { texte, fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import {
  aktuellerRueckstand,
  rueckstandEntwicklung,
  type RueckstandEntwicklung,
  type RueckstandPunkt,
  type RueckstandVergleich,
} from "@/lib/rueckstand";

const zahl = (w: { toString(): string } | null) => (w === null ? null : dezimal(w.toString()));

/**
 * Rückstände je Mietverhältnis laut gespeicherten Mieterlisten bis `bis`.
 * Eine Listenzeile gehört zum Mietverhältnis, wenn Einheit und Mietbeginn passen (Mietbeginn in der
 * Liste unbekannt: Stichtag ab Mietbeginn) – wie bei der Miethistorie für die Kappungsgrenze.
 */
export async function ladeRueckstandsPunkte(
  kontext: Kontext,
  mvs: Array<{ id: string; einheitId: string; beginn: IsoDatum }>,
  bis: IsoDatum,
): Promise<Map<string, RueckstandPunkt[]>> {
  const karte = new Map<string, RueckstandPunkt[]>();
  if (mvs.length === 0) return karte;
  const zeilen = await kontext.db.mieterstandZeile.findMany({
    where: { einheitId: { in: [...new Set(mvs.map((m) => m.einheitId))] }, NOT: { leer: true }, stand: { stichtag: { lte: alsDbDatum(bis) } } },
    select: { einheitId: true, rueckstand: true, beginn: true, stand: { select: { stichtag: true, quelle: true } } },
  });
  const jeEinheit = new Map<string, typeof zeilen>();
  for (const z of zeilen) if (z.einheitId) jeEinheit.set(z.einheitId, [...(jeEinheit.get(z.einheitId) ?? []), z]);
  for (const m of mvs) {
    const punkte: RueckstandPunkt[] = [];
    for (const z of jeEinheit.get(m.einheitId) ?? []) {
      const stichtag = isoDatum(z.stand.stichtag)!;
      const beginn = isoDatum(z.beginn);
      if (stichtag < m.beginn || (beginn !== null && beginn !== m.beginn)) continue;
      punkte.push({ stichtag, betrag: zahl(z.rueckstand), quelle: z.stand.quelle });
    }
    karte.set(m.id, punkte);
  }
  return karte;
}

export interface RueckstandZeile extends RueckstandEntwicklung {
  id: string;
  mieter: { id: string; name: string };
  einheit: { id: string; bezeichnung: string; art: string; hausId: string; haus: string };
  beginn: IsoDatum;
  ende: IsoDatum | null;
  istMiete: Decimal;
}

/**
 * Alle Mietverhältnisse mit Rückstand jetzt oder im Vergleichsmonat (ausgeglichene bleiben sichtbar)
 * in den gewählten Häusern. Kandidaten: Rückstand im Mietverhältnis > 0 oder eine Mieterliste der
 * letzten 14 Monate (bzw. ab dem gewählten Vergleichsmonat) mit Rückstand > 0.
 */
export async function ladeRueckstaende(kontext: Kontext, hausIds: string | { in: string[] } | undefined, vergleich: RueckstandVergleich): Promise<RueckstandZeile[]> {
  const t = texte(kontext.mandant.sprache);
  const standZum = kontext.standZum ?? null;
  const bis = ansichtStichtag(kontext);
  const zurueck = "zurueck" in vergleich ? vergleich.zurueck : 0;
  let ab = monatsanfang(monatsNummer(bis) - Math.max(12, zurueck) - 2);
  if ("monat" in vergleich && vergleich.monat < ab) ab = monatsanfang(monatsNummer(vergleich.monat));
  const kandidaten = await kontext.db.mieterstandZeile.findMany({
    where: { rueckstand: { gt: 0 }, einheitId: { not: null }, stand: { hausId: hausIds, stichtag: { gte: alsDbDatum(ab), lte: alsDbDatum(bis) } } },
    select: { einheitId: true },
    distinct: ["einheitId"],
  });
  const einheitIds = kandidaten.map((k) => k.einheitId!).filter(Boolean);
  const mvs = await kontext.db.mietverhaeltnis.findMany({
    where: {
      einheit: { hausId: hausIds },
      OR: [...(standZum ? [] : [{ rueckstand: { gt: 0 } }]), ...(einheitIds.length ? [{ einheitId: { in: einheitIds } }] : [])],
    },
    select: {
      id: true,
      beginn: true,
      ende: true,
      istMiete: true,
      sollMiete: true,
      rueckstand: true,
      rueckstandStichtag: true,
      einheitId: true,
      mieter: { select: { id: true, name: true } },
      einheit: { select: { id: true, bezeichnung: true, art: true, hausId: true, haus: { select: { bezeichnung: true } } } },
    },
  });
  if (mvs.length === 0) return [];
  const punkte = await ladeRueckstandsPunkte(kontext, mvs.map((m) => ({ id: m.id, einheitId: m.einheitId, beginn: isoDatum(m.beginn)! })), bis);
  const zeilen: RueckstandZeile[] = [];
  for (const m of mvs) {
    const beginn = isoDatum(m.beginn)!;
    const istMiete = dezimal(m.istMiete.toString());
    const p = punkte.get(m.id) ?? [];
    const aktuell = aktuellerRueckstand({ rueckstand: dezimal(m.rueckstand.toString()), rueckstandStichtag: isoDatum(m.rueckstandStichtag) }, p, standZum, t.rueckstaende.quelleStammdaten);
    const e = rueckstandEntwicklung({ beginn, istMiete, sollMiete: dezimal(m.sollMiete.toString()), aktuell, punkte: p, vergleich });
    if (e.entwicklung === "keiner") continue;
    zeilen.push({
      ...e,
      id: m.id,
      mieter: m.mieter,
      einheit: { id: m.einheit.id, bezeichnung: m.einheit.bezeichnung, art: m.einheit.art, hausId: m.einheit.hausId, haus: m.einheit.haus.bezeichnung },
      beginn,
      ende: isoDatum(m.ende),
      istMiete,
    });
  }
  return zeilen;
}

/** Entwicklung zum Vormonat für einzelne Mietverhältnisse (Fristen-Warnung, Anfrage an die Hausverwaltung, Detailseite). */
export async function ladeEntwicklungen(
  kontext: Kontext,
  mvs: Array<{ id: string; einheitId: string; beginn: IsoDatum; istMiete: Decimal; sollMiete?: Decimal; rueckstand: Decimal; rueckstandStichtag: IsoDatum | null }>,
  vergleich: RueckstandVergleich = { zurueck: 1 },
): Promise<Map<string, RueckstandEntwicklung>> {
  const t = texte(kontext.mandant.sprache);
  const standZum = kontext.standZum ?? null;
  const punkte = await ladeRueckstandsPunkte(kontext, mvs, ansichtStichtag(kontext));
  return new Map(
    mvs.map((m) => {
      const p = punkte.get(m.id) ?? [];
      const aktuell = aktuellerRueckstand(m, p, standZum, t.rueckstaende.quelleStammdaten);
      return [m.id, rueckstandEntwicklung({ beginn: m.beginn, istMiete: m.istMiete, sollMiete: m.sollMiete, aktuell, punkte: p, vergleich })] as const;
    }),
  );
}

/** Grund für einen fehlenden Vergleichswert als Satz. */
export function vergleichGrundText(e: RueckstandEntwicklung, beginn: IsoDatum, t: Texte, f: Formatierer): string {
  const tr = t.rueckstaende;
  const monat = e.vergleichMonat ? formatMonat(e.vergleichMonat, f.sprache) : "–";
  if (e.aktuell.betrag === null) return tr.gruende.aktuellUnbekannt;
  switch (e.vergleichGrund) {
    case "keineListe":
      return fuelle(tr.gruende.keineListe, { monat });
    case "ohneRueckstand":
      return fuelle(tr.gruende.ohneRueckstand, { monat });
    case "vorMietbeginn":
      return fuelle(tr.gruende.vorMietbeginn, { beginn: f.datum(beginn) });
    case "aktuellOhneStichtag":
      return tr.gruende.aktuellOhneStichtag;
    default:
      return "";
  }
}

const mitVorzeichen = (d: Decimal, text: string) => (d.greaterThan(0) ? `+${text}` : text);

/** Kurzer Satz zur Entwicklung zum Vormonat (für Warnung und Anfrage an die Hausverwaltung). */
export function entwicklungText(e: RueckstandEntwicklung, beginn: IsoDatum, t: Texte, f: Formatierer): string {
  const tr = t.rueckstaende;
  if (e.vergleich.betrag === null || e.veraenderung === null) return fuelle(tr.entwicklungText.unbekannt, { grund: vergleichGrundText(e, beginn, t, f) });
  const datum = f.datum(e.vergleich.stichtag);
  if (e.entwicklung === "neu") return fuelle(tr.entwicklungText.neu, { datum, vergleich: f.betrag(e.vergleich.betrag) });
  return fuelle(tr.entwicklungText.liste, {
    datum,
    vergleich: f.betrag(e.vergleich.betrag),
    entwicklung: tr.entwicklungen[e.entwicklung],
    veraenderung: mitVorzeichen(e.veraenderung, f.betrag(e.veraenderung)),
    monatsmieten: e.veraenderungMonatsmieten ? mitVorzeichen(e.veraenderungMonatsmieten, f.faktor(e.veraenderungMonatsmieten, 1)) : tr.unbekannt,
  });
}

/**
 * Summe der Rückstände je Haus laut der Mieterliste des Vormonats (Monat vor der neuesten vollständigen
 * Liste bis `bis`). Fehlt die Liste oder hat sie keine Rückstandsangaben: Summe unbekannt (null).
 */
export async function ladeVormonatJeHaus(kontext: Kontext, hausIds: string[], bis: IsoDatum): Promise<Map<string, { summe: Decimal | null; stichtag: IsoDatum | null }>> {
  const karte = new Map<string, { summe: Decimal | null; stichtag: IsoDatum | null }>();
  if (hausIds.length === 0) return karte;
  const staende = await kontext.db.mieterstand.findMany({
    where: { hausId: { in: hausIds }, art: "VOLLSTAENDIG", stichtag: { lte: alsDbDatum(bis) } },
    orderBy: [{ stichtag: "desc" }, { erstelltAm: "desc" }],
    select: { id: true, hausId: true, stichtag: true },
  });
  const gewaehlt = new Map<string, { id: string; stichtag: IsoDatum } | null>();
  for (const h of hausIds) {
    const eigene = staende.filter((s) => s.hausId === h);
    if (!eigene.length) continue;
    const ziel = monatsNummer(isoDatum(eigene[0].stichtag)!) - 1;
    const vor = eigene.find((s) => monatsNummer(isoDatum(s.stichtag)!) === ziel);
    gewaehlt.set(h, vor ? { id: vor.id, stichtag: isoDatum(vor.stichtag)! } : null);
    if (!vor) karte.set(h, { summe: null, stichtag: null });
  }
  const ids = [...gewaehlt.values()].filter((x): x is { id: string; stichtag: IsoDatum } => !!x).map((x) => x.id);
  if (ids.length) {
    const summen = await kontext.db.mieterstandZeile.groupBy({ by: ["standId"], where: { standId: { in: ids } }, _sum: { rueckstand: true }, _count: { rueckstand: true } });
    for (const [h, s] of gewaehlt) {
      if (!s) continue;
      const g = summen.find((x) => x.standId === s.id);
      karte.set(h, { summe: g && g._count.rueckstand > 0 ? dezimal((g._sum.rueckstand ?? 0).toString()) : null, stichtag: s.stichtag });
    }
  }
  return karte;
}
