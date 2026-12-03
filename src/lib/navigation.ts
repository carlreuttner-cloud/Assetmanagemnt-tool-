import type { Texte } from "@/i18n";
import type { Bereich, Rechte } from "@/lib/auth/rechte";

/** Seite, die fest zu einem Reiter gehört (gleiche Rechte wie der Reiter); in der neuen Navigation als Unterseite sichtbar. */
export type NavUnterseite = { pfad: string; textSchluessel: keyof Texte["navigation"]; aktion?: "schreiben" };

export type NavReiter = {
  bereich: Bereich;
  pfad: string;
  textSchluessel: keyof Texte["navigation"];
  /** weitere Pfade, die zu diesem Reiter gehören (z. B. Detailseiten an anderer Stelle) */
  auch?: string[];
  /** Nur zeigen, wenn die Rolle im Bereich schreiben darf (z. B. Posteingang, Bankangebote) */
  aktion?: "schreiben";
  /** Feste Unterseiten des Reiters (z. B. Berichtsvorlagen); zählen bei Rechten zum Reiter */
  unterseiten?: NavUnterseite[];
};

export type NavGruppe = { schluessel: keyof Texte["navigationGruppen"]; reiter: NavReiter[] };

export type GruppenSchluessel = keyof Texte["navigationGruppen"];
export type EbenenSchluessel = keyof Texte["navigationEbenen"];
export type SammelSchluessel = keyof Texte["navigationSammel"];

/** Die zwei Darstellungen der Navigation; gespeichert je Benutzer und als Voreinstellung je Mandant. */
export const NAVIGATIONSARTEN = ["NEU", "KLASSISCH"] as const;
export type Navigationsart = (typeof NAVIGATIONSARTEN)[number];
export const NAVIGATION_STANDARD: Navigationsart = "NEU";

/**
 * Eine Seite der App mit ihrem Platz in beiden Navigationen:
 * - klassisch: `gruppe` (Seitenleiste) und `platz` (Reihenfolge der Reiter in der Gruppe; ohne Angabe ans Ende),
 * - neu: `ebene` (Seitenleiste); `sammel` fasst mehrere Seiten zu einem Reiter mit Unterseiten zusammen.
 *   Die Reihenfolge in der neuen Navigation ist die Reihenfolge dieser Liste.
 */
export type NavSeite = NavReiter & { gruppe: GruppenSchluessel; platz?: number; ebene: EbenenSchluessel; sammel?: SammelSchluessel };

/** Reihenfolge der Gruppen (klassisch) und der Ebenen (neu) in der Seitenleiste. */
export const GRUPPEN: GruppenSchluessel[] = ["ueberblick", "hausverwaltung", "finanzierung", "dokumente", "analyse", "portal", "verwaltung"];
export const EBENEN: EbenenSchluessel[] = ["ueberblick", "portfolios", "gesellschaften", "haeuser", "mieter", "finanzierung", "analyse", "dokumente", "verwaltung"];

/**
 * Die eine Liste aller Seiten. Beide Navigationen (klassisch und neu) werden daraus abgeleitet;
 * eine neue Seite wird hier einmal eingetragen und erscheint in beiden.
 */
export const SEITEN: NavSeite[] = [
  // Überblick
  { ebene: "ueberblick", gruppe: "ueberblick", platz: 1, bereich: "uebersicht", pfad: "/", textSchluessel: "uebersicht" },
  { ebene: "ueberblick", gruppe: "ueberblick", platz: 14, bereich: "uebersicht", pfad: "/fristen", textSchluessel: "fristen" },
  { ebene: "ueberblick", gruppe: "ueberblick", platz: 15, bereich: "uebersicht", pfad: "/aufgaben", textSchluessel: "aufgaben", aktion: "schreiben" },
  { ebene: "ueberblick", gruppe: "ueberblick", platz: 16, bereich: "uebersicht", pfad: "/notizen", textSchluessel: "notizen" },

  // Portfolios: alles über mehrere Gesellschaften hinweg
  { ebene: "portfolios", gruppe: "ueberblick", platz: 4, bereich: "gesellschaften", pfad: "/portfolios", textSchluessel: "portfolios" },
  { ebene: "portfolios", gruppe: "ueberblick", platz: 5, bereich: "gesellschaften", pfad: "/beteiligte", textSchluessel: "beteiligte" },
  { ebene: "portfolios", gruppe: "portal", platz: 2, bereich: "investoren", pfad: "/investoren", textSchluessel: "investoren" },
  { ebene: "portfolios", gruppe: "ueberblick", platz: 10, bereich: "gesellschaften", pfad: "/renditen", textSchluessel: "renditen" },
  { ebene: "portfolios", gruppe: "portal", platz: 1, bereich: "investorenportal", pfad: "/portal", textSchluessel: "portal" },

  // Gesellschaften
  { ebene: "gesellschaften", gruppe: "ueberblick", platz: 3, bereich: "gesellschaften", pfad: "/gesellschaften", textSchluessel: "gesellschaften" },
  { ebene: "gesellschaften", gruppe: "ueberblick", platz: 9, bereich: "gesellschaften", pfad: "/kapitalkonten", textSchluessel: "kapitalkonten" },
  { ebene: "gesellschaften", gruppe: "ueberblick", platz: 11, bereich: "gesellschaften", pfad: "/kapitalabrufe", textSchluessel: "kapitalabrufe" },
  { ebene: "gesellschaften", gruppe: "finanzierung", platz: 11, bereich: "gesellschaften", pfad: "/ausschuettungen", textSchluessel: "ausschuettungen" },
  { ebene: "gesellschaften", gruppe: "ueberblick", platz: 12, bereich: "gesellschaften", pfad: "/plan-ist", textSchluessel: "planIst" },
  { ebene: "gesellschaften", gruppe: "finanzierung", platz: 10, bereich: "gesellschaften", pfad: "/liquiditaet", textSchluessel: "liquiditaet" },

  // Häuser
  { ebene: "haeuser", gruppe: "hausverwaltung", platz: 1, bereich: "haeuser", pfad: "/haeuser", textSchluessel: "haeuser" },
  { ebene: "haeuser", sammel: "bewertung", gruppe: "ueberblick", platz: 6, bereich: "bewertung", pfad: "/bewertung", textSchluessel: "bewertung" },
  { ebene: "haeuser", sammel: "bewertung", gruppe: "finanzierung", platz: 16, bereich: "szenarien", pfad: "/dcf", textSchluessel: "dcf" },
  { ebene: "haeuser", gruppe: "ueberblick", platz: 7, bereich: "haeuser", pfad: "/marktvergleich", textSchluessel: "marktvergleich" },
  { ebene: "haeuser", sammel: "investitionen", gruppe: "hausverwaltung", platz: 10, bereich: "haeuser", pfad: "/investitionen", textSchluessel: "investitionen" },
  { ebene: "haeuser", sammel: "investitionen", gruppe: "hausverwaltung", platz: 12, bereich: "haeuser", pfad: "/instandhaltung", textSchluessel: "instandhaltung" },
  { ebene: "haeuser", sammel: "investitionen", gruppe: "ueberblick", platz: 13, bereich: "gesellschaften", pfad: "/budget", textSchluessel: "budget" },
  { ebene: "haeuser", gruppe: "hausverwaltung", platz: 11, bereich: "haeuser", pfad: "/energie", textSchluessel: "energie" },
  { ebene: "haeuser", gruppe: "hausverwaltung", platz: 11.5, bereich: "haeuser", pfad: "/versicherungen", textSchluessel: "versicherungen" },
  { ebene: "haeuser", sammel: "ankaufExit", gruppe: "finanzierung", platz: 15, bereich: "szenarien", pfad: "/exit", textSchluessel: "exit" },
  { ebene: "haeuser", sammel: "ankaufExit", gruppe: "finanzierung", platz: 14, bereich: "szenarien", pfad: "/ankauf", textSchluessel: "ankauf" },

  // Mieter und Einheiten
  { ebene: "mieter", gruppe: "hausverwaltung", platz: 2, bereich: "haeuser", pfad: "/einheiten", textSchluessel: "einheiten", auch: ["/haeuser/einheiten"] },
  { ebene: "mieter", gruppe: "hausverwaltung", platz: 3, bereich: "haeuser", pfad: "/leerstaende", textSchluessel: "leerstaende" },
  { ebene: "mieter", gruppe: "hausverwaltung", platz: 4, bereich: "mieter", pfad: "/mieter", textSchluessel: "mieter" },
  { ebene: "mieter", gruppe: "hausverwaltung", platz: 4.5, bereich: "mieter", pfad: "/rueckstaende", textSchluessel: "rueckstaende" },
  { ebene: "mieter", sammel: "mieterhoehungen", gruppe: "hausverwaltung", platz: 5, bereich: "mieter", pfad: "/indexmieten", textSchluessel: "indexmieten" },
  { ebene: "mieter", sammel: "mieterhoehungen", gruppe: "hausverwaltung", platz: 6, bereich: "mieter", pfad: "/serienbriefe", textSchluessel: "serienbriefe" },
  { ebene: "mieter", sammel: "mieterhoehungen", gruppe: "hausverwaltung", platz: 7, bereich: "mieter", pfad: "/mailversand", textSchluessel: "mailversand", aktion: "schreiben" },
  { ebene: "mieter", sammel: "gewerbeStellplaetze", gruppe: "hausverwaltung", platz: 8, bereich: "haeuser", pfad: "/gewerbe", textSchluessel: "gewerbe" },
  { ebene: "mieter", sammel: "gewerbeStellplaetze", gruppe: "hausverwaltung", platz: 9, bereich: "haeuser", pfad: "/stellplaetze", textSchluessel: "stellplaetze" },
  { ebene: "mieter", gruppe: "hausverwaltung", platz: 13, bereich: "haeuser", pfad: "/hausverwaltungen", textSchluessel: "hausverwaltungen" },

  // Finanzierung
  { ebene: "finanzierung", gruppe: "finanzierung", platz: 1, bereich: "gesellschaften", pfad: "/kredite", textSchluessel: "kredite", auch: ["/gesellschaften/kredite"] },
  { ebene: "finanzierung", sammel: "zahlungen", gruppe: "finanzierung", platz: 8, bereich: "gesellschaften", pfad: "/tilgungsplaene", textSchluessel: "tilgungsplaene" },
  { ebene: "finanzierung", sammel: "zahlungen", gruppe: "finanzierung", platz: 9, bereich: "gesellschaften", pfad: "/quartalszahlungen", textSchluessel: "quartalszahlungen" },
  { ebene: "finanzierung", sammel: "zahlungen", gruppe: "finanzierung", platz: 9.2, bereich: "gesellschaften", pfad: "/monatsende", textSchluessel: "monatsende", auch: ["/kapitaldienst", "/reichweite"] },
  { ebene: "finanzierung", sammel: "zahlungen", gruppe: "finanzierung", platz: 9.4, bereich: "gesellschaften", pfad: "/gesellschaftskonten", textSchluessel: "gesellschaftskonten" },
  { ebene: "finanzierung", gruppe: "finanzierung", platz: 1.5, bereich: "gesellschaften", pfad: "/kreditspiegel", textSchluessel: "kreditspiegel" },
  { ebene: "finanzierung", sammel: "zinsrisiko", gruppe: "finanzierung", platz: 3.5, bereich: "gesellschaften", pfad: "/zinsanpassungen", textSchluessel: "zinsanpassungen" },
  { ebene: "finanzierung", sammel: "zahlungen", gruppe: "finanzierung", platz: 4, bereich: "gesellschaften", pfad: "/sondertilgungen", textSchluessel: "sondertilgungen" },
  { ebene: "finanzierung", sammel: "refinanzierung", gruppe: "finanzierung", platz: 2, bereich: "gesellschaften", pfad: "/refinanzierung", textSchluessel: "refinanzierung" },
  { ebene: "finanzierung", sammel: "refinanzierung", gruppe: "finanzierung", platz: 7, bereich: "gesellschaften", pfad: "/kredite/angebote", textSchluessel: "bankangebote", aktion: "schreiben" },
  { ebene: "finanzierung", sammel: "zinsrisiko", gruppe: "finanzierung", platz: 3, bereich: "gesellschaften", pfad: "/zinsrisiko", textSchluessel: "zinsrisiko" },
  { ebene: "finanzierung", sammel: "zinsrisiko", gruppe: "finanzierung", platz: 12, bereich: "gesellschaften", pfad: "/gesellschaften/referenzzinsen", textSchluessel: "referenzzinsen" },
  { ebene: "finanzierung", sammel: "sicherheiten", gruppe: "finanzierung", platz: 5, bereich: "gesellschaften", pfad: "/sicherheiten", textSchluessel: "sicherheiten" },
  { ebene: "finanzierung", sammel: "sicherheiten", gruppe: "finanzierung", platz: 6, bereich: "gesellschaften", pfad: "/beleihungsreserve", textSchluessel: "beleihungsreserve" },

  // Analyse
  { ebene: "analyse", gruppe: "ueberblick", platz: 2, bereich: "gesellschaften", pfad: "/auswertungen", textSchluessel: "auswertungen" },
  { ebene: "analyse", gruppe: "finanzierung", platz: 13, bereich: "szenarien", pfad: "/szenarien", textSchluessel: "szenarien" },
  { ebene: "analyse", gruppe: "ueberblick", platz: 8, bereich: "haeuser", pfad: "/maerkte", textSchluessel: "maerkte" },
  { ebene: "analyse", gruppe: "ueberblick", platz: 17, bereich: "uebersicht", pfad: "/stichtagsvergleich", textSchluessel: "stichtagsvergleich" },
  { ebene: "analyse", sammel: "ki", gruppe: "finanzierung", platz: 17, bereich: "szenarien", pfad: "/ki-vorschlag", textSchluessel: "kiVorschlag" },
  { ebene: "analyse", sammel: "ki", gruppe: "analyse", platz: 1, bereich: "kiAssistent", pfad: "/ki-fragen", textSchluessel: "kiFragen" },
  { ebene: "analyse", sammel: "ki", gruppe: "analyse", platz: 2, bereich: "kiAssistent", pfad: "/ki-assistent", textSchluessel: "kiAssistent" },
  { ebene: "analyse", sammel: "hilfe", gruppe: "analyse", platz: 4, bereich: "uebersicht", pfad: "/hilfe", textSchluessel: "hilfe" },
  { ebene: "analyse", sammel: "hilfe", gruppe: "analyse", platz: 3, bereich: "uebersicht", pfad: "/glossar", textSchluessel: "glossar" },

  // Dokumente und Berichte
  { ebene: "dokumente", sammel: "dokumente", gruppe: "dokumente", platz: 2, bereich: "dokumente", pfad: "/dokumente", textSchluessel: "dokumente" },
  { ebene: "dokumente", sammel: "dokumente", gruppe: "dokumente", platz: 1, bereich: "dokumente", pfad: "/posteingang", textSchluessel: "posteingang", aktion: "schreiben" },
  { ebene: "dokumente", sammel: "dokumente", gruppe: "dokumente", platz: 5, bereich: "dokumente", pfad: "/archiv", textSchluessel: "archiv" },
  { ebene: "dokumente", sammel: "datenraum", gruppe: "dokumente", platz: 3, bereich: "dokumente", pfad: "/datenraum", textSchluessel: "datenraum", aktion: "schreiben" },
  { ebene: "dokumente", sammel: "datenraum", gruppe: "dokumente", platz: 4, bereich: "dokumente", pfad: "/transaktionen", textSchluessel: "transaktionen", aktion: "schreiben" },
  { ebene: "dokumente", gruppe: "dokumente", platz: 6, bereich: "import", pfad: "/import", textSchluessel: "import" },
  { ebene: "dokumente", gruppe: "ueberblick", platz: 18, bereich: "uebersicht", pfad: "/fehlende-daten", textSchluessel: "fehlendeDaten", auch: ["/datenhilfe"] },
  {
    ebene: "dokumente",
    gruppe: "ueberblick",
    platz: 19,
    bereich: "berichte",
    pfad: "/berichte",
    textSchluessel: "berichte",
    unterseiten: [{ pfad: "/berichte/vorlagen", textSchluessel: "vorlagen", aktion: "schreiben" }],
  },

  // Verwaltung
  { ebene: "verwaltung", gruppe: "verwaltung", platz: 1, bereich: "benutzerverwaltung", pfad: "/rechte", textSchluessel: "rechte" },
  { ebene: "verwaltung", gruppe: "verwaltung", platz: 2, bereich: "benutzerverwaltung", pfad: "/aenderungen", textSchluessel: "aenderungen" },
  {
    ebene: "verwaltung",
    gruppe: "verwaltung",
    platz: 3,
    bereich: "benutzerverwaltung",
    pfad: "/einstellungen",
    textSchluessel: "einstellungen",
    unterseiten: [
      { pfad: "/rechte/anmeldung", textSchluessel: "anmeldung" },
      { pfad: "/rechte/branding", textSchluessel: "branding" },
      { pfad: "/rechte/api-schluessel", textSchluessel: "apiSchluessel" },
      { pfad: "/rechte/anmeldeprotokoll", textSchluessel: "anmeldeprotokoll" },
    ],
  },
];

const nurReiter = (s: NavSeite): NavReiter => ({
  bereich: s.bereich,
  pfad: s.pfad,
  textSchluessel: s.textSchluessel,
  ...(s.auch && { auch: s.auch }),
  ...(s.aktion && { aktion: s.aktion }),
  ...(s.unterseiten && { unterseiten: s.unterseiten }),
});

/** Klassische Navigation: Gruppen der Seitenleiste; die Reiter erscheinen oben als Reiterzeile der aktiven Gruppe. */
export const NAVIGATION: NavGruppe[] = GRUPPEN.map((schluessel) => ({
  schluessel,
  reiter: SEITEN.map((s, i) => ({ s, i }))
    .filter((x) => x.s.gruppe === schluessel)
    .sort((a, b) => (a.s.platz ?? Infinity) - (b.s.platz ?? Infinity) || a.i - b.i)
    .map((x) => nurReiter(x.s)),
}));

/** Unterseite eines Reiters der neuen Navigation: eine Seite der Liste oder eine feste Unterseite davon. */
export type NavZiel = { pfad: string; textSchluessel: keyof Texte["navigation"]; auch?: string[] };
/** Reiter der neuen Navigation: eine Seite oder mehrere als Sammelreiter; `ziele` ist die zweite Reiterzeile (ab zwei Zielen). */
export type NavEbenenReiter = { schluessel: string; sammel?: SammelSchluessel; textSchluessel: keyof Texte["navigation"]; ziele: NavZiel[] };
export type NavEbene = { schluessel: EbenenSchluessel; reiter: NavEbenenReiter[] };

/**
 * Neue Navigation nach Ebenen, aus derselben Liste. `sichtbar` filtert nach Rechten
 * (Seiten und Unterseiten ohne Recht entfallen, leere Reiter und Ebenen ebenso).
 */
export function ebenenNavigation(sichtbar: (seite: NavReiter, aktion?: "schreiben") => boolean = () => true): NavEbene[] {
  return EBENEN.map((schluessel) => {
    const reiter: NavEbenenReiter[] = [];
    for (const s of SEITEN) {
      if (s.ebene !== schluessel || !sichtbar(s, s.aktion)) continue;
      const ziele: NavZiel[] = [
        { pfad: s.pfad, textSchluessel: s.textSchluessel, auch: s.auch },
        ...(s.unterseiten ?? []).filter((u) => sichtbar(s, u.aktion ?? s.aktion)).map((u) => ({ pfad: u.pfad, textSchluessel: u.textSchluessel })),
      ];
      const vorhanden = s.sammel && reiter.find((r) => r.sammel === s.sammel);
      if (vorhanden) vorhanden.ziele.push(...ziele);
      else reiter.push({ schluessel: s.sammel ?? s.pfad, sammel: s.sammel, textSchluessel: s.textSchluessel, ziele });
    }
    return { schluessel, reiter };
  }).filter((e) => e.reiter.length > 0);
}

/** Neue Navigation mit den Reitern, die der Benutzer sehen darf (gleiche Regeln wie `erlaubteNavigation`). */
export function erlaubteEbenen(darf: (bereich: NavReiter["bereich"], aktion?: "schreiben") => boolean, rechte?: Rechte): NavEbene[] {
  return ebenenNavigation((s, aktion) => darf(s.bereich, aktion) && (!rechte || reiterSichtbar(rechte, s.pfad)));
}

/** Aktive Ebene, aktiver Reiter und aktive Unterseite zu einem Pfad: der längste passende Pfad gewinnt. */
export function aktiveEbene<E extends { reiter: Array<{ ziele: NavZiel[] }> }>(
  ebenen: E[],
  pfad: string,
): { ebene: E; reiter: E["reiter"][number]; ziel: E["reiter"][number]["ziele"][number] } | null {
  let best: { ebene: E; reiter: E["reiter"][number]; ziel: NavZiel; laenge: number } | null = null;
  for (const ebene of ebenen) {
    for (const reiter of ebene.reiter) {
      for (const ziel of reiter.ziele) {
        for (const p of [ziel.pfad, ...(ziel.auch ?? [])]) {
          if (passt(pfad, p) && (!best || p.length > best.laenge)) best = { ebene, reiter, ziel, laenge: p.length };
        }
      }
    }
  }
  return best && { ebene: best.ebene, reiter: best.reiter, ziel: best.ziel };
}

/** Wirksame Darstellung: eigene Wahl des Benutzers, sonst die Voreinstellung des Mandanten, sonst „neu“. */
export function wirksameNavigation(eigene: string | null | undefined, voreinstellung: string | null | undefined): Navigationsart {
  const gueltig = (w: string | null | undefined): w is Navigationsart => NAVIGATIONSARTEN.includes(w as Navigationsart);
  return gueltig(eigene) ? eigene : gueltig(voreinstellung) ? voreinstellung : NAVIGATION_STANDARD;
}

/**
 * Reiter mit einzelnen Einheiten, Mietern, Mieternamen oder Rückständen; ohne den Schalter
 * „Hausverwaltungsdetails“ sind sie gesperrt (Summen und Kennzahlen bleiben auf den anderen Seiten).
 */
export const DETAIL_REITER = ["/einheiten", "/mieter", "/rueckstaende", "/indexmieten", "/serienbriefe", "/mailversand", "/gewerbe", "/stellplaetze"];

/** Reiter, die sich nicht abschalten lassen (Verwaltung bleibt beim Bereich Benutzerverwaltung). */
export const FESTE_REITER = ["/rechte", "/einstellungen"];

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
      for (const p of [reiter.pfad, ...(reiter.auch ?? []), ...(reiter.unterseiten ?? []).map((u) => u.pfad)]) {
        if (passt(pfad, p) && (!best || p.length > best.laenge)) best = { gruppe, reiter, laenge: p.length };
      }
    }
  }
  return best && { gruppe: best.gruppe, reiter: best.reiter };
}
