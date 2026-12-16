import type { Texte } from "@/i18n";
import type { Bereich, Rechte } from "@/lib/auth/rechte";

/** Seite, die fest zu einem Reiter gehört (gleiche Rechte wie der Reiter); in der Navigation als Unterseite sichtbar. */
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

export type EbenenSchluessel = keyof Texte["navigationEbenen"];
export type SammelSchluessel = keyof Texte["navigationSammel"];
export type ArbeitsbereichSchluessel = keyof Texte["navigationArbeitsbereiche"];
/** Schlüssel der obersten Ebene: Ebene (Reiter, Seitenleiste) oder Arbeitsbereich (Arbeitsbereiche). */
export type NavEbenenSchluessel = EbenenSchluessel | ArbeitsbereichSchluessel;

/**
 * Die drei Darstellungen derselben Seiten; gespeichert je Benutzer und als Voreinstellung je Mandant:
 * - NEU („Reiter“): links die Ebenen, oben die Reiter der Ebene, darunter die Unterseiten,
 * - SEITENLEISTE: links ein aufklappbarer Baum Ebene → Reiter → Unterseiten, oben Brotkrumen,
 * - ARBEITSBEREICHE: dieselben Seiten nach der Arbeit geordnet (`ARBEITSBEREICHE`), links „Im Blick“ und
 *   die Bereiche als Akkordeon, oben die Reiter des Bereichs; Haus, Gesellschaft und Kredit als Drehscheiben.
 */
export const NAVIGATIONSARTEN = ["NEU", "SEITENLEISTE", "ARBEITSBEREICHE"] as const;
export type Navigationsart = (typeof NAVIGATIONSARTEN)[number];
export const NAVIGATION_STANDARD: Navigationsart = "NEU";

/** Cookie für die eingeklappte Seitenleiste (Symbolleiste); der Server liest es, damit beim Laden nichts springt. */
export const LEISTE_SCHMAL_COOKIE = "leiste_schmal";
/** Cookie für die Leiste in der Navigation „Reiter“: „an“ oder fehlend = schmale Symbolleiste (Standard), „aus“ = breite Ebenenliste. */
export const REITER_LEISTE_COOKIE = "reiter_leiste_schmal";
/** Cookie für die Leiste in „Arbeitsbereiche“: „an“ = auf Symbole eingeklappt, sonst (Standard) ausgeklappt. */
export const ARBEITSBEREICHE_LEISTE_COOKIE = "arbeitsbereiche_leiste_schmal";

/**
 * Eine Seite der App mit ihrem Platz in der Navigation: `ebene` (Seitenleiste); `sammel` fasst mehrere
 * Seiten zu einem Reiter mit Unterseiten zusammen. Die Reihenfolge ist die Reihenfolge dieser Liste.
 */
export type NavSeite = NavReiter & { ebene: EbenenSchluessel; sammel?: SammelSchluessel };

/** Name einer Ebene oder eines Arbeitsbereichs. */
export function ebenenName(t: Pick<Texte, "navigationEbenen" | "navigationArbeitsbereiche">, schluessel: NavEbenenSchluessel): string {
  return schluessel in t.navigationEbenen ? t.navigationEbenen[schluessel as EbenenSchluessel] : t.navigationArbeitsbereiche[schluessel as ArbeitsbereichSchluessel];
}

/** Reihenfolge der Ebenen in der Seitenleiste. */
export const EBENEN: EbenenSchluessel[] = ["ueberblick", "portfolios", "gesellschaften", "haeuser", "mieter", "finanzierung", "analyse", "dokumente", "verwaltung"];

/**
 * Die eine Liste aller Seiten. Beide Darstellungen (Reiter und Seitenleiste), die Befehlspalette und die
 * Rechteverwaltung werden daraus abgeleitet; eine neue Seite wird hier einmal eingetragen.
 */
export const SEITEN: NavSeite[] = [
  // Überblick
  { ebene: "ueberblick", bereich: "uebersicht", pfad: "/", textSchluessel: "uebersicht" },
  { ebene: "ueberblick", bereich: "uebersicht", pfad: "/fristen", textSchluessel: "fristen" },
  { ebene: "ueberblick", bereich: "uebersicht", pfad: "/aufgaben", textSchluessel: "aufgaben", aktion: "schreiben" },
  { ebene: "ueberblick", bereich: "einspielen", pfad: "/tagesbericht", textSchluessel: "tagesbericht" },
  { ebene: "ueberblick", bereich: "uebersicht", pfad: "/notizen", textSchluessel: "notizen" },

  // Portfolios: alles über mehrere Gesellschaften hinweg
  { ebene: "portfolios", bereich: "gesellschaften", pfad: "/portfolios", textSchluessel: "portfolios" },
  { ebene: "portfolios", bereich: "gesellschaften", pfad: "/beteiligte", textSchluessel: "beteiligte" },
  { ebene: "portfolios", bereich: "investoren", pfad: "/investoren", textSchluessel: "investoren" },
  { ebene: "portfolios", bereich: "gesellschaften", pfad: "/renditen", textSchluessel: "renditen" },
  { ebene: "portfolios", bereich: "investorenportal", pfad: "/portal", textSchluessel: "portal" },

  // Gesellschaften
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/gesellschaften", textSchluessel: "gesellschaften" },
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/kapitalkonten", textSchluessel: "kapitalkonten" },
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/kapitalabrufe", textSchluessel: "kapitalabrufe" },
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/ausschuettungen", textSchluessel: "ausschuettungen" },
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/plan-ist", textSchluessel: "planIst" },
  { ebene: "gesellschaften", bereich: "gesellschaften", pfad: "/liquiditaet", textSchluessel: "liquiditaet" },

  // Häuser
  { ebene: "haeuser", bereich: "haeuser", pfad: "/haeuser", textSchluessel: "haeuser" },
  { ebene: "haeuser", bereich: "haeuser", pfad: "/verkaufte-haeuser", textSchluessel: "verkaufteHaeuser" },
  { ebene: "haeuser", sammel: "bewertung", bereich: "bewertung", pfad: "/bewertung", textSchluessel: "bewertung" },
  { ebene: "haeuser", sammel: "bewertung", bereich: "szenarien", pfad: "/dcf", textSchluessel: "dcf" },
  { ebene: "haeuser", sammel: "bewertung", bereich: "haeuser", pfad: "/marktvergleich", textSchluessel: "marktvergleich" },
  { ebene: "haeuser", sammel: "investitionen", bereich: "haeuser", pfad: "/investitionen", textSchluessel: "investitionen" },
  { ebene: "haeuser", sammel: "investitionen", bereich: "haeuser", pfad: "/instandhaltung", textSchluessel: "instandhaltung" },
  { ebene: "haeuser", sammel: "investitionen", bereich: "gesellschaften", pfad: "/budget", textSchluessel: "budget" },
  { ebene: "haeuser", bereich: "haeuser", pfad: "/energie", textSchluessel: "energie" },
  { ebene: "haeuser", bereich: "haeuser", pfad: "/versicherungen", textSchluessel: "versicherungen" },
  { ebene: "haeuser", sammel: "ankaufExit", bereich: "szenarien", pfad: "/exit", textSchluessel: "exit" },
  { ebene: "haeuser", sammel: "ankaufExit", bereich: "szenarien", pfad: "/ankauf", textSchluessel: "ankauf" },

  // Mieter und Einheiten
  { ebene: "mieter", bereich: "haeuser", pfad: "/einheiten", textSchluessel: "einheiten", auch: ["/haeuser/einheiten"] },
  { ebene: "mieter", bereich: "haeuser", pfad: "/leerstaende", textSchluessel: "leerstaende" },
  { ebene: "mieter", bereich: "mieter", pfad: "/mieter", textSchluessel: "mieter" },
  { ebene: "mieter", bereich: "mieter", pfad: "/rueckstaende", textSchluessel: "rueckstaende" },
  { ebene: "mieter", sammel: "mieterhoehungen", bereich: "mieter", pfad: "/indexmieten", textSchluessel: "indexmieten" },
  { ebene: "mieter", sammel: "mieterhoehungen", bereich: "mieter", pfad: "/serienbriefe", textSchluessel: "serienbriefe" },
  { ebene: "mieter", sammel: "mieterhoehungen", bereich: "mieter", pfad: "/mailversand", textSchluessel: "mailversand", aktion: "schreiben" },
  { ebene: "mieter", sammel: "gewerbeStellplaetze", bereich: "haeuser", pfad: "/gewerbe", textSchluessel: "gewerbe" },
  { ebene: "mieter", sammel: "gewerbeStellplaetze", bereich: "haeuser", pfad: "/stellplaetze", textSchluessel: "stellplaetze" },
  { ebene: "mieter", bereich: "haeuser", pfad: "/hausverwaltungen", textSchluessel: "hausverwaltungen" },

  // Finanzierung
  { ebene: "finanzierung", bereich: "gesellschaften", pfad: "/kredite", textSchluessel: "kredite", auch: ["/gesellschaften/kredite"] },
  { ebene: "finanzierung", sammel: "zahlungen", bereich: "gesellschaften", pfad: "/tilgungsplaene", textSchluessel: "tilgungsplaene" },
  { ebene: "finanzierung", sammel: "zahlungen", bereich: "gesellschaften", pfad: "/quartalszahlungen", textSchluessel: "quartalszahlungen" },
  { ebene: "finanzierung", sammel: "zahlungen", bereich: "gesellschaften", pfad: "/monatsende", textSchluessel: "monatsende", auch: ["/kapitaldienst", "/reichweite"] },
  { ebene: "finanzierung", sammel: "zahlungen", bereich: "gesellschaften", pfad: "/gesellschaftskonten", textSchluessel: "gesellschaftskonten" },
  { ebene: "finanzierung", bereich: "gesellschaften", pfad: "/kreditspiegel", textSchluessel: "kreditspiegel" },
  { ebene: "finanzierung", sammel: "zinsrisiko", bereich: "gesellschaften", pfad: "/zinsanpassungen", textSchluessel: "zinsanpassungen" },
  { ebene: "finanzierung", sammel: "zahlungen", bereich: "gesellschaften", pfad: "/sondertilgungen", textSchluessel: "sondertilgungen" },
  { ebene: "finanzierung", sammel: "refinanzierung", bereich: "gesellschaften", pfad: "/refinanzierung", textSchluessel: "refinanzierung" },
  { ebene: "finanzierung", sammel: "refinanzierung", bereich: "gesellschaften", pfad: "/kredite/angebote", textSchluessel: "bankangebote", aktion: "schreiben" },
  { ebene: "finanzierung", sammel: "zinsrisiko", bereich: "gesellschaften", pfad: "/zinsrisiko", textSchluessel: "zinsrisiko" },
  { ebene: "finanzierung", sammel: "zinsrisiko", bereich: "gesellschaften", pfad: "/gesellschaften/referenzzinsen", textSchluessel: "referenzzinsen" },
  { ebene: "finanzierung", sammel: "sicherheiten", bereich: "gesellschaften", pfad: "/sicherheiten", textSchluessel: "sicherheiten" },
  { ebene: "finanzierung", sammel: "sicherheiten", bereich: "gesellschaften", pfad: "/beleihungsreserve", textSchluessel: "beleihungsreserve" },

  // Analyse
  { ebene: "analyse", bereich: "berichte", pfad: "/analysen", textSchluessel: "analysen" },
  { ebene: "analyse", bereich: "gesellschaften", pfad: "/auswertungen", textSchluessel: "auswertungen" },
  { ebene: "analyse", bereich: "szenarien", pfad: "/szenarien", textSchluessel: "szenarien" },
  { ebene: "analyse", bereich: "haeuser", pfad: "/maerkte", textSchluessel: "maerkte" },
  { ebene: "analyse", bereich: "uebersicht", pfad: "/stichtagsvergleich", textSchluessel: "stichtagsvergleich" },
  { ebene: "analyse", sammel: "ki", bereich: "szenarien", pfad: "/ki-vorschlag", textSchluessel: "kiVorschlag" },
  { ebene: "analyse", sammel: "ki", bereich: "kiAssistent", pfad: "/ki-fragen", textSchluessel: "kiFragen" },
  { ebene: "analyse", sammel: "ki", bereich: "kiAssistent", pfad: "/ki-assistent", textSchluessel: "kiAssistent" },
  { ebene: "analyse", sammel: "hilfe", bereich: "uebersicht", pfad: "/hilfe", textSchluessel: "hilfe" },
  { ebene: "analyse", sammel: "hilfe", bereich: "uebersicht", pfad: "/glossar", textSchluessel: "glossar" },

  // Dokumente und Berichte
  { ebene: "dokumente", sammel: "dokumente", bereich: "dokumente", pfad: "/dokumente", textSchluessel: "dokumente" },
  { ebene: "dokumente", sammel: "dokumente", bereich: "dokumente", pfad: "/posteingang", textSchluessel: "posteingang", aktion: "schreiben" },
  { ebene: "dokumente", sammel: "dokumente", bereich: "dokumente", pfad: "/archiv", textSchluessel: "archiv" },
  { ebene: "dokumente", sammel: "datenraum", bereich: "dokumente", pfad: "/datenraum", textSchluessel: "datenraum", aktion: "schreiben" },
  { ebene: "dokumente", sammel: "datenraum", bereich: "dokumente", pfad: "/transaktionen", textSchluessel: "transaktionen", aktion: "schreiben" },
  { ebene: "dokumente", bereich: "einspielen", pfad: "/einspielen", textSchluessel: "einspielen" },
  { ebene: "dokumente", bereich: "einspielen", pfad: "/lieferungen", textSchluessel: "lieferungen" },
  { ebene: "dokumente", bereich: "import", pfad: "/import", textSchluessel: "import", unterseiten: [{ pfad: "/importe", textSchluessel: "importprotokoll" }] },
  { ebene: "dokumente", bereich: "uebersicht", pfad: "/fehlende-daten", textSchluessel: "fehlendeDaten", auch: ["/datenhilfe"] },
  {
    ebene: "dokumente",
    bereich: "berichte",
    pfad: "/berichte",
    textSchluessel: "berichte",
    unterseiten: [{ pfad: "/berichte/vorlagen", textSchluessel: "vorlagen", aktion: "schreiben" }],
  },

  // Verwaltung
  { ebene: "verwaltung", bereich: "benutzerverwaltung", pfad: "/rechte", textSchluessel: "rechte" },
  { ebene: "verwaltung", bereich: "benutzerverwaltung", pfad: "/aenderungen", textSchluessel: "aenderungen" },
  { ebene: "verwaltung", bereich: "teamPostfach", pfad: "/team-postfach", textSchluessel: "teamPostfach" },
  {
    ebene: "verwaltung",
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

/**
 * Zweite Einteilung derselben Seiten für die Navigation „Arbeitsbereiche“: nach der Arbeit, die man tut,
 * nicht nach der Tabelle, in der die Daten liegen. Zuordnung nur über den Pfad; Rechte, `auch`, Unterseiten
 * und `aktion` kommen weiter aus dem Eintrag in `SEITEN`. Jede Seite steht genau einmal hier (Test).
 * Ein Reiter mit `sammel` hat mehrere Seiten (zweite Zeile); die erste Seite ist sein Ziel.
 */
export type Einteilung = Array<{ schluessel: NavEbenenSchluessel; reiter: Array<{ sammel?: SammelSchluessel; pfade: string[] }> }>;

export const ARBEITSBEREICHE: Einteilung = [
  // Was muss ich jetzt tun?
  {
    schluessel: "heute",
    reiter: [{ pfade: ["/"] }, { pfade: ["/fristen"] }, { pfade: ["/aufgaben"] }, { pfade: ["/posteingang"] }, { pfade: ["/tagesbericht"] }, { pfade: ["/fehlende-daten"] }, { pfade: ["/notizen"] }],
  },
  // Was besitze ich, wie hängt es zusammen?
  {
    schluessel: "bestand",
    reiter: [
      { pfade: ["/portfolios"] },
      { pfade: ["/gesellschaften"] },
      { pfade: ["/haeuser"] },
      { pfade: ["/verkaufte-haeuser"] },
      { sammel: "flaechen", pfade: ["/einheiten", "/gewerbe", "/stellplaetze"] },
      { pfade: ["/mieter"] },
      { sammel: "partner", pfade: ["/beteiligte", "/hausverwaltungen"] },
    ],
  },
  // Läuft der Betrieb? (Property Management)
  {
    schluessel: "betrieb",
    reiter: [
      { pfade: ["/leerstaende"] },
      { pfade: ["/rueckstaende"] },
      { sammel: "mieterhoehungen", pfade: ["/indexmieten", "/serienbriefe", "/mailversand"] },
      { sammel: "objektpflege", pfade: ["/instandhaltung", "/energie", "/versicherungen"] },
      { sammel: "bewirtschaftung", pfade: ["/budget", "/plan-ist"] },
    ],
  },
  // Wie steht das Geld, was wird fällig?
  {
    schluessel: "finanzen",
    reiter: [
      { pfade: ["/kreditspiegel"] },
      { pfade: ["/kredite"] },
      { sammel: "zahlungen", pfade: ["/tilgungsplaene", "/quartalszahlungen", "/monatsende", "/sondertilgungen"] },
      { sammel: "liquiditaet", pfade: ["/liquiditaet", "/gesellschaftskonten"] },
      { sammel: "zinsrisiko", pfade: ["/zinsrisiko", "/zinsanpassungen", "/gesellschaften/referenzzinsen"] },
      { sammel: "refinanzierung", pfade: ["/refinanzierung", "/kredite/angebote"] },
      { sammel: "sicherheiten", pfade: ["/sicherheiten", "/beleihungsreserve"] },
    ],
  },
  // Halten, sanieren, verkaufen, kaufen? (Asset Management)
  {
    schluessel: "entscheidungen",
    reiter: [
      { sammel: "bewertung", pfade: ["/bewertung", "/dcf", "/marktvergleich"] },
      { pfade: ["/maerkte"] },
      { pfade: ["/investitionen"] },
      { sammel: "szenarien", pfade: ["/szenarien", "/ki-vorschlag"] },
      { sammel: "ankaufExit", pfade: ["/ankauf", "/exit"] },
      { sammel: "renditen", pfade: ["/renditen", "/auswertungen", "/stichtagsvergleich"] },
    ],
  },
  // Was sage ich Investoren und Banken?
  {
    schluessel: "investoren",
    reiter: [
      { pfade: ["/investoren"] },
      { sammel: "kapital", pfade: ["/kapitalkonten", "/kapitalabrufe", "/ausschuettungen"] },
      { pfade: ["/analysen"] },
      { pfade: ["/berichte"] },
      { pfade: ["/portal"] },
      { sammel: "datenraum", pfade: ["/datenraum", "/transaktionen"] },
    ],
  },
  // Werkzeuge
  {
    schluessel: "daten",
    reiter: [
      { sammel: "dokumente", pfade: ["/dokumente", "/archiv"] },
      { sammel: "einspielen", pfade: ["/einspielen", "/lieferungen", "/import", "/team-postfach"] },
      { sammel: "ki", pfade: ["/ki-assistent", "/ki-fragen"] },
      { sammel: "hilfe", pfade: ["/hilfe", "/glossar"] },
      { pfade: ["/rechte"] },
      { pfade: ["/aenderungen"] },
      { pfade: ["/einstellungen"] },
    ],
  },
];

/** Unterseite eines Reiters: eine Seite der Liste oder eine feste Unterseite davon. */
export type NavZiel = { pfad: string; textSchluessel: keyof Texte["navigation"]; auch?: string[] };
/** Reiter der Navigation: eine Seite oder mehrere als Sammelreiter; `ziele` ist die zweite Reiterzeile (ab zwei Zielen). */
export type NavEbenenReiter = { schluessel: string; sammel?: SammelSchluessel; textSchluessel: keyof Texte["navigation"]; ziele: NavZiel[] };
export type NavEbene = { schluessel: NavEbenenSchluessel; reiter: NavEbenenReiter[] };

/** Ziele einer Seite: ihr eigener Pfad und die festen Unterseiten, soweit erlaubt. */
function zieleDer(s: NavSeite, sichtbar: (seite: NavReiter, aktion?: "schreiben") => boolean): NavZiel[] {
  return [
    { pfad: s.pfad, textSchluessel: s.textSchluessel, auch: s.auch },
    ...(s.unterseiten ?? []).filter((u) => sichtbar(s, u.aktion ?? s.aktion)).map((u) => ({ pfad: u.pfad, textSchluessel: u.textSchluessel })),
  ];
}

/**
 * Navigation nach Ebenen, aus der Liste der Seiten. `sichtbar` filtert nach Rechten
 * (Seiten und Unterseiten ohne Recht entfallen, leere Reiter und Ebenen ebenso).
 * Ohne `einteilung` gilt die Einteilung aus `SEITEN` (`ebene`, `sammel`); mit `einteilung` (z. B.
 * `ARBEITSBEREICHE`) werden dieselben Seiten anders angeordnet, Rechte und Ziele bleiben gleich.
 */
export function ebenenNavigation(sichtbar: (seite: NavReiter, aktion?: "schreiben") => boolean = () => true, einteilung?: Einteilung): NavEbene[] {
  if (einteilung) {
    const jePfad = new Map(SEITEN.map((s) => [s.pfad, s]));
    return einteilung
      .map(({ schluessel, reiter }) => ({
        schluessel,
        reiter: reiter.flatMap((r): NavEbenenReiter[] => {
          const seiten = r.pfade.map((p) => jePfad.get(p)).filter((s): s is NavSeite => !!s && sichtbar(s, s.aktion));
          if (seiten.length === 0) return [];
          const ziele = seiten.flatMap((s) => zieleDer(s, sichtbar));
          return [{ schluessel: r.sammel ?? r.pfade[0], sammel: r.sammel, textSchluessel: seiten[0].textSchluessel, ziele }];
        }),
      }))
      .filter((e) => e.reiter.length > 0);
  }
  return EBENEN.map((schluessel) => {
    const reiter: NavEbenenReiter[] = [];
    for (const s of SEITEN) {
      if (s.ebene !== schluessel || !sichtbar(s, s.aktion)) continue;
      const ziele = zieleDer(s, sichtbar);
      const vorhanden = s.sammel && reiter.find((r) => r.sammel === s.sammel);
      if (vorhanden) vorhanden.ziele.push(...ziele);
      else reiter.push({ schluessel: s.sammel ?? s.pfad, sammel: s.sammel, textSchluessel: s.textSchluessel, ziele });
    }
    return { schluessel, reiter };
  }).filter((e) => e.reiter.length > 0);
}

/** Ob eine Seite der Liste nach Bereichsrechten und ausgeblendeten Reitern sichtbar ist. */
export function seiteSichtbar(darf: (bereich: NavReiter["bereich"], aktion?: "schreiben") => boolean, rechte: Rechte | undefined, seite: NavReiter, aktion?: "schreiben"): boolean {
  return darf(seite.bereich, aktion) && (!rechte || reiterSichtbar(rechte, seite.pfad));
}

/**
 * Navigation mit den Reitern, die der Benutzer sehen darf (Bereichsrechte und ausgeblendete Reiter), in der
 * Einteilung der Navigationsart: „Arbeitsbereiche“ ordnet nach `ARBEITSBEREICHE`, die beiden anderen nach `SEITEN`.
 */
export function erlaubteEbenen(darf: (bereich: NavReiter["bereich"], aktion?: "schreiben") => boolean, rechte?: Rechte, art: Navigationsart = NAVIGATION_STANDARD): NavEbene[] {
  return ebenenNavigation((s, aktion) => seiteSichtbar(darf, rechte, s, aktion), art === "ARBEITSBEREICHE" ? ARBEITSBEREICHE : undefined);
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

/** Wirksame Darstellung: eigene Wahl des Benutzers, sonst die Voreinstellung des Mandanten, sonst „Reiter“ (NEU). */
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

/** Ob ein Reiter (über seinen Pfad) nach Rechten sichtbar ist: nicht ausgeblendet, Details nur mit Schalter. */
export function reiterSichtbar(rechte: Rechte, reiterPfad: string): boolean {
  if (rechte.admin || FESTE_REITER.includes(reiterPfad)) return true;
  if (rechte.reiterAus.includes(reiterPfad)) return false;
  return rechte.hausverwaltungsdetails || !DETAIL_REITER.includes(reiterPfad);
}

/** Ob eine aufgerufene Seite erlaubt ist: der Reiter, zu dem sie gehört, muss sichtbar sein. */
export function reiterErlaubt(rechte: Rechte, pfad: string): boolean {
  const seite = seiteZuPfad(pfad);
  return !seite || reiterSichtbar(rechte, seite.pfad);
}

/** Seite der Liste, zu der ein Pfad gehört (eigener Pfad, `auch` oder Unterseite): der längste passende Pfad gewinnt. */
export function seiteZuPfad(pfad: string): NavSeite | null {
  let best: { seite: NavSeite; laenge: number } | null = null;
  for (const seite of SEITEN) {
    for (const p of [seite.pfad, ...(seite.auch ?? []), ...(seite.unterseiten ?? []).map((u) => u.pfad)]) {
      if (passt(pfad, p) && (!best || p.length > best.laenge)) best = { seite, laenge: p.length };
    }
  }
  return best?.seite ?? null;
}

/** Seiten je Ebene (für die Rechteverwaltung: Reiter ein-/ausblenden), in der Reihenfolge der Liste. */
export function seitenJeEbene(): Array<{ schluessel: EbenenSchluessel; seiten: NavSeite[] }> {
  return EBENEN.map((schluessel) => ({ schluessel, seiten: SEITEN.filter((s) => s.ebene === schluessel) })).filter((e) => e.seiten.length > 0);
}
