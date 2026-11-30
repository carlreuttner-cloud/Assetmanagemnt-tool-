/**
 * Übersicht „Fehlende Daten“ (Teil 3): ermittelt je Gesellschaft, Haus, Einheit und Kredit die
 * fehlenden Ausgangswerte aus der zentralen Tabelle DATENHILFE und sortiert sie nach Wichtigkeit
 * (Gewicht des Felds, dann Anzahl der Kennzahlen, die ohne den Wert unbekannt bleiben).
 * Reine Funktionen; geschätzt oder ergänzt wird nichts.
 */
import { hilfeEintrag, wichtigkeit, type HilfeBezug, type HilfeFeld } from "./datenhilfe";
import type { IsoDatum } from "./datum";
import { istAktiv, type HausDaten } from "./kennzahlen";
import { restschuldNachweis, type KreditDaten } from "./kredit";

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
export function ermittleFehlendeDaten(haeuser: LueckenHaus[], kredite: LueckenKredit[], stichtag: IsoDatum): FehlenderWert[] {
  const liste: FehlenderWert[] = [];
  const neu = (feld: HilfeFeld, objektId: string, objektName: string, gesellschaftId: string, hausId: string | null) =>
    liste.push({ feld, bezug: hilfeEintrag(feld).bezug, objektId, objektName, gesellschaftId, hausId, rang: wichtigkeit(feld) });

  for (const h of haeuser) {
    if (!h.verkehrswerte.some((v) => v.stichtag <= stichtag)) neu("verkehrswert", h.id, h.name, h.gesellschaftId, h.id);
    if (h.kaufpreis === null) neu("kaufpreis", h.id, h.name, h.gesellschaftId, h.id);
    if (h.kaufdatum === null) neu("kaufdatum", h.id, h.name, h.gesellschaftId, h.id);
    if (!h.bodenwertBekannt) neu("bodenwert", h.id, h.name, h.gesellschaftId, h.id);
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
