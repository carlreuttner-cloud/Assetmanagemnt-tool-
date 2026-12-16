"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { fuelle, texte, type Texte } from "@/i18n";
import { dbMitVerkauften, pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { sichtbarkeitFuer, type Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { investorFilter } from "@/lib/daten/investoren";
import {
  BEARBEITBAR,
  KENNZAHL_EINHEIT,
  UEBERSCHREIBBAR,
  aenderungsSchluessel,
  eingabeQuelle,
  feldDefinition,
  istBearbeitbar,
  istUeberschreibbar,
  NEGATIV_ERLAUBT,
  type Aenderung,
  type BearbeitbareTabelle,
  type FeldDefinition,
} from "@/lib/bearbeiten";
import { alsDbDatum, heute, isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser } from "@/lib/formular";
import { zuText, type Decimal } from "@/lib/geld";
import type { Bereich } from "@/lib/auth/rechte";
import { ibanGueltig, ibanKompakt } from "@/lib/hv-konto";

export type SpeicherErgebnis = {
  ok?: string;
  fehler?: string;
  fehlerJe?: Record<string, string>;
  /** Änderung, die die eben gespeicherte wieder aufhebt (nur bei angelegten Einträgen wie dem Verkehrswert) */
  rueckgaengig?: Aenderung;
};

const text = z.string().max(2000);
const id = z.string().min(1).max(64);
const AENDERUNG = z.discriminatedUnion("art", [
  z.object({ art: z.literal("feld"), tabelle: z.string(), id, feld: z.string(), wert: text }),
  z.object({ art: z.literal("verkehrswert"), hausId: id, wert: text }),
  z.object({ art: z.literal("verkehrswertZurueck"), hausId: id, verkehrswertId: id }),
  z.object({ art: z.literal("ueberschreiben"), bezug: z.string(), bezugId: id, kennzahl: z.string(), wert: text }),
  z.object({ art: z.literal("berechnung"), bezug: z.string(), bezugId: id, kennzahl: z.string() }),
]);

type Geplant =
  | { art: "feld"; tabelle: BearbeitbareTabelle; id: string; feld: string; alt: string | null; neu: string | null; dbWert: unknown }
  | { art: "verkehrswert"; hausId: string; wert: Decimal }
  | { art: "verkehrswertZurueck"; verkehrswertId: string }
  | { art: "ueberschreiben"; bezug: string; bezugId: string; kennzahl: string; wert: Decimal }
  | { art: "berechnung"; bezug: string; bezugId: string; kennzahl: string };

/** Wie lange „Rückgängig“ für einen eben angelegten Eintrag möglich ist. */
const RUECKGAENGIG_MS = 2 * 60 * 1000;

const darfSehen = (ids: string[] | "alle", gesucht: string | null | undefined) => ids === "alle" || (!!gesucht && ids.includes(gesucht));

/** Rohform eines Werts für Verlauf und Vergleich: Dezimalzahl mit Punkt, Datum JJJJ-MM-TT, Text. */
function roh(wert: unknown): string | null {
  if (wert === null || wert === undefined || wert === "") return null;
  if (wert instanceof Date) return isoDatum(wert);
  if (typeof wert === "object" && "toFixed" in (wert as object)) return (wert as { toFixed(): string }).toFixed();
  return String(wert);
}

/** Liest den eingegebenen Text mit denselben Regeln wie die Formulare (deutsche Schreibweise, Pflichtfelder). */
function leseWert(def: FeldDefinition, eingabe: string, t: Texte, sprache: string, negativErlaubt = false): { dbWert: unknown; roh: string | null } {
  const fd = new FormData();
  fd.set("w", eingabe);
  const f = formularLeser(fd, sprache);
  const label = def.label(t);
  if (def.pflicht && !eingabe.trim()) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: label }));
  switch (def.typ) {
    case "betrag":
    case "flaeche": {
      const d = f.betragOptional("w", label);
      if (d && d.isNegative() && !negativErlaubt) throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: label }));
      return { dbWert: zuText(d), roh: d ? d.toFixed() : null };
    }
    case "prozent": {
      const d = f.prozentOptional("w", label);
      return { dbWert: zuText(d), roh: d ? d.toFixed() : null };
    }
    case "datum": {
      const d = f.datumOptional("w", label);
      return { dbWert: d ? alsDbDatum(d) : null, roh: d };
    }
    case "text": {
      const s = f.text("w");
      return { dbWert: s, roh: s };
    }
  }
}

type Delegate = {
  findFirst(args: unknown): Promise<Record<string, unknown> | null>;
  update(args: unknown): Promise<unknown>;
};
const delegate = (db: Kontext["db"], tabelle: BearbeitbareTabelle) =>
  (db as unknown as Record<string, Delegate>)[tabelle.charAt(0).toLowerCase() + tabelle.slice(1)];

/** Bezugsfelder je Tabelle, über die Sichtbarkeit (Datenfreigaben, Sperren, Zuweisungen) geprüft wird. */
const BEZUG: Record<BearbeitbareTabelle, Record<string, unknown>> = {
  Haus: { id: true },
  Einheit: { hausId: true },
  Mietverhaeltnis: { beginn: true, ende: true, einheit: { select: { hausId: true } } },
  Mieter: { mietverhaeltnisse: { select: { einheit: { select: { hausId: true } } } } },
  Kredit: { gesellschaftId: true },
  Gesellschaft: { id: true },
  HvKonto: { hausId: true },
  Bewirtschaftungskosten: { hausId: true },
  Versicherung: { hausId: true, gesellschaftId: true },
  Portfolio: { id: true },
  Gesellschafter: { gesellschaftId: true },
  Investor: { id: true },
  Hausverwaltung: { id: true },
  Gutachten: { hausId: true },
  Kreditsaldo: { kredit: { select: { gesellschaftId: true } } },
  Bankkontostand: { gesellschaftId: true },
  Kontobewegung: { gesellschaftId: true },
};

/** Lädt den Datensatz nur, wenn er für den Benutzer sichtbar ist (gleiche Regeln wie die Ansichten). */
async function sichtbarerDatensatz(kontext: Kontext, sicht: Sichtbarkeit, tabelle: BearbeitbareTabelle, datensatzId: string, feld: string) {
  const where: Record<string, unknown> = { id: datensatzId };
  // Investoren: nur solche mit einer Beteiligung an einer sichtbaren Gesellschaft (wie /investoren)
  if (tabelle === "Investor") Object.assign(where, investorFilter(sicht.gesellschaftIds));
  // Verkaufte Häuser bleiben änderbar (Verkaufsangaben berichtigen).
  const d = await delegate(tabelle === "Haus" ? dbMitVerkauften(kontext) : kontext.db, tabelle).findFirst({ where, select: { id: true, [feld]: true, ...BEZUG[tabelle] } });
  if (!d) return null;
  const hausId = (x: unknown) => (x as { hausId?: string } | undefined)?.hausId;
  const ges = (x: unknown) => (x as { gesellschaftId?: string } | undefined)?.gesellschaftId;
  let sichtbar: boolean;
  switch (tabelle) {
    case "Haus":
      sichtbar = darfSehen(sicht.hausIds, d.id as string);
      break;
    case "Einheit":
    case "HvKonto":
    case "Bewirtschaftungskosten":
    case "Gutachten":
      sichtbar = darfSehen(sicht.hausIds, d.hausId as string);
      break;
    case "Mietverhaeltnis":
      sichtbar = darfSehen(sicht.hausIds, hausId(d.einheit));
      break;
    case "Versicherung":
      sichtbar = d.hausId ? darfSehen(sicht.hausIds, d.hausId as string) : darfSehen(sicht.gesellschaftIds, d.gesellschaftId as string);
      break;
    case "Mieter":
      sichtbar = sicht.hausIds === "alle" || (d.mietverhaeltnisse as Array<{ einheit: unknown }>).some((m) => darfSehen(sicht.hausIds, hausId(m.einheit)));
      break;
    case "Kredit":
    case "Kontobewegung":
    case "Gesellschafter":
    case "Bankkontostand":
      sichtbar = darfSehen(sicht.gesellschaftIds, d.gesellschaftId as string);
      break;
    case "Kreditsaldo":
      sichtbar = darfSehen(sicht.gesellschaftIds, ges(d.kredit));
      break;
    case "Gesellschaft":
      sichtbar = darfSehen(sicht.gesellschaftIds, d.id as string);
      break;
    case "Portfolio":
      // Ein Portfolio bündelt Gesellschaften; umbenennen nur mit Sicht auf alle Gesellschaften (wie /portfolios).
      sichtbar = sicht.gesellschaftIds === "alle";
      break;
    case "Hausverwaltung":
      sichtbar = sicht.hausIds === "alle";
      break;
    case "Investor":
      sichtbar = true;
      break;
  }
  return sichtbar ? d : null;
}

async function bezugSichtbar(kontext: Kontext, sicht: Sichtbarkeit, bezug: string, bezugId: string) {
  if (bezug === "Haus") return darfSehen(sicht.hausIds, bezugId) && !!(await kontext.db.haus.findFirst({ where: { id: bezugId }, select: { id: true } }));
  if (bezug === "Gesellschaft")
    return darfSehen(sicht.gesellschaftIds, bezugId) && !!(await kontext.db.gesellschaft.findFirst({ where: { id: bezugId }, select: { id: true } }));
  return false;
}

/**
 * Speichert alle Änderungen des Bearbeiten-Modus gemeinsam (Grundregel 3). Zuerst wird alles geprüft
 * (Recht „schreiben“ im Bereich, Sichtbarkeit, Eingabe); bei einem Fehler wird nichts gespeichert.
 * Änderungen gehen an die Quelle (den Datensatz) und ins Änderungsprotokoll; je Feld wird zusätzlich
 * die Quelle „Eingabe am … durch …“ mit dem vorherigen Wert festgehalten.
 */
export async function speichereAenderungen(eingabe: unknown): Promise<SpeicherErgebnis> {
  const t0 = texte();
  const liste = z.array(AENDERUNG).max(500).safeParse(eingabe);
  if (!liste.success || liste.data.length === 0) return { fehler: t0.bearbeiten.ungueltig };
  const aenderungen = liste.data as Aenderung[];

  // Rechte: jede Änderung braucht „schreiben“ im Bereich ihres Datensatzes.
  const bereiche = new Set<Bereich>();
  for (const a of aenderungen) {
    if (a.art === "feld") {
      if (!istBearbeitbar(a.tabelle, a.feld)) return { fehler: t0.bearbeiten.ungueltig };
      bereiche.add(BEARBEITBAR[a.tabelle].bereich);
    } else if (a.art === "verkehrswert" || a.art === "verkehrswertZurueck") bereiche.add("haeuser");
    else {
      if (!istUeberschreibbar(a.bezug, a.kennzahl)) return { fehler: t0.bearbeiten.ungueltig };
      bereiche.add(UEBERSCHREIBBAR[a.bezug].bereich);
    }
  }
  let kontext: Kontext | null = null;
  for (const b of bereiche) kontext = await pruefeZugriff(b, "schreiben");
  if (!kontext) return { fehler: t0.bearbeiten.ungueltig };
  const t = texte(kontext.mandant.sprache);
  const sprache = kontext.mandant.sprache;
  const f = formatierer(kontext.mandant);

  const fehlerJe: Record<string, string> = {};
  const geplant: Geplant[] = [];
  const mietzeiten = new Map<string, { beginn: string | null; ende: string | null; schluessel: string }>();
  const sichtJe = new Map<Bereich, Sichtbarkeit>();
  const sichtFuer = (b: Bereich) => {
    if (!sichtJe.has(b)) sichtJe.set(b, sichtbarkeitFuer(kontext, b));
    return sichtJe.get(b)!;
  };
  for (const a of aenderungen) {
    const schluessel = aenderungsSchluessel(a);
    const sicht = sichtFuer(a.art === "feld" ? BEARBEITBAR[a.tabelle].bereich : a.art === "verkehrswert" || a.art === "verkehrswertZurueck" ? "haeuser" : UEBERSCHREIBBAR[a.bezug].bereich);
    try {
      if (a.art === "feld") {
        if (a.tabelle === "Mieter" && !kontext.rechte.hausverwaltungsdetails) throw new EingabeFehler(t.bearbeiten.keinZugriff);
        const def = feldDefinition(a.tabelle, a.feld);
        const d = await sichtbarerDatensatz(kontext, sicht, a.tabelle, a.id, a.feld);
        if (!d) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
        const w = leseWert(def, a.wert, t, sprache, NEGATIV_ERLAUBT.has(`${a.tabelle}.${a.feld}`));
        if (a.tabelle === "Portfolio" && a.feld === "name" && w.roh) {
          const doppelt = await kontext.db.portfolio.count({ where: { name: { equals: w.roh, mode: "insensitive" }, id: { not: a.id } } });
          if (doppelt > 0) throw new EingabeFehler(t.portfolios.nameDoppelt);
        }
        if ((a.tabelle === "HvKonto" || a.tabelle === "Kredit") && a.feld === "iban" && w.roh) {
          if (!ibanGueltig(w.roh)) throw new EingabeFehler(t.hvKonten.ibanUngueltig);
          w.roh = w.dbWert = ibanKompakt(w.roh);
        }
        const alt = roh(d[a.feld]);
        if (alt !== w.roh) geplant.push({ art: "feld", tabelle: a.tabelle, id: a.id, feld: a.feld, alt, neu: w.roh, dbWert: w.dbWert });
        if (a.tabelle === "Mietverhaeltnis" && (a.feld === "beginn" || a.feld === "ende")) {
          const z = mietzeiten.get(a.id) ?? { beginn: roh(d.beginn), ende: roh(d.ende), schluessel };
          z[a.feld] = w.roh;
          z.schluessel = schluessel;
          mietzeiten.set(a.id, z);
        }
      } else if (a.art === "verkehrswert") {
        if (!darfSehen(sicht.hausIds, a.hausId) || !(await kontext.db.haus.findFirst({ where: { id: a.hausId }, select: { id: true } })))
          throw new EingabeFehler(t.bearbeiten.nichtGefunden);
        const fd = new FormData();
        fd.set("w", a.wert);
        const wert = formularLeser(fd, sprache).betrag("w", t.kennzahlen.verkehrswert);
        if (!wert.isPositive()) throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: t.kennzahlen.verkehrswert }));
        geplant.push({ art: "verkehrswert", hausId: a.hausId, wert });
      } else if (a.art === "verkehrswertZurueck") {
        // Nur der eben im Bearbeiten-Modus angelegte Wert desselben Benutzers, nur kurz danach.
        const vw = darfSehen(sicht.hausIds, a.hausId)
          ? await kontext.db.verkehrswert.findFirst({ where: { id: a.verkehrswertId, hausId: a.hausId }, select: { id: true, quelle: true, erstelltAm: true } })
          : null;
        if (!vw) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
        const frisch = Date.now() - vw.erstelltAm.getTime() < RUECKGAENGIG_MS;
        if (!frisch || !vw.quelle?.endsWith(kontext.benutzer.name)) throw new EingabeFehler(t.bearbeiten.rueckgaengigZuSpaet);
        geplant.push({ art: "verkehrswertZurueck", verkehrswertId: vw.id });
      } else {
        if (!(await bezugSichtbar(kontext, sicht, a.bezug, a.bezugId))) throw new EingabeFehler(t.bearbeiten.nichtGefunden);
        if (a.art === "berechnung") geplant.push({ art: "berechnung", bezug: a.bezug, bezugId: a.bezugId, kennzahl: a.kennzahl });
        else {
          const fd = new FormData();
          fd.set("w", a.wert);
          const einheit = KENNZAHL_EINHEIT[a.kennzahl as keyof typeof KENNZAHL_EINHEIT];
          const leser = formularLeser(fd, sprache);
          const wert = einheit === "prozent" ? leser.prozent("w", t.bearbeiten.ueberschreiben) : leser.zahlOptional("w", t.bearbeiten.ueberschreiben);
          if (!wert) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: t.bearbeiten.ueberschreiben }));
          geplant.push({ art: "ueberschreiben", bezug: a.bezug, bezugId: a.bezugId, kennzahl: a.kennzahl, wert });
        }
      }
    } catch (fehler) {
      if (fehler instanceof EingabeFehler) fehlerJe[schluessel] = fehler.message;
      else throw fehler;
    }
  }
  for (const z of mietzeiten.values()) if (z.beginn && z.ende && z.ende < z.beginn) fehlerJe[z.schluessel] = t.bearbeiten.endeVorBeginn;
  if (Object.keys(fehlerJe).length > 0) return { fehler: t.bearbeiten.nichtGespeichert, fehlerJe };

  const jetzt = new Date();
  const quelle = eingabeQuelle(t, f.datumZeit(jetzt), kontext.benutzer.name);
  const { db } = kontext;
  let rueckgaengig: Aenderung | undefined;
  for (const g of geplant) {
    if (g.art === "feld") {
      await delegate(db, g.tabelle).update({ where: { id: g.id }, data: { [g.feld]: g.dbWert } });
      await db.wertquelle.create({
        data: { tabelle: g.tabelle, datensatzId: g.id, feld: g.feld, alterWert: g.alt, neuerWert: g.neu, benutzerId: kontext.benutzer.id, benutzerName: kontext.benutzer.name, zeitpunkt: jetzt } as never,
      });
    } else if (g.art === "verkehrswert") {
      const vw = await db.verkehrswert.create({ data: { hausId: g.hausId, wert: g.wert.toFixed(2), stichtag: alsDbDatum(heute()), quelle } as never, select: { id: true } });
      rueckgaengig = { art: "verkehrswertZurueck", hausId: g.hausId, verkehrswertId: vw.id };
    } else if (g.art === "verkehrswertZurueck") {
      await db.verkehrswert.delete({ where: { id: g.verkehrswertId } });
    } else {
      await db.ueberschreibung.updateMany({
        where: { bezug: g.bezug, bezugId: g.bezugId, kennzahl: g.kennzahl, aufgehobenAm: null },
        data: { aufgehobenAm: jetzt, aufgehobenVon: kontext.benutzer.name },
      });
      if (g.art === "ueberschreiben")
        await db.ueberschreibung.create({
          data: { bezug: g.bezug, bezugId: g.bezugId, kennzahl: g.kennzahl, wert: g.wert.toFixed(6), benutzerId: kontext.benutzer.id, benutzerName: kontext.benutzer.name, erstelltAm: jetzt } as never,
        });
    }
  }
  refresh();
  return { ok: fuelle(t.bearbeiten.gespeichert, { anzahl: geplant.length }), rueckgaengig };
}

/**
 * Speichert eine einzelne Änderung sofort (Bearbeiten-Modus: Speichern je Feld). Gleiche Prüfungen wie
 * `speichereAenderungen`; bei einem Fehler wird nichts gespeichert und der Fehler am Feld erklärt.
 */
export async function speichereFeld(eingabe: unknown): Promise<SpeicherErgebnis> {
  return speichereAenderungen([eingabe]);
}
