import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { sichtbarkeit, type Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { basisDb } from "@/lib/db/client";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, type Decimal } from "@/lib/geld";
import { ansichtStichtag } from "@/lib/stand";
import {
  GEBAEUDE_ARTEN,
  VORLAUF_ABLAUF_TAGE,
  VORLAUF_KUENDIGUNG_TAGE,
  bewertePolice,
  nachfolger,
  ohneSicherungsschein,
  pflichtdeckung,
  policeAktiv,
  policenFuerHaus,
  pruefeAuflage,
  summiere,
  unterversicherung,
  vergleichswert,
  versicherungssumme,
  versicherungsTermine,
  type AuflageDaten,
  type AuflagePruefung,
  type Deckung,
  type PoliceBewertung,
  type PoliceDaten,
  type Summe,
  type Teilsumme,
  type Unterversicherung,
  type Vergleichswert,
  type Vorlauf,
} from "@/lib/versicherung";
import { erlaubt } from "./portfolio";
import type { Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import type { FristEingabe } from "@/lib/fristen";
import type { Warnung } from "@/lib/warnungen";

/** Eingeschränkte Rollen sehen Policen ihrer Häuser und Gesellschaftspolicen ihrer Gesellschaften. */
export function versicherungFilter(sicht: Sichtbarkeit) {
  if (sicht.gesellschaftIds === "alle" && sicht.hausIds === "alle") return {};
  const g = sicht.gesellschaftIds === "alle" ? undefined : { in: sicht.gesellschaftIds };
  return {
    OR: [
      { hausId: sicht.hausIds === "alle" ? { not: null } : { in: sicht.hausIds } },
      { hausId: null, gesellschaftId: g },
    ],
  };
}

/** Vorlaufzeiten des Mandanten (Einstellungen); Voreinstellung 90 bzw. 30 Tage. */
export async function ladeVorlauf(kontext: Kontext): Promise<Vorlauf> {
  const m = await basisDb.mandant.findUnique({ where: { id: kontext.mandant.id }, select: { versicherungVorlaufAblaufTage: true, versicherungVorlaufKuendigungTage: true } });
  return { ablaufTage: m?.versicherungVorlaufAblaufTage ?? VORLAUF_ABLAUF_TAGE, kuendigungTage: m?.versicherungVorlaufKuendigungTage ?? VORLAUF_KUENDIGUNG_TAGE };
}

/** Vorlaufzeiten ändern (mit Eintrag im Änderungsprotokoll). */
export async function speichereVorlauf(kontext: Kontext, neu: Vorlauf): Promise<void> {
  const vorher = await ladeVorlauf(kontext);
  if (vorher.ablaufTage === neu.ablaufTage && vorher.kuendigungTage === neu.kuendigungTage) return;
  await basisDb.$transaction([
    basisDb.mandant.update({ where: { id: kontext.mandant.id }, data: { versicherungVorlaufAblaufTage: neu.ablaufTage, versicherungVorlaufKuendigungTage: neu.kuendigungTage } }),
    basisDb.aenderungsprotokoll.create({
      data: {
        mandantId: kontext.mandant.id,
        benutzerId: kontext.benutzer.id,
        tabelle: "Mandant",
        datensatzId: kontext.mandant.id,
        aktion: "GEAENDERT",
        alteWerte: { versicherungVorlaufAblaufTage: vorher.ablaufTage, versicherungVorlaufKuendigungTage: vorher.kuendigungTage },
        neueWerte: { versicherungVorlaufAblaufTage: neu.ablaufTage, versicherungVorlaufKuendigungTage: neu.kuendigungTage },
      },
    }),
  ]);
}

const d = (x: { toFixed(): string } | null | undefined): Decimal | null => (x == null ? null : dezimal(x));

export type PoliceZeile = PoliceDaten & {
  bezeichnung: string | null;
  versicherer: string;
  makler: string | null;
  policennummer: string | null;
  versicherungsnehmer: string | null;
  selbstbehalt: Decimal | null;
  zahlweise: string | null;
  mietausfallMonate: number | null;
  quelle: string | null;
  stand: IsoDatum | null;
  notiz: string | null;
  haus: { id: string; bezeichnung: string } | null;
  gesellschaft: { id: string; name: string };
  kreditNamen: Map<string, { bezeichnung: string; bank: string | null }>;
  dokumente: number;
  // berechnet
  bewertung: PoliceBewertung;
  summe: Summe;
  nachfolger: { id: string; versicherer: string } | null;
  /** Bankkredite des Hauses (bzw. der Gesellschaft) ohne Sicherungsschein auf dieser Police */
  ohneSchein: string[];
};

export type HausVersicherung = {
  id: string;
  bezeichnung: string;
  gesellschaftId: string;
  gesellschaft: string;
  flaeche: Decimal | null;
  nurGewerbe: boolean;
  wiederaufbauwert: Decimal | null;
  vergleich: Vergleichswert | null;
  gutachten: { stichtag: IsoDatum; gutachter: string | null } | null;
  deckung: Deckung[];
  unterversicherung: Unterversicherung;
  /** Jahresprämie der aktiven Policen des Hauses (ohne Gesellschaftspolicen) */
  praemie: Teilsumme;
  policen: number;
};

export type KreditAuflagen = {
  kredit: { id: string; bezeichnung: string; bank: string | null; gesellschaftId: string; gesellschaft: string };
  auflagen: Array<AuflageDaten & { quelle: string | null; notiz: string | null }>;
  pruefungen: AuflagePruefung[];
};

/**
 * Lädt alle sichtbaren Policen mit Häusern, Krediten und Auflagen und rechnet Status, Deckung,
 * Unterversicherung und Auflagen zum Stichtag der Ansicht.
 * `bereich`: Portfolio-Auswahl der Ansicht berücksichtigen (Listen), sonst voller Datenumfang (Prüfungen).
 */
export async function ladeVersicherungen(kontext: Kontext, optionen: { bereich?: boolean; stichtag?: IsoDatum } = {}) {
  const { db } = kontext;
  const sicht = optionen.bereich ? await bereichsSicht(kontext) : await sichtbarkeit(kontext);
  const stichtag = optionen.stichtag ?? ansichtStichtag(kontext);
  const [vorlauf, roh, haeuserRoh, kredite, auflagenRoh] = await Promise.all([
    ladeVorlauf(kontext),
    db.versicherung.findMany({
      where: { AND: [versicherungFilter(sicht), { gesellschaftId: erlaubt(sicht.gesellschaftIds) }] },
      orderBy: [{ gesellschaft: { name: "asc" } }, { art: "asc" }, { beginn: "asc" }],
      include: {
        haus: { select: { id: true, bezeichnung: true } },
        gesellschaft: { select: { id: true, name: true } },
        kredite: { select: { kreditId: true, sicherungsschein: true, sicherungsscheinDatum: true, nachweisAnBankAm: true, kredit: { select: { bezeichnung: true, bank: true } } } },
        _count: { select: { dokumente: true } },
      },
    }),
    db.haus.findMany({
      where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds) },
      orderBy: { bezeichnung: "asc" },
      select: {
        id: true,
        bezeichnung: true,
        gesellschaftId: true,
        wiederaufbauwert: true,
        gesellschaft: { select: { name: true } },
        einheiten: { select: { art: true, flaeche: true } },
        gutachten: { orderBy: { stichtag: "desc" }, take: 1, select: { stichtag: true, gutachter: true, gebaeudewert: true, verkehrswert: true, bodenwert: true } },
        kredite: { select: { kreditId: true, kredit: { select: { kreditart: true } } } },
      },
    }),
    db.kredit.findMany({
      where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
      select: { id: true, bezeichnung: true, bank: true, kreditart: true, gesellschaftId: true, gesellschaft: { select: { name: true } }, haeuser: { select: { hausId: true } } },
    }),
    db.versicherungsauflage.findMany({ orderBy: { art: "asc" } }),
  ]);

  const kreditVon = new Map(kredite.map((k) => [k.id, k]));
  const auflagen = auflagenRoh
    .filter((a) => kreditVon.has(a.kreditId))
    .map((a) => ({ id: a.id, kreditId: a.kreditId, art: a.art, sicherungsscheinErforderlich: a.sicherungsscheinErforderlich, nachweisErsterTermin: isoDatum(a.nachweisErsterTermin), nachweisIntervallMonate: a.nachweisIntervallMonate, quelle: a.quelle, notiz: a.notiz }));

  const policen: Array<Omit<PoliceZeile, "bewertung" | "summe" | "nachfolger" | "ohneSchein">> = roh.map((p) => ({
    id: p.id,
    gesellschaftId: p.gesellschaftId,
    hausId: p.hausId,
    art: p.art,
    beginn: isoDatum(p.beginn),
    ablauf: isoDatum(p.ablauf),
    kuendigungsfristMonate: p.kuendigungsfristMonate,
    automatischeVerlaengerung: p.automatischeVerlaengerung,
    verlaengerungMonate: p.verlaengerungMonate,
    kuendigenZum: isoDatum(p.kuendigenZum),
    gekuendigtZum: isoDatum(p.gekuendigtZum),
    versicherungssumme: d(p.versicherungssumme),
    wert1914: d(p.wert1914),
    anpassungsfaktor: d(p.anpassungsfaktor),
    jahrespraemie: d(p.jahrespraemie),
    risiken: { feuer: p.feuer, leitungswasser: p.leitungswasser, sturmHagel: p.sturmHagel, elementar: p.elementar, mietausfall: p.mietausfall },
    kredite: p.kredite.map((k) => ({ kreditId: k.kreditId, sicherungsschein: k.sicherungsschein, sicherungsscheinDatum: isoDatum(k.sicherungsscheinDatum), nachweisAnBankAm: isoDatum(k.nachweisAnBankAm) })),
    bezeichnung: p.bezeichnung,
    versicherer: p.versicherer,
    makler: p.makler,
    policennummer: p.policennummer,
    versicherungsnehmer: p.versicherungsnehmer,
    selbstbehalt: d(p.selbstbehalt),
    zahlweise: p.zahlweise,
    mietausfallMonate: p.mietausfallMonate,
    quelle: p.quelle,
    stand: isoDatum(p.stand),
    notiz: p.notiz,
    haus: p.haus,
    gesellschaft: p.gesellschaft,
    kreditNamen: new Map(p.kredite.map((k) => [k.kreditId, k.kredit])),
    dokumente: p._count.dokumente,
  }));

  const haeuserBasis = haeuserRoh.map((h) => {
    const flaechen = h.einheiten.filter((e) => e.art !== "STELLPLATZ");
    return {
      ...h,
      nurGewerbe: flaechen.length > 0 && flaechen.every((e) => e.art === "GEWERBE"),
      flaeche: flaechen.length ? flaechen.reduce((s, e) => s.plus(dezimal(e.flaeche)), dezimal(0)) : null,
      bankKredite: h.kredite.filter((k) => k.kredit.kreditart === "BANK").map((k) => k.kreditId),
    };
  });
  const hausVon = new Map(haeuserBasis.map((h) => [h.id, h]));

  // Auflagen je belastetem Haus prüfen
  const pruefungen: AuflagePruefung[] = [];
  for (const a of auflagen) {
    for (const { hausId } of kreditVon.get(a.kreditId)!.haeuser) {
      const h = hausVon.get(hausId);
      if (h) pruefungen.push(pruefeAuflage(a, h, policen, stichtag));
    }
  }
  // Policen, deren Nachweis an die Bank fehlt (Sicherungsschein oder Nachweis zum Termin)
  const nachweisFehlt = new Set(pruefungen.filter((p) => p.mangel.includes("ohneSicherungsschein") || p.mangel.includes("nachweisFehlt")).flatMap((p) => p.policeIds));
  const auflagenArten = (kreditId: string) => auflagen.filter((a) => a.kreditId === kreditId).map((a) => a.art);
  const bankKrediteGesellschaft = (gesellschaftId: string) => [...new Set(haeuserBasis.filter((h) => h.gesellschaftId === gesellschaftId).flatMap((h) => h.bankKredite))];

  const zeilen: PoliceZeile[] = policen.map((p) => {
    const n = nachfolger(p, policen, stichtag);
    const bank = p.hausId ? (hausVon.get(p.hausId)?.bankKredite ?? []) : bankKrediteGesellschaft(p.gesellschaftId);
    const bewertung = bewertePolice(p, stichtag, vorlauf, nachweisFehlt.has(p.id));
    return {
      ...p,
      bewertung,
      summe: versicherungssumme(p),
      nachfolger: n ? { id: n.id, versicherer: n.versicherer } : null,
      // abgelaufene Policen brauchen keinen Sicherungsschein mehr
      ohneSchein: bewertung.status.includes("abgelaufen") ? [] : ohneSicherungsschein(p, bank, auflagenArten),
    };
  });

  const haeuser: HausVersicherung[] = haeuserBasis.map((h) => {
    const hausAuflagen = auflagen.filter((a) => h.kredite.some((k) => k.kreditId === a.kreditId));
    const eigene = zeilen.filter((p) => p.hausId === h.id);
    const aktiveGebaeude = eigene.filter((p) => GEBAEUDE_ARTEN.includes(p.art) && policeAktiv(p, stichtag) === true && (p.art === "WOHNGEBAEUDE" || h.nurGewerbe));
    const g = h.gutachten[0];
    const vergleich = vergleichswert(d(h.wiederaufbauwert), g ? { stichtag: isoDatum(g.stichtag), gebaeudewert: d(g.gebaeudewert), verkehrswert: dezimal(g.verkehrswert), bodenwert: d(g.bodenwert) } : null);
    return {
      id: h.id,
      bezeichnung: h.bezeichnung,
      gesellschaftId: h.gesellschaftId,
      gesellschaft: h.gesellschaft.name,
      flaeche: h.flaeche,
      nurGewerbe: h.nurGewerbe,
      wiederaufbauwert: d(h.wiederaufbauwert),
      vergleich,
      gutachten: g ? { stichtag: isoDatum(g.stichtag), gutachter: g.gutachter } : null,
      deckung: pflichtdeckung(h, policen, hausAuflagen, stichtag),
      unterversicherung: unterversicherung(aktiveGebaeude.map((p) => p.summe.wert), vergleich),
      praemie: summiere(eigene.filter((p) => policeAktiv(p, stichtag) !== false).map((p) => p.jahrespraemie)),
      policen: policenFuerHaus(h, zeilen).length,
    };
  });

  const kreditAuflagen: KreditAuflagen[] = [...new Set(auflagen.map((a) => a.kreditId))].map((kreditId) => {
    const k = kreditVon.get(kreditId)!;
    return {
      kredit: { id: k.id, bezeichnung: k.bezeichnung, bank: k.bank, gesellschaftId: k.gesellschaftId, gesellschaft: k.gesellschaft.name },
      auflagen: auflagen.filter((a) => a.kreditId === kreditId),
      pruefungen: pruefungen.filter((p) => p.auflage.kreditId === kreditId),
    };
  });

  return { stichtag, vorlauf, policen: zeilen, haeuser, kreditAuflagen, sicht };
}

export type Versicherungsdaten = Awaited<ReturnType<typeof ladeVersicherungen>>;

/** Jahresprämie je Gesellschaft: Häuser und Gesellschaftspolicen der aktiven Policen. */
export function praemieJeGesellschaft(daten: Versicherungsdaten): Map<string, { name: string; praemie: Teilsumme; flaeche: Decimal | null; flaecheVollstaendig: boolean }> {
  const aus = new Map<string, { name: string; werte: Array<Decimal | null>; flaeche: Decimal; flaecheVollstaendig: boolean }>();
  for (const h of daten.haeuser) {
    const x = aus.get(h.gesellschaftId) ?? { name: h.gesellschaft, werte: [], flaeche: dezimal(0), flaecheVollstaendig: true };
    if (h.flaeche) x.flaeche = x.flaeche.plus(h.flaeche);
    else x.flaecheVollstaendig = false;
    aus.set(h.gesellschaftId, x);
  }
  for (const p of daten.policen) {
    if (policeAktiv(p, daten.stichtag) === false) continue;
    const x = aus.get(p.gesellschaftId) ?? { name: p.gesellschaft.name, werte: [], flaeche: dezimal(0), flaecheVollstaendig: false };
    x.werte.push(p.jahrespraemie);
    aus.set(p.gesellschaftId, x);
  }
  return new Map(
    [...aus.entries()].map(([id, x]) => [id, { name: x.name, praemie: summiere(x.werte), flaeche: x.flaecheVollstaendig && !x.flaeche.isZero() ? x.flaeche : null, flaecheVollstaendig: x.flaecheVollstaendig }]),
  );
}

/**
 * Termine für Fristenkalender (und darüber die Arbeitsliste): Ablauf, letzter Kündigungstermin,
 * verpasste Kündigung, Ablauf ohne Nachfolger und Nachweise an die Bank laut Kreditauflage.
 */
export function versicherungsFristen(daten: Versicherungsdaten, t: Texte, f: Formatierer): Pick<FristEingabe, "versicherungen" | "versicherungsluecken"> {
  const tv = t.versicherungen;
  const versicherungen: NonNullable<FristEingabe["versicherungen"]> = [];
  const versicherungsluecken: NonNullable<FristEingabe["versicherungsluecken"]> = [];
  const titel = (p: PoliceZeile) => `${p.haus?.bezeichnung ?? tv.gesellschaftspolice} · ${tv.artenKurz[p.art]}`;
  for (const p of daten.policen) {
    const href = `/versicherungen/${p.id}`;
    const lz = p.bewertung.laufzeit;
    const basis = { titel: titel(p), gesellschaftId: p.gesellschaftId, gesellschaft: p.gesellschaft.name, href };
    for (const x of versicherungsTermine(p.bewertung, !!p.nachfolger, daten.stichtag)) {
      versicherungen.push({
        ...basis,
        art: x.art,
        datum: x.datum,
        werte: {
          versicherer: p.versicherer,
          zum: f.datum(x.art === "verpasst" ? p.kuendigenZum : (lz.kuendigungstermin?.zumAblauf ?? lz.periodeEnde)),
          frist: String(p.kuendigungsfristMonate ?? ""),
        },
      });
    }
    if (!p.bewertung.status.includes("abgelaufen") && !p.bewertung.status.includes("zukuenftig")) {
      if (!lz.periodeEnde) versicherungsluecken.push({ titel: basis.titel, gesellschaft: basis.gesellschaft, href, fehlt: tv.ablaufFehlt });
      else if (lz.fristFehlt) versicherungsluecken.push({ titel: basis.titel, gesellschaft: basis.gesellschaft, href, fehlt: tv.fristFehlt });
    }
  }
  const hausName = new Map(daten.haeuser.map((h) => [h.id, h.bezeichnung]));
  const policeVon = new Map(daten.policen.map((p) => [p.id, p]));
  for (const k of daten.kreditAuflagen) {
    for (const pr of k.pruefungen) {
      const p = pr.policeIds.map((id) => policeVon.get(id)).find(Boolean);
      if (!p) continue;
      const basis = {
        titel: `${hausName.get(pr.hausId) ?? ""} · ${tv.artenKurz[pr.auflage.art]}`,
        gesellschaftId: k.kredit.gesellschaftId,
        gesellschaft: k.kredit.gesellschaft,
        href: `/versicherungen/${p.id}`,
      };
      const werte = { versicherer: p.versicherer, bank: k.kredit.bank ?? k.kredit.bezeichnung, monate: String(pr.auflage.nachweisIntervallMonate ?? ""), datum: f.datum(pr.letzterTermin) };
      if (pr.mangel.includes("nachweisFehlt") && pr.letzterTermin) versicherungen.push({ ...basis, art: "nachweisFaellig", datum: pr.letzterTermin, werte });
      if (pr.naechsterTermin) versicherungen.push({ ...basis, art: "nachweis", datum: pr.naechsterTermin, werte });
    }
  }
  return { versicherungen, versicherungsluecken };
}

/**
 * Warnungen für Übersicht und Arbeitsliste (ohne Ampel-Wirkung, siehe NUR_HINWEIS): Police abgelaufen
 * ohne Nachfolger (dringend), Kündigung verpasst, Ablauf/Kündigung bald, Lücke in der Pflichtdeckung,
 * nicht erfüllte Versicherungsauflage eines Kredits.
 */
export function versicherungsWarnungen(daten: Versicherungsdaten, mitKrediten: boolean): Warnung[] {
  const w: Warnung[] = [];
  for (const p of daten.policen) {
    const b = p.bewertung;
    const lz = b.laufzeit;
    const basis = { policeId: p.id, gesellschaftId: p.gesellschaftId, hausId: p.hausId, versicherer: p.versicherer, versicherungsart: p.art };
    if (b.status.includes("abgelaufen")) {
      if (!p.nachfolger && lz.periodeEnde) w.push({ art: "versicherung", stufe: "hoch", grund: "ohneNachfolger", datum: lz.periodeEnde, ...basis });
      continue;
    }
    if (b.verpasst) w.push({ art: "versicherung", stufe: "hoch", grund: "verpasst", datum: b.verpasst, ...basis });
    else if (b.status.includes("kuendigungBald") && lz.kuendigungstermin) w.push({ art: "versicherung", stufe: "mittel", grund: "kuendigungBald", datum: lz.kuendigungstermin.datum, ...basis });
    if (b.status.includes("laeuftBald") && lz.periodeEnde) w.push({ art: "versicherung", stufe: "mittel", grund: "laeuftBald", datum: lz.periodeEnde, ...basis });
  }
  for (const h of daten.haeuser) {
    const fehlt = h.deckung.filter((d) => d.ergebnis === "fehlt").map((d) => d.art);
    const unklar = h.deckung.filter((d) => d.ergebnis === "unklar").map((d) => d.art);
    if (fehlt.length || unklar.length) w.push({ art: "versicherungsluecke", stufe: fehlt.length ? "hoch" : "mittel", hausId: h.id, fehlt, unklar });
  }
  if (mitKrediten) {
    for (const k of daten.kreditAuflagen) {
      for (const pr of k.pruefungen) {
        if (!pr.mangel.length) continue;
        w.push({ art: "versicherungsauflage", stufe: pr.mangel.includes("keinePolice") ? "hoch" : "mittel", kreditId: k.kredit.id, hausId: pr.hausId, versicherungsart: pr.auflage.art, mangel: pr.mangel });
      }
    }
  }
  return w;
}
