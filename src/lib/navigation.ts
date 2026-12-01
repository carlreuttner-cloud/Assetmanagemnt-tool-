import type { Texte } from "@/i18n";
import type { Bereich, Rechte } from "@/lib/auth/rechte";

export type NavReiter = {
  bereich: Bereich;
  pfad: string;
  textSchluessel: keyof Texte["navigation"];
  /** weitere Pfade, die zu diesem Reiter gehören (z. B. Detailseiten an anderer Stelle) */
  auch?: string[];
  /** Nur zeigen, wenn die Rolle im Bereich schreiben darf (z. B. Posteingang, Bankangebote) */
  aktion?: "schreiben";
};

export type NavGruppe = { schluessel: keyof Texte["navigationGruppen"]; reiter: NavReiter[] };

/** Gruppen der Seitenleiste; die Reiter erscheinen oben als Reiterzeile der aktiven Gruppe. */
export const NAVIGATION: NavGruppe[] = [
  {
    schluessel: "ueberblick",
    reiter: [
      { bereich: "uebersicht", pfad: "/", textSchluessel: "uebersicht" },
      { bereich: "gesellschaften", pfad: "/auswertungen", textSchluessel: "auswertungen" },
      { bereich: "gesellschaften", pfad: "/gesellschaften", textSchluessel: "gesellschaften" },
      { bereich: "gesellschaften", pfad: "/portfolios", textSchluessel: "portfolios" },
      { bereich: "gesellschaften", pfad: "/beteiligte", textSchluessel: "beteiligte" },
      { bereich: "bewertung", pfad: "/bewertung", textSchluessel: "bewertung" },
      { bereich: "haeuser", pfad: "/marktvergleich", textSchluessel: "marktvergleich" },
      { bereich: "haeuser", pfad: "/maerkte", textSchluessel: "maerkte" },
      { bereich: "gesellschaften", pfad: "/kapitalkonten", textSchluessel: "kapitalkonten" },
      { bereich: "gesellschaften", pfad: "/renditen", textSchluessel: "renditen" },
      { bereich: "gesellschaften", pfad: "/kapitalabrufe", textSchluessel: "kapitalabrufe" },
      { bereich: "gesellschaften", pfad: "/plan-ist", textSchluessel: "planIst" },
      { bereich: "gesellschaften", pfad: "/budget", textSchluessel: "budget" },
      { bereich: "uebersicht", pfad: "/fristen", textSchluessel: "fristen" },
      { bereich: "uebersicht", pfad: "/aufgaben", textSchluessel: "aufgaben", aktion: "schreiben" },
      { bereich: "uebersicht", pfad: "/notizen", textSchluessel: "notizen" },
      { bereich: "uebersicht", pfad: "/stichtagsvergleich", textSchluessel: "stichtagsvergleich" },
      { bereich: "uebersicht", pfad: "/fehlende-daten", textSchluessel: "fehlendeDaten", auch: ["/datenhilfe"] },
      { bereich: "berichte", pfad: "/berichte", textSchluessel: "berichte" },
    ],
  },
  {
    schluessel: "hausverwaltung",
    reiter: [
      { bereich: "haeuser", pfad: "/haeuser", textSchluessel: "haeuser" },
      { bereich: "haeuser", pfad: "/einheiten", textSchluessel: "einheiten", auch: ["/haeuser/einheiten"] },
      { bereich: "haeuser", pfad: "/leerstaende", textSchluessel: "leerstaende" },
      { bereich: "mieter", pfad: "/mieter", textSchluessel: "mieter" },
      { bereich: "mieter", pfad: "/indexmieten", textSchluessel: "indexmieten" },
      { bereich: "mieter", pfad: "/serienbriefe", textSchluessel: "serienbriefe" },
      { bereich: "mieter", pfad: "/mailversand", textSchluessel: "mailversand", aktion: "schreiben" },
      { bereich: "haeuser", pfad: "/gewerbe", textSchluessel: "gewerbe" },
      { bereich: "haeuser", pfad: "/stellplaetze", textSchluessel: "stellplaetze" },
      { bereich: "haeuser", pfad: "/investitionen", textSchluessel: "investitionen" },
      { bereich: "haeuser", pfad: "/energie", textSchluessel: "energie" },
      { bereich: "haeuser", pfad: "/instandhaltung", textSchluessel: "instandhaltung" },
      { bereich: "haeuser", pfad: "/hausverwaltungen", textSchluessel: "hausverwaltungen" },
    ],
  },
  {
    schluessel: "finanzierung",
    reiter: [
      { bereich: "gesellschaften", pfad: "/kredite", textSchluessel: "kredite", auch: ["/gesellschaften/kredite"] },
      { bereich: "gesellschaften", pfad: "/refinanzierung", textSchluessel: "refinanzierung" },
      { bereich: "gesellschaften", pfad: "/zinsrisiko", textSchluessel: "zinsrisiko" },
      { bereich: "gesellschaften", pfad: "/sondertilgungen", textSchluessel: "sondertilgungen" },
      { bereich: "gesellschaften", pfad: "/sicherheiten", textSchluessel: "sicherheiten" },
      { bereich: "gesellschaften", pfad: "/beleihungsreserve", textSchluessel: "beleihungsreserve" },
      { bereich: "gesellschaften", pfad: "/kredite/angebote", textSchluessel: "bankangebote", aktion: "schreiben" },
      { bereich: "gesellschaften", pfad: "/tilgungsplaene", textSchluessel: "tilgungsplaene" },
      { bereich: "gesellschaften", pfad: "/quartalszahlungen", textSchluessel: "quartalszahlungen" },
      { bereich: "gesellschaften", pfad: "/liquiditaet", textSchluessel: "liquiditaet" },
      { bereich: "gesellschaften", pfad: "/ausschuettungen", textSchluessel: "ausschuettungen" },
      { bereich: "gesellschaften", pfad: "/gesellschaften/referenzzinsen", textSchluessel: "referenzzinsen" },
      { bereich: "szenarien", pfad: "/szenarien", textSchluessel: "szenarien" },
      { bereich: "szenarien", pfad: "/ankauf", textSchluessel: "ankauf" },
      { bereich: "szenarien", pfad: "/exit", textSchluessel: "exit" },
      { bereich: "szenarien", pfad: "/dcf", textSchluessel: "dcf" },
      { bereich: "szenarien", pfad: "/ki-vorschlag", textSchluessel: "kiVorschlag" },
    ],
  },
  {
    schluessel: "dokumente",
    reiter: [
      { bereich: "dokumente", pfad: "/posteingang", textSchluessel: "posteingang", aktion: "schreiben" },
      { bereich: "dokumente", pfad: "/dokumente", textSchluessel: "dokumente" },
      { bereich: "dokumente", pfad: "/datenraum", textSchluessel: "datenraum", aktion: "schreiben" },
      { bereich: "dokumente", pfad: "/transaktionen", textSchluessel: "transaktionen", aktion: "schreiben" },
      { bereich: "dokumente", pfad: "/archiv", textSchluessel: "archiv" },
      { bereich: "import", pfad: "/import", textSchluessel: "import" },
    ],
  },
  {
    schluessel: "analyse",
    reiter: [
      { bereich: "kiAssistent", pfad: "/ki-fragen", textSchluessel: "kiFragen" },
      { bereich: "kiAssistent", pfad: "/ki-assistent", textSchluessel: "kiAssistent" },
      { bereich: "uebersicht", pfad: "/glossar", textSchluessel: "glossar" },
      { bereich: "uebersicht", pfad: "/hilfe", textSchluessel: "hilfe" },
    ],
  },
  {
    schluessel: "portal",
    reiter: [
      { bereich: "investorenportal", pfad: "/portal", textSchluessel: "portal" },
      { bereich: "investoren", pfad: "/investoren", textSchluessel: "investoren" },
    ],
  },
  {
    schluessel: "verwaltung",
    reiter: [
      { bereich: "benutzerverwaltung", pfad: "/rechte", textSchluessel: "rechte" },
      { bereich: "benutzerverwaltung", pfad: "/aenderungen", textSchluessel: "aenderungen" },
    ],
  },
];

/**
 * Reiter mit einzelnen Einheiten, Mietern, Mieternamen oder Rückständen; ohne den Schalter
 * „Hausverwaltungsdetails“ sind sie gesperrt (Summen und Kennzahlen bleiben auf den anderen Seiten).
 */
export const DETAIL_REITER = ["/einheiten", "/mieter", "/indexmieten", "/serienbriefe", "/mailversand", "/gewerbe", "/stellplaetze"];

/** Reiter, die sich nicht abschalten lassen (Verwaltung bleibt beim Bereich Benutzerverwaltung). */
export const FESTE_REITER = ["/rechte"];

const passt = (pfad: string, praefix: string) => (praefix === "/" ? pfad === "/" : pfad === praefix || pfad.startsWith(`${praefix}/`));

/** Gruppen mit den Reitern, die der Benutzer sehen darf (leere Gruppen entfallen). */
export function erlaubteNavigation(darf: (bereich: NavReiter["bereich"], aktion?: "schreiben") => boolean, rechte?: Rechte): NavGruppe[] {
  return NAVIGATION.map((g) => ({ ...g, reiter: g.reiter.filter((r) => darf(r.bereich, r.aktion) && (!rechte || reiterSichtbar(rechte, r.pfad))) })).filter(
    (g) => g.reiter.length > 0,
  );
}

/** Ob ein Reiter (über seinen Pfad) nach Rechten sichtbar ist: nicht ausgeblendet, Details nur mit Schalter. */
export function reiterSichtbar(rechte: Rechte, reiterPfad: string): boolean {
  if (rechte.admin || FESTE_REITER.includes(reiterPfad)) return true;
  if (rechte.reiterAus.includes(reiterPfad)) return false;
  return rechte.hausverwaltungsdetails || !DETAIL_REITER.includes(reiterPfad);
}

/** Ob eine aufgerufene Seite erlaubt ist: der Reiter, zu dem sie gehört, muss sichtbar sein. */
export function reiterErlaubt(rechte: Rechte, pfad: string): boolean {
  const treffer = aktiverReiter(NAVIGATION, pfad);
  return !treffer || reiterSichtbar(rechte, treffer.reiter.pfad);
}

/** Aktive Gruppe und aktiver Reiter zu einem Pfad: der längste passende Pfad gewinnt. */
export function aktiverReiter(gruppen: NavGruppe[], pfad: string): { gruppe: NavGruppe; reiter: NavReiter } | null {
  let best: { gruppe: NavGruppe; reiter: NavReiter; laenge: number } | null = null;
  for (const gruppe of gruppen) {
    for (const reiter of gruppe.reiter) {
      for (const p of [reiter.pfad, ...(reiter.auch ?? [])]) {
        if (passt(pfad, p) && (!best || p.length > best.laenge)) best = { gruppe, reiter, laenge: p.length };
      }
    }
  }
  return best && { gruppe: best.gruppe, reiter: best.reiter };
}
