import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import type { JahresEingabe } from "@/lib/analyse/jahresbericht";
import type { KompaktCovenant, KompaktEingabe, KompaktZusatz } from "@/lib/analyse/kompakt";
import type { RisikoEintrag, TerminEintrag } from "@/lib/analyse/rahmen";
import type { Bankstand } from "@/lib/gesellschaftskonto";
import { covenantPuffer } from "@/lib/covenant";
import { wale } from "@/lib/ertrag";
import { heute, monateZwischen, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { covenantKennzahlen, gruppenKennzahlen, type HausDaten } from "@/lib/kennzahlen";
import { planRestschuld, referenzzinsAm, type KreditDaten, type ReferenzWert } from "@/lib/kredit";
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
    hausName: Map<string, string>;
    risiken: RisikoEintrag[];
    termine: TerminEintrag[];
    konten: Array<{ name: string; staende: Bankstand[] }>;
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
  return { jahr, erstelltAm: heute(), verlauf, covenants, absender, zusatz: kompaktZusatz(jahr, g, bank) };
}

/** Grundlagen der Seiten 3–6: Gewerbeverträge, Leerstand je Haus, Kredite mit Anschluss und Plan, Konten, Risiken, Termine. */
function kompaktZusatz(
  jahr: JahresEingabe,
  g: { haeuser: HausDaten[]; kredite: KreditDaten[]; referenzwerte: ReferenzWert[]; hausName: Map<string, string>; risiken: RisikoEintrag[]; termine: TerminEintrag[]; konten: Array<{ name: string; staende: Bankstand[] }> },
  bank: Map<string, string | null>,
): KompaktZusatz {
  const { bis } = jahr.angaben.zeitraum;
  const vs = jahr.vergleichStichtag;
  const laeuft = (m: { beginn: IsoDatum; ende: IsoDatum | null }) => m.beginn <= bis && (!m.ende || m.ende >= bis);
  const gewerbe = g.haeuser.flatMap((h) =>
    h.einheiten
      .filter((e) => e.art === "GEWERBE")
      .flatMap((e) => e.mietverhaeltnisse.filter((m) => laeuft(m) && !m.mieteUnbekannt).map((m) => ({ haus: g.hausName.get(h.id) ?? "", flaeche: e.flaeche, jnkm: m.sollMiete.times(12), ende: m.ende }))),
  );
  const leer = g.haeuser
    .map((h) => ({ haus: g.hausName.get(h.id) ?? "", anzahl: h.einheiten.filter((e) => e.art !== "STELLPLATZ" && !e.mietverhaeltnisse.some(laeuft)).length }))
    .filter((x) => x.anzahl > 0);
  // Plan bis zum letzten Ende der Zinsbindung (höchstens zehn Jahre)
  const start = Number(bis.slice(0, 4));
  const letzte = Math.max(start, ...g.kredite.map((k) => (k.zinsbindungBis && k.zinsbindungBis > bis ? Number(k.zinsbindungBis.slice(0, 4)) : start)));
  const planJahre = Array.from({ length: Math.min(10, letzte - start) + 1 }, (_, i) => start + i);
  const kredite = g.kredite.map((k, i) => {
    const jk = jahr.kredite[i];
    const ref = k.referenzzins ? referenzzinsAm(g.referenzwerte, k.referenzzins, bis) : null;
    const haeuser = k.haeuser.map((x) => g.hausName.get(x.hausId) ?? "").filter(Boolean);
    const bindungBald = !!k.zinsbindungBis && k.zinsbindungBis > bis && monateZwischen(bis, k.zinsbindungBis) <= 36;
    return {
      name: k.bezeichnung,
      bank: bank.get(k.id) || k.bezeichnung,
      sicherheit: haeuser.length > 2 ? `${haeuser.slice(0, 2).join(", ")} +${haeuser.length - 2}` : haeuser.join(", "),
      satz: jk?.zinssatz ?? null,
      zinsbindungBis: k.zinsbindungBis,
      tilgung: jk ? jk.tilgung.plus(jk.sondertilgung) : dezimal(0),
      rest: jk?.restschuld && jk.restschuld.herkunft !== "nichtAusgezahlt" ? { betrag: jk.restschuld.betrag, stichtag: jk.restschuld.stichtag } : null,
      restVor: vs && jk?.restschuldVor && jk.restschuldVor.herkunft !== "nichtAusgezahlt" ? { betrag: jk.restschuldVor.betrag, stichtag: jk.restschuldVor.stichtag } : null,
      anschluss: bindungBald ? { bis: k.zinsbindungBis!, restEnde: planRestschuld(k, k.zinsbindungBis!), referenz: ref && k.referenzzins ? { name: k.referenzzins, satz: ref.satz, stichtag: ref.stichtag } : null, marge: k.marge } : null,
      plan: planJahre.map((j, n) => (n === 0 ? (jk?.restschuld && jk.restschuld.herkunft !== "nichtAusgezahlt" ? jk.restschuld.betrag : null) : k.zinsbindungBis && `${j}-01-01` > k.zinsbindungBis ? null : planRestschuld(k, `${j}-12-31`))),
    };
  });
  // Konten: jüngster belegter Stand je Konto zum Stichtag und zum Vergleichsstichtag
  const konten = g.konten.flatMap((gk) => {
    const namen = [...new Set(gk.staende.map((x) => x.konto))];
    return namen.map((konto) => {
      const am = (tag: IsoDatum | null) => (tag ? gk.staende.filter((x) => x.konto === konto && x.stichtag <= tag).sort((a, b) => b.stichtag.localeCompare(a.stichtag))[0] : undefined);
      const jetzt = am(bis);
      const vor = am(vs);
      return { name: g.konten.length > 1 ? `${gk.name} · ${konto}` : konto, wert: jetzt?.betrag ?? null, stichtag: jetzt?.stichtag ?? null, vor: vor?.betrag ?? null };
    });
  });
  const waltGewerbe = gewerbe.length ? wale(g.haeuser, bis, "GEWERBE").walt : null;
  const waltGewerbeVor = vs && gewerbe.length ? wale(g.haeuser, vs, "GEWERBE").walt : null;
  return { gewerbe, waltGewerbe, waltGewerbeVor, leer, kredite, planJahre, konten, risiken: g.risiken, termine: g.termine };
}
