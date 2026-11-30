import "server-only";
import { texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import type { BerichtInhalt } from "@/lib/bericht";
import { isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { erstellePruefungsunterlagen } from "@/lib/pruefungsunterlagen";
import { ladeRechengrundlage } from "./portfolio";

/**
 * Prüfungsunterlagen einer sichtbaren Gesellschaft für ein Geschäftsjahr. Zeitraum laut erfasstem
 * Abschluss (Geschäftsjahr), sonst Kalenderjahr. null, wenn die Gesellschaft nicht sichtbar ist.
 */
export async function bauePruefungsunterlagen(kontext: Kontext, gesellschaftId: string, jahr: number): Promise<BerichtInhalt | null> {
  const { db } = kontext;
  const grundlage = await ladeRechengrundlage(kontext);
  const sichtbar = grundlage.sicht.gesellschaftIds === "alle" || grundlage.sicht.gesellschaftIds.includes(gesellschaftId);
  if (!sichtbar) return null;
  const g = await db.gesellschaft.findFirst({ where: { id: gesellschaftId }, select: { id: true, name: true } });
  if (!g) return null;
  const hausIds = grundlage.haeuser.filter((h) => h.gesellschaftId === gesellschaftId).map((h) => h.id);
  const kreditDaten = grundlage.kredite.filter((k) => k.gesellschaftId === gesellschaftId);
  const kreditIds = kreditDaten.map((k) => k.id);

  const [abschluss, haeuser, einheiten, kredite, investitionen, gesellschafter, konten, dokumente, nachweise] = await Promise.all([
    db.geschaeftsjahr.findFirst({ where: { gesellschaftId, jahr }, select: { beginn: true, ende: true, quelle: true, quelleText: true, status: true, verbindlichkeitenBanken: true, liquideMittel: true } }),
    db.haus.findMany({ where: { id: { in: hausIds } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, kaufdatum: true, kaufpreis: true } }),
    db.einheit.findMany({
      where: { hausId: { in: hausIds } },
      orderBy: [{ haus: { bezeichnung: "asc" } }, { bezeichnung: "asc" }],
      select: {
        hausId: true,
        bezeichnung: true,
        mietverhaeltnisse: {
          orderBy: { beginn: "asc" },
          select: { beginn: true, ende: true, istMiete: true, sollMiete: true, rueckstand: true, rueckstandStichtag: true, kaution: true, letzteMieterhoehung: true, mieter: { select: { name: true } } },
        },
      },
    }),
    db.kredit.findMany({ where: { id: { in: kreditIds } }, select: { id: true, bezeichnung: true, bank: true, kreditnummer: true } }),
    db.investition.findMany({ where: { hausId: { in: hausIds } }, select: { hausId: true, datum: true, betrag: true, kategorie: true, beschreibung: true } }),
    db.gesellschafter.findMany({ where: { gesellschaftId }, orderBy: { name: "asc" }, select: { name: true, beteiligungProzent: true, bewegungen: { select: { art: true, datum: true, betrag: true, quelle: true } } } }),
    db.bankkontostand.findMany({ where: { gesellschaftId }, select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true } }),
    db.dokument.findMany({
      where: { OR: [{ gesellschaftId }, { hausId: { in: hausIds } }, { kreditId: { in: kreditIds } }] },
      select: { id: true, titel: true, dateiname: true, kategorie: true, dokumentDatum: true, jahr: true, kreditId: true, hausId: true, gesellschaftId: true, haus: { select: { bezeichnung: true } }, kredit: { select: { bezeichnung: true } } },
    }),
    db.dokumentnachweis.findMany({
      where: { vorhanden: false, nichtErforderlich: false, vorgabe: { aktiv: true }, OR: [{ gesellschaftId }, { hausId: { in: hausIds } }, { kreditId: { in: kreditIds } }] },
      select: { vorgabe: { select: { name: true } }, haus: { select: { bezeichnung: true } }, kredit: { select: { bezeichnung: true } } },
    }),
  ]);

  const beginn = abschluss ? isoDatum(abschluss.beginn) : `${jahr}-01-01`;
  const ende = abschluss ? isoDatum(abschluss.ende) : `${jahr}-12-31`;
  const t = texte(kontext.mandant.sprache);
  const meta = new Map(kredite.map((k) => [k.id, k]));
  return erstellePruefungsunterlagen(
    {
      gesellschaft: { id: g.id, name: g.name },
      mandant: kontext.mandant.name,
      jahr,
      beginn,
      ende,
      zeitraumQuelle: abschluss ? "abschluss" : "kalenderjahr",
      erstelltAm: new Date(),
      erstelltVon: kontext.benutzer.name,
      kredite: kreditDaten
        .map((k) => ({ daten: k, name: meta.get(k.id)?.bezeichnung ?? k.bezeichnung, bank: meta.get(k.id)?.bank ?? null, kreditnummer: meta.get(k.id)?.kreditnummer ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name, "de")),
      haeuser: haeuser.map((h) => ({ id: h.id, name: h.bezeichnung, kaufdatum: isoDatum(h.kaufdatum), kaufpreis: h.kaufpreis === null ? null : dezimal(h.kaufpreis) })),
      einheiten: einheiten.map((x) => ({
        hausId: x.hausId,
        bezeichnung: x.bezeichnung,
        vertraege: x.mietverhaeltnisse.map((m) => ({
          mieter: m.mieter.name,
          beginn: isoDatum(m.beginn),
          ende: isoDatum(m.ende),
          istMiete: dezimal(m.istMiete),
          sollMiete: dezimal(m.sollMiete),
          rueckstand: dezimal(m.rueckstand),
          rueckstandStichtag: isoDatum(m.rueckstandStichtag),
          kaution: m.kaution === null ? null : dezimal(m.kaution),
          letzteMieterhoehung: isoDatum(m.letzteMieterhoehung),
        })),
      })),
      investitionen: investitionen.map((i) => ({ hausId: i.hausId, datum: isoDatum(i.datum), betrag: dezimal(i.betrag), kategorie: i.kategorie, beschreibung: i.beschreibung })),
      gesellschafter: gesellschafter.map((x) => ({
        name: x.name,
        beteiligungProzent: x.beteiligungProzent === null ? null : dezimal(x.beteiligungProzent),
        bewegungen: x.bewegungen.map((b) => ({ art: b.art, datum: isoDatum(b.datum), betrag: dezimal(b.betrag), quelle: b.quelle })),
      })),
      konten: konten.map((k) => ({ id: k.id, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle })),
      abschluss: abschluss
        ? {
            verbindlichkeitenBanken: abschluss.verbindlichkeitenBanken === null ? null : dezimal(abschluss.verbindlichkeitenBanken),
            liquideMittel: abschluss.liquideMittel === null ? null : dezimal(abschluss.liquideMittel),
            status: abschluss.status,
            quelle: [t.abschlussQuellen[abschluss.quelle], abschluss.quelleText].filter(Boolean).join(": "),
          }
        : null,
      dokumente: dokumente.map((d) => ({
        id: d.id,
        titel: d.titel,
        dateiname: d.dateiname,
        kategorie: d.kategorie,
        datum: isoDatum(d.dokumentDatum),
        jahr: d.jahr,
        kreditId: d.kreditId,
        hausId: d.hausId,
        gesellschaftId: d.gesellschaftId,
        bezug: d.kredit?.bezeichnung ?? d.haus?.bezeichnung ?? g.name,
      })),
      pflichtFehlt: nachweise.map((n) => ({ vorgabe: n.vorgabe.name, bezug: n.kredit?.bezeichnung ?? n.haus?.bezeichnung ?? g.name })),
    },
    t,
    formatierer(kontext.mandant),
  );
}
