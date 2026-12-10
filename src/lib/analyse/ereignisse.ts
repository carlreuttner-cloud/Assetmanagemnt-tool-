/**
 * Ereignisliste je Gesellschaft und Zeitraum (Prompt 10, Abschnitt 9): was im Zeitraum passiert ist und
 * eine Zahl erklären kann (Hauskauf, neuer Kredit, Sondertilgung, Ende der Zinsbindung, neuer
 * Verkehrswert, Einlagen und Ausschüttungen, Mietvertragsbeginne und -enden). Nur aus erfassten Daten,
 * keine Namen von Gesellschaftern oder Mietern (die Liste geht an die KI). Reine Funktionen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import type { Decimal } from "../geld";
import type { Abschnitt, Block } from "../bericht";
import type { FaktenSammler } from "./fakten";

export interface EreignisDaten {
  haeuser: Array<{ id: string; name: string; kaufdatum: IsoDatum | null; verkehrswerte: Array<{ stichtag: IsoDatum; wert: Decimal }> }>;
  kredite: Array<{ id: string; name: string; zinsbindungBis: IsoDatum | null; buchungen: Array<{ datum: IsoDatum; art: string; betrag: Decimal }> }>;
  /** Einlagen, Rückzahlungen und Ausschüttungen der Gesellschafter (ohne Namen) */
  kapital: Array<{ datum: IsoDatum; art: "EINLAGE" | "AUSSCHUETTUNG"; betrag: Decimal }>;
  /** Beginn und Ende von Mietverträgen (nur Datum und Nutzungsart) */
  mietvertraege: Array<{ beginn: IsoDatum | null; ende: IsoDatum | null; gewerbe: boolean }>;
}

export interface Ereignis {
  datum: IsoDatum;
  art: "kauf" | "kredit" | "sondertilgung" | "zinsbindung" | "verkehrswert" | "einlage" | "ausschuettung" | "mietbeginn" | "mietende";
  text: string;
  quelle: string;
}

/** Ereignisse im Zeitraum [von, bis], nach Datum sortiert; Mietverträge je Monat gebündelt (nur Anzahl). */
export function sammleEreignisse(d: EreignisDaten, von: IsoDatum, bis: IsoDatum, t: Texte, f: Formatierer): Ereignis[] {
  const te = t.analysen.ereignisse;
  const im = (x: IsoDatum | null): x is IsoDatum => !!x && x >= von && x <= bis;
  const liste: Ereignis[] = [];
  for (const h of d.haeuser) {
    if (im(h.kaufdatum)) liste.push({ datum: h.kaufdatum, art: "kauf", text: fuelle(te.kauf, { haus: h.name }), quelle: te.quellen.haus });
    for (const v of h.verkehrswerte) if (im(v.stichtag)) liste.push({ datum: v.stichtag, art: "verkehrswert", text: fuelle(te.verkehrswert, { haus: h.name, wert: f.betrag(v.wert) }), quelle: te.quellen.verkehrswert });
  }
  for (const k of d.kredite) {
    if (im(k.zinsbindungBis)) liste.push({ datum: k.zinsbindungBis, art: "zinsbindung", text: fuelle(te.zinsbindung, { kredit: k.name }), quelle: te.quellen.kredit });
    for (const b of k.buchungen) {
      if (!im(b.datum)) continue;
      if (b.art === "AUSZAHLUNG") liste.push({ datum: b.datum, art: "kredit", text: fuelle(te.auszahlung, { kredit: k.name, betrag: f.betrag(b.betrag) }), quelle: te.quellen.buchung });
      if (b.art === "SONDERTILGUNG") liste.push({ datum: b.datum, art: "sondertilgung", text: fuelle(te.sondertilgung, { kredit: k.name, betrag: f.betrag(b.betrag) }), quelle: te.quellen.buchung });
    }
  }
  for (const b of d.kapital) {
    if (!im(b.datum)) continue;
    liste.push({ datum: b.datum, art: b.art === "EINLAGE" ? "einlage" : "ausschuettung", text: fuelle(b.art === "EINLAGE" ? te.einlage : te.ausschuettung, { betrag: f.betrag(b.betrag) }), quelle: te.quellen.kapital });
  }
  // Mietverträge: je Monat und Richtung nur die Anzahl (keine Mieternamen)
  const jeMonat = new Map<string, { datum: IsoDatum; art: "mietbeginn" | "mietende"; wohnen: number; gewerbe: number }>();
  for (const m of d.mietvertraege)
    for (const [datum, art] of [[m.beginn, "mietbeginn"], [m.ende, "mietende"]] as const) {
      if (!im(datum)) continue;
      const schluessel = `${datum.slice(0, 7)}|${art}`;
      const e = jeMonat.get(schluessel) ?? { datum: `${datum.slice(0, 7)}-01`, art, wohnen: 0, gewerbe: 0 };
      if (m.gewerbe) e.gewerbe++;
      else e.wohnen++;
      jeMonat.set(schluessel, e);
    }
  for (const e of jeMonat.values())
    liste.push({ datum: e.datum, art: e.art, text: fuelle(e.art === "mietbeginn" ? te.mietbeginn : te.mietende, { monat: f.datum(e.datum).slice(3), wohnen: e.wohnen, gewerbe: e.gewerbe }), quelle: te.quellen.miete });
  return liste.sort((a, b) => a.datum.localeCompare(b.datum) || a.art.localeCompare(b.art));
}

/** Abschnitt „Wesentliche Ereignisse“: Ereignisliste und Notizen „für Berichte“ als Fakten E… und N…. */
export function baueEreignisAbschnitt(
  ereignisse: Ereignis[],
  notizen: Array<{ text: string; quelle: string; datum: IsoDatum }>,
  s: FaktenSammler,
  t: Texte,
  f: Formatierer,
): Abschnitt {
  const id = "ereignisse";
  const te = t.analysen.ereignisse;
  const bloecke: Block[] = [{ art: "text", text: te.hinweis, ton: "hinweis" }];
  if (ereignisse.length === 0) bloecke.push({ art: "text", text: te.keine });
  else
    bloecke.push({
      art: "tabelle",
      spalten: [{ titel: te.spalten.datum, typ: "datum" }, { titel: te.spalten.ereignis }, { titel: te.spalten.quelle }],
      zeilen: ereignisse.map((x) => {
        const fakt = s.ereignis(id, x.text, x.datum, x.quelle);
        return [{ text: f.datum(x.datum), typ: "datum" as const, roh: x.datum, hinweis: fakt.id }, { text: x.text }, { text: x.quelle }];
      }),
    });
  if (notizen.length)
    bloecke.push({
      art: "tabelle",
      titel: te.notizen,
      spalten: [{ titel: te.spalten.datum, typ: "datum" }, { titel: te.spalten.erklaerung }, { titel: te.spalten.quelle }],
      zeilen: notizen.map((n) => {
        const fakt = s.notiz(id, n.text, n.quelle, n.datum);
        return [{ text: f.datum(n.datum), typ: "datum" as const, roh: n.datum, hinweis: fakt.id }, { text: n.text }, { text: n.quelle }];
      }),
    });
  return { id, titel: t.analysen.abschnitte.ereignisse, bloecke };
}
