import "server-only";
import { texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import type { BerichtInhalt } from "@/lib/bericht";
import { isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { erstelleJahresabschluss, type Kontenrahmen } from "@/lib/jahresabschluss";
import { ladeGeschaeftsjahre } from "./finanzen";
import { ladeRechengrundlage } from "./portfolio";

/**
 * Jahresabschluss-Vorbereitung einer sichtbaren Gesellschaft für ein Geschäftsjahr. Zeitraum laut
 * erfasstem Abschluss, sonst Kalenderjahr. null, wenn die Gesellschaft nicht sichtbar ist.
 */
export async function baueJahresabschluss(kontext: Kontext, gesellschaftId: string, jahr: number, kontenrahmen: Kontenrahmen): Promise<BerichtInhalt | null> {
  const { db } = kontext;
  const grundlage = await ladeRechengrundlage(kontext, { gesellschaftId });
  const sichtbar = grundlage.sicht.gesellschaftIds === "alle" || grundlage.sicht.gesellschaftIds.includes(gesellschaftId);
  if (!sichtbar) return null;
  const g = await db.gesellschaft.findFirst({ where: { id: gesellschaftId }, select: { name: true } });
  if (!g) return null;
  const haeuser = grundlage.haeuser.filter((h) => h.gesellschaftId === gesellschaftId);
  const kreditDaten = grundlage.kredite.filter((k) => k.gesellschaftId === gesellschaftId);

  const [jahre, kredite, investitionen, konten] = await Promise.all([
    ladeGeschaeftsjahre(kontext, gesellschaftId),
    db.kredit.findMany({ where: { id: { in: kreditDaten.map((k) => k.id) } }, select: { id: true, bezeichnung: true } }),
    db.investition.findMany({ where: { hausId: { in: haeuser.map((h) => h.id) } }, select: { datum: true, betrag: true } }),
    db.bankkontostand.findMany({ where: { gesellschaftId }, select: { id: true, konto: true, stichtag: true, betrag: true, quelle: true } }),
  ]);
  const abschluss = jahre.find((j) => j.jahr === jahr) ?? null;
  const abschlussVorjahr = jahre.find((j) => j.jahr === jahr - 1) ?? null;
  const beginn = abschluss?.beginn ?? `${jahr}-01-01`;
  const ende = abschluss?.ende ?? `${jahr}-12-31`;
  const vorjahr = abschlussVorjahr ? { beginn: abschlussVorjahr.beginn, ende: abschlussVorjahr.ende } : { beginn: `${Number(beginn.slice(0, 4)) - 1}${beginn.slice(4)}`, ende: `${Number(ende.slice(0, 4)) - 1}${ende.slice(4)}` };
  const namen = new Map(kredite.map((k) => [k.id, k.bezeichnung]));

  return erstelleJahresabschluss(
    {
      gesellschaft: g.name,
      mandant: kontext.mandant.name,
      jahr,
      beginn,
      ende,
      vorjahr,
      zeitraumQuelle: abschluss ? "abschluss" : "kalenderjahr",
      erstelltAm: new Date(),
      erstelltVon: kontext.benutzer.name,
      kredite: kreditDaten.map((k) => ({ daten: k, name: namen.get(k.id) ?? k.bezeichnung })).sort((a, b) => a.name.localeCompare(b.name, "de")),
      haeuser,
      vertraege: haeuser.flatMap((h) => h.einheiten.flatMap((e) => e.mietverhaeltnisse.map((m) => ({ beginn: m.beginn, ende: m.ende, sollMiete: m.sollMiete })))),
      konten: konten.map((k) => ({ id: k.id, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle })),
      kaufpreise: haeuser.map((h) => h.kaufpreis),
      investitionen: investitionen.map((i) => ({ datum: isoDatum(i.datum), betrag: dezimal(i.betrag) })),
      referenzwerte: grundlage.referenzwerte,
      abschluss,
      abschlussVorjahr,
      kontenrahmen,
    },
    texte(kontext.mandant.sprache),
    formatierer(kontext.mandant),
  );
}
