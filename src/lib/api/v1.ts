import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { darf, type Bereich } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { heute, isoDatum } from "@/lib/datum";
import { alsKreditDaten, erlaubt } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { restschuldNachweis } from "@/lib/kredit";
import { jahresNettokaltmiete } from "@/lib/miete";
import { reiterErlaubt } from "@/lib/navigation";

/**
 * Lese-API Version 1. Jede Ressource prüft Bereich und Reiter wie die App-Seite gleichen
 * Inhalts und filtert nach der Sichtbarkeit des Schlüssel-Inhabers. Beträge kommen als Text
 * (Dezimal, Punkt als Trenner), Daten als JJJJ-MM-TT; fehlende Werte sind null.
 */
export const MAX_ANZAHL = 500;

const txt = (w: { toFixed(): string } | null | undefined) => (w === null || w === undefined ? null : dezimal(w).toFixed(2));

type Abruf = (kontext: Kontext, s: { skip: number; take: number }) => Promise<{ daten: unknown[]; gesamt: number }>;

export const RESSOURCEN: Record<string, { bereich: Bereich; pfad: string; abruf: Abruf }> = {
  gesellschaften: {
    bereich: "gesellschaften",
    pfad: "/gesellschaften",
    async abruf(kontext, s) {
      const sicht = await sichtbarkeit(kontext);
      const where = { id: erlaubt(sicht.gesellschaftIds) };
      const [zeilen, gesamt] = await Promise.all([
        kontext.db.gesellschaft.findMany({ where, orderBy: { name: "asc" }, ...s, select: { id: true, name: true, rechtsform: true, registernummer: true, portfolioId: true } }),
        kontext.db.gesellschaft.count({ where }),
      ]);
      return { daten: zeilen, gesamt };
    },
  },
  haeuser: {
    bereich: "haeuser",
    pfad: "/haeuser",
    async abruf(kontext, s) {
      const sicht = await sichtbarkeit(kontext);
      const where = { id: erlaubt(sicht.hausIds) };
      const [zeilen, gesamt] = await Promise.all([
        kontext.db.haus.findMany({
          where,
          orderBy: { bezeichnung: "asc" },
          ...s,
          select: { id: true, gesellschaftId: true, bezeichnung: true, strasse: true, plz: true, ort: true, land: true, kaufpreis: true, kaufdatum: true, verkehrswerte: { orderBy: { stichtag: "desc" }, take: 1, select: { wert: true, stichtag: true, quelle: true } } },
        }),
        kontext.db.haus.count({ where }),
      ]);
      return {
        daten: zeilen.map(({ verkehrswerte, ...h }) => ({
          ...h,
          kaufpreis: txt(h.kaufpreis),
          kaufdatum: isoDatum(h.kaufdatum),
          verkehrswert: verkehrswerte[0] ? { wert: txt(verkehrswerte[0].wert), stichtag: isoDatum(verkehrswerte[0].stichtag), quelle: verkehrswerte[0].quelle } : null,
        })),
        gesamt,
      };
    },
  },
  einheiten: {
    bereich: "haeuser",
    pfad: "/einheiten",
    async abruf(kontext, s) {
      const sicht = await sichtbarkeit(kontext);
      const where = { hausId: erlaubt(sicht.hausIds) };
      const [zeilen, gesamt] = await Promise.all([
        kontext.db.einheit.findMany({ where, orderBy: [{ hausId: "asc" }, { bezeichnung: "asc" }], ...s, select: { id: true, hausId: true, bezeichnung: true, art: true, flaeche: true, lage: true, erwarteteMiete: true } }),
        kontext.db.einheit.count({ where }),
      ]);
      return { daten: zeilen.map(({ erwarteteMiete, ...e }) => ({ ...e, flaeche: txt(e.flaeche), erwarteteMieteMonat: txt(erwarteteMiete) })), gesamt };
    },
  },
  mietverhaeltnisse: {
    bereich: "mieter",
    pfad: "/mieter",
    async abruf(kontext, s) {
      const sicht = await sichtbarkeit(kontext);
      const where = { einheit: { hausId: erlaubt(sicht.hausIds) } };
      const [zeilen, gesamt] = await Promise.all([
        kontext.db.mietverhaeltnis.findMany({
          where,
          orderBy: [{ einheitId: "asc" }, { beginn: "asc" }],
          ...s,
          select: { id: true, einheitId: true, beginn: true, ende: true, sollMiete: true, istMiete: true, letzteMieterhoehung: true, rueckstand: true, rueckstandStichtag: true, mieter: { select: { id: true, name: true } } },
        }),
        kontext.db.mietverhaeltnis.count({ where }),
      ]);
      return {
        daten: zeilen.map((m) => ({
          id: m.id,
          einheitId: m.einheitId,
          mieter: m.mieter,
          beginn: isoDatum(m.beginn),
          ende: isoDatum(m.ende),
          sollMieteMonat: txt(m.sollMiete),
          sollJahresnettokaltmiete: jahresNettokaltmiete(m.sollMiete).toFixed(2),
          istMieteMonat: txt(m.istMiete),
          istJahresnettokaltmiete: jahresNettokaltmiete(m.istMiete).toFixed(2),
          letzteMieterhoehung: isoDatum(m.letzteMieterhoehung),
          rueckstand: txt(m.rueckstand),
          rueckstandStichtag: isoDatum(m.rueckstandStichtag),
        })),
        gesamt,
      };
    },
  },
  kredite: {
    bereich: "gesellschaften",
    pfad: "/kredite",
    async abruf(kontext, s) {
      const sicht = await sichtbarkeit(kontext);
      const where = { gesellschaftId: erlaubt(sicht.gesellschaftIds) };
      const [zeilen, gesamt] = await Promise.all([
        kontext.db.kredit.findMany({
          where,
          orderBy: { bezeichnung: "asc" },
          ...s,
          include: {
            haeuser: { select: { hausId: true, anteilProzent: true } },
            buchungen: { select: { datum: true, art: true, betrag: true, saldoNach: true } },
            salden: { select: { id: true, stichtag: true, stichtagHinweis: true, art: true, betrag: true, quelle: true, quelleText: true, status: true } },
            tilgungsplaene: { select: { version: true, gueltigAb: true, zeilen: true } },
          },
        }),
        kontext.db.kredit.count({ where }),
      ]);
      const stichtag = heute();
      return {
        daten: zeilen.map((k) => {
          const n = restschuldNachweis(alsKreditDaten(k), stichtag);
          return {
            id: k.id,
            gesellschaftId: k.gesellschaftId,
            bezeichnung: k.bezeichnung,
            bank: k.bank,
            kreditart: k.kreditart,
            kreditnummer: k.kreditnummer,
            ursprungsbetrag: txt(k.ursprungsbetrag),
            zinsArt: k.zinsArt,
            sollzinsProzent: k.sollzins === null ? null : dezimal(k.sollzins).toString(),
            referenzzins: k.referenzzins,
            margeProzent: k.marge === null ? null : dezimal(k.marge).toString(),
            zinsbindungBis: isoDatum(k.zinsbindungBis),
            laufzeitBis: isoDatum(k.laufzeitBis),
            haeuser: k.haeuser.map((h) => ({ hausId: h.hausId, anteilProzent: dezimal(h.anteilProzent).toString() })),
            restschuld: n ? { betrag: n.betrag.toFixed(2), stichtag: n.stichtag, herkunft: n.herkunft, quelle: n.quelle, quelleText: n.quelleText } : null,
          };
        }),
        gesamt,
      };
    },
  },
};

/** Ressourcen, die der Schlüssel-Inhaber lesen darf (gleiche Bereichs- und Reiterrechte wie in der App). */
export function erlaubteRessourcen(kontext: Kontext): string[] {
  return Object.entries(RESSOURCEN)
    .filter(([, r]) => darf(kontext.rechte, r.bereich, "lesen") && reiterErlaubt(kontext.rechte, r.pfad))
    .map(([name]) => name);
}

export function json(status: number, daten: unknown) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
