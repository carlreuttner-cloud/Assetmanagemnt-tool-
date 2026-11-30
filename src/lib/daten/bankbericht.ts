import "server-only";
import { texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { erstelleBankbericht, type BankberichtEingabe } from "@/lib/bankbericht";
import type { BerichtInhalt } from "@/lib/bericht";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { ladeRechengrundlage } from "./portfolio";
import { sicherheitFilter } from "./sicherheiten";

/**
 * Rechnet den Bankbericht für eine sichtbare Gesellschaft oder einen sichtbaren Kredit zum Stichtag.
 * null, wenn der Umfang nicht sichtbar ist. Alle Daten kommen aus `kontext.db` (Mandant, Rechte).
 */
export async function baueBankbericht(kontext: Kontext, umfang: { gesellschaftId: string } | { kreditId: string }, stichtag: IsoDatum): Promise<BerichtInhalt | null> {
  const { db } = kontext;
  const grundlage = await ladeRechengrundlage(kontext);
  let hausIds: Set<string>;
  let kreditIds: Set<string>;
  let name: string;
  let gesellschaftIds: string[];

  if ("kreditId" in umfang) {
    const kredit = grundlage.kredite.find((k) => k.id === umfang.kreditId);
    if (!kredit) return null;
    hausIds = new Set(kredit.haeuser.map((x) => x.hausId).filter((id) => grundlage.haeuser.some((h) => h.id === id)));
    kreditIds = new Set(grundlage.kredite.filter((k) => k.id === kredit.id || k.haeuser.some((x) => hausIds.has(x.hausId))).map((k) => k.id));
    const meta = await db.kredit.findFirst({ where: { id: kredit.id }, select: { bezeichnung: true, kreditnummer: true } });
    name = [meta?.bezeichnung ?? kredit.bezeichnung, meta?.kreditnummer].filter(Boolean).join(" · ");
    gesellschaftIds = [...new Set([kredit.gesellschaftId, ...grundlage.haeuser.filter((h) => hausIds.has(h.id)).map((h) => h.gesellschaftId)])];
  } else {
    const sichtbar = grundlage.sicht.gesellschaftIds === "alle" || grundlage.sicht.gesellschaftIds.includes(umfang.gesellschaftId);
    if (!sichtbar) return null;
    const g = await db.gesellschaft.findFirst({ where: { id: umfang.gesellschaftId }, select: { name: true } });
    if (!g) return null;
    name = g.name;
    hausIds = new Set(grundlage.haeuser.filter((h) => h.gesellschaftId === umfang.gesellschaftId).map((h) => h.id));
    kreditIds = new Set(grundlage.kredite.filter((k) => k.gesellschaftId === umfang.gesellschaftId).map((k) => k.id));
    gesellschaftIds = [umfang.gesellschaftId];
  }

  const [haeuser, einheiten, kredite, verkehrswerte, gutachten, sicherheiten, konten, gesellschaften] = await Promise.all([
    db.haus.findMany({ where: { id: { in: [...hausIds] } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, strasse: true, plz: true, ort: true, kaufdatum: true, gesellschaft: { select: { name: true } } } }),
    db.einheit.findMany({
      where: { hausId: { in: [...hausIds] } },
      orderBy: { bezeichnung: "asc" },
      select: {
        id: true,
        hausId: true,
        bezeichnung: true,
        lage: true,
        art: true,
        flaeche: true,
        erwarteteMiete: true,
        mietverhaeltnisse: { select: { beginn: true, ende: true, istMiete: true, sollMiete: true, rueckstand: true, rueckstandStichtag: true, mieter: { select: { name: true } } } },
      },
    }),
    db.kredit.findMany({ where: { id: { in: [...kreditIds] } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, bank: true, kreditnummer: true, covenants: { orderBy: [{ folge: "asc" }, { kennzahl: "asc" }] } } }),
    db.verkehrswert.findMany({ where: { hausId: { in: [...hausIds] } }, select: { hausId: true, stichtag: true, wert: true, quelle: true } }),
    db.gutachten.findMany({ where: { hausId: { in: [...hausIds] } }, select: { hausId: true, stichtag: true, gutachter: true, verfahren: true, anlass: true, verkehrswert: true, ertragswert: true, bodenwert: true } }),
    db.sicherheit.findMany({
      where: {
        AND: [
          sicherheitFilter(grundlage.sicht),
          { OR: [{ haeuser: { some: { hausId: { in: [...hausIds] } } } }, { kredite: { some: { kreditId: { in: [...kreditIds] } } } }, { gesellschaftId: { in: gesellschaftIds } }] },
        ],
      },
      orderBy: [{ rang: { sort: "asc", nulls: "last" } }, { eingetragenAm: { sort: "asc", nulls: "last" } }],
      include: { haeuser: { select: { haus: { select: { bezeichnung: true } } } }, kredite: { select: { kredit: { select: { bezeichnung: true } } } } },
    }),
    db.bankkontostand.findMany({ where: { gesellschaftId: { in: gesellschaftIds } }, select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true, gesellschaft: { select: { name: true } } } }),
    db.gesellschaft.findMany({ where: { id: { in: gesellschaftIds } }, select: { mindestliquiditaet: true } }),
  ]);

  const t = texte(kontext.mandant.sprache);
  const meta = new Map(haeuser.map((h) => [h.id, h]));
  const kreditMeta = new Map(kredite.map((k) => [k.id, k]));
  const mindest = gesellschaften.every((g) => g.mindestliquiditaet !== null) && gesellschaften.length > 0 ? gesellschaften.reduce((s, g) => s.plus(dezimal(g.mindestliquiditaet!)), dezimal(0)) : null;

  const eingabe: BankberichtEingabe = {
    umfang: "kreditId" in umfang ? { art: "kredit", name, kreditId: umfang.kreditId } : { art: "gesellschaft", name },
    mandant: kontext.mandant.name,
    stichtag,
    erstelltAm: new Date(),
    erstelltVon: kontext.benutzer.name,
    haeuser: grundlage.haeuser
      .filter((h) => hausIds.has(h.id))
      .map((h) => {
        const m = meta.get(h.id)!;
        const adresse = [m.strasse, [m.plz, m.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null;
        return { ...h, name: m.bezeichnung, adresse, gesellschaft: m.gesellschaft.name, kaufdatum: isoDatum(m.kaufdatum) };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "de")),
    einheiten: einheiten.map((x) => ({
      id: x.id,
      hausId: x.hausId,
      bezeichnung: x.bezeichnung,
      lage: x.lage,
      art: x.art,
      flaeche: dezimal(x.flaeche),
      erwarteteMiete: x.erwarteteMiete === null ? null : dezimal(x.erwarteteMiete),
      vertraege: x.mietverhaeltnisse.map((m) => ({
        mieter: m.mieter.name,
        beginn: isoDatum(m.beginn),
        ende: isoDatum(m.ende),
        istMiete: dezimal(m.istMiete),
        sollMiete: dezimal(m.sollMiete),
        rueckstand: dezimal(m.rueckstand),
        rueckstandStichtag: isoDatum(m.rueckstandStichtag),
      })),
    })),
    kredite: grundlage.kredite
      .filter((k) => kreditIds.has(k.id))
      .map((k) => {
        const m = kreditMeta.get(k.id)!;
        return {
          daten: k,
          name: m.bezeichnung,
          bank: m.bank,
          kreditnummer: m.kreditnummer,
          covenants: m.covenants.map((c) => ({ kennzahl: c.kennzahl, folge: c.folge, vergleich: c.vergleich, schwellenwert: c.schwellenwert === null ? null : dezimal(c.schwellenwert), beschreibung: c.beschreibung })),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "de")),
    alleHaeuser: grundlage.haeuser,
    alleKredite: grundlage.kredite,
    referenzwerte: grundlage.referenzwerte,
    verkehrswerte: verkehrswerte.map((v) => ({ hausId: v.hausId, stichtag: isoDatum(v.stichtag), wert: dezimal(v.wert), quelle: v.quelle })),
    gutachten: gutachten.map((g) => ({
      hausId: g.hausId,
      stichtag: isoDatum(g.stichtag),
      gutachter: g.gutachter,
      verfahren: g.verfahren ? t.gutachten.verfahrenArten[g.verfahren] : null,
      anlass: g.anlass,
      verkehrswert: dezimal(g.verkehrswert),
      ertragswert: g.ertragswert === null ? null : dezimal(g.ertragswert),
      bodenwert: g.bodenwert === null ? null : dezimal(g.bodenwert),
    })),
    sicherheiten: sicherheiten.map((s) => ({
      art: t.sicherheiten.arten[s.art],
      glaeubiger: s.glaeubiger,
      betrag: s.betrag === null ? null : dezimal(s.betrag),
      rang: s.rang,
      fundstelle: s.fundstelle,
      haeuser: s.haeuser.map((h) => h.haus.bezeichnung),
      kredite: s.kredite.map((k) => k.kredit.bezeichnung),
      quelle: t.sicherheiten.quellen[s.quelle],
      stand: isoDatum(s.stand),
      eingetragenAm: isoDatum(s.eingetragenAm),
      geloeschtAm: isoDatum(s.geloeschtAm),
    })),
    konten: konten.map((k) => ({ id: k.id, konto: k.konto, gesellschaft: k.gesellschaft.name, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle })),
    mindestliquiditaet: mindest,
  };
  return erstelleBankbericht(eingabe, t, formatierer(kontext.mandant));
}
