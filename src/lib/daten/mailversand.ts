import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, heute, isoDatum } from "@/lib/datum";
import { ladeFristEingabe } from "@/lib/daten/fristen";
import { formatierer } from "@/lib/format";
import { naechsteMieterhoehung, sammleFristen } from "@/lib/fristen";
import { dezimal } from "@/lib/geld";
import { texte } from "@/i18n";
import type { AnfragePosten } from "@/lib/mailversand";

/**
 * Betroffene Mietverhältnisse für eine Anfrage an die Hausverwaltung, nur aus dem sichtbaren Ausschnitt
 * (gleiche Grundlage wie der Fristen-Kalender): Mieterhöhung schon möglich bzw. Rückstand über zwei
 * Monatsmieten. Mit `mv` nur dieses eine Mietverhältnis, mit `g` nur eine Gesellschaft.
 */
export async function ladeAnfragePosten(kontext: Kontext, anlass: "MIETERHOEHUNG" | "RUECKSTAND", filter: { mv?: string; g?: string }): Promise<AnfragePosten[]> {
  const t = texte(kontext.mandant.sprache);
  const tm = t.mailversand;
  const f = formatierer(kontext.mandant);
  const stichtag = heute();
  const eingabe = await ladeFristEingabe(kontext);
  let ids: string[];
  const details = new Map<string, string>();
  if (anlass === "RUECKSTAND") {
    const liste = (eingabe.rueckstaende ?? []).filter((r) => (!filter.g || r.gesellschaftId === filter.g) && (!filter.mv || r.id === filter.mv));
    ids = liste.map((r) => r.id);
    for (const r of liste) details.set(r.id, tm.detailRueckstand.replace("{betrag}", r.betrag).replace("{monatsmieten}", r.monatsmieten).replace("{stand}", f.datum(r.stand)).replace("{entwicklung}", r.entwicklung ?? ""));
  } else {
    // schon mögliche Mieterhöhungen (Datum bis heute); mit `mv` auch eine künftige
    const { fristen } = sammleFristen(eingabe, stichtag, null, t.fristen, (d) => f.datum(d));
    // Mieter mit laufender befristeter Minderung sind keine normalen Kandidaten (nur einzeln über filter.mv)
    const passend = fristen.filter((x) => x.art === "mieterhoehung" && (!x.minderung || !!filter.mv) && (filter.mv ? x.href === `/mieter/vertraege/${filter.mv}` : x.datum <= stichtag) && (!filter.g || x.gesellschaftId === filter.g));
    ids = passend.map((x) => x.href.split("/")[3]);
  }
  if (ids.length === 0) return [];
  const mvs = await kontext.db.mietverhaeltnis.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      beginn: true,
      sollMiete: true,
      letzteMieterhoehung: true,
      mieter: { select: { name: true } },
      einheit: {
        select: {
          bezeichnung: true,
          art: true,
          haus: {
            select: {
              bezeichnung: true,
              verwaltungen: {
                where: { von: { lte: alsDbDatum(stichtag) }, OR: [{ bis: null }, { bis: { gte: alsDbDatum(stichtag) } }] },
                orderBy: { von: "desc" },
                take: 1,
                select: { hausverwaltung: { select: { id: true, name: true, ansprechpartner: true, email: true } } },
              },
            },
          },
        },
      },
    },
  });
  return mvs.map((m) => {
    let detail = details.get(m.id) ?? "";
    if (anlass === "MIETERHOEHUNG") {
      const soll = dezimal(m.sollMiete.toString());
      const e = naechsteMieterhoehung({ einheitArt: m.einheit.art, beginn: isoDatum(m.beginn)!, letzteMieterhoehung: isoDatum(m.letzteMieterhoehung) });
      detail = tm.detailMieterhoehung
        .replace("{miete}", f.betrag(soll))
        .replace("{jahr}", f.jahresmiete(soll))
        .replace("{ab}", e.art === "moeglich" ? f.datum(e.verlangenAb) : "–")
        .replace("{wirksam}", e.art === "moeglich" ? f.datum(e.wirksamAb > stichtag ? e.wirksamAb : stichtag) : "–");
    }
    return {
      mietverhaeltnisId: m.id,
      mieter: m.mieter.name,
      einheit: m.einheit.bezeichnung,
      haus: m.einheit.haus.bezeichnung,
      detail,
      hausverwaltung: m.einheit.haus.verwaltungen[0]?.hausverwaltung ?? null,
    };
  });
}

/** Adressen von Investoren, ihren Ansprechpartnern und Benutzern mit Rolle Investor: als Empfänger gesperrt. */
export async function ladeInvestorAdressen(kontext: Kontext): Promise<Set<string>> {
  const [investoren, ansprech, benutzer] = await Promise.all([
    kontext.db.investor.findMany({ where: { email: { not: null } }, select: { email: true } }),
    kontext.db.ansprechpartner.findMany({ where: { email: { not: null } }, select: { email: true } }),
    kontext.db.mitgliedschaft.findMany({ where: { rolle: "INVESTOR" }, select: { benutzer: { select: { email: true } } } }),
  ]);
  return new Set([...investoren.map((i) => i.email!), ...ansprech.map((a) => a.email!), ...benutzer.map((b) => b.benutzer.email)].map((x) => x.trim().toLowerCase()));
}

/**
 * Mietverhältnisse im sichtbaren Umfang des Benutzers ("alle" ohne Einschränkung). Grundlage dafür, dass
 * Datenfreigaben und -sperren auch für gespeicherte Anfragen gelten (Liste, Ansicht, Speichern, Senden, Löschen).
 */
export async function sichtbareMietverhaeltnisse(kontext: Kontext): Promise<Set<string> | "alle"> {
  const sicht = await sichtbarkeit(kontext);
  if (sicht.hausIds === "alle") return "alle";
  const mvs = await kontext.db.mietverhaeltnis.findMany({ where: { einheit: { hausId: { in: sicht.hausIds } } }, select: { id: true } });
  return new Set(mvs.map((m) => m.id));
}
