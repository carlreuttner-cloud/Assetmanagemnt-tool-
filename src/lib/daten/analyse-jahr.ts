import "server-only";
import type { Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { kontostand } from "@/lib/analyse/cashflow";
import { summiereAbschluesse, type JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { AnalyseAngaben } from "@/lib/bericht";
import { alsDbDatum, isoDatum, monatsende, monatsNummer, type IsoDatum } from "@/lib/datum";
import { wale } from "@/lib/ertrag";
import { ALLE_POSTEN, GUV_POSTEN, type Posten } from "@/lib/finanzen";
import { dezimal, type Decimal } from "@/lib/geld";
import { fehlendeKreditbuchungen } from "@/lib/gesellschaftskonto";
import { gruppenKennzahlen, verkehrswertEintragAm, type HausDaten, type Kennzahlen } from "@/lib/kennzahlen";
import { restschuldNachweis, zinssatz, type KreditDaten, type ReferenzWert } from "@/lib/kredit";
import { jahresNettokaltmiete } from "@/lib/miete";
import type { PlanWerte, PlanZeile } from "@/lib/plan-ist";
import type { GesellschaftKonto } from "./monatsende";

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((s, x) => s.plus(x), NULL);
const zahl = (x: { toString(): string } | null) => (x === null ? null : dezimal(x.toString()));

/** Kennzahlen je Monatsende von `von` bis `bis` (Bestand für Zeitraumgrößen). */
export function monatsKennzahlen(haeuser: HausDaten[], kredite: KreditDaten[], referenzwerte: ReferenzWert[], von: IsoDatum, bis: IsoDatum): Array<{ ende: IsoDatum; k: Kennzahlen }> {
  const liste: Array<{ ende: IsoDatum; k: Kennzahlen }> = [];
  for (let m = monatsNummer(von); m <= monatsNummer(bis); m++) liste.push({ ende: monatsende(m), k: gruppenKennzahlen(haeuser, kredite, referenzwerte, monatsende(m)) });
  return liste;
}

/**
 * Lädt alles für die Fachabschnitte von Jahres- und Halbjahresbericht, in einem Zug je Tabelle für
 * alle gewählten Gesellschaften. Gerechnet wird mit der Rechengrundlage des Aufrufers.
 */
export async function ladeJahresEingabe(
  kontext: Kontext,
  t: Texte,
  g: {
    angaben: AnalyseAngaben;
    ids: string[];
    haeuser: HausDaten[];
    hausName: Map<string, string>;
    kredite: KreditDaten[];
    referenzwerte: ReferenzWert[];
    ist: Kennzahlen;
    vor: Kennzahlen | null;
    vergleichStichtag: IsoDatum | null;
    konten: GesellschaftKonto[];
    rueckstand: JahresEingabe["rueckstand"];
  },
): Promise<JahresEingabe> {
  const { db } = kontext;
  const a = g.angaben;
  const { von, bis } = a.zeitraum;
  const halbjahr = a.art === "HALBJAHRESBERICHT";
  const vp = a.vorperiode;
  const jahr = Number(bis.slice(0, 4));
  const hausIds = g.haeuser.map((h) => h.id);
  const imZeitraum = (d: IsoDatum | null, z: { von: IsoDatum; bis: IsoDatum } | null) => !!d && !!z && d >= z.von && d <= z.bis;

  const [gesellschaften, abschluesse, planjahre, gesellschafter, investitionen, massnahmen, gewerbe] = await Promise.all([
    db.gesellschaft.findMany({ where: { id: { in: g.ids } }, orderBy: { name: "asc" }, select: { id: true, name: true, rechtsform: true, registernummer: true } }),
    halbjahr
      ? Promise.resolve([])
      : db.geschaeftsjahr.findMany({
          where: { gesellschaftId: { in: g.ids }, jahr: { in: [jahr, jahr - 1] } },
          select: { gesellschaftId: true, jahr: true, ende: true, status: true, quelle: true, quelleText: true, ...Object.fromEntries(ALLE_POSTEN.map((p) => [p, true])) } as never,
        }),
    db.planjahr.findMany({
      where: { gesellschaftId: { in: g.ids }, jahr },
      select: { gesellschaftId: true, status: true, quelle: true, ...Object.fromEntries(GUV_POSTEN.map((p) => [p, true])), erklaerungen: { select: { zeile: true, text: true } } } as never,
    }),
    db.gesellschafter.findMany({
      where: { gesellschaftId: { in: g.ids } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, beteiligungProzent: true, gesellschaftId: true, mitgliedschaftId: true, bewegungen: { orderBy: [{ datum: "asc" }, { id: "asc" }], select: { art: true, datum: true, betrag: true } } },
    }),
    db.investition.findMany({
      where: { hausId: { in: hausIds }, datum: { gte: alsDbDatum(vp && vp.von < von ? vp.von : von), lte: alsDbDatum(bis) } },
      select: { hausId: true, datum: true, kategorie: true, beschreibung: true, betrag: true },
    }),
    db.massnahme.findMany({
      where: { hausId: { in: hausIds }, OR: [{ beginn: null }, { beginn: { lte: alsDbDatum(bis) } }], AND: [{ OR: [{ ende: null }, { ende: { gte: alsDbDatum(von) } }] }] },
      orderBy: [{ beginn: "asc" }, { bezeichnung: "asc" }],
      take: 30,
      select: { hausId: true, bezeichnung: true, status: true, budget: true, ende: true, kosten: { where: { datum: { lte: alsDbDatum(bis) } }, select: { betrag: true } } },
    }),
    // Größte Gewerbemieter nur auf Wunsch (Mieternamen); Privatmieter nie
    a.mieternamen
      ? db.mietverhaeltnis.findMany({
          where: { einheit: { hausId: { in: hausIds }, art: "GEWERBE" }, beginn: { lte: alsDbDatum(bis) }, OR: [{ ende: null }, { ende: { gte: alsDbDatum(bis) } }] },
          orderBy: { istMiete: "desc" },
          take: 5,
          select: { istMiete: true, ende: true, mieter: { select: { name: true } }, einheit: { select: { flaeche: true } } },
        })
      : Promise.resolve([]),
  ]);
  const gName = new Map(gesellschaften.map((x) => [x.id, x.name]));

  // Abschlüsse je Jahr summiert
  type AbschlussRoh = { gesellschaftId: string; jahr: number; ende: Date; status: string; quelle: string; quelleText: string | null } & Record<Posten, unknown>;
  const ab = (abschluesse as unknown as AbschlussRoh[]).map((x) => ({
    gesellschaft: gName.get(x.gesellschaftId) ?? "",
    jahr: x.jahr,
    ende: isoDatum(x.ende),
    entwurf: x.status === "ENTWURF",
    quelle: x.quelleText || t.analysen.cashflow.abschlussQuelle[x.quelle as "JAHRESABSCHLUSS" | "BWA" | "SONSTIGE"],
    werte: Object.fromEntries(ALLE_POSTEN.map((p) => [p, zahl(x[p] as never)])) as Record<Posten, Decimal | null>,
  }));
  const namen = gesellschaften.map((x) => x.name);

  // Plan summiert (je Posten null, sobald einer Gesellschaft der Plan fehlt)
  type PlanRoh = { gesellschaftId: string; status: string; quelle: string | null; erklaerungen: Array<{ zeile: string; text: string }> } & Record<(typeof GUV_POSTEN)[number], unknown>;
  const pj = planjahre as unknown as PlanRoh[];
  const planFehlen = namen.filter((n) => !pj.some((p) => gName.get(p.gesellschaftId) === n));
  const plan: JahresEingabe["plan"] = pj.length
    ? {
        werte: Object.fromEntries(GUV_POSTEN.map((p) => [p, planFehlen.length || pj.some((x) => x[p] === null) ? null : summe(pj.map((x) => dezimal(String(x[p]))))])) as PlanWerte,
        // Erklärungen nur bei einer Gesellschaft eindeutig
        erklaerungen: pj.length === 1 ? (Object.fromEntries(pj[0].erklaerungen.map((x) => [x.zeile, x.text])) as Partial<Record<PlanZeile, string>>) : {},
        quelle: [...new Set(pj.map((x) => x.quelle).filter(Boolean))].join(", ") || t.analysen.jahresbericht.plan,
        entwurf: pj.some((x) => x.status === "ENTWURF"),
        fehlen: planFehlen,
      }
    : null;

  // Kredite: belegte Restschuld, Zinssatz, Buchungen im Zeitraum
  const buchungSumme = (k: KreditDaten, arten: string[], z: { von: IsoDatum; bis: IsoDatum } | null) => (z ? summe(k.buchungen.filter((b) => arten.includes(b.art) && imZeitraum(b.datum, z)).map((b) => b.betrag)) : NULL);
  const vs = g.vergleichStichtag;
  const kredite = g.kredite.map((k) => ({
    name: k.bezeichnung,
    restschuld: restschuldNachweis(k, bis),
    restschuldVor: vs ? restschuldNachweis(k, vs) : null,
    zinssatz: zinssatz(k, g.referenzwerte, bis),
    zinsbindungBis: k.zinsbindungBis,
    zinsen: buchungSumme(k, ["ZINS"], { von, bis }),
    tilgung: buchungSumme(k, ["TILGUNG"], { von, bis }),
    sondertilgung: buchungSumme(k, ["SONDERTILGUNG"], { von, bis }),
  }));
  const kapitaldienst = {
    zinsen: summe(kredite.map((k) => k.zinsen)),
    tilgung: summe(kredite.map((k) => k.tilgung.plus(k.sondertilgung))),
    zinsenVor: vp ? summe(g.kredite.map((k) => buchungSumme(k, ["ZINS"], vp))) : null,
    tilgungVor: vp ? summe(g.kredite.map((k) => buchungSumme(k, ["TILGUNG", "SONDERTILGUNG"], vp))) : null,
    fehlendeBuchungen: fehlendeKreditbuchungen(g.kredite, g.referenzwerte, bis, monatsNummer(von), monatsNummer(bis)).length,
  };

  // Liquidität: belegter Kontostand der Gesellschaften mit Gesellschaftskonto (ohne Konto: Lücke)
  const ohneKonto = namen.filter((n) => !g.konten.some((k) => k.name === n));
  const l = kontostand(g.konten, monatsNummer(bis));
  const lv = vs ? kontostand(g.konten, monatsNummer(vs)) : null;
  const liquiditaet = {
    wert: ohneKonto.length ? null : l.wert,
    stichtag: l.stichtag,
    vor: ohneKonto.length || !lv ? null : lv.wert,
    vorStichtag: lv?.stichtag ?? null,
    fehlen: [...ohneKonto, ...l.fehlen],
  };

  // Häuser
  const haeuser = g.haeuser.map((h) => {
    const zaehle = (art: string) => h.einheiten.filter((e) => e.art === art).length;
    return {
      gesellschaftId: h.gesellschaftId,
      name: g.hausName.get(h.id) ?? "",
      kaufdatum: h.kaufdatum ?? null,
      kaufpreis: h.kaufpreis,
      wohnen: zaehle("WOHNUNG"),
      gewerbe: zaehle("GEWERBE"),
      stellplaetze: zaehle("STELLPLATZ"),
      flaeche: summe(h.einheiten.filter((e) => e.art !== "STELLPLATZ").map((e) => e.flaeche)),
      verkehrswert: verkehrswertEintragAm(h, bis),
      verkehrswertVor: vs ? verkehrswertEintragAm(h, vs) : null,
      // Kennzahlen je Haus ohne Kredite (Steckbrief): dieselbe Rechnung wie für die Gruppe
      ...((k) => ({ istJahr: k.luecken.miete.bekannt === 0 && k.luecken.miete.fehlend > 0 ? null : k.istJahr, mieteUnvollstaendig: k.luecken.miete.fehlend > 0, leerstand: k.leerstandQuote }))(gruppenKennzahlen([h], [], g.referenzwerte, bis)),
    };
  });

  // Mietverträge im Zeitraum (ohne Stellplätze), nur gezählt
  const vertraege = g.haeuser.flatMap((h) => h.einheiten.filter((e) => e.art !== "STELLPLATZ").flatMap((e) => e.mietverhaeltnisse));
  const mietbeginne = vertraege.filter((m) => imZeitraum(m.beginn, { von, bis })).length;
  const mietenden = vertraege.filter((m) => imZeitraum(m.ende, { von, bis })).length;

  // Gesellschafter: eingezahlt bis Stichtag, Einlagen und Ausschüttungen (inkl. Rückzahlungen) im Zeitraum
  const gs = gesellschafter.map((x) => {
    const ohneDatum = x.bewegungen.some((b) => !b.datum);
    const bisher = x.bewegungen.filter((b) => b.datum && isoDatum(b.datum) <= bis);
    const darin = x.bewegungen.filter((b) => b.datum && imZeitraum(isoDatum(b.datum), { von, bis }));
    const s = (l2: typeof bisher, art: string) => summe(l2.filter((b) => b.art === art).map((b) => dezimal(b.betrag)));
    return {
      id: x.id,
      name: x.name,
      gesellschaftId: x.gesellschaftId,
      gesellschaft: gName.get(x.gesellschaftId) ?? "",
      mitgliedschaftId: x.mitgliedschaftId,
      bewegungen: x.bewegungen.map((b) => ({ art: b.art, datum: isoDatum(b.datum), betrag: dezimal(b.betrag) })),
      beteiligung: zahl(x.beteiligungProzent),
      eingezahlt: ohneDatum || bisher.length === 0 ? null : s(bisher, "EINLAGE").minus(s(bisher, "RUECKZAHLUNG")),
      einlagen: s(darin, "EINLAGE"),
      ausschuettungen: s(darin, "AUSSCHUETTUNG").plus(s(darin, "RUECKZAHLUNG")),
    };
  });

  // Investitionen im Zeitraum und in der Vorperiode
  const inv = investitionen.map((x) => ({ haus: g.hausName.get(x.hausId) ?? "", datum: isoDatum(x.datum), kategorie: x.kategorie, beschreibung: x.beschreibung, betrag: dezimal(x.betrag) }));
  const tm = t.massnahmen.stati as Record<string, string>;

  // Instandhaltung des Kalenderjahrs (nur Jahresbericht)
  let instandhaltung: JahresEingabe["instandhaltung"] = null;
  if (!halbjahr) {
    const je = g.haeuser.map((h) => (h.bewirtschaftung ?? []).filter((b) => b.jahr === jahr && b.art === "INSTANDHALTUNG"));
    const fehlend = je.filter((x) => x.length === 0).length;
    instandhaltung = { jahr, wert: fehlend === je.length ? null : summe(je.flat().map((b) => b.betrag)), fehlend };
  }

  return {
    angaben: a,
    halbjahr,
    vergleichStichtag: vs,
    ist: g.ist,
    vor: g.vor,
    monate: monatsKennzahlen(g.haeuser, g.kredite, g.referenzwerte, von, bis),
    monateVor: vp && a.vergleich !== "PLAN" ? monatsKennzahlen(g.haeuser, g.kredite, g.referenzwerte, vp.von, vp.bis) : null,
    walt: wale(g.haeuser, bis).walt,
    waltVor: vs ? wale(g.haeuser, vs).walt : null,
    gesellschaften,
    haeuser,
    kredite,
    kapitaldienst,
    liquiditaet,
    abschluss: halbjahr ? null : summiereAbschluesse(ab, namen, jahr),
    abschlussVor: halbjahr ? null : summiereAbschluesse(ab, namen, jahr - 1),
    plan,
    gesellschafter: gs,
    investitionen: inv.filter((x) => imZeitraum(x.datum, { von, bis })),
    investitionenVor: vp ? summe(inv.filter((x) => imZeitraum(x.datum, vp)).map((x) => x.betrag)) : null,
    massnahmen: massnahmen.map((m) => ({ haus: g.hausName.get(m.hausId) ?? "", bezeichnung: m.bezeichnung, status: tm[m.status] ?? m.status, budget: zahl(m.budget), ist: summe(m.kosten.map((x) => dezimal(x.betrag))), ende: isoDatum(m.ende) })),
    instandhaltung,
    rueckstand: g.rueckstand,
    mietbeginne,
    mietenden,
    topGewerbe: a.mieternamen ? gewerbe.map((m) => ({ name: m.mieter.name, flaeche: dezimal(m.einheit.flaeche), jnkm: jahresNettokaltmiete(dezimal(m.istMiete)), ende: isoDatum(m.ende) })) : null,
  };
}
