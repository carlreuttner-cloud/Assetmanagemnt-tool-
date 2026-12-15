import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import type { JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { KompaktCovenant, KompaktEingabe } from "@/lib/analyse/kompakt";
import { covenantPuffer } from "@/lib/covenant";
import { heute, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { covenantKennzahlen, gruppenKennzahlen, type HausDaten } from "@/lib/kennzahlen";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";
import { fuelle, texte } from "@/i18n";

/**
 * Zusätzliche Grundlagen der Kompaktform (Prompt 11) zur Jahreseingabe: Verlauf der letzten
 * Geschäftsjahre für die Diagramme der ersten Seite, Bankauflagen mit Puffer (`covenantPuffer` über
 * alle Häuser, die der Kredit belastet) und der Absender des Briefs aus den Stammdaten. Gerechnet wird
 * mit der Rechengrundlage des Aufrufers, ein Zug je Tabelle.
 */
export async function ladeKompaktEingabe(
  kontext: Kontext,
  jahr: JahresEingabe,
  g: {
    ids: string[];
    haeuser: HausDaten[];
    kredite: KreditDaten[];
    /** ganze Rechengrundlage (Covenants rechnen über alle Kredite der belasteten Häuser) */
    alleHaeuser: HausDaten[];
    alleKredite: KreditDaten[];
    referenzwerte: ReferenzWert[];
    covenants: Array<{ kreditId: string; kennzahl: string; vergleich: "HOECHSTENS" | "MINDESTENS" | null; schwellenwert: { toString(): string } | null }>;
  },
): Promise<KompaktEingabe> {
  const t = texte(kontext.mandant.sprache);
  const { bis } = jahr.angaben.zeitraum;
  const jahrNr = Number(bis.slice(0, 4));
  const [gesellschaften, banken] = await Promise.all([
    kontext.db.gesellschaft.findMany({ where: { id: { in: g.ids } }, orderBy: { name: "asc" }, select: { vertretung: true } }),
    kontext.db.kredit.findMany({ where: { id: { in: g.kredite.map((k) => k.id) } }, select: { id: true, bank: true } }),
  ]);
  const bank = new Map(banken.map((b) => [b.id, b.bank]));

  // Verlauf: Ende der vier vorangehenden Geschäftsjahre und der Stichtag (Halbjahr: 31.12. der Vorjahre)
  const ende = (n: number): IsoDatum => (jahr.halbjahr ? `${jahrNr - n}-12-31` : `${jahrNr - n}${bis.slice(4)}`);
  const punkte: Array<{ beschriftung: string; ende: IsoDatum }> = [4, 3, 2, 1].map((n) => ({ beschriftung: ende(n).slice(0, 4), ende: ende(n) }));
  punkte.push({ beschriftung: jahr.halbjahr ? fuelle(t.analysen.kompakt.halbjahrKurz, { jahr: jahrNr }) : String(jahrNr), ende: bis });
  const verlauf = punkte.map((p) => {
    // Häuser zählen erst ab ihrem Kaufdatum (ohne Kaufdatum immer)
    const bestand = g.haeuser.filter((h) => !h.kaufdatum || h.kaufdatum <= p.ende);
    return { ...p, k: bestand.length ? gruppenKennzahlen(bestand, g.kredite, g.referenzwerte, p.ende) : null };
  });

  const jeKredit = new Map(g.kredite.map((k) => [k.id, k]));
  const covenants: KompaktCovenant[] = g.covenants.flatMap((c) => {
    const k = jeKredit.get(c.kreditId);
    if (!k) return [];
    const schwellenwert = c.schwellenwert === null ? null : dezimal(c.schwellenwert.toString());
    const kz = covenantKennzahlen(k, g.alleHaeuser, g.alleKredite, g.referenzwerte, bis);
    return [{ kredit: bank.get(k.id) || k.bezeichnung, kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert, puffer: covenantPuffer({ kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert }, kz) }];
  });

  const absender = [...new Set(gesellschaften.map((x) => x.vertretung?.trim()).filter((x): x is string => !!x))].join(", ") || null;
  return { jahr, erstelltAm: heute(), verlauf, covenants, absender };
}
