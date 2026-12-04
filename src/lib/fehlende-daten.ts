/**
 * Übersicht „Fehlende Daten“ (Teil 3): ermittelt je Gesellschaft, Haus, Einheit und Kredit die
 * fehlenden Ausgangswerte aus der zentralen Tabelle DATENHILFE und sortiert sie nach Wichtigkeit
 * (Gewicht des Felds, dann Anzahl der Kennzahlen, die ohne den Wert unbekannt bleiben).
 * Reine Funktionen; geschätzt oder ergänzt wird nichts.
 */
import { hilfeEintrag, wichtigkeit, type HilfeBezug, type HilfeFeld } from "./datenhilfe";
import type { IsoDatum } from "./datum";
import { istAktiv, type HausDaten } from "./kennzahlen";
import { kostenJahr } from "./bewirtschaftung";
import { kapitaldienstJahr, restschuldNachweis, type KreditDaten, type ReferenzWert } from "./kredit";

export interface LueckenHaus extends HausDaten {
  name: string;
  kaufdatum: IsoDatum | null;
  /** Bodenwert aus einem Gutachten bekannt */
  bodenwertBekannt: boolean;
  einheitNamen: Record<string, string>;
}

export interface LueckenKredit {
  daten: KreditDaten;
  name: string;
}

export interface FehlenderWert {
  feld: HilfeFeld;
  bezug: HilfeBezug;
  /** Haus, Einheit oder Kredit, an dem der Wert nachgetragen wird */
  objektId: string;
  objektName: string;
  gesellschaftId: string;
  /** Haus des Objekts (bei Krediten das erste belastete Haus, falls vorhanden) */
  hausId: string | null;
  rang: number;
}

/** Alle fehlenden Ausgangswerte zum Stichtag, wichtigste zuerst. */
export function ermittleFehlendeDaten(haeuser: LueckenHaus[], kredite: LueckenKredit[], stichtag: IsoDatum, referenzwerte?: ReferenzWert[]): FehlenderWert[] {
  const liste: FehlenderWert[] = [];
  const neu = (feld: HilfeFeld, objektId: string, objektName: string, gesellschaftId: string, hausId: string | null) =>
    liste.push({ feld, bezug: hilfeEintrag(feld).bezug, objektId, objektName, gesellschaftId, hausId, rang: wichtigkeit(feld) });

  for (const h of haeuser) {
    if (!h.verkehrswerte.some((v) => v.stichtag <= stichtag)) neu("verkehrswert", h.id, h.name, h.gesellschaftId, h.id);
    if (h.kaufpreis === null) neu("kaufpreis", h.id, h.name, h.gesellschaftId, h.id);
    if (h.kaufdatum === null) neu("kaufdatum", h.id, h.name, h.gesellschaftId, h.id);
    if (!h.bodenwertBekannt) neu("bodenwert", h.id, h.name, h.gesellschaftId, h.id);
    // NOI: alle vier Kostenarten eines Kalenderjahres bis zum Stichtag; NIY: Kaufnebenkosten
    if (h.bewirtschaftung && !kostenJahr(h.bewirtschaftung, stichtag).vollstaendig) neu("bewirtschaftung", h.id, h.name, h.gesellschaftId, h.id);
    if (h.kaufnebenkosten === null) neu("kaufnebenkosten", h.id, h.name, h.gesellschaftId, h.id);
    for (const e of h.einheiten) {
      const name = `${h.name} · ${h.einheitNamen[e.id] ?? e.id}`;
      if (e.art !== "STELLPLATZ" && !e.flaeche.greaterThan(0)) neu("flaeche", e.id, name, h.gesellschaftId, h.id);
      // Erwartete Miete zählt wie in den Kennzahlen nur bei leeren Einheiten.
      const leer = !e.mietverhaeltnisse.some((m) => istAktiv(m, stichtag));
      if (leer && e.erwarteteMiete === null) neu("erwarteteMiete", e.id, name, h.gesellschaftId, h.id);
    }
  }

  for (const { daten: k, name } of kredite) {
    const hausId = k.haeuser[0]?.hausId ?? null;
    if (restschuldNachweis(k, stichtag) === null) neu("restschuld", k.id, name, k.gesellschaftId, hausId);
    if (k.zinsArt === "FEST" && k.sollzins === null) neu("sollzins", k.id, name, k.gesellschaftId, hausId);
    if (k.zinsArt === "FEST" && k.zinsbindungBis === null) neu("zinsbindung", k.id, name, k.gesellschaftId, hausId);
    if (k.laufzeitBis === null) neu("laufzeit", k.id, name, k.gesellschaftId, hausId);
    // Kapitaldienst unbekannt (keine Zins-/Tilgungsbuchungen und keine Hochrechnung möglich)
    if (referenzwerte && kapitaldienstJahr(k, referenzwerte, stichtag) === null && restschuldNachweis(k, stichtag) !== null) neu("kapitaldienst", k.id, name, k.gesellschaftId, hausId);
  }

  return liste.sort((a, b) => b.rang - a.rang || a.objektName.localeCompare(b.objektName, "de"));
}

/** Stufe für die Anzeige: Gewicht 5–4 hoch, 3 mittel, sonst gering. */
export function stufe(feld: HilfeFeld): "hoch" | "mittel" | "gering" {
  const g = hilfeEintrag(feld).gewicht;
  return g >= 4 ? "hoch" : g === 3 ? "mittel" : "gering";
}

/** Anzahl fehlender Werte je Gesellschaft, mit der wichtigsten Lücke. */
export function jeGesellschaft(liste: FehlenderWert[]): Map<string, { anzahl: number; hoch: number; wichtigste: FehlenderWert }> {
  const karte = new Map<string, { anzahl: number; hoch: number; wichtigste: FehlenderWert }>();
  for (const w of liste) {
    const g = karte.get(w.gesellschaftId);
    const hoch = stufe(w.feld) === "hoch" ? 1 : 0;
    if (!g) karte.set(w.gesellschaftId, { anzahl: 1, hoch, wichtigste: w });
    else {
      g.anzahl++;
      g.hoch += hoch;
      if (w.rang > g.wichtigste.rang) g.wichtigste = w;
    }
  }
  return karte;
}

// ---------------------------------------------------------------------------
// Weitere Lücken: Unterlagen und Vergleichswerte außerhalb der Tabelle DATENHILFE
// ---------------------------------------------------------------------------

/** Arten weiterer Lücken (Texte in `t.fehlendeDaten.weitere`). */
export type WeitereLueckeArt = "dokument" | "dokumentVeraltet" | "marktmiete" | "energieausweis" | "tilgungsplan" | "sondertilgungsrecht" | "hausbudget";

export const WEITERE_GEWICHT: Record<WeitereLueckeArt, 1 | 2 | 3 | 4> = {
  dokument: 3,
  dokumentVeraltet: 2,
  marktmiete: 2,
  energieausweis: 2,
  tilgungsplan: 2,
  sondertilgungsrecht: 1,
  hausbudget: 1,
};

export interface WeitereLuecke {
  art: WeitereLueckeArt;
  /** z. B. Name der Dokumentvorgabe */
  was: string | null;
  objektId: string;
  objektName: string;
  gesellschaftId: string;
  hausId: string | null;
  href: string;
}

export interface WeitereEingabe {
  haeuser: Array<{ id: string; name: string; gesellschaftId: string; hatWohnungen: boolean; marktmiete: boolean; energieausweisGueltig: boolean; hausbudget: boolean }>;
  kredite: Array<{ id: string; name: string; gesellschaftId: string; hausId: string | null; tilgungsplanNoetig: boolean; tilgungsplan: boolean; sondertilgungUnbekannt: boolean }>;
  dokumente: Array<{ art: "dokument" | "dokumentVeraltet"; was: string; objektId: string; objektName: string; gesellschaftId: string; hausId: string | null; href: string }>;
}

/** Fehlende Unterlagen und Vergleichswerte, wichtigste zuerst. Nichts wird ergänzt. */
export function ermittleWeitereLuecken(e: WeitereEingabe): WeitereLuecke[] {
  const liste: WeitereLuecke[] = [...e.dokumente];
  for (const h of e.haeuser) {
    const basis = { was: null, objektId: h.id, objektName: h.name, gesellschaftId: h.gesellschaftId, hausId: h.id };
    if (h.hatWohnungen && !h.marktmiete) liste.push({ ...basis, art: "marktmiete", href: "/maerkte" });
    if (!h.energieausweisGueltig) liste.push({ ...basis, art: "energieausweis", href: `/energie` });
    if (!h.hausbudget) liste.push({ ...basis, art: "hausbudget", href: "/budget" });
  }
  for (const k of e.kredite) {
    const basis = { was: null, objektId: k.id, objektName: k.name, gesellschaftId: k.gesellschaftId, hausId: k.hausId, href: `/gesellschaften/kredite/${k.id}` };
    if (k.tilgungsplanNoetig && !k.tilgungsplan) liste.push({ ...basis, art: "tilgungsplan" });
    if (k.sondertilgungUnbekannt) liste.push({ ...basis, art: "sondertilgungsrecht", href: `/gesellschaften/kredite/${k.id}/bearbeiten` });
  }
  return liste.sort((a, b) => WEITERE_GEWICHT[b.art] - WEITERE_GEWICHT[a.art] || a.objektName.localeCompare(b.objektName, "de"));
}

export function weitereStufe(art: WeitereLueckeArt): "hoch" | "mittel" | "gering" {
  const g = WEITERE_GEWICHT[art];
  return g >= 4 ? "hoch" : g >= 2 ? "mittel" : "gering";
}
