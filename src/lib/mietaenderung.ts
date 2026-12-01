/**
 * Mietänderungen je Mietverhältnis, berechnet aus den gespeicherten Mieterlisten (reine Funktionen,
 * getestet in test/mietaenderung.test.ts). Gespeichert wird nur die Entscheidung über die Art
 * (Modell `Mietaenderung`: Art, Grund, Zeitraum, Notiz, Datum und Benutzer); Datum, Beträge und
 * Quelle jeder Änderung werden immer neu aus den Mieterlisten gerechnet und damit bei jeder neuen
 * Mieterliste automatisch aktualisiert.
 *
 * ┌──────────────────────────────────────────────────────────────────────────────────────────┐
 * │ VOR ECHTEM EINSATZ RECHTLICH PRÜFEN LASSEN. Die folgenden Regeln sind eine fachliche      │
 * │ Umsetzung für Hinweise in der App, keine Rechtsberatung, und blockieren nichts.          │
 * └──────────────────────────────────────────────────────────────────────────────────────────┘
 *
 * 1. Erkennung: Jede Änderung der Soll-Nettokaltmiete zwischen zwei aufeinanderfolgenden
 *    Mieterlisten desselben Mietverhältnisses ist eine Mietänderung. Ihr Datum ist der Stichtag der
 *    ersten Liste mit dem neuen Wert (die Änderung liegt zwischen dem vorherigen und diesem Stichtag).
 *    Beginnt ein Mietverhältnis nach einem Vormieter derselben Einheit, ist der Mietbeginn ein
 *    „Mieterwechsel“ (von der letzten Miete des Vormieters auf die erste Miete laut Liste).
 * 2. Art: Eine gespeicherte Entscheidung (Bestätigung oder Korrektur per Klick) geht immer vor.
 *    Sonst gilt ein Vorschlag:
 *    - Rückgang, nach dem die Miete innerhalb von höchstens 12 Monaten (MINDERUNG_HOECHSTENS_MONATE)
 *      wieder genau auf den vorherigen Wert steigt: „befristete Minderung“.
 *    - jeder andere Rückgang: keine Art, „Mietrückgang prüfen“ (wird nie automatisch eingeordnet).
 *    - Anstieg auf den Wert vor einer Minderung: „Ende der Minderung“, keine Mieterhöhung.
 *    - sonstiger Anstieg: bei Indexmiete „Indexanpassung“, sonst „Mieterhöhung“.
 * 3. Befristete Minderungen und ihr Ende zählen nicht als „letzte Mietänderung“ und setzen die Frist
 *    für eine Mieterhöhung (§ 558 Abs. 1 BGB: Miete seit 15 Monaten unverändert, Verlangen frühestens
 *    nach 12 Monaten) nicht neu. Liegt das gespeicherte Datum „letzte Mieterhöhung“ im Zeitraum einer
 *    Minderung (zwischen der letzten Liste vor dem Rückgang und der Liste mit dem alten Wert), wird es
 *    für die Frist nicht verwendet; es gilt die letzte echte Erhöhung davor bzw. der Mietbeginn.
 *    Bestätigte Mieterhöhungen laut Mieterliste nach dem gespeicherten Datum zählen mit ihrem
 *    Listen-Stichtag (spätestes mögliches Datum).
 * 4. Grundlage für Mieterhöhung, Kappungsgrenze (§ 558 Abs. 3 BGB: höchstens +20 % bzw. +15 % in
 *    drei Jahren, bezogen auf die Miete drei Jahre vor dem Wirksamwerden) und den Vergleich mit der
 *    Marktmiete ist immer die vertragliche Miete ohne Minderung: während einer Minderung die Miete
 *    vor der Minderung. Mieterlisten-Werte im Zeitraum einer Minderung werden für die Kappungsgrenze
 *    durch die vertragliche Miete ersetzt.
 * 5. Während einer Minderung ist ein Mieter kein normaler Kandidat für „Mieterhöhung möglich“; er
 *    wird mit „Minderung läuft bis …“ markiert. Ein Ende vor dem Stichtag ohne Rückkehr der Miete in
 *    der Mieterliste wird als „abgelaufen, Miete laut Liste weiter gemindert“ angezeigt.
 */
import { plusMonate, type IsoDatum } from "./datum";
import type { Decimal } from "./geld";

export const MIETAENDERUNG_ARTEN = ["MIETERHOEHUNG", "INDEXANPASSUNG", "STAFFEL", "MIETERWECHSEL", "KORREKTUR", "BEFRISTETE_MINDERUNG", "MINDERUNG_ENDE"] as const;
export type MietaenderungArt = (typeof MIETAENDERUNG_ARTEN)[number];
export const MINDERUNG_GRUENDE = ["SCHADEN", "MANGEL", "KLAGE", "VERGLEICH", "SONSTIGES"] as const;
export type MinderungGrund = (typeof MINDERUNG_GRUENDE)[number];

/** Höchstdauer, nach der ein Rückgang mit Rückkehr auf den alten Wert als befristete Minderung vorgeschlagen wird. */
export const MINDERUNG_HOECHSTENS_MONATE = 12;

/** Arten, die keine Mietänderung im Sinne der Mieterhöhung sind. */
const KEINE_AENDERUNG: ReadonlySet<MietaenderungArt> = new Set(["BEFRISTETE_MINDERUNG", "MINDERUNG_ENDE"]);
export const zaehltAlsMietaenderung = (art: MietaenderungArt | null): art is MietaenderungArt => art !== null && !KEINE_AENDERUNG.has(art);

export const istMietaenderungArt = (x: string): x is MietaenderungArt => (MIETAENDERUNG_ARTEN as readonly string[]).includes(x);
export const istMinderungGrund = (x: string): x is MinderungGrund => (MINDERUNG_GRUENDE as readonly string[]).includes(x);

/** Soll-Miete eines Mietverhältnisses laut einer gespeicherten Mieterliste. */
export interface ListenPunkt {
  stichtag: IsoDatum;
  miete: Decimal;
  quelle: string;
}

/** Gespeicherte Entscheidung über die Art einer Änderung. */
export interface Entscheidung {
  datum: IsoDatum;
  art: MietaenderungArt;
  grund: MinderungGrund | null;
  von: IsoDatum | null;
  bis: IsoDatum | null;
  notiz: string | null;
  am: Date;
  durch: string;
}

export interface Minderung {
  /** Beginn (Entscheidung, sonst Stichtag der ersten Liste mit geminderter Miete) */
  von: IsoDatum;
  /** Ende laut Entscheidung, sonst Stichtag der Liste mit wieder vorheriger Miete; null = unbekannt */
  bis: IsoDatum | null;
  /** Stichtag der ersten Liste mit wieder vorheriger (oder höherer) Miete; null = laut Listen noch gemindert */
  endeLaut: IsoDatum | null;
  /** Stichtag der letzten Liste vor dem Rückgang (für den Zeitraum der Frist-Regel) */
  vorherStichtag: IsoDatum | null;
  /** Vertragliche Miete ohne Minderung (Miete vor dem Rückgang) */
  vertraglicheMiete: Decimal;
  /** Geminderte Miete laut Liste */
  geminderteMiete: Decimal;
  grund: MinderungGrund | null;
  notiz: string | null;
}

export interface Mietaenderung {
  /** Stichtag der ersten Liste mit dem neuen Wert (Mieterwechsel: Mietbeginn) */
  datum: IsoDatum;
  vorherStichtag: IsoDatum | null;
  von: Decimal;
  auf: Decimal;
  differenz: Decimal;
  quelle: string;
  vorherQuelle: string | null;
  /** null = nicht eingeordnet („Mietrückgang prüfen“) */
  art: MietaenderungArt | null;
  /** entschieden = gespeicherte Entscheidung; vorschlag = automatisch erkannt, unbestätigt; offen = nicht eingeordnet */
  herkunft: "entschieden" | "vorschlag" | "offen";
  /** Vorschlag der Erkennung (auch wenn eine Entscheidung vorliegt) */
  vorschlag: MietaenderungArt | null;
  entscheidung: Entscheidung | null;
  /** nur bei befristeter Minderung */
  minderung: Minderung | null;
}

export interface ErkennungEingabe {
  /** Soll-Mieten laut Mieterlisten für dieses Mietverhältnis (Reihenfolge egal; je Stichtag ein Wert) */
  punkte: ListenPunkt[];
  beginn: IsoDatum;
  indexmiete: boolean;
  /** letzte Miete des Vormieters derselben Einheit laut Mieterliste; null = unbekannt bzw. kein Vormieter */
  vormiete: ListenPunkt | null;
  entscheidungen: Entscheidung[];
}

/** Ein Wert je Stichtag (der letzte gewinnt), aufsteigend sortiert. */
export function ordnePunkte(punkte: ListenPunkt[]): ListenPunkt[] {
  const je = new Map<IsoDatum, ListenPunkt>();
  for (const p of punkte) je.set(p.stichtag, p);
  return [...je.values()].sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
}

/** Kehrt die Miete nach einem Rückgang bei Index i innerhalb der Höchstdauer genau auf `alt` zurück? */
function rueckkehr(punkte: ListenPunkt[], i: number, alt: Decimal): boolean {
  const grenze = plusMonate(punkte[i].stichtag, MINDERUNG_HOECHSTENS_MONATE);
  for (let j = i + 1; j < punkte.length; j++) {
    const p = punkte[j];
    if (p.stichtag > grenze) return false;
    if (p.miete.equals(alt)) return true;
    if (p.miete.greaterThan(alt)) return false;
  }
  return false;
}

/** Alle Mietänderungen eines Mietverhältnisses mit Art (Entscheidung oder Vorschlag), aufsteigend nach Datum. */
export function erkenneMietaenderungen(e: ErkennungEingabe): Mietaenderung[] {
  const punkte = ordnePunkte(e.punkte.filter((p) => p.stichtag >= e.beginn));
  const ent = new Map(e.entscheidungen.map((x) => [x.datum, x]));
  const liste: Mietaenderung[] = [];
  if (punkte.length === 0) return liste;

  const neu = (datum: IsoDatum, vorher: ListenPunkt | null, von: Decimal, nach: ListenPunkt, vorschlag: MietaenderungArt | null): Mietaenderung => {
    const d = ent.get(datum) ?? null;
    const art = d ? d.art : vorschlag;
    return {
      datum,
      vorherStichtag: vorher?.stichtag ?? null,
      von,
      auf: nach.miete,
      differenz: nach.miete.minus(von),
      quelle: nach.quelle,
      vorherQuelle: vorher?.quelle ?? null,
      art,
      herkunft: d ? "entschieden" : art === null ? "offen" : "vorschlag",
      vorschlag,
      entscheidung: d,
      minderung: null,
    };
  };

  // Mieterwechsel: von der letzten Miete des Vormieters auf die erste Miete dieses Vertrags
  if (e.vormiete && e.vormiete.stichtag < e.beginn) liste.push(neu(e.beginn, e.vormiete, e.vormiete.miete, punkte[0], "MIETERWECHSEL"));

  // Offene Minderung: Index in `liste` und vertragliche Miete davor
  let offen: { aenderung: Mietaenderung; vertraglich: Decimal } | null = null;

  for (let i = 1; i < punkte.length; i++) {
    const a = punkte[i - 1];
    const b = punkte[i];
    if (a.miete.equals(b.miete)) continue;
    let vorschlag: MietaenderungArt | null;
    if (b.miete.lessThan(a.miete)) {
      // weiterer Rückgang während einer Minderung gehört zur Minderung; sonst nur mit Rückkehr auf den alten Wert
      vorschlag = offen ? "BEFRISTETE_MINDERUNG" : rueckkehr(punkte, i, a.miete) ? "BEFRISTETE_MINDERUNG" : null;
    } else if (offen && b.miete.equals(offen.vertraglich)) vorschlag = "MINDERUNG_ENDE";
    else if (offen && b.miete.lessThan(offen.vertraglich)) vorschlag = "BEFRISTETE_MINDERUNG";
    else vorschlag = e.indexmiete ? "INDEXANPASSUNG" : "MIETERHOEHUNG";

    const c = neu(b.stichtag, a, a.miete, b, vorschlag);
    liste.push(c);

    if (c.art === "BEFRISTETE_MINDERUNG") {
      if (!offen) {
        const d = c.entscheidung;
        c.minderung = {
          von: d?.von ?? c.datum,
          bis: d?.bis ?? null,
          endeLaut: null,
          vorherStichtag: a.stichtag,
          vertraglicheMiete: a.miete,
          geminderteMiete: b.miete,
          grund: d?.grund ?? null,
          notiz: d?.notiz ?? null,
        };
        offen = { aenderung: c, vertraglich: a.miete };
      } else if (offen.aenderung.minderung) offen.aenderung.minderung.geminderteMiete = b.miete;
    } else if (offen && (c.art === "MINDERUNG_ENDE" || b.miete.greaterThanOrEqualTo(offen.vertraglich))) {
      // Ende der Minderung; andere Einordnungen beenden sie, sobald die Miete die vertragliche wieder erreicht
      const m = offen.aenderung.minderung;
      if (m) {
        m.endeLaut = c.datum;
        if (m.bis === null) m.bis = c.datum;
      }
      offen = null;
    }
  }
  return liste;
}

/** Minderung, die am Stichtag läuft (laut Listen noch gemindert bzw. Ende nach dem Stichtag). */
export function laufendeMinderung(liste: Mietaenderung[], stichtag: IsoDatum): (Minderung & { abgelaufen: boolean }) | null {
  for (const c of [...liste].reverse()) {
    const m = c.minderung;
    if (!m || c.datum > stichtag || m.von > stichtag) continue;
    if (m.endeLaut !== null && m.endeLaut <= stichtag) continue;
    return { ...m, abgelaufen: m.endeLaut === null && m.bis !== null && m.bis < stichtag };
  }
  return null;
}

/** Letzte echte Mietänderung bis zum Stichtag (ohne befristete Minderungen, ihr Ende und ungeklärte Rückgänge). */
export function letzteMietaenderung(liste: Mietaenderung[], stichtag: IsoDatum): Mietaenderung | null {
  return [...liste].reverse().find((c) => c.datum <= stichtag && zaehltAlsMietaenderung(c.art)) ?? null;
}

/** Ungeklärte Rückgänge („Mietrückgang prüfen“). */
export const ungeklaerteRueckgaenge = (liste: Mietaenderung[]) => liste.filter((c) => c.art === null);

/** Vertragliche Miete ohne Minderung am Stichtag. */
export function vertraglicheMiete(aktuell: Decimal, liste: Mietaenderung[], stichtag: IsoDatum): { miete: Decimal; gemindert: boolean } {
  const m = laufendeMinderung(liste, stichtag);
  return m ? { miete: m.vertraglicheMiete, gemindert: true } : { miete: aktuell, gemindert: false };
}

/** Zeiträume der Minderungen als halboffene Intervalle (vorherStichtag, endeLaut]; endeLaut null = offen. */
function minderungsFenster(liste: Mietaenderung[]) {
  return liste.filter((c) => c.minderung).map((c) => ({ ab: c.minderung!.vorherStichtag ?? c.datum, start: c.datum, ende: c.minderung!.endeLaut, vertraglich: c.minderung!.vertraglicheMiete }));
}

/**
 * Mieterlisten-Werte für die Kappungsgrenze: im Zeitraum einer Minderung (ab der ersten geminderten
 * Liste bis vor die Liste mit dem alten Wert) gilt die vertragliche Miete. `hinweis` wird an die Quelle angehängt.
 */
export function ohneMinderung<T extends ListenPunkt>(punkte: T[], liste: Mietaenderung[], hinweis: string): T[] {
  const fenster = minderungsFenster(liste);
  if (fenster.length === 0) return punkte;
  return punkte.map((p) => {
    const f = fenster.find((x) => p.stichtag >= x.start && (x.ende === null || p.stichtag < x.ende));
    return f && !p.miete.equals(f.vertraglich) ? { ...p, miete: f.vertraglich, quelle: `${p.quelle} ${hinweis}` } : p;
  });
}

export type WirksameErhoehung = {
  /** Datum für die Frist; null = seit Mietbeginn */
  datum: IsoDatum | null;
  herkunft: "feld" | "mieterliste" | "mietbeginn";
  /** gespeichertes Datum, das im Zeitraum einer Minderung liegt und deshalb nicht zählt */
  ignoriert: IsoDatum | null;
};

/**
 * Letzte Mieterhöhung für die Frist nach § 558 BGB (Regel 3 oben): gespeichertes Datum, außer es liegt
 * im Zeitraum einer Minderung; zusätzlich bestätigte Erhöhungen laut Mieterliste nach diesem Datum.
 */
export function wirksameLetzteErhoehung(gespeichert: IsoDatum | null, beginn: IsoDatum, liste: Mietaenderung[]): WirksameErhoehung {
  const fenster = minderungsFenster(liste);
  const imFenster = (d: IsoDatum) => fenster.some((x) => d > x.ab && (x.ende === null || d <= x.ende));
  const ignoriert = gespeichert && gespeichert > beginn && imFenster(gespeichert) ? gespeichert : null;
  let datum: IsoDatum | null = gespeichert && gespeichert > beginn && !ignoriert ? gespeichert : null;
  let herkunft: WirksameErhoehung["herkunft"] = datum ? "feld" : "mietbeginn";
  // Ersatz bzw. Ergänzung: Erhöhungen laut Mieterliste. Ohne Entscheidung nur als Ersatz für ein ignoriertes Datum.
  for (const c of liste) {
    if (c.art !== "MIETERHOEHUNG" || c.datum <= beginn) continue;
    if (c.herkunft !== "entschieden" && !ignoriert) continue;
    if (ignoriert && c.datum >= ignoriert && c.herkunft !== "entschieden") continue;
    // durch das gespeicherte Datum erklärt (es liegt zwischen den beiden Listen)
    if (datum && c.vorherStichtag !== null && datum > c.vorherStichtag) continue;
    if (!datum || c.datum > datum) {
      datum = c.datum;
      herkunft = "mieterliste";
    }
  }
  return { datum, herkunft, ignoriert };
}
