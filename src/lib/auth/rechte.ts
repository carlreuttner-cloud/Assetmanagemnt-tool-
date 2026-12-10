/**
 * Rollen- und Rechtekonzept. Reine Funktionen ohne Datenbankzugriff, damit sie
 * überall (auch im Browser für die Navigation) und in Tests nutzbar sind.
 *
 * Seit Phase 57 kommen die Rechte aus Benutzergruppen (src/lib/daten/rechte.ts lädt sie):
 * - Je Gruppe: Lesen/Bearbeiten je Bereich, ausgeblendete Reiter, Schalter
 *   „Hausverwaltungsdetails“, sichtbare Dokumenttypen und der Daten-Umfang.
 * - Mehrere Gruppen: es gilt das weitestgehende Recht.
 * - Einzelrechte eines Benutzers überschreiben die Gruppen (freigeben oder sperren).
 * - Die Grundrolle bleibt: ADMIN darf immer alles (keine Selbstaussperrung); ein Benutzer ohne
 *   Gruppe behält die Rechte seiner Grundrolle (Vorlage gleichen Namens).
 * - „Ansicht als …“ erzwingt Nur-Lesen.
 */
import type { Rolle } from "@/generated/prisma/enums";

export const BEREICHE = [
  "uebersicht",
  "gesellschaften",
  "haeuser",
  "bewertung",
  "mieter",
  "dokumente",
  "szenarien",
  "berichte",
  "import",
  "einspielen",
  /** „Automatisch übernehmen, wenn sicher“ für Import-Adresse und Team-Postfach ein- und ausschalten (eigenes Einzelrecht) */
  "importAutomatik",
  /** Team-Postfach einrichten (Zugangsdaten, Zeitplan); zusätzlich nur für die Grundrolle ADMIN */
  "teamPostfach",
  "kiAssistent",
  "suche",
  "benutzerverwaltung",
  "investorenportal",
  "investoren",
] as const;
export type Bereich = (typeof BEREICHE)[number];
export type Aktion = "lesen" | "schreiben";
/** Stufe je Bereich; „aus“ = kein Zugriff */
export type Stufe = "aus" | "lesen" | "schreiben";
export const STUFEN: Stufe[] = ["aus", "lesen", "schreiben"];

/**
 * Bereiche, für die sich ein eigener Daten-Ausschnitt festlegen lässt (engt die Grundeinstellung ein).
 * - `DATEN_BEREICHE`: Der Ausschnitt gilt in der Datenbankschicht und damit überall (Suche, Exporte,
 *   Berichte, KI): Bewertungen (Verkehrswerte, Gutachten, DCF, Exit) und Dokumente.
 * - `QUERSCHNITT_BEREICHE`: Ansichten, die Daten mehrerer Bereiche mischen. Sie zeigen nur, was auch
 *   in den Bereichen Gesellschaften/Kredite, Häuser und Mieter erlaubt ist (die engere Regel gewinnt).
 */
export const AUSSCHNITT_BEREICHE = ["uebersicht", "gesellschaften", "haeuser", "bewertung", "mieter", "dokumente", "szenarien", "berichte", "suche", "kiAssistent"] as const satisfies readonly Bereich[];
export const DATEN_BEREICHE = ["bewertung", "dokumente"] as const satisfies readonly Bereich[];
export const KERN_BEREICHE = ["gesellschaften", "haeuser", "mieter"] as const satisfies readonly Bereich[];
export const QUERSCHNITT_BEREICHE = ["uebersicht", "suche", "kiAssistent", "berichte", "szenarien", "import", "einspielen", "investorenportal", "investoren"] as const satisfies readonly Bereich[];

export const VORLAGEN = ["INVESTOR", "BANK", "HAUSVERWALTUNG", "MITARBEITER", "ADMIN"] as const;
export type Vorlage = (typeof VORLAGEN)[number];

/** Einstellungen einer Gruppe (so gespeichert in Benutzergruppe). */
export type GruppenRechte = {
  bereiche: Partial<Record<Bereich, Exclude<Stufe, "aus">>>;
  reiterAus: string[];
  hausverwaltungsdetails: boolean;
  /** null = alle Dokumenttypen */
  dokumenttypen: string[] | null;
  alleDaten: boolean;
};

/** Überschreibungen für einen Benutzer; fehlende Werte = wie Gruppe. */
export type EinzelRechte = {
  bereiche?: Partial<Record<Bereich, Stufe>> | null;
  reiter?: Record<string, boolean> | null;
  hausverwaltungsdetails?: boolean | null;
  dokumenttypen?: string[] | null;
};

/** Wirksame Rechte eines Benutzers im aktiven Mandanten. */
export type Rechte = {
  admin: boolean;
  bereiche: Partial<Record<Bereich, Exclude<Stufe, "aus">>>;
  /** Pfade der ausgeblendeten Reiter */
  reiterAus: string[];
  hausverwaltungsdetails: boolean;
  dokumenttypen: string[] | "alle";
  alleDaten: boolean;
  /** „Ansicht als …“: nichts ändern */
  nurLesen: boolean;
};

const alle = (stufe: Exclude<Stufe, "aus">, ohne: Bereich[] = []) =>
  Object.fromEntries(BEREICHE.filter((b) => !ohne.includes(b)).map((b) => [b, stufe])) as GruppenRechte["bereiche"];

/** Dokumenttypen, die eine Bank typischerweise sieht (Namen wie in DOKUMENT_KATEGORIEN). */
export const BANK_DOKUMENTTYPEN = [
  "Jahresabschluss",
  "BWA",
  "Handelsregisterauszug",
  "Grundbuchauszug",
  "Verkehrswertgutachten",
  "Energieausweis",
  "Nachweis Gebäudeversicherung",
  "Darlehensvertrag",
  "Saldenbestätigung",
  "Kontoauszug",
];

/**
 * Vorlagen zum schnellen Anlegen von Gruppen; die Vorlagen ADMIN, MITARBEITER, HAUSVERWALTUNG
 * und INVESTOR entsprechen den bisherigen Rollen.
 */
export const VORLAGE_RECHTE: Record<Vorlage, GruppenRechte> = {
  ADMIN: { bereiche: alle("schreiben"), reiterAus: [], hausverwaltungsdetails: true, dokumenttypen: null, alleDaten: true },
  MITARBEITER: {
    bereiche: { ...alle("schreiben", ["benutzerverwaltung", "suche", "investorenportal", "importAutomatik", "teamPostfach"]), suche: "lesen", investorenportal: "lesen" },
    reiterAus: [],
    hausverwaltungsdetails: true,
    dokumenttypen: null,
    alleDaten: true,
  },
  // Darf ausschließlich Mieterlisten für die freigegebenen Häuser hochladen.
  HAUSVERWALTUNG: { bereiche: { import: "schreiben" }, reiterAus: [], hausverwaltungsdetails: true, dokumenttypen: null, alleDaten: false },
  // Liest alles der freigegebenen Gesellschaften, auch Einheiten und Mieter (Carl, 29.11.).
  // Investoren-CRM (Kontaktdaten anderer Investoren) bleibt für Investoren aus.
  INVESTOR: {
    bereiche: alle("lesen", ["import", "einspielen", "importAutomatik", "teamPostfach", "benutzerverwaltung", "investoren"]),
    reiterAus: [],
    hausverwaltungsdetails: true,
    dokumenttypen: null,
    alleDaten: false,
  },
  BANK: {
    bereiche: { uebersicht: "lesen", gesellschaften: "lesen", haeuser: "lesen", bewertung: "lesen", dokumente: "lesen", berichte: "lesen", suche: "lesen" },
    reiterAus: ["/kapitalkonten", "/renditen", "/kapitalabrufe", "/plan-ist", "/ausschuettungen", "/kredite/angebote", "/datenraum", "/posteingang"],
    hausverwaltungsdetails: false,
    dokumenttypen: BANK_DOKUMENTTYPEN,
    alleDaten: false,
  },
};

/** Vorlage, die einem Benutzer ohne Gruppe zusteht (Grundrolle). */
const ROLLEN_VORLAGE: Record<Rolle, Vorlage | null> = {
  ADMIN: "ADMIN",
  MITARBEITER: "MITARBEITER",
  HAUSVERWALTUNG: "HAUSVERWALTUNG",
  INVESTOR: "INVESTOR",
  EXTERN: null,
};

const RANG: Record<Stufe, number> = { aus: 0, lesen: 1, schreiben: 2 };
const hoeher = (a: Stufe | undefined, b: Stufe | undefined): Stufe => (RANG[a ?? "aus"] >= RANG[b ?? "aus"] ? (a ?? "aus") : (b ?? "aus"));

/** Rechte der Grundrolle (ohne Gruppen), wie vor Phase 57. */
export function rollenRechte(rolle: Rolle): Rechte {
  return loeseRechte({ rolle, gruppen: [], einzel: null });
}

/**
 * Wirksame Rechte aus Grundrolle, Gruppen und Einzelrechten:
 * - Bereich: höchste Stufe aller Gruppen; Einzelrecht ersetzt sie (auch „aus“ = sperren).
 * - Reiter: sichtbar, wenn mindestens eine Gruppe ihn zeigt; Einzelrecht ersetzt das.
 * - Hausverwaltungsdetails: an, wenn eine Gruppe sie zeigt; Einzelrecht ersetzt das.
 *   Ohne Details ist der Bereich „mieter“ gesperrt.
 * - Dokumenttypen: Vereinigung (eine Gruppe mit „alle“ ⇒ alle); Einzelrecht ersetzt sie.
 */
export function loeseRechte({
  rolle,
  gruppen,
  einzel,
  nurLesen = false,
}: {
  rolle: Rolle;
  gruppen: GruppenRechte[];
  einzel: EinzelRechte | null;
  nurLesen?: boolean;
}): Rechte {
  if (rolle === "ADMIN" && !nurLesen) {
    return { admin: true, bereiche: VORLAGE_RECHTE.ADMIN.bereiche, reiterAus: [], hausverwaltungsdetails: true, dokumenttypen: "alle", alleDaten: true, nurLesen: false };
  }
  const vorlage = ROLLEN_VORLAGE[rolle];
  const quellen = gruppen.length > 0 ? gruppen : vorlage ? [VORLAGE_RECHTE[vorlage]] : [];

  const bereiche: Partial<Record<Bereich, Stufe>> = {};
  for (const b of BEREICHE) for (const g of quellen) bereiche[b] = hoeher(bereiche[b], g.bereiche[b]);
  for (const [b, s] of Object.entries(einzel?.bereiche ?? {})) bereiche[b as Bereich] = s as Stufe;

  const alleAus = new Set(quellen.flatMap((g) => g.reiterAus));
  const reiterAus = new Set([...alleAus].filter((p) => quellen.every((g) => g.reiterAus.includes(p))));
  for (const [p, an] of Object.entries(einzel?.reiter ?? {})) {
    if (an) reiterAus.delete(p);
    else reiterAus.add(p);
  }

  const details = einzel?.hausverwaltungsdetails ?? quellen.some((g) => g.hausverwaltungsdetails);
  if (!details) bereiche.mieter = "aus";

  let dokumenttypen: string[] | "alle";
  if (einzel?.dokumenttypen) dokumenttypen = einzel.dokumenttypen;
  else if (quellen.length === 0) dokumenttypen = [];
  else if (quellen.some((g) => g.dokumenttypen === null)) dokumenttypen = "alle";
  else dokumenttypen = [...new Set(quellen.flatMap((g) => g.dokumenttypen ?? []))];

  const wirksam: Rechte["bereiche"] = {};
  for (const [b, s] of Object.entries(bereiche) as Array<[Bereich, Stufe]>) {
    if (s === "aus") continue;
    wirksam[b] = nurLesen ? "lesen" : s;
  }
  // „Ansicht als …“ zeigt nie die Rechteverwaltung des anderen Benutzers.
  if (nurLesen) delete wirksam.benutzerverwaltung;

  return {
    admin: false,
    bereiche: wirksam,
    reiterAus: [...reiterAus].sort(),
    hausverwaltungsdetails: details,
    dokumenttypen,
    alleDaten: quellen.some((g) => g.alleDaten),
    nurLesen,
  };
}

/** Dieselben Rechte ohne Schreiben (Stichtags-Ansicht „Stand zum“): Bereiche und Datenumfang bleiben, nichts ist änderbar. */
export function nurLesend(rechte: Rechte): Rechte {
  return { ...rechte, bereiche: Object.fromEntries(Object.keys(rechte.bereiche).map((b) => [b, "lesen"])) as Rechte["bereiche"], nurLesen: true };
}

/** Darf der Benutzer (wirksame Rechte) bzw. die Grundrolle im Bereich lesen oder schreiben? */
export function darf(rechte: Rechte | Rolle, bereich: Bereich, aktion: Aktion = "lesen"): boolean {
  const r = typeof rechte === "string" ? rollenRechte(rechte) : rechte;
  const s = r.bereiche[bereich];
  if (!s) return false;
  return aktion === "lesen" || s === "schreiben";
}

/** Darf der Benutzer Dokumente dieses Typs sehen? Ohne Typ nur, wenn alle Typen frei sind. */
export function dokumenttypErlaubt(rechte: Rechte, kategorie: string | null | undefined): boolean {
  if (rechte.dokumenttypen === "alle") return true;
  return !!kategorie && rechte.dokumenttypen.includes(kategorie);
}

/** Die Seite, auf der eine Rolle nach der Anmeldung landet. */
export function startseite(rolle: Rolle): string {
  return rolle === "HAUSVERWALTUNG" ? "/import" : rolle === "INVESTOR" ? "/portal" : "/";
}

/** Einlesen der gespeicherten Gruppen-Json (robust gegen alte oder fehlerhafte Werte). */
export function gruppenRechteAus(g: {
  bereiche: unknown;
  reiterAus: unknown;
  hausverwaltungsdetails: boolean;
  dokumenttypen: unknown;
  alleDaten: boolean;
}): GruppenRechte {
  const bereiche: GruppenRechte["bereiche"] = {};
  if (g.bereiche && typeof g.bereiche === "object") {
    for (const [b, s] of Object.entries(g.bereiche as Record<string, unknown>)) {
      if ((BEREICHE as readonly string[]).includes(b) && (s === "lesen" || s === "schreiben")) bereiche[b as Bereich] = s;
    }
  }
  return {
    bereiche,
    reiterAus: textListe(g.reiterAus) ?? [],
    hausverwaltungsdetails: g.hausverwaltungsdetails,
    dokumenttypen: textListe(g.dokumenttypen),
    alleDaten: g.alleDaten,
  };
}

export function einzelRechteAus(e: { bereiche: unknown; reiter: unknown; hausverwaltungsdetails: boolean | null; dokumenttypen: unknown } | null): EinzelRechte | null {
  if (!e) return null;
  const bereiche: Partial<Record<Bereich, Stufe>> = {};
  if (e.bereiche && typeof e.bereiche === "object") {
    for (const [b, s] of Object.entries(e.bereiche as Record<string, unknown>)) {
      if ((BEREICHE as readonly string[]).includes(b) && (STUFEN as unknown[]).includes(s)) bereiche[b as Bereich] = s as Stufe;
    }
  }
  const reiter: Record<string, boolean> = {};
  if (e.reiter && typeof e.reiter === "object") {
    for (const [p, an] of Object.entries(e.reiter as Record<string, unknown>)) if (typeof an === "boolean") reiter[p] = an;
  }
  return { bereiche, reiter, hausverwaltungsdetails: e.hausverwaltungsdetails, dokumenttypen: textListe(e.dokumenttypen) };
}

function textListe(wert: unknown): string[] | null {
  return Array.isArray(wert) ? wert.filter((x): x is string => typeof x === "string") : null;
}
