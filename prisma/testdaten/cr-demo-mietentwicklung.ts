/**
 * CR Demo: realistische Mietentwicklung je Mietverhältnis (reine Funktion, alles frei erfunden).
 *
 * Die heutige Miete jedes Vertrags bleibt unverändert (damit Ampel, Covenants und alle Kennzahlen
 * zum Stichtag gleich bleiben). Ergänzt werden die Stufen davor, aus denen die monatlichen
 * Mieterlisten die Miete in der Vergangenheit rechnen (`sollAm` in cr-demo-historie.ts):
 *
 * - Wohnungen: Mieterhöhungen nach § 558 BGB etwa alle drei bis vier Jahre (6 bis 12 %), auch bei
 *   Vormietern; etwa jede siebte neuere Wohnung mit Staffelmiete (jährlich 2 bis 3 %).
 * - Gewerbe: Indexanpassungen alle zwei bis drei Jahre (2022/2023 höher), einzelne Mietsenkungen per
 *   Nachtrag nach Verhandlung (8 bis 15 %).
 * - Selten eine Mietsenkung bei Wohnungen (Rüge nach Mietpreisbremse, 5 bis 12 %).
 * - Kündigungen: etwa 2,5 % der laufenden Wohnungsmietverträge sind gekündigt, Auszug in den
 *   nächsten Monaten (Vertragsende in der Zukunft, Notiz mit Eingang der Kündigung).
 *
 * Jeder Vertrag hat einen eigenen Zufall (`cr-miete-…`), damit die übrigen Demo-Daten gleich bleiben.
 * Mietsenkungen sind meist „erklärt“ (gespeicherte Entscheidung „Korrektur“ mit Notiz), etwa jede
 * vierte bleibt ohne Entscheidung und erscheint unter Mietänderungen als „Mietrückgang prüfen“.
 */
import { CR_HEUTE, type CrHaus, type CrVertrag } from "./cr-demo";
import { monatsende, monatsNummer, zufall, type Zufall } from "./hilfen";

export type CrMietstufeArt = "MIETERHOEHUNG" | "INDEXANPASSUNG" | "STAFFEL" | "SENKUNG";

/** Änderung der Soll-Miete ab dem Monatsersten `ab` um `prozent` (negativ = Senkung) */
export interface CrMietstufe {
  ab: string;
  prozent: number;
  art: CrMietstufeArt;
  /** Senkung mit gespeicherter Entscheidung (Korrektur) */
  erklaert: boolean;
  notiz: string | null;
}

/** erst beim Aufruf lesen (cr-demo.ts importiert diese Datei) */
const heuteNr = () => monatsNummer(CR_HEUTE);
const zwei = (n: number) => String(n).padStart(2, "0");
const monatsErster = (nr: number) => `${Math.floor(nr / 12)}-${zwei((nr % 12) + 1)}-01`;
const datumDe = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** Ergänzt Mietstufen und Kündigungen an allen Verträgen (ändert die Objekte). */
export function ergaenzeMietentwicklung(haeuser: CrHaus[]) {
  for (const h of haeuser) {
    for (const e of h.einheiten) {
      if (e.art === "STELLPLATZ") continue;
      for (const v of e.vertraege) {
        const z = zufall(`cr-miete-${v.schluessel}`);
        v.stufen = e.art === "WOHNUNG" ? wohnungsStufen(v, z) : gewerbeStufen(v, z);
        if (e.art === "WOHNUNG") kuendigung(v, z);
      }
    }
  }
}

/** Letzter Monat, in dem eine Stufe liegen darf: Vertragsende bzw. heute, nie nach Beginn einer Minderung. */
function letzterMonat(v: CrVertrag): number {
  let bis = v.ende ? monatsNummer(v.ende) : heuteNr();
  if (v.minderungAb) bis = Math.min(bis, monatsNummer(v.minderungAb) - 1);
  return bis;
}

function wohnungsStufen(v: CrVertrag, z: Zufall): CrMietstufe[] {
  const beginnNr = monatsNummer(v.beginn);
  const bis = letzterMonat(v);
  const stufen: CrMietstufe[] = [];
  const stufe = (nr: number, prozent: number, art: CrMietstufeArt, notiz: string | null = null, erklaert = true) =>
    stufen.push({ ab: monatsErster(nr), prozent, art, erklaert, notiz });

  // Staffelmiete: neuere Verträge ohne Mieterhöhung, jährlich zum Jahrestag
  if (!v.letzteMieterhoehung && v.beginn >= "2019-01-01" && z.chance(15)) {
    const prozent = z.ganz(20, 30) / 10;
    for (let nr = beginnNr + 12; nr <= bis && nr < beginnNr + 120; nr += 12) stufe(nr, prozent, "STAFFEL", "Staffelmiete laut Mietvertrag (Demo)");
    if (stufen.length > 0) {
      v.letzteMieterhoehung = stufen[stufen.length - 1].ab;
      v.notiz = [v.notiz, `Staffelmiete: jährlich +${prozent.toFixed(1).replace(".", ",")} % (Demo)`].filter(Boolean).join(" · ");
    }
    return stufen;
  }

  // jüngste Mieterhöhung: vorhandene übernehmen, sonst bei älteren Verträgen oft eine ergänzen
  let letzte: number | null = null;
  if (v.letzteMieterhoehung && v.erhoehungProzent) {
    letzte = monatsNummer(v.letzteMieterhoehung);
    stufe(letzte, v.erhoehungProzent, "MIETERHOEHUNG");
  } else if (bis - beginnNr >= 30 && z.chance(55)) {
    letzte = z.ganz(Math.max(beginnNr + 15, bis - 40), bis - 2);
    stufe(letzte, z.ganz(6, 11), "MIETERHOEHUNG");
    if (v.ende === null) v.letzteMieterhoehung = monatsErster(letzte);
  }
  // frühere Mieterhöhungen etwa alle drei bis vier Jahre (Kappungsgrenze 15 % in drei Jahren eingehalten)
  for (let nr = letzte === null ? null : letzte - z.ganz(36, 48); nr !== null && nr >= beginnNr + 15; nr -= z.ganz(36, 48)) {
    if (z.chance(80)) stufe(nr, z.ganz(6, 12), "MIETERHOEHUNG");
  }
  // selten: Senkung nach Rüge (Mietpreisbremse), nicht im ersten Jahr
  if (bis - beginnNr >= 24 && z.chance(2)) {
    const nr = z.ganz(beginnNr + 12, bis - 1);
    if (!stufen.some((s) => Math.abs(monatsNummer(s.ab) - nr) < 6)) {
      stufe(nr, -z.ganz(5, 12), "SENKUNG", "Mietsenkung nach Rüge (Mietpreisbremse), Vereinbarung mit dem Mieter (Demo)", z.chance(75));
    }
  }
  return stufen.sort((a, b) => (a.ab < b.ab ? -1 : 1));
}

function gewerbeStufen(v: CrVertrag, z: Zufall): CrMietstufe[] {
  const beginnNr = monatsNummer(v.beginn);
  const bis = letzterMonat(v);
  const stufen: CrMietstufe[] = [];
  if (z.chance(70)) {
    for (let nr = beginnNr + z.ganz(24, 36); nr <= bis; nr += z.ganz(24, 36)) {
      const jahr = Math.floor(nr / 12);
      const prozent = jahr === 2022 || jahr === 2023 ? z.ganz(7, 10) : z.ganz(3, 6);
      stufen.push({ ab: monatsErster(nr), prozent, art: "INDEXANPASSUNG", erklaert: true, notiz: null });
    }
  }
  // Mietsenkung per Nachtrag nach Verhandlung (schwacher Einzelhandel, Verlängerung gegen Nachlass)
  if (bis - beginnNr >= 24 && z.chance(18)) {
    const nr = z.ganz(Math.max(beginnNr + 12, monatsNummer("2023-01-01")), bis - 1);
    if (!stufen.some((s) => Math.abs(monatsNummer(s.ab) - nr) < 6)) {
      stufen.push({ ab: monatsErster(nr), prozent: -z.ganz(8, 15), art: "SENKUNG", erklaert: z.chance(75), notiz: "Mietsenkung per Nachtrag zum Mietvertrag nach Verhandlung (Demo)" });
    }
  }
  return stufen.sort((a, b) => (a.ab < b.ab ? -1 : 1));
}

/** Gekündigte Wohnungen: Auszug zum Monatsende in ein bis drei Monaten nach heute. */
function kuendigung(v: CrVertrag, z: Zufall) {
  if (v.ende !== null || v.beginn > "2025-06-01" || v.rueckstand.greaterThan(0) || v.minderungAb || !z.chance(3)) return;
  const auszug = monatsende(heuteNr() + z.ganz(1, 3));
  const eingang = `${monatsende(monatsNummer(auszug) - 3).slice(0, 8)}${zwei(z.ganz(2, 25))}`;
  v.ende = auszug;
  v.notiz = [v.notiz, `Kündigung durch den Mieter eingegangen am ${datumDe(eingang)}, Auszug zum ${datumDe(auszug)} (Demo)`].filter(Boolean).join(" · ");
}

export interface CrMietentscheidung {
  vertrag: string;
  /** Stichtag der ersten Mieterliste mit der geänderten Miete */
  datum: string;
  art: "STAFFEL" | "INDEXANPASSUNG" | "KORREKTUR";
  notiz: string | null;
}

/**
 * Gespeicherte Entscheidungen zu den Mietstufen, die in den Mieterlisten sichtbar sind (Stufe nach dem
 * Kauf und nach Mietbeginn): Staffel und Indexanpassung bestätigt, erklärte Senkungen als Korrektur.
 * Normale Mieterhöhungen und unerklärte Senkungen bleiben ohne Entscheidung (Vorschlag der App).
 */
export function mietentscheidungen(haeuser: CrHaus[]): CrMietentscheidung[] {
  const liste: CrMietentscheidung[] = [];
  for (const h of haeuser) {
    const kaufNr = monatsNummer(h.kaufdatum);
    for (const e of h.einheiten) {
      for (const v of e.vertraege) {
        for (const s of v.stufen ?? []) {
          const nr = monatsNummer(s.ab);
          if (nr <= kaufNr || nr <= monatsNummer(v.beginn)) continue;
          const art = s.art === "STAFFEL" ? "STAFFEL" : s.art === "INDEXANPASSUNG" ? "INDEXANPASSUNG" : s.art === "SENKUNG" && s.erklaert ? "KORREKTUR" : null;
          if (art) liste.push({ vertrag: v.schluessel, datum: monatsende(nr), art, notiz: s.notiz });
        }
      }
    }
  }
  return liste;
}
