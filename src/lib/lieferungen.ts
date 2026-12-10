/**
 * Lieferungen: Was sollen Hausverwaltung, Bank und Steuerberater liefern, und was ist je Monat da?
 * Rein (ohne Datenbank), damit die Regeln testbar sind. Es wird nichts geschätzt: Was sich für einen früheren
 * Monat nicht mehr feststellen lässt, heißt „unbekannt“.
 */
import type { DokumentStatus } from "./dokumente";
import type { IsoDatum } from "./datum";

export const LIEFER_ARTEN = ["MIETERLISTE", "HV_BERICHT", "KONTOAUSZUG_HV"] as const;
export type LieferArt = (typeof LIEFER_ARTEN)[number];

/** Monat als „JJJJ-MM“ */
export type Monat = string;

export const monatVon = (datum: IsoDatum): Monat => datum.slice(0, 7);

export function plusMonat(m: Monat, anzahl: number): Monat {
  const [jahr, monat] = m.split("-").map(Number);
  const d = new Date(Date.UTC(jahr, monat - 1 + anzahl, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const monatsAnfang = (m: Monat): IsoDatum => `${m}-01`;

export function monatsEnde(m: Monat): IsoDatum {
  const [jahr, monat] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(jahr, monat, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** Die letzten Monate bis einschließlich des laufenden, ältester zuerst. */
export function letzteMonate(heute: IsoDatum, anzahl = 6): Monat[] {
  const aktuell = monatVon(heute);
  return Array.from({ length: anzahl }, (_, i) => plusMonat(aktuell, i - anzahl + 1));
}

/**
 * - geliefert: liegt für diesen Monat vor (Datum, Link)
 * - wartet: ein Vorschlag wartet auf Prüfung
 * - fehlt: erwartet, aber nicht da
 * - offen: laufender Monat, noch nicht fällig
 * - liegtVor: ein früher geliefertes Dokument gilt in diesem Monat noch (nur Pflichtdokumente)
 * - nichtNoetig: nicht erwartet
 * - unbekannt: für diesen Monat nicht mehr feststellbar
 */
export type LieferStatus = "geliefert" | "wartet" | "fehlt" | "offen" | "liegtVor" | "nichtNoetig" | "unbekannt";
export type NichtNoetigGrund = "abgewaehlt" | "nichtZugeordnet" | "keinKonto" | "nichtErforderlich";
export type LieferZelle = { monat: Monat; status: LieferStatus; datum: IsoDatum | null; href: string | null; grund: NichtNoetigGrund | null };

/** Reihenfolge fürs Sortieren: Dringendes zuerst. */
export const STATUS_RANG: Record<LieferStatus, number> = { fehlt: 0, wartet: 1, offen: 2, unbekannt: 3, liegtVor: 4, geliefert: 5, nichtNoetig: 6 };

export type Fund = { datum: IsoDatum; href: string | null };

/** Monatliche Lieferung einer Hausverwaltung für ein Haus. */
export function hvZelle(e: {
  monat: Monat;
  aktuellerMonat: Monat;
  /** Haus war in diesem Monat dieser Hausverwaltung zugeordnet */
  zugeordnet: boolean;
  /** Erwartung nicht abgewählt */
  noetig: boolean;
  /** nur Kontoauszug: Haus hat kein aktives HV-Konto, also kann nichts geliefert werden */
  kontoFehlt?: boolean;
  /** Übernommene Lieferungen mit Stichtag in diesem Monat */
  geliefert: Fund[];
  /** Vorschläge, die auf Prüfung warten */
  wartet: Fund[];
}): LieferZelle {
  const zelle = (status: LieferStatus, f: Fund | null = null, grund: NichtNoetigGrund | null = null): LieferZelle => ({ monat: e.monat, status, datum: f?.datum ?? null, href: f?.href ?? null, grund });
  // Geliefertes wird immer gezeigt, auch wenn es nicht (mehr) erwartet wird
  const letzte = [...e.geliefert].sort((a, b) => b.datum.localeCompare(a.datum))[0];
  if (letzte) return zelle("geliefert", letzte);
  if (!e.zugeordnet) return zelle("nichtNoetig", null, "nichtZugeordnet");
  if (!e.noetig) return zelle("nichtNoetig", null, "abgewaehlt");
  if (e.wartet.length > 0) return zelle("wartet", e.wartet[0]);
  if (e.kontoFehlt) return zelle("nichtNoetig", null, "keinKonto");
  return zelle(e.monat >= e.aktuellerMonat ? "offen" : "fehlt");
}

/** War das Haus im Monat (irgendwann) dieser Hausverwaltung zugeordnet? */
export function zugeordnetIm(m: Monat, zuordnungen: Array<{ von: IsoDatum; bis: IsoDatum | null }>): boolean {
  return zuordnungen.some((z) => z.von <= monatsEnde(m) && (z.bis === null || z.bis >= monatsAnfang(m)));
}

/**
 * Pflichtdokument (Dokumentvorgabe) im Monatsraster. Bekannt ist nur der jüngste Stand: Monate vor dessen Datum
 * sind „unbekannt“, der Monat des Datums ist „geliefert“, danach „liegt vor“, bis die Gültigkeit abläuft.
 */
export function vorgabeZelle(e: { monat: Monat; heute: IsoDatum; status: DokumentStatus; datum: IsoDatum | null; gueltigBis: IsoDatum | null; href: string | null }): LieferZelle {
  const aktuell = monatVon(e.heute);
  const zelle = (status: LieferStatus, datum: IsoDatum | null = null, grund: NichtNoetigGrund | null = null): LieferZelle => ({ monat: e.monat, status, datum, href: status === "geliefert" || status === "fehlt" ? e.href : null, grund });
  if (e.status === "nichtErforderlich") return zelle("nichtNoetig", null, "nichtErforderlich");
  // Gar kein Dokument: fehlte auch früher
  if (e.status === "fehlt") return zelle("fehlt");
  if (!e.datum) return e.monat === aktuell ? zelle("liegtVor") : zelle("unbekannt");
  const monatDatum = monatVon(e.datum);
  if (e.monat < monatDatum) return zelle("unbekannt");
  if (e.monat === monatDatum) return zelle("geliefert", e.datum);
  const stichtag = e.monat === aktuell ? e.heute : monatsEnde(e.monat);
  return e.gueltigBis === null || e.gueltigBis >= stichtag ? zelle("liegtVor", e.datum) : zelle("fehlt");
}

export type Fehlend = { haus: string; art: LieferArt; monate: Monat[] };

/** Was aus den Zeilen einer Hausverwaltung fehlt (nur Status „fehlt“), je Haus und Art. */
export function fehlendeAus(zeilen: Array<{ haus: string; art: LieferArt; zellen: LieferZelle[] }>): Fehlend[] {
  return zeilen.map((z) => ({ haus: z.haus, art: z.art, monate: z.zellen.filter((c) => c.status === "fehlt").map((c) => c.monat) })).filter((f) => f.monate.length > 0);
}

export type ErinnerungTexte = { betreff: string; anredeMitName: string; anredeOhneName: string; einleitung: string; zeile: string; upload: string; ohneUpload: string; schluss: string; arten: Record<LieferArt, string> };

const ersetze = (vorlage: string, werte: Record<string, string>) => vorlage.replace(/\{(\w+)\}/g, (_, k: string) => werte[k] ?? "");

/** Entwurf der Erinnerungsmail. Reiner Text; verschickt wird erst nach Klick auf „Senden“ im Mailversand. */
export function erinnerungsMail(e: { hausverwaltung: string; ansprechpartner: string | null; fehlend: Fehlend[]; uploadUrl: string | null; gueltigBis: string | null; absender: string; mandant: string; monatText: (m: Monat) => string }, t: ErinnerungTexte): { betreff: string; text: string } {
  const zeilen = e.fehlend.map((f) => ersetze(t.zeile, { haus: f.haus, art: t.arten[f.art], monate: f.monate.map(e.monatText).join(", ") }));
  const text = [
    e.ansprechpartner ? ersetze(t.anredeMitName, { name: e.ansprechpartner }) : t.anredeOhneName,
    "",
    t.einleitung,
    "",
    ...zeilen,
    "",
    e.uploadUrl ? ersetze(t.upload, { url: e.uploadUrl, bis: e.gueltigBis ?? "" }) : t.ohneUpload,
    "",
    ersetze(t.schluss, { absender: e.absender, mandant: e.mandant }),
  ].join("\n");
  return { betreff: ersetze(t.betreff, { hausverwaltung: e.hausverwaltung, mandant: e.mandant }), text };
}
