import "server-only";
import type { ImportArt, ImportQuelle, ImportStatus, Prisma } from "@/generated/prisma/client";
import type { Ton } from "@/components/ui";
import type { Bereich } from "@/lib/auth/rechte";
import type { Sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { MIETER_AUSGEBLENDET } from "@/lib/db/mandant";

export const IMPORT_ARTEN: ImportArt[] = [
  "MIETERLISTE",
  "KREDITBUCHUNGEN",
  "KONTOAUSZUG",
  "LEERSTANDSLISTE",
  "DATEV",
  "VERSICHERUNGEN",
  "HV_BERICHT",
  "VERTRAG",
  "EINZELWERT",
  "BANKANGEBOT",
  "STAMMDATEN",
  "DOKUMENT",
];
export const IMPORT_QUELLEN: ImportQuelle[] = ["HOCHLADEN", "FENSTER", "UPLOAD_LINK", "IMPORT_ADRESSE", "TEAM_POSTFACH", "API"];
export const IMPORT_STATUS: ImportStatus[] = ["UEBERNOMMEN", "TEILWEISE_ABGELEHNT", "VORSCHLAG", "ABGELEHNT", "RUECKGAENGIG"];

/**
 * Welche Importe jemand sieht: wie bisher im Verlauf. Mit eingeschränktem Haus-Umfang (z. B. Hausverwaltung) nur
 * Mieterlisten der sichtbaren Häuser (keine Gutachten-, Vertrags- oder Kontowerte anderer Importarten); sonst
 * Importe ohne Haus nur, wenn ihre Gesellschaft bzw. ihr Kredit sichtbar ist.
 */
export function importFilter(sicht: Sichtbarkeit): Prisma.ImportvorgangWhereInput {
  if (sicht.hausIds !== "alle") return { hausId: { in: sicht.hausIds }, art: "MIETERLISTE" };
  if (sicht.gesellschaftIds === "alle") return {};
  const ges = { in: sicht.gesellschaftIds };
  return {
    OR: [{ haus: { gesellschaftId: ges } }, { hausId: null, kredit: { gesellschaftId: ges } }, { hausId: null, kreditId: null, gesellschaftId: ges }],
  };
}

export function statusTon(status: ImportStatus, rueckgaengigAm: Date | null): Ton {
  if (rueckgaengigAm || status === "RUECKGAENGIG") return "warnung";
  if (status === "UEBERNOMMEN") return "gut";
  if (status === "ABGELEHNT") return "schlecht";
  return "neutral";
}

const MIETER_FELDER = new Set(["name", "email", "telefon", "notiz"]);

/**
 * Werte aus dem Änderungsprotokoll für die Anzeige: ohne Recht „Hausverwaltungsdetails“ werden Mieternamen und
 * Kontaktdaten ersetzt (wie überall in der App, src/lib/db/mandant.ts).
 */
export function anzeigeWert(tabelle: string, feld: string, wert: unknown, mieterAusblenden: boolean): unknown {
  if (!mieterAusblenden) return wert;
  if (tabelle === "Mieter" && MIETER_FELDER.has(feld)) return feld === "name" ? MIETER_AUSGEBLENDET : null;
  if (feld === "mieter" && typeof wert === "string") return MIETER_AUSGEBLENDET;
  return wert;
}

/** Felder, die in der Liste der Einzeländerungen nicht gezeigt werden (technisch). */
export const TECHNISCHE_FELDER = new Set(["id", "mandantId", "erstelltAm", "geaendertAm", "angelegtAm"]);

/** Kurze Anzeige eines Protokollwerts (Text, Zahl, Datum „JJJJ-MM-TT“). */
export function kurzWert(w: unknown): string {
  if (w === null || w === undefined || w === "") return "–";
  if (typeof w === "string") return /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(w) ? w.slice(0, 10) : w.length > 80 ? `${w.slice(0, 77)}…` : w;
  if (typeof w === "boolean" || typeof w === "number") return String(w);
  const text = JSON.stringify(w);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

/** Bereich, zu dem eine Tabelle gehört (für Importe, die je nach Dokument Unterschiedliches ändern). */
const TABELLEN_BEREICH: Record<string, Bereich> = {
  Mietverhaeltnis: "mieter",
  Mieter: "mieter",
  Kredit: "gesellschaften",
  Covenant: "gesellschaften",
  Kreditsaldo: "gesellschaften",
  Kreditbuchung: "gesellschaften",
  Gesellschaft: "gesellschaften",
  Bankangebot: "gesellschaften",
  Gutachten: "haeuser",
  Versicherung: "haeuser",
  Haus: "haeuser",
  Einheit: "haeuser",
  KreditHaus: "gesellschaften",
  Gesellschafter: "gesellschaften",
  Verkehrswert: "bewertung",
  Hausverwaltung: "haeuser",
  HvKonto: "haeuser",
  HausverwaltungZuordnung: "haeuser",
};

/**
 * Rechte, die „Rückgängig“ zusätzlich zum Import-Recht braucht: dieselben wie beim Import selbst
 * (z. B. Kreditbuchungen nur mit Schreibrecht für Gesellschaften und Kredite). Bei Vertragsauslese und
 * Einzelwert hängt das vom geänderten Datensatz ab (`tabellen` = im Vorgang geänderte Tabellen).
 */
export function rueckgaengigRechte(art: ImportArt, tabellen: Iterable<string>): Bereich[] {
  switch (art) {
    case "KREDITBUCHUNGEN":
    case "KONTOAUSZUG":
    case "DATEV":
    case "BANKANGEBOT":
      return ["gesellschaften"];
    case "VERSICHERUNGEN":
    case "HV_BERICHT":
    case "LEERSTANDSLISTE":
      return ["haeuser"];
    case "STAMMDATEN":
      // Wie beim Anlegen: je nach Blatt Häuser, Gesellschaften/Kredite oder Bewertungen.
      return [...new Set(["haeuser" as Bereich, ...[...tabellen].map((x) => TABELLEN_BEREICH[x]).filter((x): x is Bereich => !!x)])];
    case "DOKUMENT":
      return ["dokumente"];
    case "VERTRAG":
    case "EINZELWERT":
      return [...new Set(["kiAssistent" as Bereich, ...[...tabellen].map((x) => TABELLEN_BEREICH[x]).filter((x): x is Bereich => !!x)])];
    default:
      return [];
  }
}
