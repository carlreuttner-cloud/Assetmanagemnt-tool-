/** Reine Hilfen der globalen Suche (ohne Datenbank, testbar). */

export const SUCH_ARTEN = ["gesellschaft", "haus", "einheit", "mieter", "kredit", "fassung"] as const;
export type SuchArt = (typeof SUCH_ARTEN)[number];

export type Treffer = {
  art: SuchArt;
  id: string;
  titel: string;
  unter: string | null;
  href: string;
  /** Feld, in dem der Begriff gefunden wurde (z. B. "IBAN"), wenn nicht der Titel */
  feld: string | null;
  /** Ausschnitt des gefundenen Werts */
  fundstelle: string | null;
};

export type Suchbegriff = { text: string; kompakt: string };

/** Mindestens 2 Zeichen; `kompakt` ohne Leerzeichen, für IBANs und Kreditnummern. */
export function suchbegriff(roh: string | null | undefined): Suchbegriff | null {
  const text = (roh ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  if (text.length < 2) return null;
  return { text, kompakt: text.replace(/\s/g, "") };
}

const enthaelt = (wert: string, s: Suchbegriff) => {
  const w = wert.toLocaleLowerCase("de-DE");
  return w.includes(s.text.toLocaleLowerCase("de-DE")) || w.replace(/\s/g, "").includes(s.kompakt.toLocaleLowerCase("de-DE"));
};

/** Erstes Feld, das den Begriff enthält: [Feldname, Wert]. Der Titel kommt zuerst und wird nicht als Feld gemeldet. */
export function fundFeld(titel: string, felder: Array<[string, string | null | undefined]>, s: Suchbegriff): { feld: string | null; fundstelle: string | null } {
  if (enthaelt(titel, s)) return { feld: null, fundstelle: null };
  for (const [name, wert] of felder) if (wert && enthaelt(wert, s)) return { feld: name, fundstelle: wert };
  return { feld: null, fundstelle: null };
}

/** IBAN in Vierergruppen zur Anzeige. */
export const ibanLesbar = (iban: string) => iban.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();

/** Seite als Treffer der Befehlspalette: Ziel und Ort in der Navigation („Ebene › Reiter“). */
export type SeitenTreffer = { pfad: string; text: string; unter: string };

type SuchEbene = { text: string; reiter: Array<{ text: string; ziele: Array<{ pfad: string; text: string }> }> };

/** Für die Seitensuche: klein, ohne Umlaute und Akzente; „ae/oe/ue“ zählt wie „ä/ö/ü“. */
export const seitenNormal = (s: string) =>
  s
    .toLocaleLowerCase("de-DE")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u");

/**
 * Seiten der Navigation, deren Name (Seite, Sammelreiter oder Ebene) den Begriff enthält. Nur die übergebenen
 * (nach Rechten erlaubten) Ebenen. Beste Treffer zuerst: Anfang des Namens, dann Wortanfang, dann irgendwo.
 */
export function seitenTreffer(ebenen: SuchEbene[], roh: string, max = 8): SeitenTreffer[] {
  const begriff = seitenNormal(roh.trim());
  if (!begriff) return [];
  const rang = (name: string) => {
    const n = seitenNormal(name);
    if (n.startsWith(begriff)) return 0;
    if (n.split(/[\s\-–/]+/).some((w) => w.startsWith(begriff))) return 1;
    return n.includes(begriff) ? 2 : null;
  };
  const beste = new Map<string, SeitenTreffer & { rang: number; nr: number }>();
  let nr = 0;
  const dazu = (pfad: string, text: string, unter: string, r: number | null) => {
    nr++;
    if (r === null) return;
    const alt = beste.get(pfad);
    if (!alt || r < alt.rang) beste.set(pfad, { pfad, text, unter, rang: r, nr: alt?.nr ?? nr });
  };
  for (const e of ebenen) {
    const erstes = e.reiter[0]?.ziele[0];
    if (erstes) dazu(erstes.pfad, erstes.text, e.text, rang(e.text) === null ? null : rang(e.text)! + 1);
    for (const r of e.reiter) {
      const ort = r.ziele.length > 1 || r.text !== r.ziele[0]?.text ? `${e.text} › ${r.text}` : e.text;
      for (const z of r.ziele) dazu(z.pfad, z.text, ort, rang(z.text));
      if (r.ziele.length > 1 && r.ziele[0]) dazu(r.ziele[0].pfad, r.ziele[0].text, `${e.text} › ${r.text}`, rang(r.text) === null ? null : rang(r.text)! + 1);
    }
  }
  return [...beste.values()]
    .sort((a, b) => a.rang - b.rang || a.nr - b.nr)
    .slice(0, max)
    .map(({ pfad, text, unter }) => ({ pfad, text, unter }));
}
